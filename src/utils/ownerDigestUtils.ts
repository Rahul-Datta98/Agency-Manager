import type {
  AttendanceLog,
  CurrencyCode,
  FollowUpReminder,
  Invoice,
  LeadContact,
  RecurringExpense,
} from '../types/erp';
import { formatCurrency } from './erpCalculations';

export interface OwnerDailyDigest {
  todayIso: string;
  clockedInCount: number;
  clockedInNames: string[];
  totalHoursToday: number;
  callsDueToday: number;
  callsCompletedToday: number;
  callsOverdue: number;
  goingToVisitCount: number;
  onVisitCount: number;
  visitedCount: number;
  overdueInvoicesCount: number;
  overdueCashAmount: number;
  pendingCashAmount: number;
  dueRecurringCount: number;
  dueRecurringAmount: number;
  hotLeadsCount: number;
}

/**
 * Computes a single real-time executive snapshot for the Owner Daily Digest card.
 */
export function computeOwnerDailyDigest(input: {
  todayIso: string;
  attendanceLogs: AttendanceLog[];
  reminders: FollowUpReminder[];
  leadContacts: LeadContact[];
  invoices: Invoice[];
  recurringExpenses: RecurringExpense[];
}): OwnerDailyDigest {
  const { todayIso } = input;

  // Attendance summary
  const activeEmails = new Set<string>();
  const clockedInNames: string[] = [];
  let totalHoursToday = 0;

  for (const log of input.attendanceLogs) {
    if (log.status === 'clocked_in') {
      const key = (log.userEmail || log.userName).trim().toLowerCase();
      if (key && !activeEmails.has(key)) {
        activeEmails.add(key);
        clockedInNames.push(log.userName || log.userEmail);
      }
    }
    if (log.date === todayIso && log.status === 'clocked_out') {
      totalHoursToday += Number(log.totalHours) || 0;
    }
  }

  // Calls & Client Visits summary
  let callsDueToday = 0;
  let callsCompletedToday = 0;
  let callsOverdue = 0;
  let goingToVisitCount = 0;
  let onVisitCount = 0;
  let visitedCount = 0;

  for (const rem of input.reminders) {
    if (rem.status === 'completed') {
      if (rem.followUpDate === todayIso) callsCompletedToday += 1;
    } else if (rem.followUpDate < todayIso) {
      callsOverdue += 1;
    } else if (rem.followUpDate === todayIso) {
      callsDueToday += 1;
    }

    if (rem.visitStatus === 'going_to_visit') goingToVisitCount += 1;
    else if (rem.visitStatus === 'on_visit') onVisitCount += 1;
    else if (rem.visitStatus === 'visited_client') visitedCount += 1;
  }

  // Cash & Receivables summary
  let overdueInvoicesCount = 0;
  let overdueCashAmount = 0;
  let pendingCashAmount = 0;

  for (const inv of input.invoices) {
    if (inv.status === 'paid' || inv.status === 'void') continue;
    const amt = Number(inv.totalAmount) || 0;
    const isOverdue = inv.status === 'overdue' || (inv.dueDate && inv.dueDate < todayIso);
    if (isOverdue) {
      overdueInvoicesCount += 1;
      overdueCashAmount += amt;
    } else if (inv.status === 'sent' || inv.status === 'draft') {
      pendingCashAmount += amt;
    }
  }

  // Recurring expenses due on or before today
  let dueRecurringCount = 0;
  let dueRecurringAmount = 0;
  for (const rec of input.recurringExpenses) {
    if (rec.status === 'active' && rec.nextRunDate && rec.nextRunDate <= todayIso) {
      dueRecurringCount += 1;
      dueRecurringAmount += Number(rec.amount) || 0;
    }
  }

  const hotLeadsCount = input.leadContacts.filter(
    (l) => l.status === 'qualified' || (l.status === 'follow_up' && l.followUpDate <= todayIso),
  ).length;

  return {
    todayIso,
    clockedInCount: activeEmails.size,
    clockedInNames,
    totalHoursToday: Math.round(totalHoursToday * 100) / 100,
    callsDueToday,
    callsCompletedToday,
    callsOverdue,
    goingToVisitCount,
    onVisitCount,
    visitedCount,
    overdueInvoicesCount,
    overdueCashAmount: Math.round(overdueCashAmount * 100) / 100,
    pendingCashAmount: Math.round(pendingCashAmount * 100) / 100,
    dueRecurringCount,
    dueRecurringAmount: Math.round(dueRecurringAmount * 100) / 100,
    hotLeadsCount,
  };
}

export function formatOwnerDailyDigestText(
  digest: OwnerDailyDigest,
  agencyName: string,
  currency: CurrencyCode,
): string {
  return [
    `${agencyName} — Daily Owner Briefing (${digest.todayIso})`,
    `• Attendance: ${digest.clockedInCount} clocked in${digest.clockedInNames.length ? ` (${digest.clockedInNames.join(', ')})` : ''} | ${digest.totalHoursToday}h completed today`,
    `• Calls: ${digest.callsCompletedToday} done · ${digest.callsDueToday} due today · ${digest.callsOverdue} overdue`,
    `• Client Visits: ${digest.goingToVisitCount} going · ${digest.onVisitCount} on visit · ${digest.visitedCount} visited`,
    `• Cash Due: ${formatCurrency(digest.overdueCashAmount, currency)} overdue (${digest.overdueInvoicesCount}) · ${formatCurrency(digest.pendingCashAmount, currency)} pending`,
    `• Hot Leads Ready: ${digest.hotLeadsCount}${digest.dueRecurringCount > 0 ? ` | ${digest.dueRecurringCount} recurring bill(s) due (${formatCurrency(digest.dueRecurringAmount, currency)})` : ''}`,
  ].join('\n');
}
