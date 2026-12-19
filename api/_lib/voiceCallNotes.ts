import { GoogleGenAI } from '@google/genai';
import { checkRateLimit, type HandlerResult } from './aiHandlers.ts';

// gemini-helium with thinking_level: "minimal" gives ultra-fast multimodal audio
// understanding across Hinglish, Hindi, Bengali, and English in a single round-trip.
export const FAST_VOICE_MODEL = 'gemini-helium';

const MAX_AUDIO_BASE64_CHARS = 5_200_000; // ~3.8 MB raw audio (~2-3 min compressed webm/mp4)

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

function sanitizeStringArray(value: unknown, maxItems = 6, maxLen = 200): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => sanitizeText(item, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function normalizeAudioMime(rawMime: unknown): string {
  const base = String(rawMime || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
  if (base === 'audio/x-wav') return 'audio/wav';
  if (base === 'audio/mp3') return 'audio/mpeg';
  if (
    base === 'audio/webm' ||
    base === 'audio/mp4' ||
    base === 'audio/ogg' ||
    base === 'audio/wav' ||
    base === 'audio/mpeg' ||
    base === 'audio/aac'
  ) {
    return base;
  }
  return 'audio/webm';
}

const VALID_OUTCOMES = new Set([
  'connected',
  'interested',
  'callback',
  'proposal_sent',
  'objection',
  'no_answer',
  'won',
  'lost',
]);

const VALID_LANGUAGES = new Set(['auto', 'hinglish', 'hindi', 'bengali', 'english']);

function extractJsonObject(interaction: unknown): Record<string, unknown> {
  const rec = (interaction && typeof interaction === 'object' ? interaction : {}) as {
    output_text?: string;
    outputs?: Array<{ text?: string }>;
  };
  const fallback = Array.isArray(rec.outputs)
    ? rec.outputs.map((item) => item?.text || '').join('').trim()
    : '';
  const raw = (rec.output_text || fallback || '').trim();
  if (!raw) {
    throw new Error('AI returned an empty response.');
  }
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) {
      throw new Error('AI returned invalid JSON.');
    }
    return JSON.parse(match[0]) as Record<string, unknown>;
  }
}

function extractErrorMsg(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message.slice(0, 260);
  }
  return 'AI voice processing failed.';
}

const VOICE_NOTE_SCHEMA = {
  type: 'object',
  properties: {
    summaryText: { type: 'string' },
    detectedLanguage: { type: 'string', enum: ['hinglish', 'hindi', 'bengali', 'english'] },
    suggestedOutcome: {
      type: 'string',
      enum: [
        'connected',
        'interested',
        'callback',
        'proposal_sent',
        'objection',
        'no_answer',
        'won',
        'lost',
      ],
    },
    clientObjection: { type: 'string' },
    nextAction: { type: 'string' },
    nextCallTalkTrack: { type: 'string' },
  },
  required: [
    'summaryText',
    'detectedLanguage',
    'suggestedOutcome',
    'clientObjection',
    'nextAction',
    'nextCallTalkTrack',
  ],
};

const CALL_STUDY_SCHEMA = {
  type: 'object',
  properties: {
    overallSummary: { type: 'string' },
    clientPreferences: { type: 'array', items: { type: 'string' } },
    objectionsToHandle: { type: 'array', items: { type: 'string' } },
    whatToSayNext: { type: 'string' },
    suggestedQuestions: { type: 'array', items: { type: 'string' } },
    suggestedWhatsapp: { type: 'string' },
  },
  required: [
    'overallSummary',
    'clientPreferences',
    'objectionsToHandle',
    'whatToSayNext',
    'suggestedQuestions',
    'suggestedWhatsapp',
  ],
};

