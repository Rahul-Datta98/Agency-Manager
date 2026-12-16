import type {
  CurrencyCode,
  Deal,
  LeadContact,
  LeadContactSource,
  LeadContactStatus,
} from '../types/erp';
import {
  BLUEPRINT_LIMITS,
  LEAD_CONTACT_SOURCES,
  LEAD_CONTACT_STATUSES,
} from '../types/erp';
import { generateSafeId, sanitizeText, toCsv } from './erpCalculations';
import { generateUniqueRecordCode } from './uniqueIdLookup';

export const LEAD_SHEET_MAX_IMPORT_ROWS = 150;

const VALID_SOURCES = new Set<string>(LEAD_CONTACT_SOURCES);
const VALID_STATUSES = new Set<string>(LEAD_CONTACT_STATUSES.map((s) => s.value));

export function normalizeLeadSource(
  raw: string | undefined | null,
  fallback: LeadContactSource = 'Referral / Partner',
): LeadContactSource {
  const val = (raw ?? '').trim();
  if (!val) return fallback;
  if (VALID_SOURCES.has(val)) return val as LeadContactSource;
  const lower = val.toLowerCase();
  if (lower.includes('refer') || lower.includes('partner') || lower.includes('friend')) {
    return 'Referral / Partner';
  }
  if (lower.includes('team') || lower.includes('staff') || lower.includes('rep') || lower.includes('sales')) {
    return 'Team Member';
  }
  if (lower.includes('area') || lower.includes('osm') || lower.includes('map') || lower.includes('gps')) {
    return 'Area Lead Search';
  }
  if (lower.includes('insta') || lower === 'ig' || lower.includes('dm')) {
    return 'Instagram / DM';
  }
  if (lower.includes('whatsapp') || lower === 'wa') {
    return 'WhatsApp';
  }
  if (lower.includes('meta') || lower.includes('facebook') || lower.includes('fb') || lower.includes('google') || lower.includes('ad')) {
    return 'Meta / Google Ads';
  }
  if (lower.includes('cold') || lower.includes('call') || lower.includes('phone')) {
    return 'Cold Call';
  }
  if (lower.includes('web') || lower.includes('form') || lower.includes('site') || lower.includes('inbound')) {
    return 'Website Form';
  }
  if (lower.includes('walk') || lower.includes('event') || lower.includes('expo') || lower.includes('meet')) {
    return 'Walk-in / Event';
  }
  return 'Other';
}

export function normalizeLeadStatus(
  raw: string | undefined | null,
  fallback: LeadContactStatus = 'new',
): LeadContactStatus {
  const val = (raw ?? '').trim().toLowerCase();
  if (!val) return fallback;
  if (VALID_STATUSES.has(val)) return val as LeadContactStatus;
  if (val.includes('contact') || val.includes('called') || val.includes('reached')) return 'contacted';
  if (val.includes('follow') || val.includes('callback') || val.includes('pending')) return 'follow_up';
  if (val.includes('qualif') || val.includes('hot') || val.includes('interested') && !val.includes('not')) {
    return 'qualified';
  }
  if (val.includes('convert') || val.includes('won') || val.includes('deal') || val.includes('closed')) {
    return 'converted';
  }
  if (val.includes('not') || val.includes('lost') || val.includes('dead') || val.includes('reject')) {
    return 'not_interested';
  }
  return 'new';
}

export function parseEstimatedValue(raw: string | number | undefined | null): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.max(0, Math.min(100000000, Math.round(raw))) : 0;
  }
  const str = String(raw ?? '').trim();
  if (!str) return 0;
  const kMatch = str.match(/([\d.,]+)\s*k\b/i);
  if (kMatch) {
    const base = Number(kMatch[1].replace(/,/g, ''));
    if (Number.isFinite(base)) {
      return Math.max(0, Math.min(100000000, Math.round(base * 1000)));
    }
  }
  const lakhMatch = str.match(/([\d.,]+)\s*(?:l|lac|lakh|lakhs)\b/i);
  if (lakhMatch) {
    const base = Number(lakhMatch[1].replace(/,/g, ''));
    if (Number.isFinite(base)) {
      return Math.max(0, Math.min(100000000, Math.round(base * 100000)));
    }
  }
  const cleaned = str.replace(/[^0-9.]/g, '');
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.max(0, Math.min(100000000, Math.round(parsed)));
}

export function normalizeFollowUpDate(raw: string | undefined | null): string {
  const str = (raw ?? '').trim();
  if (!str) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yyyy = dmy[3];
    const mNum = Number(mm);
    const dNum = Number(dd);
    if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
      return `${yyyy}-${mm}-${dd}`;
    }
  }
  return str.slice(0, 20);
}

