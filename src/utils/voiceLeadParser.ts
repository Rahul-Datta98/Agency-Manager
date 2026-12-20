import type { LeadContactSource } from '../types/erp';
import { parseClipboardLeadText } from './smartAutomationSuite';

export interface ParsedVoiceLead {
  businessName: string;
  contactPerson: string;
  phone: string;
  email: string;
  area: string;
  category: string;
  website: string;
  source: LeadContactSource | '';
  estimatedValue: string;
  followUpDate: string;
  pitchAngle: string;
  notes: string;
  filledFields: string[];
}

const KNOWN_SOURCE_RULES: Array<{ source: LeadContactSource; pattern: RegExp }> = [
  { source: 'Instagram / DM', pattern: /\b(instagram|insta|ig\s*dm|dm\s*on\s*insta)\b/i },
  { source: 'WhatsApp', pattern: /\b(whatsapp|wa\s*lead|wa\s*message)\b/i },
  { source: 'Referral / Partner', pattern: /\b(referral|referred|partner|friend\s*referred|word\s*of\s*mouth)\b/i },
  { source: 'Meta / Google Ads', pattern: /\b(meta\s*ads?|facebook\s*ads?|fb\s*ads?|google\s*ads?|ad\s*lead|paid\s*ad)\b/i },
  { source: 'Website Form', pattern: /\b(website\s*form|web\s*form|landing\s*page|inbound\s*form|from\s*website)\b/i },
  { source: 'Cold Call', pattern: /\b(cold\s*call|outbound\s*call|called\s*them)\b/i },
  { source: 'Walk-in / Event', pattern: /\b(walk[\s-]*in|event|expo|meetup|conference)\b/i },
  { source: 'Area Lead Search', pattern: /\b(area\s*search|google\s*maps|maps\s*lead)\b/i },
  { source: 'Team Member', pattern: /\b(team\s*member|internal\s*lead|colleague)\b/i },
];

const CATEGORY_KEYWORDS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'Cafe & Bakery', pattern: /\b(cafe|coffee|bakery|patisserie|roastery)\b/i },
  { label: 'Restaurant & Hospitality', pattern: /\b(restaurant|bistro|diner|cloud\s*kitchen|hotel|resort)\b/i },
  { label: 'Salon & Beauty', pattern: /\b(salon|parlour|parlor|spa|beauty|skincare|cosmetics)\b/i },
  { label: 'Fitness & Wellness', pattern: /\b(gym|fitness|yoga|pilates|wellness|studio)\b/i },
  { label: 'Real Estate', pattern: /\b(real\s*estate|builder|developer|property|interior|architect)\b/i },
  { label: 'Healthcare & Clinic', pattern: /\b(clinic|dental|dentist|hospital|doctor|pharma|healthcare)\b/i },
  { label: 'Fashion & Apparel', pattern: /\b(fashion|boutique|clothing|apparel|jewellery|jewelry|saree)\b/i },
  { label: 'D2C & E-Commerce', pattern: /\b(d2c|ecommerce|e-commerce|online\s*store|brand)\b/i },
  { label: 'Education & Coaching', pattern: /\b(school|academy|coaching|institute|edtech|tuition)\b/i },
  { label: 'Automotive', pattern: /\b(car|auto|dealership|garage|bike|ev)\b/i },
];

function addDaysIso(baseIso: string, days: number): string {
  const baseMs = Date.parse(`${baseIso}T00:00:00Z`);
  if (!Number.isFinite(baseMs)) return '';
  return new Date(baseMs + days * 86400000).toISOString().slice(0, 10);
}

function normalizeSpokenEmail(text: string): string {
  // Handle spoken forms like "riya at roast club dot in"
  const spoken = text
    .replace(/\b([a-z0-9._-]+)\s+at\s+([a-z0-9-]+(?:\s+dot\s+[a-z]{2,})+)\b/gi, (_, user, dom) => {
      const cleanDom = String(dom).replace(/\s+dot\s+/gi, '.').replace(/\s+/g, '');
      return `${user}@${cleanDom}`;
    });
  const match = spoken.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return match ? match[0].toLowerCase() : '';
}

