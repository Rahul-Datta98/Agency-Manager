import test from 'node:test';
import assert from 'node:assert/strict';
import type { OwnerNote } from '../types/erp';
import {
  appendOwnerDiscussionReply,
  buildOwnerNoteSignature,
  buildOwnerPushMessage,
  collectOwnerNoteCategories,
  filterOwnerNotes,
  findNewRemoteOwnerNotes,
  findRemoteOwnerNoteChanges,
  formatOwnerDiscussionEntry,
  normalizeOwnerPhoneNumber,
  parseOwnerDiscussionEntry,
  resolveOwnerNotePriority,
  sanitizeOwnerNoteCategory,
  sanitizeOwnerNoteInput,
  sanitizeOwnerPhoneTargetInput,
  shouldPushToOwnerTarget,
  summarizeOwnerNoteCategories,
  summarizeOwnerNotePriorities,
  summarizeOwnerNotes,
} from './ownerNotes';

function makeNote(overrides: Partial<OwnerNote>): OwnerNote {
  return {
    id: 'own_1',
    ownerId: 'desi_muchads_hq',
    title: 'Client Escalation',
    details: 'Review campaign ROAS drop before 5 PM.',
    severity: 'urgent',
    category: 'Urgent Work',
    status: 'open',
    pinned: false,
    targetOwner: 'All Owners',
    handledBy: '',
    createdBy: 'Devbrat',
    resolvedBy: '',
    discussionLog: [],
    updatedAtMs: 1000,
    ...overrides,
  };
}

test('summarizeOwnerNotes counts urgent, minor, pinned, and resolved notes accurately', () => {
  const notes = [
    makeNote({ id: '1', severity: 'urgent', status: 'open', pinned: true }),
    makeNote({ id: '2', severity: 'urgent', status: 'acknowledged', pinned: false }),
    makeNote({ id: '3', severity: 'minor', status: 'open', pinned: true }),
    makeNote({ id: '4', severity: 'urgent', status: 'resolved', pinned: true }),
  ];

  const summary = summarizeOwnerNotes(notes);
  assert.deepEqual(summary, {
    totalCount: 4,
    openCount: 3,
    urgentOpenCount: 2,
    minorOpenCount: 1,
    resolvedCount: 1,
    pinnedOpenCount: 2,
  });
});

test('filterOwnerNotes sorts pinned urgent first, open urgent second, minor next, resolved last', () => {
  const notes = [
    makeNote({ id: 'resolved_u', severity: 'urgent', status: 'resolved', pinned: true, updatedAtMs: 9999 }),
    makeNote({ id: 'minor_open', severity: 'minor', status: 'open', pinned: false, updatedAtMs: 5000 }),
    makeNote({ id: 'urgent_open', severity: 'urgent', status: 'open', pinned: false, updatedAtMs: 2000 }),
    makeNote({ id: 'minor_pin', severity: 'minor', status: 'open', pinned: true, updatedAtMs: 1000 }),
    makeNote({ id: 'urgent_pin', severity: 'urgent', status: 'open', pinned: true, updatedAtMs: 500 }),
  ];

  const ordered = filterOwnerNotes(notes, { tab: 'all' }).map((n) => n.id);
  assert.deepEqual(ordered, ['urgent_pin', 'urgent_open', 'minor_pin', 'minor_open', 'resolved_u']);

  const onlyUrgent = filterOwnerNotes(notes, { tab: 'urgent' }).map((n) => n.id);
  assert.deepEqual(onlyUrgent, ['urgent_pin', 'urgent_open']);

  const onlyMinor = filterOwnerNotes(notes, { tab: 'minor' }).map((n) => n.id);
  assert.deepEqual(onlyMinor, ['minor_pin', 'minor_open']);

  const onlyResolved = filterOwnerNotes(notes, { tab: 'resolved' }).map((n) => n.id);
  assert.deepEqual(onlyResolved, ['resolved_u']);
});

test('filterOwnerNotes orders Priority Listings strictly P1 -> P2 -> P3 -> P4 regardless of minor/pin', () => {
  const notes = [
    makeNote({ id: 'p4', severity: 'minor', priorityLevel: 'p4_low', pinned: true }),
    makeNote({ id: 'p2', severity: 'minor', priorityLevel: 'p2_high', pinned: false }),
    makeNote({ id: 'p3', severity: 'minor', priorityLevel: 'p3_normal', pinned: true }),
    makeNote({ id: 'p1', severity: 'urgent', priorityLevel: 'p1_critical', pinned: false }),
  ];

  const ordered = filterOwnerNotes(notes, { tab: 'all' }).map((n) => n.id);
  assert.deepEqual(ordered, ['p1', 'p2', 'p3', 'p4']);
  assert.equal(resolveOwnerNotePriority(makeNote({ severity: 'minor' })), 'p3_normal');
  assert.deepEqual(summarizeOwnerNotePriorities(notes), { p1: 1, p2: 1, p3: 1, p4: 1 });
});

