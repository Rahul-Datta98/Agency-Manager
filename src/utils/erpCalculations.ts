import type {
  CalendarEvent,
  Campaign,
  Client,
  CurrencyCode,
  Deal,
  Expense,
  Invoice,
  LeadContact,
  LeaveRequest,
  NavSection,
  RecurringExpense,
  TeamMember,
  TimeEntry,
  WorkspaceRoleType,
} from '../types/erp';
import { ALL_ASSIGNABLE_SECTIONS, BLUEPRINT_LIMITS } from '../types/erp';
import {
  formatIsoDateLocal,
  formatNowTimeLocal,
  isCalendarEventOverdue,
} from './calendarUtils';
import { isRecurringExpenseDue } from './recurringExpenses';

export interface CampaignMetrics {
  ctr: number;
  cpc: number;
  cpa: number;
  roas: number;
  pacingPct: number;
  pacingState: 'under' | 'on_track' | 'over';
}

export interface ClientProfitability {
  clientId: string;
  clientName: string;
  retainerRevenue: number;
  loggedHours: number;
  retainerHours: number;
  retainerBurnPct: number;
  laborCost: number;
  directExpenses: number;
  totalDeliveryCost: number;
  grossProfit: number;
  grossMarginPct: number;
  effectiveHourlyRate: number;
}

export interface MemberUtilization {
  memberId: string;
  memberName: string;
  department: string;
  monthlyCapacityHours: number;
  loggedHours: number;
  billableHours: number;
  utilizationPct: number;
  billableValue: number;
  internalCost: number;
  targetUtilization: number;
}

export interface QuotationTotals {
  subtotal: number;
  discountAmount: number;
  taxableSubtotal: number;
  taxAmount: number;
  grandTotal: number;
}

export interface TeamCapacitySnapshot {
  grossMonthlyHours: number;
  approvedLeaveHours: number;
  netAvailableHours: number;
  approvedLeaveDays: number;
  pendingLeaveCount: number;
}

export interface AgencySummaryKPIs {
  activeRetainerMRR: number;
  activeClientCount: number;
  weightedPipelineValue: number;
  totalPipelineValue: number;
  totalMediaBudget: number;
  totalMediaSpend: number;
  totalAttributedRevenue: number;
  blendedROAS: number;
  outstandingReceivables: number;
  collectedAgencyRevenue: number;
  totalAgencyExpenses: number;
  totalLaborCost: number;
  agencyGrossMarginPct: number;
  avgTeamUtilizationPct: number;
}

export function formatCurrency(amount: number, currency: CurrencyCode = 'INR'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: Math.abs(safe) >= 1000 ? 0 : 2,
  }).format(safe);
}

export function formatCurrencyExact(amount: number, currency: CurrencyCode = 'INR'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

const COMPACT_SYMBOLS: Record<CurrencyCode, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
  CAD: 'CA$',
  AUD: 'A$',
};

export function formatCurrencyCompact(amount: number, currency: CurrencyCode = 'INR'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const sym = COMPACT_SYMBOLS[currency] ?? '₹';

  const trimZero = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''));

  if (currency === 'INR') {
    if (abs >= 1e7) return `${sign}${sym}${trimZero(Math.round((abs / 1e7) * 10) / 10)}Cr`;
    if (abs >= 1e5) return `${sign}${sym}${trimZero(Math.round((abs / 1e5) * 10) / 10)}L`;
    if (abs >= 1e3) return `${sign}${sym}${trimZero(Math.round((abs / 1e3) * 10) / 10)}K`;
    return `${sign}${sym}${Math.round(abs)}`;
  }

  if (abs >= 1e6) return `${sign}${sym}${trimZero(Math.round((abs / 1e6) * 10) / 10)}M`;
  if (abs >= 1e3) return `${sign}${sym}${trimZero(Math.round((abs / 1e3) * 10) / 10)}K`;
  return `${sign}${sym}${Math.round(abs)}`;
}

export function computeCampaignMetrics(
  campaign: Pick<
    Campaign,
    'budget' | 'spent' | 'impressions' | 'clicks' | 'conversions' | 'revenueAttributed'
  >,
): CampaignMetrics {
  const ctr = campaign.impressions > 0 ? (campaign.clicks / campaign.impressions) * 100 : 0;
  const cpc = campaign.clicks > 0 ? campaign.spent / campaign.clicks : 0;
  const cpa = campaign.conversions > 0 ? campaign.spent / campaign.conversions : 0;
  const roas = campaign.spent > 0 ? campaign.revenueAttributed / campaign.spent : 0;
  const pacingPct = campaign.budget > 0 ? (campaign.spent / campaign.budget) * 100 : 0;

  let pacingState: 'under' | 'on_track' | 'over' = 'on_track';
  if (pacingPct > 100) {
    pacingState = 'over';
  } else if (pacingPct < 45) {
    pacingState = 'under';
  }

  return {
    ctr: round2(ctr),
    cpc: round2(cpc),
    cpa: round2(cpa),
    roas: round2(roas),
    pacingPct: round1(pacingPct),
    pacingState,
  };
}

export function computeInvoiceTotal(
  retainerFee: number,
  projectFee: number,
  mediaPassThrough: number,
  taxRate: number,
): number {
  const agencyFees = Math.max(0, retainerFee) + Math.max(0, projectFee);
  const media = Math.max(0, mediaPassThrough);
  const safeTax = Math.max(0, Math.min(50, taxRate));
  // Standard marketing agency billing: sales/service tax applies to agency service fees, media pass-through is billed at cost
  const taxAmount = agencyFees * (safeTax / 100);
  return round2(agencyFees + taxAmount + media);
}

export function computeQuotationTotal(
  retainerAmount: number,
  setupFee: number,
  discountPct: number,
  taxRate: number,
): QuotationTotals {
  const subtotal = round2(Math.max(0, retainerAmount) + Math.max(0, setupFee));
  const safeDiscount = Math.max(0, Math.min(100, discountPct));
  const safeTax = Math.max(0, Math.min(50, taxRate));
  const discountAmount = round2(subtotal * (safeDiscount / 100));
  const taxableSubtotal = round2(Math.max(0, subtotal - discountAmount));
  const taxAmount = round2(taxableSubtotal * (safeTax / 100));
  const grandTotal = round2(taxableSubtotal + taxAmount);

  return {
    subtotal,
    discountAmount,
    taxableSubtotal,
    taxAmount,
    grandTotal,
  };
}