function extractSpokenPhone(text: string): string {
  // Collapse digit groups separated by spaces/dashes e.g. "98765 43210" or "+91 98200-11223"
  const phoneMatch = text.match(/(?:\+?91[\s-]?)?([6-9](?:[\s-]?\d){9})\b/);
  if (phoneMatch) {
    return phoneMatch[1].replace(/\D+/g, '');
  }
  const labelled = text.match(/(?:phone|number|mobile|call|whatsapp|contact\s*no)\s*(?:is|:)?\s*(\+?[\d\s-]{8,16})/i);
  if (labelled) {
    const digits = labelled[1].replace(/\D+/g, '');
    if (digits.length >= 10) return digits.slice(-10);
  }
  return '';
}

function extractSpokenBudget(text: string): string {
  // 1.5 lakh / 2 lakhs
  const lakhMatch = text.match(/(?:budget|value|retainer|est(?:imate|imated)?|worth|package|rupees|rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|lacs)\b/i);
  if (lakhMatch) {
    const num = Math.round(Number(lakhMatch[1]) * 100000);
    if (Number.isFinite(num) && num > 0) return String(num);
  }
  // 45k / 45 thousand
  const kMatch = text.match(/(?:budget|value|retainer|est(?:imate|imated)?|worth|package|rupees|rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)\s*(?:k|thousand)\b/i);
  if (kMatch) {
    const num = Math.round(Number(kMatch[1]) * 1000);
    if (Number.isFinite(num) && num > 0) return String(num);
  }
  // Explicit labelled number >= 1000
  const explicitMatch = text.match(/(?:budget|value|retainer|est(?:imate|imated)?|worth|package|rupees|rs\.?|inr|₹)\s*(?:is|of|:)?\s*₹?\s*(\d{1,3}(?:,\d{2,3})+|\d{4,7})\b/i);
  if (explicitMatch) {
    const clean = explicitMatch[1].replace(/,/g, '');
    if (/^\d+$/.test(clean)) return clean;
  }
  return '';
}

function extractSpokenFollowUpDate(text: string, todayIso: string): string {
  if (!todayIso) return '';
  if (/\b(day\s*after\s*tomorrow|parso)\b/i.test(text)) return addDaysIso(todayIso, 2);
  if (/\b(tomorrow|kal)\b/i.test(text)) return addDaysIso(todayIso, 1);
  if (/\b(today|aaj)\b/i.test(text)) return todayIso;
  if (/\bnext\s*week\b/i.test(text)) return addDaysIso(todayIso, 7);
  const inDays = text.match(/\bin\s+(\d{1,2})\s+days?\b/i);
  if (inDays) {
    const n = Number(inDays[1]);
    if (Number.isFinite(n) && n >= 0 && n <= 60) return addDaysIso(todayIso, n);
  }
  return '';
}

