import type {
  AttendanceLog,
  CallNoteOutcome,
  Client,
  ClientMessage,
  DeliverableTask,
  DeliverableType,
  Expense,
  FollowUpReminder,
  Invoice,
  LeadContact,
  LeaveRequest,
  RecurringExpense,
  TeamMember,
  TimeEntry,
} from '../types/erp';
import { computeInvoiceBalance } from './invoiceUtils';
import { normalizeLeadWhatsappDigits } from './leadSheetUtils';

/* ------------------------------------------------------------------ */
/* 1. Auto-Lead Temperature & Priority Scoring                         */
/* ------------------------------------------------------------------ */
export type LeadTemperature = 'hot' | 'warm' | 'cold';

export interface LeadTemperatureScore {
  score: number; // 0..100
  label: LeadTemperature;
  badgeText: string;
  reasons: string[];
  daysSinceTouch: number | null;
  isStale: boolean;
}

const HOT_KEYWORDS =
  /\b(urgent|asap|ready|interested|quote|quotation|proposal|budget|price|cost|retainer|start|meeting|visit|call\s*today|confirmed|final|approved|deal)\b/i;
const COLD_KEYWORDS =
  /\b(not\s*interested|busy|no\s*budget|later|stop|wrong\s*number|spam|junk|unsubscribe|next\s*year)\b/i;

function daysBetweenIso(fromIso: string, todayIso: string): number | null {
  const cleanFrom = (fromIso || '').slice(0, 10);
  const cleanToday = (todayIso || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(cleanToday)) {
    return null;
  }
  const a = new Date(`${cleanFrom}T00:00:00`);
  const b = new Date(`${cleanToday}T00:00:00`);
  const diff = Math.floor((b.getTime() - a.getTime()) / 86_400_000);
  return Number.isFinite(diff) ? Math.max(0, diff) : null;
}

