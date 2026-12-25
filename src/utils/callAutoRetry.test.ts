import test from 'node:test';
import assert from 'node:assert/strict';
import type { CallNoteEntry, FollowUpReminder, LeadContact } from '../types/erp';
import {
  buildAutoRetryOrPostponePlan,
  buildNewReminderFromLeadAutoRetry,
  buildReminderPatchFromAutoRetry,
  computeAttemptStatus,
  computePostponeSlot,
  computeSecondAttemptSlot,
  countConsecutiveMissedAttempts,
} from './callAutoRetry';

const mkNote = (outcome: CallNoteEntry['outcome'], calledAt: string, summaryText = ''): CallNoteEntry => ({
  id: `cn_${calledAt}`,
  calledAt,
  loggedBy: 'Amit',
  outcome,
  spokenLanguage: 'english',
  summaryText: summaryText || outcome,
});

test('countConsecutiveMissedAttempts counts latest misses and resets after a connected call', () => {
  assert.equal(countConsecutiveMissedAttempts([]), 0);
  assert.equal(
    countConsecutiveMissedAttempts([
      mkNote('no_answer', '2026-12-25T10:00:00Z'),
    ]),
    1,
  );
  assert.equal(
    countConsecutiveMissedAttempts([
      mkNote('no_answer', '2026-12-25T10:00:00Z'),
      mkNote('connected', '2026-12-25T09:00:00Z'),
      mkNote('no_answer', '2026-12-25T08:00:00Z'),
    ]),
    1,
  );
  assert.equal(
    countConsecutiveMissedAttempts([
      mkNote('no_answer', '2026-12-25T10:00:00Z'),
      mkNote('no_answer', '2026-12-25T10:20:00Z'),
    ]),
    2,
  );
});

test('computeSecondAttemptSlot adds 15 minutes during day and rolls to next morning after 8:30 PM', () => {
  const midday = new Date(2026, 11, 25, 14, 10, 0);
  const slotDay = computeSecondAttemptSlot(midday, 15);
  assert.equal(slotDay.followUpDate, '2026-12-25');
  assert.equal(slotDay.followUpTime, '14:25');

  const late = new Date(2026, 11, 25, 20, 40, 0);
  const slotNight = computeSecondAttemptSlot(late, 15);
  assert.equal(slotNight.followUpDate, '2026-12-26');
  assert.equal(slotNight.followUpTime, '10:30');
});

test('computePostponeSlot handles later_today, tomorrow, in_2_days, and next_week cleanly', () => {
  const morning = new Date(2026, 11, 25, 10, 0, 0);
  assert.equal(computePostponeSlot(morning, 'later_today').followUpTime, '13:00');
  assert.equal(computePostponeSlot(morning, 'tomorrow').followUpDate, '2026-12-26');
  assert.equal(computePostponeSlot(morning, 'in_2_days').followUpDate, '2026-12-27');
  assert.equal(computePostponeSlot(morning, 'next_week').followUpDate, '2027-01-01');

  const evening = new Date(2026, 11, 25, 18, 30, 0);
  const rolled = computePostponeSlot(evening, 'later_today');
  assert.equal(rolled.followUpDate, '2026-12-26');
  assert.equal(rolled.followUpTime, '11:00');
});