test('filterOwnerNotes filters by category, priority, and text across title, handler, and discussionLog', () => {
  const notes = [
    makeNote({
      id: 'a',
      title: 'GST Settlement Review',
      category: 'Finance & Cashflow',
      priorityLevel: 'p2_high',
      handledBy: 'Rohan',
      discussionLog: ['Rohan · 11:00 | Verified Razorpay payout batch'],
    }),
    makeNote({
      id: 'b',
      title: 'Studio Shoot Delay',
      category: 'Operations',
      priorityLevel: 'p3_normal',
      handledBy: '',
    }),
  ];

  assert.deepEqual(
    filterOwnerNotes(notes, { category: 'Finance & Cashflow' }).map((n) => n.id),
    ['a'],
  );
  assert.deepEqual(
    filterOwnerNotes(notes, { priority: 'p2_high' }).map((n) => n.id),
    ['a'],
  );
  assert.deepEqual(
    filterOwnerNotes(notes, { query: 'razorpay' }).map((n) => n.id),
    ['a'],
  );
  assert.deepEqual(
    filterOwnerNotes(notes, { query: 'rohan' }).map((n) => n.id),
    ['a'],
  );
});

test('formatOwnerDiscussionEntry and parseOwnerDiscussionEntry round-trip cleanly and enforce limits', () => {
  const date = new Date(2026, 11, 16, 9, 5);
  const formatted = formatOwnerDiscussionEntry('Co-Owner', 'Confirmed budget increase', date);
  assert.equal(formatted, 'Co-Owner · 09:05 | Confirmed budget increase');

  const parsed = parseOwnerDiscussionEntry(formatted);
  assert.deepEqual(parsed, {
    author: 'Co-Owner',
    timeLabel: '09:05',
    text: 'Confirmed budget increase',
  });

  let log: string[] = [];
  for (let i = 0; i < 20; i += 1) {
    log = appendOwnerDiscussionReply(log, 'Owner', `Update #${i}`, date);
  }
  assert.equal(log.length, 15);
  assert.ok(log[log.length - 1].endsWith('Update #19'));
});

test('sanitizeOwnerNoteInput truncates oversized fields to Firestore blueprint bounds', () => {
  const sanitized = sanitizeOwnerNoteInput({
    id: 'own_test',
    ownerId: 'desi_muchads_hq',
    title: 'A'.repeat(250),
    details: 'B'.repeat(2000),
    severity: 'urgent',
    category: 'Client Escalation',
    createdBy: 'Owner',
    discussionLog: Array.from({ length: 22 }, (_, i) => `Msg ${i} ` + 'x'.repeat(260)),
  });

  assert.equal(sanitized.title.length, 160);
  assert.equal(sanitized.details.length, 1200);
  assert.equal(sanitized.discussionLog.length, 15);
  assert.ok(sanitized.discussionLog.every((item) => item.length <= 220));
});

test('normalizeOwnerPhoneNumber and sanitizeOwnerPhoneTargetInput normalize Indian and international numbers', () => {
  assert.equal(normalizeOwnerPhoneNumber('98201 11223').normalized, '+919820111223');
  assert.equal(normalizeOwnerPhoneNumber('09820111223').normalized, '+919820111223');
  assert.equal(normalizeOwnerPhoneNumber('+1 (415) 555-0199').normalized, '+14155550199');
  assert.equal(normalizeOwnerPhoneNumber('123').valid, false);

  const res = sanitizeOwnerPhoneTargetInput({
    id: 'opt_1',
    ownerId: 'desi_muchads_hq',
    ownerName: 'Devbrat',
    phoneNumber: '98201-11223',
    channel: 'sms_whatsapp',
    minPriority: 'all',
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.target.phoneNumber, '+919820111223');
  }
});