export function scoreLeadTemperature(
  lead: LeadContact,
  todayIso: string,
): LeadTemperatureScore {
  let score = 28;
  const reasons: string[] = [];

  if (lead.status === 'qualified') {
    score += 42;
    reasons.push('Qualified lead');
  } else if (lead.status === 'follow_up') {
    score += 24;
    reasons.push('Active follow-up');
  } else if (lead.status === 'contacted') {
    score += 14;
    reasons.push('Already contacted');
  } else if (lead.status === 'new') {
    score += 10;
    reasons.push('Fresh lead');
  } else if (lead.status === 'converted') {
    score = 100;
    reasons.push('Converted client');
  } else if (lead.status === 'not_interested') {
    score = 5;
    reasons.push('Not interested');
  }

  if ((lead.phone || '').replace(/[^\d]/g, '').length >= 8) score += 8;
  if ((lead.email || '').includes('@')) score += 6;
  if ((lead.estimatedValue || 0) >= 20000) {
    score += 10;
    reasons.push('High deal value');
  }

  const text = `${lead.notes || ''} ${lead.category || ''} ${lead.pitchAngle || ''}`;
  if (HOT_KEYWORDS.test(text)) {
    score += 16;
    reasons.push('Buying signal in notes');
  }
  if (COLD_KEYWORDS.test(text)) {
    score -= 22;
    reasons.push('Low-intent signal');
  }

  const lastTouchDate = lead.followUpDate || '';
  const daysSinceTouch = daysBetweenIso(lastTouchDate, todayIso);
  const isStale =
    lead.status !== 'converted' &&
    lead.status !== 'not_interested' &&
    daysSinceTouch !== null &&
    daysSinceTouch >= 3;

  if (isStale && daysSinceTouch !== null) {
    score -= Math.min(20, (daysSinceTouch - 2) * 3);
    reasons.push(`Untouched ${daysSinceTouch}d`);
  } else if (daysSinceTouch !== null && daysSinceTouch <= 1) {
    score += 8;
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const label: LeadTemperature = score >= 68 ? 'hot' : score >= 40 ? 'warm' : 'cold';
  const badgeText = `${label.toUpperCase()} ${score}`;

  return { score, label, badgeText, reasons, daysSinceTouch, isStale };
}

/* ------------------------------------------------------------------ */
/* 2. Smart "Best Time to Call" Window Hint                            */
/* ------------------------------------------------------------------ */
export function detectBestCallWindow(reminder: FollowUpReminder): string | null {
  const calls = Array.isArray(reminder.callUpdates) ? reminder.callUpdates : [];
  if (calls.length === 0) return null;

  const buckets = {
    morning: { label: 'Morning (9 AM–12 PM)', hits: 0 },
    afternoon: { label: 'Afternoon (12–4 PM)', hits: 0 },
    evening: { label: 'Evening (4–8 PM)', hits: 0 },
  };

  for (const c of calls) {
    const isConnected =
      c.outcome === 'connected' ||
      c.outcome === 'interested' ||
      c.outcome === 'proposal_sent' ||
      c.outcome === 'won';
    if (!isConnected) continue;
    const d = new Date(c.calledAt);
    if (Number.isNaN(d.getTime())) continue;
    const h = d.getHours();
    if (h >= 7 && h < 12) buckets.morning.hits += 1;
    else if (h >= 12 && h < 16) buckets.afternoon.hits += 1;
    else if (h >= 16 && h <= 21) buckets.evening.hits += 1;
  }

  const best = Object.values(buckets).sort((a, b) => b.hits - a.hits)[0];
  return best && best.hits > 0 ? best.label : null;
}

/* ------------------------------------------------------------------ */
/* 3. Auto-Tagging Call Notes (Zero-Cost Keyword Engine)               */
/* ------------------------------------------------------------------ */
const TAG_RULES: Array<{ tag: string; re: RegExp }> = [
  { tag: '#Budget', re: /\b(budget|cost|expensive|cheap|price|pricing|rate|fee|discount|k\b|rs|inr|₹)\b/i },
  { tag: '#Proposal', re: /\b(proposal|quote|quotation|deck|estimate|pdf|package)\b/i },
  { tag: '#Reels', re: /\b(reel|reels|video|shoot|youtube|shorts|content|editing)\b/i },
  { tag: '#MetaAds', re: /\b(meta|facebook|instagram|ads|ad\s*spend|roas|leads|google\s*ads|seo)\b/i },
  { tag: '#DecisionMaker', re: /\b(partner|co-?founder|owner|boss|wife|husband|brother|sir|madam|director|team)\b/i },
  { tag: '#Timing', re: /\b(next\s*week|next\s*month|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|evening|morning|later|callback)\b/i },
  { tag: '#Competitor', re: /\b(agency|already\s*working|another|competitor|freelancer|compare|comparison)\b/i },
  { tag: '#Urgent', re: /\b(urgent|asap|immediately|today|fast|launch|opening)\b/i },
];

export function extractSmartCallTags(text: string): string[] {
  const clean = (text || '').trim();
  if (!clean) return [];
  const tags: string[] = [];
  for (const rule of TAG_RULES) {
    if (rule.re.test(clean)) tags.push(rule.tag);
  }
  return tags.slice(0, 4);
}

/* ------------------------------------------------------------------ */
/* 4. Quick Text Snippets & Slash Command Expansion                    */
/* ------------------------------------------------------------------ */
export interface QuickTextSnippet {
  command: string;
  label: string;
  text: string;
}

export const QUICK_TEXT_SNIPPETS: QuickTextSnippet[] = [
  {
    command: '/rate',
    label: 'Starter Rates',
    text: 'Our starter growth package covers 12 Reels + Social Media Management + Meta Ads setup. Happy to share a custom quote based on your monthly goal.',
  },
  {
    command: '/portfolio',
    label: 'Portfolio Ask',
    text: 'Sharing our recent client reels and ad case studies right here. Let me know which style matches your brand best.',
  },
  {
    command: '/upi',
    label: 'UPI Payment',
    text: 'Please share the payment screenshot/UTR once completed via UPI or Bank Transfer so we can mark your invoice paid and send the GST receipt.',
  },
  {
    command: '/gst',
    label: 'GST Details',
    text: 'Kindly share your registered business name, billing address, and GSTIN (if applicable) so we can issue your final GST tax invoice.',
  },
  {
    command: '/followup',
    label: 'Polite Follow-Up',
    text: 'Hi! Checking in as promised on our last call. Would a quick 5-minute callback today or tomorrow work for you?',
  },
];

export function expandSlashSnippet(input: string): string {
  const trimmed = (input || '').trimEnd();
  for (const snippet of QUICK_TEXT_SNIPPETS) {
    if (trimmed === snippet.command || trimmed.endsWith(` ${snippet.command}`)) {
      const prefix = trimmed.slice(0, trimmed.length - snippet.command.length);
      return `${prefix}${snippet.text}`;
    }
  }
  return input;
}

/* ------------------------------------------------------------------ */
/* 5. Smart Clipboard Lead Capture (Local Regex Parser)                */
/* ------------------------------------------------------------------ */
export interface ParsedClipboardLead {
  businessName: string;
  contactPerson: string;
  phone: string;
  email: string;
  category: string;
  city: string;
  notes: string;
}

export function parseClipboardLeadText(raw: string): ParsedClipboardLead {
  const text = (raw || '').trim();
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const phoneMatch = text.match(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|\+?\d[\d\s()-]{8,16}\d/);
  const instaMatch = text.match(/@([a-z0-9._]{3,30})/i);

  const email = emailMatch ? emailMatch[0].trim() : '';
  const phone = phoneMatch ? phoneMatch[0].replace(/\s+/g, ' ').trim() : '';

  const nonContactLines = lines.filter(
    (line) =>
      (!email || !line.includes(email)) &&
      (!phone || !line.replace(/\s+/g, '').includes(phone.replace(/\s+/g, ''))),
  );

  const businessLine = nonContactLines[0] || (instaMatch ? `@${instaMatch[1]}` : '');
  const contactLine = nonContactLines.length > 1 ? nonContactLines[1] : '';

  const cityMatch = text.match(
    /\b(mumbai|delhi|kolkata|bengaluru|bangalore|hyderabad|chennai|pune|ahmedabad|jaipur|surat|guwahati|noida|gurgaon|gurugram|indore|lucknow|chandigarh)\b/i,
  );
  const categoryMatch = text.match(
    /\b(cafe|restaurant|salon|spa|clinic|dental|hospital|gym|fitness|real\s*estate|jewellery|fashion|boutique|bakery|hotel|resort|edtech|coaching|saas|d2c|ecommerce|interior|wedding|studio)\b/i,
  );

  return {
    businessName: businessLine.slice(0, 120),
    contactPerson: contactLine.length <= 50 ? contactLine : '',
    phone: phone.slice(0, 28),
    email: email.slice(0, 120),
    category: categoryMatch ? categoryMatch[0] : '',
    city: cityMatch ? cityMatch[0] : '',
    notes: text.slice(0, 500),
  };
}

/* ------------------------------------------------------------------ */
/* 6. Zero-Cost Instant Objection Reply Library (3 Options)            */
/* ------------------------------------------------------------------ */
export type ObjectionType = 'price' | 'timing' | 'partner' | 'competitor' | 'busy';

export interface ObjectionReplyOption {
  tone: 'Polite' | 'Value-Focused' | 'Starter Offer';
  message: string;
}

export const OBJECTION_CATEGORIES: Array<{ id: ObjectionType; label: string }> = [
  { id: 'price', label: 'Too Expensive' },
  { id: 'timing', label: 'Call Next Month' },
  { id: 'partner', label: 'Ask Partner' },
  { id: 'competitor', label: 'Have Agency' },
  { id: 'busy', label: 'Too Busy' },
];

export function buildObjectionReplies(
  type: ObjectionType,
  ctx: { contactName?: string; businessName: string; agencyName: string },
): ObjectionReplyOption[] {
  const name = (ctx.contactName || '').trim() || 'there';
  const biz = ctx.businessName || 'your brand';
  const agency = ctx.agencyName || 'Desi Muchads';

  if (type === 'price') {
    return [
      {
        tone: 'Polite',
        message: `Hi ${name}, totally understand the budget focus for ${biz}. What monthly range feels comfortable so I can tailor the right plan?`,
      },
      {
        tone: 'Value-Focused',
        message: `Hi ${name}, our focus with ${biz} is ROI — even 2–3 new customers typically cover the full ${agency} retainer. Happy to walk through a 2-minute breakdown.`,
      },
      {
        tone: 'Starter Offer',
        message: `Hi ${name}, if the full package feels heavy right now, we can start with a lean 30-day pilot (Reels + Ads setup) at a smaller budget and scale once results kick in.`,
      },
    ];
  }
  if (type === 'timing') {
    return [
      {
        tone: 'Polite',
        message: `No problem at all, ${name}! I'll check back next month for ${biz}. Wishing you a great month ahead.`,
      },
      {
        tone: 'Value-Focused',
        message: `Sounds good, ${name}. Most shoots and ad accounts take 7–10 days to prep, so I'll ping you a week before next month so ${biz} launches smoothly.`,
      },
      {
        tone: 'Starter Offer',
        message: `Understood, ${name}. Meanwhile, can I send a free 3-reel content idea sheet for ${biz} so your team can review it whenever ready?`,
      },
    ];
  }
  if (type === 'partner') {
    return [
      {
        tone: 'Polite',
        message: `Of course, ${name}! Take your time discussing with your partner. Happy to join a quick 5-minute group call whenever convenient.`,
      },
      {
        tone: 'Value-Focused',
        message: `Hi ${name}, I've summarized the expected deliverables, timeline, and ROI for ${biz} in one short note so it's easy to share with your partner.`,
      },
      {
        tone: 'Starter Offer',
        message: `Sure ${name}! Let me send a simple 1-page comparison (Starter vs Growth) so both of you can pick what fits ${biz} best.`,
      },
    ];
  }
  if (type === 'competitor') {
    return [
      {
        tone: 'Polite',
        message: `That's great to hear, ${name}! Glad ${biz} is already active on marketing. I'll stay in touch in case you ever need a fresh creative team.`,
      },
      {
        tone: 'Value-Focused',
        message: `Respect that, ${name}. If you'd like, I can share a quick 3-point creative audit on ${biz}'s current reels and ads — completely free, no obligation.`,
      },
      {
        tone: 'Starter Offer',
        message: `Makes sense, ${name}. Some brands keep their current team and test ${agency} for just one high-impact shoot or ad campaign to compare results.`,
      },
    ];
  }
  return [
    {
      tone: 'Polite',
      message: `Totally get it, ${name} — didn't mean to catch you at a busy moment! Drop me a preferred time today or tomorrow and I'll call right then.`,
    },
    {
      tone: 'Value-Focused',
      message: `Hi ${name}, keeping this super brief: I have 2 quick growth ideas for ${biz}. Should I share a 30-second summary right here on WhatsApp?`,
    },
    {
      tone: 'Starter Offer',
      message: `No rush at all, ${name}. I'll send the quick highlights here so you can check whenever you're free tonight.`,
    },
  ];
}

/* ------------------------------------------------------------------ */
/* 7. Auto-Escalating Payment Reminders (T-3, Due Day, +3d, +7d)       */
/* ------------------------------------------------------------------ */
export interface PaymentReminderPlan {
  invoiceId: string;
  invoiceNumber: string;
  clientName: string;
  balanceDue: number;
  daysFromDue: number; // negative = before due, 0 = due today, positive = overdue
  stageLabel: string;
  tone: 'friendly' | 'firm' | 'urgent';
  message: string;
  whatsappUrl: string | null;
}

export function buildEscalatingPaymentReminder(
  invoice: Invoice,
  client: Client | undefined,
  agencyName: string,
  todayIso: string,
  upiId = '',
): PaymentReminderPlan | null {
  if (invoice.status === 'paid' || invoice.status === 'void') return null;
  const bal = computeInvoiceBalance(invoice);
  if (bal.balanceDue <= 0) return null;

  const cleanDue = (invoice.dueDate || '').slice(0, 10);
  let daysFromDue = 0;
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDue) && /^\d{4}-\d{2}-\d{2}$/.test(todayIso)) {
    const dueMs = new Date(`${cleanDue}T00:00:00`).getTime();
    const todayMs = new Date(`${todayIso}T00:00:00`).getTime();
    daysFromDue = Math.round((todayMs - dueMs) / 86_400_000);
  }

  let tone: PaymentReminderPlan['tone'] = 'friendly';
  let stageLabel = 'Upcoming';
  if (daysFromDue >= 7) {
    tone = 'urgent';
    stageLabel = `OVERDUE +${daysFromDue}d`;
  } else if (daysFromDue >= 1) {
    tone = 'firm';
    stageLabel = `OVERDUE +${daysFromDue}d`;
  } else if (daysFromDue === 0) {
    tone = 'firm';
    stageLabel = 'DUE TODAY';
  } else if (daysFromDue >= -3) {
    tone = 'friendly';
    stageLabel = `DUE IN ${Math.abs(daysFromDue)}d`;
  } else {
    tone = 'friendly';
    stageLabel = `DUE IN ${Math.abs(daysFromDue)}d`;
  }

  const amountStr = `₹${Math.round(bal.balanceDue).toLocaleString('en-IN')}`;
  const upiSuffix = upiId.trim() ? ` You can pay directly via UPI: ${upiId.trim()}.` : '';
  const contact = client?.contactName || invoice.clientName;

  const message =
    tone === 'urgent'
      ? `Hi ${contact}, urgent reminder from ${agencyName}: Invoice ${invoice.invoiceNumber} (${amountStr}) is now ${daysFromDue} days overdue (due ${invoice.dueDate}). Please confirm payment today to avoid pausing scheduled deliverables.${upiSuffix}`
      : tone === 'firm'
        ? `Hi ${contact}, quick reminder from ${agencyName}: Invoice ${invoice.invoiceNumber} for ${amountStr} is ${daysFromDue === 0 ? 'due today' : `${daysFromDue} day(s) past due (${invoice.dueDate})`}. Kindly share the payment confirmation once done.${upiSuffix}`
        : `Hi ${contact}, friendly heads-up from ${agencyName}: Invoice ${invoice.invoiceNumber} for ${amountStr} is due on ${invoice.dueDate}. Thank you for your partnership!${upiSuffix}`;

  const digits = normalizeLeadWhatsappDigits(client?.contactPhone || '');
  const whatsappUrl = digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
    : null;

  return {
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    clientName: invoice.clientName,
    balanceDue: Math.round(bal.balanceDue),
    daysFromDue,
    stageLabel,
    tone,
    message,
    whatsappUrl,
  };
}

