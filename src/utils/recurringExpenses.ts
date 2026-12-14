import type {
  CurrencyCode,
  Expense,
  ExpenseCategory,
  RecurringExpense,
  RecurringFrequency,
} from '../types/erp';
import { BLUEPRINT_LIMITS } from '../types/erp';
import { sanitizeText, toCsv } from './erpCalculations';

export interface RecurringExpenseSummary {
  activeCount: number;
  pausedCount: number;
  monthlyCommitment: number;
  annualRunRate: number;
  dueNowCount: number;
  dueNowAmount: number;
  saasMonthly: number;
  contractorMonthly: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function getTodayIsoLocal(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function clampDayOfMonth(day: number): number {
  if (!Number.isFinite(day)) return 1;
  return Math.max(1, Math.min(28, Math.round(day)));
}

export function computeMonthlyEquivalent(amount: number, frequency: RecurringFrequency): number {
  const safe = Number.isFinite(amount) && amount > 0 ? amount : 0;
  switch (frequency) {
    case 'quarterly':
      return round2(safe / 3);
    case 'yearly':
      return round2(safe / 12);
    case 'monthly':
    default:
      return round2(safe);
  }
}

export function computeInitialNextRunDate(dayOfMonth: number, todayIso: string): string {
  const safeDay = clampDayOfMonth(dayOfMonth);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayIso.trim());
  const baseYear = match ? Number(match[1]) : new Date().getFullYear();
  const baseMonthIdx = match ? Number(match[2]) - 1 : new Date().getMonth();
  const baseDay = match ? Number(match[3]) : new Date().getDate();

  let targetYear = baseYear;
  let targetMonthIdx = baseMonthIdx;
  if (safeDay < baseDay) {
    targetMonthIdx += 1;
    if (targetMonthIdx > 11) {
      targetMonthIdx = 0;
      targetYear += 1;
    }
  }
  return `${targetYear}-${String(targetMonthIdx + 1).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

export function computeNextRunDate(
  fromIso: string,
  dayOfMonth: number,
  frequency: RecurringFrequency,
): string {
  const safeDay = clampDayOfMonth(dayOfMonth);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromIso.trim());
  const year = match ? Number(match[1]) : new Date().getFullYear();
  const monthIdx = match ? Number(match[2]) - 1 : new Date().getMonth();

  const monthsToAdd = frequency === 'yearly' ? 12 : frequency === 'quarterly' ? 3 : 1;
  const totalMonths = year * 12 + monthIdx + monthsToAdd;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = (totalMonths % 12) + 1;

  return `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

export function isRecurringExpenseDue(rec: RecurringExpense, todayIso: string): boolean {
  if (rec.status !== 'active') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rec.nextRunDate)) return false;
  return rec.nextRunDate <= todayIso;
}

export function computeRecurringSummary(
  items: RecurringExpense[],
  todayIso: string,
): RecurringExpenseSummary {
  let activeCount = 0;
  let pausedCount = 0;
  let monthlyCommitment = 0;
  let dueNowCount = 0;
  let dueNowAmount = 0;
  let saasMonthly = 0;
  let contractorMonthly = 0;

  for (const item of items) {
    if (item.status === 'paused') {
      pausedCount += 1;
      continue;
    }
    activeCount += 1;
    const monthly = computeMonthlyEquivalent(item.amount, item.frequency);
    monthlyCommitment += monthly;

    if (item.category === 'MarTech SaaS' || item.category === 'Media Tooling') {
      saasMonthly += monthly;
    } else if (item.category === 'Freelancer') {
      contractorMonthly += monthly;
    }

    if (isRecurringExpenseDue(item, todayIso)) {
      dueNowCount += 1;
      dueNowAmount += item.amount;
    }
  }

  monthlyCommitment = round2(monthlyCommitment);
  return {
    activeCount,
    pausedCount,
    monthlyCommitment,
    annualRunRate: round2(monthlyCommitment * 12),
    dueNowCount,
    dueNowAmount: round2(dueNowAmount),
    saasMonthly: round2(saasMonthly),
    contractorMonthly: round2(contractorMonthly),
  };
}

