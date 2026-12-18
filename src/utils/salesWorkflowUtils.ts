import type {
  Client,
  Deal,
  DeliverableTask,
  FollowUpReminder,
  LeadContact,
} from '../types/erp';
import { formatIsoDateLocal } from './calendarUtils';
import { generateSafeId, sanitizeText } from './erpCalculations';
import { normalizeLeadWhatsappDigits } from './leadSheetUtils';

export type WhatsAppTemplateId =
  | 'intro_pitch'
  | 'post_call_recap'
  | 'visit_confirm'
  | 'proposal_followup'
  | 're_engage';

export interface WhatsAppFollowUpTemplate {
  id: WhatsAppTemplateId;
  label: string;
  shortLabel: string;
  buildMessage: (vars: {
    contactName: string;
    businessName: string;
    agencyName: string;
    senderName: string;
    nextDate?: string;
    nextTime?: string;
  }) => string;
}

export const WHATSAPP_FOLLOW_UP_TEMPLATES: readonly WhatsAppFollowUpTemplate[] = [
  {
    id: 'intro_pitch',
    label: 'Intro Pitch',
    shortLabel: 'Intro',
    buildMessage: ({ contactName, businessName, agencyName, senderName }) =>
      `Hi ${contactName || 'there'}, this is ${senderName} from ${agencyName}. We put together a few quick growth ideas for ${businessName}. Would you be open to a 10-minute call this week?`,
  },
  {
    id: 'post_call_recap',
    label: 'Post-Call Recap',
    shortLabel: 'Recap',
    buildMessage: ({ contactName, businessName, agencyName, nextDate, nextTime }) =>
      `Hi ${contactName || 'there'}, thanks for speaking with ${agencyName} about ${businessName}!${nextDate ? ` I have penciled in our next check-in for ${nextDate}${nextTime ? ` at ${nextTime}` : ''}.` : ''} Reply here if you need anything before then.`,
  },
  {
    id: 'visit_confirm',
    label: 'Visit Confirmation',
    shortLabel: 'Visit',
    buildMessage: ({ contactName, businessName, agencyName, senderName, nextDate, nextTime }) =>
      `Hi ${contactName || 'there'}, ${senderName} from ${agencyName} confirming our visit to ${businessName}${nextDate ? ` on ${nextDate}` : ''}${nextTime ? ` around ${nextTime}` : ''}. Looking forward to meeting in person!`,
  },
  {
    id: 'proposal_followup',
    label: 'Proposal Follow-Up',
    shortLabel: 'Proposal',
    buildMessage: ({ contactName, businessName, agencyName }) =>
      `Hi ${contactName || 'there'}, checking in on the ${agencyName} proposal we shared for ${businessName}. Happy to walk through deliverables or tailor the monthly retainer scope on a quick call.`,
  },
  {
    id: 're_engage',
    label: 'Warm Re-Engage',
    shortLabel: 'Check-In',
    buildMessage: ({ contactName, businessName, agencyName }) =>
      `Hi ${contactName || 'there'}, hope business is going great at ${businessName}! Whenever you are ready to ramp up content or paid ads, the ${agencyName} team is here to help.`,
  },
] as const;

