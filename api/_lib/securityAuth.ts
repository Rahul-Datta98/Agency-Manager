import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface AuthResponse {
  status: number;
  headers?: Record<string, string>;
  body: Record<string, unknown>;
}

export interface SecurityAuditEvent {
  id: string;
  timestamp: string;
  event:
    | 'ADMIN_SETUP_CLAIMED'
    | 'ADMIN_LOGIN_SUCCESS'
    | 'ADMIN_LOGIN_FAILED'
    | 'RATE_LIMIT_LOCKOUT'
    | 'ADMIN_LOGOUT'
    | 'ALL_SESSIONS_REVOKED'
    | 'ADMIN_PASSWORD_CHANGED';
  actor: string;
  ipMasked: string;
  detail: string;
}

interface ScryptCredential {
  salt: string;
  hashHex: string;
}

interface RateBucket {
  count: number;
  windowStart: number;
  lockedUntil: number;
}

interface SessionPayload {
  sub: string;
  role: 'admin';
  jti: string;
  epoch: number;
  iat: number;
  exp: number;
}

// Non-secret configurable username; password is read ONLY from process.env.ADMIN_PASSWORD
// or claimed once via the first-run bootstrap route (never hardcoded in source).
export const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'admin_muchads').trim().toLowerCase();

const SESSION_SECRET =
  (process.env.AUTH_SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

const SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOGIN_MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const GENERAL_API_WINDOW_MS = 60 * 1000; // 1 minute
const GENERAL_API_MAX = 240;

const ADMIN_CRED_FILE = path.resolve(process.cwd(), '.data', 'admin-cred.json');
const IS_NODE_TEST = Boolean(process.env.NODE_TEST_CONTEXT);

function loadPersistedAdminCred(): ScryptCredential | null {
  if (IS_NODE_TEST) return null;
  try {
    if (!fs.existsSync(ADMIN_CRED_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(ADMIN_CRED_FILE, 'utf8')) as Partial<ScryptCredential>;
    if (typeof raw.salt === 'string' && typeof raw.hashHex === 'string' && raw.salt && raw.hashHex) {
      return { salt: raw.salt, hashHex: raw.hashHex };
    }
  } catch {
    // ignore corrupted/missing local cred file
  }
  return null;
}

function savePersistedAdminCred(cred: ScryptCredential): void {
  if (IS_NODE_TEST) return;
  try {
    fs.mkdirSync(path.dirname(ADMIN_CRED_FILE), { recursive: true });
    fs.writeFileSync(ADMIN_CRED_FILE, JSON.stringify(cred), { mode: 0o600 });
  } catch {
    // non-fatal on read-only serverless filesystems
  }
}

let claimedAdminCred: ScryptCredential | null = loadPersistedAdminCred();
let sessionEpoch = 1;
const revokedJtis = new Set<string>();
const activeSessionJtis = new Map<string, number>(); // jti -> expMs
const loginBuckets = new Map<string, RateBucket>();
const apiBuckets = new Map<string, { count: number; windowStart: number }>();
const auditEvents: SecurityAuditEvent[] = [];

function getEnvAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

export function maskIp(ip: string): string {
  const clean = (ip || 'unknown').replace(/^::ffff:/, '').trim();
  if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
  }
  if (clean.includes(':')) {
    return `${clean.split(':').slice(0, 2).join(':')}:*`;
  }
  return 'masked';
}

function recordAudit(
  event: SecurityAuditEvent['event'],
  actor: string,
  ip: string,
  detail: string,
): void {
  auditEvents.unshift({
    id: crypto.randomBytes(6).toString('hex'),
    timestamp: new Date().toISOString(),
    event,
    actor: actor.slice(0, 80),
    ipMasked: maskIp(ip),
    detail: detail.slice(0, 180),
  });
  if (auditEvents.length > 50) {
    auditEvents.length = 50;
  }
}

export function hashPasswordScrypt(password: string, salt?: string): ScryptCredential {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, usedSalt, 64, { N: 16384, r: 8, p: 1 });
  return { salt: usedSalt, hashHex: derived.toString('hex') };
}

