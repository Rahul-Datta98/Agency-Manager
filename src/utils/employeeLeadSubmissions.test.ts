import test from 'node:test';
import assert from 'node:assert/strict';
import type { EmployeeLeadSubmission, OwnerNote } from '../types/erp';
import {
  buildDealFromSubmission,
  buildFollowUpFromSubmission,
  buildLeadContactFromSubmission,
  buildNewEmployeeLeadSubmission,
  buildSubmissionLookupByLeadId,
  buildSubmissionPatchForResubmit,
  clampEstimatedValue,
  computeEmployeeDailyGoalProgress,
  filterSubmissionsByOwnerTab,
  sortActiveNoticesForPriorityBar,
  summarizeEmployeeLeadSubmissions,
} from './employeeLeadSubmissions';

test('buildNewEmployeeLeadSubmission enforces pending_review and lowercase email', () => {
  const rec = buildNewEmployeeLeadSubmission({
    ownerId: 'desi_muchads_hq',
    draft: {
      businessName: 'Spice Route Cafe',
      contactPerson: 'Rohan',
      phone: '9876543210',
      area: 'Bandra',
      category: 'Hospitality',
      source: 'Cold Call',
      estimatedValue: 45000.6,
      notes: 'Interested in reels package',
      urgency: 'urgent',
    },
    submittedByName: 'Amit Sales',
    submittedByEmail: 'Amit@DesiMuchads.com',
    nowIso: '2026-12-25T10:00:00.000Z',
  });

  assert.equal(rec.status, 'pending_review');
  assert.equal(rec.submittedByEmail, 'amit@desimuchads.com');
  assert.equal(rec.estimatedValue, 45001);
  assert.equal(rec.ownerNote, '');
  assert.equal(rec.reviewedBy, '');
  assert.equal(rec.linkedReminderId, '');
  assert.equal(rec.linkedDealId, '');
  assert.equal(rec.urgency, 'urgent');
});

test('buildNewEmployeeLeadSubmission rejects empty business name or invalid email', () => {
  assert.throws(() =>
    buildNewEmployeeLeadSubmission({
      ownerId: 'hq',
      draft: { businessName: '   ' },
      submittedByName: 'Amit',
      submittedByEmail: 'amit@x.com',
    }),
  );
  assert.throws(() =>
    buildNewEmployeeLeadSubmission({
      ownerId: 'hq',
      draft: { businessName: 'Test Co' },
      submittedByName: 'Amit',
      submittedByEmail: 'invalid-email',
    }),
  );
});

test('clampEstimatedValue guards against negatives, NaN, and huge values', () => {
  assert.equal(clampEstimatedValue(-50), 0);
  assert.equal(clampEstimatedValue('abc'), 0);
  assert.equal(clampEstimatedValue(999999999999), 100000000);
  assert.equal(clampEstimatedValue(12500.4), 12500);
});

test('summarize and filter owner review box tabs correctly', () => {
  const mk = (
    id: string,
    status: EmployeeLeadSubmission['status'],
    urgency: EmployeeLeadSubmission['urgency'],
    value = 10000,
  ): EmployeeLeadSubmission => ({
    id,
    ownerId: 'hq',
    businessName: `Lead ${id}`,
    contactPerson: 'Owner',
    phone: '9999999999',
    email: '',
    area: 'Indiranagar',
    category: 'Cafe',
    source: 'Cold Call',
    estimatedValue: value,
    website: '',
    notes: '',
    urgency,
    status,
    submittedByName: 'Rep',
    submittedByEmail: 'rep@dm.com',
    submittedAtIso: `2026-12-25T10:0${id}:00.000Z`,
    sourceLeadId: '',
    ownerNote: '',
    reviewedBy: '',
    reviewedAtIso: '',
    linkedReminderId: '',
    linkedDealId: '',
    linkedLeadId: '',
  });

  const rows = [
    mk('1', 'pending_review', 'normal'),
    mk('2', 'pending_review', 'urgent'),
    mk('3', 'sent_to_followup', 'normal'),
    mk('4', 'sent_to_pipeline', 'normal', 50000),
    mk('5', 'sent_to_both', 'urgent', 70000),
    mk('6', 'returned', 'low'),
  ];

  const summary = summarizeEmployeeLeadSubmissions(rows);
  assert.equal(summary.pending, 2);
  assert.equal(summary.urgentPending, 1);
  assert.equal(summary.followup, 2);
  assert.equal(summary.pipeline, 2);
  assert.equal(summary.returned, 1);
  assert.equal(summary.totalPipelineValue, 120000);

  const pendingSorted = filterSubmissionsByOwnerTab(rows, 'pending');
  assert.equal(pendingSorted[0].id, '2'); // urgent first
  assert.equal(filterSubmissionsByOwnerTab(rows, 'followup').length, 2);
  assert.equal(filterSubmissionsByOwnerTab(rows, 'pipeline').length, 2);
  assert.equal(filterSubmissionsByOwnerTab(rows, 'returned').length, 1);
  assert.equal(filterSubmissionsByOwnerTab(rows, 'pending', 'Lead 1').length, 1);
});

