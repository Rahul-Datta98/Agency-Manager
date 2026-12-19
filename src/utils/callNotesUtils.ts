import type {
  CallNoteEntry,
  CallNoteOutcome,
  FollowUpReminder,
  VoiceInputLanguage,
} from '../types/erp';

export const MAX_CALL_UPDATES_PER_REMINDER = 20;

export const CALL_OUTCOME_OPTIONS: {
  value: CallNoteOutcome;
  label: string;
  shortLabel: string;
  badgeClass: string;
}[] = [
  {
    value: 'connected',
    label: 'Connected',
    shortLabel: 'Connected',
    badgeClass: 'bg-[#E0E7FF] text-[#3730A3] border-[#3730A3]',
  },
  {
    value: 'interested',
    label: 'Interested',
    shortLabel: 'Interested',
    badgeClass: 'bg-[#DCFCE7] text-[#166534] border-[#16A34A]',
  },
  {
    value: 'callback',
    label: 'Callback Requested',
    shortLabel: 'Callback',
    badgeClass: 'bg-[#FEF3C7] text-[#92400E] border-[#D97706]',
  },
  {
    value: 'proposal_sent',
    label: 'Proposal Sent',
    shortLabel: 'Proposal',
    badgeClass: 'bg-[#EDE9FE] text-[#6D28D9] border-[#7C3AED]',
  },
  {
    value: 'objection',
    label: 'Objection / Hesitation',
    shortLabel: 'Objection',
    badgeClass: 'bg-[#FFE4E6] text-[#9F1239] border-[#E11D48]',
  },
  {
    value: 'no_answer',
    label: 'No Answer / Busy',
    shortLabel: 'No Answer',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-500',
  },
  {
    value: 'won',
    label: 'Ready / Won',
    shortLabel: 'Won',
    badgeClass: 'bg-[#D7FF40] text-[#14121E] border-[#14121E]',
  },
  {
    value: 'lost',
    label: 'Not Interested',
    shortLabel: 'Closed Lost',
    badgeClass: 'bg-slate-200 text-slate-700 border-slate-600',
  },
];

export const VOICE_LANGUAGE_OPTIONS: {
  value: VoiceInputLanguage;
  label: string;
  hint: string;
}[] = [
  { value: 'auto', label: 'Auto', hint: 'Auto-detect Hinglish, Hindi, Bengali, or English' },
  { value: 'hinglish', label: 'Hinglish', hint: 'Hindi + English mix -> plain English text' },
  { value: 'hindi', label: 'Hindi', hint: 'Spoken Hindi -> plain English text' },
  { value: 'bengali', label: 'Bengali', hint: 'Spoken Bengali -> plain English text' },
  { value: 'english', label: 'English', hint: 'Spoken English -> crisp chat-style English' },
];

export const ALLOWED_AUDIO_MIME_TYPES = [
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/mp3',
  'audio/mpeg',
  'audio/aac',
  'audio/m4a',
] as const;

export function getOutcomeMeta(outcome: CallNoteOutcome) {
  return (
    CALL_OUTCOME_OPTIONS.find((item) => item.value === outcome) ?? CALL_OUTCOME_OPTIONS[0]
  );
}

/**
 * Normalizes MediaRecorder / file MIME strings (e.g. "audio/webm;codecs=opus")
 * into a clean standard audio MIME type supported by Gemini audio inputs.
 */