export async function handleVoiceCallNoteRequest(
  rawBody: unknown,
  clientIp: string,
  injectedAi?: GoogleGenAI,
): Promise<HandlerResult> {
  const rateError = checkRateLimit(`voice:${clientIp || 'unknown'}`);
  if (rateError) return rateError;

  const ai = injectedAi || getGenAIClient();
  if (!ai) {
    return {
      status: 503,
      body: {
        error:
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI voice notes.',
      },
    };
  }

  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const audioBase64Raw = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
  const cleanedBase64 = audioBase64Raw.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const rawText = sanitizeText(body.rawText, 1200);
  const businessName = sanitizeText(body.businessName, 140) || 'this client';
  const contactName = sanitizeText(body.contactName, 100);
  const requestedLangRaw = sanitizeText(body.spokenLanguage, 24).toLowerCase();
  const spokenLanguage = VALID_LANGUAGES.has(requestedLangRaw) ? requestedLangRaw : 'auto';
  const mimeType = normalizeAudioMime(body.mimeType);

  if (!cleanedBase64 && !rawText) {
    return {
      status: 400,
      body: { error: 'Record a voice note or enter rough text to convert.' },
    };
  }

  if (cleanedBase64.length > MAX_AUDIO_BASE64_CHARS) {
    return {
      status: 413,
      body: { error: 'Voice recording is too long. Please keep each voice update under 2 minutes.' },
    };
  }

  const languageHint =
    spokenLanguage === 'auto'
      ? 'The speaker may speak Hinglish, Hindi, Bengali, English, or mix them together.'
      : `The speaker selected language: ${spokenLanguage}.`;

  const instructions = [
    'You convert fast sales call voice notes into clean, everyday plain-English CRM notes.',
    'STRICT OUTPUT RULES:',
    '- Always write ALL output fields ONLY in simple, clear English alphabet words (like texting a teammate in person).',
    '- NEVER output Devanagari script, Bengali script, or raw word-for-word regional transcripts.',
    '- Understand slang, filler words, mixed Hinglish ("kal call karna", "budget thoda tight hai"), Hindi, Bengali ("pore phone korben", "budget ektu kom", "kaaj ta bhalo legeche"), and English accurately.',
    '- Keep summaryText concise (1-3 easy sentences) capturing EXACTLY what the client told us, requirements, pricing/budget, dates, and mood.',
    '- Put any hesitation/concern into clientObjection (empty string if none).',
    '- Put a short action label in nextAction (max 80 chars, e.g., "Send 20k reels quote and call Tuesday").',
    '- Put a practical 1-2 sentence tip on what to say on the next call in nextCallTalkTrack.',
    '- Choose the best suggestedOutcome from: connected, interested, callback, proposal_sent, objection, no_answer, won, lost.',
  ].join('\n');

  const promptText = [
    `Client / Business: ${businessName}${contactName ? ` (Contact: ${contactName})` : ''}`,
    languageHint,
    rawText ? `Rough typed note to clean up & translate to plain English:\n${rawText}` : '',
    cleanedBase64
      ? 'Listen to the attached voice note carefully and return the structured plain-English call update JSON immediately.'
      : 'Convert the note above into the structured plain-English call update JSON immediately.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const contentBlocks: Array<Record<string, unknown>> = [];
  if (cleanedBase64) {
    contentBlocks.push({
      type: 'audio',
      mime_type: mimeType,
      data: cleanedBase64,
    });
  }
  contentBlocks.push({
    type: 'text',
    text: promptText,
  });

  try {
    const interaction = await ai.interactions.create({
      model: FAST_VOICE_MODEL,
      system_instruction: instructions,
      input: contentBlocks as unknown as string,
      generation_config: { thinking_level: 'minimal' } as unknown as Record<string, unknown>,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: VOICE_NOTE_SCHEMA,
      } as unknown as Record<string, unknown>,
      store: false,
    });

    const parsed = extractJsonObject(interaction);
    const summaryText = sanitizeText(parsed.summaryText, 600);
    if (!summaryText) {
      return {
        status: 502,
        body: { error: 'Could not extract a clear call note. Please speak clearly and try again.' },
      };
    }

    const detLangRaw = sanitizeText(parsed.detectedLanguage, 20).toLowerCase();
    const detectedLanguage =
      detLangRaw === 'hinglish' ||
      detLangRaw === 'hindi' ||
      detLangRaw === 'bengali' ||
      detLangRaw === 'english'
        ? detLangRaw
        : spokenLanguage === 'auto'
          ? 'english'
          : spokenLanguage;

    const outcomeRaw = sanitizeText(parsed.suggestedOutcome, 24).toLowerCase();
    const suggestedOutcome = VALID_OUTCOMES.has(outcomeRaw) ? outcomeRaw : 'connected';

    return {
      status: 200,
      body: {
        note: {
          summaryText,
          detectedLanguage,
          suggestedOutcome,
          clientObjection: sanitizeText(parsed.clientObjection, 240),
          nextAction: sanitizeText(parsed.nextAction, 160) || 'Follow-up call',
          nextCallTalkTrack: sanitizeText(parsed.nextCallTalkTrack, 300),
        },
        model: FAST_VOICE_MODEL,
      },
    };
  } catch (error) {
    return { status: 502, body: { error: extractErrorMsg(error) } };
  }
}

