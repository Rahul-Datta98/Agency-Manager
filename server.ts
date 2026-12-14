import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const AI_MODEL = 'gemini-4-hydrogen';
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Simple per-IP in-memory sliding-window rate limiter for AI endpoints
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX_REQUESTS = 25;
const rateBuckets = new Map<string, number[]>();

function aiRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const timestamps = (rateBuckets.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    res.status(429).json({
      error: 'Too many AI Copilot requests. Please wait a few minutes before trying again.',
    });
    return;
  }
  timestamps.push(now);
  rateBuckets.set(ip, timestamps);
  next();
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

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    const aiConfigured = Boolean(
      process.env.GEMINI_API_KEY?.trim() &&
        process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY',
    );
    res.json({
      ok: true,
      service: 'meridian-studio-erp',
      model: AI_MODEL,
      aiConfigured,
    });
  });

  // 1. AI Proposal & SOW Writer
  app.post('/api/ai/proposal', aiRateLimiter, async (req, res) => {
    const ai = getGenAIClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in AI Studio Secrets to enable AI Copilot.',
      });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const agencyName = sanitizeText(body.agencyName, 120) || 'Meridian Growth Partners';
    const companyName = sanitizeText(body.companyName, 140);
    const dealTitle = sanitizeText(body.dealTitle, 180);
    const contactName = sanitizeText(body.contactName, 120);
    const monthlyBudget = sanitizeNumber(body.monthlyBudget, 15000, 500, 1_000_000);
    const serviceLines = sanitizeStringArray(body.serviceLines, 10, 80);
    const notes = sanitizeText(body.notes, 1000);
    const tone = sanitizeText(body.tone, 60) || 'executive and crisp';

    if (!companyName || !dealTitle) {
      res.status(400).json({ error: 'Company name and engagement title are required.' });
      return;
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
        res.status(502).json({ error: 'Gemini returned an empty proposal response.' });
        return;
      }

      const parsed = JSON.parse(raw);
      res.json({ proposal: parsed, model: AI_MODEL });
    } catch (error) {
      res.status(502).json({ error: extractAiErrorMessage(error) });
    }
  });

  // 2. Executive Monthly Client Report Generator
  app.post('/api/ai/report', aiRateLimiter, async (req, res) => {
    const ai = getGenAIClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in AI Studio Secrets to enable AI Copilot.',
      });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const agencyName = sanitizeText(body.agencyName, 120) || 'Meridian Growth Partners';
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
      res.status(400).json({ error: 'Client name is required.' });
      return;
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
        res.status(502).json({ error: 'Gemini returned an empty client report.' });
        return;
      }

      const parsed = JSON.parse(raw);
      res.json({ report: parsed, model: AI_MODEL });
    } catch (error) {
      res.status(502).json({ error: extractAiErrorMessage(error) });
    }
  });

  // 3. Creative Brief, Ad Hooks & SOP Playbook Studio
  app.post('/api/ai/creative', aiRateLimiter, async (req, res) => {
    const ai = getGenAIClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in AI Studio Secrets to enable AI Copilot.',
      });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const mode = sanitizeText(body.mode, 40) || 'creative_brief';
    const clientName = sanitizeText(body.clientName, 140) || 'Agency Account';
    const channel = sanitizeText(body.channel, 60) || 'Meta Ads';
    const objective = sanitizeText(body.objective, 300);
    const audience = sanitizeText(body.audience, 300);
    const offerDetails = sanitizeText(body.offerDetails, 1000);

    if (!objective) {
      res.status(400).json({ error: 'Campaign objective or playbook topic is required.' });
      return;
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
        res.status(502).json({ error: 'Gemini returned an empty studio output.' });
        return;
      }

      const parsed = JSON.parse(raw);
      res.json({ output: parsed, model: AI_MODEL });
    } catch (error) {
      res.status(502).json({ error: extractAiErrorMessage(error) });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian Studio ERP listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Meridian Studio ERP server:', err);
  process.exit(1);
});
