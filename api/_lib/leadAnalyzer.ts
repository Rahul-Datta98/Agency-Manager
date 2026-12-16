import { GoogleGenAI } from '@google/genai';
import { checkGeneralApiRateLimit } from './securityAuth.ts';

export const LEAD_ANALYZER_MODEL = 'gemini-4-hydrogen';
export const MAX_DOCUMENT_BASE64_BYTES = 10 * 1024 * 1024; // ~10 MB base64 string (~7.5 MB binary)
export const MAX_TEXT_CONTENT_CHARS = 150_000;
export const MAX_AI_EXTRACTED_LEADS = 150;

export interface AnalyzedLeadItem {
  businessName: string;
  contactPerson: string;
  phone: string;
  email: string;
  area: string;
  category: string;
  website: string;
  companyAbout: string;
  pitchAngle: string;
  estimatedValue: number;
  source: string;
  notes: string;
}

export interface LeadAnalyzeRequestBody {
  fileName?: string;
  mimeType?: string;
  fileBase64?: string;
  textContent?: string;
  agencyName?: string;
  defaultSource?: string;
}

export interface LeadAnalyzeResult {
  status: number;
  body: Record<string, unknown>;
}

const LEAD_EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    documentSummary: {
      type: 'string',
      description: 'Short 1-line summary of the uploaded document contents.',
    },
    leads: {
      type: 'array',
      description: 'Every single lead / business / brand / contact found across the entire document.',
      items: {
        type: 'object',
        properties: {
          businessName: { type: 'string' },
          contactPerson: { type: 'string' },
          phone: { type: 'string' },
          email: { type: 'string' },
          area: { type: 'string' },
          category: { type: 'string' },
          website: { type: 'string' },
          companyAbout: {
            type: 'string',
            description: 'Concise details about what the company or brand does, size, or positioning.',
          },
          pitchAngle: {
            type: 'string',
            description: 'Tailored agency pitch: exact marketing, social, ads, or web services Desi Muchads can pitch this brand.',
          },
          estimatedValue: { type: 'number' },
          source: { type: 'string' },
          notes: { type: 'string' },
        },
        required: [
          'businessName',
          'contactPerson',
          'phone',
          'email',
          'area',
          'category',
          'website',
          'companyAbout',
          'pitchAngle',
          'estimatedValue',
          'source',
          'notes',
        ],
      },
    },
  },
  required: ['documentSummary', 'leads'],
};

const SUPPORTED_INLINE_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val === 'number' && Number.isFinite(val)) return String(val).slice(0, maxLen);
  if (typeof val !== 'string') return '';
  return val
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function normalizeAnalyzedLeadItem(
  raw: Record<string, unknown>,
  fallbackSource = 'Referral / Partner',
): AnalyzedLeadItem | null {
  const businessName =
    cleanStr(raw.businessName, 140) ||
    cleanStr(raw.companyName, 140) ||
    cleanStr(raw.brand, 140) ||
    cleanStr(raw.contactPerson, 140) ||
    cleanStr(raw.phone, 40) ||
    cleanStr(raw.email, 140);

  if (!businessName) return null;

  const estRaw = typeof raw.estimatedValue === 'number' ? raw.estimatedValue : Number(raw.estimatedValue);
  const estimatedValue =
    Number.isFinite(estRaw) && estRaw >= 0
      ? Math.min(100_000_000, Math.round(estRaw))
      : 0;

  return {
    businessName,
    contactPerson: cleanStr(raw.contactPerson, 100),
    phone: cleanStr(raw.phone, 40),
    email: cleanStr(raw.email, 160),
    area: cleanStr(raw.area, 140),
    category: cleanStr(raw.category, 80),
    website: cleanStr(raw.website, 300),
    companyAbout: cleanStr(raw.companyAbout, 600),
    pitchAngle: cleanStr(raw.pitchAngle, 600),
    estimatedValue,
    source: cleanStr(raw.source, 60) || fallbackSource,
    notes: cleanStr(raw.notes, 1000),
  };
}

export function normalizeAnalyzedLeadList(
  payloadText: string,
  fallbackSource = 'Referral / Partner',
): { documentSummary: string; leads: AnalyzedLeadItem[] } {
  const trimmed = (payloadText || '').trim();
  if (!trimmed) {
    return { documentSummary: '', leads: [] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    // Attempt extracting JSON block if wrapped in markdown fences
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) {
      throw new Error('Analyzer returned non-JSON output.');
    }
    parsed = JSON.parse(match[0]);
  }

  const obj = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
  const rawLeads = Array.isArray(obj.leads) ? obj.leads : [];
  const leads: AnalyzedLeadItem[] = [];

  for (const item of rawLeads) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const normalized = normalizeAnalyzedLeadItem(item as Record<string, unknown>, fallbackSource);
    if (normalized) {
      leads.push(normalized);
    }
    if (leads.length >= MAX_AI_EXTRACTED_LEADS) break;
  }

  return {
    documentSummary: cleanStr(obj.documentSummary, 240),
    leads,
  };
}

