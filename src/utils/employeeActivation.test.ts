import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildActivationWelcomeMessage,
  buildActivationWhatsAppUrl,
  buildOnboardingChecklist,
  buildSafeActivationPayload,
  deriveEmployeeIdCode,
  generateEmployeeIdCode,
  getAuthCredentialBadgeText,
  getPasswordStrength,
  normalizeEmployeeCode,
  validateEmployeeSignupInputs,
} from './employeeActivation';

describe('employeeActivation utilities', () => {
  it('derives deterministic DM-EMP-XXXX codes', () => {
    const first = deriveEmployeeIdCode('uid_abc123');
    const second = deriveEmployeeIdCode('uid_abc123');
    assert.equal(first, second);
    assert.match(first, /^DM-EMP-\d{4}$/);
  });

  it('generates collision-safe codes when derived code is already taken', () => {
    const base = deriveEmployeeIdCode('uid_collision_test');
    const next = generateEmployeeIdCode([base], 'uid_collision_test');
    assert.notEqual(next, base);
    assert.match(next, /^DM-EMP-\d{4,5}$/);
  });

  it('normalizes custom employee codes safely', () => {
    assert.equal(normalizeEmployeeCode('  emp-09 ', 'seed'), 'EMP-09');
    assert.match(normalizeEmployeeCode('', 'user-1'), /^DM-EMP-\d{4}$/);
  });

  it('validates signup inputs and password strength', () => {
    assert.equal(
      validateEmployeeSignupInputs({
        fullName: 'A',
        email: 'aarav@desimuchads.com',
        password: 'password123',
      }).valid,
      false,
    );
    assert.equal(
      validateEmployeeSignupInputs({
        fullName: 'Aarav Sharma',
        email: 'invalid-email',
        password: 'password123',
      }).valid,
      false,
    );
    assert.equal(
      validateEmployeeSignupInputs({
        fullName: 'Aarav Sharma',
        email: 'aarav@desimuchads.com',
        password: '123',
      }).valid,
      false,
    );
    assert.equal(
      validateEmployeeSignupInputs({
        fullName: 'Aarav Sharma',
        email: 'aarav@desimuchads.com',
        password: 'Password1!',
        phone: '+91 98765 43210',
      }).valid,
      true,
    );

    assert.equal(getPasswordStrength('123').label, 'Too short');
    assert.equal(getPasswordStrength('abcdef').label, 'Weak');
    assert.equal(getPasswordStrength('Abcd1234').label, 'Strong');
  });

  it('builds safe activation payloads without storing any password property', () => {
    const payload = buildSafeActivationPayload({
      ownerId: 'desi_muchads_hq',
      uid: 'uid_new_emp_1',
      employeeCode: 'DM-EMP-4421',
      fullName: '  Riya Kapoor  ',
      email: 'RIYA@DesiMuchads.com',
      phone: ' +91 98200 11223 ',
      department: 'Creative',
      authProvider: 'password',
      emailVerified: false,
    });

    assert.equal(payload.email, 'riya@desimuchads.com');
    assert.equal(payload.fullName, 'Riya Kapoor');
    assert.equal(payload.employeeCode, 'DM-EMP-4421');
    assert.equal(payload.passwordSet, true);
    assert.equal(payload.status, 'pending_approval');
    assert.equal(payload.assignedRole, '');
    assert.equal('password' in payload, false);
    assert.equal(
      getAuthCredentialBadgeText(payload),
      'Email + Password Set (Protected)',
    );
  });

  it('computes onboarding progress accurately', () => {
    const partial = buildOnboardingChecklist({
      accountCreated: true,
      emailVerified: false,
      profileConfirmed: false,
      isApproved: false,
    });
    assert.equal(partial.completedCount, 1);
    assert.equal(partial.percent, 25);
    assert.equal(partial.steps[1].active, true);

    const complete = buildOnboardingChecklist({
      accountCreated: true,
      emailVerified: true,
      profileConfirmed: true,
      isApproved: true,
    });
    assert.equal(complete.completedCount, 4);
    assert.equal(complete.percent, 100);
  });

  it('formats welcome message and WhatsApp URL cleanly', () => {
    const msg = buildActivationWelcomeMessage({
      fullName: 'Riya Kapoor',
      employeeCode: 'DM-EMP-4421',
      email: 'riya@desimuchads.com',
      agencyName: 'Desi Muchads',
      roleLabel: 'Employee',
      appUrl: 'https://app.desimuchads.com',
      authProvider: 'password',
    });
    assert.ok(msg.includes('DM-EMP-4421'));
    assert.ok(msg.includes('riya@desimuchads.com'));
    assert.ok(msg.includes('password you set during signup'));

    const url = buildActivationWhatsAppUrl('9820011223', msg);
    assert.ok(url.startsWith('https://wa.me/919820011223?text='));
  });
});