export function buildTemplatedWhatsAppUrl(
  phone: string,
  templateId: WhatsAppTemplateId,
  vars: {
    contactName: string;
    businessName: string;
    agencyName: string;
    senderName: string;
    nextDate?: string;
    nextTime?: string;
  },
): string | null {
  const digits = normalizeLeadWhatsappDigits(phone);
  if (!digits) return null;
  const tpl =
    WHATSAPP_FOLLOW_UP_TEMPLATES.find((t) => t.id === templateId) ??
    WHATSAPP_FOLLOW_UP_TEMPLATES[0];
  const text = tpl.buildMessage(vars);
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function computeNextCallSchedule(
  daysAhead: number,
  defaultTime = '11:00',
  baseDate: Date = new Date(),
): { followUpDate: string; followUpTime: string } {
  const next = new Date(baseDate.getTime());
  const safeDays = Math.max(1, Math.min(90, Math.round(daysAhead)));
  next.setDate(next.getDate() + safeDays);
  return {
    followUpDate: formatIsoDateLocal(next),
    followUpTime: /^\d{2}:\d{2}$/.test(defaultTime) ? defaultTime : '11:00',
  };
}

export interface LeadConversionBundle {
  client: Client;
  deal: Deal;
  tasks: DeliverableTask[];
  alreadyClientExisted: boolean;
}

/**
 * Builds a complete Client + Won Deal + 3 kickoff DeliverableTask items from a qualified lead.
 */
export function buildLeadConversionBundle(input: {
  lead: LeadContact;
  ownerId: string;
  actorName: string;
  defaultRetainer?: number;
  today?: Date;
}): LeadConversionBundle {
  const { lead, ownerId, actorName } = input;
  const today = input.today ?? new Date();
  const safeActor = sanitizeText(actorName, 100) || 'Agency Owner';
  const bizName = sanitizeText(lead.businessName, 120) || 'New Client';
  const contactName = sanitizeText(lead.contactPerson, 100) || bizName;
  const retainer =
    lead.estimatedValue > 0
      ? Math.round(lead.estimatedValue)
      : Math.max(0, Math.round(input.defaultRetainer ?? 0));

  const renewal = new Date(today.getTime());
  renewal.setDate(renewal.getDate() + 90);
  const due3 = new Date(today.getTime());
  due3.setDate(due3.getDate() + 3);
  const due7 = new Date(today.getTime());
  due7.setDate(due7.getDate() + 7);
  const due10 = new Date(today.getTime());
  due10.setDate(due10.getDate() + 10);

  const clientId = generateSafeId('cli');
  const client: Client = {
    id: clientId,
    ownerId,
    name: bizName,
    industry: sanitizeText(lead.category, 80) || 'General',
    contactName,
    contactEmail: sanitizeText(lead.email, 160),
    contactPhone: sanitizeText(lead.phone, 40),
    website: sanitizeText(lead.website, 240),
    status: 'onboarding',
    health: 'healthy',
    monthlyRetainer: retainer,
    retainerHours: 25,
    billingCycle: 'monthly',
    accountManager: safeActor,
    renewalDate: formatIsoDateLocal(renewal),
    notes: sanitizeText(
      [lead.companyAbout, lead.pitchAngle, lead.notes].filter(Boolean).join(' · '),
      950,
    ),
  };

  const deal: Deal = {
    id: generateSafeId('dl'),
    ownerId,
    title: `${bizName} — Retainer Onboarding`,
    companyName: bizName,
    contactName,
    contactEmail: sanitizeText(lead.email, 160),
    stage: 'won',
    value: retainer,
    probability: 100,
    expectedCloseDate: formatIsoDateLocal(today),
    serviceLines: ['Social & Creative', 'Paid Media'],
    notes: sanitizeText(`Converted from Lead Sheet (${lead.source}) by ${safeActor}.`, 950),
  };

  const tasks: DeliverableTask[] = [
    {
      id: generateSafeId('tsk'),
      ownerId,
      clientId,
      clientName: bizName,
      campaignId: '',
      title: `Kickoff Discovery & Brand Access — ${bizName}`,
      deliverableType: 'Strategy Deck',
      status: 'briefing',
      priority: 'high',
      assignee: safeActor,
      dueDate: formatIsoDateLocal(due3),
      estimatedHours: 3,
      assetUrl: '',
      notes: 'Collect brand kit, ad account access, and social handles.',
    },
    {
      id: generateSafeId('tsk'),
      ownerId,
      clientId,
      clientName: bizName,
      campaignId: '',
      title: `First Month Content Calendar — ${bizName}`,
      deliverableType: 'Social Calendar',
      status: 'briefing',
      priority: 'medium',
      assignee: safeActor,
      dueDate: formatIsoDateLocal(due7),
      estimatedHours: 5,
      assetUrl: '',
      notes: 'Draft hooks, shoot ideas, and posting dates for client approval.',
    },
    {
      id: generateSafeId('tsk'),
      ownerId,
      clientId,
      clientName: bizName,
      campaignId: '',
      title: `Initial Campaign & Tracking Setup — ${bizName}`,
      deliverableType: 'Media Plan',
      status: 'briefing',
      priority: 'medium',
      assignee: safeActor,
      dueDate: formatIsoDateLocal(due10),
      estimatedHours: 4,
      assetUrl: '',
      notes: 'Confirm pixel/UTM setup, target CPA, and launch budget.',
    },
  ];

  return { client, deal, tasks, alreadyClientExisted: false };
}

export interface DailySalesTargetRow {
  repName: string;
  callsToday: number;
  visitsActive: number;
  visitsCompleted: number;
  leadsTouched: number;
  callTarget: number;
  visitTarget: number;
  callPct: number;
  visitPct: number;
  overallScore: number;
}

/**
 * Computes daily call & visit progress per employee for the Owner leaderboard.
 */
export function buildDailySalesTargetsSummary(input: {
  reminders: FollowUpReminder[];
  leadContacts: LeadContact[];
  todayIso: string;
  callTarget: number;
  visitTarget: number;
}): DailySalesTargetRow[] {
  const safeCallTarget = Math.max(1, Math.round(input.callTarget));
  const safeVisitTarget = Math.max(1, Math.round(input.visitTarget));
  const map = new Map<
    string,
    { repName: string; callsToday: number; visitsActive: number; visitsCompleted: number; leadsTouched: number }
  >();

  const ensure = (rawName: string) => {
    const clean = String(rawName ?? '').trim() || 'Unassigned';
    const key = clean.toLowerCase();
    const existing = map.get(key);
    if (existing) return existing;
    const row = {
      repName: clean,
      callsToday: 0,
      visitsActive: 0,
      visitsCompleted: 0,
      leadsTouched: 0,
    };
    map.set(key, row);
    return row;
  };

  for (const rem of input.reminders) {
    const row = ensure(rem.assignedTo || rem.createdBy);
    if (rem.followUpDate === input.todayIso && rem.status === 'completed') {
      row.callsToday += 1;
    }
    const visitDate = (rem.visitUpdatedAt ?? '').slice(0, 10);
    if (rem.visitStatus === 'going_to_visit' || rem.visitStatus === 'on_visit') {
      row.visitsActive += 1;
    } else if (
      rem.visitStatus === 'visited_client' &&
      (!visitDate || visitDate === input.todayIso)
    ) {
      row.visitsCompleted += 1;
    }
  }

  for (const lead of input.leadContacts) {
    if (!lead.generatedBy.trim()) continue;
    const row = ensure(lead.generatedBy);
    if (
      lead.followUpDate === input.todayIso ||
      lead.status === 'contacted' ||
      lead.status === 'qualified' ||
      lead.status === 'converted'
    ) {
      row.leadsTouched += 1;
    }
  }

  return Array.from(map.values())
    .map((r) => {
      const callPct = Math.min(100, Math.round((r.callsToday / safeCallTarget) * 100));
      const visitPct = Math.min(100, Math.round((r.visitsCompleted / safeVisitTarget) * 100));
      return {
        ...r,
        callTarget: safeCallTarget,
        visitTarget: safeVisitTarget,
        callPct,
        visitPct,
        overallScore: r.callsToday * 10 + r.visitsCompleted * 25 + r.visitsActive * 8 + r.leadsTouched * 2,
      };
    })
    .sort((a, b) => b.overallScore - a.overallScore);
}

export type CallOutcomeId =
  | 'no_answer'
  | 'busy'
  | 'interested'
  | 'callback'
  | 'wrong_number';

export interface CallOutcomeOption {
  id: CallOutcomeId;
  label: string;
  shortLabel: string;
  nextStatus: LeadContact['status'];
  bumpDays: number | null;
  noteTag: string;
}

export const CALL_OUTCOME_OPTIONS: readonly CallOutcomeOption[] = [
  {
    id: 'no_answer',
    label: 'No Answer',
    shortLabel: 'No Ans',
    nextStatus: 'follow_up',
    bumpDays: 1,
    noteTag: 'No answer — retry tomorrow',
  },
  {
    id: 'busy',
    label: 'Line Busy',
    shortLabel: 'Busy',
    nextStatus: 'follow_up',
    bumpDays: 1,
    noteTag: 'Line busy — retry tomorrow',
  },
  {
    id: 'callback',
    label: 'Requested Callback',
    shortLabel: 'Callback',
    nextStatus: 'follow_up',
    bumpDays: 2,
    noteTag: 'Asked for callback in 2 days',
  },
  {
    id: 'interested',
    label: 'Interested',
    shortLabel: 'Interested',
    nextStatus: 'qualified',
    bumpDays: 1,
    noteTag: 'Interested — send proposal / book meeting',
  },
  {
    id: 'wrong_number',
    label: 'Wrong Number',
    shortLabel: 'Wrong #',
    nextStatus: 'not_interested',
    bumpDays: null,
    noteTag: 'Wrong / invalid number',
  },
] as const;

export function buildCallOutcomeLeadPatch(
  lead: LeadContact,
  outcomeId: CallOutcomeId,
  actorName: string,
  baseDate: Date = new Date(),
): Partial<LeadContact> {
  const opt = CALL_OUTCOME_OPTIONS.find((o) => o.id === outcomeId) ?? CALL_OUTCOME_OPTIONS[0];
  const stamp = `${formatIsoDateLocal(baseDate)}`;
  const who = sanitizeText(actorName, 40) || 'Team';
  const entry = `[${stamp} · ${who}] ${opt.noteTag}`;
  const mergedNotes = [entry, lead.notes?.trim() || ''].filter(Boolean).join('\n').slice(0, 950);
  const nextFollowUp =
    opt.bumpDays !== null
      ? computeNextCallSchedule(opt.bumpDays, '11:00', baseDate).followUpDate
      : '';
  return {
    status: lead.status === 'converted' ? 'converted' : opt.nextStatus,
    followUpDate: lead.status === 'converted' ? lead.followUpDate : nextFollowUp,
    notes: mergedNotes,
  };
}

export interface LeadDuplicateGroup {
  key: string;
  reason: 'phone' | 'email' | 'business';
  matchLabel: string;
  leads: LeadContact[];
}

export function findDuplicateLeadGroups(leads: LeadContact[]): LeadDuplicateGroup[] {
  const byPhone = new Map<string, LeadContact[]>();
  const byEmail = new Map<string, LeadContact[]>();
  const byBiz = new Map<string, LeadContact[]>();

  for (const lead of leads) {
    const digits = normalizeLeadWhatsappDigits(lead.phone);
    if (digits.length >= 8) {
      const tail = digits.slice(-10);
      byPhone.set(tail, [...(byPhone.get(tail) ?? []), lead]);
    }
    const email = (lead.email || '').trim().toLowerCase();
    if (email && email.includes('@')) {
      byEmail.set(email, [...(byEmail.get(email) ?? []), lead]);
    }
    const biz = (lead.businessName || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    if (biz.length >= 4) {
      byBiz.set(biz, [...(byBiz.get(biz) ?? []), lead]);
    }
  }

  const seenPairs = new Set<string>();
  const groups: LeadDuplicateGroup[] = [];

  const pushGroup = (
    map: Map<string, LeadContact[]>,
    reason: LeadDuplicateGroup['reason'],
    prefix: string,
  ) => {
    for (const [k, list] of map.entries()) {
      if (list.length < 2) continue;
      const sig = list
        .map((l) => l.id)
        .sort()
        .join('|');
      if (seenPairs.has(sig)) continue;
      seenPairs.add(sig);
      groups.push({
        key: `${reason}:${k}`,
        reason,
        matchLabel: `${prefix}: ${k}`,
        leads: list,
      });
    }
  };

  pushGroup(byPhone, 'phone', 'Same phone');
  pushGroup(byEmail, 'email', 'Same email');
  pushGroup(byBiz, 'business', 'Same business');
  return groups;
}

const LEAD_STATUS_RANK: Record<LeadContact['status'], number> = {
  converted: 5,
  qualified: 4,
  follow_up: 3,
  contacted: 2,
  new: 1,
  not_interested: 0,
};

export function buildMergedLeadPatch(primary: LeadContact, duplicate: LeadContact): Partial<LeadContact> {
  const bestStatus =
    LEAD_STATUS_RANK[duplicate.status] > LEAD_STATUS_RANK[primary.status]
      ? duplicate.status
      : primary.status;
  const notes = [primary.notes?.trim(), duplicate.notes?.trim()]
    .filter((n, idx, arr) => Boolean(n) && arr.indexOf(n) === idx)
    .join('\n---\n')
    .slice(0, 950);
  return {
    contactPerson: primary.contactPerson || duplicate.contactPerson,
    phone: primary.phone || duplicate.phone,
    email: primary.email || duplicate.email,
    area: primary.area || duplicate.area,
    category: primary.category || duplicate.category,
    website: primary.website || duplicate.website,
    companyAbout: primary.companyAbout || duplicate.companyAbout || '',
    pitchAngle: primary.pitchAngle || duplicate.pitchAngle || '',
    estimatedValue: Math.max(primary.estimatedValue || 0, duplicate.estimatedValue || 0),
    followUpDate: primary.followUpDate || duplicate.followUpDate,
    status: bestStatus,
    notes,
  };
}