/* ------------------------------------------------------------------ */
/* 8. Scope Creep & Retainer Hours Cap Detector                        */
/* ------------------------------------------------------------------ */
export interface ScopeCreepAlert {
  clientId: string;
  clientName: string;
  loggedHours: number;
  retainerHours: number;
  pctUsed: number;
  overageHours: number;
  severity: 'watch' | 'over_cap';
}

export function detectClientScopeCreep(
  clients: Client[],
  timeEntries: TimeEntry[],
): ScopeCreepAlert[] {
  const alerts: ScopeCreepAlert[] = [];
  for (const c of clients) {
    if (c.status === 'churned' || !c.retainerHours || c.retainerHours <= 0) continue;
    const loggedHours =
      Math.round(
        timeEntries
          .filter((t) => t.clientId === c.id)
          .reduce((sum, t) => sum + (Number(t.hours) || 0), 0) * 10,
      ) / 10;
    const pctUsed = Math.round((loggedHours / c.retainerHours) * 100);
    if (pctUsed < 80) continue;
    alerts.push({
      clientId: c.id,
      clientName: c.name,
      loggedHours,
      retainerHours: c.retainerHours,
      pctUsed,
      overageHours: Math.max(0, Math.round((loggedHours - c.retainerHours) * 10) / 10),
      severity: pctUsed >= 100 ? 'over_cap' : 'watch',
    });
  }
  return alerts.sort((a, b) => b.pctUsed - a.pctUsed);
}

