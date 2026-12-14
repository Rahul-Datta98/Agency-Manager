import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChatterLog } from '../types/erp';
import {
  buildLiveChangeMessage,
  describePatchChanges,
  filterActivityLogsByScope,
  findNewRemoteActivityLogs,
  formatActorLabel,
  formatRelativeActivityTime,
  mapRecordTypeToNav,
  sanitizeLiveLogFields,
} from './liveActivity';

function makeLog(overrides: Partial<ChatterLog> = {}): ChatterLog {
  return {
    id: 'cht_1',
    ownerId: 'desi_muchads_hq',
    channel: 'record-note',
    recordType: 'client',
    recordId: 'cli_1',
    recordTitle: 'Chai Point Cafe',
    author: 'Riya Sharma (riya@agency.com)',
    message: 'Added CRM Client "Chai Point Cafe"',
    logType: 'note',
    activityDueDate: '',
    done: false,
    updatedAtMs: 1_700_000_000_000,
    ...overrides,
  };
}

test('formatActorLabel formats display name + lowercase email and enforces 100-char limit', () => {
  assert.equal(
    formatActorLabel('Deepak Datt', 'DDatt280@Gmail.com'),
    'Deepak Datt (ddatt280@gmail.com)',
  );
  assert.equal(formatActorLabel('', 'member@desimuchads.in'), 'member@desimuchads.in');
  assert.equal(formatActorLabel('member@desimuchads.in', 'member@desimuchads.in'), 'member@desimuchads.in');
  assert.equal(formatActorLabel('', ''), 'Team Member');

  const longActor = formatActorLabel('A'.repeat(80), 'verylongemailaddress@desimuchads.com');
  assert.equal(longActor.length, 100);
});

test('describePatchChanges outputs clear before -> after diffs and ignores unchanged fields', () => {
  const prev = {
    name: 'Chai Point',
    status: 'active',
    monthlyRetainer: 25000,
    accountManager: 'Deepak',
  };
  const diff = describePatchChanges(
    prev,
    { status: 'paused', monthlyRetainer: 45000, accountManager: 'Deepak' },
    [
      { key: 'status', label: 'Status' },
      { key: 'monthlyRetainer', label: 'Retainer', format: 'currency' },
      { key: 'accountManager', label: 'AM' },
    ],
    'INR',
  );
  assert.match(diff, /Status: active → paused/);
  assert.match(diff, /Retainer: .*25,000 → .*45,000/);
  assert.doesNotMatch(diff, /AM:/);
});

test('buildLiveChangeMessage and sanitizeLiveLogFields enforce Firestore schema bounds', () => {
  const msg = buildLiveChangeMessage('Updated', 'Client', 'Chai Point', 'Status: active → paused');
  assert.equal(msg, 'Updated Client "Chai Point" — Status: active → paused');

  const sanitized = sanitizeLiveLogFields({
    recordType: 'x'.repeat(60),
    recordId: 'i'.repeat(180),
    recordTitle: 't'.repeat(220),
    author: 'a'.repeat(150),
    message: 'm'.repeat(1500),
  });
  assert.equal(sanitized.recordType.length, 40);
  assert.equal(sanitized.recordId.length, 128);
  assert.equal(sanitized.recordTitle.length, 160);
  assert.equal(sanitized.author.length, 100);
  assert.equal(sanitized.message.length, 1000);
});

test('mapRecordTypeToNav routes CRM sub-tabs and ERP modules accurately', () => {
  assert.deepEqual(mapRecordTypeToNav('client'), {
    nav: 'crm',
    crmSubTab: 'clients',
    label: 'CRM Client',
    scope: 'crm',
  });
  assert.deepEqual(mapRecordTypeToNav('lead'), {
    nav: 'crm',
    crmSubTab: 'sheet',
    label: 'Lead Sheet',
    scope: 'crm',
  });
  assert.equal(mapRecordTypeToNav('invoice').nav, 'finance');
  assert.equal(mapRecordTypeToNav('calendar').nav, 'calendar');
  assert.equal(mapRecordTypeToNav('task').nav, 'deliverables');
});

test('findNewRemoteActivityLogs ignores seen and locally emitted logs and returns newest remote changes first', () => {
  const logs = [
    makeLog({ id: 'cht_seen', updatedAtMs: 100 }),
    makeLog({ id: 'cht_local', updatedAtMs: 300 }),
    makeLog({ id: 'cht_remote_old', author: 'pc@mail.com', updatedAtMs: 200 }),
    makeLog({ id: 'cht_remote_new', author: 'mobile@mail.com', updatedAtMs: 500 }),
  ];

  const remote = findNewRemoteActivityLogs(
    logs,
    new Set(['cht_seen']),
    new Set(['cht_local']),
  );

  assert.deepEqual(
    remote.map((r) => r.id),
    ['cht_remote_new', 'cht_remote_old'],
  );
});

test('filterActivityLogsByScope filters by department and sorts newest-first', () => {
  const logs = [
    makeLog({ id: 'crm_1', recordType: 'client', updatedAtMs: 100 }),
    makeLog({ id: 'fin_1', recordType: 'invoice', updatedAtMs: 300 }),
    makeLog({ id: 'crm_2', recordType: 'lead', updatedAtMs: 400 }),
    makeLog({ id: 'del_1', recordType: 'task', updatedAtMs: 200 }),
  ];

  assert.deepEqual(
    filterActivityLogsByScope(logs, 'all').map((l) => l.id),
    ['crm_2', 'fin_1', 'del_1', 'crm_1'],
  );
  assert.deepEqual(
    filterActivityLogsByScope(logs, 'crm').map((l) => l.id),
    ['crm_2', 'crm_1'],
  );
  assert.deepEqual(
    filterActivityLogsByScope(logs, 'finance').map((l) => l.id),
    ['fin_1'],
  );
});

test('formatRelativeActivityTime formats relative offsets cleanly', () => {
  const now = 1_700_000_600_000;
  assert.equal(formatRelativeActivityTime(now - 10_000, now), 'Just now');
  assert.equal(formatRelativeActivityTime(now - 5 * 60_000, now), '5m ago');
  assert.equal(formatRelativeActivityTime(now - 3 * 3_600_000, now), '3h ago');
  assert.equal(formatRelativeActivityTime(now - 2 * 86_400_000, now), '2d ago');
  assert.equal(formatRelativeActivityTime(undefined, now), 'Synced');
});