test('buildAutoRetryOrPostponePlan schedules Attempt 2 on first miss and auto-postpones on second miss', () => {
  const now = new Date(2026, 11, 25, 12, 0, 0);

  const plan1 = buildAutoRetryOrPostponePlan({
    businessName: 'Chai Point',
    existingCallUpdates: [],
    wasDisconnectedByOwner: true,
    loggedBy: 'Amit',
    now,
    durationSeconds: 12,
  });
  assert.equal(plan1.action, 'retry_attempt_2');
  assert.equal(plan1.attemptNumber, 1);
  assert.equal(plan1.status, 'upcoming');
  assert.equal(plan1.followUpDate, '2026-12-25');
  assert.equal(plan1.followUpTime, '12:15');
  assert.match(plan1.callEntry.summaryText, /Attempt 1\/2/);
  assert.match(plan1.callEntry.summaryText, /Disconnected by owner/);

  const plan2 = buildAutoRetryOrPostponePlan({
    businessName: 'Chai Point',
    existingCallUpdates: [plan1.callEntry],
    wasDisconnectedByOwner: true,
    postponeOption: 'tomorrow',
    loggedBy: 'Amit',
    now: new Date(2026, 11, 25, 12, 16, 0),
  });
  assert.equal(plan2.action, 'auto_postponed');
  assert.equal(plan2.attemptNumber, 2);
  assert.equal(plan2.status, 'snoozed');
  assert.equal(plan2.followUpDate, '2026-12-26');
  assert.equal(plan2.followUpTime, '11:00');
  assert.match(plan2.callEntry.summaryText, /Auto-Postponed/);

  // Explicit force postpone on attempt 1
  const forced = buildAutoRetryOrPostponePlan({
    businessName: 'Chai Point',
    existingCallUpdates: [],
    wasDisconnectedByOwner: true,
    forcePostpone: true,
    postponeOption: 'in_2_days',
    loggedBy: 'Amit',
    now,
  });
  assert.equal(forced.action, 'auto_postponed');
  assert.equal(forced.followUpDate, '2026-12-27');
});

test('computeAttemptStatus, buildReminderPatchFromAutoRetry, and buildNewReminderFromLeadAutoRetry stay Firestore-rule safe', () => {
  const baseRem: FollowUpReminder = {
    id: 'rem_1',
    ownerId: 'hq',
    leadId: 'ldc_1',
    clientId: '',
    businessName: 'Cafe Roast',
    contactName: 'Riya',
    phone: '9876543210',
    followUpDate: '2026-12-25',
    followUpTime: '11:00',
    clientRemarks: 'Initial',
    nextAction: 'Call Riya',
    priority: 'normal',
    status: 'upcoming',
    assignedTo: 'Amit',
    createdBy: 'Amit',
    notifyAdmin: false,
    callUpdates: [],
  };

  assert.equal(computeAttemptStatus(baseRem).nextAttemptNumber, 1);

  const plan1 = buildAutoRetryOrPostponePlan({
    businessName: 'Cafe Roast',
    existingCallUpdates: baseRem.callUpdates,
    wasDisconnectedByOwner: true,
    loggedBy: 'Amit',
    now: new Date(2026, 11, 25, 11, 0, 0),
  });
  const patch = buildReminderPatchFromAutoRetry(baseRem, plan1);
  assert.equal(patch.status, 'upcoming');
  assert.equal(patch.followUpTime, '11:15');
  assert.equal(patch.callUpdates?.length, 2); // preserves legacy remark too!

  const allowedKeys = new Set([
    'callUpdates',
    'clientRemarks',
    'nextAction',
    'followUpDate',
    'followUpTime',
    'status',
    'lastCallStudyBrief',
  ]);
  for (const key of Object.keys(patch)) {
    assert.equal(allowedKeys.has(key), true, `Unexpected Firestore patch key: ${key}`);
  }

  const nextStatus = computeAttemptStatus({
    callUpdates: patch.callUpdates,
    status: patch.status!,
    nextAction: patch.nextAction!,
  });
  assert.equal(nextStatus.isReadyForSecondAttempt, true);
  assert.equal(nextStatus.nextAttemptNumber, 2);

  const lead: LeadContact = {
    id: 'ldc_99',
    ownerId: 'hq',
    businessName: 'Glow Studio',
    contactPerson: 'Sonia',
    phone: '9988776655',
    email: '',
    area: 'Kolkata',
    category: 'Salon',
    source: 'Cold Call',
    generatedBy: 'Amit',
    status: 'new',
    followUpDate: '',
    estimatedValue: 20000,
    website: '',
    notes: '',
  };
  const newRem = buildNewReminderFromLeadAutoRetry({
    ownerId: 'hq',
    lead,
    plan: plan1,
    assignedTo: 'Amit',
    createdBy: 'Amit',
  });
  assert.equal(newRem.leadId, 'ldc_99');
  assert.equal(newRem.status, 'upcoming');
  assert.equal(newRem.callUpdates?.length, 1);
});
