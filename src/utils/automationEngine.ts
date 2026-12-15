import type {
  CalendarEvent,
  Campaign,
  ChatterLog,
  Client,
  CurrencyCode,
  Deal,
  DeliverableTask,
  FollowUpReminder,
  HelpdeskTicket,
  Invoice,
  LeadContact,
  LeaveRequest,
  Quotation,
  RecurringExpense,
  SalesPerformanceRecord,
} from '../types/erp';
import {
  formatCurrency,
  generateSafeId,
  sanitizeText,
} from './erpCalculations';
import {
  buildSalesPerformanceLeaderboard,
  computeSnoozedFollowUp,
  evaluateFollowUpReminders,
  formatDisplayTime12h,
} from './employeeAndReminders';
import { normalizeLeadWhatsappDigits } from './leadSheetUtils';

export const AUTOMATION_CONFIG_STORAGE_KEY = 'desimuchads_automation_config_v1';
export const LAST_BACKUP_STORAGE_KEY = 'desimuchads_last_backup_iso_v1';

export interface AutomationConfig {
  // 1. Lead Datasheet & Calling Automations
  roundRobinAssign: boolean;
  autoFollowUpOnStatus: boolean;
  autoPromoteQualifiedLead: boolean;
  deduplicateLeadImports: boolean;

  // 2. Follow-Up Reminder & Escalation Automations
  adminEscalationEnabled: boolean;
  escalationThresholdMinutes: number;
  whatsappEmailTemplatesEnabled: boolean;
  postCallSummaryPrompt: boolean;

  // 3. Sales Pipeline, Proposals & Onboarding Automations
  dealWonAutoOnboard: boolean;
  quoteConfirmedAutoInvoice: boolean;
  staleDealNudgeEnabled: boolean;
  staleDealDays: number;

  // 4. Finance, Billing & Subscription Automations
  monthlyRetainerAutoInvoice: boolean;
  overdueInvoiceReminders: boolean;
  recurringExpenseAutoPost: boolean;

  // 5. Employee Performance & HR Automations
  salesCompetitionAutoSync: boolean;
  ownerPerformanceDigestEnabled: boolean;
  retainerRenewalHealthAlerts: boolean;
  renewalAlertDays: number;

  // 6. Creative Delivery, Content Calendar & Client Approvals
  deliverableCalendarAutoSync: boolean;
  clientApprovalAutoAdvance: boolean;
  revisionScopeCreepGuard: boolean;
  revisionLimitThreshold: number;
  stuckReviewBottleneckAlerts: boolean;

  // 7. Marketing Campaigns, Ad Spend & ROAS Guardrails
  campaignBudgetPacingAlerts: boolean;
  budgetAlertThresholdPct: number;
  lowRoasWatchdogEnabled: boolean;
  minRoasThreshold: number;
  weeklyClientCampaignReportEnabled: boolean;

  // 10. Smart Lead Scoring, Untouched-Lead Reassignment & Leave Handover
  autoLeadScoringEnabled: boolean;
  untouchedLeadAutoReassign: boolean;
  untouchedLeadHours: number;
  leaveCoverageAutoHandover: boolean;
  scheduledBackupReminderEnabled: boolean;
  backupReminderIntervalDays: number;
}

export const DEFAULT_AUTOMATION_CONFIG: AutomationConfig = {
  roundRobinAssign: true,
  autoFollowUpOnStatus: true,
  autoPromoteQualifiedLead: true,
  deduplicateLeadImports: true,

  adminEscalationEnabled: true,
  escalationThresholdMinutes: 30,
  whatsappEmailTemplatesEnabled: true,
  postCallSummaryPrompt: true,

  dealWonAutoOnboard: true,
  quoteConfirmedAutoInvoice: true,
  staleDealNudgeEnabled: true,
  staleDealDays: 7,

  monthlyRetainerAutoInvoice: true,
  overdueInvoiceReminders: true,
  recurringExpenseAutoPost: true,

  salesCompetitionAutoSync: true,
  ownerPerformanceDigestEnabled: true,
  retainerRenewalHealthAlerts: true,
  renewalAlertDays: 30,

  deliverableCalendarAutoSync: true,
  clientApprovalAutoAdvance: true,
  revisionScopeCreepGuard: true,
  revisionLimitThreshold: 3,
  stuckReviewBottleneckAlerts: true,

  campaignBudgetPacingAlerts: true,
  budgetAlertThresholdPct: 80,
  lowRoasWatchdogEnabled: true,
  minRoasThreshold: 2.5,
  weeklyClientCampaignReportEnabled: true,

  autoLeadScoringEnabled: true,
  untouchedLeadAutoReassign: true,
  untouchedLeadHours: 4,
  leaveCoverageAutoHandover: true,
  scheduledBackupReminderEnabled: true,
  backupReminderIntervalDays: 7,
};

export interface AutomationExecutionLog {
  id: string;
  timestamp: string;
  category: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 10;
  ruleName: string;
  summary: string;
}

