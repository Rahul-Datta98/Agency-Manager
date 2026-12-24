export const WEBAUTHN_STORAGE_PREFIX = 'dm_webauthn_bio_v1:';
export const DEFAULT_PORTAL_REAUTH_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
export const DEFAULT_BIOMETRIC_CHALLENGE_BYTES = 32;

export interface BiometricCredentialRecord {
  version: 1;
  userEmail: string;
  credentialId: string; // base64url encoded rawId
  rpId: string;
  deviceLabel: string;
  enrolledAt: string; // ISO string
  lastVerifiedAtMs: number | null;
  portalLockEnabled: boolean;
}

export interface WebAuthnSupportInfo {
  supported: boolean;
  platformAvailable: boolean;
  reason?: string;
}

export function normalizeBiometricEmail(email: string | undefined | null): string {
  return String(email || '').trim().toLowerCase();
}

export function storageKeyForEmail(email: string): string {
  return `${WEBAUTHN_STORAGE_PREFIX}${normalizeBiometricEmail(email)}`;
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecode(text: string): Uint8Array {
  const padded = String(text || '')
    .trim()
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const full = padded + '='.repeat(padLen);
  if (typeof atob === 'function') {
    const binary = atob(full);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(full, 'base64'));
}

export function generateChallengeBytes(length = DEFAULT_BIOMETRIC_CHALLENGE_BYTES): Uint8Array {
  const safeLen = Math.max(16, Math.min(64, Math.floor(length) || DEFAULT_BIOMETRIC_CHALLENGE_BYTES));
  const out = new Uint8Array(safeLen);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(out);
    return out;
  }
  throw new Error('Cryptographically secure random generator is unavailable in this browser.');
}

export function detectDeviceLabel(userAgent: string | undefined | null): string {
  const ua = String(userAgent || '');
  if (/iPhone/i.test(ua)) return 'iPhone Face/Touch ID';
  if (/iPad/i.test(ua)) return 'iPad Biometric';
  if (/Android/i.test(ua)) return 'Android Biometric';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac Touch ID';
  if (/Windows/i.test(ua)) return 'Windows Hello';
  return 'This Device Passkey';
}

export function isValidCredentialRecord(raw: unknown): raw is BiometricCredentialRecord {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Partial<BiometricCredentialRecord>;
  return (
    obj.version === 1 &&
    typeof obj.userEmail === 'string' &&
    obj.userEmail.includes('@') &&
    typeof obj.credentialId === 'string' &&
    obj.credentialId.length >= 16 &&
    typeof obj.rpId === 'string' &&
    obj.rpId.length > 0 &&
    typeof obj.deviceLabel === 'string' &&
    typeof obj.enrolledAt === 'string' &&
    (obj.lastVerifiedAtMs === null || typeof obj.lastVerifiedAtMs === 'number') &&
    typeof obj.portalLockEnabled === 'boolean'
  );
}

/**
 * Validates WebAuthn clientDataJSON returned from `navigator.credentials.get()`
 * to confirm assertion type, exact fresh random challenge, and matching origin.
 */