export function buildExpenseFromRecurring(
  rec: RecurringExpense,
  expenseId: string,
  postingDateIso: string,
): {
  expense: Expense;
  nextPatch: Pick<RecurringExpense, 'nextRunDate' | 'lastPostedDate'>;
} {
  const effectiveBase =
    /^\d{4}-\d{2}-\d{2}$/.test(rec.nextRunDate) && rec.nextRunDate >= postingDateIso
      ? rec.nextRunDate
      : postingDateIso;
  const nextRunDate = computeNextRunDate(effectiveBase, rec.dayOfMonth, rec.frequency);

  const frequencyLabel =
    rec.frequency === 'yearly'
      ? 'Annual'
      : rec.frequency === 'quarterly'
        ? 'Quarterly'
        : 'Monthly';

  const noteBase = rec.notes ? `${rec.notes} · ` : '';
  const notes = sanitizeText(
    `${noteBase}Posted from ${frequencyLabel} recurring schedule (day ${rec.dayOfMonth}).`,
    BLUEPRINT_LIMITS.notesMax,
  );

  const expense: Expense = {
    id: expenseId,
    ownerId: rec.ownerId,
    clientId: rec.clientId,
    clientName: rec.clientName,
    vendor: rec.vendor,
    category: rec.category,
    amount: rec.amount,
    date: postingDateIso,
    billableToClient: rec.billableToClient,
    status: rec.autoApprove ? 'approved' : 'pending',
    notes,
  };

  return {
    expense,
    nextPatch: {
      nextRunDate,
      lastPostedDate: postingDateIso,
    },
  };
}

export function validateRecurringExpenseInput(input: {
  vendor: string;
  category: ExpenseCategory;
  amount: number;
  frequency: RecurringFrequency;
  dayOfMonth: number;
  nextRunDate: string;
}): string | null {
  if (!input.vendor.trim()) return 'Vendor or contractor name is required.';
  if (input.vendor.trim().length > BLUEPRINT_LIMITS.nameMax) {
    return `Vendor name cannot exceed ${BLUEPRINT_LIMITS.nameMax} characters.`;
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return 'Recurring amount must be greater than zero.';
  }
  if (!Number.isFinite(input.dayOfMonth) || input.dayOfMonth < 1 || input.dayOfMonth > 28) {
    return 'Billing day must be between 1 and 28.';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.nextRunDate.trim())) {
    return 'Select a valid next scheduled date.';
  }
  return null;
}

export function buildRecurringExpensesCsv(
  items: RecurringExpense[],
  currency: CurrencyCode,
): string {
  const headers = [
    'Vendor / Contractor',
    'Category',
    'Frequency',
    'Billing Day',
    'Next Run Date',
    'Last Posted',
    'Client / Overhead',
    'Billable Pass-Through',
    'Auto-Approve',
    'Status',
    'Currency',
    'Amount',
    'Monthly Equivalent',
    'Notes',
  ];

  const rows: (string | number | boolean)[][] = items.map((r) => [
    r.vendor,
    r.category,
    r.frequency,
    r.dayOfMonth,
    r.nextRunDate,
    r.lastPostedDate || 'Never',
    r.clientName,
    r.billableToClient ? 'Yes' : 'No',
    r.autoApprove ? 'Yes' : 'No',
    r.status,
    currency,
    r.amount,
    r.status === 'active' ? computeMonthlyEquivalent(r.amount, r.frequency) : 0,
    r.notes,
  ]);

  if (items.length > 0) {
    const activeMonthly = round2(
      items
        .filter((r) => r.status === 'active')
        .reduce((sum, r) => sum + computeMonthlyEquivalent(r.amount, r.frequency), 0),
    );
    rows.push([
      'ACTIVE MONTHLY COMMITMENT',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      currency,
      '',
      activeMonthly,
      `Annual Run Rate: ${round2(activeMonthly * 12)} ${currency}`,
    ]);
  }

  return toCsv(headers, rows);
}