export function loadAutomationConfig(): AutomationConfig {
  try {
    const raw = window.localStorage.getItem(AUTOMATION_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUTOMATION_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AutomationConfig>;
    return {
      ...DEFAULT_AUTOMATION_CONFIG,
      ...parsed,
      escalationThresholdMinutes: Math.max(
        5,
        Math.min(1440, Math.round(Number(parsed.escalationThresholdMinutes ?? 30) || 30)),
      ),
      staleDealDays: Math.max(
        1,
        Math.min(90, Math.round(Number(parsed.staleDealDays ?? 7) || 7)),
      ),
      renewalAlertDays: Math.max(
        5,
        Math.min(120, Math.round(Number(parsed.renewalAlertDays ?? 30) || 30)),
      ),
      revisionLimitThreshold: Math.max(
        1,
        Math.min(10, Math.round(Number(parsed.revisionLimitThreshold ?? 3) || 3)),
      ),
      budgetAlertThresholdPct: Math.max(
        50,
        Math.min(100, Math.round(Number(parsed.budgetAlertThresholdPct ?? 80) || 80)),
      ),
      minRoasThreshold: Math.max(
        0.5,
        Math.min(20, Math.round((Number(parsed.minRoasThreshold ?? 2.5) || 2.5) * 10) / 10),
      ),
      untouchedLeadHours: Math.max(
        1,
        Math.min(72, Math.round(Number(parsed.untouchedLeadHours ?? 4) || 4)),
      ),
      backupReminderIntervalDays: Math.max(
        1,
        Math.min(30, Math.round(Number(parsed.backupReminderIntervalDays ?? 7) || 7)),
      ),
    };
  } catch {
    return { ...DEFAULT_AUTOMATION_CONFIG };
  }
}

export function saveAutomationConfig(config: AutomationConfig): void {
  try {
    window.localStorage.setItem(AUTOMATION_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

function normalizePhoneKey(phone: string): string {
  const digits = (phone || '').replace(/[^0-9]/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

function normalizeTextKey(val: string): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

// ============================================================================
// CATEGORY 1: Lead Datasheet & Calling Automations
// ============================================================================

export function applyRoundRobinAndDedupe(
  incomingLeads: LeadContact[],
  existingLeads: LeadContact[],
  repNames: string[],
  options: {
    deduplicate: boolean;
    roundRobin: boolean;
    startIndex?: number;
  },
): {
  uniqueLeads: LeadContact[];
  duplicateCount: number;
  assignedCount: number;
  nextIndex: number;
} {
  const seenPhones = new Set<string>();
  const seenEmails = new Set<string>();
  const seenNames = new Set<string>();

  for (const existing of existingLeads) {
    const p = normalizePhoneKey(existing.phone);
    if (p.length >= 7) seenPhones.add(p);
    const e = normalizeTextKey(existing.email);
    if (e.includes('@')) seenEmails.add(e);
    const n = normalizeTextKey(existing.businessName);
    if (n) seenNames.add(n);
  }

  const cleanReps = repNames.map((r) => r.trim()).filter(Boolean);
  let rrIdx = Math.max(0, options.startIndex ?? existingLeads.length);
  let duplicateCount = 0;
  let assignedCount = 0;
  const uniqueLeads: LeadContact[] = [];

  for (const lead of incomingLeads) {
    const p = normalizePhoneKey(lead.phone);
    const e = normalizeTextKey(lead.email);
    const n = normalizeTextKey(lead.businessName);

    const isDup =
      options.deduplicate &&
      ((p.length >= 7 && seenPhones.has(p)) ||
        (e.includes('@') && seenEmails.has(e)) ||
        (!p && !e && Boolean(n) && seenNames.has(n)));

    if (isDup) {
      duplicateCount += 1;
      continue;
    }

    if (p.length >= 7) seenPhones.add(p);
    if (e.includes('@')) seenEmails.add(e);
    if (n) seenNames.add(n);

    let generatedBy = lead.generatedBy.trim();
    if (options.roundRobin && !generatedBy && cleanReps.length > 0) {
      generatedBy = cleanReps[rrIdx % cleanReps.length];
      rrIdx += 1;
      assignedCount += 1;
    }

    uniqueLeads.push({
      ...lead,
      generatedBy,
    });
  }

  return {
    uniqueLeads,
    duplicateCount,
    assignedCount,
    nextIndex: rrIdx,
  };
}

export function buildAutoFollowUpFromLead(
  lead: LeadContact,
  ownerId: string,
  createdBy: string,
  now: Date = new Date(),
): FollowUpReminder {
  const target = computeSnoozedFollowUp('2h', now);
  return {
    id: generateSafeId('fup'),
    ownerId,
    leadId: lead.id,
    clientId: '',
    businessName: sanitizeText(lead.businessName, 140),
    contactName: sanitizeText(lead.contactPerson, 100),
    phone: sanitizeText(lead.phone, 40),
    followUpDate: lead.followUpDate || target.followUpDate,
    followUpTime: target.followUpTime,
    clientRemarks: sanitizeText(
      lead.notes || `Auto-scheduled after lead status moved to "${lead.status.replace('_', ' ')}".`,
      1000,
    ),
    nextAction:
      lead.status === 'follow_up'
        ? 'Follow-up callback & confirm requirements'
        : 'Confirm interest & qualify budget',
    priority: lead.status === 'follow_up' ? 'urgent' : 'normal',
    status: 'upcoming',
    assignedTo: sanitizeText(lead.generatedBy || createdBy || 'Sales Team', 100),
    createdBy: sanitizeText(createdBy || 'Automation Engine', 100),
    notifyAdmin: true,
  };
}

// ============================================================================
// CATEGORY 2: Follow-Up Reminder Escalation & 1-Click Templates
// ============================================================================

function parseDateTimeToMs(isoDate: string, hhmm: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!d) return null;
  const t = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '11:00').trim());
  const hh = t ? Number(t[1]) : 11;
  const mm = t ? Number(t[2]) : 0;
  return new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), hh, mm, 0, 0).getTime();
}

export interface EscalatedReminderInfo {
  reminder: FollowUpReminder;
  overdueMinutes: number;
}

export function computeEscalatedReminders(
  reminders: FollowUpReminder[],
  nowIsoDate: string,
  nowTimeHHMM: string,
  thresholdMinutes = 30,
): EscalatedReminderInfo[] {
  const nowMs = parseDateTimeToMs(nowIsoDate, nowTimeHHMM);
  if (nowMs === null) return [];
  const safeThreshold = Math.max(5, thresholdMinutes);
  const escalated: EscalatedReminderInfo[] = [];

  for (const rem of reminders) {
    if (rem.status === 'completed') continue;
    const dueMs = parseDateTimeToMs(rem.followUpDate, rem.followUpTime);
    if (dueMs === null) continue;
    const overdueMinutes = Math.floor((nowMs - dueMs) / 60000);
    if (overdueMinutes >= safeThreshold) {
      escalated.push({ reminder: rem, overdueMinutes });
    }
  }

  return escalated.sort((a, b) => b.overdueMinutes - a.overdueMinutes);
}

export function buildReminderWhatsAppUrl(
  reminder: FollowUpReminder,
  agencyName: string,
): string {
  const digits = normalizeLeadWhatsappDigits(reminder.phone);
  if (!digits) return '';
  const greeting = reminder.contactName ? `Hi ${reminder.contactName}` : `Hi ${reminder.businessName} team`;
  const contextLine = reminder.clientRemarks
    ? `Following up on our earlier chat (${reminder.clientRemarks.slice(0, 140)}).`
    : `Following up on our scheduled discussion.`;
  const nextLine = reminder.nextAction ? `Next step: ${reminder.nextAction}.` : '';
  const message = `${greeting}, this is from ${agencyName}. ${contextLine} ${nextLine} Let us know a good time to connect!`.replace(
    /\s+/g,
    ' ',
  );
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function buildReminderEmailUrl(
  reminder: FollowUpReminder,
  agencyName: string,
  recipientEmail = '',
): string {
  const subject = `Follow-Up: ${reminder.businessName} × ${agencyName}`;
  const greeting = reminder.contactName ? `Hi ${reminder.contactName},` : `Hello ${reminder.businessName} Team,`;
  const body = [
    greeting,
    '',
    reminder.clientRemarks
      ? `Following up on our previous conversation: "${reminder.clientRemarks}"`
      : 'Touching base regarding our scheduled follow-up.',
    reminder.nextAction ? `Next step: ${reminder.nextAction}` : '',
    `Scheduled slot: ${reminder.followUpDate} at ${formatDisplayTime12h(reminder.followUpTime)}`,
    '',
    `Best regards,`,
    `${reminder.assignedTo || agencyName}`,
  ]
    .filter((l, i, arr) => l !== '' || arr[i - 1] !== '')
    .join('\n');

  return `mailto:${encodeURIComponent(recipientEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// ============================================================================
// CATEGORY 3: Sales Pipeline, Proposals & Client Auto-Onboarding
// ============================================================================

function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(`${baseIso}T12:00:00`);
  if (Number.isNaN(d.getTime())) {
    return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  }
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function buildDealWonOnboardingBundle(params: {
  deal: Deal;
  existingClients: Client[];
  existingInvoices: Invoice[];
  ownerId: string;
  defaultTaxRate: number;
  assigneeName: string;
  todayIso: string;
}): {
  newClient: Client | null;
  clientId: string;
  clientName: string;
  starterInvoice: Invoice | null;
  kickoffEvent: CalendarEvent;
  onboardingTasks: DeliverableTask[];
} {
  const { deal, existingClients, existingInvoices, ownerId, defaultTaxRate, assigneeName, todayIso } =
    params;

  const existingClient = existingClients.find(
    (c) => normalizeTextKey(c.name) === normalizeTextKey(deal.companyName),
  );

  let newClient: Client | null = null;
  const clientId = existingClient?.id ?? generateSafeId('cli');
  const clientName = existingClient?.name ?? sanitizeText(deal.companyName, 120);

  if (!existingClient) {
    newClient = {
      id: clientId,
      ownerId,
      name: clientName,
      industry: deal.serviceLines[0] || 'Digital Marketing',
      contactName: sanitizeText(deal.contactName || 'Primary Contact', 100),
      contactEmail: sanitizeText(deal.contactEmail || '', 160),
      status: 'onboarding',
      health: 'healthy',
      monthlyRetainer: Math.max(0, deal.value || 0),
      retainerHours: 40,
      billingCycle: 'monthly',
      accountManager: sanitizeText(assigneeName || 'Account Manager', 100),
      renewalDate: addDaysIso(todayIso, 365),
      notes: sanitizeText(`Auto-onboarded from Won Deal: ${deal.title}. ${deal.notes || ''}`, 1000),
    };
  }

  const invSeq = String(existingInvoices.length + 1).padStart(3, '0');
  const taxRate = Math.max(0, Math.min(50, defaultTaxRate || 18));
  const retainerFee = Math.max(0, deal.value || 0);
  const totalAmount = Math.round(retainerFee * (1 + taxRate / 100));

  const starterInvoice: Invoice | null =
    retainerFee > 0
      ? {
          id: generateSafeId('inv'),
          ownerId,
          clientId,
          clientName,
          invoiceNumber: `INV-${todayIso.slice(0, 7).replace('-', '')}-${invSeq}`,
          issueDate: todayIso,
          dueDate: addDaysIso(todayIso, 7),
          status: 'draft',
          retainerFee,
          projectFee: 0,
          mediaPassThrough: 0,
          taxRate,
          totalAmount,
          lineSummary: [`Initial Retainer — ${sanitizeText(deal.title, 100)}`],
          notes: 'Auto-generated upon Deal Won onboarding automation.',
        }
      : null;

  const kickoffEvent: CalendarEvent = {
    id: generateSafeId('evt'),
    ownerId,
    title: sanitizeText(`Kickoff Call — ${clientName}`, 160),
    category: 'event',
    date: addDaysIso(todayIso, 2),
    startTime: '11:00',
    endTime: '12:00',
    platform: 'Google Meet / Zoom',
    clientId,
    clientName,
    assignee: sanitizeText(assigneeName || 'Account Manager', 100),
    priority: 'high',
    status: 'scheduled',
    location: 'Google Meet',
    notes: sanitizeText(`Onboarding kickoff for "${deal.title}". Align KPIs, ad access, and content calendar.`, 800),
  };

  const ownerRep = sanitizeText(assigneeName || 'Account Manager', 100);
  const onboardingTasks: DeliverableTask[] = [
    {
      id: generateSafeId('tsk'),
      ownerId,
      clientId,
      clientName,
      campaignId: '',
      title: sanitizeText(`${clientName} — Brand Onboarding & Ad Account Access`, 160),
      deliverableType: 'Strategy Deck',
      status: 'briefing',
      priority: 'high',
      assignee: ownerRep,
      dueDate: addDaysIso(todayIso, 3),
      estimatedHours: 4,
      assetUrl: '',
      notes: 'Collect Meta/Google ad access, brand kit, and GST billing details.',
    },
    {
      id: generateSafeId('tsk'),
      ownerId,
      clientId,
      clientName,
      campaignId: '',
      title: sanitizeText(`${clientName} — Month 1 Content & Media Plan`, 160),
      deliverableType: 'Social Calendar',
      status: 'briefing',
      priority: 'medium',
      assignee: ownerRep,
      dueDate: addDaysIso(todayIso, 6),
      estimatedHours: 6,
      assetUrl: '',
      notes: 'Auto-created by Deal Won onboarding automation.',
    },
    {
      id: generateSafeId('tsk'),
      ownerId,
      clientId,
      clientName,
      campaignId: '',
      title: sanitizeText(`${clientName} — Launch First Creative Batch`, 160),
      deliverableType: 'Ad Creative',
      status: 'briefing',
      priority: 'medium',
      assignee: ownerRep,
      dueDate: addDaysIso(todayIso, 10),
      estimatedHours: 8,
      assetUrl: '',
      notes: 'Prepare initial reels/static creatives for client approval.',
    },
  ];

  return {
    newClient,
    clientId,
    clientName,
    starterInvoice,
    kickoffEvent,
    onboardingTasks,
  };
}

export function buildInvoiceFromConfirmedQuotation(
  quote: Quotation,
  existingInvoices: Invoice[],
  ownerId: string,
  todayIso: string,
): Invoice | null {
  if (!quote.clientId) return null;
  const alreadyExists = existingInvoices.some(
    (inv) => inv.notes.includes(quote.quoteNumber) && inv.clientId === quote.clientId,
  );
  if (alreadyExists) return null;

  const seq = String(existingInvoices.length + 1).padStart(3, '0');
  const subtotal = Math.max(0, quote.retainerAmount + quote.setupFee);
  const discounted = subtotal * (1 - Math.max(0, Math.min(100, quote.discountPct || 0)) / 100);
  const totalAmount = Math.round(discounted * (1 + Math.max(0, quote.taxRate || 0) / 100));

  return {
    id: generateSafeId('inv'),
    ownerId,
    clientId: quote.clientId,
    clientName: sanitizeText(quote.clientName, 120),
    invoiceNumber: `INV-${todayIso.slice(0, 7).replace('-', '')}-${seq}`,
    issueDate: todayIso,
    dueDate: addDaysIso(todayIso, 10),
    status: 'draft',
    retainerFee: Math.max(0, quote.retainerAmount || 0),
    projectFee: Math.max(0, quote.setupFee || 0),
    mediaPassThrough: 0,
    taxRate: Math.max(0, Math.min(50, quote.taxRate || 18)),
    totalAmount: Math.max(0, totalAmount || quote.totalAmount || 0),
    lineSummary:
      quote.lineItems.length > 0
        ? quote.lineItems.slice(0, 10)
        : [`Sales Order ${quote.quoteNumber} — ${quote.title}`],
    notes: sanitizeText(`Auto-generated from confirmed Quotation ${quote.quoteNumber}.`, 800),
  };
}

export interface StaleDealAlert {
  deal: Deal;
  daysOverdue: number;
}

export function findStaleDeals(deals: Deal[], todayIso: string, staleDays = 7): StaleDealAlert[] {
  const todayMs = new Date(`${todayIso}T00:00:00`).getTime();
  if (Number.isNaN(todayMs)) return [];
  const alerts: StaleDealAlert[] = [];

  for (const deal of deals) {
    if (deal.stage === 'won' || deal.stage === 'lost') continue;
    if (!deal.expectedCloseDate) continue;
    const closeMs = new Date(`${deal.expectedCloseDate}T00:00:00`).getTime();
    if (Number.isNaN(closeMs)) continue;
    const daysPastClose = Math.floor((todayMs - closeMs) / 86400000);
    if (daysPastClose >= staleDays || daysPastClose >= 0) {
      alerts.push({ deal, daysOverdue: Math.max(0, daysPastClose) });
    }
  }

  return alerts.sort((a, b) => b.daysOverdue - a.daysOverdue);
}

// ============================================================================
// CATEGORY 4: Finance, Billing & Overdue Invoice Reminders
// ============================================================================

export interface OverdueInvoiceCandidate {
  invoice: Invoice;
  daysPastDue: number;
  tier: '3d' | '7d' | '15d+';
  alreadyReminded: boolean;
}

export function findOverdueInvoicesForReminder(
  invoices: Invoice[],
  existingReminders: FollowUpReminder[],
  todayIso: string,
): OverdueInvoiceCandidate[] {
  const todayMs = new Date(`${todayIso}T00:00:00`).getTime();
  if (Number.isNaN(todayMs)) return [];

  const results: OverdueInvoiceCandidate[] = [];
  for (const inv of invoices) {
    if (inv.status === 'paid' || inv.status === 'void' || inv.status === 'draft') continue;
    if (!inv.dueDate) continue;
    const dueMs = new Date(`${inv.dueDate}T00:00:00`).getTime();
    if (Number.isNaN(dueMs)) continue;
    const daysPastDue = Math.floor((todayMs - dueMs) / 86400000);
    if (daysPastDue < 3) continue;

    const tier: OverdueInvoiceCandidate['tier'] =
      daysPastDue >= 15 ? '15d+' : daysPastDue >= 7 ? '7d' : '3d';
    const alreadyReminded = existingReminders.some(
      (r) =>
        r.status !== 'completed' &&
        (r.clientRemarks.includes(inv.invoiceNumber) || r.nextAction.includes(inv.invoiceNumber)),
    );
    results.push({ invoice: inv, daysPastDue, tier, alreadyReminded });
  }

  return results.sort((a, b) => b.daysPastDue - a.daysPastDue);
}

export function buildPaymentReminderFromInvoice(
  candidate: OverdueInvoiceCandidate,
  client: Client | undefined,
  ownerId: string,
  currency: CurrencyCode,
  todayIso: string,
): FollowUpReminder {
  const { invoice, daysPastDue, tier } = candidate;
  return {
    id: generateSafeId('fup'),
    ownerId,
    leadId: '',
    clientId: invoice.clientId,
    businessName: sanitizeText(invoice.clientName, 140),
    contactName: sanitizeText(client?.contactName || 'Accounts Payable', 100),
    phone: sanitizeText(client?.contactPhone || '', 40),
    followUpDate: todayIso,
    followUpTime: '11:00',
    clientRemarks: sanitizeText(
      `Payment reminder (${tier}): Invoice ${invoice.invoiceNumber} for ${formatCurrency(invoice.totalAmount, currency)} is ${daysPastDue} days past due (due ${invoice.dueDate}).`,
      1000,
    ),
    nextAction: `Collect payment for ${invoice.invoiceNumber}`,
    priority: daysPastDue >= 15 ? 'urgent' : 'normal',
    status: 'upcoming',
    assignedTo: sanitizeText(client?.accountManager || 'Finance Team', 100),
    createdBy: 'Billing Automation',
    notifyAdmin: true,
  };
}

// ============================================================================
// CATEGORY 5: Employee Performance Sync, Owner Digest & Renewal/Health Alerts
// ============================================================================

export function computeSalesPerformanceAutoPatch(
  existingRecords: SalesPerformanceRecord[],
  employeeName: string,
  delta: {
    leadsCollected?: number;
    leadsWorking?: number;
    leadsCompleted?: number;
    callsMade?: number;
    followUpsDone?: number;
  },
  ownerId: string,
): { mode: 'update'; id: string; patch: Partial<SalesPerformanceRecord> } | { mode: 'create'; record: SalesPerformanceRecord } | null {
  const cleanName = sanitizeText(employeeName, 120);
  if (!cleanName) return null;

  const existing = existingRecords.find(
    (r) => normalizeTextKey(r.employeeName) === normalizeTextKey(cleanName),
  );

  if (existing) {
    return {
      mode: 'update',
      id: existing.id,
      patch: {
        leadsCollected: Math.max(0, existing.leadsCollected + (delta.leadsCollected ?? 0)),
        leadsWorking: Math.max(0, existing.leadsWorking + (delta.leadsWorking ?? 0)),
        leadsCompleted: Math.max(0, existing.leadsCompleted + (delta.leadsCompleted ?? 0)),
        callsMade: Math.max(0, existing.callsMade + (delta.callsMade ?? 0)),
        followUpsDone: Math.max(0, existing.followUpsDone + (delta.followUpsDone ?? 0)),
      },
    };
  }

  return {
    mode: 'create',
    record: {
      id: generateSafeId('spf'),
      ownerId,
      employeeId: '',
      employeeName: cleanName,
      employeeCode: '',
      department: 'Account Mgmt',
      leadsCollected: Math.max(0, delta.leadsCollected ?? 0),
      leadsWorking: Math.max(0, delta.leadsWorking ?? 0),
      leadsCompleted: Math.max(0, delta.leadsCompleted ?? 0),
      callsMade: Math.max(0, delta.callsMade ?? 0),
      followUpsDone: Math.max(0, delta.followUpsDone ?? 0),
      targetLeads: 25,
      periodLabel: 'Auto-Synced Live',
      updatedNote: 'Synced automatically by Sales Automation',
    },
  };
}

export interface ClientRenewalHealthAlert {
  client: Client;
  reason: 'at_risk' | 'renewal_due';
  daysUntilRenewal: number | null;
}

export function findRenewalAndHealthAlerts(
  clients: Client[],
  todayIso: string,
  renewalWindowDays = 30,
): ClientRenewalHealthAlert[] {
  const todayMs = new Date(`${todayIso}T00:00:00`).getTime();
  if (Number.isNaN(todayMs)) return [];
  const alerts: ClientRenewalHealthAlert[] = [];

  for (const client of clients) {
    if (client.status === 'churned') continue;
    let daysUntilRenewal: number | null = null;
    if (client.renewalDate) {
      const renMs = new Date(`${client.renewalDate}T00:00:00`).getTime();
      if (!Number.isNaN(renMs)) {
        daysUntilRenewal = Math.ceil((renMs - todayMs) / 86400000);
      }
    }

    if (client.health === 'at_risk') {
      alerts.push({ client, reason: 'at_risk', daysUntilRenewal });
    } else if (daysUntilRenewal !== null && daysUntilRenewal <= renewalWindowDays && daysUntilRenewal >= -7) {
      alerts.push({ client, reason: 'renewal_due', daysUntilRenewal });
    }
  }

  return alerts;
}

export interface OwnerPerformanceDigest {
  dateLabel: string;
  agencyName: string;
  totalLeads: number;
  totalCallsLogged: number;
  overdueReminders: number;
  escalatedReminders: number;
  wonDealsCount: number;
  wonDealsValue: number;
  unpaidReceivables: number;
  dueRecurringExpensesCount: number;
  atRiskOrRenewalClients: number;
  topPerformerName: string;
  topPerformerCompleted: number;
  shareableText: string;
}

export function buildOwnerPerformanceDigest(params: {
  agencyName: string;
  currency: CurrencyCode;
  leadContacts: LeadContact[];
  followUpReminders: FollowUpReminder[];
  deals: Deal[];
  invoices: Invoice[];
  clients: Client[];
  recurringExpenses: RecurringExpense[];
  salesPerformance: SalesPerformanceRecord[];
  todayIso: string;
  nowTimeHHMM: string;
  escalationThresholdMinutes: number;
  renewalWindowDays: number;
}): OwnerPerformanceDigest {
  const {
    agencyName,
    currency,
    leadContacts,
    followUpReminders,
    deals,
    invoices,
    clients,
    recurringExpenses,
    salesPerformance,
    todayIso,
    nowTimeHHMM,
    escalationThresholdMinutes,
    renewalWindowDays,
  } = params;

  const evalRem = evaluateFollowUpReminders(followUpReminders, todayIso, nowTimeHHMM);
  const escalated = computeEscalatedReminders(
    followUpReminders,
    todayIso,
    nowTimeHHMM,
    escalationThresholdMinutes,
  );
  const lb = buildSalesPerformanceLeaderboard(salesPerformance, leadContacts);
  const wonDeals = deals.filter((d) => d.stage === 'won');
  const wonDealsValue = wonDeals.reduce((s, d) => s + Math.max(0, d.value || 0), 0);
  const unpaidReceivables = invoices
    .filter((i) => i.status === 'sent' || i.status === 'overdue')
    .reduce((s, i) => s + Math.max(0, i.totalAmount || 0), 0);
  const dueRecurringExpensesCount = recurringExpenses.filter(
    (r) => r.status === 'active' && Boolean(r.nextRunDate) && r.nextRunDate <= todayIso,
  ).length;
  const renewalAlerts = findRenewalAndHealthAlerts(clients, todayIso, renewalWindowDays);
  const topRow = lb.rows[0];

  const shareableText = [
    `📊 ${agencyName} — Owner Performance Digest (${todayIso})`,
    `• Leads in Datasheet: ${leadContacts.length} | Team Calls Logged: ${lb.totalCalls}`,
    `• Follow-Up Alerts: ${evalRem.overdueCount} Overdue (${escalated.length} Escalated to Admin)`,
    `• Won Deals: ${wonDeals.length} (${formatCurrency(wonDealsValue, currency)})`,
    `• Open Receivables: ${formatCurrency(unpaidReceivables, currency)} | Due Recurring Bills: ${dueRecurringExpensesCount}`,
    `• Top Performer: ${topRow ? `${topRow.employeeName} (${topRow.leadsCompleted} completed / ${topRow.leadsCollected} collected)` : 'No records yet'}`,
    `• Client Health & Renewal Alerts: ${renewalAlerts.length}`,
  ].join('\n');

  return {
    dateLabel: todayIso,
    agencyName,
    totalLeads: leadContacts.length,
    totalCallsLogged: lb.totalCalls,
    overdueReminders: evalRem.overdueCount,
    escalatedReminders: escalated.length,
    wonDealsCount: wonDeals.length,
    wonDealsValue,
    unpaidReceivables,
    dueRecurringExpensesCount,
    atRiskOrRenewalClients: renewalAlerts.length,
    topPerformerName: topRow?.employeeName ?? '',
    topPerformerCompleted: topRow?.leadsCompleted ?? 0,
    shareableText,
  };
}

// ============================================================================
// CATEGORY 6: Creative Delivery, Content Calendar & Client Approvals
// ============================================================================

export function buildCalendarSyncForDeliverable(
  task: DeliverableTask,
  existingEvents: CalendarEvent[],
  ownerId: string,
): { mode: 'create'; event: CalendarEvent } | { mode: 'update'; id: string; patch: Partial<CalendarEvent> } | null {
  if (!task.dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(task.dueDate.trim())) return null;

  const taskTag = `[TASK:${task.id}]`;
  const existing = existingEvents.find((ev) => (ev.notes || '').includes(taskTag));

  const isSocialOrVideo =
    task.deliverableType === 'Social Calendar' ||
    task.deliverableType === 'Video Asset' ||
    task.deliverableType === 'Ad Creative';

  const status: CalendarEvent['status'] =
    task.status === 'approved' || task.status === 'live'
      ? 'completed'
      : task.status === 'in_production' || task.status === 'client_review'
        ? 'in_progress'
        : 'scheduled';

  const eventTitle = sanitizeText(
    `${task.deliverableType}: ${task.title}`,
    160,
  );
  const eventNotes = sanitizeText(
    `${taskTag} Auto-synced from Deliverable "${task.title}" (${task.clientName || 'Agency'}). ${task.notes || ''}`.trim(),
    800,
  );

  if (existing) {
    return {
      mode: 'update',
      id: existing.id,
      patch: {
        title: eventTitle,
        date: task.dueDate,
        assignee: sanitizeText(task.assignee || existing.assignee, 100),
        priority: task.priority,
        status,
        notes: eventNotes,
      },
    };
  }

  return {
    mode: 'create',
    event: {
      id: generateSafeId('evt'),
      ownerId,
      title: eventTitle,
      category: isSocialOrVideo ? 'post' : 'work',
      date: task.dueDate,
      startTime: isSocialOrVideo ? '11:00' : '15:00',
      endTime: isSocialOrVideo ? '12:00' : '16:00',
      platform: isSocialOrVideo ? 'Instagram / Social' : 'Agency Studio',
      clientId: task.clientId,
      clientName: sanitizeText(task.clientName || 'Agency Internal', 120),
      assignee: sanitizeText(task.assignee || 'Creative Team', 100),
      priority: task.priority,
      status,
      location: 'Desi Muchads Studio',
      notes: eventNotes,
    },
  };
}

export function buildApprovalChatterLog(
  task: DeliverableTask,
  ownerId: string,
  approverName: string,
  todayIso: string,
): ChatterLog {
  return {
    id: generateSafeId('cht'),
    ownerId,
    channel: 'creative-reviews',
    recordType: 'deliverable',
    recordId: task.id,
    recordTitle: sanitizeText(task.title, 160),
    author: sanitizeText(approverName || 'Client Portal', 100),
    message: sanitizeText(
      `Client approved "${task.title}" (${task.clientName || 'Account'}). Auto-advanced to Ready/Published & notified ${task.assignee || 'Creative Team'}.`,
      600,
    ),
    logType: 'message',
    activityDueDate: todayIso,
    done: true,
  };
}

export interface ScopeCreepAlert {
  clientId: string;
  clientName: string;
  revisionCount: number;
  threshold: number;
  relatedItems: string[];
  suggestedFee: number;
}

export function detectRevisionScopeCreep(
  tasks: DeliverableTask[],
  tickets: HelpdeskTicket[],
  clients: Client[],
  threshold = 3,
): ScopeCreepAlert[] {
  const safeThreshold = Math.max(1, threshold);
  const byClient = new Map<
    string,
    { clientId: string; clientName: string; count: number; items: string[] }
  >();

  const bump = (clientId: string, clientName: string, label: string, inc = 1) => {
    const key = clientId || normalizeTextKey(clientName);
    if (!key) return;
    const prev = byClient.get(key) ?? {
      clientId,
      clientName: clientName || 'Client Account',
      count: 0,
      items: [],
    };
    prev.count += inc;
    if (label && !prev.items.includes(label)) prev.items.push(label);
    byClient.set(key, prev);
  };

  for (const t of tickets) {
    if (t.category === 'Creative Revision' || /revision|rework|change/i.test(t.subject)) {
      bump(t.clientId, t.clientName, `${t.ticketNumber}: ${t.subject}`);
    }
  }

  for (const task of tasks) {
    const revMatches = `${task.title} ${task.notes}`.match(/\b(rev(ision)?\s*#?\d+|v[3-9]|rework|extra edit)/gi);
    if (revMatches && revMatches.length > 0) {
      bump(task.clientId, task.clientName, task.title, revMatches.length);
    }
  }

  const alerts: ScopeCreepAlert[] = [];
  for (const entry of byClient.values()) {
    if (entry.count >= safeThreshold) {
      const cli = clients.find(
        (c) => c.id === entry.clientId || normalizeTextKey(c.name) === normalizeTextKey(entry.clientName),
      );
      const extraRevisions = Math.max(1, entry.count - safeThreshold + 1);
      const suggestedFee = extraRevisions * 3500;
      alerts.push({
        clientId: cli?.id ?? entry.clientId,
        clientName: cli?.name ?? entry.clientName,
        revisionCount: entry.count,
        threshold: safeThreshold,
        relatedItems: entry.items.slice(0, 4),
        suggestedFee,
      });
    }
  }

  return alerts.sort((a, b) => b.revisionCount - a.revisionCount);
}

export function buildScopeCreepAddOnQuotation(
  alert: ScopeCreepAlert,
  existingQuotations: Quotation[],
  ownerId: string,
  defaultTaxRate: number,
  todayIso: string,
): Quotation {
  const seq = String(existingQuotations.length + 1).padStart(3, '0');
  const taxRate = Math.max(0, Math.min(50, defaultTaxRate || 18));
  const totalAmount = Math.round(alert.suggestedFee * (1 + taxRate / 100));
  return {
    id: generateSafeId('qte'),
    ownerId,
    quoteNumber: `QT-${todayIso.slice(0, 7).replace('-', '')}-${seq}`,
    clientId: alert.clientId,
    clientName: sanitizeText(alert.clientName, 120),
    title: sanitizeText(`Extra Revisions Add-On (${alert.revisionCount} rounds) — ${alert.clientName}`, 160),
    status: 'draft',
    validUntil: addDaysIso(todayIso, 14),
    retainerAmount: 0,
    setupFee: alert.suggestedFee,
    discountPct: 0,
    taxRate,
    totalAmount,
    lineItems: [
      `Additional Creative Revision Pack (${alert.revisionCount} logged revisions beyond ${alert.threshold}-round cap)`,
      ...alert.relatedItems.slice(0, 2),
    ],
    notes: 'Auto-generated by Category 6 Revision Scope-Creep Guard.',
  };
}

export interface StuckDeliverableAlert {
  task: DeliverableTask;
  reason: 'overdue' | 'stuck_in_review';
  daysOverdue: number;
}

export function findStuckOrOverdueDeliverables(
  tasks: DeliverableTask[],
  todayIso: string,
): StuckDeliverableAlert[] {
  const todayMs = new Date(`${todayIso}T00:00:00`).getTime();
  if (Number.isNaN(todayMs)) return [];
  const alerts: StuckDeliverableAlert[] = [];

  for (const task of tasks) {
    if (task.status === 'approved') continue;
    let daysOverdue = 0;
    if (task.dueDate) {
      const dueMs = new Date(`${task.dueDate}T00:00:00`).getTime();
      if (!Number.isNaN(dueMs)) {
        daysOverdue = Math.floor((todayMs - dueMs) / 86400000);
      }
    }

    if (daysOverdue > 0) {
      alerts.push({ task, reason: 'overdue', daysOverdue });
    } else if (task.status === 'client_review') {
      alerts.push({ task, reason: 'stuck_in_review', daysOverdue: 0 });
    }
  }

  return alerts.sort((a, b) => b.daysOverdue - a.daysOverdue);
}

// ============================================================================
// CATEGORY 7: Marketing Campaigns, Ad Spend & ROAS Guardrails
// ============================================================================

export interface CampaignGuardrailAlert {
  campaign: Campaign;
  type: 'overspent' | 'pacing_warning' | 'low_roas';
  spendPct: number;
  roas: number;
  cpa: number;
  summary: string;
}

export function evaluateCampaignGuardrails(
  campaigns: Campaign[],
  options: {
    budgetAlertEnabled: boolean;
    budgetThresholdPct: number;
    lowRoasEnabled: boolean;
    minRoasThreshold: number;
  },
): CampaignGuardrailAlert[] {
  const alerts: CampaignGuardrailAlert[] = [];
  const safeBudgetPct = Math.max(50, Math.min(100, options.budgetThresholdPct || 80));
  const safeMinRoas = Math.max(0.5, options.minRoasThreshold || 2.5);

  for (const camp of campaigns) {
    if (camp.status === 'completed' || camp.status === 'draft') continue;
    const spendPct = camp.budget > 0 ? Math.round((camp.spent / camp.budget) * 1000) / 10 : 0;
    const roas = camp.spent > 0 ? Math.round((camp.revenueAttributed / camp.spent) * 100) / 100 : 0;
    const cpa = camp.conversions > 0 ? Math.round(camp.spent / camp.conversions) : 0;

    if (options.budgetAlertEnabled && camp.budget > 0) {
      if (spendPct >= 100) {
        alerts.push({
          campaign: camp,
          type: 'overspent',
          spendPct,
          roas,
          cpa,
          summary: `Overspent (${spendPct}% of budget used on ${camp.channel}). Pause or increase cap immediately.`,
        });
      } else if (spendPct >= safeBudgetPct) {
        alerts.push({
          campaign: camp,
          type: 'pacing_warning',
          spendPct,
          roas,
          cpa,
          summary: `Budget pacing at ${spendPct}% (threshold ${safeBudgetPct}%). Review daily bids.`,
        });
      }
    }

    if (options.lowRoasEnabled && camp.spent > 0 && roas < safeMinRoas) {
      alerts.push({
        campaign: camp,
        type: 'low_roas',
        spendPct,
        roas,
        cpa,
        summary: `ROAS dropped to ${roas.toFixed(2)}x (below ${safeMinRoas.toFixed(1)}x target). Refresh ad creatives & targeting.`,
      });
    }
  }

  return alerts;
}

export function buildCampaignOptimizationTask(
  alert: CampaignGuardrailAlert,
  existingTasks: DeliverableTask[],
  ownerId: string,
  assigneeName: string,
  todayIso: string,
): DeliverableTask | null {
  const campTag = `[CAMP:${alert.campaign.id}:${alert.type}]`;
  const alreadyOpen = existingTasks.some(
    (t) => t.status !== 'approved' && (t.notes || '').includes(campTag),
  );
  if (alreadyOpen) return null;

  const titlePrefix =
    alert.type === 'low_roas'
      ? `Optimize Low ROAS (${alert.roas.toFixed(2)}x)`
      : alert.type === 'overspent'
        ? `Urgent Budget Cap Audit (${alert.spendPct}%)`
        : `Review Ad Pacing (${alert.spendPct}%)`;

  return {
    id: generateSafeId('tsk'),
    ownerId,
    clientId: alert.campaign.clientId,
    clientName: sanitizeText(alert.campaign.clientName || 'Client Campaign', 120),
    campaignId: alert.campaign.id,
    title: sanitizeText(`${titlePrefix} — ${alert.campaign.name}`, 160),
    deliverableType: 'Analytics Report',
    status: 'briefing',
    priority: alert.type === 'overspent' || alert.type === 'low_roas' ? 'urgent' : 'high',
    assignee: sanitizeText(assigneeName || 'Media Buyer', 100),
    dueDate: addDaysIso(todayIso, 1),
    estimatedHours: 2,
    assetUrl: '',
    notes: sanitizeText(`${campTag} ${alert.summary}`, 800),
  };
}

export interface WeeklyClientCampaignReport {
  clientId: string;
  clientName: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  campaignCount: number;
  totalBudget: number;
  totalSpent: number;
  totalRevenue: number;
  totalConversions: number;
  blendedRoas: number;
  avgCpl: number;
  shareableText: string;
  whatsappUrl: string;
  emailUrl: string;
}

export function buildWeeklyClientCampaignReports(params: {
  campaigns: Campaign[];
  clients: Client[];
  agencyName: string;
  currency: CurrencyCode;
  todayIso: string;
}): WeeklyClientCampaignReport[] {
  const { campaigns, clients, agencyName, currency, todayIso } = params;
  const groups = new Map<string, Campaign[]>();

  for (const camp of campaigns) {
    const key = camp.clientId || normalizeTextKey(camp.clientName);
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(camp);
    groups.set(key, list);
  }

  const reports: WeeklyClientCampaignReport[] = [];
  for (const [key, list] of groups.entries()) {
    const first = list[0];
    const cli = clients.find(
      (c) => c.id === first.clientId || normalizeTextKey(c.name) === normalizeTextKey(first.clientName),
    );
    const clientName = cli?.name || first.clientName || 'Client Account';
    const totalBudget = list.reduce((s, c) => s + Math.max(0, c.budget || 0), 0);
    const totalSpent = list.reduce((s, c) => s + Math.max(0, c.spent || 0), 0);
    const totalRevenue = list.reduce((s, c) => s + Math.max(0, c.revenueAttributed || 0), 0);
    const totalConversions = list.reduce((s, c) => s + Math.max(0, c.conversions || 0), 0);
    const blendedRoas = totalSpent > 0 ? Math.round((totalRevenue / totalSpent) * 100) / 100 : 0;
    const avgCpl = totalConversions > 0 ? Math.round(totalSpent / totalConversions) : 0;

    const topLines = list.slice(0, 4).map((c) => {
      const r = c.spent > 0 ? (c.revenueAttributed / c.spent).toFixed(2) : '0.00';
      return `  - ${c.name} (${c.channel}): Spend ${formatCurrency(c.spent, currency)} | ROAS ${r}x | ${c.conversions} conv.`;
    });

    const shareableText = [
      `📈 ${agencyName} — Weekly Campaign Performance Report (${todayIso})`,
      `Client: ${clientName}`,
      `• Total Spend: ${formatCurrency(totalSpent, currency)} / ${formatCurrency(totalBudget, currency)} Budget`,
      `• Attributed Revenue: ${formatCurrency(totalRevenue, currency)} | Blended ROAS: ${blendedRoas.toFixed(2)}x`,
      `• Conversions / Leads: ${totalConversions} | Avg. Cost/Conv: ${avgCpl > 0 ? formatCurrency(avgCpl, currency) : 'N/A'}`,
      'Campaign Breakdown:',
      ...topLines,
    ].join('\n');

    const digits = normalizeLeadWhatsappDigits(cli?.contactPhone || '');
    const whatsappUrl = digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(shareableText)}`
      : `https://wa.me/?text=${encodeURIComponent(shareableText)}`;
    const emailUrl = `mailto:${encodeURIComponent(cli?.contactEmail || '')}?subject=${encodeURIComponent(
      `Weekly Campaign Report — ${clientName} (${todayIso})`,
    )}&body=${encodeURIComponent(shareableText)}`;

    reports.push({
      clientId: cli?.id || key,
      clientName,
      contactName: cli?.contactName || '',
      contactEmail: cli?.contactEmail || '',
      contactPhone: cli?.contactPhone || '',
      campaignCount: list.length,
      totalBudget,
      totalSpent,
      totalRevenue,
      totalConversions,
      blendedRoas,
      avgCpl,
      shareableText,
      whatsappUrl,
      emailUrl,
    });
  }

  return reports.sort((a, b) => b.totalSpent - a.totalSpent);
}

// ============================================================================
// CATEGORY 10: Smart Lead Scoring, Untouched-Lead Reassign, Leave Handover & Backup
// ============================================================================

export type LeadScoreTier = 'hot' | 'warm' | 'cold';

export interface LeadScoreResult {
  score: number;
  tier: LeadScoreTier;
  reasons: string[];
}

export function scoreLeadContact(lead: LeadContact): LeadScoreResult {
  let score = 0;
  const reasons: string[] = [];

  // 1. Deal value potential (max 35)
  const val = Number(lead.estimatedValue) || 0;
  if (val >= 100000) {
    score += 35;
    reasons.push('High-value ₹1L+');
  } else if (val >= 50000) {
    score += 25;
    reasons.push('Mid-high value');
  } else if (val >= 20000) {
    score += 15;
    reasons.push('Standard retainer fit');
  } else if (val > 0) {
    score += 8;
  }

  // 2. Reachability completeness (max 35)
  const digits = (lead.phone || '').replace(/[^0-9]/g, '');
  if (digits.length >= 10) {
    score += 20;
    reasons.push('Direct phone');
  } else if (digits.length >= 7) {
    score += 12;
  }
  if ((lead.email || '').includes('@')) {
    score += 10;
    reasons.push('Email verified');
  }
  if ((lead.contactPerson || '').trim().length >= 2) {
    score += 5;
  }

  // 3. Lead source intent (max 15)
  if (
    lead.source === 'Referral / Partner' ||
    lead.source === 'Website Form' ||
    lead.source === 'WhatsApp' ||
    lead.source === 'Walk-in / Event'
  ) {
    score += 15;
    reasons.push('High-intent source');
  } else if (
    lead.source === 'Instagram / DM' ||
    lead.source === 'Meta / Google Ads' ||
    lead.source === 'Team Member'
  ) {
    score += 10;
  } else {
    score += 6;
  }

  // 4. Pipeline momentum (max 15)
  if (lead.status === 'qualified' || lead.status === 'converted') {
    score += 15;
    reasons.push('Qualified momentum');
  } else if (lead.status === 'follow_up') {
    score += 12;
    reasons.push('Active follow-up');
  } else if (lead.status === 'contacted') {
    score += 8;
  } else if (lead.status === 'new') {
    score += 5;
  } else if (lead.status === 'not_interested') {
    score = Math.max(0, score - 35);
    reasons.push('Marked not interested');
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  const tier: LeadScoreTier = finalScore >= 70 ? 'hot' : finalScore >= 40 ? 'warm' : 'cold';
  return { score: finalScore, tier, reasons };
}

export interface UntouchedLeadCandidate {
  lead: LeadContact;
  currentRep: string;
  nextRep: string;
  reason: string;
}

export function findUntouchedLeadsForReassignment(
  leads: LeadContact[],
  reminders: FollowUpReminder[],
  repPool: string[],
  todayIso: string,
): UntouchedLeadCandidate[] {
  const cleanReps = Array.from(new Set(repPool.map((r) => r.trim()).filter(Boolean)));
  if (cleanReps.length < 2) return [];

  const candidates: UntouchedLeadCandidate[] = [];
  let rrCursor = 0;

  for (const lead of leads) {
    if (lead.status !== 'new') continue;
    const hasCompletedCall = reminders.some(
      (r) =>
        r.status === 'completed' &&
        (r.leadId === lead.id ||
          (normalizeTextKey(r.businessName) === normalizeTextKey(lead.businessName) &&
            Boolean(lead.businessName))),
    );
    if (hasCompletedCall) continue;

    const currentRep = lead.generatedBy.trim();
    const isPastFollowUp = Boolean(lead.followUpDate) && lead.followUpDate < todayIso;
    const isUntouchedNew = !currentRep || isPastFollowUp || !lead.notes.includes('[Reassigned');

    if (!isUntouchedNew) continue;

    const alternateReps = cleanReps.filter(
      (r) => normalizeTextKey(r) !== normalizeTextKey(currentRep),
    );
    if (alternateReps.length === 0) continue;

    const nextRep = alternateReps[rrCursor % alternateReps.length];
    rrCursor += 1;

    candidates.push({
      lead,
      currentRep: currentRep || 'Unassigned',
      nextRep,
      reason: isPastFollowUp
        ? `Follow-up date ${lead.followUpDate} missed while still New`
        : currentRep
          ? `Untouched New lead assigned to ${currentRep}`
          : 'Unassigned New lead waiting for first call',
    });
  }

  return candidates;
}

export interface LeaveHandoverPlan {
  memberName: string;
  backupAssignee: string;
  reminderUpdates: { id: string; businessName: string; patch: Partial<FollowUpReminder> }[];
  taskUpdates: { id: string; title: string; patch: Partial<DeliverableTask> }[];
}

export function buildLeaveCoverageHandoverPlan(params: {
  leave: LeaveRequest;
  reminders: FollowUpReminder[];
  tasks: DeliverableTask[];
  activeRepPool: string[];
}): LeaveHandoverPlan | null {
  const { leave, reminders, tasks, activeRepPool } = params;
  const memberKey = normalizeTextKey(leave.memberName);
  if (!memberKey) return null;

  const backups = activeRepPool
    .map((r) => r.trim())
    .filter((r) => Boolean(r) && normalizeTextKey(r) !== memberKey);
  const backupAssignee = backups[0] || 'Account Manager';

  const inLeaveWindow = (isoDate: string): boolean => {
    if (!isoDate) return false;
    return isoDate >= leave.startDate && isoDate <= leave.endDate;
  };

  const reminderUpdates = reminders
    .filter(
      (r) =>
        r.status !== 'completed' &&
        normalizeTextKey(r.assignedTo) === memberKey &&
        inLeaveWindow(r.followUpDate),
    )
    .map((r) => ({
      id: r.id,
      businessName: r.businessName,
      patch: {
        assignedTo: backupAssignee,
        clientRemarks: sanitizeText(
          `${r.clientRemarks} [Leave Handover from ${leave.memberName} (${leave.startDate}→${leave.endDate}) to ${backupAssignee}]`.trim(),
          1000,
        ),
      } as Partial<FollowUpReminder>,
    }));

  const taskUpdates = tasks
    .filter(
      (t) =>
        t.status !== 'approved' &&
        normalizeTextKey(t.assignee) === memberKey &&
        inLeaveWindow(t.dueDate),
    )
    .map((t) => ({
      id: t.id,
      title: t.title,
      patch: {
        assignee: backupAssignee,
        notes: sanitizeText(
          `${t.notes} [Leave Handover from ${leave.memberName} (${leave.startDate}→${leave.endDate}) to ${backupAssignee}]`.trim(),
          800,
        ),
      } as Partial<DeliverableTask>,
    }));

  return {
    memberName: leave.memberName,
    backupAssignee,
    reminderUpdates,
    taskUpdates,
  };
}

export interface BackupReminderStatus {
  lastBackupIso: string | null;
  daysSinceBackup: number | null;
  isDue: boolean;
  intervalDays: number;
}

export function loadLastBackupIso(): string | null {
  try {
    return window.localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function recordBackupExportedNow(isoDate: string): void {
  try {
    window.localStorage.setItem(LAST_BACKUP_STORAGE_KEY, isoDate);
  } catch {
    // ignore storage errors
  }
}

export function evaluateBackupReminderStatus(
  lastBackupIso: string | null,
  todayIso: string,
  intervalDays = 7,
): BackupReminderStatus {
  const safeInterval = Math.max(1, intervalDays);
  if (!lastBackupIso) {
    return { lastBackupIso: null, daysSinceBackup: null, isDue: true, intervalDays: safeInterval };
  }
  const lastMs = new Date(`${lastBackupIso.slice(0, 10)}T00:00:00`).getTime();
  const todayMs = new Date(`${todayIso.slice(0, 10)}T00:00:00`).getTime();
  if (Number.isNaN(lastMs) || Number.isNaN(todayMs)) {
    return { lastBackupIso, daysSinceBackup: null, isDue: true, intervalDays: safeInterval };
  }
  const daysSinceBackup = Math.max(0, Math.floor((todayMs - lastMs) / 86400000));
  return {
    lastBackupIso: lastBackupIso.slice(0, 10),
    daysSinceBackup,
    isDue: daysSinceBackup >= safeInterval,
    intervalDays: safeInterval,
  };
}