/* ------------------------------------------------------------------ */
/* 9. Duplicate Expense & Recurring Anomaly Detector                   */
/* ------------------------------------------------------------------ */
export interface ExpenseAnomalyAlert {
  id: string;
  kind: 'duplicate' | 'spike';
  title: string;
  detail: string;
  amount: number;
}

export function detectExpenseAnomalies(
  expenses: Expense[],
  recurringExpenses: RecurringExpense[],
): ExpenseAnomalyAlert[] {
  const alerts: ExpenseAnomalyAlert[] = [];
  const seenDuplicates = new Set<string>();

  for (let i = 0; i < expenses.length; i++) {
    const a = expenses[i];
    const vendorA = (a.vendor || '').trim().toLowerCase();
    if (!vendorA || !a.amount) continue;
    for (let j = i + 1; j < expenses.length; j++) {
      const b = expenses[j];
      const vendorB = (b.vendor || '').trim().toLowerCase();
      if (vendorA !== vendorB || Math.round(a.amount) !== Math.round(b.amount)) continue;
      const diff =
        daysBetweenIso(a.date < b.date ? a.date : b.date, a.date < b.date ? b.date : a.date) ?? 99;
      if (diff <= 7) {
        const key = `${vendorA}_${Math.round(a.amount)}`;
        if (!seenDuplicates.has(key)) {
          seenDuplicates.add(key);
          alerts.push({
            id: `dup_${a.id}_${b.id}`,
            kind: 'duplicate',
            title: `Possible Duplicate: ${a.vendor}`,
            detail: `₹${Math.round(a.amount).toLocaleString('en-IN')} logged on ${a.date} & ${b.date}.`,
            amount: Math.round(a.amount),
          });
        }
      }
    }
  }

  for (const rec of recurringExpenses) {
    if (rec.status !== 'active') continue;
    const vendorKey = (rec.vendor || '').trim().toLowerCase();
    const past = expenses.filter((e) => (e.vendor || '').trim().toLowerCase() === vendorKey);
    if (past.length === 0) continue;
    const avgPast = past.reduce((s, e) => s + (Number(e.amount) || 0), 0) / past.length;
    if (avgPast > 0 && rec.amount > avgPast * 1.2) {
      const jumpPct = Math.round(((rec.amount - avgPast) / avgPast) * 100);
      alerts.push({
        id: `spike_${rec.id}`,
        kind: 'spike',
        title: `Bill Jump (+${jumpPct}%): ${rec.vendor}`,
        detail: `Recurring ₹${Math.round(rec.amount).toLocaleString('en-IN')} vs historical avg ₹${Math.round(avgPast).toLocaleString('en-IN')}.`,
        amount: Math.round(rec.amount),
      });
    }
  }

  return alerts;
}