function extractSpokenWebsite(text: string, email: string): string {
  const cleaned = text.replace(/\s+dot\s+/gi, '.');
  const urlMatch = cleaned.match(/\b((?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.(?:com|in|co\.in|org|net|io|shop|store|agency|design)(?:\/[^\s,;]*)?)\b/i);
  if (!urlMatch) return '';
  const candidate = urlMatch[1].toLowerCase();
  // Avoid returning email domain as website if user only spoke an email
  if (email && email.endsWith(`@${candidate}`) && !/\b(website|site|url|web)\b/i.test(text)) {
    return '';
  }
  return candidate;
}

function cleanSegment(raw: string): string {
  return raw
    .replace(/^[,\s.:-]+/, '')
    .replace(/[,\s.:-]+$/, '')
    .trim();
}

function extractLabelledValue(text: string, labels: string[]): string {
  const joined = labels.join('|');
  const stopWords =
    '(?:,|\\.|\\b(?:contact|owner|person|name|phone|mobile|number|whatsapp|email|mail|area|city|location|from|in|category|niche|industry|budget|value|retainer|source|via|website|site|follow\\s*up|pitch|wants?|needs?|looking\\s*for|notes?)\\b|$)';
  const re = new RegExp(`(?:^|[,;\\s])(?:${joined})\\s*(?:is|name|:)?\\s*([^,;]+?)(?=\\s*${stopWords})`, 'i');
  const m = text.match(re);
  return m ? cleanSegment(m[1]) : '';
}

export function parseVoiceLeadTranscript(
  transcript: string,
  todayIso: string,
): ParsedVoiceLead {
  const raw = (transcript || '').replace(/\s+/g, ' ').trim();
  if (!raw) {
    return {
      businessName: '',
      contactPerson: '',
      phone: '',
      email: '',
      area: '',
      category: '',
      website: '',
      source: '',
      estimatedValue: '',
      followUpDate: '',
      pitchAngle: '',
      notes: '',
      filledFields: [],
    };
  }

  // Start with existing clipboard parser as a strong baseline
  const base = parseClipboardLeadText(raw);

  const phone = extractSpokenPhone(raw) || base.phone;
  const email = normalizeSpokenEmail(raw) || base.email;
  const estimatedValue = extractSpokenBudget(raw);
  const followUpDate = extractSpokenFollowUpDate(raw, todayIso);
  const website = extractSpokenWebsite(raw, email);

  let source: LeadContactSource | '' = '';
  for (const rule of KNOWN_SOURCE_RULES) {
    if (rule.pattern.test(raw)) {
      source = rule.source;
      break;
    }
  }

  let contactPerson =
    extractLabelledValue(raw, ['contact person', 'contact name', 'contact', 'owner', 'manager', 'spoke to', 'talked to']) ||
    base.contactPerson;

  let businessName =
    extractLabelledValue(raw, ['business name', 'company name', 'business', 'company', 'brand', 'lead name', 'client']) ||
    base.businessName;

  // If no explicit "business" label, take leading phrase before first comma or known keyword
  if (!businessName) {
    const leadPhrase = raw.split(/\s*(?:,|\bcontact\b|\bphone\b|\bnumber\b|\bmobile\b|\bbudget\b|\bemail\b|\bfrom\b|\barea\b|\bcity\b|\bfollow\s*up\b|\bwants?\b|\bneeds?\b)\s*/i)[0];
    const candidate = cleanSegment(leadPhrase);
    if (candidate && candidate.length <= 60 && !/^\d+$/.test(candidate)) {
      businessName = candidate;
    }
  }

  // Avoid duplicating contactPerson == businessName
  if (contactPerson && businessName && contactPerson.toLowerCase() === businessName.toLowerCase()) {
    contactPerson = '';
  }

  let area =
    extractLabelledValue(raw, ['area', 'city', 'location', 'locality', 'located in', 'based in']) ||
    base.city;

  if (!area) {
    const inMatch = raw.match(/\b(?:in|at|from)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)\b/);
    if (inMatch && !/^(Instagram|WhatsApp|Facebook|Google|Meta|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/i.test(inMatch[1])) {
      area = cleanSegment(inMatch[1]);
    }
  }

  let category =
    extractLabelledValue(raw, ['category', 'industry', 'niche', 'sector']) ||
    base.category;
  if (!category) {
    for (const rule of CATEGORY_KEYWORDS) {
      if (rule.pattern.test(raw)) {
        category = rule.label;
        break;
      }
    }
  }

  let pitchAngle = '';
  const pitchMatch = raw.match(/\b(?:pitch(?:\s+angle)?|offer|wants?|needs?|looking\s+for|interested\s+in)\s*(?:is|:)?\s*([^.;]+)/i);
  if (pitchMatch) {
    pitchAngle = cleanSegment(pitchMatch[1]).slice(0, 120);
  }

  const filledFields: string[] = [];
  if (businessName) filledFields.push('Business');
  if (contactPerson) filledFields.push('Contact');
  if (phone) filledFields.push('Phone');
  if (email) filledFields.push('Email');
  if (area) filledFields.push('Area');
  if (category) filledFields.push('Category');
  if (estimatedValue) filledFields.push('Value');
  if (source) filledFields.push('Source');
  if (website) filledFields.push('Website');
  if (followUpDate) filledFields.push('Follow-Up');
  if (pitchAngle) filledFields.push('Pitch');

  return {
    businessName,
    contactPerson,
    phone,
    email,
    area,
    category,
    website,
    source,
    estimatedValue,
    followUpDate,
    pitchAngle,
    notes: raw,
    filledFields,
  };
}