export function sanitizeLeadContact(
  input: Partial<LeadContact> & { businessName: string },
  ownerId: string,
  id?: string,
): LeadContact {
  const cleanName = sanitizeText(input.businessName, 140) || 'Untitled Lead';
  return {
    id: id && BLUEPRINT_LIMITS.idPattern.test(id) ? id.slice(0, BLUEPRINT_LIMITS.idMax) : generateSafeId('lead'),
    ownerId,
    businessName: cleanName,
    contactPerson: sanitizeText(input.contactPerson ?? '', 100),
    phone: sanitizeText(input.phone ?? '', 40),
    email: sanitizeText(input.email ?? '', 160),
    area: sanitizeText(input.area ?? '', 140),
    category: sanitizeText(input.category ?? '', 80),
    source: normalizeLeadSource(input.source, 'Referral / Partner'),
    generatedBy: sanitizeText(input.generatedBy ?? '', 100),
    status: normalizeLeadStatus(input.status, 'new'),
    followUpDate: normalizeFollowUpDate(input.followUpDate),
    estimatedValue: parseEstimatedValue(input.estimatedValue),
    website: sanitizeText(input.website ?? '', 300),
    companyAbout: sanitizeText(input.companyAbout ?? '', 600),
    pitchAngle: sanitizeText(input.pitchAngle ?? '', 600),
    notes: sanitizeText(input.notes ?? '', 1000),
  };
}

export function normalizeLeadWhatsappDigits(phone: string): string {
  const first = phone.split(/[\/,;|]/)[0]?.trim() ?? '';
  let digits = first.replace(/[^0-9]/g, '');
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = `91${digits.slice(1)}`;
  } else if (digits.length === 10 && /^[6-9]/.test(digits)) {
    digits = `91${digits}`;
  }
  return digits.length >= 7 ? digits : '';
}

export function buildSafeTelHref(phone: string): string {
  const first = phone.split(/[\/,;|]/)[0]?.trim() ?? '';
  const cleaned = first.replace(/[^0-9+]/g, '');
  return cleaned ? `tel:${cleaned}` : '';
}

/**
 * RFC-4180 aware parser for CSV (comma) or TSV (tab, e.g. Google Sheets / Excel copy-paste).
 */
export function parseDelimitedRows(rawText: string, delimiter: ',' | '\t'): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const text = rawText.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.length > 0));
}

type ColumnKey =
  | 'businessName'
  | 'contactPerson'
  | 'phone'
  | 'email'
  | 'area'
  | 'category'
  | 'source'
  | 'generatedBy'
  | 'status'
  | 'followUpDate'
  | 'estimatedValue'
  | 'website'
  | 'companyAbout'
  | 'pitchAngle'
  | 'notes';

function isLikelyDataCell(rawCell: string): boolean {
  const s = rawCell.trim();
  if (!s) return false;
  // Emails, URLs, or phone-like digit sequences never appear in header cells
  if (/@/.test(s)) return true;
  if (/^https?:\/\//i.test(s)) return true;
  if (s.replace(/[^0-9]/g, '').length >= 6) return true;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return true;
  return false;
}

function matchHeaderColumn(header: string): ColumnKey | null {
  if (isLikelyDataCell(header)) return null;
  const h = header.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!h || h.length > 32 || h.split(' ').length > 4) return null;
  if (/^(business|business name|company|company name|brand|client|client name|shop|cafe|lead|lead name|organization|org|account|name)$/.test(h)) {
    return 'businessName';
  }
  if (/^(generated by|referred by|referrer|source person|lead by|added by|submitted by|owner|sales rep|rep|agent|scout|partner|partner name|shared by)$/.test(h)) {
    return 'generatedBy';
  }
  if (/^(contact|contact name|contact person|person|poc|decision maker|founder|manager)$/.test(h)) {
    return 'contactPerson';
  }
  if (/^(phone|phone number|phone no|mobile|mobile no|mobile number|whatsapp|whatsapp no|tel|telephone|number|contact no|cell)$/.test(h)) {
    return 'phone';
  }
  if (/^(email|e mail|email address|mail|contact email)$/.test(h)) {
    return 'email';
  }
  if (/^(area|city|location|address|locality|place|pincode|pin code|region|area city)$/.test(h)) {
    return 'area';
  }
  if (/^(category|niche|industry|type|sector|vertical|business type)$/.test(h)) {
    return 'category';
  }
  if (/^(source|lead source|channel|origin|medium|platform|via)$/.test(h)) {
    return 'source';
  }
  if (/^(status|stage|state|outcome|disposition|lead status)$/.test(h)) {
    return 'status';
  }
  if (/^(follow up|followup|follow up date|next call|callback|due date|reminder|date)$/.test(h)) {
    return 'followUpDate';
  }
  if (/^(value|est value|estimated value|budget|retainer|amount|deal value|estimate|worth|price)$/.test(h) || h.startsWith('est value')) {
    return 'estimatedValue';
  }
  if (/^(website|web|url|link|instagram|social|website social|profile)$/.test(h)) {
    return 'website';
  }
  if (/^(about|about company|company about|brand info|about brand|overview|summary|bio|background|company details|business details|profile summary)$/.test(h)) {
    return 'companyAbout';
  }
  if (/^(pitch|what to pitch|pitch angle|proposal|services needed|service pitch|angle|offer|recommendation|how to pitch|opportunity)$/.test(h)) {
    return 'pitchAngle';
  }
  if (/^(notes|note|remarks|remark|comments|comment|details|description|brief|info)$/.test(h)) {
    return 'notes';
  }
  return null;
}