function buildLeadAnalyzerPrompt(params: {
  fileName: string;
  agencyName: string;
  defaultSource: string;
  textContent?: string;
}): string {
  const { fileName, agencyName, defaultSource, textContent } = params;
  return [
    `You are an expert B2B & local-brand sales researcher for ${agencyName}, a creative marketing and growth agency.`,
    `Analyze the ENTIRE uploaded lead document ("${fileName}") thoroughly from the first line/page to the very last line/page. Do NOT skip rows or summarize a sample — extract EVERY lead, company, brand, store, cafe, clinic, or contact present.`,
    `For EACH lead:`,
    `1. Copy exact details faithfully: businessName, contactPerson, phone (keep full country/local digits accurately), email (exact address), area (neighborhood/locality/city/address), category (industry/niche), website/social URL.`,
    `2. Populate "companyAbout": summarize everything the document says about the company or brand (offerings, vibe, scale, branches, audience). If the document gives minimal context, synthesize a clear 1-sentence brand summary from the name, category, and area.`,
    `3. Populate "pitchAngle": write a sharp, actionable pitch for what ${agencyName} could pitch this brand (e.g., Reels & UGC content, local Meta/Google Ads, WhatsApp retention, website/branding refresh, performance campaigns) based on their company details/gaps in the document.`,
    `4. Keep estimatedValue as a number (0 if unspecified), source (default "${defaultSource}"), and any extra context from the document in "notes".`,
    textContent ? `\n--- FULL DOCUMENT TEXT ---\n${textContent}\n--- END DOCUMENT TEXT ---` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function handleLeadAnalyzeRequest(
  rawBody: unknown,
  clientIp: string,
  injectedAi?: GoogleGenAI,
): Promise<LeadAnalyzeResult> {
  const rate = checkGeneralApiRateLimit(`analyze:${clientIp || 'unknown'}`);
  if (!rate.allowed) {
    return {
      status: 429,
      body: {
        error: `Too many document analysis requests. Please wait ${rate.retryAfterSec}s before retrying.`,
      },
    };
  }

  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as LeadAnalyzeRequestBody;
  const fileName = cleanStr(body.fileName || 'lead-document', 180);
  const mimeType = cleanStr(body.mimeType || '', 100).toLowerCase();
  const agencyName = cleanStr(body.agencyName || 'Desi Muchads', 120);
  const defaultSource = cleanStr(body.defaultSource || 'Referral / Partner', 60);

  const fileBase64 = typeof body.fileBase64 === 'string'
    ? body.fileBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '')
    : '';
  const textContent = typeof body.textContent === 'string'
    ? body.textContent.slice(0, MAX_TEXT_CONTENT_CHARS).trim()
    : '';

  if (!fileBase64 && !textContent) {
    return {
      status: 400,
      body: { error: 'Provide either document fileBase64 or extracted textContent to analyze.' },
    };
  }

  if (fileBase64.length > MAX_DOCUMENT_BASE64_BYTES) {
    return {
      status: 413,
      body: {
        error: 'Uploaded document exceeds the 7.5 MB AI analysis payload limit. Split large PDFs or export as CSV/XLSX.',
      },
    };
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey && !injectedAi) {
    return {
      status: 503,
      body: {
        error: 'GEMINI_API_KEY is not configured on the server; fell back to local parser.',
      },
    };
  }

  const ai =
    injectedAi ||
    new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

  const prompt = buildLeadAnalyzerPrompt({
    fileName,
    agencyName,
    defaultSource,
    textContent: textContent || undefined,
  });

  const inputParts: Record<string, unknown>[] = [];
  if (fileBase64 && SUPPORTED_INLINE_MIMES.has(mimeType)) {
    const normalizedMime = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
    inputParts.push({
      type: normalizedMime === 'application/pdf' ? 'document' : 'image',
      mime_type: normalizedMime,
      data: fileBase64,
    });
  }
  inputParts.push({ type: 'text', text: prompt });

  try {
    const interaction = await ai.interactions.create({
      model: LEAD_ANALYZER_MODEL,
      store: false,
      input: inputParts as unknown as string,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: LEAD_EXTRACTION_SCHEMA,
      } as unknown as Record<string, unknown>,
    });

    const rawText = (interaction as { output_text?: string }).output_text?.trim() || '';
    const normalized = normalizeAnalyzedLeadList(rawText, defaultSource);

    return {
      status: 200,
      body: {
        model: LEAD_ANALYZER_MODEL,
        fileName,
        documentSummary: normalized.documentSummary,
        leads: normalized.leads,
        totalExtracted: normalized.leads.length,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Document analysis failed.';
    return {
      status: 502,
      body: {
        error: `AI document analyzer could not parse "${fileName}": ${msg.slice(0, 180)}`,
      },
    };
  }
}
