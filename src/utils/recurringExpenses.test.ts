import test from 'node:test';
import assert from 'node:assert/strict';
import type { RecurringExpense } from '../types/erp';
import {
  buildExpenseFromRecurring,
  buildRecurringExpensesCsv,
  computeInitialNextRunDate,
  computeMonthlyEquivalent,
  computeNextRunDate,
  computeRecurringSummary,
  isRecurringExpenseDue,
  validateRecurringExpenseInput,
} from './recurringExpenses';

const sampleSaas: RecurringExpense = {
  id: 'rec_1',
  ownerId: 'owner_1',
  clientId: '',
  clientName: 'Agency Overhead',
  vendor: 'Figma Organization',
  category: 'MarTech SaaS',
  amount: 4500,
  frequency: 'monthly',
  dayOfMonth: 5,
  nextRunDate: '2026-12-05',
  lastPostedDate: '',
  billableToClient: false,
  autoApprove: true,
  status: 'active',
  notes: 'Design seats',
};

const sampleContractor: RecurringExpense = {
  id: 'rec_2',
  ownerId: 'owner_1',
  clientId: 'cli_1',
  clientName: 'Chai Point',
  vendor: 'Rohan Video Editor',
  category: 'Freelancer',
  amount: 35000,
  frequency: 'monthly',
  dayOfMonth: 1,
  nextRunDate: '2026-12-14',
  lastPostedDate: '2026-11-14',
  billableToClient: false,
  autoApprove: false,
  status: 'active',
  notes: 'Monthly reels retainer',
};

const sampleAnnual: RecurringExpense = {
  id: 'rec_3',
  ownerId: 'owner_1',
  clientId: '',
  clientName: 'Agency Overhead',
  vendor: 'Adobe Creative Cloud',
  category: 'Media Tooling',
  amount: 60000,
  frequency: 'yearly',
  dayOfMonth: 15,
  nextRunDate: '2027-01-15',
  lastPostedDate: '',
  billableToClient: false,
  autoApprove: true,
  status: 'active',
  notes: 'Annual studio license',
};

const samplePaused: RecurringExpense = {
  ...sampleSaas,
  id: 'rec_4',
  vendor: 'Old Analytics Tool',
  amount: 9000,
  status: 'paused',
};

test('computeMonthlyEquivalent normalizes monthly, quarterly, and yearly schedules', () => {
  assert.equal(computeMonthlyEquivalent(4500, 'monthly'), 4500);
  assert.equal(computeMonthlyEquivalent(9000, 'quarterly'), 3000);
  assert.equal(computeMonthlyEquivalent(60000, 'yearly'), 5000);
  assert.equal(computeMonthlyEquivalent(-100, 'monthly'), 0);
});

test('computeInitialNextRunDate picks current month when day >= today and next month when passed', () => {
  assert.equal(computeInitialNextRunDate(15, '2026-12-14'), '2026-12-15');
  assert.equal(computeInitialNextRunDate(14, '2026-12-14'), '2026-12-14');
  assert.equal(computeInitialNextRunDate(5, '2026-12-14'), '2027-01-05');
});

test('computeNextRunDate advances monthly, quarterly, and yearly across year boundary', () => {
  assert.equal(computeNextRunDate('2026-12-05', 5, 'monthly'), '2027-01-05');
  assert.equal(computeNextRunDate('2026-11-10', 10, 'quarterly'), '2027-02-10');
  assert.equal(computeNextRunDate('2026-12-15', 15, 'yearly'), '2027-12-15');
});

test('isRecurringExpenseDue checks active status and nextRunDate <= today', () => {
  assert.equal(isRecurringExpenseDue(sampleSaas, '2026-12-14'), true);
  assert.equal(isRecurringExpenseDue(sampleContractor, '2026-12-14'), true);
  assert.equal(isRecurringExpenseDue(sampleAnnual, '2026-12-14'), false);
  assert.equal(isRecurringExpenseDue(samplePaused, '2026-12-14'), false);
});

test('computeRecurringSummary aggregates active commitments, due counts, SaaS & contractor totals', () => {
  const summary = computeRecurringSummary(
    [sampleSaas, sampleContractor, sampleAnnual, samplePaused],
    '2026-12-14',
  );
  assert.equal(summary.activeCount, 3);
  assert.equal(summary.pausedCount, 1);
  assert.equal(summary.monthlyCommitment, 44500); // 4500 + 35000 + 5000
  assert.equal(summary.annualRunRate, 534000);
  assert.equal(summary.dueNowCount, 2);
  assert.equal(summary.dueNowAmount, 39500);
  assert.equal(summary.saasMonthly, 9500); // 4500 + 5000
  assert.equal(summary.contractorMonthly, 35000);
});

test('buildExpenseFromRecurring creates a valid Expense and advances nextRunDate', () => {
  const result = buildExpenseFromRecurring(sampleSaas, 'exp_test_1', '2026-12-14');
  assert.equal(result.expense.id, 'exp_test_1');
  assert.equal(result.expense.vendor, 'Figma Organization');
  assert.equal(result.expense.amount, 4500);
  assert.equal(result.expense.status, 'approved');
  assert.equal(result.expense.date, '2026-12-14');
  assert.equal(result.nextPatch.lastPostedDate, '2026-12-14');
  assert.equal(result.nextPatch.nextRunDate, '2027-01-05');

  const contractorRes = buildExpenseFromRecurring(sampleContractor, 'exp_test_2', '2026-12-14');
  assert.equal(contractorRes.expense.status, 'pending');
  assert.equal(contractorRes.nextPatch.nextRunDate, '2027-01-01');
});

test('validateRecurringExpenseInput catches invalid inputs', () => {
  assert.ok(
    validateRecurringExpenseInput({
      vendor: '',
      category: 'MarTech SaaS',
      amount: 1000,
      frequency: 'monthly',
      dayOfMonth: 5,
      nextRunDate: '2026-12-14',
    }),
  );
  assert.ok(
    validateRecurringExpenseInput({
      vendor: 'Slack',
      category: 'MarTech SaaS',
      amount: 0,
      frequency: 'monthly',
      dayOfMonth: 5,
      nextRunDate: '2026-12-14',
    }),
  );
  assert.equal(
    validateRecurringExpenseInput({
      vendor: 'Slack',
      category: 'MarTech SaaS',
      amount: 2500,
      frequency: 'monthly',
      dayOfMonth: 10,
      nextRunDate: '2026-12-14',
    }),
    null,
  );
});

test('buildRecurringExpensesCsv outputs safe CSV with monthly commitment summary', () => {
  const csv = buildRecurringExpensesCsv([sampleSaas, sampleContractor], 'INR');
  assert.ok(csv.includes('Figma Organization'));
  assert.ok(csv.includes('Rohan Video Editor'));
  assert.ok(csv.includes('ACTIVE MONTHLY COMMITMENT'));
  assert.ok(csv.includes('39500'));
});
