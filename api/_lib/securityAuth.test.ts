import test from 'node:test';
import assert from 'node:assert/strict';
import {
  __resetSecurityAuthForTests,
  ADMIN_USERNAME,
  checkGeneralApiRateLimit,
  handleAdminChangePassword,
  handleAdminLogin,
  handleAdminLogout,
  handleAdminSetup,
  handleAdminVerify,
  handleAuthStatus,
  handleRevokeAllSessions,
  handleSecurityAudit,
  hashPasswordScrypt,
  maskIp,
  verifyPasswordScrypt,
} from './securityAuth';

test('scrypt password hashing and verification works with unique random salts', () => {
  const samplePass = 'UnitTest!Pass2026';
  const cred1 = hashPasswordScrypt(samplePass);
  const cred2 = hashPasswordScrypt(samplePass);
  assert.notEqual(cred1.salt, cred2.salt);
  assert.notEqual(cred1.hashHex, cred2.hashHex);
  assert.equal(verifyPasswordScrypt(samplePass, cred1), true);
  assert.equal(verifyPasswordScrypt('WrongPassword123', cred1), false);
});

test('first-run admin setup claims once, rejects duplicate setup (403), and issues verifiable Bearer token', () => {
  const prevEnv = process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_PASSWORD;
  __resetSecurityAuthForTests();

  try {
    const statusBefore = handleAuthStatus();
    assert.equal(statusBefore.status, 200);
    assert.equal(statusBefore.body.needsSetup, true);
    assert.equal(statusBefore.body.adminUsername, ADMIN_USERNAME);

    // Reject weak password (< 8 chars)
    const weakRes = handleAdminSetup({ username: ADMIN_USERNAME, password: '123' }, '203.0.113.5');
    assert.equal(weakRes.status, 400);

    // Reject wrong admin username
    const badUserRes = handleAdminSetup(
      { username: 'wrong_user', password: 'StrongTestPassword!9' },
      '203.0.113.5',
    );
    assert.equal(badUserRes.status, 400);

    // Claim valid one-time admin password
    const claimRes = handleAdminSetup(
      { username: ADMIN_USERNAME, password: 'StrongTestPassword!9' },
      '203.0.113.5',
    );
    assert.equal(claimRes.status, 200);
    assert.equal(typeof claimRes.body.token, 'string');
    assert.equal(claimRes.body.username, ADMIN_USERNAME);

    // Second setup attempt must be permanently locked (403)
    const secondClaim = handleAdminSetup(
      { username: ADMIN_USERNAME, password: 'AnotherPassword!9' },
      '203.0.113.5',
    );
    assert.equal(secondClaim.status, 403);

    // Token verification & protected security audit endpoint
    const token = String(claimRes.body.token);
    const verifyOk = handleAdminVerify(`Bearer ${token}`);
    assert.equal(verifyOk.status, 200);
    assert.equal(verifyOk.body.authenticated, true);

    const auditDenied = handleSecurityAudit(null);
    assert.equal(auditDenied.status, 401);

    const auditOk = handleSecurityAudit(`Bearer ${token}`);
    assert.equal(auditOk.status, 200);
    assert.ok(Array.isArray(auditOk.body.events));
    assert.equal((auditOk.body.events as { event: string }[])[0].event, 'ADMIN_SETUP_CLAIMED');
    assert.equal(maskIp('203.0.113.5'), '203.0.*.*');
  } finally {
    if (prevEnv !== undefined) process.env.ADMIN_PASSWORD = prevEnv;
    __resetSecurityAuthForTests();
  }
});

test('brute-force rate limiting locks after 5 failed attempts (429 + Retry-After) and logout/revoke-all invalidate tokens', () => {
  const prevEnv = process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_PASSWORD;
  __resetSecurityAuthForTests();

  try {
    const setup = handleAdminSetup(
      { username: ADMIN_USERNAME, password: 'TestVaultPassword#88' },
      '198.51.100.12',
    );
    assert.equal(setup.status, 200);
    const tokenA = String(setup.body.token);

    // 4 failed attempts return 401 with decreasing attemptsRemaining
    for (let i = 1; i <= 4; i++) {
      const failRes = handleAdminLogin(
        { username: ADMIN_USERNAME, password: 'WrongPassword!' },
        '198.51.100.22',
      );
      assert.equal(failRes.status, 401);
      assert.equal(failRes.body.attemptsRemaining, 5 - i);
    }

    // 5th failed attempt triggers 429 lockout with Retry-After header
    const lockedRes = handleAdminLogin(
      { username: ADMIN_USERNAME, password: 'WrongPassword!' },
      '198.51.100.22',
    );
    assert.equal(lockedRes.status, 429);
    assert.ok(Number(lockedRes.headers?.['Retry-After']) > 0);

    // Even valid password from locked IP is blocked during lockout window
    const blockedValid = handleAdminLogin(
      { username: ADMIN_USERNAME, password: 'TestVaultPassword#88' },
      '198.51.100.22',
    );
    assert.equal(blockedValid.status, 429);

    // Different IP can log in cleanly and receive tokenB
    const loginOk = handleAdminLogin(
      { username: ADMIN_USERNAME, password: 'TestVaultPassword#88' },
      '198.51.100.99',
    );
    assert.equal(loginOk.status, 200);
    const tokenB = String(loginOk.body.token);

    // Logout revokes tokenB only; tokenA stays valid
    const logoutRes = handleAdminLogout(`Bearer ${tokenB}`, '198.51.100.99');
    assert.equal(logoutRes.status, 200);
    assert.equal(handleAdminVerify(`Bearer ${tokenB}`).status, 401);
    assert.equal(handleAdminVerify(`Bearer ${tokenA}`).status, 200);

    // Emergency revoke-all invalidates tokenA too
    const revokeAll = handleRevokeAllSessions(`Bearer ${tokenA}`, '198.51.100.12');
    assert.equal(revokeAll.status, 200);
    assert.equal(handleAdminVerify(`Bearer ${tokenA}`).status, 401);
  } finally {
    if (prevEnv !== undefined) process.env.ADMIN_PASSWORD = prevEnv;
    __resetSecurityAuthForTests();
  }
});

