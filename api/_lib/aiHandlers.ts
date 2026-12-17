import { GoogleGenAI, Type } from '@google/genai';
import { getOwnerPushProviderStatus } from './ownerPush.ts';

export const AI_MODEL = 'gemini-4-hydrogen';

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX_REQUESTS = 25;
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(clientKey: string): HandlerResult | null {
  const ip = clientKey || 'unknown';
  const now = Date.now();
  const timestamps = (rateBuckets.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    return {
      status: 429,
      body: {
        error: 'Too many AI Copilot requests. Please wait a few minutes before trying again.',
      },
    };
  }
  timestamps.push(now);
  rateBuckets.set(ip, timestamps);
  return null;
}

function getGenAIClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeText(value: unknown, maxLen = 800): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeNumber(value: unknown, fallback = 0, min = 0, max = 10_000_000): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeStringArray(value: unknown, maxItems = 12, maxLen = 120): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => sanitizeText(item, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function extractAiErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message.slice(0, 260);
  }
  return 'Upstream AI generation failed.';
}

export function getHealthResult(): HandlerResult {
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const geminiConfigured = Boolean(geminiKey && geminiKey !== 'MY_GEMINI_API_KEY');
  const adminUsername = (process.env.ADMIN_USERNAME || '').trim();
  const adminPassword = (process.env.ADMIN_PASSWORD || '').trim();
  const adminConfigured = Boolean(adminUsername && adminPassword);
  const pushStatus = getOwnerPushProviderStatus();
  const notificationsConfigured = Boolean(
    pushStatus.smsConfigured || pushStatus.whatsappConfigured || pushStatus.webhookConfigured,
  );
  const runtime =
    process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV) ? 'vercel' : 'local';

  return {
    status: 200,
    body: {
      serverOk: true,
      ok: true,
      runtime,
      timestamp: new Date().toISOString(),
      geminiConfigured,
      adminConfigured,
      notificationsConfigured,
      service: 'desi-muchads-erp',
    },
  };
}

export async function handleProposalRequest(
  rawBody: unknown,
  clientIp: string,
): Promise<HandlerResult> {
  const rateError = checkRateLimit(clientIp);
  if (rateError) return rateError;

  const ai = getGenAIClient();
  if (!ai) {
    return {
      status: 503,
      body: {
        error:
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in your environment variables to enable AI Copilot.',
      },
    };
  }

  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const agencyName = sanitizeText(body.agencyName, 120) || 'My Marketing Agency';
  const companyName = sanitizeText(body.companyName, 140);
  const dealTitle = sanitizeText(body.dealTitle, 180);
  const contactName = sanitizeText(body.contactName, 120);
  const monthlyBudget = sanitizeNumber(body.monthlyBudget, 15000, 500, 1_000_000);
  const serviceLines = sanitizeStringArray(body.serviceLines, 10, 80);
  const notes = sanitizeText(body.notes, 1000);
  const tone = sanitizeText(body.tone, 60) || 'executive and crisp';

  if (!companyName || !dealTitle) {
    return {
      status: 400,
      body: { error: 'Company name and engagement title are required.' },
    };
  }

  try {
    const prompt = [
      `You are a senior Managing Partner at ${agencyName}, a full-service performance marketing and creative agency.`,
      `Draft a concise, high-converting Agency Proposal & Scope of Work (SOW) for:`,
      `- Prospect Company: ${companyName}`,
      `- Contact: ${contactName || 'Marketing Leadership'}`,
      `- Engagement Title: ${dealTitle}`,
      `- Target Monthly Retainer: $${monthlyBudget.toLocaleString()}`,
      `- Service Lines: ${serviceLines.length > 0 ? serviceLines.join(', ') : 'Paid Media, Creative Studio, Analytics'}`,
      `- Discovery Notes: ${notes || 'Full-funnel growth retainer focused on measurable ROAS and pipeline acceleration.'}`,
      `- Tone: ${tone}`,
      `Return strict JSON matching the schema. Include 4 to 6 crisp SOW line items with monthly deliverables and realistic setup fee.`,
    ].join('\n');

    const response = await ai.models.generateContent({
      model: AI_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            executiveSummary: { type: Type.STRING },
            lineItems: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            suggestedRetainer: { type: Type.NUMBER },
            suggestedSetupFee: { type: Type.NUMBER },
            timelineNotes: { type: Type.STRING },
          },
          required: [
            'title',
            'executiveSummary',
            'lineItems',
            'suggestedRetainer',
            'suggestedSetupFee',
            'timelineNotes',
          ],
        },
      },
    });

    const raw = response.text?.trim();
    if (!raw) {
      return { status: 502, body: { error: 'Gemini returned an empty proposal response.' } };
    }

    const parsed = JSON.parse(raw);
    return { status: 200, body: { proposal: parsed, model: AI_MODEL } };
  } catch (error) {
    return { status: 502, body: { error: extractAiErrorMessage(error) } };
  }
}

