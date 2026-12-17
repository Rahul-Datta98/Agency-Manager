import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { verifySessionToken } from './securityAuth.ts';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

let certCache: CertCache | null = null;

function readDefaultProjectId(): string {
  const envId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  if (envId) return envId;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: unknown };
      if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
        return parsed.projectId.trim();
      }
    }
  } catch {
    // Fallback below
  }
  return 'xerotic-kit-c1w5c';
}

export interface VerifiedApiCaller {
  kind: 'admin_session' | 'firebase_id_token';
  subject: string;
  uid?: string;
  emailVerified?: boolean;
}

export interface VerifyFirebaseTokenOptions {
  projectId: string;
  certs: Record<string, string>;
  nowSec?: number;
  requireEmailVerified?: boolean;
}

interface JwtHeader {
  alg?: unknown;
  kid?: unknown;
}

interface FirebaseJwtPayload {
  aud?: unknown;
  iss?: unknown;
  sub?: unknown;
  exp?: unknown;
  iat?: unknown;
  email?: unknown;
  email_verified?: unknown;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    return null;
  }
}

/**
 * Pure, dependency-free RS256 Firebase ID token verification against Google's X.509 certs.
 */
export function verifyFirebaseIdTokenWithCerts(
  token: string,
  options: VerifyFirebaseTokenOptions,
): VerifiedApiCaller | null {
  const trimmed = token.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSignature) return null;

  const header = decodeBase64UrlJson<JwtHeader>(encodedHeader);
  const payload = decodeBase64UrlJson<FirebaseJwtPayload>(encodedPayload);
  if (!header || !payload) return null;

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  const certPem = options.certs[header.kid];
  if (!certPem || typeof certPem !== 'string') {
    return null;
  }

  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${options.projectId}`;

  if (payload.aud !== options.projectId) return null;
  if (payload.iss !== expectedIssuer) return null;
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    return null;
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 60) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

  const requireVerified = options.requireEmailVerified !== false;
  const emailVerified = payload.email_verified === true;
  if (requireVerified && !emailVerified) {
    return null;
  }

  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${encodedHeader}.${encodedPayload}`);
    verifier.end();
    const signatureBuffer = Buffer.from(encodedSignature, 'base64url');
    const valid = verifier.verify(certPem, signatureBuffer);
    if (!valid) return null;
  } catch {
    return null;
  }

  const email = typeof payload.email === 'string' ? payload.email.trim() : '';
  return {
    kind: 'firebase_id_token',
    subject: email || payload.sub,
    uid: payload.sub,
    emailVerified,
  };
}

async function fetchGoogleSecureTokenCerts(forceRefresh = false): Promise<Record<string, string>> {
  const nowMs = Date.now();
  if (!forceRefresh && certCache && certCache.expiresAtMs > nowMs + 10_000) {
    return certCache.certs;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(GOOGLE_CERTS_URL, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      return certCache?.certs ?? {};
    }
    const cacheControl = res.headers.get('cache-control') || '';
    const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
    const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
    const certs = (await res.json()) as Record<string, string>;
    if (certs && typeof certs === 'object') {
      certCache = {
        certs,
        expiresAtMs: nowMs + maxAgeSec * 1000,
      };
      return certs;
    }
  } catch {
    // Fall back to stale cache if temporarily unreachable
  } finally {
    clearTimeout(timeout);
  }
  return certCache?.certs ?? {};
}

export async function authenticateApiRequest(
  authHeader?: string | null,
): Promise<VerifiedApiCaller | null> {
  if (!authHeader || typeof authHeader !== 'string') return null;

  // 1. Check server-signed Admin HMAC Bearer token first
  const adminSession = verifySessionToken(authHeader);
  if (adminSession) {
    return {
      kind: 'admin_session',
      subject: adminSession.sub,
    };
  }

  // 2. Check verified Firebase ID Bearer token
  const match = authHeader.trim().match(/^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/);
  if (!match) return null;

  const token = match[1];
  const projectId = readDefaultProjectId();

  let certs = await fetchGoogleSecureTokenCerts(false);
  let verified = verifyFirebaseIdTokenWithCerts(token, { projectId, certs });

  // Refresh certs once on key rotation / cache miss
  if (!verified) {
    certs = await fetchGoogleSecureTokenCerts(true);
    verified = verifyFirebaseIdTokenWithCerts(token, { projectId, certs });
  }

  return verified;
}
