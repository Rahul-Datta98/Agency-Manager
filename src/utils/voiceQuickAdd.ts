import type { DeliverableType, ExpenseCategory, TaskPriority } from '../types/erp';

export interface ParsedVoiceTask {
  title: string;
  clientName: string;
  deliverableType: DeliverableType | '';
  priority: TaskPriority | '';
  dueDate: string;
  estimatedHours: string;
  notes: string;
  filledFields: string[];
}

export interface ParsedVoiceExpense {
  vendor: string;
  category: ExpenseCategory | '';
  amount: string;
  date: string;
  clientName: string;
  notes: string;
  filledFields: string[];
}

export interface ParsedVoiceFollowUp {
  businessName: string;
  contactName: string;
  phone: string;
  followUpDate: string;
  clientRemarks: string;
  filledFields: string[];
}

function addDaysIso(baseIso: string, days: number): string {
  const baseMs = Date.parse(`${baseIso}T00:00:00Z`);
  if (!Number.isFinite(baseMs)) return '';
  return new Date(baseMs + days * 86400000).toISOString().slice(0, 10);
}

export function extractRelativeDate(text: string, todayIso: string): string {
  if (!todayIso) return '';
  if (/\b(day\s*after\s*tomorrow|parso)\b/i.test(text)) return addDaysIso(todayIso, 2);
  if (/\b(tomorrow|kal)\b/i.test(text)) return addDaysIso(todayIso, 1);
  if (/\b(yesterday)\b/i.test(text)) return addDaysIso(todayIso, -1);
  if (/\b(today|aaj)\b/i.test(text)) return todayIso;
  if (/\bnext\s*week\b/i.test(text)) return addDaysIso(todayIso, 7);
  const inDays = text.match(/\bin\s+(\d{1,2})\s+days?\b/i);
  if (inDays) {
    const n = Number(inDays[1]);
    if (Number.isFinite(n) && n >= 0 && n <= 90) return addDaysIso(todayIso, n);
  }
  return '';
}

function matchClientName(text: string, clientNames: string[]): string {
  const lower = text.toLowerCase();
  const sorted = [...clientNames].filter((c) => c.trim().length >= 2).sort((a, b) => b.length - a.length);
  for (const name of sorted) {
    if (lower.includes(name.trim().toLowerCase())) {
      return name;
    }
  }
  return '';
}

function extractAmount(text: string): string {
  const lakh = text.match(/(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|lacs)\b/i);
  if (lakh) return String(Math.round(Number(lakh[1]) * 100000));
  const k = text.match(/(\d+(?:\.\d+)?)\s*(?:k|thousand)\b/i);
  if (k) return String(Math.round(Number(k[1]) * 1000));
  const num = text.match(/(?:rs\.?|inr|₹|amount|spent|paid|cost|for)?\s*(\d{1,3}(?:,\d{2,3})+|\d{2,7}(?:\.\d{1,2})?)\b/i);
  if (num) return num[1].replace(/,/g, '');
  return '';
}

export function parseVoiceTaskTranscript(
  transcript: string,
  todayIso: string,
  clientNames: string[] = [],
): ParsedVoiceTask {
  const raw = (transcript || '').replace(/\s+/g, ' ').trim();
  if (!raw) {
    return {
      title: '',
      clientName: '',
      deliverableType: '',
      priority: '',
      dueDate: '',
      estimatedHours: '',
      notes: '',
      filledFields: [],
    };
  }

  let priority: TaskPriority | '' = '';
  if (/\b(urgent|asap|critical|emergency)\b/i.test(raw)) priority = 'urgent';
  else if (/\b(high\s*priority|important|high)\b/i.test(raw)) priority = 'high';
  else if (/\b(low\s*priority|low|later|whenever)\b/i.test(raw)) priority = 'low';
  else if (/\b(medium|normal)\b/i.test(raw)) priority = 'medium';

  let deliverableType: DeliverableType | '' = '';
  if (/\b(reel|reels|video|edit|shoot|ugc|youtube)\b/i.test(raw)) deliverableType = 'Video Asset';
  else if (/\b(landing\s*page|website|web\s*page|funnel)\b/i.test(raw)) deliverableType = 'Landing Page';
  else if (/\b(deck|pitch|strategy|presentation|proposal)\b/i.test(raw)) deliverableType = 'Strategy Deck';
  else if (/\b(seo|blog|article|copy|content)\b/i.test(raw)) deliverableType = 'SEO Content';
  else if (/\b(media\s*plan|ad\s*plan|budget\s*plan)\b/i.test(raw)) deliverableType = 'Media Plan';
  else if (/\b(social\s*calendar|content\s*calendar|post\s*calendar)\b/i.test(raw)) deliverableType = 'Social Calendar';
  else if (/\b(report|analytics|dashboard|audit)\b/i.test(raw)) deliverableType = 'Analytics Report';
  else if (/\b(creative|poster|banner|carousel|graphic|design|ad)\b/i.test(raw)) deliverableType = 'Ad Creative';

  const dueDate = extractRelativeDate(raw, todayIso);
  const hoursMatch = raw.match(/(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours)\b/i);
  const estimatedHours = hoursMatch ? hoursMatch[1] : '';
  const clientName = matchClientName(raw, clientNames);

  const title = raw
    .replace(/\b(create|add|new|task|urgent|high\s*priority|low\s*priority|asap)\b/gi, '')
    .replace(/\b(due\s*)?(today|tomorrow|day\s*after\s*tomorrow|next\s*week|in\s+\d+\s+days?)\b/gi, '')
    .replace(/\b\d+(?:\.\d+)?\s*(?:hr|hrs|hour|hours)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[,\s-]+|[,\s-]+$/g, '')
    .trim()
    .slice(0, 120) || raw.slice(0, 120);

  const filledFields: string[] = [];
  if (title) filledFields.push('Title');
  if (clientName) filledFields.push('Client');
  if (deliverableType) filledFields.push('Type');
  if (priority) filledFields.push('Priority');
  if (dueDate) filledFields.push('Due Date');
  if (estimatedHours) filledFields.push('Hours');

  return {
    title,
    clientName,
    deliverableType,
    priority,
    dueDate,
    estimatedHours,
    notes: raw,
    filledFields,
  };
}

