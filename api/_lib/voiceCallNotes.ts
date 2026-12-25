import { GoogleGenAI } from '@google/genai';
import { checkRateLimit, type HandlerResult } from './aiHandlers.ts';

// Stage 1: Dedicated speech transcription model (requires v1beta).
export const TRANSCRIBE_VOICE_MODEL = 'gemini-3.5-transcribe';
// Stage 2: High-accuracy comprehension & structured multilingual note extraction.
export const FAST_VOICE_MODEL = 'gemini-helium';

const MAX_AUDIO_BASE64_CHARS = 8_500_000; // ~6.3 MB raw audio (~4+ min opus or uploaded clip)
const MAX_RAW_TEXT_CHARS = 4_000;

// Module-scope client cache keyed by apiKey so handlers reuse clients without re-instantiating per request,
// while still reacting cleanly if GEMINI_API_KEY is rotated or unset in tests.
let cachedKey = '';
let cachedSharedAi: GoogleGenAI | null = null;
let cachedAudioAi: GoogleGenAI | null = null;

function readApiKey(): string | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return apiKey;
}

function ensureClients(): { ai: GoogleGenAI; audioAi: GoogleGenAI } | null {
  const apiKey = readApiKey();
  if (!apiKey) return null;
  if (cachedKey === apiKey && cachedSharedAi && cachedAudioAi) {
    return { ai: cachedSharedAi, audioAi: cachedAudioAi };
  }
  cachedKey = apiKey;
  cachedSharedAi = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  // Audio transcription requires v1beta (@google/genai >= 3.0 defaults to v1).
  cachedAudioAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return { ai: cachedSharedAi, audioAi: cachedAudioAi };
}

