import type {
  ChatterLog,
  Deal,
  DealStage,
  FollowUpReminder,
  LeadContact,
  LeadContactSource,
  LeaveRequest,
  SalesPerformanceRecord,
  TeamMember,
} from '../types/erp';

export const LOST_REASONS = [
  'Too expensive / Budget gap',
  'Lost to competitor',
  'Timing / Revisit later',
  'Scope mismatch',
  'No response / Ghosted',
  'Handling in-house',
  'Decision maker changed',
] as const;

export type LostReason = (typeof LOST_REASONS)[number];

export interface ParsedLostReason {
  reason: string;
  competitor: string;
  detail: string;
}

const LOST_TAG_RE = /\[LOST_REASON:\s*([^\]|]+)(?:\|\s*COMP:\s*([^\]]*))?\]/i;
const UTM_TAG_RE = /\[UTM:\s*([^\]|]*)\|([^\]|]*)\|([^\]]*)\]/i;
const ESIGN_TAG_RE = /\[ESIGN:\s*([^\]|]+)\|([^\]|]+)\|([^\]]+)\]/i;

function addDaysIso(baseIso: string, days: number): string {
  const parts = baseIso.slice(0, 10).split('-').map(Number);
  const d =
    parts.length === 3 && parts.every((n) => Number.isFinite(n))
      ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days))
      : new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export function cleanMetadataTags(notes: string): string {
  return (notes || '')
    .replace(LOST_TAG_RE, '')
    .replace(UTM_TAG_RE, '')
    .replace(ESIGN_TAG_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function encodeLostReasonNote(
  existingNotes: string,
  reason: string,
  competitor = '',
  detail = '',
): string {
  const stripped = (existingNotes || '').replace(LOST_TAG_RE, '').trim();
  const safeReason = reason.trim().replace(/[\[\]|]/g, ' ');
  const safeComp = competitor.trim().replace(/[\[\]|]/g, ' ');
  const tag = `[LOST_REASON: ${safeReason}${safeComp ? ` | COMP: ${safeComp}` : ''}]`;
  const parts = [tag, detail.trim(), stripped].filter(Boolean);
  return parts.join('\n').slice(0, 990);
}

export function parseLostReasonFromNote(notes: string): ParsedLostReason | null {
  const m = (notes || '').match(LOST_TAG_RE);
  if (!m) return null;
  return {
    reason: m[1].trim(),
    competitor: (m[2] || '').trim(),
    detail: cleanMetadataTags(notes),
  };
}

export interface LostReasonStat {
  reason: string;
  count: number;
  lostValue: number;
  pct: number;
}

export function computeLostReasonBreakdown(deals: Deal[]): LostReasonStat[] {
  const lostDeals = deals.filter((d) => d.stage === 'lost');
  if (lostDeals.length === 0) return [];
  const map = new Map<string, { count: number; lostValue: number }>();
  for (const d of lostDeals) {
    const parsed = parseLostReasonFromNote(d.notes);
    const key = parsed?.reason || 'Unspecified / Legacy';
    const cur = map.get(key) || { count: 0, lostValue: 0 };
    cur.count += 1;
    cur.lostValue += Number(d.value) || 0;
    map.set(key, cur);
  }
  return Array.from(map.entries())
    .map(([reason, v]) => ({
      reason,
      count: v.count,
      lostValue: v.lostValue,
      pct: Math.round((v.count / lostDeals.length) * 100),
    }))
    .sort((a, b) => b.count - a.count || b.lostValue - a.lostValue);
}

export interface DealActivityBadgeSummary {
  overdueCount: number;
  todayCount: number;
  upcomingCount: number;
  totalOpen: number;
  nextDueDate: string;
  nextActionLabel: string;
}

function normMatch(v: string): string {
  return (v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function computeDealActivityBadges(
  deal: Deal,
  reminders: FollowUpReminder[],
  chatterLogs: ChatterLog[],
  todayIso: string,
): DealActivityBadgeSummary {
  const target = normMatch(deal.companyName);
  const titleNorm = normMatch(deal.title);

  let overdueCount = 0;
  let todayCount = 0;
  let upcomingCount = 0;
  let nextDueDate = '';
  let nextActionLabel = '';

  const considerItem = (dueDate: string, label: string) => {
    if (!dueDate) return;
    if (dueDate < todayIso) overdueCount += 1;
    else if (dueDate === todayIso) todayCount += 1;
    else upcomingCount += 1;

    if (!nextDueDate || dueDate < nextDueDate) {
      nextDueDate = dueDate;
      nextActionLabel = label;
    }
  };

  for (const r of reminders) {
    if (r.status === 'completed') continue;
    const rn = normMatch(r.businessName);
    const linked =
      r.leadId === deal.id ||
      (target.length >= 3 && rn && (rn === target || rn.includes(target) || target.includes(rn)));
    if (!linked) continue;
    considerItem(r.followUpDate, r.nextAction || 'Follow-up call');
  }

  for (const log of chatterLogs) {
    if (log.done || !log.activityDueDate) continue;
    const linked =
      log.recordId === deal.id ||
      (titleNorm.length >= 4 && normMatch(log.recordTitle).includes(titleNorm));
    if (!linked) continue;
    considerItem(log.activityDueDate, log.message.slice(0, 48));
  }

  return {
    overdueCount,
    todayCount,
    upcomingCount,
    totalOpen: overdueCount + todayCount + upcomingCount,
    nextDueDate,
    nextActionLabel,
  };
}

export interface ActivityPlanStep {
  dayOffset: number;
  time: string;
  priority: 'low' | 'normal' | 'urgent';
  nextAction: string;
  channelHint: string;
}

export interface ActivityPlanPreset {
  id: string;
  name: string;
  recommendedStage: DealStage;
  summary: string;
  steps: ActivityPlanStep[];
}

export const ACTIVITY_PLAN_PRESETS: ActivityPlanPreset[] = [
  {
    id: 'inbound_fast_track',
    name: 'Inbound Fast-Track',
    recommendedStage: 'lead',
    summary: 'Day 0 intro call -> Day 2 WhatsApp portfolio -> Day 5 discovery check-in',
    steps: [
      { dayOffset: 0, time: '11:30', priority: 'urgent', nextAction: '[CALL] Intro call & qualify monthly budget', channelHint: 'VoIP / Call' },
      { dayOffset: 2, time: '15:00', priority: 'normal', nextAction: '[EMAIL/WA] Send agency reel deck & case studies', channelHint: 'WhatsApp / Email' },
      { dayOffset: 5, time: '12:00', priority: 'normal', nextAction: '[DEMO] Book 15-min strategy audit call', channelHint: 'Meet / Call' },
    ],
  },
  {
    id: 'discovery_nurture',
    name: 'Discovery Audit Plan',
    recommendedStage: 'discovery',
    summary: 'Day 1 audit email -> Day 3 call review -> Day 7 demo pitch',
    steps: [
      { dayOffset: 1, time: '11:00', priority: 'normal', nextAction: '[EMAIL] Share Instagram & ad account quick audit', channelHint: 'Email' },
      { dayOffset: 3, time: '16:00', priority: 'urgent', nextAction: '[CALL] Walk through growth gaps & confirm scope', channelHint: 'VoIP / Call' },
      { dayOffset: 7, time: '14:30', priority: 'normal', nextAction: '[DEMO] Present retainer roadmap & commercials', channelHint: 'Demo' },
    ],
  },
  {
    id: 'proposal_followup',
    name: 'Proposal Close Sequence',
    recommendedStage: 'proposal',
    summary: 'Day 1 quote confirmation -> Day 3 objection call -> Day 6 final nudge',
    steps: [
      { dayOffset: 1, time: '12:00', priority: 'normal', nextAction: '[WHATSAPP] Confirm quote received & answer doubts', channelHint: 'WhatsApp' },
      { dayOffset: 3, time: '16:30', priority: 'urgent', nextAction: '[CALL] Objection check & offer starter sprint option', channelHint: 'VoIP / Call' },
      { dayOffset: 6, time: '11:30', priority: 'normal', nextAction: '[EMAIL] Final validity reminder before slot closes', channelHint: 'Email' },
    ],
  },
  {
    id: 'negotiation_sprint',
    name: 'Negotiation Final Push',
    recommendedStage: 'negotiation',
    summary: 'Day 0 commercial alignment -> Day 2 e-sign link -> Day 4 kickoff slot hold',
    steps: [
      { dayOffset: 0, time: '15:30', priority: 'urgent', nextAction: '[CALL] Finalize retainer fee & payment terms', channelHint: 'VoIP / Call' },
      { dayOffset: 2, time: '11:00', priority: 'urgent', nextAction: '[QUOTE] Send interactive E-Sign link & UPI details', channelHint: 'Email / WA' },
      { dayOffset: 4, time: '14:00', priority: 'normal', nextAction: '[ONBOARD] Lock kickoff call date upon advance', channelHint: 'Call' },
    ],
  },
];

export function buildPlanReminders(
  presetId: string,
  deal: Deal,
  ownerId: string,
  assignedTo: string,
  createdBy: string,
  todayIso: string,
): Omit<FollowUpReminder, 'id'>[] {
  const preset =
    ACTIVITY_PLAN_PRESETS.find((p) => p.id === presetId) || ACTIVITY_PLAN_PRESETS[0];
  return preset.steps.map((step, idx) => ({
    ownerId,
    leadId: deal.id,
    clientId: '',
    businessName: deal.companyName,
    contactName: deal.contactName,
    phone: '',
    followUpDate: addDaysIso(todayIso, step.dayOffset),
    followUpTime: step.time,
    clientRemarks: `Auto-plan: ${preset.name} (Step ${idx + 1}/${preset.steps.length}) · ${deal.title}`,
    nextAction: step.nextAction,
    priority: step.priority,
    status: 'upcoming',
    assignedTo: assignedTo || 'Unassigned',
    createdBy: createdBy || 'CRM Automation',
    notifyAdmin: step.priority === 'urgent',
  }));
}

export function predictDealProbability(
  deal: Deal,
  reminders: FollowUpReminder[],
  chatterLogs: ChatterLog[],
  todayIso: string,
): { probability: number; reasons: string[] } {
  const stageBase: Record<DealStage, number> = {
    lead: 15,
    discovery: 32,
    proposal: 56,
    negotiation: 78,
    won: 100,
    lost: 0,
  };
  if (deal.stage === 'won') return { probability: 100, reasons: ['Deal closed won'] };
  if (deal.stage === 'lost') return { probability: 0, reasons: ['Deal marked lost'] };

  let score = stageBase[deal.stage] ?? 20;
  const reasons: string[] = [`Stage base (${score}%)`];

  const badges = computeDealActivityBadges(deal, reminders, chatterLogs, todayIso);
  if (badges.overdueCount > 0) {
    score -= Math.min(18, badges.overdueCount * 6);
    reasons.push(`${badges.overdueCount} overdue task${badges.overdueCount > 1 ? 's' : ''} (-${Math.min(18, badges.overdueCount * 6)}%)`);
  } else if (badges.todayCount + badges.upcomingCount > 0) {
    score += 7;
    reasons.push('Active next step booked (+7%)');
  }

  const target = normMatch(deal.companyName);
  const relatedReminders = reminders.filter((r) => {
    const rn = normMatch(r.businessName);
    return target.length >= 3 && rn && (rn === target || rn.includes(target));
  });
  const callCount = relatedReminders.reduce((acc, r) => acc + (r.callUpdates?.length || 0), 0);
  if (callCount >= 2) {
    score += 8;
    reasons.push(`${callCount} logged calls (+8%)`);
  }

  const hasPositiveOutcome = relatedReminders.some((r) =>
    (r.callUpdates || []).some((u) => u.outcome === 'interested' || u.outcome === 'proposal_sent'),
  );
  if (hasPositiveOutcome) {
    score += 10;
    reasons.push('Interested/proposal signal (+10%)');
  }

  if (deal.expectedCloseDate && deal.expectedCloseDate < todayIso) {
    score -= 10;
    reasons.push('Past expected close date (-10%)');
  }

  if ((deal.serviceLines || []).length >= 2) {
    score += 5;
    reasons.push('Multi-service bundle (+5%)');
  }

  const clamped = Math.max(5, Math.min(95, Math.round(score)));
  return { probability: clamped, reasons };
}

const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'yahoo.in',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'rediffmail.com',
  'proton.me',
  'protonmail.com',
]);

export interface LeadEnrichmentResult {
  domain: string;
  website: string;
  logoUrl: string;
  industryGuess: string;
  companySizeGuess: string;
  linkedInSearchUrl: string;
  instagramSearchUrl: string;
  enrichmentSummary: string;
  isCorporate: boolean;
}

export function enrichLeadFromDomainOrEmail(
  emailOrUrl: string,
  businessName = '',
): LeadEnrichmentResult {
  const raw = (emailOrUrl || '').trim().toLowerCase();
  let domain = '';
  if (raw.includes('@')) {
    domain = raw.split('@')[1].replace(/[^a-z0-9.-]/g, '');
  } else if (raw) {
    domain = raw
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0]
      .replace(/[^a-z0-9.-]/g, '');
  }

  const isCorporate = Boolean(domain && domain.includes('.') && !FREE_EMAIL_DOMAINS.has(domain));
  const combinedText = `${businessName} ${domain}`.toLowerCase();

  let industryGuess = 'Local / Consumer Brand';
  let companySizeGuess = '11–50 employees';
  if (/cafe|coffee|bakery|restaurant|food|kitchen|biryani|sweet|dhaba|cloud/.test(combinedText)) {
    industryGuess = 'Food & Hospitality';
    companySizeGuess = '10–35 employees';
  } else if (/clinic|dental|hospital|health|med|pharma|wellness|ayur/.test(combinedText)) {
    industryGuess = 'Healthcare & Clinics';
    companySizeGuess = '15–80 employees';
  } else if (/salon|spa|beauty|makeup|skin|hair|cosmetic|glam/.test(combinedText)) {
    industryGuess = 'Beauty & Personal Care';
    companySizeGuess = '5–30 employees';
  } else if (/real|estate|build|prop|infra|arch|interior|home/.test(combinedText)) {
    industryGuess = 'Real Estate & Interiors';
    companySizeGuess = '25–150 employees';
  } else if (/school|edu|academy|coach|institute|tutor|learn|class/.test(combinedText)) {
    industryGuess = 'Education & EdTech';
    companySizeGuess = '20–100 employees';
  } else if (/shop|store|fashion|boutique|jewel|apparel|saree|wear|d2c/.test(combinedText)) {
    industryGuess = 'Retail / D2C Ecommerce';
    companySizeGuess = '10–60 employees';
  } else if (/tech|soft|app|saas|ai|digital|lab|studio|media|it|cloud/.test(combinedText)) {
    industryGuess = 'Tech / SaaS / Digital';
    companySizeGuess = '25–200 employees';
  } else if (/gym|fit|yoga|sport|studio|crossfit/.test(combinedText)) {
    industryGuess = 'Fitness & Lifestyle';
    companySizeGuess = '5–25 employees';
  } else if (/auto|car|motor|bike|dealer|service/.test(combinedText)) {
    industryGuess = 'Automotive & Dealership';
    companySizeGuess = '20–100 employees';
  }

  const queryName = encodeURIComponent((businessName || domain.split('.')[0] || '').trim());
  const website = isCorporate ? `https://${domain}` : '';
  const logoUrl = isCorporate
    ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`
    : '';
  const linkedInSearchUrl = queryName
    ? `https://www.linkedin.com/search/results/companies/?keywords=${queryName}`
    : '';
  const instagramSearchUrl = queryName
    ? `https://www.instagram.com/explore/search/keyword/?q=${queryName}`
    : '';

  const enrichmentSummary = isCorporate
    ? `Corporate domain (${domain}) · Est. ${companySizeGuess} · ${industryGuess}`
    : `Estimated ${industryGuess} (${companySizeGuess}) · Public/no corporate domain`;

  return {
    domain: isCorporate ? domain : '',
    website,
    logoUrl,
    industryGuess,
    companySizeGuess,
    linkedInSearchUrl,
    instagramSearchUrl,
    enrichmentSummary,
    isCorporate,
  };
}

export function normalizePhoneLast10(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export interface DuplicateCluster {
  key: string;
  reason: 'Same Phone' | 'Same Email' | 'Similar Business Name';
  leads: LeadContact[];
}

export function findLeadDuplicateClusters(leads: LeadContact[]): DuplicateCluster[] {
  const clusters: DuplicateCluster[] = [];
  const usedPairs = new Set<string>();

  const pushGroup = (reason: DuplicateCluster['reason'], key: string, items: LeadContact[]) => {
    if (items.length < 2) return;
    const sig = items.map((i) => i.id).sort().join('|');
    if (usedPairs.has(sig)) return;
    usedPairs.add(sig);
    clusters.push({ key, reason, leads: items });
  };

  const byPhone = new Map<string, LeadContact[]>();
  const byEmail = new Map<string, LeadContact[]>();
  const byName = new Map<string, LeadContact[]>();

  for (const lead of leads) {
    if (lead.status === 'not_interested' && lead.notes.includes('[MERGED_INTO:')) continue;
    const ph = normalizePhoneLast10(lead.phone);
    if (ph.length >= 8) {
      byPhone.set(ph, [...(byPhone.get(ph) || []), lead]);
    }
    const em = (lead.email || '').trim().toLowerCase();
    if (em && em.includes('@')) {
      byEmail.set(em, [...(byEmail.get(em) || []), lead]);
    }
    const nm = normMatch(lead.businessName);
    if (nm.length >= 5) {
      byName.set(nm, [...(byName.get(nm) || []), lead]);
    }
  }

  for (const [k, items] of byPhone) pushGroup('Same Phone', k, items);
  for (const [k, items] of byEmail) pushGroup('Same Email', k, items);
  for (const [k, items] of byName) pushGroup('Similar Business Name', k, items);

  return clusters;
}

export function buildMergedLeadRecord(
  primary: LeadContact,
  secondary: LeadContact,
  choices: Partial<Record<keyof Pick<LeadContact, 'businessName' | 'contactPerson' | 'phone' | 'email' | 'area' | 'category' | 'website' | 'source' | 'estimatedValue'>, 'primary' | 'secondary'>> = {},
): LeadContact {
  const pickStr = (
    field: 'businessName' | 'contactPerson' | 'phone' | 'email' | 'area' | 'category' | 'website',
  ) => {
    const prefer = choices[field] === 'secondary' ? secondary : primary;
    const fallback = choices[field] === 'secondary' ? primary : secondary;
    return (prefer[field] || fallback[field] || '').trim();
  };

  const combinedNotes = [
    primary.notes?.trim(),
    secondary.notes?.trim()
      ? `[MERGED FROM ${secondary.businessName || secondary.id}]: ${secondary.notes.trim()}`
      : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 990);

  return {
    ...primary,
    businessName: pickStr('businessName'),
    contactPerson: pickStr('contactPerson'),
    phone: pickStr('phone'),
    email: pickStr('email'),
    area: pickStr('area'),
    category: pickStr('category'),
    website: pickStr('website'),
    source: choices.source === 'secondary' ? secondary.source : primary.source,
    estimatedValue:
      choices.estimatedValue === 'secondary'
        ? Math.max(secondary.estimatedValue || 0, 0)
        : Math.max(primary.estimatedValue || 0, secondary.estimatedValue || 0),
    followUpDate: primary.followUpDate || secondary.followUpDate || '',
    companyAbout: primary.companyAbout || secondary.companyAbout || '',
    pitchAngle: primary.pitchAngle || secondary.pitchAngle || '',
    notes: combinedNotes,
  };
}

export interface AssignmentRule {
  id: string;
  label: string;
  matchField: 'area' | 'category' | 'source' | 'minValue';
  matchValue: string;
  assigneeName: string;
  active: boolean;
}

export const DEFAULT_ASSIGNMENT_RULES: AssignmentRule[] = [
  {
    id: 'rule_high_value',
    label: 'High-Value Deals (₹50k+)',
    matchField: 'minValue',
    matchValue: '50000',
    assigneeName: 'Owner / Senior Closer',
    active: true,
  },
  {
    id: 'rule_food',
    label: 'Cafes & Restaurants',
    matchField: 'category',
    matchValue: 'cafe, restaurant, food, bakery',
    assigneeName: '',
    active: true,
  },
  {
    id: 'rule_paid_ads',
    label: 'Meta / Google Ads Inbound',
    matchField: 'source',
    matchValue: 'Meta / Google Ads',
    assigneeName: '',
    active: true,
  },
];

function isMemberOnApprovedLeave(
  name: string,
  leaveRequests: LeaveRequest[],
  todayIso: string,
): boolean {
  const target = name.trim().toLowerCase();
  if (!target) return false;
  return leaveRequests.some(
    (l) =>
      l.status === 'approved' &&
      l.memberName.trim().toLowerCase() === target &&
      l.startDate <= todayIso &&
      l.endDate >= todayIso,
  );
}

export function suggestLeadAssignee(
  lead: LeadContact,
  rules: AssignmentRule[],
  members: TeamMember[],
  leaveRequests: LeaveRequest[],
  todayIso: string,
): { assignee: string; matchedRule: string } {
  for (const rule of rules) {
    if (!rule.active || !rule.assigneeName.trim()) continue;
    let matched = false;
    if (rule.matchField === 'minValue') {
      matched = (lead.estimatedValue || 0) >= (Number(rule.matchValue) || 0);
    } else {
      const tokens = rule.matchValue
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      const hay = String(lead[rule.matchField] || '').toLowerCase();
      matched = tokens.some((t) => hay.includes(t));
    }
    if (matched) {
      if (!isMemberOnApprovedLeave(rule.assigneeName, leaveRequests, todayIso)) {
        return { assignee: rule.assigneeName.trim(), matchedRule: rule.label };
      }
    }
  }

  const available = members.filter(
    (m) => m.status !== 'away' && !isMemberOnApprovedLeave(m.name, leaveRequests, todayIso),
  );
  if (available.length > 0) {
    const idx =
      Math.abs(
        Array.from(lead.businessName || lead.id).reduce((acc, ch) => acc + ch.charCodeAt(0), 0),
      ) % available.length;
    return { assignee: available[idx].name, matchedRule: 'Round-robin (available team)' };
  }
  return { assignee: lead.generatedBy || 'Unassigned', matchedRule: 'Default owner' };
}

export interface UtmTag {
  source: string;
  medium: string;
  campaign: string;
}

export function parseUtmFromUrlOrText(input: string): UtmTag | null {
  const text = (input || '').trim();
  if (!text) return null;
  const pick = (key: string) => {
    const m = text.match(new RegExp(`[?&\\s]${key}=([^&\\s]+)`, 'i'));
    return m ? decodeURIComponent(m[1]).replace(/\+/g, ' ').trim() : '';
  };
  const source = pick('utm_source');
  const medium = pick('utm_medium');
  const campaign = pick('utm_campaign');
  if (!source && !medium && !campaign) return null;
  return { source, medium, campaign };
}

export function encodeUtmTagNote(existingNotes: string, utm: UtmTag): string {
  const stripped = (existingNotes || '').replace(UTM_TAG_RE, '').trim();
  const s = utm.source.replace(/[\[\]|]/g, ' ').trim();
  const m = utm.medium.replace(/[\[\]|]/g, ' ').trim();
  const c = utm.campaign.replace(/[\[\]|]/g, ' ').trim();
  if (!s && !m && !c) return stripped;
  const tag = `[UTM: ${s}|${m}|${c}]`;
  return [stripped, tag].filter(Boolean).join('\n').slice(0, 990);
}

export function parseUtmFromNote(notes: string): UtmTag | null {
  const m = (notes || '').match(UTM_TAG_RE);
  if (!m) return null;
  return { source: m[1].trim(), medium: m[2].trim(), campaign: m[3].trim() };
}

export interface ParsedInboundEmail {
  businessName: string;
  contactPerson: string;
  email: string;
  phone: string;
  subject: string;
  body: string;
  aliasAddress: string;
  utm: UtmTag | null;
  suggestedSource: LeadContactSource;
  chatterSummary: string;
}

export function parseInboundEmailToLead(
  rawEmail: string,
  defaultAlias = 'sales@desimuchads.com',
): ParsedInboundEmail {
  const text = (rawEmail || '').trim();
  const fromLine = (text.match(/^from:\s*(.+)$/im)?.[1] || '').trim();
  const toLine = (text.match(/^to:\s*(.+)$/im)?.[1] || '').trim();
  const subject = (text.match(/^subject:\s*(.+)$/im)?.[1] || 'Email Inquiry').trim();

  const emailMatch =
    fromLine.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/) ||
    text.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  const email = (emailMatch?.[1] || '').toLowerCase();

  let contactPerson = fromLine.replace(/<[^>]+>/g, '').replace(/"/g, '').trim();
  if (!contactPerson || contactPerson.includes('@')) {
    contactPerson = email ? email.split('@')[0].replace(/[._-]+/g, ' ') : 'Inbound Contact';
  }
  contactPerson = contactPerson
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ')
    .slice(0, 80);

  const phoneMatch = text.match(/(?:\+?91[\s-]?)?([6-9]\d{4}[\s-]?\d{5}|\d{10})/);
  const phone = phoneMatch ? phoneMatch[0].replace(/\s+/g, '') : '';

  const aliasMatch = toLine.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  const aliasAddress = aliasMatch?.[1] || defaultAlias;

  const domainPart = email && !FREE_EMAIL_DOMAINS.has(email.split('@')[1])
    ? email.split('@')[1].split('.')[0]
    : '';
  const subjectCompany = subject
    .replace(/^(re:|fwd?:|inquiry|enquiry|lead|quote request|looking for)\s*[-:|]?\s*/i, '')
    .trim();
  const businessName = (
    domainPart ? domainPart[0].toUpperCase() + domainPart.slice(1) : subjectCompany || contactPerson
  ).slice(0, 100);

  const bodyLines = text
    .split(/\r?\n/)
    .filter((l) => !/^(from|to|subject|date|cc):/i.test(l.trim()));
  const body = bodyLines.join('\n').trim().slice(0, 600);
  const utm = parseUtmFromUrlOrText(text);

  return {
    businessName,
    contactPerson,
    email,
    phone,
    subject,
    body,
    aliasAddress,
    utm,
    suggestedSource: utm?.source ? 'Meta / Google Ads' : 'Website Form',
    chatterSummary: `[EMAIL:${aliasAddress}] ${subject} — ${body.slice(0, 180)}`,
  };
}

export interface QuoteESignRecord {
  signerName: string;
  signedAtIso: string;
  reference: string;
}

export function encodeQuoteESignNote(existingNotes: string, rec: QuoteESignRecord): string {
  const stripped = (existingNotes || '').replace(ESIGN_TAG_RE, '').trim();
  const tag = `[ESIGN: ${rec.signerName.trim().replace(/[\[\]|]/g, ' ')}|${rec.signedAtIso}|${rec.reference.trim().replace(/[\[\]|]/g, ' ')}]`;
  return [tag, stripped].filter(Boolean).join('\n').slice(0, 990);
}

export function parseQuoteESignFromNote(notes: string): QuoteESignRecord | null {
  const m = (notes || '').match(ESIGN_TAG_RE);
  if (!m) return null;
  return {
    signerName: m[1].trim(),
    signedAtIso: m[2].trim(),
    reference: m[3].trim(),
  };
}

export type UnifiedChatterKind = 'call' | 'email' | 'sms' | 'mention' | 'audit' | 'note';

export function classifyChatterEntry(log: ChatterLog): UnifiedChatterKind {
  const msg = (log.message || '').toLowerCase();
  if (/\[voip|\[call|called |voicemail|dialed/.test(msg)) return 'call';
  if (/\[email|email sent|alias:|subject:/.test(msg)) return 'email';
  if (/\[sms|\[whatsapp|whatsapp sent/.test(msg)) return 'sms';
  if (/updated |changed |moved stage|field change|audit:|status ->/.test(msg) || log.logType === 'activity') {
    return 'audit';
  }
  if (/@[a-z]/i.test(msg)) return 'mention';
  return 'note';
}

export interface FunnelStageMetric {
  stage: DealStage;
  label: string;
  count: number;
  value: number;
  weightedValue: number;
  conversionPct: number;
}

export interface FunnelReport {
  stages: FunnelStageMetric[];
  totalPipelineValue: number;
  weightedPipelineValue: number;
  winRatePct: number;
  unattendedLeads: LeadContact[];
  staleDeals: Deal[];
  utmStats: { campaign: string; count: number; estValue: number }[];
}

export function computeFunnelReport(
  leads: LeadContact[],
  deals: Deal[],
  reminders: FollowUpReminder[],
  todayIso: string,
): FunnelReport {
  const stageMeta: { stage: DealStage; label: string }[] = [
    { stage: 'lead', label: 'New' },
    { stage: 'discovery', label: 'Qualified' },
    { stage: 'proposal', label: 'Proposition' },
    { stage: 'negotiation', label: 'Negotiation' },
    { stage: 'won', label: 'Won' },
  ];

  const countByStage = new Map<DealStage, { count: number; value: number; weighted: number }>();
  let totalPipelineValue = 0;
  let weightedPipelineValue = 0;
  let wonCount = 0;
  let lostCount = 0;

  for (const d of deals) {
    if (d.stage === 'won') wonCount += 1;
    if (d.stage === 'lost') lostCount += 1;
    if (d.stage !== 'won' && d.stage !== 'lost') {
      totalPipelineValue += d.value || 0;
      weightedPipelineValue += Math.round(((d.value || 0) * (d.probability || 0)) / 100);
    }
    const cur = countByStage.get(d.stage) || { count: 0, value: 0, weighted: 0 };
    cur.count += 1;
    cur.value += d.value || 0;
    cur.weighted += Math.round(((d.value || 0) * (d.probability || 0)) / 100);
    countByStage.set(d.stage, cur);
  }

  const baseCount = Math.max(1, deals.length);
  const stages: FunnelStageMetric[] = stageMeta.map(({ stage, label }) => {
    const s = countByStage.get(stage) || { count: 0, value: 0, weighted: 0 };
    return {
      stage,
      label,
      count: s.count,
      value: s.value,
      weightedValue: s.weighted,
      conversionPct: Math.round((s.count / baseCount) * 100),
    };
  });

  const reminderLeadIds = new Set(reminders.map((r) => r.leadId).filter(Boolean));
  const reminderBizNames = new Set(reminders.map((r) => normMatch(r.businessName)).filter(Boolean));

  const unattendedLeads = leads.filter((l) => {
    if (l.status === 'converted' || l.status === 'not_interested') return false;
    const hasReminder =
      reminderLeadIds.has(l.id) || reminderBizNames.has(normMatch(l.businessName));
    const hasDate = Boolean(l.followUpDate && l.followUpDate >= todayIso);
    return !hasReminder && !hasDate;
  });

  const staleDeals = deals.filter(
    (d) => d.stage !== 'won' && d.stage !== 'lost' && d.expectedCloseDate && d.expectedCloseDate < todayIso,
  );

  const utmMap = new Map<string, { count: number; estValue: number }>();
  for (const l of leads) {
    const utm = parseUtmFromNote(l.notes);
    if (!utm) continue;
    const key = [utm.source || 'direct', utm.campaign || 'general'].join(' · ');
    const cur = utmMap.get(key) || { count: 0, estValue: 0 };
    cur.count += 1;
    cur.estValue += l.estimatedValue || 0;
    utmMap.set(key, cur);
  }

  const utmStats = Array.from(utmMap.entries())
    .map(([campaign, v]) => ({ campaign, ...v }))
    .sort((a, b) => b.count - a.count || b.estValue - a.estValue);

  const closedTotal = wonCount + lostCount;
  return {
    stages,
    totalPipelineValue,
    weightedPipelineValue,
    winRatePct: closedTotal > 0 ? Math.round((wonCount / closedTotal) * 100) : 0,
    unattendedLeads,
    staleDeals,
    utmStats,
  };
}

export interface RepGamificationEntry {
  name: string;
  leadsCount: number;
  callsLogged: number;
  followUpsDone: number;
  wonDeals: number;
  points: number;
  targetPct: number;
  badges: string[];
}

export function computeSalesGamification(
  leads: LeadContact[],
  reminders: FollowUpReminder[],
  perfRecords: SalesPerformanceRecord[],
  monthlyLeadTarget = 25,
): RepGamificationEntry[] {
  const map = new Map<string, { leadsCount: number; callsLogged: number; followUpsDone: number; wonDeals: number }>();
  const ensure = (name: string) => {
    const clean = (name || '').trim();
    if (!clean || clean.toLowerCase() === 'unassigned') return null;
    if (!map.has(clean)) {
      map.set(clean, { leadsCount: 0, callsLogged: 0, followUpsDone: 0, wonDeals: 0 });
    }
    return map.get(clean)!;
  };

  for (const l of leads) {
    const e = ensure(l.generatedBy);
    if (!e) continue;
    e.leadsCount += 1;
    if (l.status === 'converted') e.wonDeals += 1;
  }

  for (const r of reminders) {
    const e = ensure(r.assignedTo || r.createdBy);
    if (!e) continue;
    e.callsLogged += r.callUpdates?.length || 0;
    if (r.status === 'completed') e.followUpsDone += 1;
  }

  for (const p of perfRecords) {
    const e = ensure(p.employeeName);
    if (!e) continue;
    e.leadsCount = Math.max(e.leadsCount, p.leadsCollected || 0);
    e.callsLogged = Math.max(e.callsLogged, p.callsMade || 0);
    e.followUpsDone = Math.max(e.followUpsDone, p.followUpsDone || 0);
    e.wonDeals = Math.max(e.wonDeals, p.leadsCompleted || 0);
  }

  return Array.from(map.entries())
    .map(([name, s]) => {
      const points = s.leadsCount * 5 + s.callsLogged * 3 + s.followUpsDone * 4 + s.wonDeals * 25;
      const badges: string[] = [];
      if (s.wonDeals >= 1) badges.push('Closer');
      if (s.wonDeals >= 3) badges.push('Rainmaker');
      if (s.callsLogged >= 10) badges.push('Top Dialer');
      if (s.followUpsDone >= 5) badges.push('Follow-Up Pro');
      if (s.leadsCount >= monthlyLeadTarget) badges.push('Target Crushed');
      return {
        name,
        ...s,
        points,
        targetPct: Math.min(100, Math.round((s.leadsCount / Math.max(1, monthlyLeadTarget)) * 100)),
        badges,
      };
    })
    .sort((a, b) => b.points - a.points || b.wonDeals - a.wonDeals);
}