test('buildFollowUpFromSubmission, buildLeadContactFromSubmission, and buildDealFromSubmission map fields cleanly', () => {
  const sub = buildNewEmployeeLeadSubmission({
    ownerId: 'hq',
    draft: {
      businessName: 'Studio Aura',
      contactPerson: 'Meera',
      phone: '9820011223',
      email: 'meera@aura.in',
      area: 'Kolkata',
      category: 'Fashion',
      source: 'Instagram / DM',
      estimatedValue: 85000,
      notes: 'Needs Diwali launch film',
      urgency: 'urgent',
    },
    submittedByName: 'Priya',
    submittedByEmail: 'priya@dm.com',
  });

  const rem = buildFollowUpFromSubmission({
    submission: sub,
    ownerId: 'hq',
    followUpDate: '2026-12-26',
    followUpTime: '14:30',
    assignedTo: 'Owner',
    createdBy: 'Owner',
    ownerNote: 'Quote premium package',
  });
  assert.equal(rem.status, 'upcoming');
  assert.equal(rem.priority, 'urgent');
  assert.equal(rem.followUpDate, '2026-12-26');
  assert.equal(rem.followUpTime, '14:30');
  assert.match(rem.clientRemarks, /Owner Note: Quote premium package/);

  const lead = buildLeadContactFromSubmission({
    submission: sub,
    ownerId: 'hq',
    followUpDate: '2026-12-26',
  });
  assert.equal(lead.status, 'qualified');
  assert.equal(lead.estimatedValue, 85000);
  assert.equal(lead.generatedBy, 'Priya');

  const deal = buildDealFromSubmission({
    submission: sub,
    ownerId: 'hq',
    ownerNote: 'High intent',
  });
  assert.equal(deal.stage, 'lead');
  assert.equal(deal.value, 85000);
  assert.equal(deal.probability, 40);
  assert.match(deal.notes, /High intent/);
});

test('buildSubmissionPatchForResubmit resets status to pending_review without mutating owner fields', () => {
  const patch = buildSubmissionPatchForResubmit({
    businessName: 'Updated Co',
    phone: '9998887776',
    urgency: 'normal',
  });
  assert.equal(patch.status, 'pending_review');
  assert.equal('ownerNote' in patch, false);
  assert.equal('reviewedBy' in patch, false);
});

test('sortActiveNoticesForPriorityBar puts pinned and P1 notices first and excludes resolved', () => {
  const mkNote = (
    id: string,
    status: OwnerNote['status'],
    pinned: boolean,
    priorityLevel: OwnerNote['priorityLevel'],
    updatedAtMs: number,
  ): OwnerNote => ({
    id,
    ownerId: 'hq',
    title: `Notice ${id}`,
    details: '',
    severity: priorityLevel === 'p1_critical' ? 'urgent' : 'minor',
    priorityLevel,
    category: 'Urgent Work',
    status,
    pinned,
    targetOwner: '',
    handledBy: '',
    createdBy: 'Owner',
    resolvedBy: '',
    discussionLog: [],
    updatedAtMs,
  });

  const sorted = sortActiveNoticesForPriorityBar([
    mkNote('low', 'open', false, 'p4_low', 100),
    mkNote('resolved', 'resolved', true, 'p1_critical', 999),
    mkNote('p2', 'open', false, 'p2_high', 200),
    mkNote('p1', 'open', false, 'p1_critical', 50),
    mkNote('pinned', 'open', true, 'p3_normal', 10),
  ]);

  assert.deepEqual(
    sorted.map((n) => n.id),
    ['pinned', 'p1', 'p2', 'low'],
  );
});

test('buildSubmissionLookupByLeadId keeps the latest submission per lead ID', () => {
  const s1 = buildNewEmployeeLeadSubmission({
    ownerId: 'hq',
    draft: { businessName: 'Old', sourceLeadId: 'ldc_1' },
    submittedByName: 'A',
    submittedByEmail: 'a@dm.com',
    nowIso: '2026-12-24T10:00:00.000Z',
  });
  const s2 = buildNewEmployeeLeadSubmission({
    ownerId: 'hq',
    draft: { businessName: 'New', sourceLeadId: 'ldc_1' },
    submittedByName: 'A',
    submittedByEmail: 'a@dm.com',
    nowIso: '2026-12-25T10:00:00.000Z',
  });
  const map = buildSubmissionLookupByLeadId([s1, s2]);
  assert.equal(map.get('ldc_1')?.businessName, 'New');
});