/* ------------------------------------------------------------------ */
/* 10. Client Health Auto-Score (Churn Early Warning)                  */
/* ------------------------------------------------------------------ */
export interface ClientHealthAutoScore {
  clientId: string;
  clientName: string;
  score: number;
  status: 'healthy' | 'watch' | 'at_risk';
  flags: string[];
}

export function computeClientHealthScores(input: {
  clients: Client[];
  invoices: Invoice[];
  tasks: DeliverableTask[];
  timeEntries: TimeEntry[];
  todayIso: string;
}): ClientHealthAutoScore[] {
  const scopeAlerts = new Map(
    detectClientScopeCreep(input.clients, input.timeEntries).map((a) => [a.clientId, a]),
  );

  return input.clients
    .filter((c) => c.status !== 'churned')
    .map((c) => {
      let score = 95;
      const flags: string[] = [];

      const overdueInvs = input.invoices.filter(
        (inv) =>
          inv.clientId === c.id &&
          inv.status !== 'paid' &&
          inv.status !== 'void' &&
          inv.dueDate < input.todayIso,
      );
      if (overdueInvs.length > 0) {
        score -= overdueInvs.length * 18;
        flags.push(`${overdueInvs.length} overdue invoice${overdueInvs.length > 1 ? 's' : ''}`);
      }

      const overdueTasks = input.tasks.filter(
        (t) =>
          t.clientId === c.id &&
          t.status !== 'approved' &&
          t.status !== 'live' &&
          t.dueDate &&
          t.dueDate < input.todayIso,
      );
      if (overdueTasks.length > 0) {
        score -= overdueTasks.length * 10;
        flags.push(`${overdueTasks.length} overdue task${overdueTasks.length > 1 ? 's' : ''}`);
      }

      const revCount = input.tasks.filter(
        (t) => t.clientId === c.id && Boolean(t.revisionNote?.trim()),
      ).length;
      if (revCount > 0) {
        score -= Math.min(20, revCount * 7);
        flags.push(`${revCount} revision request${revCount > 1 ? 's' : ''}`);
      }

      const scope = scopeAlerts.get(c.id);
      if (scope?.severity === 'over_cap') {
        score -= 15;
        flags.push(`Over retainer hours (${scope.pctUsed}%)`);
      } else if (scope?.severity === 'watch') {
        score -= 6;
        flags.push(`${scope.pctUsed}% retainer hours used`);
      }

      score = Math.max(0, Math.min(100, score));
      const status: ClientHealthAutoScore['status'] =
        score >= 75 ? 'healthy' : score >= 50 ? 'watch' : 'at_risk';

      return { clientId: c.id, clientName: c.name, score, status, flags };
    })
    .sort((a, b) => a.score - b.score);
}