export async function handleReportRequest(
  rawBody: unknown,
  clientIp: string,
): Promise<HandlerResult> {
  const rateError = checkRateLimit(clientIp);
  if (rateError) return rateError;

  const ai = getGenAIClient();
  if (!ai) {
    return {
      status: 503,
      body: {
        error:
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in your environment variables to enable AI Copilot.',
      },
    };
  }

  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const agencyName = sanitizeText(body.agencyName, 120) || 'My Marketing Agency';
  const clientName = sanitizeText(body.clientName, 140);
  const contactName = sanitizeText(body.contactName, 120);
  const industry = sanitizeText(body.industry, 100);
  const monthLabel = sanitizeText(body.monthLabel, 60) || 'Current Month';
  const adSpend = sanitizeNumber(body.adSpend, 0);
  const attributedRevenue = sanitizeNumber(body.attributedRevenue, 0);
  const blendedRoas = sanitizeNumber(body.blendedRoas, 0, 0, 500);
  const retainerHoursUsed = sanitizeNumber(body.retainerHoursUsed, 0, 0, 10_000);
  const retainerHoursCap = sanitizeNumber(body.retainerHoursCap, 0, 0, 10_000);
  const activeCampaigns = sanitizeStringArray(body.activeCampaigns, 10, 160);
  const shippedDeliverables = sanitizeStringArray(body.shippedDeliverables, 10, 160);
  const notes = sanitizeText(body.notes, 800);

  if (!clientName) {
    return { status: 400, body: { error: 'Client name is required.' } };
  }

  try {
    const prompt = [
      `You are an Account Director at ${agencyName} writing a clear, executive monthly performance report for ${clientName} (${industry || 'Growth Brand'}).`,
      `Recipient: ${contactName || 'Client Executive Team'}`,
      `Reporting Period: ${monthLabel}`,
      `Live ERP Telemetry:`,
      `- Managed Ad Spend: $${adSpend.toLocaleString()}`,
      `- Attributed Revenue: $${attributedRevenue.toLocaleString()}`,
      `- Blended ROAS: ${blendedRoas.toFixed(2)}x`,
      `- Retainer Hours Used: ${retainerHoursUsed}h / ${retainerHoursCap}h`,
      `- Active Campaigns: ${activeCampaigns.length > 0 ? activeCampaigns.join(' | ') : 'None logged'}`,
      `- Deliverables & Milestones: ${shippedDeliverables.length > 0 ? shippedDeliverables.join(' | ') : 'Ongoing sprint deliverables'}`,
      `- Account Context: ${notes || 'Keep recommendations actionable and tied to revenue efficiency.'}`,
      `Return strict JSON matching the schema with a ready-to-send emailBody, 3 concise wins, 2 watchouts, and 3 next-month priorities.`,
    ].join('\n');

    const response = await ai.models.generateContent({
      model: AI_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            subjectLine: { type: Type.STRING },
            executiveSummary: { type: Type.STRING },
            wins: { type: Type.ARRAY, items: { type: Type.STRING } },
            watchouts: { type: Type.ARRAY, items: { type: Type.STRING } },
            nextMonthPriorities: { type: Type.ARRAY, items: { type: Type.STRING } },
            emailBody: { type: Type.STRING },
          },
          required: [
            'subjectLine',
            'executiveSummary',
            'wins',
            'watchouts',
            'nextMonthPriorities',
            'emailBody',
          ],
        },
      },
    });

    const raw = response.text?.trim();
    if (!raw) {
      return { status: 502, body: { error: 'Gemini returned an empty client report.' } };
    }

    const parsed = JSON.parse(raw);
    return { status: 200, body: { report: parsed, model: AI_MODEL } };
  } catch (error) {
    return { status: 502, body: { error: extractAiErrorMessage(error) } };
  }
}

