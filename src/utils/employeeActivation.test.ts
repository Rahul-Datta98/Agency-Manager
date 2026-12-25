import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildActivationWelcomeMessage,
  buildActivationWhatsAppUrl,
  buildActivationsCsv,
  buildAdminVerifyNudgeMessage,
  buildEmployeePingAdminMessage,
  buildEmployeeStarterKit,
  buildFullLaunchChecklist,
  buildIdBadgeMatrix,
  buildOnboardingChecklist,
  buildSafeActivationPayload,
  computeActivationReadiness,
  computeOnboardingAnalytics,
  deriveEmployeeIdCode,
  generateEmployeeIdCode,
  getAuthCredentialBadgeText,
  getInitials,
  getPasswordStrength,
  isActivationStale,
  matchExistingEmployeeInvite,
  normalizeEmployeeCode,
  resolveSectionsForActivation,
  validateEmployeeSignupInputs,
} from './employeeActivation';
import type { EmployeeActivationRecord } from '../types/erp';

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

  it('formats welcome message, WhatsApp nudges, and URL cleanly', () => {
    const msg = buildActivationWelcomeMessage({
      fullName: 'Riya Kapoor',
      employeeCode: 'DM-EMP-4421',
      email: 'riya@desimuchads.com',
      agencyName: 'Desi Muchads',
      roleLabel: 'Employee',
      appUrl: 'https://app.desimuchads.com',
      authProvider: 'password',
      department: 'Creative',
    });
    assert.ok(msg.includes('DM-EMP-4421'));
    assert.ok(msg.includes('Creative'));
    assert.ok(msg.includes('riya@desimuchads.com'));
    assert.ok(msg.includes('password you set during signup'));

    const url = buildActivationWhatsAppUrl('9820011223', msg);
    assert.ok(url.startsWith('https://wa.me/919820011223?text='));

    const nudge = buildAdminVerifyNudgeMessage({
      fullName: 'Riya Kapoor',
      employeeCode: 'DM-EMP-4421',
      email: 'riya@desimuchads.com',
      agencyName: 'Desi Muchads',
      appUrl: 'https://app.desimuchads.com',
    });
    assert.ok(nudge.includes('DM-EMP-4421'));

    const ping = buildEmployeePingAdminMessage({
      fullName: 'Riya Kapoor',
      employeeCode: 'DM-EMP-4421',
      email: 'riya@desimuchads.com',
      department: 'Creative',
      emailVerified: true,
    });
    assert.ok(ping.includes('Email Verified: Yes'));
  });

  it('resolves department permission templates and full 6-step launch checklist', () => {
    const creativeSections = resolveSectionsForActivation('creative_media', 'Creative', true);
    assert.ok(creativeSections.includes('deliverables'));
    assert.ok(creativeSections.includes('time'));
    const paidSections = resolveSectionsForActivation('creative_media', 'Paid Media', true);
    assert.ok(paidSections.includes('campaigns'));
    assert.ok(paidSections.includes('overview'));
    const clientSections = resolveSectionsForActivation('client_viewer', 'Creative', true);
    assert.deepEqual(clientSections, ['portal', 'deliverables', 'helpdesk']);

    const full = buildFullLaunchChecklist({
      accountCreated: true,
      emailVerified: true,
      profileConfirmed: true,
      bioReady: false,
      handbookAccepted: true,
      isApproved: false,
    });
    assert.equal(full.steps.length, 6);
    assert.equal(full.completedCount, 4);
    assert.equal(full.steps[3].id, 'biometric');
    assert.equal(full.steps[3].active, true);
  });

  it('computes readiness, analytics, stale detection, invite match, CSV, starter kit, and ID matrix', () => {
    const nowMs = Date.now();
    const pendingStale: EmployeeActivationRecord = {
      ownerId: 'desi_muchads_hq',
      uid: 'uid_stale_1',
      employeeCode: 'DM-EMP-1111',
      fullName: 'Kabir Mehta',
      email: 'kabir@desimuchads.com',
      phone: '9876543210',
      department: 'Creative',
      authProvider: 'password',
      passwordSet: true,
      emailVerified: false,
      onboardingCompleted: true,
      status: 'pending_approval',
      assignedRole: '',
      adminNote: '',
      createdAtMs: nowMs - 30 * 60 * 60 * 1000,
      updatedAtMs: nowMs - 30 * 60 * 60 * 1000,
    };
    const approvedNow: EmployeeActivationRecord = {
      ...pendingStale,
      uid: 'uid_ok_2',
      employeeCode: 'DM-EMP-2222',
      fullName: 'Meera Nair',
      email: 'meera@desimuchads.com',
      emailVerified: true,
      status: 'approved',
      assignedRole: 'creative_media',
      createdAtMs: nowMs - 4 * 60 * 60 * 1000,
      updatedAtMs: nowMs - 1 * 60 * 60 * 1000,
    };

    assert.equal(isActivationStale(pendingStale.createdAtMs, nowMs), true);
    assert.equal(isActivationStale(approvedNow.createdAtMs, nowMs), false);

    const match = matchExistingEmployeeInvite(
      pendingStale,
      [],
      [
        {
          id: 'rol_1',
          ownerId: 'desi_muchads_hq',
          name: 'Kabir Mehta',
          email: 'kabir@desimuchads.com',
          role: 'creative_media',
          assignedClientIds: [],
          status: 'invited',
        },
      ],
    );
    assert.equal(match.isMatched, true);
    assert.equal(match.label, 'Matched Team Invite');

    const readiness = computeActivationReadiness(pendingStale, { isMatched: true });
    assert.equal(readiness.readyCount, 3);
    assert.equal(readiness.percent, 75);
    assert.ok(readiness.flags.includes('Matched invite'));

    const stats = computeOnboardingAnalytics([pendingStale, approvedNow], nowMs);
    assert.equal(stats.pending, 1);
    assert.equal(stats.awaitingVerify, 1);
    assert.equal(stats.staleCount, 1);
    assert.equal(stats.approvedThisMonth, 1);
    assert.equal(stats.avgApprovalHours, 3);

    const kit = buildEmployeeStarterKit({
      ownerId: 'desi_muchads_hq',
      activation: approvedNow,
      todayIso: '2026-12-24',
      firstClient: { id: 'cl_1', name: 'Desi Studio Brand' },
      includeTasks: true,
      idPrefix: 'testonb',
    });
    assert.ok(kit.welcomeEvent.title.includes('Meera Nair'));
    assert.equal(kit.starterTasks.length, 3);
    assert.equal(kit.starterTasks[0].clientId, 'cl_1');
    assert.equal(kit.starterTasks[1].dueDate, '2026-12-25');

    const csv = buildActivationsCsv([pendingStale, approvedNow]);
    assert.ok(csv.includes('Employee ID,Full Name,Email'));
    assert.ok(csv.includes('DM-EMP-1111'));
    assert.ok(csv.includes('DM-EMP-2222'));

    assert.equal(getInitials('Riya Kapoor'), 'RK');
    assert.equal(getInitials('Aarav'), 'AA');
    const matrix = buildIdBadgeMatrix('DM-EMP-2222');
    assert.equal(matrix.length, 9);
    assert.equal(matrix[0][0], true);
    assert.equal(matrix[1][1], true);
  });
});