export async function handleCallStudyRequest(
  rawBody: unknown,
  clientIp: string,
  injectedAi?: GoogleGenAI,
): Promise<HandlerResult> {
  const rateError = checkRateLimit(`study:${clientIp || 'unknown'}`);
  if (rateError) return rateError;

  const ai = injectedAi || getGenAIClient();
  if (!ai) {
    return {
      status: 503,
      body: {
        error:
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI Call Study.',
      },
    };
  }

  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const agencyName = sanitizeText(body.agencyName, 120) || 'Desi Muchads';
  const businessName = sanitizeText(body.businessName, 140);
  const contactName = sanitizeText(body.contactName, 100) || 'Client';
  const rawCalls = Array.isArray(body.calls) ? body.calls.slice(0, 20) : [];

  const compactCalls = rawCalls
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((c, idx) => ({
      callNumber: rawCalls.length - idx,
      calledAt: sanitizeText(c.calledAt, 32),
      outcome: sanitizeText(c.outcome, 24),
      summaryText: sanitizeText(c.summaryText, 500),
      clientObjection: sanitizeText(c.clientObjection, 200),
      nextCallTalkTrack: sanitizeText(c.nextCallTalkTrack, 240),
    }))
    .filter((c) => c.summaryText);

  if (!businessName || compactCalls.length === 0) {
    return {
      status: 400,
      body: { error: 'Provide a client business name and at least one call note to study.' },
    };
  }

  const systemInstruction = [
    `You are a sharp sales coach helping the team at ${agencyName} close deals.`,
    'Write everything ONLY in simple, clear, everyday English (like texting a teammate).',
    'Never use Devanagari/Bengali script or robotic corporate jargon.',
    'Study the full timeline of calls carefully so the team knows EXACTLY what the client wants, what is holding them back, and what to say next for better results.',
  ].join('\n');

  const prompt = [
    `Client: ${businessName} (Contact: ${contactName})`,
    `Full Call History (newest first):\n${JSON.stringify(compactCalls)}`,
    'Return JSON with:',
    '- overallSummary: 2-3 clear sentences on the whole story across all calls so far.',
    '- clientPreferences: 2-4 short points on what the client likes, needs, budget, or timing.',
    '- objectionsToHandle: 0-3 short concerns/hesitations mentioned across calls.',
    '- whatToSayNext: Exact plain-English opening and strategy for the next call.',
    '- suggestedQuestions: 2-3 sharp questions to ask on the next call.',
    '- suggestedWhatsapp: Short, friendly plain-English WhatsApp message (<= 320 chars) ready to send right now.',
  ].join('\n\n');

  try {
    const interaction = await ai.interactions.create({
      model: FAST_VOICE_MODEL,
      system_instruction: systemInstruction,
      input: prompt,
      generation_config: { thinking_level: 'minimal' } as unknown as Record<string, unknown>,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: CALL_STUDY_SCHEMA,
      } as unknown as Record<string, unknown>,
      store: false,
    });

    const parsed = extractJsonObject(interaction);
    const overallSummary = sanitizeText(parsed.overallSummary, 500);
    const whatToSayNext = sanitizeText(parsed.whatToSayNext, 450);

    const combinedBriefLine = [
      overallSummary,
      whatToSayNext ? `Next Call: ${whatToSayNext}` : '',
    ]
      .filter(Boolean)
      .join(' | ')
      .slice(0, 950);

    return {
      status: 200,
      body: {
        study: {
          overallSummary,
          clientPreferences: sanitizeStringArray(parsed.clientPreferences, 5, 160),
          objectionsToHandle: sanitizeStringArray(parsed.objectionsToHandle, 4, 160),
          whatToSayNext,
          suggestedQuestions: sanitizeStringArray(parsed.suggestedQuestions, 4, 160),
          suggestedWhatsapp: sanitizeText(parsed.suggestedWhatsapp, 360),
          combinedBriefLine,
        },
        model: FAST_VOICE_MODEL,
      },
    };
  } catch (error) {
    return { status: 502, body: { error: extractErrorMsg(error) } };
  }
}
