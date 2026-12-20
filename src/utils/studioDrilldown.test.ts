import test from 'node:test';
import assert from 'node:assert/strict';
import type { Invoice } from '../types/erp';
import {
  computeReceivablesAgingBuckets,
  getDefaultPinnedApps,
  pruneSelectedIds,
  pushRecentApp,
  resolveOverviewKpiAction,
  toggleAllVisibleIds,
  togglePinnedApp,
} from './studioDrilldown';

function makeInvoice(overrides: Partial<Invoice>): Invoice {
  return {
    id: overrides.id ?? 'inv-1',
    ownerId: 'owner-1',
    invoiceNumber: overrides.invoiceNumber ?? 'INV-001',
    clientId: overrides.clientId ?? 'c1',
    clientName: overrides.clientName ?? 'Acme',
    issueDate: overrides.issueDate ?? '2026-11-01',
    dueDate: overrides.dueDate ?? '2026-12-20',
    retainerFee: overrides.retainerFee ?? 10000,
    projectFee: overrides.projectFee ?? 0,
    mediaPassThrough: overrides.mediaPassThrough ?? 0,
    taxRate: overrides.taxRate ?? 0,
    totalAmount: overrides.totalAmount ?? 10000,
    lineSummary: overrides.lineSummary ?? ['Retainer'],
    status: overrides.status ?? 'sent',
    notes: '',
    ...overrides,
  };
}

test('computeReceivablesAgingBuckets classifies unpaid balances accurately and ignores paid/draft/void', () => {
  const invoices: Invoice[] = [
    makeInvoice({ id: 'cur', dueDate: '2026-12-25', totalAmount: 5000, status: 'sent' }),
    makeInvoice({
      id: 'd15',
      dueDate: '2026-12-05',
      totalAmount: 10000,
      paymentLogs: ['2026-12-06|3000|UPI|REF123|Owner'],
      status: 'overdue',
    }),
    makeInvoice({ id: 'd45', dueDate: '2026-11-05', totalAmount: 8000, status: 'sent' }),
    makeInvoice({ id: 'd75', dueDate: '2026-10-06', totalAmount: 12000, status: 'overdue' }),
    makeInvoice({ id: 'paid', dueDate: '2026-10-01', totalAmount: 99999, status: 'paid' }),
    makeInvoice({ id: 'draft', dueDate: '2026-10-01', totalAmount: 99999, status: 'draft' }),
    makeInvoice({ id: 'void', dueDate: '2026-10-01', totalAmount: 99999, status: 'void' }),
  ];

  const result = computeReceivablesAgingBuckets(invoices, '2026-12-20');
  assert.equal(result.totalUnpaid, 32000);
  assert.equal(result.overdueCount, 3);
  assert.equal(result.overdueAmount, 27000);
  assert.equal(result.buckets[0].amount, 5000); // Current
  assert.equal(result.buckets[1].amount, 7000); // 1-30d (net of partial payment)
  assert.equal(result.buckets[2].amount, 8000); // 31-60d
  assert.equal(result.buckets[3].amount, 12000); // 60+d
});

test('resolveOverviewKpiAction routes each executive KPI to its owning module', () => {
  assert.deepEqual(resolveOverviewKpiAction('mrr'), {
    nav: 'crm',
    crmSubTab: 'clients',
    actionLabel: 'View Clients',
  });
  assert.deepEqual(resolveOverviewKpiAction('pipeline'), {
    nav: 'crm',
    crmSubTab: 'pipeline',
    actionLabel: 'Open Pipeline',
  });
  assert.equal(resolveOverviewKpiAction('roas').nav, 'campaigns');
  assert.equal(resolveOverviewKpiAction('receivables').nav, 'finance');
  assert.equal(resolveOverviewKpiAction('margin').nav, 'finance');
  assert.equal(resolveOverviewKpiAction('utilization').nav, 'time');
});

test('pinned favorites helpers respect role defaults and max cap', () => {
  assert.deepEqual(getDefaultPinnedApps('owner'), ['overview', 'finance', 'crm', 'deliverables']);
  assert.deepEqual(getDefaultPinnedApps('client_viewer'), ['portal', 'helpdesk']);

  const added = togglePinnedApp(['overview', 'finance'], 'crm', 6);
  assert.deepEqual(added, ['overview', 'finance', 'crm']);

  const removed = togglePinnedApp(added, 'finance', 6);
  assert.deepEqual(removed, ['overview', 'crm']);

  const capped = togglePinnedApp(['overview', 'finance', 'crm', 'deliverables'], 'calendar', 4);
  assert.deepEqual(capped, ['finance', 'crm', 'deliverables', 'calendar']);
});

test('bulk selection helpers prune stale IDs and toggle all visible cleanly', () => {
  assert.deepEqual(pruneSelectedIds(['a', 'c'], ['a', 'b', 'c']), ['a', 'c']);
  assert.deepEqual(toggleAllVisibleIds(['a', 'b'], ['a']), ['a', 'b']);
  assert.deepEqual(toggleAllVisibleIds(['a', 'b'], ['a', 'b', 'x']), ['x']);
});

test('pushRecentApp keeps newest first, skips home, deduplicates, and caps length', () => {
  let recents = pushRecentApp([], 'crm', 4);
  recents = pushRecentApp(recents, 'home', 4);
  recents = pushRecentApp(recents, 'finance', 4);
  recents = pushRecentApp(recents, 'deliverables', 4);
  recents = pushRecentApp(recents, 'calendar', 4);
  recents = pushRecentApp(recents, 'crm', 4);
  assert.deepEqual(recents, ['crm', 'calendar', 'deliverables', 'finance']);

  recents = pushRecentApp(recents, 'overview', 4);
  assert.deepEqual(recents, ['overview', 'crm', 'calendar', 'deliverables']);
});
