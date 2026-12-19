import type {
  Client,
  EmployeeProfile,
  Expense,
  Invoice,
  RecurringExpense,
  TimeEntry,
} from '../types/erp';
import { computeInvoiceBalance } from './invoiceUtils';

export interface ClientProfitRow {
  clientId: string;
  clientName: string;
  expectedRevenue: number;
  collectedRevenue: number;
  pendingInvoiceDue: number;
  loggedHours: number;
  laborCost: number;
  directExpenses: number;
  totalCost: number;
  netProfit: number;
  marginPct: number;
  health: 'healthy' | 'watch' | 'at_risk';
}

export interface MonthlyCashflowPulse {
  pendingInvoiceDues: number;
  activeRetainerMrr: number;
  monthlyPayroll: number;
  monthlyRecurringBills: number;
  projectedTotalInflow30d: number;
  projectedTotalOutflow30d: number;
  projectedNetCash30d: number;
  months: Array<{
    label: string;
    expectedInflow: number;
    expectedOutflow: number;
    netCash: number;
  }>;
}

function monthlyEquivalentOfRecurring(rec: RecurringExpense): number {
  if (rec.status !== 'active') return 0;
  const amt = Math.max(0, Number(rec.amount) || 0);
  const freq = String(rec.frequency || 'monthly').toLowerCase();
  if (freq === 'yearly' || freq === 'annual') return amt / 12;
  if (freq === 'quarterly') return amt / 3;
  if (freq === 'weekly') return amt * 4.33;
  return amt;
}

export function buildClientProfitBreakdown(input: {
  clients: Client[];
  invoices: Invoice[];
  expenses: Expense[];
  timeEntries: TimeEntry[];
}): ClientProfitRow[] {
  return input.clients
    .filter((c) => c.status !== 'churned')
    .map((client) => {
      const clientInvoices = input.invoices.filter(
        (i) => i.clientId === client.id && i.status !== 'void',
      );
      const collectedRevenue = clientInvoices.reduce(
        (sum, inv) => sum + computeInvoiceBalance(inv).paidAmount,
        0,
      );
      const pendingInvoiceDue = clientInvoices.reduce((sum, inv) => {
        if (inv.status === 'paid') return sum;
        return sum + computeInvoiceBalance(inv).balanceDue;
      }, 0);
      const expectedRevenue = Math.max(
        client.monthlyRetainer || 0,
        collectedRevenue + pendingInvoiceDue,
      );

      const clientEntries = input.timeEntries.filter((t) => t.clientId === client.id);
      const loggedHours =
        Math.round(clientEntries.reduce((sum, t) => sum + (Number(t.hours) || 0), 0) * 10) / 10;
      const laborCost = Math.round(
        clientEntries.reduce(
          (sum, t) => sum + (Number(t.hours) || 0) * (Number(t.costRate) || 0),
          0,
        ),
      );

      const directExpenses = Math.round(
        input.expenses
          .filter((e) => e.clientId === client.id)
          .reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
      );

      const totalCost = laborCost + directExpenses;
      const netProfit = Math.round(expectedRevenue - totalCost);
      const marginPct =
        expectedRevenue > 0 ? Math.round((netProfit / expectedRevenue) * 1000) / 10 : 0;
      const health: ClientProfitRow['health'] =
        marginPct >= 60 ? 'healthy' : marginPct >= 30 ? 'watch' : 'at_risk';

      return {
        clientId: client.id,
        clientName: client.name,
        expectedRevenue: Math.round(expectedRevenue),
        collectedRevenue: Math.round(collectedRevenue),
        pendingInvoiceDue: Math.round(pendingInvoiceDue),
        loggedHours,
        laborCost,
        directExpenses,
        totalCost,
        netProfit,
        marginPct,
        health,
      };
    })
    .sort((a, b) => b.netProfit - a.netProfit);
}

export function buildMonthlyCashflowPulse(input: {
  clients: Client[];
  invoices: Invoice[];
  recurringExpenses: RecurringExpense[];
  employeeProfiles: EmployeeProfile[];
  now?: Date;
}): MonthlyCashflowPulse {
  const activeRetainerMrr = Math.round(
    input.clients
      .filter((c) => c.status === 'active')
      .reduce((sum, c) => sum + Math.max(0, Number(c.monthlyRetainer) || 0), 0),
  );

  const pendingInvoiceDues = Math.round(
    input.invoices.reduce((sum, inv) => {
      if (inv.status === 'paid' || inv.status === 'void') return sum;
      return sum + computeInvoiceBalance(inv).balanceDue;
    }, 0),
  );

  const monthlyPayroll = Math.round(
    input.employeeProfiles
      .filter(
        (ep) =>
          ep.status === 'active' || ep.status === 'probation' || ep.status === 'on_leave',
      )
      .reduce((sum, ep) => sum + Math.max(0, Number(ep.monthlySalary) || 0), 0),
  );

  const monthlyRecurringBills = Math.round(
    input.recurringExpenses.reduce((sum, rec) => sum + monthlyEquivalentOfRecurring(rec), 0),
  );

  const baseNow = input.now ?? new Date();
  const months = [0, 1, 2].map((offset) => {
    const dt = new Date(baseNow.getFullYear(), baseNow.getMonth() + offset, 1);
    const label = dt.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
    const expectedInflow =
      offset === 0 ? activeRetainerMrr + pendingInvoiceDues : activeRetainerMrr;
    const expectedOutflow = monthlyPayroll + monthlyRecurringBills;
    return {
      label,
      expectedInflow,
      expectedOutflow,
      netCash: expectedInflow - expectedOutflow,
    };
  });

  return {
    pendingInvoiceDues,
    activeRetainerMrr,
    monthlyPayroll,
    monthlyRecurringBills,
    projectedTotalInflow30d: months[0].expectedInflow,
    projectedTotalOutflow30d: months[0].expectedOutflow,
    projectedNetCash30d: months[0].netCash,
    months,
  };
}