/* ------------------------------------------------------------------ */
/* 11. Auto-Task Checklist Templates by Deliverable Type               */
/* ------------------------------------------------------------------ */
export function getDefaultChecklistForDeliverable(type: DeliverableType): string[] {
  const map: Record<DeliverableType, string[]> = {
    'Video Asset': [
      '0|Script & hook approved',
      '0|Shoot / raw footage collected',
      '0|Rough cut & pacing edit',
      '0|Subtitles, sound & brand polish',
      '0|Client review & final approval',
      '0|Posted live with caption & hashtags',
    ],
    'Ad Creative': [
      '0|Copy & offer angle finalized',
      '0|Visual design / sizes exported',
      '0|Brand compliance check',
      '0|Client approval received',
      '0|Uploaded to Ad Manager',
    ],
    'Landing Page': [
      '0|Conversion copy drafted',
      '0|Wireframe & layout approved',
      '0|Desktop & mobile design done',
      '0|Development & form tracking wired',
      '0|Speed & mobile QA tested',
      '0|Published live',
    ],
    'Strategy Deck': [
      '0|Audit & competitor research',
      '0|Core strategy slides built',
      '0|Budget & KPI forecast added',
      '0|Internal owner review',
      '0|Client presentation completed',
    ],
    'SEO Content': [
      '0|Keyword research finalized',
      '0|Outline approved',
      '0|Draft written & edited',
      '0|On-page meta & links added',
      '0|Published & indexed',
    ],
    'Media Plan': [
      '0|Audience & funnel breakdown',
      '0|Channel budget split drafted',
      '0|ROAS / CPL projections verified',
      '0|Client sign-off',
    ],
    'Social Calendar': [
      '0|Monthly content pillars set',
      '0|Post ideas & hooks drafted',
      '0|Design / reel briefs assigned',
      '0|Client calendar approval',
      '0|Posts scheduled',
    ],
    'Analytics Report': [
      '0|Ad & social data pulled',
      '0|Key wins & drops summarized',
      '0|Next month action plan written',
      '0|Sent to client',
    ],
  };
  return map[type] ?? ['0|Brief confirmed', '0|First draft ready', '0|Client review', '0|Delivered'];
}