test('shouldPushToOwnerTarget and buildOwnerPushMessage respect triggers and priority filters', () => {
  const p3Minor = makeNote({
    title: 'Monthly GST Filing Note',
    severity: 'minor',
    priorityLevel: 'p3_normal',
    pushNotifyOnCreate: true,
    pushNotifyOnUpdate: true,
  });
  const p2High = makeNote({
    title: 'Campaign Pause Approval',
    severity: 'minor',
    priorityLevel: 'p2_high',
  });

  assert.equal(
    shouldPushToOwnerTarget(p3Minor, { enabled: true, minPriority: 'p1_p2_urgent' }, 'created'),
    false,
  );
  assert.equal(
    shouldPushToOwnerTarget(p2High, { enabled: true, minPriority: 'p1_p2_urgent' }, 'updated'),
    true,
  );
  assert.equal(
    shouldPushToOwnerTarget(p3Minor, { enabled: false, minPriority: 'all' }, 'created'),
    false,
  );

  const msg = buildOwnerPushMessage(p2High, 'updated');
  assert.ok(msg.includes('[P2 IMPORTANT · UPDATED]'));
  assert.ok(msg.includes('Campaign Pause Approval'));
});

test('findNewRemoteOwnerNotes and findRemoteOwnerNoteChanges detect both creations and updates while ignoring local echoes', () => {
  const n1 = makeNote({ id: 'seen_1', title: 'Initial Title', updatedAtMs: 100 });
  const n2 = makeNote({ id: 'local_2', title: 'Local Created', updatedAtMs: 200 });
  const n3 = makeNote({ id: 'remote_3', title: 'Remote New', updatedAtMs: 300 });

  const fresh = findNewRemoteOwnerNotes(
    [n1, n2, n3],
    new Set(['seen_1']),
    new Set(['local_2']),
  );
  assert.deepEqual(fresh.map((n) => n.id), ['remote_3']);

  const prevSigs = new Map<string, string>([['seen_1', buildOwnerNoteSignature(n1)]]);
  const n1Updated = makeNote({ id: 'seen_1', title: 'Updated Headline', updatedAtMs: 400 });
  const localSigs = new Set<string>([`local_2::${buildOwnerNoteSignature(n2)}`]);

  const changes = findRemoteOwnerNoteChanges([n1Updated, n2, n3], prevSigs, localSigs);
  assert.deepEqual(
    changes.map((c) => `${c.note.id}:${c.trigger}`),
    ['seen_1:updated', 'remote_3:created'],
  );
});

test('sanitizeOwnerNoteCategory and custom department tags normalize, preserve, merge, and count accurately', () => {
  assert.equal(sanitizeOwnerNoteCategory('  Media   Buying\n\t '), 'Media Buying');
  assert.equal(sanitizeOwnerNoteCategory('   ', 'Urgent Work'), 'Urgent Work');
  assert.equal(sanitizeOwnerNoteCategory('X'.repeat(80)).length, 48);

  const customNote = sanitizeOwnerNoteInput({
    id: 'own_dept_1',
    ownerId: 'desi_muchads_hq',
    title: 'Approve Retainer Legal Addendum',
    details: 'Counsel sign-off needed by 4 PM.',
    severity: 'urgent',
    category: '  PR & Events  ',
    createdBy: 'Owner',
  });
  assert.equal(customNote.category, 'PR & Events');

  const financialNote = makeNote({
    id: 'fin_1',
    severity: 'urgent',
    category: 'Financial',
  });
  const legalNote = makeNote({
    id: 'leg_1',
    severity: 'minor',
    category: 'Legal',
  });
  const hrResolved = makeNote({
    id: 'hr_1',
    severity: 'urgent',
    category: 'HR',
    status: 'resolved',
  });

  const merged = collectOwnerNoteCategories([customNote, financialNote], ['pr & events', 'Compliance']);
  assert.ok(merged.includes('Financial'));
  assert.ok(merged.includes('Legal'));
  assert.ok(merged.includes('Media Buying'));
  assert.ok(merged.includes('HR'));
  assert.ok(merged.includes('Compliance'));
  assert.equal(merged.filter((c) => c.toLowerCase() === 'pr & events').length, 1);

  assert.deepEqual(
    filterOwnerNotes([customNote, financialNote, legalNote, hrResolved], {
      tab: 'urgent',
      category: 'financial',
    }).map((n) => n.id),
    ['fin_1'],
  );

  const counts = summarizeOwnerNoteCategories(
    [customNote, financialNote, legalNote, hrResolved],
    ['Financial', 'Legal', 'HR', 'PR & Events'],
    false,
  );
  assert.deepEqual(
    counts.map((c) => `${c.category}:${c.count}/${c.urgentCount}`),
    ['Financial:1/1', 'Legal:1/0', 'HR:0/0', 'PR & Events:1/1'],
  );
});
