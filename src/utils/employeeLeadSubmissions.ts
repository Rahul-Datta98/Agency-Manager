import type {
  Deal,
  EmployeeLeadSubmission,
  EmployeeLeadSubmissionStatus,
  EmployeeLeadSubmissionUrgency,
  FollowUpReminder,
  LeadContact,
  LeadContactSource,
  OwnerNote,
} from '../types/erp';
import { LEAD_CONTACT_SOURCES } from '../types/erp';
import { generateSafeId, sanitizeText } from './erpCalculations';
import { extractDurationSecondsFromSummary } from './callTimerUtils';
import { resolveOwnerNotePriority } from './ownerNotes';

export type OwnerReviewBoxTab = 'pending' | 'followup' | 'pipeline' | 'returned';

export interface SubmissionDraftInput {
  businessName: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  area?: string;
  category?: string;
  source?: LeadContactSource;
  estimatedValue?: number;
  website?: string;
  notes?: string;
  urgency?: EmployeeLeadSubmissionUrgency;
  sourceLeadId?: string;
}

export const SUBMISSION_STATUS_META: Record<
  EmployeeLeadSubmissionStatus,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  pending_review: {
    label: 'Pending Owner Review',
    shortLabel: 'Pending Review',
    badgeClass: 'bg-[#FEF08A] text-[#854D0E] border-[#CA8A04]',
  },
  sent_to_followup: {
    label: 'Sent to Follow-Up',
    shortLabel: 'Follow-Up',
    badgeClass: 'bg-[#DBEAFE] text-[#1D4ED8] border-[#2563EB]',
  },
  sent_to_pipeline: {
    label: 'Sent to Sales Pipeline',
    shortLabel: 'Sales Pipeline',
    badgeClass: 'bg-[#EDE9FE] text-[#6D28D9] border-[#7C3AED]',
  },
  sent_to_both: {
    label: 'Pipeline + Follow-Up',
    shortLabel: 'Both Sent',
    badgeClass: 'bg-[#CCFBF1] text-[#0F766E] border-[#0D9488]',
  },
  returned: {
    label: 'Returned — Needs Info',
    shortLabel: 'Returned',
    badgeClass: 'bg-[#FFE4E6] text-[#9F1239] border-[#E11D48]',
  },
  archived: {
    label: 'Archived',
    shortLabel: 'Archived',
    badgeClass: 'bg-slate-200 text-slate-600 border-slate-400',
  },
};

export function sanitizeLeadSubmissionSource(raw: string | undefined): LeadContactSource {
  const clean = String(raw || '').trim();
  if ((LEAD_CONTACT_SOURCES as readonly string[]).includes(clean)) {
    return clean as LeadContactSource;
  }
  return 'Team Member';
}

export function sanitizeSubmissionUrgency(raw: string | undefined): EmployeeLeadSubmissionUrgency {
  if (raw === 'urgent' || raw === 'low' || raw === 'normal') return raw;
  return 'normal';
}

export function clampEstimatedValue(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(100000000, Math.round(num));
}

export function buildNewEmployeeLeadSubmission(params: {
  ownerId: string;
  draft: SubmissionDraftInput;
  submittedByName: string;
  submittedByEmail: string;
  nowIso?: string;
}): EmployeeLeadSubmission {
  const businessName = sanitizeText(params.draft.businessName, 140);
  if (!businessName) {
    throw new Error('Business name is required to send a lead to the owner.');
  }
  const cleanEmail = String(params.submittedByEmail || '').trim().toLowerCase().slice(0, 160);
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('A verified signed-in email is required to send a lead.');
  }
  const nowIso = (params.nowIso || new Date().toISOString()).slice(0, 40);
  return {
    id: generateSafeId('els'),
    ownerId: sanitizeText(params.ownerId || 'desi_muchads_hq', 128) || 'desi_muchads_hq',
    businessName,
    contactPerson: sanitizeText(params.draft.contactPerson || '', 100),
    phone: sanitizeText(params.draft.phone || '', 40),
    email: sanitizeText(params.draft.email || '', 160),
    area: sanitizeText(params.draft.area || '', 140),
    category: sanitizeText(params.draft.category || '', 80),
    source: sanitizeLeadSubmissionSource(params.draft.source),
    estimatedValue: clampEstimatedValue(params.draft.estimatedValue),
    website: sanitizeText(params.draft.website || '', 300),
    notes: sanitizeText(params.draft.notes || '', 1000),
    urgency: sanitizeSubmissionUrgency(params.draft.urgency),
    status: 'pending_review',
    submittedByName: sanitizeText(params.submittedByName || 'Team Member', 120) || 'Team Member',
    submittedByEmail: cleanEmail,
    submittedAtIso: nowIso,
    sourceLeadId: sanitizeText(params.draft.sourceLeadId || '', 128),
    ownerNote: '',
    reviewedBy: '',
    reviewedAtIso: '',
    linkedReminderId: '',
    linkedDealId: '',
    linkedLeadId: '',
  };
}