/* ------------------------------------------------------------------ */
/* 12. Smart Workload Balancer Hint                                    */
/* ------------------------------------------------------------------ */
export interface TeammateLoadRank {
  name: string;
  role: string;
  openTasks: number;
  overdueTasks: number;
  onLeaveToday: boolean;
  recommended: boolean;
}

export function rankTeammatesByLoad(input: {
  teamMembers: TeamMember[];
  tasks: DeliverableTask[];
  leaveRequests: LeaveRequest[];
  todayIso: string;
}): TeammateLoadRank[] {
  const ranked = input.teamMembers
    .filter((m) => m.status === 'active')
    .map((m) => {
      const mLower = m.name.trim().toLowerCase();
      const active = input.tasks.filter(
        (t) =>
          (t.assignee || '').trim().toLowerCase() === mLower &&
          t.status !== 'approved' &&
          t.status !== 'live',
      );
      const overdue = active.filter((t) => t.dueDate && t.dueDate < input.todayIso).length;
      const onLeaveToday = input.leaveRequests.some(
        (lr) =>
          lr.status === 'approved' &&
          (lr.memberName || '').trim().toLowerCase() === mLower &&
          lr.startDate <= input.todayIso &&
          lr.endDate >= input.todayIso,
      );
      return {
        name: m.name,
        role: m.role,
        openTasks: active.length,
        overdueTasks: overdue,
        onLeaveToday,
        recommended: false,
      };
    })
    .sort((a, b) => {
      if (a.onLeaveToday !== b.onLeaveToday) return a.onLeaveToday ? 1 : -1;
      if (a.overdueTasks !== b.overdueTasks) return a.overdueTasks - b.overdueTasks;
      return a.openTasks - b.openTasks;
    });

  if (ranked.length > 0 && !ranked[0].onLeaveToday) {
    ranked[0].recommended = true;
  }
  return ranked;
}

/* ------------------------------------------------------------------ */
/* 13. Attendance Missing Punch & Late Drift Detector                  */
/* ------------------------------------------------------------------ */
export interface AttendanceFlag {
  logId: string;
  userName: string;
  date: string;
  kind: 'missing_timeout' | 'late_checkin';
  detail: string;
}

export function detectAttendanceFlags(
  logs: AttendanceLog[],
  todayIso: string,
): AttendanceFlag[] {
  const flags: AttendanceFlag[] = [];
  for (const log of logs) {
    if (log.status === 'clocked_in' && log.date < todayIso) {
      flags.push({
        logId: log.id,
        userName: log.userName,
        date: log.date,
        kind: 'missing_timeout',
        detail: `No Time Out recorded on ${log.date} (in at ${log.timeIn})`,
      });
    } else if (log.timeIn && log.timeIn > '10:30' && log.date === todayIso) {
      flags.push({
        logId: log.id,
        userName: log.userName,
        date: log.date,
        kind: 'late_checkin',
        detail: `Timed in late today at ${log.timeIn}`,
      });
    }
  }
  return flags;
}