export interface ParsedLeadImportResult {
  leads: LeadContact[];
  delimiter: ',' | '\t';
  hasHeaderRow: boolean;
  skippedCount: number;
  truncatedCount: number;
}

export function parseSpreadsheetPasteOrCsv(
  rawText: string,
  options: {
    ownerId: string;
    defaultSource?: LeadContactSource;
    defaultGeneratedBy?: string;
    maxRows?: number;
  },
): ParsedLeadImportResult {
  const defaultSource = options.defaultSource ?? 'Referral / Partner';
  const defaultGeneratedBy = sanitizeText(options.defaultGeneratedBy ?? '', 100);
  const maxRows = Math.max(1, Math.min(LEAD_SHEET_MAX_IMPORT_ROWS, options.maxRows ?? LEAD_SHEET_MAX_IMPORT_ROWS));

  const firstNonEmptyLine = rawText.split(/\r?\n/).find((l) => l.trim().length > 0) ?? '';
  const delimiter: ',' | '\t' = firstNonEmptyLine.includes('\t') ? '\t' : ',';
  const rows = parseDelimitedRows(rawText, delimiter);

  if (rows.length === 0) {
    return { leads: [], delimiter, hasHeaderRow: false, skippedCount: 0, truncatedCount: 0 };
  }

  const firstRowHasDataCell = rows[0].some(isLikelyDataCell);
  const headerMatches = rows[0].map(matchHeaderColumn);
  const matchedHeaderCount = headerMatches.filter(Boolean).length;
  const hasHeaderRow =
    !firstRowHasDataCell &&
    (matchedHeaderCount >= 2 || (rows[0].length === 1 && matchedHeaderCount === 1));

  const dataRows = hasHeaderRow ? rows.slice(1) : rows;
  const positionalFallback: ColumnKey[] = [
    'businessName',
    'contactPerson',
    'phone',
    'email',
    'area',
    'generatedBy',
    'source',
    'notes',
  ];

  const colMap: (ColumnKey | null)[] = hasHeaderRow ? headerMatches : positionalFallback;
  const leads: LeadContact[] = [];
  let skippedCount = 0;
  let truncatedCount = 0;

  for (const r of dataRows) {
    if (leads.length >= maxRows) {
      truncatedCount += 1;
      continue;
    }

    const draft: Partial<Record<ColumnKey, string>> = {};
    for (let i = 0; i < r.length; i++) {
      const key = colMap[i];
      if (!key) continue;
      if (!draft[key] && r[i]) {
        draft[key] = r[i];
      }
    }

    const fallbackBusiness = draft.businessName || draft.contactPerson || draft.phone || '';
    if (!fallbackBusiness.trim()) {
      skippedCount += 1;
      continue;
    }

    leads.push(
      sanitizeLeadContact(
        {
          businessName: fallbackBusiness,
          contactPerson: draft.contactPerson ?? '',
          phone: draft.phone ?? '',
          email: draft.email ?? '',
          area: draft.area ?? '',
          category: draft.category ?? '',
          source: normalizeLeadSource(draft.source, defaultSource),
          generatedBy: draft.generatedBy || defaultGeneratedBy,
          status: normalizeLeadStatus(draft.status, 'new'),
          followUpDate: draft.followUpDate ?? '',
          estimatedValue: parseEstimatedValue(draft.estimatedValue),
          website: draft.website ?? '',
          companyAbout: draft.companyAbout ?? '',
          pitchAngle: draft.pitchAngle ?? '',
          notes: draft.notes ?? '',
        },
        options.ownerId,
      ),
    );
  }

  return {
    leads,
    delimiter,
    hasHeaderRow,
    skippedCount,
    truncatedCount,
  };
}