export function buildSubmissionPatchForResubmit(
  draft: SubmissionDraftInput,
): Partial<EmployeeLeadSubmission> {
  const businessName = sanitizeText(draft.businessName, 140);
  if (!businessName) {
    throw new Error('Business name is required.');
  }
  return {
    businessName,
    contactPerson: sanitizeText(draft.contactPerson || '', 100),
    phone: sanitizeText(draft.phone || '', 40),
    email: sanitizeText(draft.email || '', 160),
    area: sanitizeText(draft.area || '', 140),
    category: sanitizeText(draft.category || '', 80),
    source: sanitizeLeadSubmissionSource(draft.source),
    estimatedValue: clampEstimatedValue(draft.estimatedValue),
    website: sanitizeText(draft.website || '', 300),
    notes: sanitizeText(draft.notes || '', 1000),
    urgency: sanitizeSubmissionUrgency(draft.urgency),
    status: 'pending_review',
  };
}

export function summarizeEmployeeLeadSubmissions(submissions: EmployeeLeadSubmission[]) {
  let pending = 0;
  let urgentPending = 0;
  let followup = 0;
  let pipeline = 0;
  let returned = 0;
  let archived = 0;
  let totalPipelineValue = 0;

  for (const s of submissions) {
    if (s.status === 'pending_review') {
      pending += 1;
      if (s.urgency === 'urgent') urgentPending += 1;
    } else if (s.status === 'sent_to_followup') {
      followup += 1;
    } else if (s.status === 'sent_to_pipeline') {
      pipeline += 1;
      totalPipelineValue += Number(s.estimatedValue || 0);
    } else if (s.status === 'sent_to_both') {
      followup += 1;
      pipeline += 1;
      totalPipelineValue += Number(s.estimatedValue || 0);
    } else if (s.status === 'returned') {
      returned += 1;
    } else if (s.status === 'archived') {
      archived += 1;
    }
  }

  return {
    total: submissions.length,
    pending,
    urgentPending,
    followup,
    pipeline,
    returned,
    archived,
    totalPipelineValue,
  };
}

export function filterSubmissionsByOwnerTab(
  submissions: EmployeeLeadSubmission[],
  tab: OwnerReviewBoxTab,
  searchQuery = '',
): EmployeeLeadSubmission[] {
  const q = searchQuery.trim().toLowerCase();
  const filtered = submissions.filter((s) => {
    const matchesTab =
      tab === 'pending'
        ? s.status === 'pending_review'
        : tab === 'followup'
          ? s.status === 'sent_to_followup' || s.status === 'sent_to_both'
          : tab === 'pipeline'
            ? s.status === 'sent_to_pipeline' || s.status === 'sent_to_both'
            : s.status === 'returned' || s.status === 'archived';
    if (!matchesTab) return false;
    if (!q) return true;
    return (
      s.businessName.toLowerCase().includes(q) ||
      s.contactPerson.toLowerCase().includes(q) ||
      s.phone.toLowerCase().includes(q) ||
      s.area.toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q) ||
      s.submittedByName.toLowerCase().includes(q) ||
      s.notes.toLowerCase().includes(q)
    );
  });

  const urgencyWeight: Record<EmployeeLeadSubmissionUrgency, number> = {
    urgent: 0,
    normal: 1,
    low: 2,
  };
  return filtered.sort((a, b) => {
    if (tab === 'pending') {
      const uDiff = urgencyWeight[a.urgency] - urgencyWeight[b.urgency];
      if (uDiff !== 0) return uDiff;
    }
    return String(b.submittedAtIso || '').localeCompare(String(a.submittedAtIso || ''));
  });
}