function sanitizeText(value: unknown, maxLen = 800): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeStringArray(value: unknown, maxItems = 12, maxLen = 220): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    const clean = sanitizeText(item, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function sanitizeDateIso(value: unknown): string {
  const raw = sanitizeText(value, 16);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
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

function extractRawTextOutput(interaction: unknown): string {
  const rec = (interaction && typeof interaction === 'object' ? interaction : {}) as {
    output_text?: string;
    outputs?: Array<{ text?: string }>;
  };
  const fallback = Array.isArray(rec.outputs)
    ? rec.outputs.map((item) => item?.text || '').join('').trim()
    : '';
  return (rec.output_text || fallback || '').trim();
}

function extractJsonObject(interaction: unknown): Record<string, unknown> {
  const raw = extractRawTextOutput(interaction);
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
    originalTranscript: { type: 'string' },
    englishTranslation: { type: 'string' },
    summaryText: { type: 'string' },
    detectedLanguage: { type: 'string', enum: ['hinglish', 'hindi', 'bengali', 'english'] },
    mixedLanguages: { type: 'string' },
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
    keyPoints: { type: 'array', items: { type: 'string' } },
    mentionedAmounts: { type: 'array', items: { type: 'string' } },
    mentionedDates: { type: 'array', items: { type: 'string' } },
    questionsAsked: { type: 'array', items: { type: 'string' } },
    contactsMentioned: { type: 'array', items: { type: 'string' } },
    suggestedFollowUpDate: { type: 'string' },
    clientObjection: { type: 'string' },
    nextAction: { type: 'string' },
    nextCallTalkTrack: { type: 'string' },
  },
  required: [
    'originalTranscript',
    'englishTranslation',
    'summaryText',
    'detectedLanguage',
    'mixedLanguages',
    'suggestedOutcome',
    'keyPoints',
    'mentionedAmounts',
    'mentionedDates',
    'questionsAsked',
    'contactsMentioned',
    'suggestedFollowUpDate',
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

function buildTranscribePrompt(spokenLanguage: string): string {
  const langClause =
    spokenLanguage === 'auto'
      ? 'The audio may switch freely between Hindi, Hinglish (Hindi+English mix), Bengali, and English.'
      : `Expected primary language: ${spokenLanguage} (may also mix English words, numbers, or brand names).`;
  return [
    'Transcribe EVERY word spoken in this audio verbatim with zero omissions and zero summarizing.',
    langClause,
    'STOP & PAUSE RULES: Insert accurate punctuation (full stops ".", Hindi danda "।", commas ",", question marks "?") wherever the speaker pauses, changes topic, asks a question, or pivots with words like "lekin / par / magar / but / toh / aur". Place major pauses or speaker turns on separate lines so opposite statements never merge into one run-on sentence.',
    'NEGATION & NUMBER ACCURACY: Keep every negation word exact ("nahi", "na", "mat", "abhi nahi", "filhaal nahi", "bilkul nahi"), every conditional ("agar", "toh", "jab tak", "ya"), and exact names, phone numbers, email addresses, Instagram handles, rupee/price amounts, discounts, quantities, dates, times, promises, and questions.',
    'Write each phrase in its natural spoken script/words (keep Hindi in Devanagari or Romanized Hinglish as spoken, Bengali in Bengali script or Romanized Banglish, English in English).',
    'Return only the clean punctuated transcript text without commentary.',
  ].join(' ');
}

async function transcribeWithAudioAi(
  audioAi: GoogleGenAI,
  cleanedBase64: string,
  mimeType: string,
  spokenLanguage: string,
): Promise<string> {
  const interaction = await audioAi.interactions.create({
    model: TRANSCRIBE_VOICE_MODEL,
    input: [
      {
        type: 'audio',
        data: cleanedBase64,
        mime_type: mimeType,
      },
      {
        type: 'text',
        text: buildTranscribePrompt(spokenLanguage),
      },
    ] as unknown as string,
    store: false,
  });
  return extractRawTextOutput(interaction).slice(0, 6_000);
}

export async function handleVoiceCallNoteRequest(
  rawBody: unknown,
  clientIp: string,
  injectedAi?: GoogleGenAI,
  injectedAudioAi?: GoogleGenAI,
): Promise<HandlerResult> {
  const rateError = checkRateLimit(`voice:${clientIp || 'unknown'}`);
  if (rateError) return rateError;

  const envClients = !injectedAi ? ensureClients() : null;
  const ai = injectedAi || envClients?.ai || null;
  const audioAi = injectedAudioAi || envClients?.audioAi || null;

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
  const rawText = sanitizeText(body.rawText, MAX_RAW_TEXT_CHARS);
  const businessName = sanitizeText(body.businessName, 140) || 'this client';
  const contactName = sanitizeText(body.contactName, 100);
  const requestedLangRaw = sanitizeText(body.spokenLanguage, 24).toLowerCase();
  const spokenLanguage = VALID_LANGUAGES.has(requestedLangRaw) ? requestedLangRaw : 'auto';
  const mimeType = normalizeAudioMime(body.mimeType);
  const todayIso = new Date().toISOString().slice(0, 10);

  if (!cleanedBase64 && !rawText) {
    return {
      status: 400,
      body: { error: 'Record a voice note, upload audio, or enter rough text to convert.' },
    };
  }

  if (cleanedBase64.length > MAX_AUDIO_BASE64_CHARS) {
    return {
      status: 413,
      body: {
        error:
          'Audio file is too large. Please keep recordings under 4 minutes or uploaded clips under 6 MB.',
      },
    };
  }

  // Stage 1: Dedicated verbatim transcription via gemini-3.5-transcribe (v1beta).
  // If audioAi is unavailable or fails transiently, fall back cleanly to Stage 2 direct multimodal audio.
  let stage1Transcript = '';
  let pipelineUsed: 'transcribe+extract' | 'direct-audio' | 'text-only' = cleanedBase64
    ? 'direct-audio'
    : 'text-only';

  if (cleanedBase64 && audioAi) {
    try {
      const transcribed = await transcribeWithAudioAi(audioAi, cleanedBase64, mimeType, spokenLanguage);
      if (transcribed.trim()) {
        stage1Transcript = transcribed.trim();
        pipelineUsed = 'transcribe+extract';
      }
    } catch {
      // Fall back to direct multimodal audio extraction below so reps never lose a recording.
      pipelineUsed = 'direct-audio';
    }
  }

  const languageHint =
    spokenLanguage === 'auto'
      ? 'The speaker may freely mix Hinglish, Hindi, Bengali (including Banglish), and English.'
      : `The speaker selected language: ${spokenLanguage} (may also mix English words, numbers, or brand names).`;

  const instructions = [
    'You are an expert multilingual sales note-taker who NEVER misses a single detail, pause, negation, or condition said in Hindi, Hinglish (Hindi + English), Bengali, or English.',
    'Today date (for resolving relative Hindi/Hinglish/Bengali dates): ' + todayIso,
    'HINDI / HINGLISH → ENGLISH LOGIC & STOP RULES (CRITICAL):',
    '- Respect every sentence stop (".", "।", "॥", "?", pauses, line breaks) and pivot word ("lekin", "par", "magar", "but", "phir bhi", "bas", "toh") as separate logical clauses — NEVER collapse two opposing clauses into one wrong takeaway.',
    '- Resolve negations accurately before picking suggestedOutcome:',
    '  * "abhi nahi", "filhaal nahi", "baad mein dekhenge" → NOT ready now; use callback (or objection), NEVER won/interested.',
    '  * "interest nahi hai", "requirement nahi hai", "zaroorat nahi", "band kar diya" → outcome lost (do NOT misread the word "interest" as positive!).',
    '  * "haan ji theek hai / bhej do / share karo / demo dikhao" → interested or proposal_sent.',
    '  * "number busy / switch off / phone nahi uthaya / meeting mein tha" → no_answer or callback.',
    '  * "pehle boss/partner/owner/wife/sir se poochna padega" → decision-maker blocker in clientObjection; outcome callback or objection.',
    '- Preserve conditionals accurately in keyPoints & clientObjection (e.g., "budget zyada hai, par agar 10% kam ho toh done" → Objection: quoted budget feels high; Condition: client agrees if price is reduced by 10%).',
    '- Resolve relative Hindi/Hinglish/Bengali dates accurately against ' + todayIso + ':',
    '  * "aaj" = today, "kal" = tomorrow (future context; yesterday if past-tense like "kal baat hui thi"), "parso" / "porshu" = +2 days from today, "kal nahi parso" = +2 days (NOT tomorrow!), "agle hafte" = next week (+7 days), weekdays ("somvaar/mangalvaar/budhvaar/guruvaar/shukravaar/shanivaar/ravivaar").',
    '  * Include time-of-day hints verbatim ("subah" = morning, "dopahar" = afternoon, "shaam ko" = evening, "raat" = night).',
    '- Understand everyday Indian sales idioms accurately ("budget thoda tight hai", "rate kam karo", "pehle sample dikhao", "monthly kitna lagega", "trial karke dekhna hai", "kaam pasand aaya", "pore phone korben", "budget ektu kom", "partner er sathe kotha bole janabo").',
    'EXHAUSTIVE CAPTURE RULES:',
    '- originalTranscript: Exact verbatim transcript in the spoken language(s) & script(s) with proper punctuation/stops preserved. Keep every word, negation, number, name, price, and phrase.',
    '- englishTranslation: Complete, smooth, properly punctuated plain-English translation of EVERY sentence and pause/condition spoken (zero summarizing, zero dropped clauses). If spoken purely in English, fix grammar/punctuation while keeping every detail.',
    '- summaryText: Clear everyday plain-English summary (2-4 crisp sentences, <= 580 chars) covering exact client intent (including negations/conditions), mood, pricing/budget, dates, and deliverables.',
    '- keyPoints: Exhaustive array of EVERY distinct fact, condition, requirement, preference, deliverable, promise, or decision mentioned (up to 12 crisp plain-English items).',
    '- mentionedAmounts: Every rupee amount, budget, quote, discount, fee, or quantity mentioned (e.g. "₹20,000/month", "12 reels", "10% discount", "20 hazar" → "₹20,000"). Empty array if none.',
    '- mentionedDates: Every date, weekday, time window, deadline, or callback time mentioned (e.g. "Day after tomorrow evening", "Tuesday 5 PM"). Empty array if none.',
    '- questionsAsked: Every question, doubt, or clarification requested by the client or speaker. Empty array if none.',
    '- contactsMentioned: Every person name, role, phone number, email, handle, or business reference mentioned. Empty array if none.',
    '- suggestedFollowUpDate: YYYY-MM-DD if a concrete follow-up day/date was mentioned (otherwise empty string "").',
    '- mixedLanguages: Short human label of languages heard (e.g. "Hindi + English (Hinglish)", "Hindi", "Bengali + English", "English").',
    '- clientObjection: Any hesitation, concern, negation, conditional demand, decision-maker blocker, or budget worry in plain English (empty string if none).',
    '- nextAction: Crisp concrete next step in plain English reflecting exact conditions/timing (max 140 chars).',
    '- nextCallTalkTrack: Practical 1-2 sentence English script on what to say next call addressing their exact concern or condition.',
    '- suggestedOutcome: Best fit from connected, interested, callback, proposal_sent, objection, no_answer, won, lost.',
    '- Keep ALL structured CRM fields (summaryText, keyPoints, mentionedAmounts, mentionedDates, questionsAsked, contactsMentioned, clientObjection, nextAction, nextCallTalkTrack, englishTranslation) in clean plain English. Preserve exact spoken words/scripts ONLY inside originalTranscript.',
  ].join('\n');

  const promptParts = [
    `Client / Business: ${businessName}${contactName ? ` (Contact: ${contactName})` : ''}`,
    languageHint,
  ];

  if (stage1Transcript) {
    promptParts.push(
      `VERBATIM AUDIO TRANSCRIPT (capture every single point from this transcript without skipping anything):\n${stage1Transcript}`,
    );
    if (rawText) {
      promptParts.push(`Additional context / typed note:\n${rawText}`);
    }
    promptParts.push('Analyze the full transcript above and return the exhaustive structured JSON.');
  } else if (cleanedBase64) {
    if (rawText) {
      promptParts.push(`Additional context / typed note:\n${rawText}`);
    }
    promptParts.push(
      'Listen carefully to the entire attached audio recording from start to finish, transcribe every word into originalTranscript, translate everything into englishTranslation, and return the exhaustive structured JSON.',
    );
  } else {
    promptParts.push(`Raw note to understand and structure:\n${rawText}`);
    promptParts.push('Analyze the note above and return the exhaustive structured JSON.');
  }

  const contentBlocks: Array<Record<string, unknown>> = [];
  if (!stage1Transcript && cleanedBase64) {
    contentBlocks.push({
      type: 'audio',
      mime_type: mimeType,
      data: cleanedBase64,
    });
  }
  contentBlocks.push({
    type: 'text',
    text: promptParts.join('\n\n'),
  });

  try {
    const interaction = await ai.interactions.create({
      model: FAST_VOICE_MODEL,
      system_instruction: instructions,
      input: contentBlocks as unknown as string,
      generation_config: { thinking_level: 'medium' } as unknown as Record<string, unknown>,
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

    const originalTranscript = sanitizeText(stage1Transcript || parsed.originalTranscript || rawText, 6_000);
    const englishTranslation = sanitizeText(parsed.englishTranslation, 4_000);

    return {
      status: 200,
      body: {
        note: {
          summaryText,
          detectedLanguage,
          mixedLanguages: sanitizeText(parsed.mixedLanguages, 60),
          suggestedOutcome,
          clientObjection: sanitizeText(parsed.clientObjection, 240),
          nextAction: sanitizeText(parsed.nextAction, 160) || 'Follow-up call',
          nextCallTalkTrack: sanitizeText(parsed.nextCallTalkTrack, 300),
          originalTranscript,
          englishTranslation,
          keyPoints: sanitizeStringArray(parsed.keyPoints, 12, 220),
          mentionedAmounts: sanitizeStringArray(parsed.mentionedAmounts, 10, 80),
          mentionedDates: sanitizeStringArray(parsed.mentionedDates, 10, 80),
          questionsAsked: sanitizeStringArray(parsed.questionsAsked, 8, 220),
          contactsMentioned: sanitizeStringArray(parsed.contactsMentioned, 8, 120),
          suggestedFollowUpDate: sanitizeDateIso(parsed.suggestedFollowUpDate),
          pipelineUsed,
        },
        model:
          pipelineUsed === 'transcribe+extract'
            ? `${TRANSCRIBE_VOICE_MODEL} + ${FAST_VOICE_MODEL}`
            : FAST_VOICE_MODEL,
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

  const envClients = !injectedAi ? ensureClients() : null;
  const ai = injectedAi || envClients?.ai || null;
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
      generation_config: { thinking_level: 'low' } as unknown as Record<string, unknown>,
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