test('general API rate limiter enforces 240 requests per minute window', () => {
  __resetSecurityAuthForTests();
  const ip = '192.0.2.44';
  for (let i = 0; i < 240; i++) {
    const check = checkGeneralApiRateLimit(ip);
    assert.equal(check.allowed, true);
  }
  const blocked = checkGeneralApiRateLimit(ip);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
  __resetSecurityAuthForTests();
});

test('change-password validates current password, rotates scrypt hash, revokes prior tokens, and respects env secret', () => {
  const prevEnv = process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_PASSWORD;
  __resetSecurityAuthForTests();

  try {
    // Unauthenticated call rejected
    assert.equal(
      handleAdminChangePassword(null, { currentPassword: 'a', newPassword: 'NewPassword#2026' }, '198.51.100.1')
        .status,
      401,
    );

    const setup = handleAdminSetup(
      { username: ADMIN_USERNAME, password: 'InitialAdmin#2026' },
      '198.51.100.1',
    );
    assert.equal(setup.status, 200);
    const oldToken = String(setup.body.token);

    // Wrong current password rejected
    const wrongCur = handleAdminChangePassword(
      `Bearer ${oldToken}`,
      { currentPassword: 'WrongCurrent#2026', newPassword: 'RotatedAdmin#2027' },
      '198.51.100.1',
    );
    assert.equal(wrongCur.status, 401);

    // Too short new password rejected
    const shortNew = handleAdminChangePassword(
      `Bearer ${oldToken}`,
      { currentPassword: 'InitialAdmin#2026', newPassword: 'short' },
      '198.51.100.1',
    );
    assert.equal(shortNew.status, 400);

    // Identical new password rejected
    const sameNew = handleAdminChangePassword(
      `Bearer ${oldToken}`,
      { currentPassword: 'InitialAdmin#2026', newPassword: 'InitialAdmin#2026' },
      '198.51.100.1',
    );
    assert.equal(sameNew.status, 400);

    // Successful password change returns fresh token and revokes old token
    const rotated = handleAdminChangePassword(
      `Bearer ${oldToken}`,
      { currentPassword: 'InitialAdmin#2026', newPassword: 'RotatedAdmin#2027' },
      '198.51.100.1',
    );
    assert.equal(rotated.status, 200);
    const newToken = String(rotated.body.token);
    assert.notEqual(newToken, oldToken);
    assert.equal(handleAdminVerify(`Bearer ${oldToken}`).status, 401);
    assert.equal(handleAdminVerify(`Bearer ${newToken}`).status, 200);

    // Old password fails login, new password succeeds
    const oldLogin = handleAdminLogin(
      { username: ADMIN_USERNAME, password: 'InitialAdmin#2026' },
      '198.51.100.2',
    );
    assert.equal(oldLogin.status, 401);

    const newLogin = handleAdminLogin(
      { username: ADMIN_USERNAME, password: 'RotatedAdmin#2027' },
      '198.51.100.3',
    );
    assert.equal(newLogin.status, 200);

    // Audit records ADMIN_PASSWORD_CHANGED
    const audit = handleSecurityAudit(`Bearer ${newToken}`);
    assert.equal(audit.status, 200);
    const events = audit.body.events as { event: string }[];
    assert.ok(events.some((e) => e.event === 'ADMIN_PASSWORD_CHANGED'));

    // When ADMIN_PASSWORD env var is set, runtime password changes are blocked (403)
    process.env.ADMIN_PASSWORD = 'EnvLockedSecret#2028';
    const envBlocked = handleAdminChangePassword(
      `Bearer ${newToken}`,
      { currentPassword: 'RotatedAdmin#2027', newPassword: 'AnotherPass#2029' },
      '198.51.100.1',
    );
    assert.equal(envBlocked.status, 403);
  } finally {
    if (prevEnv !== undefined) {
      process.env.ADMIN_PASSWORD = prevEnv;
    } else {
      delete process.env.ADMIN_PASSWORD;
    }
    __resetSecurityAuthForTests();
  }
});