export function buildFollowUpFromSubmission(params: {
  submission: EmployeeLeadSubmission;
  ownerId: string;
  followUpDate: string;
  followUpTime: string;
  assignedTo: string;
  createdBy: string;
  ownerNote?: string;
  priority?: FollowUpReminder['priority'];
  nextAction?: string;
}): FollowUpReminder {
  const { submission } = params;
  const noteParts = [
    submission.notes.trim(),
    params.ownerNote?.trim() ? `Owner Note: ${params.ownerNote.trim()}` : '',
    `Submitted by ${submission.submittedByName}`,
  ].filter(Boolean);

  return {
    id: generateSafeId('rem'),
    ownerId: params.ownerId,
    leadId: submission.linkedLeadId || submission.sourceLeadId || '',
    clientId: '',
    businessName: sanitizeText(submission.businessName, 140),
    contactName: sanitizeText(submission.contactPerson || submission.businessName, 100),
    phone: sanitizeText(submission.phone || '', 40),
    followUpDate: params.followUpDate,
    followUpTime: params.followUpTime || '11:00',
    clientRemarks: sanitizeText(noteParts.join(' · '), 1000),
    nextAction: sanitizeText(params.nextAction || 'Owner-confirmed follow-up call', 200),
    priority: params.priority || submission.urgency || 'normal',
    status: 'upcoming',
    assignedTo: sanitizeText(params.assignedTo || submission.submittedByName || 'Team', 100),
    createdBy: sanitizeText(params.createdBy || 'Owner', 100),
    notifyAdmin: true,
  };
}

export function buildLeadContactFromSubmission(params: {
  submission: EmployeeLeadSubmission;
  ownerId: string;
  followUpDate?: string;
  status?: LeadContact['status'];
}): LeadContact {
  const { submission } = params;
  return {
    id: generateSafeId('ldc'),
    ownerId: params.ownerId,
    businessName: sanitizeText(submission.businessName, 140),
    contactPerson: sanitizeText(submission.contactPerson || '', 100),
    phone: sanitizeText(submission.phone || '', 40),
    email: sanitizeText(submission.email || '', 160),
    area: sanitizeText(submission.area || '', 140),
    category: sanitizeText(submission.category || '', 80),
    source: submission.source,
    generatedBy: sanitizeText(submission.submittedByName || 'Team Member', 100),
    status: params.status || 'qualified',
    followUpDate: params.followUpDate || '',
    estimatedValue: clampEstimatedValue(submission.estimatedValue),
    website: sanitizeText(submission.website || '', 300),
    notes: sanitizeText(submission.notes || '', 1000),
  };
}

export function buildDealFromSubmission(params: {
  submission: EmployeeLeadSubmission;
  ownerId: string;
  expectedCloseDate?: string;
  ownerNote?: string;
  serviceLine?: string;
}): Deal {
  const { submission } = params;
  const fallbackCloseDate = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
  const notes = [
    submission.notes.trim(),
    submission.area ? `Area: ${submission.area}` : '',
    submission.phone ? `Phone: ${submission.phone}` : '',
    params.ownerNote?.trim() ? `Owner Note: ${params.ownerNote.trim()}` : '',
    `Submitted by ${submission.submittedByName}`,
  ]
    .filter(Boolean)
    .join(' · ');

  return {
    id: generateSafeId('deal'),
    ownerId: params.ownerId,
    title: sanitizeText(
      `${submission.businessName} — ${submission.category || 'Growth Proposal'}`,
      140,
    ),
    companyName: sanitizeText(submission.businessName, 120),
    contactName: sanitizeText(submission.contactPerson || submission.businessName, 100),
    contactEmail: sanitizeText(submission.email || '', 160),
    stage: 'lead',
    value: Math.min(25000000, clampEstimatedValue(submission.estimatedValue)),
    probability: submission.urgency === 'urgent' ? 40 : 25,
    expectedCloseDate: params.expectedCloseDate || fallbackCloseDate,
    serviceLines: [sanitizeText(params.serviceLine || submission.category || 'Social Media', 60)],
    notes: sanitizeText(notes, 1000),
  };
}

/**
 * Returns the highest-priority active Owner Notes sorted for the Employee Panel
 * Priority & Important Notice bar (pinned first, then P1 -> P2 -> P3 -> P4).
 */
export function sortActiveNoticesForPriorityBar(notes: OwnerNote[]): OwnerNote[] {
  const rank: Record<string, number> = {
    p1_critical: 0,
    p2_high: 1,
    p3_normal: 2,
    p4_low: 3,
  };
  return notes
    .filter((n) => n.status !== 'resolved')
    .slice()
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      const pA = rank[resolveOwnerNotePriority(a)] ?? 9;
      const pB = rank[resolveOwnerNotePriority(b)] ?? 9;
      if (pA !== pB) return pA - pB;
      return (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0);
    });
}