export async function handleCreativeRequest(
  rawBody: unknown,
  clientIp: string,
): Promise<HandlerResult> {
  const rateError = checkRateLimit(clientIp);
  if (rateError) return rateError;

  const ai = getGenAIClient();
  if (!ai) {
    return {
      status: 503,
      body: {
        error:
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in your environment variables to enable AI Copilot.',
      },
    };
  }

  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const mode = sanitizeText(body.mode, 40) || 'creative_brief';
  const clientName = sanitizeText(body.clientName, 140) || 'Agency Account';
  const channel = sanitizeText(body.channel, 60) || 'Meta Ads';
  const objective = sanitizeText(body.objective, 300);
  const audience = sanitizeText(body.audience, 300);
  const offerDetails = sanitizeText(body.offerDetails, 1000);

  if (!objective) {
    return {
      status: 400,
      body: { error: 'Campaign objective or playbook topic is required.' },
    };
  }

  const modeLabel =
    mode === 'ad_hooks'
      ? 'Performance Ad Hook & Copy Matrix (5 scroll-stopping hooks + primary copy + CTA)'
      : mode === 'sop_playbook'
        ? 'Standard Operating Procedure (SOP) & Agency Playbook'
        : 'Performance Creative Production Brief';

  try {
    const prompt = [
      `You are a Creative Director & Growth Strategist building a ${modeLabel}.`,
      `- Brand / Account: ${clientName}`,
      `- Primary Channel: ${channel}`,
      `- Objective / Topic: ${objective}`,
      `- Target Audience: ${audience || 'Core ICP buyers'}`,
      `- Offer / Context: ${offerDetails || 'High-converting direct-response creative angle.'}`,
      `Return strict JSON matching the schema. Make bodyMarkdown clear, structured, and immediately actionable (plain structured text with section headings and numbered steps). Include 3-5 strong hooks or key takeaways in hooks[].`,
    ].join('\n');

    const response = await ai.models.generateContent({
      model: AI_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            deliverableType: { type: Type.STRING },
            category: { type: Type.STRING },
            bodyMarkdown: { type: Type.STRING },
            hooks: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['title', 'summary', 'deliverableType', 'category', 'bodyMarkdown', 'hooks'],
        },
      },
    });

    const raw = response.text?.trim();
    if (!raw) {
      return { status: 502, body: { error: 'Gemini returned an empty studio output.' } };
    }

    const parsed = JSON.parse(raw);
    return { status: 200, body: { output: parsed, model: AI_MODEL } };
  } catch (error) {
    return { status: 502, body: { error: extractAiErrorMessage(error) } };
  }
}

export interface ServerlessRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

export interface ServerlessResponse {
  status: (code: number) => ServerlessResponse;
  json: (payload: Record<string, unknown>) => void;
  setHeader?: (name: string, value: string) => void;
}

export function extractClientIp(req: ServerlessRequest): string {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    return forwarded[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}