export function parseVoiceExpenseTranscript(
  transcript: string,
  todayIso: string,
  clientNames: string[] = [],
): ParsedVoiceExpense {
  const raw = (transcript || '').replace(/\s+/g, ' ').trim();
  if (!raw) {
    return {
      vendor: '',
      category: '',
      amount: '',
      date: '',
      clientName: '',
      notes: '',
      filledFields: [],
    };
  }

  let category: ExpenseCategory | '' = '';
  if (/\b(figma|canva|adobe|notion|slack|software|saas|subscription|tool|chatgpt|openai)\b/i.test(raw)) {
    category = 'MarTech SaaS';
  } else if (/\b(freelance|freelancer|editor|designer|actor|model|creator|writer|contractor)\b/i.test(raw)) {
    category = 'Freelancer';
  } else if (/\b(shoot|camera|studio|props|lighting|production|rental|mic|travel|cab|uber)\b/i.test(raw)) {
    category = 'Production';
  } else if (/\b(meta|google|ads|media|boost|tooling|semrush|ahrefs)\b/i.test(raw)) {
    category = 'Media Tooling';
  } else if (/\b(rent|electricity|wifi|internet|office|overhead|tea|coffee|lunch|snack)\b/i.test(raw)) {
    category = 'Overhead';
  }

  const amount = extractAmount(raw);
  const date = extractRelativeDate(raw, todayIso);
  const clientName = /\boverhead\b/i.test(raw) ? '' : matchClientName(raw, clientNames);

  const vendorRaw = raw
    .split(/\s*(?:,|\bfor\b|\brs\.?\b|\binr\b|₹|\bamount\b|\bcost\b|\btoday\b|\byesterday\b|\bpaid\b|\bspent\b)\s*/i)[0]
    ?.replace(/\b(log|add|expense|paid|spent|new)\b/gi, '')
    .replace(/\b\d+(?:\.\d+)?\s*(?:k|thousand|lakh|lakhs)?\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const vendor = vendorRaw ? vendorRaw.slice(0, 80) : raw.slice(0, 60);

  const filledFields: string[] = [];
  if (vendor) filledFields.push('Vendor');
  if (category) filledFields.push('Category');
  if (amount) filledFields.push('Amount');
  if (date) filledFields.push('Date');
  if (clientName) filledFields.push('Client');

  return {
    vendor,
    category,
    amount,
    date,
    clientName,
    notes: raw,
    filledFields,
  };
}

export function parseVoiceFollowUpTranscript(
  transcript: string,
  todayIso: string,
): ParsedVoiceFollowUp {
  const raw = (transcript || '').replace(/\s+/g, ' ').trim();
  if (!raw) {
    return {
      businessName: '',
      contactName: '',
      phone: '',
      followUpDate: '',
      clientRemarks: '',
      filledFields: [],
    };
  }

  const phoneMatch = raw.match(/(?:\+?91[\s-]?)?([6-9](?:[\s-]?\d){9})\b/);
  const phone = phoneMatch ? phoneMatch[1].replace(/\D+/g, '') : '';
  const followUpDate = extractRelativeDate(raw, todayIso);

  const contactMatch = raw.match(/\b(?:contact|with|speak\s*to|call)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)/i);
  const contactName =
    contactMatch && !/^(today|tomorrow|next|about|regarding)$/i.test(contactMatch[1])
      ? contactMatch[1].trim()
      : '';

  const bizPart = raw
    .replace(/^(?:follow\s*up(?:\s+with)?|remind\s*me\s*to\s*call|call)\s+/i, '')
    .split(/\s*(?:,|\bcontact\b|\bphone\b|\bnumber\b|\bmobile\b|\btoday\b|\btomorrow\b|\bin\s+\d+\s+days?\b|\babout\b|\bregarding\b)\s*/i)[0]
    ?.trim();
  const businessName = bizPart ? bizPart.slice(0, 100) : '';

  const filledFields: string[] = [];
  if (businessName) filledFields.push('Business');
  if (contactName) filledFields.push('Contact');
  if (phone) filledFields.push('Phone');
  if (followUpDate) filledFields.push('Date');
  filledFields.push('Remarks');

  return {
    businessName,
    contactName,
    phone,
    followUpDate,
    clientRemarks: raw,
    filledFields,
  };
}