export function computeAvailableTeamCapacity(
  members: TeamMember[],
  leaveRequests: LeaveRequest[],
): TeamCapacitySnapshot {
  const grossMonthlyHours = round1(
    members
      .filter((m) => m.status !== 'away')
      .reduce((sum, m) => sum + Math.max(0, m.weeklyCapacityHours) * 4, 0),
  );
  const approvedLeaves = leaveRequests.filter((l) => l.status === 'approved');
  const approvedLeaveDays = round1(
    approvedLeaves.reduce((sum, l) => sum + Math.max(0, l.days), 0),
  );
  // Standard 8-hour workday deduction for approved PTO/Sick/Conference leave (Remote Work does not reduce capacity)
  const approvedLeaveHours = round1(
    approvedLeaves
      .filter((l) => l.leaveType !== 'Remote Work')
      .reduce((sum, l) => sum + Math.max(0, l.days) * 8, 0),
  );
  const netAvailableHours = round1(Math.max(0, grossMonthlyHours - approvedLeaveHours));
  const pendingLeaveCount = leaveRequests.filter((l) => l.status === 'pending').length;

  return {
    grossMonthlyHours,
    approvedLeaveHours,
    netAvailableHours,
    approvedLeaveDays,
    pendingLeaveCount,
  };
}

export function computeWeightedPipeline(deals: Deal[]): { weighted: number; totalOpen: number } {
  let weighted = 0;
  let totalOpen = 0;
  for (const deal of deals) {
    if (deal.stage === 'won' || deal.stage === 'lost') continue;
    totalOpen += deal.value;
    weighted += deal.value * (Math.max(0, Math.min(100, deal.probability)) / 100);
  }
  return { weighted: round2(weighted), totalOpen: round2(totalOpen) };
}

export function computeClientProfitability(
  clients: Client[],
  timeEntries: TimeEntry[],
  expenses: Expense[],
): ClientProfitability[] {
  return clients.map((client) => {
    const clientTime = timeEntries.filter((t) => t.clientId === client.id);
    const loggedHours = round1(clientTime.reduce((sum, t) => sum + t.hours, 0));
    const laborCost = round2(clientTime.reduce((sum, t) => sum + t.hours * t.costRate, 0));

    const clientExpenses = expenses.filter(
      (e) => e.clientId === client.id && !e.billableToClient,
    );
    const directExpenses = round2(clientExpenses.reduce((sum, e) => sum + e.amount, 0));

    const totalDeliveryCost = round2(laborCost + directExpenses);
    const retainerRevenue = client.status === 'churned' ? 0 : client.monthlyRetainer;
    const grossProfit = round2(retainerRevenue - totalDeliveryCost);
    const grossMarginPct =
      retainerRevenue > 0 ? round1((grossProfit / retainerRevenue) * 100) : 0;
    const retainerBurnPct =
      client.retainerHours > 0 ? round1((loggedHours / client.retainerHours) * 100) : 0;
    const effectiveHourlyRate = loggedHours > 0 ? round2(retainerRevenue / loggedHours) : 0;

    return {
      clientId: client.id,
      clientName: client.name,
      retainerRevenue,
      loggedHours,
      retainerHours: client.retainerHours,
      retainerBurnPct,
      laborCost,
      directExpenses,
      totalDeliveryCost,
      grossProfit,
      grossMarginPct,
      effectiveHourlyRate,
    };
  });
}

export function computeMemberUtilization(
  members: TeamMember[],
  timeEntries: TimeEntry[],
): MemberUtilization[] {
  return members.map((member) => {
    const monthlyCapacityHours = round1(member.weeklyCapacityHours * 4);
    const entries = timeEntries.filter((t) => t.memberId === member.id);
    const loggedHours = round1(entries.reduce((sum, t) => sum + t.hours, 0));
    const billableHours = round1(
      entries.filter((t) => t.billable).reduce((sum, t) => sum + t.hours, 0),
    );
    const utilizationPct =
      monthlyCapacityHours > 0 ? round1((billableHours / monthlyCapacityHours) * 100) : 0;
    const billableValue = round2(
      entries.filter((t) => t.billable).reduce((sum, t) => sum + t.hours * t.hourlyRate, 0),
    );
    const internalCost = round2(entries.reduce((sum, t) => sum + t.hours * t.costRate, 0));

    return {
      memberId: member.id,
      memberName: member.name,
      department: member.department,
      monthlyCapacityHours,
      loggedHours,
      billableHours,
      utilizationPct,
      billableValue,
      internalCost,
      targetUtilization: member.targetUtilization,
    };
  });
}