export function buildSubmissionLookupByLeadId(
  submissions: EmployeeLeadSubmission[],
): Map<string, EmployeeLeadSubmission> {
  const map = new Map<string, EmployeeLeadSubmission>();
  for (const s of submissions) {
    const keys = [s.sourceLeadId, s.linkedLeadId].filter(Boolean);
    for (const k of keys) {
      const existing = map.get(k);
      if (!existing || String(s.submittedAtIso || '') > String(existing.submittedAtIso || '')) {
        map.set(k, s);
      }
    }
  }
  return map;
}

export function computeEmployeeDailyGoalProgress(params: {
  todayCalls: number;
  callGoal?: number;
  leadsSentToday: number;
  leadGoal?: number;
  openTasksCompletedToday?: number;
  taskGoal?: number;
}) {
  const callGoal = Math.max(1, params.callGoal ?? 15);
  const leadGoal = Math.max(1, params.leadGoal ?? 5);
  const taskGoal = Math.max(1, params.taskGoal ?? 3);

  const callsPct = Math.min(100, Math.round((Math.max(0, params.todayCalls) / callGoal) * 100));
  const leadsPct = Math.min(100, Math.round((Math.max(0, params.leadsSentToday) / leadGoal) * 100));
  const tasksPct = Math.min(
    100,
    Math.round((Math.max(0, params.openTasksCompletedToday ?? 0) / taskGoal) * 100),
  );
  const overallPct = Math.round((callsPct + leadsPct + tasksPct) / 3);

  return {
    callGoal,
    leadGoal,
    taskGoal,
    callsPct,
    leadsPct,
    tasksPct,
    overallPct,
  };
}

function normalizePhoneMatchDigits(raw: string | undefined): string {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (digits.length < 7) return '';
  return digits.slice(-10);
}

export interface LeadCallSummary {
  callCount: number;
  totalDurationSec: number;
  latestNote: string;
  latestOutcome: string;
  latestCalledAt: string;
}

export function hasRecordedCallForReminder(rem: FollowUpReminder): boolean {
  return Array.isArray(rem.callUpdates) && rem.callUpdates.length > 0;
}

export function getMatchingRemindersForLead(
  lead: LeadContact,
  reminders: FollowUpReminder[],
): FollowUpReminder[] {
  const leadPhone = normalizePhoneMatchDigits(lead.phone);
  const leadName = String(lead.businessName || '').trim().toLowerCase();
  return reminders.filter((rem) => {
    if (rem.leadId && rem.leadId === lead.id) return true;
    const remPhone = normalizePhoneMatchDigits(rem.phone);
    if (leadPhone && remPhone && leadPhone === remPhone) return true;
    const remName = String(rem.businessName || '').trim().toLowerCase();
    return Boolean(leadName && remName && leadName === remName);
  });
}

export function hasRecordedCallForLead(
  lead: LeadContact,
  reminders: FollowUpReminder[],
): boolean {
  if (
    lead.status === 'contacted' ||
    lead.status === 'follow_up' ||
    lead.status === 'qualified' ||
    lead.status === 'converted'
  ) {
    return true;
  }
  return getMatchingRemindersForLead(lead, reminders).some(hasRecordedCallForReminder);
}

export function getCallSummaryFromReminders(reminders: FollowUpReminder[]): LeadCallSummary {
  let callCount = 0;
  let totalDurationSec = 0;
  let latestMs = -1;
  let latestNote = '';
  let latestOutcome = '';
  let latestCalledAt = '';

  for (const rem of reminders) {
    const updates = Array.isArray(rem.callUpdates) ? rem.callUpdates : [];
    for (const u of updates) {
      callCount += 1;
      const parsedDuration = extractDurationSecondsFromSummary(u.summaryText);
      totalDurationSec += Math.max(0, parsedDuration ?? 0);
      const ts = Number.isFinite(Date.parse(u.calledAt || '')) ? Date.parse(u.calledAt) : 0;
      if (ts >= latestMs) {
        latestMs = ts;
        latestNote = String(u.summaryText || '').trim();
        latestOutcome = String(u.outcome || '').trim();
        latestCalledAt = String(u.calledAt || '').trim();
      }
    }
  }

  return {
    callCount,
    totalDurationSec,
    latestNote,
    latestOutcome,
    latestCalledAt,
  };
}

export function getLatestCallSummaryForLead(
  lead: LeadContact,
  reminders: FollowUpReminder[],
): LeadCallSummary {
  return getCallSummaryFromReminders(getMatchingRemindersForLead(lead, reminders));
}