export function normalizeVoiceMimeType(rawMime: string | undefined | null): string {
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

export function sanitizeCallNoteEntry(entry: CallNoteEntry): CallNoteEntry {
  const validOutcomes = new Set<CallNoteOutcome>(CALL_OUTCOME_OPTIONS.map((o) => o.value));
  const validLangs = new Set<VoiceInputLanguage>(VOICE_LANGUAGE_OPTIONS.map((l) => l.value));
  return {
    id: String(entry.id || `cn_${Date.now()}`).trim().slice(0, 64),
    calledAt: String(entry.calledAt || new Date().toISOString()).trim().slice(0, 40),
    loggedBy: String(entry.loggedBy || 'Team Member').trim().slice(0, 80) || 'Team Member',
    outcome: validOutcomes.has(entry.outcome) ? entry.outcome : 'connected',
    spokenLanguage: validLangs.has(entry.spokenLanguage) ? entry.spokenLanguage : 'auto',
    summaryText: String(entry.summaryText || '').trim().slice(0, 600),
    clientObjection: String(entry.clientObjection || '').trim().slice(0, 240),
    nextCallTalkTrack: String(entry.nextCallTalkTrack || '').trim().slice(0, 300),
  };
}

/**
 * Returns chronological call updates (newest first).
 * If a legacy reminder has only `clientRemarks` without `callUpdates`, returns a read-only
 * synthesized entry so historical notes remain visible and study-ready without data loss.
 */
export function getEffectiveCallHistory(reminder: FollowUpReminder): CallNoteEntry[] {
  const stored = Array.isArray(reminder.callUpdates)
    ? reminder.callUpdates.filter((item) => item && item.summaryText?.trim())
    : [];
  if (stored.length > 0) {
    return [...stored].sort((a, b) => (b.calledAt || '').localeCompare(a.calledAt || ''));
  }
  const legacyText = (reminder.clientRemarks || '').trim();
  if (!legacyText) return [];
  return [
    {
      id: `legacy_${reminder.id}`,
      calledAt: reminder.visitUpdatedAt || `${reminder.followUpDate || '2026-01-01'}T10:00:00.000Z`,
      loggedBy: reminder.assignedTo || reminder.createdBy || 'Team Member',
      outcome: reminder.status === 'completed' ? 'connected' : 'callback',
      spokenLanguage: 'english',
      summaryText: legacyText.slice(0, 600),
      clientObjection: '',
      nextCallTalkTrack: (reminder.nextAction || '').slice(0, 300),
    },
  ];
}

/**
 * Appends a new call update entry to a FollowUpReminder while preserving previous history
 * (capped at MAX_CALL_UPDATES_PER_REMINDER to stay Firestore document-size & quota friendly).
 * Also updates `clientRemarks` with the latest call update so existing search, Owner digest,
 * and notifications stay automatically up to date.
 */
export function buildUpdatedReminderWithCallNote(
  reminder: FollowUpReminder,
  rawEntry: CallNoteEntry,
  options?: { nextAction?: string; nextDate?: string; nextTime?: string },
): Partial<FollowUpReminder> {
  const cleanEntry = sanitizeCallNoteEntry(rawEntry);
  const existingStored = Array.isArray(reminder.callUpdates)
    ? reminder.callUpdates.map(sanitizeCallNoteEntry).filter((item) => item.summaryText)
    : [];

  // Preserve a legacy remark as Call #1 before adding the new call update so nothing is lost.
  const baseList =
    existingStored.length > 0
      ? existingStored
      : (reminder.clientRemarks || '').trim()
        ? [
            sanitizeCallNoteEntry({
              id: `legacy_${reminder.id}`,
              calledAt:
                reminder.visitUpdatedAt ||
                `${reminder.followUpDate || '2026-01-01'}T10:00:00.000Z`,
              loggedBy: reminder.assignedTo || reminder.createdBy || 'Team Member',
              outcome: 'connected',
              spokenLanguage: 'english',
              summaryText: reminder.clientRemarks.trim().slice(0, 600),
              clientObjection: '',
              nextCallTalkTrack: '',
            }),
          ]
        : [];

  const nextCallUpdates = [
    cleanEntry,
    ...baseList.filter((item) => item.id !== cleanEntry.id),
  ].slice(0, MAX_CALL_UPDATES_PER_REMINDER);

  const patch: Partial<FollowUpReminder> = {
    callUpdates: nextCallUpdates,
    clientRemarks: cleanEntry.summaryText.slice(0, 1000),
  };

  const trimmedNext = (options?.nextAction || cleanEntry.nextCallTalkTrack || '').trim();
  if (trimmedNext) {
    patch.nextAction = trimmedNext.slice(0, 200);
  }
  if (options?.nextDate) {
    patch.followUpDate = options.nextDate;
    if (options.nextTime) patch.followUpTime = options.nextTime;
    patch.status = 'upcoming';
  }
  return patch;
}

export interface CallHistoryStudyDigest {
  totalCalls: number;
  outcomeCounts: Partial<Record<CallNoteOutcome, number>>;
  recentObjections: string[];
  latestSummary: string;
  latestNextTip: string;
  quickStudyLine: string;
}

/**
 * Instant zero-latency local digest summarizing all logged calls for a client/lead.
 */
export function buildCallHistoryStudyDigest(reminder: FollowUpReminder): CallHistoryStudyDigest {
  const history = getEffectiveCallHistory(reminder);
  const outcomeCounts: Partial<Record<CallNoteOutcome, number>> = {};
  const objectionSet = new Set<string>();

  for (const item of history) {
    outcomeCounts[item.outcome] = (outcomeCounts[item.outcome] ?? 0) + 1;
    const obj = (item.clientObjection || '').trim();
    if (obj) objectionSet.add(obj);
  }

  const recentObjections = Array.from(objectionSet).slice(0, 4);
  const latest = history[0];
  const latestSummary = latest?.summaryText || reminder.clientRemarks || 'No calls logged yet.';
  const latestNextTip =
    latest?.nextCallTalkTrack ||
    reminder.nextAction ||
    'Open by checking in on their last question and propose a quick next step.';

  let quickStudyLine = 'Log your first call update to build a study timeline.';
  if (history.length > 0) {
    const interestedCount = outcomeCounts.interested ?? 0;
    const objectionCount = recentObjections.length;
    if (interestedCount > 0) {
      quickStudyLine = `${history.length} call${history.length === 1 ? '' : 's'} logged — client showed interest. Move toward locking scope, price, or a meeting.`;
    } else if (objectionCount > 0) {
      quickStudyLine = `${history.length} call${history.length === 1 ? '' : 's'} logged — address hesitation first: "${recentObjections[0]}".`;
    } else {
      quickStudyLine = `${history.length} call${history.length === 1 ? '' : 's'} logged — continue from: "${latestSummary.slice(0, 90)}"`;
    }
  }

  return {
    totalCalls: history.length,
    outcomeCounts,
    recentObjections,
    latestSummary,
    latestNextTip,
    quickStudyLine,
  };
}

export function formatCallTimestamp(iso: string | undefined): string {
  if (!iso) return 'Unknown time';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 16);
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
