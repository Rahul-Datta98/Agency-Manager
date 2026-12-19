import type {
  AttendanceLog,
  CommsBroadcast,
  CurrencyCode,
  DeliverableTask,
  FollowUpReminder,
  HelpdeskTicket,
  Invoice,
  LeadContact,
  LeadContactSource,
  LeadContactStatus,
  LeadRoutingRule,
  LeaveRequest,
  NpsSurveyResponse,
  RecruitmentCandidate,
} from '../types/erp';
import { formatCurrency, generateSafeId } from './erpCalculations';

function clampStr(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .trim()
    .slice(0, maxLen);
}

function safeIso(value: unknown): string {
  const s = clampStr(value, 40);
  return s || new Date().toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// 1. Strict Firestore Payload Sanitizers (matching firebase-blueprint.json & firestore.rules)
// ---------------------------------------------------------------------------

export function sanitizeRecruitmentCandidate(
  input: Partial<RecruitmentCandidate> & { fullName: string; roleTitle: string },
  ownerId: string,
): RecruitmentCandidate {
  const stage = input.stage &&
    ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'].includes(input.stage)
    ? input.stage
    : 'applied';
  const salaryRaw = Number(input.expectedMonthlySalary);
  const expectedMonthlySalary = Number.isFinite(salaryRaw)
    ? Math.max(0, Math.min(10000000, Math.round(salaryRaw)))
    : 0;
  return {
    id: clampStr(input.id, 128) || generateSafeId('cand'),
    ownerId: clampStr(ownerId, 128),
    fullName: clampStr(input.fullName, 120) || 'Unnamed Candidate',
    roleTitle: clampStr(input.roleTitle, 120) || 'Role',
    department: (clampStr(input.department, 40) || 'Creative') as RecruitmentCandidate['department'],
    email: clampStr(input.email, 160),
    phone: clampStr(input.phone, 40),
    source: clampStr(input.source, 80) || 'Referral',
    expectedMonthlySalary,
    resumeUrl: clampStr(input.resumeUrl, 500),
    stage,
    interviewNotes: clampStr(input.interviewNotes, 1200),
    createdAtIso: safeIso(input.createdAtIso),
  };
}

export function sanitizeCommsBroadcast(
  input: Partial<CommsBroadcast> & { body: string },
  ownerId: string,
  sentBy: string,
): CommsBroadcast {
  const channel = input.channel && ['Email', 'SMS', 'WhatsApp'].includes(input.channel)
    ? input.channel
    : 'WhatsApp';
  const audience = input.audience && ['All Leads', 'Active Clients', 'Follow-Up Due'].includes(input.audience)
    ? input.audience
    : 'Active Clients';
  const status = input.status && ['draft', 'queued', 'sent'].includes(input.status)
    ? input.status
    : 'draft';
  const countRaw = Number(input.recipientCount);
  const recipientCount = Number.isFinite(countRaw)
    ? Math.max(0, Math.min(100000, Math.round(countRaw)))
    : 0;
  return {
    id: clampStr(input.id, 128) || generateSafeId('bc'),
    ownerId: clampStr(ownerId, 128),
    channel,
    audience,
    subject: clampStr(input.subject, 160) || `${channel} Campaign`,
    body: clampStr(input.body, 2000) || 'Message',
    recipientCount,
    status,
    sentBy: clampStr(input.sentBy || sentBy, 120),
    sentAtIso: safeIso(input.sentAtIso),
  };
}

export function sanitizeNpsSurvey(
  input: Partial<NpsSurveyResponse> & { clientName: string; score: number },
  ownerId: string,
  submittedBy: string,
): NpsSurveyResponse {
  const scoreRaw = Number(input.score);
  const score = Number.isFinite(scoreRaw) ? Math.max(1, Math.min(10, Math.round(scoreRaw))) : 8;
  return {
    id: clampStr(input.id, 128) || generateSafeId('nps'),
    ownerId: clampStr(ownerId, 128),
    clientName: clampStr(input.clientName, 120) || 'Client',
    score,
    feedback: clampStr(input.feedback, 1000),
    submittedBy: clampStr(input.submittedBy || submittedBy, 120),
    submittedAtIso: safeIso(input.submittedAtIso),
  };
}

export function sanitizeLeadRoutingRule(
  input: Partial<LeadRoutingRule> & { label: string; matchValue: string; assigneeName: string },
  ownerId: string,
): LeadRoutingRule {
  const matchField =
    input.matchField && ['area', 'category', 'source', 'minValue'].includes(input.matchField)
      ? input.matchField
      : 'area';
  return {
    id: clampStr(input.id, 128) || generateSafeId('rule'),
    ownerId: clampStr(ownerId, 128),
    label: clampStr(input.label, 120) || 'Routing Rule',
    matchField,
    matchValue: clampStr(input.matchValue, 240) || 'General',
    assigneeName: clampStr(input.assigneeName, 120) || 'Team',
    active: input.active !== false,
  };
}

// ---------------------------------------------------------------------------
// 2. Morning Focus & One-Tap EOD Summary
// ---------------------------------------------------------------------------

export interface MorningFocusSummary {
  overdueReminders: FollowUpReminder[];
  todayReminders: FollowUpReminder[];
  dueTasksToday: DeliverableTask[];
  overdueTasks: DeliverableTask[];
  openTickets: HelpdeskTicket[];
  onLeaveTodayNames: string[];
  clockedInCount: number;
}

export function computeMorningFocus(params: {
  todayIso: string;
  reminders: FollowUpReminder[];
  tasks: DeliverableTask[];
  tickets: HelpdeskTicket[];
  leaveRequests: LeaveRequest[];
  attendanceLogs: AttendanceLog[];
}): MorningFocusSummary {
  const { todayIso, reminders, tasks, tickets, leaveRequests, attendanceLogs } = params;
  const openRems = reminders.filter((r) => r.status !== 'completed');
  const overdueReminders = openRems.filter((r) => r.followUpDate && r.followUpDate < todayIso);
  const todayReminders = openRems.filter((r) => r.followUpDate === todayIso);

  const activeTasks = tasks.filter((t) => t.status !== 'live' && t.status !== 'approved');
  const overdueTasks = activeTasks.filter((t) => t.dueDate && t.dueDate < todayIso);
  const dueTasksToday = activeTasks.filter((t) => t.dueDate === todayIso);

  const openTickets = tickets.filter((t) => t.stage !== 'solved');
  const onLeaveTodayNames = leaveRequests
    .filter(
      (lr) =>
        lr.status === 'approved' &&
        lr.startDate <= todayIso &&
        lr.endDate >= todayIso,
    )
    .map((lr) => lr.memberName);

  const clockedInCount = attendanceLogs.filter(
    (log) => log.date === todayIso && log.status === 'clocked_in',
  ).length;

  return {
    overdueReminders,
    todayReminders,
    dueTasksToday,
    overdueTasks,
    openTickets,
    onLeaveTodayNames: Array.from(new Set(onLeaveTodayNames)),
    clockedInCount,
  };
}

export interface EodSummaryData {
  dateIso: string;
  callsCompleted: number;
  callsPending: number;
  leadsUpdatedOrFollowUp: number;
  tasksCompleted: number;
  tasksInProgress: number;
  invoicesPaidTodayAmount: number;
  invoicesPaidTodayCount: number;
  attendanceLoggedHours: number;
  clockedInNow: number;
  clockedOutToday: number;
  openTicketsCount: number;
}

export function computeEodSummary(params: {
  todayIso: string;
  reminders: FollowUpReminder[];
  leadContacts: LeadContact[];
  tasks: DeliverableTask[];
  invoices: Invoice[];
  tickets: HelpdeskTicket[];
  attendanceLogs: AttendanceLog[];
}): EodSummaryData {
  const { todayIso, reminders, leadContacts, tasks, invoices, tickets, attendanceLogs } = params;
  const todayLogs = attendanceLogs.filter((l) => l.date === todayIso);
  const paidToday = invoices.filter(
    (inv) => inv.status === 'paid' && (inv.issueDate === todayIso || inv.dueDate === todayIso),
  );
  const callsCompleted = reminders.filter(
    (r) => r.status === 'completed' && r.followUpDate === todayIso,
  ).length;
  const callsPending = reminders.filter(
    (r) => r.status !== 'completed' && r.followUpDate && r.followUpDate <= todayIso,
  ).length;

  const leadsUpdatedOrFollowUp = leadContacts.filter(
    (l) => l.followUpDate === todayIso || l.status === 'contacted' || l.status === 'follow_up',
  ).length;

  const tasksCompleted = tasks.filter(
    (t) => t.status === 'live' || t.status === 'approved',
  ).length;
  const tasksInProgress = tasks.filter(
    (t) => t.status === 'in_production' || t.status === 'client_review',
  ).length;

  const attendanceLoggedHours = Number(
    todayLogs.reduce((sum, l) => sum + (Number(l.totalHours) || 0), 0).toFixed(1),
  );

  return {
    dateIso: todayIso,
    callsCompleted,
    callsPending,
    leadsUpdatedOrFollowUp,
    tasksCompleted,
    tasksInProgress,
    invoicesPaidTodayAmount: paidToday.reduce((sum, i) => sum + (Number(i.totalAmount) || 0), 0),
    invoicesPaidTodayCount: paidToday.length,
    attendanceLoggedHours,
    clockedInNow: todayLogs.filter((l) => l.status === 'clocked_in').length,
    clockedOutToday: todayLogs.filter((l) => l.status === 'clocked_out').length,
    openTicketsCount: tickets.filter((t) => t.stage !== 'solved').length,
  };
}

export function formatEodWhatsAppText(
  eod: EodSummaryData,
  agencyName: string,
  currency: CurrencyCode,
  senderName = '',
): string {
  const header = `*${agencyName} — EOD Summary (${eod.dateIso})*`;
  const byLine = senderName ? `Shared by: ${senderName}` : '';
  const lines = [
    header,
    byLine,
    '',
    `Calls: ${eod.callsCompleted} completed | ${eod.callsPending} still due/overdue`,
    `Leads touched/scheduled today: ${eod.leadsUpdatedOrFollowUp}`,
    `Deliverables: ${eod.tasksCompleted} done/approved | ${eod.tasksInProgress} in progress/review`,
    `Helpdesk: ${eod.openTicketsCount} open ticket(s)`,
    `Attendance: ${eod.clockedInNow} clocked in | ${eod.clockedOutToday} clocked out | ${eod.attendanceLoggedHours}h logged`,
  ];
  if (eod.invoicesPaidTodayCount > 0) {
    lines.push(
      `Payments logged: ${formatCurrency(eod.invoicesPaidTodayAmount, currency)} (${eod.invoicesPaidTodayCount} invoice)`,
    );
  }
  return lines.filter((line, idx) => line !== '' || idx > 1).join('\n');
}

// ---------------------------------------------------------------------------
// 3. Lead Sheet Saved Custom Filters & Column Visibility Controls
// ---------------------------------------------------------------------------

export interface SavedLeadFilterView {
  id: string;
  name: string;
  search: string;
  statusFilter: 'all' | LeadContactStatus;
  sourceFilter: 'all' | LeadContactSource;
  generatorFilter: string;
  sortByScore: boolean;
}

export type LeadSheetColumnKey =
  | 'contact'
  | 'phone'
  | 'area'
  | 'source'
  | 'generatedBy'
  | 'value'
  | 'status'
  | 'followUp'
  | 'notes';

export type LeadSheetColumnVisibility = Record<LeadSheetColumnKey, boolean>;

export const LEAD_SHEET_COLUMN_META: { key: LeadSheetColumnKey; label: string }[] = [
  { key: 'contact', label: 'Contact' },
  { key: 'phone', label: 'Phone / WA' },
  { key: 'area', label: 'Area' },
  { key: 'source', label: 'Source' },
  { key: 'generatedBy', label: 'Generated By' },
  { key: 'value', label: 'Est. Value' },
  { key: 'status', label: 'Status' },
  { key: 'followUp', label: 'Follow-Up' },
  { key: 'notes', label: 'Notes' },
];

export const DEFAULT_LEAD_COLUMN_VISIBILITY: LeadSheetColumnVisibility = {
  contact: true,
  phone: true,
  area: true,
  source: true,
  generatedBy: true,
  value: true,
  status: true,
  followUp: true,
  notes: true,
};

export function upsertSavedLeadFilter(
  existing: SavedLeadFilterView[],
  next: Omit<SavedLeadFilterView, 'id'> & { id?: string },
): SavedLeadFilterView[] {
  const cleanName = clampStr(next.name, 40);
  if (!cleanName) return existing;
  const item: SavedLeadFilterView = {
    id: next.id || `flt_${Date.now()}`,
    name: cleanName,
    search: next.search.trim().slice(0, 120),
    statusFilter: next.statusFilter,
    sourceFilter: next.sourceFilter,
    generatorFilter: next.generatorFilter,
    sortByScore: Boolean(next.sortByScore),
  };
  const filtered = existing.filter((v) => v.name.toLowerCase() !== cleanName.toLowerCase());
  return [item, ...filtered].slice(0, 12);
}

export function buildPersonalizedTemplate(template: string, name: string, agencyName = 'Desi Muchads'): string {
  return (template || '')
    .replace(/\{\{name\}\}/gi, name.trim() || 'there')
    .replace(/\{\{agency\}\}/gi, agencyName);
}

export function buildNpsWhatsAppInviteUrl(phone: string, clientName: string, agencyName = 'Desi Muchads'): string {
  const digits = (phone || '').replace(/\D/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  const msg = `Hi ${clientName || 'there'}, quick 5-second pulse check from ${agencyName}: on a scale of 1 to 10, how happy are you with our work & results this month? Any feedback helps us make next month even sharper!`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(msg)}`;
}