export function parseAndValidateClientData(
  clientDataJsonBytes: ArrayBuffer | Uint8Array,
  expectedChallengeBase64Url: string,
  expectedOrigin?: string,
): { ok: boolean; reason?: string } {
  try {
    const view =
      clientDataJsonBytes instanceof Uint8Array
        ? clientDataJsonBytes
        : new Uint8Array(clientDataJsonBytes);
    const decoded = new TextDecoder().decode(view);
    const parsed = JSON.parse(decoded) as {
      type?: string;
      challenge?: string;
      origin?: string;
    };
    if (parsed.type !== 'webauthn.get') {
      return { ok: false, reason: 'Unexpected authenticator ceremony type.' };
    }
    if (!parsed.challenge || parsed.challenge !== expectedChallengeBase64Url) {
      return { ok: false, reason: 'Biometric challenge mismatch. Please try again.' };
    }
    if (expectedOrigin && parsed.origin !== expectedOrigin) {
      return { ok: false, reason: 'Biometric origin mismatch for this workspace.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'Could not validate authenticator response.' };
  }
}

/**
 * Checks WebAuthn authenticatorData flags byte (offset 32):
 * - Bit 0 (0x01): User Present (UP)
 * - Bit 2 (0x04): User Verified (UV — Face ID / Fingerprint / PIN)
 */
export function parseAuthenticatorFlags(
  authenticatorDataBytes: ArrayBuffer | Uint8Array,
): { ok: boolean; userPresent: boolean; userVerified: boolean; reason?: string } {
  const view =
    authenticatorDataBytes instanceof Uint8Array
      ? authenticatorDataBytes
      : new Uint8Array(authenticatorDataBytes);
  if (view.byteLength < 37) {
    return {
      ok: false,
      userPresent: false,
      userVerified: false,
      reason: 'Authenticator data payload is incomplete.',
    };
  }
  const flags = view[32];
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  if (!userPresent) {
    return { ok: false, userPresent, userVerified, reason: 'User presence was not confirmed.' };
  }
  if (!userVerified) {
    return {
      ok: false,
      userPresent,
      userVerified,
      reason: 'Device did not confirm biometric/PIN verification.',
    };
  }
  return { ok: true, userPresent, userVerified };
}

export function isPortalReauthStale(
  lastVerifiedAtMs: number | null | undefined,
  maxAgeMs = DEFAULT_PORTAL_REAUTH_WINDOW_MS,
  nowMs = Date.now(),
): boolean {
  if (!lastVerifiedAtMs || !Number.isFinite(lastVerifiedAtMs)) return true;
  if (lastVerifiedAtMs > nowMs + 60_000) return true;
  return nowMs - lastVerifiedAtMs > maxAgeMs;
}

export function formatBiometricCheckInNote(
  existingNotes: string,
  deviceLabel: string,
  maxLen = 250,
): string {
  const cleanDevice = String(deviceLabel || 'Device').replace(/[\[\]]/g, '').trim().slice(0, 28);
  const tag = `[Biometric Verified · ${cleanDevice}]`;
  const trimmed = String(existingNotes || '').trim();
  if (/\[Biometric Verified/i.test(trimmed)) return trimmed.slice(0, maxLen);
  return (trimmed ? `${tag} ${trimmed}` : tag).slice(0, maxLen);
}

export function formatBiometricError(err: unknown): string {
  if (!err || typeof err !== 'object') return 'Biometric check was cancelled. You can use standard sign-in instead.';
  const e = err as { name?: string; message?: string };
  const name = String(e.name || '');
  const msg = String(e.message || '');

  if (name === 'NotAllowedError') {
    return 'Biometric prompt was cancelled or timed out. Tap again or use the standard button.';
  }
  if (name === 'SecurityError' || /publickey-credentials/i.test(msg)) {
    return 'Biometrics are blocked inside this embedded preview frame. Open the app directly on HTTPS / phone to use Face ID or Fingerprint.';
  }
  if (name === 'NotSupportedError') {
    return 'This device or browser does not support built-in biometric passkeys.';
  }
  if (name === 'InvalidStateError') {
    return 'A passkey is already registered on this device. Tap Verify to use it.';
  }
  return msg || 'Biometric verification failed. Please use standard check-in.';
}

export async function checkWebAuthnSupport(): Promise<WebAuthnSupportInfo> {
  if (typeof window === 'undefined') {
    return { supported: false, platformAvailable: false, reason: 'Server environment' };
  }
  if (!window.isSecureContext) {
    return {
      supported: false,
      platformAvailable: false,
      reason: 'Requires HTTPS or localhost for biometrics.',
    };
  }
  if (typeof window.PublicKeyCredential === 'undefined' || !navigator.credentials) {
    return {
      supported: false,
      platformAvailable: false,
      reason: 'This browser does not support WebAuthn biometrics.',
    };
  }
  try {
    const platformAvailable =
      typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
        ? await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
        : false;
    return {
      supported: true,
      platformAvailable,
      reason: platformAvailable
        ? undefined
        : 'No Face ID, Touch ID, or Fingerprint sensor detected on this device.',
    };
  } catch {
    return {
      supported: true,
      platformAvailable: false,
      reason: 'Could not detect biometric hardware in this frame.',
    };
  }
}

export function loadBiometricCredential(userEmail: string): BiometricCredentialRecord | null {
  if (typeof window === 'undefined') return null;
  const key = storageKeyForEmail(userEmail);
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isValidCredentialRecord(parsed)) return null;
    if (normalizeBiometricEmail(parsed.userEmail) !== normalizeBiometricEmail(userEmail)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveBiometricCredential(record: BiometricCredentialRecord): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKeyForEmail(record.userEmail), JSON.stringify(record));
  } catch {
    // ignore quota errors
  }
}

export function removeBiometricCredential(userEmail: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(storageKeyForEmail(userEmail));
  } catch {
    // ignore storage errors
  }
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function enrollBiometricPasskey(input: {
  userEmail: string;
  displayName: string;
  portalLockEnabled?: boolean;
}): Promise<BiometricCredentialRecord> {
  const emailLower = normalizeBiometricEmail(input.userEmail);
  if (!emailLower || !emailLower.includes('@')) {
    throw new Error('Sign in with your work email before enabling biometrics.');
  }
  if (typeof window === 'undefined' || !navigator.credentials?.create) {
    throw new Error('WebAuthn is not available on this device.');
  }

  const challenge = generateChallengeBytes(32);
  const userIdBytes = new TextEncoder().encode(emailLower);
  const rpId = window.location.hostname;

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: toArrayBuffer(challenge),
      rp: {
        name: 'Desi Muchads ERP',
        id: rpId,
      },
      user: {
        id: toArrayBuffer(userIdBytes),
        name: emailLower,
        displayName: (input.displayName || emailLower).trim().slice(0, 64),
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 }, // ES256
        { type: 'public-key', alg: -257 }, // RS256 fallback
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;

  if (!credential || credential.type !== 'public-key') {
    throw new Error('Biometric setup was cancelled.');
  }

  const record: BiometricCredentialRecord = {
    version: 1,
    userEmail: emailLower,
    credentialId: base64UrlEncode(new Uint8Array(credential.rawId)),
    rpId,
    deviceLabel: detectDeviceLabel(navigator.userAgent),
    enrolledAt: new Date().toISOString(),
    lastVerifiedAtMs: Date.now(),
    portalLockEnabled: Boolean(input.portalLockEnabled),
  };

  saveBiometricCredential(record);
  return record;
}

export async function verifyBiometricPasskey(input: {
  userEmail: string;
}): Promise<{
  verified: boolean;
  verifiedAtMs: number;
  deviceLabel: string;
  credentialId: string;
}> {
  const existing = loadBiometricCredential(input.userEmail);
  if (!existing) {
    throw new Error('No biometric passkey enrolled for this email on this device.');
  }
  if (typeof window === 'undefined' || !navigator.credentials?.get) {
    throw new Error('WebAuthn is not available on this device.');
  }
  if (existing.rpId !== window.location.hostname) {
    throw new Error('This passkey was registered on a different domain. Re-enable biometrics on this link.');
  }

  const challenge = generateChallengeBytes(32);
  const expectedChallengeB64 = base64UrlEncode(challenge);
  const credIdBytes = base64UrlDecode(existing.credentialId);

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: toArrayBuffer(challenge),
      rpId: existing.rpId,
      allowCredentials: [
        {
          type: 'public-key',
          id: toArrayBuffer(credIdBytes),
        },
      ],
      userVerification: 'required',
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  if (!assertion || assertion.type !== 'public-key') {
    throw new Error('Biometric verification was cancelled.');
  }

  const returnedId = base64UrlEncode(new Uint8Array(assertion.rawId));
  if (returnedId !== existing.credentialId) {
    throw new Error('Returned biometric credential does not match your enrolled passkey.');
  }

  const response = assertion.response as AuthenticatorAssertionResponse;
  const clientCheck = parseAndValidateClientData(
    response.clientDataJSON,
    expectedChallengeB64,
    window.location.origin,
  );
  if (!clientCheck.ok) {
    throw new Error(clientCheck.reason || 'Authenticator challenge validation failed.');
  }

  const flagsCheck = parseAuthenticatorFlags(response.authenticatorData);
  if (!flagsCheck.ok) {
    throw new Error(flagsCheck.reason || 'User verification flag missing.');
  }

  const verifiedAtMs = Date.now();
  saveBiometricCredential({ ...existing, lastVerifiedAtMs: verifiedAtMs });

  return {
    verified: true,
    verifiedAtMs,
    deviceLabel: existing.deviceLabel,
    credentialId: existing.credentialId,
  };
}