test('computeEmployeeDailyGoalProgress clamps percentages between 0 and 100', () => {
  const prog = computeEmployeeDailyGoalProgress({
    todayCalls: 10,
    callGoal: 20,
    leadsSentToday: 8,
    leadGoal: 5,
    openTasksCompletedToday: 0,
    taskGoal: 4,
  });
  assert.equal(prog.callsPct, 50);
  assert.equal(prog.leadsPct, 100);
  assert.equal(prog.tasksPct, 0);
  assert.equal(prog.overallPct, 50);
});

test('called-lead detection and batch submission builders carry call timing and notes cleanly', async () => {
  const {
    buildSubmissionFromLeadWithCallContext,
    buildSubmissionFromReminder,
    formatShortDuration,
    getLatestCallSummaryForLead,
    hasRecordedCallForLead,
    hasRecordedCallForReminder,
    isSubmissionAlreadyPendingForLead,
  } = await import('./employeeLeadSubmissions');

  const lead = {
    id: 'ldc_42',
    ownerId: 'hq',
    businessName: 'Masala Club',
    contactPerson: 'Vikram',
    phone: '+91 98765 43210',
    email: 'vikram@masala.in',
    area: 'Park Street',
    category: 'Restaurant',
    source: 'Cold Call' as const,
    generatedBy: 'Amit',
    status: 'new' as const,
    followUpDate: '2026-12-26',
    estimatedValue: 35000,
    website: '',
    notes: 'Initial note',
  };

  const rem = {
    id: 'rem_9',
    ownerId: 'hq',
    leadId: '',
    clientId: '',
    businessName: 'Masala Club',
    contactName: 'Vikram',
    phone: '9876543210',
    followUpDate: '2026-12-26',
    followUpTime: '17:00',
    clientRemarks: 'Send quote',
    nextAction: 'Share reels deck',
    priority: 'urgent' as const,
    status: 'upcoming' as const,
    assignedTo: 'Amit',
    createdBy: 'Amit',
    notifyAdmin: true,
    callUpdates: [
      {
        id: 'cn_1',
        calledAt: '2026-12-25T10:00:00.000Z',
        outcome: 'interested' as const,
        summaryText: '[02m 15s] Liked portfolio, asked for 10% discount',
        spokenLanguage: 'hinglish' as const,
        loggedBy: 'Amit',
      },
      {
        id: 'cn_2',
        calledAt: '2026-12-25T11:30:00.000Z',
        outcome: 'callback' as const,
        summaryText: '[01m 05s] Call day after tomorrow evening',
        spokenLanguage: 'hindi' as const,
        loggedBy: 'Amit',
      },
    ],
  };

  assert.equal(formatShortDuration(45), '45s');
  assert.equal(formatShortDuration(200), '3m 20s');
  assert.equal(formatShortDuration(120), '2m');
  assert.equal(hasRecordedCallForReminder(rem), true);
  assert.equal(hasRecordedCallForLead(lead, [rem]), true);

  const summary = getLatestCallSummaryForLead(lead, [rem]);
  assert.equal(summary.callCount, 2);
  assert.equal(summary.totalDurationSec, 200);
  assert.equal(summary.latestOutcome, 'callback');
  assert.equal(summary.latestNote, '[01m 05s] Call day after tomorrow evening');

  const leadSub = buildSubmissionFromLeadWithCallContext({
    ownerId: 'hq',
    lead,
    reminders: [rem],
    extraNote: 'Hot lead for Q1',
    submittedByName: 'Amit',
    submittedByEmail: 'amit@dm.com',
  });
  assert.equal(leadSub.status, 'pending_review');
  assert.equal(leadSub.sourceLeadId, 'ldc_42');
  assert.match(leadSub.notes, /Called 2x \(3m 20s talk time\)/);
  assert.match(leadSub.notes, /Call day after tomorrow evening/);
  assert.match(leadSub.notes, /Hot lead for Q1/);

  const remSub = buildSubmissionFromReminder({
    ownerId: 'hq',
    reminder: rem,
    submittedByName: 'Amit',
    submittedByEmail: 'amit@dm.com',
  });
  assert.equal(remSub.urgency, 'urgent');
  assert.match(remSub.notes, /Share reels deck/);

  assert.equal(isSubmissionAlreadyPendingForLead('ldc_42', 'Masala Club', [leadSub]), true);
  assert.equal(
    isSubmissionAlreadyPendingForLead('other', 'Different Cafe', [leadSub]),
    false,
  );
  assert.equal(
    isSubmissionAlreadyPendingForLead('ldc_42', 'Masala Club', [
      { ...leadSub, status: 'returned' },
    ]),
    false,
  );
});