export function formatShortDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  if (safe < 60) return `${safe}s`;
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
}

export function isSubmissionAlreadyPendingForLead(
  leadId: string,
  businessName: string,
  submissions: EmployeeLeadSubmission[],
): boolean {
  const cleanName = String(businessName || '').trim().toLowerCase();
  return submissions.some((s) => {
    if (s.status !== 'pending_review') return false;
    if (leadId && (s.sourceLeadId === leadId || s.linkedLeadId === leadId)) return true;
    return Boolean(cleanName && s.businessName.trim().toLowerCase() === cleanName);
  });
}

export function buildSubmissionFromLeadWithCallContext(params: {
  ownerId: string;
  lead: LeadContact;
  reminders: FollowUpReminder[];
  urgency?: EmployeeLeadSubmissionUrgency;
  extraNote?: string;
  submittedByName: string;
  submittedByEmail: string;
  nowIso?: string;
}): EmployeeLeadSubmission {
  const summary = getLatestCallSummaryForLead(params.lead, params.reminders);
  const noteParts: string[] = [];
  if (summary.callCount > 0) {
    const durPart =
      summary.totalDurationSec > 0 ? ` (${formatShortDuration(summary.totalDurationSec)} talk time)` : '';
    const outcomePart = summary.latestOutcome ? ` · ${summary.latestOutcome}` : '';
    noteParts.push(`Called ${summary.callCount}x${durPart}${outcomePart}`);
  }
  if (summary.latestNote) {
    noteParts.push(`Latest Call: ${summary.latestNote}`);
  } else if (params.lead.notes) {
    noteParts.push(params.lead.notes);
  }
  if (params.extraNote?.trim()) {
    noteParts.push(`Rep Note: ${params.extraNote.trim()}`);
  }

  return buildNewEmployeeLeadSubmission({
    ownerId: params.ownerId,
    draft: {
      businessName: params.lead.businessName,
      contactPerson: params.lead.contactPerson || '',
      phone: params.lead.phone || '',
      email: params.lead.email || '',
      area: params.lead.area || '',
      category: params.lead.category || '',
      source: params.lead.source,
      estimatedValue: params.lead.estimatedValue || 0,
      website: params.lead.website || '',
      notes: noteParts.join(' | '),
      urgency: params.urgency || (params.lead.status === 'qualified' ? 'urgent' : 'normal'),
      sourceLeadId: params.lead.id,
    },
    submittedByName: params.submittedByName,
    submittedByEmail: params.submittedByEmail,
    nowIso: params.nowIso,
  });
}

export function buildSubmissionFromReminder(params: {
  ownerId: string;
  reminder: FollowUpReminder;
  urgency?: EmployeeLeadSubmissionUrgency;
  extraNote?: string;
  submittedByName: string;
  submittedByEmail: string;
  nowIso?: string;
}): EmployeeLeadSubmission {
  const summary = getCallSummaryFromReminders([params.reminder]);
  const noteParts: string[] = [];
  if (summary.callCount > 0) {
    const durPart =
      summary.totalDurationSec > 0 ? ` (${formatShortDuration(summary.totalDurationSec)} talk time)` : '';
    const outcomePart = summary.latestOutcome ? ` · ${summary.latestOutcome}` : '';
    noteParts.push(`Called ${summary.callCount}x${durPart}${outcomePart}`);
  }
  if (summary.latestNote) {
    noteParts.push(`Latest Call: ${summary.latestNote}`);
  } else if (params.reminder.clientRemarks) {
    noteParts.push(params.reminder.clientRemarks);
  }
  if (params.reminder.nextAction) {
    noteParts.push(`Next Action: ${params.reminder.nextAction}`);
  }
  if (params.extraNote?.trim()) {
    noteParts.push(`Rep Note: ${params.extraNote.trim()}`);
  }

  return buildNewEmployeeLeadSubmission({
    ownerId: params.ownerId,
    draft: {
      businessName: params.reminder.businessName,
      contactPerson: params.reminder.contactName || '',
      phone: params.reminder.phone || '',
      source: 'Cold Call',
      notes: noteParts.join(' | '),
      urgency: params.urgency || (params.reminder.priority === 'urgent' ? 'urgent' : 'normal'),
      sourceLeadId: params.reminder.leadId || '',
    },
    submittedByName: params.submittedByName,
    submittedByEmail: params.submittedByEmail,
    nowIso: params.nowIso,
  });
}