export function verifyPasswordScrypt(password: string, cred: ScryptCredential): boolean {
  const candidate = crypto.scryptSync(password, cred.salt, 64, { N: 16384, r: 8, p: 1 });
  const expected = Buffer.from(cred.hashHex, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function pruneExpiredSessions(nowMs = Date.now()): void {
  for (const [jti, expMs] of activeSessionJtis.entries()) {
    if (expMs <= nowMs || revokedJtis.has(jti)) {
      activeSessionJtis.delete(jti);
    }
  }
}

export function signSessionToken(subject: string): { token: string; expiresAt: string; jti: string } {
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + SESSION_TTL_SECONDS;
  const jti = crypto.randomBytes(16).toString('hex');
  const payload: SessionPayload = {
    sub: subject,
    role: 'admin',
    jti,
    epoch: sessionEpoch,
    iat: nowSec,
    exp: expSec,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  activeSessionJtis.set(jti, expSec * 1000);
  return {
    token: `${encoded}.${sig}`,
    expiresAt: new Date(expSec * 1000).toISOString(),
    jti,
  };
}

export function verifySessionToken(authHeader?: string | null): SessionPayload | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/);
  if (!match) return null;
  const token = match[1];
  const [encoded, providedSig] = token.split('.');
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  if (!timingSafeStringEqual(providedSig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed || parsed.role !== 'admin' || typeof parsed.jti !== 'string') return null;
    if (typeof parsed.exp !== 'number' || parsed.exp <= nowSec) return null;
    if (parsed.epoch !== sessionEpoch) return null;
    if (revokedJtis.has(parsed.jti)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function checkGeneralApiRateLimit(ip: string): {
  allowed: boolean;
  headers: Record<string, string>;
  retryAfterSec: number;
} {
  const key = ip || 'unknown';
  const now = Date.now();
  const bucket = apiBuckets.get(key);
  if (!bucket || now - bucket.windowStart >= GENERAL_API_WINDOW_MS) {
    apiBuckets.set(key, { count: 1, windowStart: now });
    return {
      allowed: true,
      retryAfterSec: 0,
      headers: {
        'X-RateLimit-Limit': String(GENERAL_API_MAX),
        'X-RateLimit-Remaining': String(GENERAL_API_MAX - 1),
        'X-RateLimit-Reset': String(Math.ceil((now + GENERAL_API_WINDOW_MS) / 1000)),
      },
    };
  }

  bucket.count += 1;
  const remaining = Math.max(0, GENERAL_API_MAX - bucket.count);
  const resetSec = Math.ceil((bucket.windowStart + GENERAL_API_WINDOW_MS) / 1000);
  const retryAfterSec = Math.max(1, Math.ceil((bucket.windowStart + GENERAL_API_WINDOW_MS - now) / 1000));
  const headers: Record<string, string> = {
    'X-RateLimit-Limit': String(GENERAL_API_MAX),
    'X-RateLimit-Remaining': String(remaining),
    'X-RateLimit-Reset': String(resetSec),
  };

  if (bucket.count > GENERAL_API_MAX) {
    headers['Retry-After'] = String(retryAfterSec);
    return { allowed: false, headers, retryAfterSec };
  }
  return { allowed: true, headers, retryAfterSec: 0 };
}

export function getSecurityHeaders(isProd: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(self), geolocation=(self)',
    'Cache-Control': 'no-store',
  };
  if (isProd) {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  }
  return headers;
}

export function handleAuthStatus(): AuthResponse {
  pruneExpiredSessions();
  const envConfigured = getEnvAdminPassword().length > 0;
  const claimed = claimedAdminCred !== null;
  return {
    status: 200,
    body: {
      adminUsername: ADMIN_USERNAME,
      adminConfigured: envConfigured || claimed,
      configuredViaEnv: envConfigured,
      needsSetup: !envConfigured && !claimed,
      rateLimitMaxAttempts: LOGIN_MAX_ATTEMPTS,
      lockoutMinutes: Math.round(LOCKOUT_MS / 60000),
      activeSessions: activeSessionJtis.size,
    },
  };
}

export function handleAdminSetup(body: unknown, ip: string): AuthResponse {
  // Permanently locked once configured via env var or claimed once
  if (getEnvAdminPassword().length > 0 || claimedAdminCred !== null) {
    return {
      status: 403,
      body: { error: 'Admin security is already initialized. Please sign in with your credentials.' },
    };
  }

  const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const username = typeof input.username === 'string' ? input.username.trim().toLowerCase() : '';
  const password = typeof input.password === 'string' ? input.password : '';

  if (!timingSafeStringEqual(username, ADMIN_USERNAME)) {
    return {
      status: 400,
      body: { error: `Admin ID must match ${ADMIN_USERNAME}.` },
    };
  }
  if (password.length < 8 || password.length > 128) {
    return {
      status: 400,
      body: { error: 'Admin password must be between 8 and 128 characters.' },
    };
  }

  claimedAdminCred = hashPasswordScrypt(password);
  savePersistedAdminCred(claimedAdminCred);
  const { token, expiresAt } = signSessionToken(ADMIN_USERNAME);
  recordAudit('ADMIN_SETUP_CLAIMED', ADMIN_USERNAME, ip, 'One-time admin password claimed and hashed via scrypt.');

  return {
    status: 200,
    body: {
      token,
      expiresAt,
      username: ADMIN_USERNAME,
      role: 'admin',
    },
  };
}

export function handleAdminLogin(body: unknown, ip: string): AuthResponse {
  const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const username = typeof input.username === 'string' ? input.username.trim().toLowerCase() : '';
  const password = typeof input.password === 'string' ? input.password : '';

  const envPassword = getEnvAdminPassword();
  if (!envPassword && !claimedAdminCred) {
    return {
      status: 409,
      body: {
        needsSetup: true,
        error: 'Admin password has not been initialized yet. Complete the one-time setup first.',
      },
    };
  }

  const bucketKey = `${ip || 'unknown'}::${username || 'empty'}`;
  const now = Date.now();
  const bucket = loginBuckets.get(bucketKey);

  if (bucket && bucket.lockedUntil > now) {
    const retryAfterSec = Math.max(1, Math.ceil((bucket.lockedUntil - now) / 1000));
    return {
      status: 429,
      headers: { 'Retry-After': String(retryAfterSec) },
      body: {
        error: `Too many failed sign-in attempts. Locked for ${Math.ceil(retryAfterSec / 60)} minute(s) for breach protection.`,
        retryAfterSec,
      },
    };
  }

  const userOk = timingSafeStringEqual(username, ADMIN_USERNAME);
  let passOk = false;
  if (envPassword) {
    // Env password always overrides claimed fallback hash
    passOk = timingSafeStringEqual(password, envPassword);
  } else if (claimedAdminCred) {
    passOk = verifyPasswordScrypt(password, claimedAdminCred);
  }

  if (!userOk || !passOk) {
    const nextCount =
      bucket && now - bucket.windowStart < LOGIN_WINDOW_MS ? bucket.count + 1 : 1;
    const windowStart =
      bucket && now - bucket.windowStart < LOGIN_WINDOW_MS ? bucket.windowStart : now;
    const lockedUntil = nextCount >= LOGIN_MAX_ATTEMPTS ? now + LOCKOUT_MS : 0;

    loginBuckets.set(bucketKey, { count: nextCount, windowStart, lockedUntil });

    if (lockedUntil > now) {
      const retryAfterSec = Math.ceil(LOCKOUT_MS / 1000);
      recordAudit(
        'RATE_LIMIT_LOCKOUT',
        username || 'unknown',
        ip,
        `Account locked for 15 minutes after ${nextCount} failed login attempts.`,
      );
      return {
        status: 429,
        headers: { 'Retry-After': String(retryAfterSec) },
        body: {
          error: 'Too many failed attempts. Rate-limit shield activated for 15 minutes.',
          retryAfterSec,
        },
      };
    }

    const attemptsLeft = Math.max(0, LOGIN_MAX_ATTEMPTS - nextCount);
    recordAudit(
      'ADMIN_LOGIN_FAILED',
      username || 'unknown',
      ip,
      `Invalid credentials (${attemptsLeft} attempt(s) remaining before lockout).`,
    );
    return {
      status: 401,
      body: {
        error: `Invalid Admin ID or password. ${attemptsLeft} attempt(s) remaining before rate-limit lockout.`,
        attemptsRemaining: attemptsLeft,
      },
    };
  }

  // Successful login resets failure counter for this IP + username
  loginBuckets.delete(bucketKey);
  const { token, expiresAt } = signSessionToken(ADMIN_USERNAME);
  recordAudit('ADMIN_LOGIN_SUCCESS', ADMIN_USERNAME, ip, 'Verified admin session issued.');

  return {
    status: 200,
    body: {
      token,
      expiresAt,
      username: ADMIN_USERNAME,
      role: 'admin',
    },
  };
}

export function handleAdminVerify(authHeader?: string | null): AuthResponse {
  const payload = verifySessionToken(authHeader);
  if (!payload) {
    return { status: 401, body: { authenticated: false, error: 'Session expired or invalid.' } };
  }
  return {
    status: 200,
    body: {
      authenticated: true,
      username: payload.sub,
      role: payload.role,
      expiresAt: new Date(payload.exp * 1000).toISOString(),
    },
  };
}

export function handleSecurityAudit(authHeader?: string | null): AuthResponse {
  const payload = verifySessionToken(authHeader);
  if (!payload) {
    return { status: 401, body: { error: 'Admin authentication required.' } };
  }
  pruneExpiredSessions();
  const now = Date.now();
  let activeLockouts = 0;
  for (const b of loginBuckets.values()) {
    if (b.lockedUntil > now) activeLockouts += 1;
  }
  return {
    status: 200,
    body: {
      adminUsername: ADMIN_USERNAME,
      configuredViaEnv: getEnvAdminPassword().length > 0,
      activeSessions: activeSessionJtis.size,
      activeLockouts,
      sessionEpoch,
      rateLimitPolicy: {
        maxLoginAttempts: LOGIN_MAX_ATTEMPTS,
        lockoutMinutes: Math.round(LOCKOUT_MS / 60000),
        apiRequestsPerMinute: GENERAL_API_MAX,
      },
      events: auditEvents.slice(0, 30),
    },
  };
}

export function handleAdminLogout(authHeader: string | null | undefined, ip: string): AuthResponse {
  const payload = verifySessionToken(authHeader);
  if (payload) {
    revokedJtis.add(payload.jti);
    activeSessionJtis.delete(payload.jti);
    recordAudit('ADMIN_LOGOUT', payload.sub, ip, 'Admin session explicitly signed out and revoked.');
  }
  return { status: 200, body: { ok: true } };
}

export function handleRevokeAllSessions(authHeader: string | null | undefined, ip: string): AuthResponse {
  const payload = verifySessionToken(authHeader);
  if (!payload) {
    return { status: 401, body: { error: 'Admin authentication required.' } };
  }
  sessionEpoch += 1;
  activeSessionJtis.clear();
  recordAudit(
    'ALL_SESSIONS_REVOKED',
    payload.sub,
    ip,
    'Emergency kill-switch triggered: all active admin tokens invalidated.',
  );
  return { status: 200, body: { ok: true, sessionEpoch } };
}

export function handleAdminChangePassword(
  authHeader: string | null | undefined,
  body: unknown,
  ip: string,
): AuthResponse {
  const payload = verifySessionToken(authHeader);
  if (!payload) {
    return { status: 401, body: { error: 'Admin authentication required.' } };
  }

  if (getEnvAdminPassword().length > 0) {
    return {
      status: 403,
      body: {
        error:
          'Admin password is locked to the server ADMIN_PASSWORD environment secret. Update it in Settings → Secrets to change it.',
      },
    };
  }

  if (!claimedAdminCred) {
    return {
      status: 409,
      body: { error: 'Admin password has not been initialized yet.' },
    };
  }

  const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const currentPassword = typeof input.currentPassword === 'string' ? input.currentPassword : '';
  const newPassword = typeof input.newPassword === 'string' ? input.newPassword : '';

  if (!verifyPasswordScrypt(currentPassword, claimedAdminCred)) {
    recordAudit(
      'ADMIN_LOGIN_FAILED',
      payload.sub,
      ip,
      'Incorrect current password during admin password change attempt.',
    );
    return {
      status: 401,
      body: { error: 'Current admin password is incorrect.' },
    };
  }

  if (newPassword.length < 8 || newPassword.length > 128) {
    return {
      status: 400,
      body: { error: 'New admin password must be between 8 and 128 characters.' },
    };
  }

  if (timingSafeStringEqual(newPassword, currentPassword)) {
    return {
      status: 400,
      body: { error: 'New admin password must be different from your current password.' },
    };
  }

  claimedAdminCred = hashPasswordScrypt(newPassword);
  savePersistedAdminCred(claimedAdminCred);
  sessionEpoch += 1;
  activeSessionJtis.clear();
  const { token, expiresAt } = signSessionToken(ADMIN_USERNAME);

  recordAudit(
    'ADMIN_PASSWORD_CHANGED',
    payload.sub,
    ip,
    'Admin password rotated via scrypt; previous admin sessions invalidated.',
  );

  return {
    status: 200,
    body: {
      token,
      expiresAt,
      username: ADMIN_USERNAME,
      role: 'admin',
    },
  };
}

/** Test-only helper to reset in-memory auth state in unit tests */
export function __resetSecurityAuthForTests(): void {
  claimedAdminCred = null;
  sessionEpoch = 1;
  revokedJtis.clear();
  activeSessionJtis.clear();
  loginBuckets.clear();
  apiBuckets.clear();
  auditEvents.length = 0;
}
