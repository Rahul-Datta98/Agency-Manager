import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkspaceBackupJson } from './backupRestore';

test('parseWorkspaceBackupJson rejects malformed or unrelated JSON safely', () => {
  const badSyntax = parseWorkspaceBackupJson('{ broken json', 'owner_1');
  assert.equal(badSyntax.ok, false);

  const unrelated = parseWorkspaceBackupJson(JSON.stringify({ foo: 'bar' }), 'owner_1');
  assert.equal(unrelated.ok, false);

  const empty = parseWorkspaceBackupJson('', 'owner_1');
  assert.equal(empty.ok, false);
});

test('parseWorkspaceBackupJson normalizes ownerId, profile bounds, and computes accurate record counts', () => {
  const snapshot = {
    profile: {
      agencyName: 'Desi Muchads',
      displayName: 'Studio Owner',
      currency: 'INR',
      defaultTaxRate: 18,
      targetUtilization: 80,
    },
    clients: [{ id: 'cli_1', ownerId: 'old_owner', name: 'Chai Point', status: 'active' }],
    leadContacts: [{ ownerId: 'old_owner', businessName: 'Cafe Aroma', phone: '9876543210' }],
    invoices: [{ id: 'inv_1', ownerId: 'old_owner', invoiceNumber: 'INV-01', clientName: 'Chai Point' }],
    recurringExpenses: [{ id: 'rec_1', ownerId: 'old_owner', vendor: 'Adobe CC' }],
  };

  const result = parseWorkspaceBackupJson(
    JSON.stringify(snapshot),
    'desi_muchads_hq',
    'owner@desimuchads.in',
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.summary.agencyName, 'Desi Muchads');
    assert.equal(result.summary.currency, 'INR');
    assert.equal(result.summary.totalRecords, 4);
    assert.equal(result.dataset.clients[0].ownerId, 'desi_muchads_hq');
    assert.equal(result.dataset.leadContacts[0].ownerId, 'desi_muchads_hq');
    assert.ok(result.dataset.leadContacts[0].id.startsWith('lc_'));
    assert.equal(result.dataset.profile.email, 'owner@desimuchads.in');
  }
});