export function computeAgencySummary(
  clients: Client[],
  deals: Deal[],
  campaigns: Campaign[],
  teamMembers: TeamMember[],
  timeEntries: TimeEntry[],
  invoices: Invoice[],
  expenses: Expense[],
): AgencySummaryKPIs {
  const activeClients = clients.filter((c) => c.status === 'active' || c.status === 'onboarding');
  const activeRetainerMRR = round2(activeClients.reduce((sum, c) => sum + c.monthlyRetainer, 0));
  const { weighted: weightedPipelineValue, totalOpen: totalPipelineValue } =
    computeWeightedPipeline(deals);

  const activeCampaigns = campaigns.filter((c) => c.status !== 'draft');
  const totalMediaBudget = round2(activeCampaigns.reduce((sum, c) => sum + c.budget, 0));
  const totalMediaSpend = round2(activeCampaigns.reduce((sum, c) => sum + c.spent, 0));
  const totalAttributedRevenue = round2(
    activeCampaigns.reduce((sum, c) => sum + c.revenueAttributed, 0),
  );
  const blendedROAS = totalMediaSpend > 0 ? round2(totalAttributedRevenue / totalMediaSpend) : 0;

  const outstandingReceivables = round2(
    invoices
      .filter((inv) => inv.status === 'sent' || inv.status === 'overdue')
      .reduce((sum, inv) => sum + inv.totalAmount, 0),
  );

  // Collected Agency Revenue excludes pass-through media spend so agency margin isn't distorted
  const collectedAgencyRevenue = round2(
    invoices
      .filter((inv) => inv.status === 'paid')
      .reduce((sum, inv) => sum + inv.retainerFee + inv.projectFee, 0),
  );

  const totalAgencyExpenses = round2(
    expenses.filter((e) => !e.billableToClient).reduce((sum, e) => sum + e.amount, 0),
  );

  const totalLaborCost = round2(
    timeEntries.reduce((sum, t) => sum + t.hours * t.costRate, 0),
  );

  const revenueBase = collectedAgencyRevenue > 0 ? collectedAgencyRevenue : activeRetainerMRR;
  const netAgencyProfit = revenueBase - totalLaborCost - totalAgencyExpenses;
  const agencyGrossMarginPct =
    revenueBase > 0 ? round1((netAgencyProfit / revenueBase) * 100) : 0;

  const utilizationList = computeMemberUtilization(teamMembers, timeEntries).filter(
    (m) => m.monthlyCapacityHours > 0,
  );
  const avgTeamUtilizationPct =
    utilizationList.length > 0
      ? round1(
          utilizationList.reduce((sum, m) => sum + m.utilizationPct, 0) /
            utilizationList.length,
        )
      : 0;

  return {
    activeRetainerMRR,
    activeClientCount: activeClients.length,
    weightedPipelineValue,
    totalPipelineValue,
    totalMediaBudget,
    totalMediaSpend,
    totalAttributedRevenue,
    blendedROAS,
    outstandingReceivables,
    collectedAgencyRevenue,
    totalAgencyExpenses,
    totalLaborCost,
    agencyGrossMarginPct,
    avgTeamUtilizationPct,
  };
}

export function sanitizeText(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function generateSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'rec';
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  const candidate = `${cleanPrefix}_${ts}_${rand}`;
  return BLUEPRINT_LIMITS.idPattern.test(candidate)
    ? candidate.slice(0, BLUEPRINT_LIMITS.idMax)
    : `rec_${ts}`;
}

export function validateClientInput(input: {
  name: string;
  industry: string;
  contactName: string;
  contactEmail: string;
  monthlyRetainer: number;
  retainerHours: number;
  accountManager: string;
}): string | null {
  if (!input.name.trim()) return 'Client company name is required.';
  if (input.name.trim().length > BLUEPRINT_LIMITS.nameMax)
    return `Client name cannot exceed ${BLUEPRINT_LIMITS.nameMax} characters.`;
  if (!input.industry.trim()) return 'Industry is required.';
  if (!input.contactName.trim()) return 'Primary contact name is required.';
  if (input.contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.contactEmail.trim())) {
    return 'Enter a valid contact email address.';
  }
  if (!Number.isFinite(input.monthlyRetainer) || input.monthlyRetainer < 0) {
    return 'Monthly retainer must be a non-negative number.';
  }
  if (!Number.isFinite(input.retainerHours) || input.retainerHours < 0) {
    return 'Retainer hours must be a non-negative number.';
  }
  if (input.accountManager.trim().length > 100) return 'Account manager name cannot exceed 100 characters.';
  return null;
}