/* ------------------------------------------------------------------ */
/* 14. End-of-Day WhatsApp Team Summary & Morning Voice Brief          */
/* ------------------------------------------------------------------ */
export function buildEndOfDaySummaryText(input: {
  agencyName: string;
  todayIso: string;
  reminders: FollowUpReminder[];
  tasks: DeliverableTask[];
  invoices: Invoice[];
  attendanceLogs: AttendanceLog[];
}): string {
  const callsDoneToday = input.reminders.reduce((sum, r) => {
    const cu = (r.callUpdates || []).filter((c) => (c.calledAt || '').slice(0, 10) === input.todayIso);
    return sum + cu.length;
  }, 0);
  const completedRemindersToday = input.reminders.filter(
    (r) => r.status === 'completed' && r.followUpDate === input.todayIso,
  ).length;
  const visitsToday = input.reminders.filter(
    (r) =>
      r.visitStatus === 'visited_client' &&
      (r.visitUpdatedAt || '').slice(0, 10) === input.todayIso,
  ).length;
  const overdueCalls = input.reminders.filter(
    (r) => r.status !== 'completed' && r.followUpDate < input.todayIso,
  ).length;
  const liveTasks = input.tasks.filter((t) => t.status === 'live' || t.status === 'approved').length;
  const pendingReview = input.tasks.filter((t) => t.status === 'client_review').length;
  const checkedInToday = input.attendanceLogs.filter((l) => l.date === input.todayIso).length;
  const pendingCash = Math.round(
    input.invoices.reduce((sum, inv) => {
      if (inv.status === 'paid' || inv.status === 'void') return sum;
      return sum + computeInvoiceBalance(inv).balanceDue;
    }, 0),
  );

  return [
    `*${input.agencyName} — Daily Wrap (${input.todayIso})*`,
    `• Team Checked In: ${checkedInToday}`,
    `• Call Updates Logged: ${callsDoneToday} (${completedRemindersToday} callbacks closed)`,
    `• Client Visits Done: ${visitsToday}`,
    `• Overdue Calls Left: ${overdueCalls}`,
    `• Deliverables Live/Approved: ${liveTasks} (${pendingReview} in client review)`,
    `• Pending Invoice Dues: ₹${pendingCash.toLocaleString('en-IN')}`,
  ].join('\n');
}

export function buildMorningBriefSpeechText(input: {
  agencyName: string;
  overdueCalls: number;
  todayCalls: number;
  dueTasks: number;
  pendingDues: number;
  scopeAlerts: number;
  missingPunches: number;
}): string {
  const parts = [`Good morning from ${input.agencyName}. Here is your daily command brief.`];
  parts.push(
    input.overdueCalls > 0
      ? `You have ${input.overdueCalls} overdue follow-up calls and ${input.todayCalls} scheduled today.`
      : `Great start — zero overdue calls, with ${input.todayCalls} scheduled today.`,
  );
  if (input.dueTasks > 0) parts.push(`${input.dueTasks} deliverables are due today.`);
  if (input.pendingDues > 0) {
    parts.push(`Pending invoice balance is rupees ${Math.round(input.pendingDues).toLocaleString('en-IN')}.`);
  }
  if (input.scopeAlerts > 0) {
    parts.push(`${input.scopeAlerts} client accounts are close to or over retainer hours.`);
  }
  if (input.missingPunches > 0) {
    parts.push(`${input.missingPunches} team attendance logs are missing yesterday's time out.`);
  }
  return parts.join(' ');
}

/* ------------------------------------------------------------------ */
/* 15. Client Sentiment Detector (Portal Chat Early Warning)           */
/* ------------------------------------------------------------------ */
export type ClientMessageSentiment = 'happy' | 'neutral' | 'urgent' | 'frustrated';

export function detectClientMessageSentiment(
  msg: Pick<ClientMessage, 'message'>,
): ClientMessageSentiment {
  const text = (msg.message || '').toLowerCase();
  if (/\b(disappointed|angry|unhappy|worst|bad|late\s*again|cancel|refund|terrible|frustrated|unacceptable)\b/.test(text)) {
    return 'frustrated';
  }
  if (/\b(urgent|asap|immediately|right\s*now|today|emergency|paused|stopped|error|broken|issue)\b/.test(text)) {
    return 'urgent';
  }
  if (/\b(love|awesome|great|amazing|perfect|approved|thank|thanks|superb|fantastic|good\s*job|nice)\b/.test(text)) {
    return 'happy';
  }
  return 'neutral';
}

/* ------------------------------------------------------------------ */
/* 16. Helper to rank reminders for Power Dialer Queue                 */
/* ------------------------------------------------------------------ */
export function buildPowerDialerQueue(
  reminders: FollowUpReminder[],
  todayIso: string,
): FollowUpReminder[] {
  const priorityScore = (r: FollowUpReminder) => {
    let s = 0;
    if (r.followUpDate < todayIso) s += 100;
    else if (r.followUpDate === todayIso) s += 60;
    if (r.priority === 'urgent') s += 40;
    else if (r.priority === 'normal') s += 20;
    const latestOutcome: CallNoteOutcome | undefined = r.callUpdates?.[0]?.outcome;
    if (latestOutcome === 'interested' || latestOutcome === 'proposal_sent') s += 25;
    return s;
  };
  return reminders
    .filter((r) => r.status !== 'completed')
    .slice()
    .sort((a, b) => priorityScore(b) - priorityScore(a));
}
