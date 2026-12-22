import type { CallNoteOutcome, VoiceInputLanguage } from '../types/erp';

export type VoiceCapturePipeline = 'transcribe+extract' | 'direct-audio' | 'text-only';

export interface VoiceNoteRichResult {
  summaryText: string;
  detectedLanguage: VoiceInputLanguage;
  suggestedOutcome: CallNoteOutcome;
  clientObjection: string;
  nextAction: string;
  nextCallTalkTrack: string;
  // Optional exhaustive details preserved without dropping anything said:
  originalTranscript?: string;
  englishTranslation?: string;
  keyPoints?: string[];
  mentionedAmounts?: string[];
  mentionedDates?: string[];
  questionsAsked?: string[];
  contactsMentioned?: string[];
  suggestedFollowUpDate?: string;
  mixedLanguages?: string;
  pipelineUsed?: VoiceCapturePipeline;
}

const SUPPORTED_AUDIO_EXTS = ['.webm', '.mp4', '.m4a', '.mp3', '.mpeg', '.wav', '.ogg', '.aac'];

export function getSpeechRecognitionLang(lang: VoiceInputLanguage): string {
  switch (lang) {
    case 'hindi':
      return 'hi-IN';
    case 'bengali':
      return 'bn-IN';
    case 'hinglish':
    case 'english':
    case 'auto':
    default:
      return 'en-IN';
  }
}

export function mergeDictationSegments(finalBuf: string, interim: string): string {
  return [finalBuf, interim]
    .map((part) => (part || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ')
    .trim();
}

export function formatAudioDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = String(Math.floor(safe / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function isSupportedAudioFile(file: { type?: string; name?: string }): boolean {
  const mime = String(file.type || '').toLowerCase().split(';')[0].trim();
  if (mime.startsWith('audio/')) return true;
  const name = String(file.name || '').toLowerCase().trim();
  return SUPPORTED_AUDIO_EXTS.some((ext) => name.endsWith(ext));
}

function dedupeStrings(items: string[] | undefined): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

/**
 * Packs summary + key facts/amounts/dates/questions safely within Firestore's
 * CallNoteEntry.summaryText bound (default 600 chars) without cutting mid-word.
 */
export function buildPackedSummaryText(note: VoiceNoteRichResult, maxLen = 600): string {
  const limit = Math.max(80, maxLen);
  const base = (note.summaryText || '').replace(/\s+/g, ' ').trim();
  const amounts = dedupeStrings(note.mentionedAmounts);
  const dates = dedupeStrings(note.mentionedDates);
  const questions = dedupeStrings(note.questionsAsked);
  const contacts = dedupeStrings(note.contactsMentioned);
  const points = dedupeStrings(note.keyPoints);

  const extras: string[] = [];
  if (amounts.length > 0) extras.push(`Budget/Amounts: ${amounts.join(', ')}`);
  if (dates.length > 0) extras.push(`Dates/Times: ${dates.join(', ')}`);
  if (contacts.length > 0) extras.push(`Contacts: ${contacts.join(', ')}`);
  if (questions.length > 0) extras.push(`Questions: ${questions.join('; ')}`);

  let out = base;
  for (const line of extras) {
    const sep = out ? ' | ' : '';
    if (out.length + sep.length + line.length <= limit) {
      out = `${out}${sep}${line}`;
    }
  }

  for (const pt of points) {
    const alreadyInBase = base.toLowerCase().includes(pt.toLowerCase().slice(0, 28));
    if (alreadyInBase) continue;
    const addition = ` • ${pt}`;
    if (out.length + addition.length <= limit) {
      out = `${out}${addition}`;
    } else {
      break;
    }
  }

  if (out.length <= limit) return out;
  const sliced = out.slice(0, limit - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > limit * 0.6 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

/**
 * Generates a complete, lossless plain-text report containing every captured note,
 * extracted fact, English translation, and original spoken-language transcript.
 */
export function formatFullVoiceReport(note: VoiceNoteRichResult, businessName?: string): string {
  const sections: string[] = [];
  const header = businessName?.trim()
    ? `Voice Note Report · ${businessName.trim()}`
    : 'Voice Note Report';
  const langLabel = note.mixedLanguages?.trim()
    ? note.mixedLanguages.trim()
    : note.detectedLanguage.charAt(0).toUpperCase() + note.detectedLanguage.slice(1);
  sections.push(`${header} (${langLabel})`);

  if (note.summaryText?.trim()) {
    sections.push(`SUMMARY:\n${note.summaryText.trim()}`);
  }

  const keyPoints = dedupeStrings(note.keyPoints);
  if (keyPoints.length > 0) {
    sections.push(`KEY POINTS:\n${keyPoints.map((p) => `- ${p}`).join('\n')}`);
  }

  const details: string[] = [];
  const amounts = dedupeStrings(note.mentionedAmounts);
  const dates = dedupeStrings(note.mentionedDates);
  const contacts = dedupeStrings(note.contactsMentioned);
  const questions = dedupeStrings(note.questionsAsked);
  if (amounts.length > 0) details.push(`Amounts / Budgets: ${amounts.join(', ')}`);
  if (dates.length > 0) details.push(`Dates / Times: ${dates.join(', ')}`);
  if (note.suggestedFollowUpDate?.trim()) {
    details.push(`Suggested Follow-Up Date: ${note.suggestedFollowUpDate.trim()}`);
  }
  if (contacts.length > 0) details.push(`Contacts Mentioned: ${contacts.join(', ')}`);
  if (questions.length > 0) details.push(`Questions Asked: ${questions.join(' | ')}`);
  if (details.length > 0) {
    sections.push(`EXTRACTED DETAILS:\n${details.map((d) => `- ${d}`).join('\n')}`);
  }

  if (note.clientObjection?.trim()) {
    sections.push(`OBJECTION / CONCERN:\n${note.clientObjection.trim()}`);
  }
  if (note.nextAction?.trim()) {
    sections.push(`NEXT ACTION:\n${note.nextAction.trim()}`);
  }
  if (note.nextCallTalkTrack?.trim()) {
    sections.push(`WHAT TO SAY NEXT:\n${note.nextCallTalkTrack.trim()}`);
  }
  if (note.englishTranslation?.trim()) {
    sections.push(`FULL ENGLISH TRANSLATION:\n${note.englishTranslation.trim()}`);
  }
  if (note.originalTranscript?.trim()) {
    sections.push(`ORIGINAL TRANSCRIPT (VERBATIM):\n${note.originalTranscript.trim()}`);
  }

  return sections.join('\n\n');
}