export function toCsv(headers: string[], rows: (string | number | boolean)[][]): string {
  const escapeCell = (cell: string | number | boolean): string => {
    let str = String(cell ?? '');
    // Neutralize spreadsheet formula injection on string values (leave numeric/boolean values intact)
    if (typeof cell === 'string' && /^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  return [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join(
    '\n',
  );
}

export function buildClientProfitabilityCsv(
  profitability: ClientProfitability[],
  currency: CurrencyCode,
): string {
  const headers = [
    'Client',
    'Currency',
    'Retainer Revenue',
    'Logged Hours',
    'Retainer Hours Cap',
    'Retainer Burn (%)',
    'Internal Labor Cost',
    'Direct Expenses',
    'Total Delivery Cost',
    'Gross Profit',
    'Gross Margin (%)',
    'Effective Hourly Rate',
  ];

  const rows: (string | number | boolean)[][] = profitability.map((p) => [
    p.clientName,
    currency,
    p.retainerRevenue,
    p.loggedHours,
    p.retainerHours,
    p.retainerBurnPct,
    p.laborCost,
    p.directExpenses,
    p.totalDeliveryCost,
    p.grossProfit,
    p.grossMarginPct,
    p.effectiveHourlyRate,
  ]);

  if (profitability.length > 0) {
    const totalRetainer = round2(profitability.reduce((s, p) => s + p.retainerRevenue, 0));
    const totalLogged = round1(profitability.reduce((s, p) => s + p.loggedHours, 0));
    const totalCap = round1(profitability.reduce((s, p) => s + p.retainerHours, 0));
    const totalLabor = round2(profitability.reduce((s, p) => s + p.laborCost, 0));
    const totalDirectExp = round2(profitability.reduce((s, p) => s + p.directExpenses, 0));
    const totalDelivery = round2(profitability.reduce((s, p) => s + p.totalDeliveryCost, 0));
    const totalProfit = round2(totalRetainer - totalDelivery);
    const totalBurn = totalCap > 0 ? round1((totalLogged / totalCap) * 100) : 0;
    const totalMargin = totalRetainer > 0 ? round1((totalProfit / totalRetainer) * 100) : 0;
    const avgEffRate = totalLogged > 0 ? round2(totalRetainer / totalLogged) : 0;

    rows.push([
      'AGENCY TOTAL',
      currency,
      totalRetainer,
      totalLogged,
      totalCap,
      totalBurn,
      totalLabor,
      totalDirectExp,
      totalDelivery,
      totalProfit,
      totalMargin,
      avgEffRate,
    ]);
  }

  return toCsv(headers, rows);
}

export function buildExpensesCsv(expenses: Expense[], currency: CurrencyCode): string {
  const headers = [
    'Date',
    'Vendor',
    'Category',
    'Client / Overhead',
    'Billable Pass-Through',
    'Status',
    'Currency',
    'Amount',
    'Notes',
  ];
  const rows: (string | number | boolean)[][] = expenses.map((e) => [
    e.date,
    e.vendor,
    e.category,
    e.clientName,
    e.billableToClient ? 'Yes' : 'No',
    e.status,
    currency,
    e.amount,
    e.notes,
  ]);
  if (expenses.length > 0) {
    const total = round2(expenses.reduce((s, e) => s + e.amount, 0));
    rows.push(['TOTAL', '', '', '', '', '', currency, total, `${expenses.length} expense records`]);
  }
  return toCsv(headers, rows);
}

export function buildCashflowForecastCsv(
  points: CashflowForecastPoint[],
  currency: CurrencyCode,
  includeMargins = true,
): string {
  const headers = includeMargins
    ? [
        'Month',
        'Currency',
        'Retainer MRR',
        'Weighted Pipeline',
        'Projected Revenue',
        'Projected Costs',
        'Net Cashflow',
      ]
    : ['Month', 'Currency', 'Retainer MRR', 'Weighted Pipeline', 'Projected Revenue'];

  const rows: (string | number | boolean)[][] = points.map((pt) =>
    includeMargins
      ? [
          pt.monthLabel,
          currency,
          pt.retainerMRR,
          pt.weightedPipeline,
          pt.projectedRevenue,
          pt.projectedCosts,
          pt.netCashflow,
        ]
      : [pt.monthLabel, currency, pt.retainerMRR, pt.weightedPipeline, pt.projectedRevenue],
  );

  if (points.length > 0) {
    const sumMrr = round2(points.reduce((s, p) => s + p.retainerMRR, 0));
    const sumPipe = round2(points.reduce((s, p) => s + p.weightedPipeline, 0));
    const sumRev = round2(points.reduce((s, p) => s + p.projectedRevenue, 0));
    const sumCosts = round2(points.reduce((s, p) => s + p.projectedCosts, 0));
    const sumNet = round2(points.reduce((s, p) => s + p.netCashflow, 0));
    rows.push(
      includeMargins
        ? [`${points.length}-MONTH TOTAL`, currency, sumMrr, sumPipe, sumRev, sumCosts, sumNet]
        : [`${points.length}-MONTH TOTAL`, currency, sumMrr, sumPipe, sumRev],
    );
  }

  return toCsv(headers, rows);
}

export function buildAgencyFinancialReportCsv(input: {
  agencyName: string;
  currency: CurrencyCode;
  clients: Client[];
  deals: Deal[];
  invoices: Invoice[];
  expenses: Expense[];
  timeEntries: TimeEntry[];
  generatedDate?: string;
}): string {
  const { agencyName, currency, clients, deals, invoices, expenses, timeEntries } = input;
  const generatedDate = input.generatedDate ?? new Date().toISOString().slice(0, 10);

  const summary = computeAgencySummary(
    clients,
    deals,
    [],
    [],
    timeEntries,
    invoices,
    expenses,
  );
  const profitability = computeClientProfitability(clients, timeEntries, expenses);
  const forecast = computeCashflowForecast(clients, deals, timeEntries, expenses, 6);

  const revenueBase =
    summary.collectedAgencyRevenue > 0 ? summary.collectedAgencyRevenue : summary.activeRetainerMRR;
  const totalOperatingCosts = round2(summary.totalLaborCost + summary.totalAgencyExpenses);
  const netOperatingProfit = round2(revenueBase - totalOperatingCosts);

  const sections: string[] = [];

  // 1. Report Header & Executive Financial Summary
  sections.push(
    toCsv(
      ['Report', 'Agency', 'Currency', 'Generated On'],
      [['Agency Financial & P&L Statement', agencyName, currency, generatedDate]],
    ),
  );

  sections.push(
    'SECTION 1: EXECUTIVE FINANCIAL SUMMARY\n' +
      toCsv(
        ['Metric', 'Currency', 'Amount / Value'],
        [
          ['Active Retainer MRR', currency, summary.activeRetainerMRR],
          ['Active & Onboarding Accounts', 'count', summary.activeClientCount],
          ['Collected Agency Revenue (Paid Fees)', currency, summary.collectedAgencyRevenue],
          ['Outstanding Receivables (Sent + Overdue)', currency, summary.outstandingReceivables],
          ['Weighted Sales Pipeline', currency, summary.weightedPipelineValue],
          ['Total Internal Labor Cost', currency, summary.totalLaborCost],
          ['Non-Billable Agency Operating Expenses', currency, summary.totalAgencyExpenses],
          ['Total Operating Delivery Cost', currency, totalOperatingCosts],
          ['Agency Net Operating Profit', currency, netOperatingProfit],
          ['Agency Gross Margin (%)', '%', summary.agencyGrossMarginPct],
        ],
      ),
  );

  // 2. Client Profit & Loss (P&L) Breakdown
  sections.push(
    'SECTION 2: CLIENT PROFIT & LOSS (P&L) BREAKDOWN\n' +
      buildClientProfitabilityCsv(profitability, currency),
  );

  // 3. Expense Breakdown by Category
  const catMap = new Map<
    string,
    { count: number; agencyCost: number; passThrough: number; total: number }
  >();
  let grandExpTotal = 0;
  for (const exp of expenses) {
    const rec = catMap.get(exp.category) ?? { count: 0, agencyCost: 0, passThrough: 0, total: 0 };
    rec.count += 1;
    if (exp.billableToClient) {
      rec.passThrough = round2(rec.passThrough + exp.amount);
    } else {
      rec.agencyCost = round2(rec.agencyCost + exp.amount);
    }
    rec.total = round2(rec.total + exp.amount);
    grandExpTotal = round2(grandExpTotal + exp.amount);
    catMap.set(exp.category, rec);
  }
  const catRows: (string | number | boolean)[][] = Array.from(catMap.entries()).map(
    ([category, val]) => [
      category,
      val.count,
      currency,
      val.agencyCost,
      val.passThrough,
      val.total,
      grandExpTotal > 0 ? round1((val.total / grandExpTotal) * 100) : 0,
    ],
  );
  if (catRows.length > 0) {
    const totalAgency = round2(
      expenses.filter((e) => !e.billableToClient).reduce((s, e) => s + e.amount, 0),
    );
    const totalPass = round2(
      expenses.filter((e) => e.billableToClient).reduce((s, e) => s + e.amount, 0),
    );
    catRows.push(['TOTAL EXPENSES', expenses.length, currency, totalAgency, totalPass, grandExpTotal, 100]);
  }
  sections.push(
    'SECTION 3: EXPENSE BREAKDOWN BY CATEGORY\n' +
      toCsv(
        ['Category', 'Items', 'Currency', 'Agency Cost', 'Client Pass-Through', 'Total Amount', 'Share (%)'],
        catRows,
      ),
  );

  // 4. 6-Month Cashflow & MRR Forecast
  sections.push(
    'SECTION 4: 6-MONTH CASHFLOW & MRR FORECAST\n' +
      buildCashflowForecastCsv(forecast, currency, true),
  );

  return sections.join('\n\n');
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function slugifyUtmParam(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
}

export function buildUtmUrl(params: {
  baseUrl: string;
  source: string;
  medium: string;
  campaign: string;
  content?: string;
  term?: string;
}): { url: string | null; error: string | null } {
  const trimmed = params.baseUrl.trim();
  if (!isSafeHttpUrl(trimmed)) {
    return { url: null, error: 'Destination URL must start with http:// or https://' };
  }
  const source = slugifyUtmParam(params.source);
  const medium = slugifyUtmParam(params.medium);
  const campaign = slugifyUtmParam(params.campaign);
  if (!source || !medium || !campaign) {
    return { url: null, error: 'UTM source, medium, and campaign are required.' };
  }
  const parsed = new URL(trimmed);
  parsed.searchParams.set('utm_source', source);
  parsed.searchParams.set('utm_medium', medium);
  parsed.searchParams.set('utm_campaign', campaign);
  const content = slugifyUtmParam(params.content || '');
  const term = slugifyUtmParam(params.term || '');
  if (content) parsed.searchParams.set('utm_content', content);
  if (term) parsed.searchParams.set('utm_term', term);
  return { url: parsed.toString(), error: null };
}

export interface RetainerAlert {
  clientId: string;
  clientName: string;
  loggedHours: number;
  retainerHours: number;
  burnPct: number;
  overageHours: number;
  severity: 'warning' | 'critical';
  suggestedOverageFee: number;
}

export function computeRetainerAlerts(
  clients: Client[],
  timeEntries: TimeEntry[],
): RetainerAlert[] {
  const alerts: RetainerAlert[] = [];
  for (const client of clients) {
    if (client.status === 'churned' || client.status === 'paused' || client.retainerHours <= 0) {
      continue;
    }
    const clientEntries = timeEntries.filter((t) => t.clientId === client.id);
    const loggedHours = round1(clientEntries.reduce((sum, t) => sum + t.hours, 0));
    const burnPct = round1((loggedHours / client.retainerHours) * 100);
    if (burnPct >= 85) {
      const overageHours = round1(Math.max(0, loggedHours - client.retainerHours));
      const effectiveRate =
        client.retainerHours > 0 ? client.monthlyRetainer / client.retainerHours : 185;
      const suggestedHours = overageHours > 0 ? Math.ceil(overageHours) : Math.ceil(client.retainerHours * 0.15);
      alerts.push({
        clientId: client.id,
        clientName: client.name,
        loggedHours,
        retainerHours: client.retainerHours,
        burnPct,
        overageHours,
        severity: burnPct >= 100 ? 'critical' : 'warning',
        suggestedOverageFee: round2(suggestedHours * Math.max(165, round2(effectiveRate))),
      });
    }
  }
  return alerts.sort((a, b) => b.burnPct - a.burnPct);
}

export interface CashflowForecastPoint {
  monthLabel: string;
  retainerMRR: number;
  weightedPipeline: number;
  projectedRevenue: number;
  projectedCosts: number;
  netCashflow: number;
}

export function computeCashflowForecast(
  clients: Client[],
  deals: Deal[],
  timeEntries: TimeEntry[],
  expenses: Expense[],
  months = 6,
  startDateStr = '2027-01-01',
): CashflowForecastPoint[] {
  const activeMRR = round2(
    clients
      .filter((c) => c.status === 'active' || c.status === 'onboarding')
      .reduce((sum, c) => sum + c.monthlyRetainer, 0),
  );
  const { weighted: weightedPipeline } = computeWeightedPipeline(deals);
  const monthlyLaborBase = round2(
    timeEntries.reduce((sum, t) => sum + t.hours * t.costRate, 0),
  );
  const monthlyExpenseBase = round2(
    expenses.filter((e) => !e.billableToClient).reduce((sum, e) => sum + e.amount, 0),
  );
  const baseMonthlyCost = round2(monthlyLaborBase + monthlyExpenseBase);

  const start = new Date(`${startDateStr}T00:00:00Z`);
  const monthFormatter = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  });

  const points: CashflowForecastPoint[] = [];
  for (let i = 0; i < months; i++) {
    const dt = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
    // Pipeline ramps progressively into recurring MRR across months 2..6
    const rampFactor = i === 0 ? 0.25 : Math.min(1, 0.25 + i * 0.18);
    const pipeContribution = round2(weightedPipeline * rampFactor);
    const projectedRevenue = round2(activeMRR + pipeContribution);
    // Delivery costs scale modestly (~38% variable labor) with added pipeline revenue
    const projectedCosts = round2(baseMonthlyCost + pipeContribution * 0.38);
    const netCashflow = round2(projectedRevenue - projectedCosts);

    points.push({
      monthLabel: monthFormatter.format(dt),
      retainerMRR: activeMRR,
      weightedPipeline: pipeContribution,
      projectedRevenue,
      projectedCosts,
      netCashflow,
    });
  }
  return points;
}

export interface TimeToInvoiceDraft {
  clientId: string;
  clientName: string;
  billableHours: number;
  retainerFee: number;
  overageHours: number;
  projectFee: number;
  passThroughExpenses: number;
  taxRate: number;
  totalAmount: number;
  lineSummary: string[];
}

export function buildTimeToInvoiceDraft(
  client: Client,
  timeEntries: TimeEntry[],
  expenses: Expense[],
  taxRate: number,
  currency: CurrencyCode = 'INR',
): TimeToInvoiceDraft {
  const billableEntries = timeEntries.filter((t) => t.clientId === client.id && t.billable);
  const billableHours = round1(billableEntries.reduce((sum, t) => sum + t.hours, 0));
  const avgRate =
    billableHours > 0
      ? round2(
          billableEntries.reduce((sum, t) => sum + t.hours * t.hourlyRate, 0) / billableHours,
        )
      : 195;

  const overageHours =
    client.retainerHours > 0 ? round1(Math.max(0, billableHours - client.retainerHours)) : 0;
  const projectFee =
    client.monthlyRetainer > 0
      ? round2(overageHours * avgRate)
      : round2(billableHours * avgRate);

  const clientBillableExpenses = expenses.filter(
    (e) => e.clientId === client.id && e.billableToClient,
  );
  const passThroughExpenses = round2(
    clientBillableExpenses.reduce((sum, e) => sum + e.amount, 0),
  );

  const retainerFee = round2(Math.max(0, client.monthlyRetainer));
  const totalAmount = computeInvoiceTotal(retainerFee, projectFee, passThroughExpenses, taxRate);

  const lineSummary: string[] = [];
  if (retainerFee > 0) {
    lineSummary.push(
      `Monthly Retainer (${client.retainerHours}h cap · ${billableHours}h logged) (${formatCurrency(retainerFee, currency)})`,
    );
  }
  if (projectFee > 0) {
    lineSummary.push(
      overageHours > 0
        ? `Approved Retainer Overage (${overageHours}h @ ${formatCurrency(avgRate, currency)}/h) (${formatCurrency(projectFee, currency)})`
        : `Billable Time Logged (${billableHours}h @ ${formatCurrency(avgRate, currency)}/h) (${formatCurrency(projectFee, currency)})`,
    );
  }
  for (const exp of clientBillableExpenses.slice(0, 4)) {
    lineSummary.push(`Pass-through: ${exp.vendor} (${formatCurrency(exp.amount, currency)})`);
  }
  if (lineSummary.length === 0) {
    lineSummary.push('Agency Services Retainer');
  }

  return {
    clientId: client.id,
    clientName: client.name,
    billableHours,
    retainerFee,
    overageHours,
    projectFee,
    passThroughExpenses,
    taxRate,
    totalAmount,
    lineSummary: lineSummary.slice(0, BLUEPRINT_LIMITS.lineSummaryMax),
  };
}

export interface AgencyNotification {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category:
    | 'Retainer'
    | 'Invoice'
    | 'Recurring'
    | 'Helpdesk'
    | 'HR'
    | 'Sales'
    | 'Calendar'
    | 'Lead Sheet'
    | 'Follow-Up'
    | 'ESCALATED'
    | 'AD GUARDRAIL'
    | 'BACKUP DUE'
    | 'OWNER ALERT';
  title: string;
  detail: string;
  phone?: string;
  targetSection: 'home' | 'finance' | 'helpdesk' | 'hr' | 'sales' | 'calendar' | 'crm' | 'admin' | 'campaigns';
  subTab?: 'sheet' | 'reminders' | 'pipeline';
}

export function computeAgencyNotifications(input: {
  clients: Client[];
  invoices: Invoice[];
  quotations: { id: string; quoteNumber: string; clientName: string; status: string; totalAmount: number }[];
  tickets: { id: string; ticketNumber: string; clientName: string; subject: string; priority: string; stage: string }[];
  leaveRequests: LeaveRequest[];
  timeEntries: TimeEntry[];
  calendarEvents?: CalendarEvent[];
  recurringExpenses?: RecurringExpense[];
  leadContacts?: LeadContact[];
  followUpReminders?: {
    id: string;
    businessName: string;
    contactName: string;
    phone: string;
    followUpDate: string;
    followUpTime: string;
    clientRemarks: string;
    priority: string;
    status: string;
    assignedTo: string;
    notifyAdmin: boolean;
  }[];
  currency?: CurrencyCode;
}): AgencyNotification[] {
  const items: AgencyNotification[] = [];
  const notifCurrency: CurrencyCode = input.currency ?? 'INR';
  const now = new Date();
  const todayIso = formatIsoDateLocal(now);
  const nowTime = formatNowTimeLocal(now);

  // Follow-Up & Calling Reminders (Admin / Owner priority alerts with what client said)
  if (input.followUpReminders && input.followUpReminders.length > 0) {
    for (const rem of input.followUpReminders) {
      if (rem.status === 'completed') continue;
      const isDueOrOverdue = rem.followUpDate < todayIso || (rem.followUpDate === todayIso && (!rem.followUpTime || rem.followUpTime <= nowTime));
      const isDueToday = rem.followUpDate === todayIso;
      if (isDueOrOverdue || isDueToday || rem.priority === 'urgent') {
        const remarkPreview = rem.clientRemarks.trim()
          ? `“${rem.clientRemarks.trim().slice(0, 110)}${rem.clientRemarks.trim().length > 110 ? '…' : ''}”`
          : 'Follow-up call scheduled.';
        items.push({
          id: `notif_followup_${rem.id}`,
          severity: isDueOrOverdue || rem.priority === 'urgent' ? 'critical' : 'warning',
          category: 'Follow-Up',
          title: `${isDueOrOverdue ? 'CALL NOW' : 'Call Reminder'}: ${rem.businessName}${rem.contactName ? ` (${rem.contactName})` : ''}`,
          detail: `${rem.followUpDate}${rem.followUpTime ? ` at ${rem.followUpTime}` : ''} · ${remarkPreview}${rem.assignedTo ? ` · Rep: ${rem.assignedTo}` : ''}`,
          phone: rem.phone || undefined,
          targetSection: 'crm',
          subTab: 'reminders',
        });
      }
    }
  }

  for (const alert of computeRetainerAlerts(input.clients, input.timeEntries)) {
    items.push({
      id: `notif_retainer_${alert.clientId}`,
      severity: alert.severity,
      category: 'Retainer',
      title: `${alert.clientName} at ${alert.burnPct}% retainer burn`,
      detail: `${alert.loggedHours}h of ${alert.retainerHours}h used${alert.overageHours > 0 ? ` (+${alert.overageHours}h overage)` : ''}.`,
      targetSection: 'finance',
    });
  }

  for (const inv of input.invoices.filter((i) => i.status === 'overdue')) {
    items.push({
      id: `notif_inv_${inv.id}`,
      severity: 'critical',
      category: 'Invoice',
      title: `${inv.invoiceNumber} overdue (${inv.clientName})`,
      detail: `${formatCurrency(inv.totalAmount, notifCurrency)} past due since ${inv.dueDate}.`,
      targetSection: 'finance',
    });
  }

  if (input.recurringExpenses && input.recurringExpenses.length > 0) {
    for (const rec of input.recurringExpenses) {
      if (isRecurringExpenseDue(rec, todayIso)) {
        items.push({
          id: `notif_rec_${rec.id}`,
          severity: 'warning',
          category: 'Recurring',
          title: `Recurring payout due: ${rec.vendor}`,
          detail: `${formatCurrency(rec.amount, notifCurrency)} (${rec.category}) scheduled for ${rec.nextRunDate}.`,
          targetSection: 'finance',
        });
      }
    }
  }

  if (input.leadContacts && input.leadContacts.length > 0) {
    for (const lead of input.leadContacts) {
      if (
        lead.followUpDate &&
        lead.status !== 'converted' &&
        lead.status !== 'not_interested' &&
        lead.followUpDate <= todayIso
      ) {
        const isOverdue = lead.followUpDate < todayIso;
        items.push({
          id: `notif_lead_${lead.id}`,
          severity: isOverdue ? 'critical' : 'warning',
          category: 'Lead Sheet',
          title: `${isOverdue ? 'Overdue' : 'Today'} follow-up: ${lead.businessName}`,
          detail: `${lead.contactPerson || lead.phone || 'Contact'} · Due ${lead.followUpDate}${lead.generatedBy ? ` · By ${lead.generatedBy}` : ''}`,
          phone: lead.phone || undefined,
          targetSection: 'crm',
          subTab: 'sheet',
        });
      }
    }
  }

  if (input.calendarEvents && input.calendarEvents.length > 0) {
    const now = new Date();
    const nowTime = formatNowTimeLocal(now);
    for (const ev of input.calendarEvents) {
      if (isCalendarEventOverdue(ev, todayIso, nowTime)) {
        const label =
          ev.category === 'post' ? 'Post' : ev.category === 'work' ? 'Work' : 'Event';
        items.push({
          id: `notif_cal_${ev.id}`,
          severity: ev.priority === 'high' || ev.category === 'post' ? 'critical' : 'warning',
          category: 'Calendar',
          title: `Overdue ${label}: ${ev.title}`,
          detail: `${ev.date}${ev.startTime ? ` · ${ev.startTime}` : ''}${ev.clientName ? ` · ${ev.clientName}` : ''}`,
          targetSection: 'calendar',
        });
      }
    }
  }

  for (const tkt of input.tickets.filter(
    (t) => t.stage !== 'solved' && (t.priority === 'urgent' || t.priority === 'high'),
  )) {
    items.push({
      id: `notif_tkt_${tkt.id}`,
      severity: tkt.priority === 'urgent' ? 'critical' : 'warning',
      category: 'Helpdesk',
      title: `${tkt.ticketNumber} (${tkt.priority.toUpperCase()}): ${tkt.clientName}`,
      detail: tkt.subject,
      targetSection: 'helpdesk',
    });
  }

  for (const lv of input.leaveRequests.filter((l) => l.status === 'pending')) {
    items.push({
      id: `notif_hr_${lv.id}`,
      severity: 'info',
      category: 'HR',
      title: `Pending ${lv.leaveType} — ${lv.memberName}`,
      detail: `${lv.startDate} to ${lv.endDate} (${lv.days}d) awaiting approval.`,
      targetSection: 'hr',
    });
  }

  for (const q of input.quotations.filter((qt) => qt.status === 'confirmed')) {
    items.push({
      id: `notif_so_${q.id}`,
      severity: 'info',
      category: 'Sales',
      title: `${q.quoteNumber} ready to invoice`,
      detail: `${q.clientName} signed ${formatCurrency(q.totalAmount, notifCurrency)} Sales Order.`,
      targetSection: 'sales',
    });
  }

  const order = { critical: 0, warning: 1, info: 2 };
  return items.sort((a, b) => order[a.severity] - order[b.severity]);
}

function escapeIcsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

function formatIcsDate(dateStr: string): string {
  const clean = dateStr.replace(/[^0-9]/g, '');
  return clean.length >= 8 ? clean.slice(0, 8) : '20261215';
}

export function buildIcsCalendar(
  tasks: { id: string; title: string; clientName: string; dueDate: string; assignee: string; status: string }[],
  leaveRequests: LeaveRequest[],
  agencyName: string,
): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${escapeIcsText(agencyName || 'Agency Studio ERP')}//Agency Schedule//EN`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const task of tasks) {
    if (!task.dueDate) continue;
    const dt = formatIcsDate(task.dueDate);
    lines.push(
      'BEGIN:VEVENT',
      `UID:task-${task.id}@desimuchads-erp`,
      `DTSTART;VALUE=DATE:${dt}`,
      `DTEND;VALUE=DATE:${dt}`,
      `SUMMARY:${escapeIcsText(`[Deliverable] ${task.title} (${task.clientName})`)}`,
      `DESCRIPTION:${escapeIcsText(`Assignee: ${task.assignee} | Stage: ${task.status}`)}`,
      'END:VEVENT',
    );
  }

  for (const leave of leaveRequests.filter((l) => l.status !== 'refused')) {
    if (!leave.startDate) continue;
    const startDt = formatIcsDate(leave.startDate);
    const endDt = formatIcsDate(leave.endDate || leave.startDate);
    lines.push(
      'BEGIN:VEVENT',
      `UID:leave-${leave.id}@desimuchads-erp`,
      `DTSTART;VALUE=DATE:${startDt}`,
      `DTEND;VALUE=DATE:${endDt}`,
      `SUMMARY:${escapeIcsText(`[Time Off] ${leave.memberName} — ${leave.leaveType}`)}`,
      `DESCRIPTION:${escapeIcsText(`Status: ${leave.status} | Days: ${leave.days}`)}`,
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function buildGmailComposeUrl(to: string, subject: string, body: string): string {
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: to.trim(),
    su: subject.trim().slice(0, 180),
    body: body.trim().slice(0, 1800),
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase().slice(0, 160);
}

export function isValidEmailAddress(raw: string): boolean {
  const clean = normalizeEmail(raw);
  return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(clean);
}

export function buildWorkspaceAccessId(ownerId: string, memberEmail: string): string {
  return `${ownerId.trim()}__${normalizeEmail(memberEmail)}`;
}

export function buildTeamInviteUrl(origin: string, pathname: string, ownerId: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${cleanOrigin}${cleanPath}?workspace=${encodeURIComponent(ownerId.trim())}`;
}

export function countDatasetRecords(data: {
  clients: unknown[];
  deals: unknown[];
  quotations: unknown[];
  campaigns: unknown[];
  automations: unknown[];
  tasks: unknown[];
  teamMembers: unknown[];
  leaveRequests: unknown[];
  timeEntries: unknown[];
  invoices: unknown[];
  expenses: unknown[];
  tickets: unknown[];
  knowledgeDocs: unknown[];
  chatterLogs: unknown[];
  workspaceRoles: unknown[];
  utmLinks: unknown[];
  creativeAssets: unknown[];
  mediaPlans: unknown[];
  calendarEvents?: unknown[];
  recurringExpenses?: unknown[];
  leadContacts?: unknown[];
  ownerNotes?: unknown[];
  ownerPhoneTargets?: unknown[];
  attendanceLogs?: unknown[];
  clientMessages?: unknown[];
}): number {
  return (
    data.clients.length +
    data.deals.length +
    data.quotations.length +
    data.campaigns.length +
    data.automations.length +
    data.tasks.length +
    data.teamMembers.length +
    data.leaveRequests.length +
    data.timeEntries.length +
    data.invoices.length +
    data.expenses.length +
    data.tickets.length +
    data.knowledgeDocs.length +
    data.chatterLogs.length +
    data.workspaceRoles.length +
    data.utmLinks.length +
    data.creativeAssets.length +
    data.mediaPlans.length +
    (data.calendarEvents?.length ?? 0) +
    (data.recurringExpenses?.length ?? 0) +
    (data.leadContacts?.length ?? 0) +
    (data.ownerNotes?.length ?? 0) +
    (data.ownerPhoneTargets?.length ?? 0) +
    (data.attendanceLogs?.length ?? 0) +
    (data.clientMessages?.length ?? 0)
  );
}

/**
 * Maps legacy stored roles (e.g. `account_manager`) into the 3 active profile styles
 * (`owner`, `creative_media` Employee, `client_viewer` Client) without deleting stored docs.
 */
export function normalizeProfileRole(role: string): 'owner' | 'creative_media' | 'client_viewer' {
  if (role === 'owner') return 'owner';
  if (role === 'client_viewer') return 'client_viewer';
  return 'creative_media';
}

export function canManageTeamForRole(role: string): boolean {
  return role === 'owner';
}

export function canEditFinanceForRole(role: string): boolean {
  return role === 'owner';
}

export function canEditOperationsForRole(role: string): boolean {
  return role === 'owner' || role === 'account_manager' || role === 'creative_media';
}

const VALID_ASSIGNABLE_SET = new Set<string>(ALL_ASSIGNABLE_SECTIONS.map((s) => s.id));

export function getDefaultSectionsForRole(role: WorkspaceRoleType): NavSection[] {
  switch (normalizeProfileRole(role)) {
    case 'owner':
      return ALL_ASSIGNABLE_SECTIONS.map((s) => s.id);
    case 'creative_media':
      return ['crm', 'discuss', 'time', 'calendar', 'hr'];
    case 'client_viewer':
      return ['portal', 'deliverables', 'helpdesk'];
    default:
      return ['portal'];
  }
}

export function sanitizeAllowedSections(sections?: string[] | null): NavSection[] {
  if (!Array.isArray(sections)) return [];
  const unique = new Set<NavSection>();
  for (const s of sections) {
    if (typeof s === 'string' && VALID_ASSIGNABLE_SET.has(s)) {
      unique.add(s as NavSection);
    }
  }
  return Array.from(unique);
}

export function getEffectiveAllowedSections(
  role: WorkspaceRoleType,
  customAllowedSections?: NavSection[] | null,
  isAdminSession = false,
): Set<NavSection> {
  if (isAdminSession || role === 'owner') {
    const full = new Set<NavSection>(['home', ...ALL_ASSIGNABLE_SECTIONS.map((s) => s.id)]);
    if (isAdminSession || role === 'owner') full.add('admin');
    return full;
  }
  const sanitized = sanitizeAllowedSections(customAllowedSections);
  const chosen = sanitized.length > 0 ? sanitized : getDefaultSectionsForRole(role);
  return new Set<NavSection>(['home', ...chosen]);
}

export function isSectionAllowed(
  section: NavSection,
  allowedOrRole: Set<NavSection> | WorkspaceRoleType,
  customAllowedSections?: NavSection[] | null,
  isAdminSession = false,
): boolean {
  if (allowedOrRole instanceof Set) {
    return allowedOrRole.has(section);
  }
  return getEffectiveAllowedSections(allowedOrRole, customAllowedSections, isAdminSession).has(
    section,
  );
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