export interface LeadSheetStats {
  total: number;
  withPhone: number;
  followUpsDue: number;
  qualifiedOrConverted: number;
  totalEstimatedValue: number;
  generators: { name: string; count: number }[];
}

export function computeLeadSheetStats(leads: LeadContact[], todayIso: string): LeadSheetStats {
  let withPhone = 0;
  let followUpsDue = 0;
  let qualifiedOrConverted = 0;
  let totalEstimatedValue = 0;
  const genCounts = new Map<string, number>();

  for (const lead of leads) {
    if (lead.phone.trim()) withPhone += 1;
    if (
      lead.followUpDate &&
      lead.followUpDate <= todayIso &&
      lead.status !== 'converted' &&
      lead.status !== 'not_interested'
    ) {
      followUpsDue += 1;
    }
    if (lead.status === 'qualified' || lead.status === 'converted') {
      qualifiedOrConverted += 1;
    }
    if (lead.status !== 'not_interested') {
      totalEstimatedValue += Math.max(0, lead.estimatedValue || 0);
    }
    const gen = lead.generatedBy.trim();
    if (gen) {
      genCounts.set(gen, (genCounts.get(gen) ?? 0) + 1);
    }
  }

  const generators = Array.from(genCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return {
    total: leads.length,
    withPhone,
    followUpsDue,
    qualifiedOrConverted,
    totalEstimatedValue,
    generators,
  };
}

export function buildLeadSheetCsv(leads: LeadContact[], currency: CurrencyCode): string {
  const headers = [
    'Row #',
    'Business / Lead Name',
    'Contact Person',
    'Phone',
    'Email',
    'Area / City',
    'Category',
    'Source',
    'Generated By',
    'Status',
    'Follow-Up Date',
    `Est. Value (${currency})`,
    'Website / Social',
    'About Company / Brand',
    'What to Pitch',
    'Notes',
  ];

  const rows: (string | number | boolean)[][] = leads.map((lead, idx) => [
    idx + 1,
    lead.businessName,
    lead.contactPerson,
    lead.phone,
    lead.email,
    lead.area,
    lead.category,
    lead.source,
    lead.generatedBy,
    lead.status,
    lead.followUpDate,
    lead.estimatedValue,
    lead.website,
    lead.companyAbout ?? '',
    lead.pitchAngle ?? '',
    lead.notes,
  ]);

  return toCsv(headers, rows);
}

export function buildDealFromLeadContact(
  lead: LeadContact,
  ownerId: string,
  dealId: string,
  defaultRetainer: number,
  expectedCloseDate?: string,
  uniqueCode?: string,
): Deal {
  const closeDate =
    expectedCloseDate ?? new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
  const noteParts = [
    `Source: ${lead.source}`,
    lead.generatedBy ? `Generated By: ${lead.generatedBy}` : '',
    lead.phone ? `Phone: ${lead.phone}` : '',
    lead.area ? `Area: ${lead.area}` : '',
    lead.category ? `Category: ${lead.category}` : '',
    lead.website ? `Website: ${lead.website}` : '',
    lead.companyAbout ? `About Brand: ${lead.companyAbout}` : '',
    lead.pitchAngle ? `Pitch: ${lead.pitchAngle}` : '',
    lead.notes ? `Notes: ${lead.notes}` : '',
  ].filter(Boolean);

  return {
    id: dealId,
    ownerId,
    uniqueCode: uniqueCode || generateUniqueRecordCode('PL'),
    title: sanitizeText(
      `${lead.businessName} — ${lead.category || 'Growth'} Retainer`,
      140,
    ),
    companyName: sanitizeText(lead.businessName, BLUEPRINT_LIMITS.nameMax),
    contactName: sanitizeText(
      lead.contactPerson || (lead.phone ? `Lead (${lead.phone})` : 'Business Contact'),
      100,
    ),
    contactEmail: sanitizeText(lead.email, BLUEPRINT_LIMITS.emailMax),
    stage: 'lead',
    value: lead.estimatedValue > 0 ? lead.estimatedValue : defaultRetainer,
    probability: 20,
    expectedCloseDate: closeDate,
    serviceLines: ['Paid Social', 'Creative Studio'],
    notes: sanitizeText(noteParts.join(' | '), BLUEPRINT_LIMITS.notesMax),
  };
}
