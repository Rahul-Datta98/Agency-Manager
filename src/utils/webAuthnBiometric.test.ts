import assert from 'node:assert/strict';
import test from 'node:test';
import {
  base64UrlDecode,
  base64UrlEncode,
  DEFAULT_PORTAL_REAUTH_WINDOW_MS,
  detectDeviceLabel,
  formatBiometricCheckInNote,
  formatBiometricError,
  generateChallengeBytes,
  isPortalReauthStale,
  isValidCredentialRecord,
  parseAndValidateClientData,
  parseAuthenticatorFlags,
  storageKeyForEmail,
} from './webAuthnBiometric';

test('base64UrlEncode and base64UrlDecode round-trip cleanly', () => {
  const bytes = new Uint8Array([0, 15, 250, 251, 252, 253, 254, 255, 62, 63]);
  const encoded = base64UrlEncode(bytes);
  assert.ok(!encoded.includes('+'));
  assert.ok(!encoded.includes('/'));
  assert.ok(!encoded.includes('='));
  assert.deepEqual(Array.from(base64UrlDecode(encoded)), Array.from(bytes));
});

test('generateChallengeBytes returns unique cryptographic random bytes', () => {
  const a = base64UrlEncode(generateChallengeBytes(32));
  const b = base64UrlEncode(generateChallengeBytes(32));
  assert.ok(a.length >= 40);
  assert.notEqual(a, b);
});

test('parseAndValidateClientData accepts valid webauthn.get and blocks mismatched challenge/origin', () => {
  const challenge = base64UrlEncode(new Uint8Array(32).fill(7));
  const validJson = new TextEncoder().encode(
    JSON.stringify({
      type: 'webauthn.get',
      challenge,
      origin: 'https://desi-muchads.app',
    }),
  );

  assert.equal(
    parseAndValidateClientData(validJson, challenge, 'https://desi-muchads.app').ok,
    true,
  );
  assert.equal(
    parseAndValidateClientData(validJson, 'wrong-challenge', 'https://desi-muchads.app').ok,
    false,
  );
  assert.equal(
    parseAndValidateClientData(validJson, challenge, 'https://evil.example').ok,
    false,
  );

  const wrongType = new TextEncoder().encode(
    JSON.stringify({
      type: 'webauthn.create',
      challenge,
      origin: 'https://desi-muchads.app',
    }),
  );
  assert.equal(
    parseAndValidateClientData(wrongType, challenge, 'https://desi-muchads.app').ok,
    false,
  );
});

test('parseAuthenticatorFlags enforces both User Present (UP) and User Verified (UV) bits', () => {
  const okData = new Uint8Array(37);
  okData[32] = 0x05; // UP (0x01) + UV (0x04)
  const okRes = parseAuthenticatorFlags(okData);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.userPresent, true);
  assert.equal(okRes.userVerified, true);

  const missingUv = new Uint8Array(37);
  missingUv[32] = 0x01; // UP only
  assert.equal(parseAuthenticatorFlags(missingUv).ok, false);

  const missingUp = new Uint8Array(37);
  missingUp[32] = 0x04; // UV only
  assert.equal(parseAuthenticatorFlags(missingUp).ok, false);

  assert.equal(parseAuthenticatorFlags(new Uint8Array(10)).ok, false);
});

test('isPortalReauthStale enforces re-auth expiry window and rejects missing or future timestamps', () => {
  const now = 1_700_000_000_000;
  assert.equal(isPortalReauthStale(null, DEFAULT_PORTAL_REAUTH_WINDOW_MS, now), true);
  assert.equal(isPortalReauthStale(now - 60_000, DEFAULT_PORTAL_REAUTH_WINDOW_MS, now), false);
  assert.equal(
    isPortalReauthStale(now - DEFAULT_PORTAL_REAUTH_WINDOW_MS - 1, DEFAULT_PORTAL_REAUTH_WINDOW_MS, now),
    true,
  );
  assert.equal(isPortalReauthStale(now + 120_000, DEFAULT_PORTAL_REAUTH_WINDOW_MS, now), true);
});

test('formatBiometricCheckInNote tags notes once without exceeding limit', () => {
  const tagged = formatBiometricCheckInNote('Client shoot', 'iPhone Face/Touch ID');
  assert.equal(tagged, '[Biometric Verified · iPhone Face/Touch ID] Client shoot');
  assert.equal(formatBiometricCheckInNote(tagged, 'iPhone Face/Touch ID'), tagged);
  assert.ok(formatBiometricCheckInNote('x'.repeat(300), 'Android Biometric', 250).length <= 250);
});

test('isValidCredentialRecord, storageKeyForEmail, detectDeviceLabel, and formatBiometricError work cleanly', () => {
  assert.equal(storageKeyForEmail('Staff@Studio.IN '), 'dm_webauthn_bio_v1:staff@studio.in');
  assert.equal(detectDeviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)'), 'iPhone Face/Touch ID');
  assert.equal(detectDeviceLabel('Mozilla/5.0 (Linux; Android 15)'), 'Android Biometric');
  assert.equal(detectDeviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X)'), 'Mac Touch ID');
  assert.equal(detectDeviceLabel('Mozilla/5.0 (Windows NT 10.0)'), 'Windows Hello');

  assert.equal(
    isValidCredentialRecord({
      version: 1,
      userEmail: 'emp@desi.in',
      credentialId: 'abcdefghijklmnop1234',
      rpId: 'desi.in',
      deviceLabel: 'iPhone Face/Touch ID',
      enrolledAt: '2026-12-24T00:00:00Z',
      lastVerifiedAtMs: Date.now(),
      portalLockEnabled: true,
    }),
    true,
  );
  assert.equal(isValidCredentialRecord({ version: 1, userEmail: 'bad' }), false);

  assert.match(formatBiometricError({ name: 'NotAllowedError' }), /cancelled/i);
  assert.match(formatBiometricError({ name: 'SecurityError' }), /preview frame/i);
});
