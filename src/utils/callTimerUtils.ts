import type { CallNoteOutcome, FollowUpReminder } from '../types/erp';

export const CALL_TIMER_STORAGE_KEY = 'dm_active_call_session_v1';
export const CALL_SESSION_EVENT = 'dm:call-session-updated';
export const MAX_CALL_DURATION_SECONDS = 24 * 3600;

export type CallSessionSource =
  | 'lead_sheet'
  | 'pipeline'
  | 'client_detail'
  | 'follow_ups'
  | 'power_dialer'
  | 'comms_hub'
  | 'employee_work'
  | 'other';

export interface ActiveCallSession {
  id: string;
  startedAtMs: number;
  businessName: string;
  contactName: string;
  phone: string;
  reminderId?: string;
  leadId?: string;
  clientId?: string;
  source: CallSessionSource;
}

export interface CallerCallStat {
  caller: string;
  calls: number;
  connected: number;
  noAnswer: number;
  talkSeconds: number;
}

export interface CallTrackerStats {
  todayCalls: number;
  todayConnected: number;
  todayNoAnswer: number;
  todayTalkSeconds: number;
  todayTimedCalls: number;
  todayAvgSeconds: number;
  totalCalls: number;
  totalConnected: number;
  totalTalkSeconds: number;
  totalTimedCalls: number;
  totalAvgSeconds: number;
  completionRatePct: number;
  byCaller: CallerCallStat[];
}

export interface CallLogRow {
  id: string;
  reminderId: string;
  businessName: string;
  contactName: string;
  phone: string;
  caller: string;
  outcome: CallNoteOutcome;
  calledAtIso: string;
  localDate: string;
  startTimeHm: string;
  endTimeHm: string;
  durationSeconds: number;
  timeRangeLabel: string;
  summaryClean: string;
}

const CONNECTED_OUTCOMES = new Set<CallNoteOutcome>([
  'connected',
  'interested',
  'callback',
  'proposal_sent',
  'objection',
  'won',
  'lost',
]);

function pad2(n: number): string {
  return String(Math.floor(Math.max(0, n))).padStart(2, '0');
}

function toValidDate(value: string | number | Date | undefined | null): Date | null {
  if (value === undefined || value === null || value === '') return null;
  const dt = value instanceof Date ? value : new Date(value);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/**
 * Returns local calendar date formatted as `YYYY-MM-DD`, matching `todayIso`
 * so late-night / early-morning calls in IST or US timezones count on the right day.
 */
export function toLocalDateIso(value: string | number | Date | undefined | null): string {
  const dt = toValidDate(value);
  if (!dt) return '';
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

/**
 * Returns local wall-clock time formatted as 24h `HH:MM` for `<input type="time">`.
 */
export function toLocalTimeHm(value: string | number | Date | undefined | null): string {
  const dt = toValidDate(value);
  if (!dt) return '';
  return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
}

/**
 * Converts a local calendar date (`YYYY-MM-DD`) and local 24h time (`HH:MM`)
 * into an ISO-8601 UTC timestamp string. Falls back cleanly if either is invalid.
 */
export function buildCalledAtIso(
  dateIso: string,
  timeHm: string,
  fallbackMs: number = Date.now(),
): string {
  const dateMatch = String(dateIso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const timeMatch = String(timeHm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (dateMatch && timeMatch) {
    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]) - 1;
    const day = Number(dateMatch[3]);
    const hour = Number(timeMatch[1]);
    const minute = Number(timeMatch[2]);
    if (
      month >= 0 &&
      month <= 11 &&
      day >= 1 &&
      day <= 31 &&
      hour >= 0 &&
      hour <= 23 &&
      minute >= 0 &&
      minute <= 59
    ) {
      const localDt = new Date(year, month, day, hour, minute, 0, 0);
      if (!Number.isNaN(localDt.getTime())) {
        return localDt.toISOString();
      }
    }
  }
  const fallback = toValidDate(fallbackMs) ?? new Date();
  return fallback.toISOString();
}

export function formatCallDuration(rawSeconds: number): string {
  const s = Math.max(0, Math.min(MAX_CALL_DURATION_SECONDS, Math.floor(Number(rawSeconds) || 0)));
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hours > 0) {
    return `${hours}h ${pad2(mins)}m ${pad2(secs)}s`;
  }
  return `${pad2(mins)}:${pad2(secs)}`;
}

export function formatDurationEditable(rawSeconds: number): string {
  const s = Math.max(0, Math.min(MAX_CALL_DURATION_SECONDS, Math.floor(Number(rawSeconds) || 0)));
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hours > 0) {
    return `${hours}:${pad2(mins)}:${pad2(secs)}`;
  }
  return `${pad2(mins)}:${pad2(secs)}`;
}

/**
 * Parses flexible duration strings typed by callers:
 * - "4:18" -> 258
 * - "1:02:05" -> 3725
 * - "4m 18s" -> 258
 * - "5m" -> 300
 * - "90s" or "90" -> 90
 */
export function parseDurationInput(raw: string): number | null {
  const text = String(raw || '').trim();
  if (!text) return 0;

  const hmsColon = text.match(/^(\d{1,2}):(\d{1,2}):(\d{1,2})$/);
  if (hmsColon) {
    const total = Number(hmsColon[1]) * 3600 + Number(hmsColon[2]) * 60 + Number(hmsColon[3]);
    return Number.isFinite(total) ? Math.min(MAX_CALL_DURATION_SECONDS, total) : null;
  }

  const msColon = text.match(/^(\d{1,3}):(\d{1,2})$/);
  if (msColon) {
    const total = Number(msColon[1]) * 60 + Number(msColon[2]);
    return Number.isFinite(total) ? Math.min(MAX_CALL_DURATION_SECONDS, total) : null;
  }

  const hmsWords = text.match(/^(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+)s)?$/i);
  if (hmsWords && (hmsWords[1] || hmsWords[2] || hmsWords[3])) {
    const total =
      Number(hmsWords[1] || 0) * 3600 +
      Number(hmsWords[2] || 0) * 60 +
      Number(hmsWords[3] || 0);
    return Number.isFinite(total) ? Math.min(MAX_CALL_DURATION_SECONDS, total) : null;
  }

  if (/^\d+$/.test(text)) {
    const total = Number(text);
    return Number.isFinite(total) ? Math.min(MAX_CALL_DURATION_SECONDS, total) : null;
  }

  return null;
}

export function formatCompactTalkTime(rawSeconds: number): string {
  const s = Math.max(0, Math.floor(Number(rawSeconds) || 0));
  if (s === 0) return '0s';
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  if (mins > 0) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  return `${secs}s`;
}

export function formatDurationTag(rawSeconds: number): string {
  const s = Math.max(0, Math.min(MAX_CALL_DURATION_SECONDS, Math.floor(Number(rawSeconds) || 0)));
  if (s <= 0) return '';
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hours > 0) return `[${hours}h ${pad2(mins)}m ${pad2(secs)}s]`;
  if (mins > 0) return `[${pad2(mins)}m ${pad2(secs)}s]`;
  return `[${secs}s]`;
}

const DURATION_TAG_PATTERN = /^\s*\[\s*(?:\d+h\s+)?(?:\d{1,3}m(?:\s+\d{1,2}s)?|\d{1,4}s)\s*\]\s*/i;

/**
 * Extracts duration in seconds from a call note summary tag like "[04m 18s]",
 * "[42s]", "[5m]", "[1h 20m]", or "[1h 02m 05s]".
 */
export function extractDurationSecondsFromSummary(summaryText: string | undefined | null): number | null {
  const text = (summaryText || '').trim();
  if (!text) return null;

  const hmsMatch = text.match(/\[(\d+)h\s+(\d{1,2})m\s+(\d{1,2})s\]/i);
  if (hmsMatch) {
    const total = Number(hmsMatch[1]) * 3600 + Number(hmsMatch[2]) * 60 + Number(hmsMatch[3]);
    return Number.isFinite(total) ? Math.min(MAX_CALL_DURATION_SECONDS, total) : null;
  }

  const hmMatch = text.match(/\[(\d+)h\s+(\d{1,2})m\]/i);
  if (hmMatch) {
    const total = Number(hmMatch[1]) * 3600 + Number(hmMatch[2]) * 60;
    return Number.isFinite(total) ? Math.min(MAX_CALL_DURATION_SECONDS, total) : null;
  }

  const msMatch = text.match(/\[(\d{1,3})m\s+(\d{1,2})s\]/i);
  if (msMatch) {
    const total = Number(msMatch[1]) * 60 + Number(msMatch[2]);
    return Number.isFinite(total) ? Math.min(MAX_CALL_DURATION_SECONDS, total) : null;
  }

  const mMatch = text.match(/\[(\d{1,3})m\]/i);
  if (mMatch) {
    const total = Number(mMatch[1]) * 60;
    return Number.isFinite(total) ? Math.min(MAX_CALL_DURATION_SECONDS, total) : null;
  }

  const sMatch = text.match(/\[(\d{1,4})s\]/i);
  if (sMatch) {
    const total = Number(sMatch[1]);
    return Number.isFinite(total) ? Math.min(MAX_CALL_DURATION_SECONDS, total) : null;
  }

  return null;
}

/**
 * Strips any leading duration prefix tag so summary body text reads cleanly when
 * duration is already shown as a dedicated badge.
 */
export function stripDurationTag(summaryText: string | undefined | null): string {
  return String(summaryText || '').replace(DURATION_TAG_PATTERN, '').trim();
}

/**
 * Prepends a duration tag into a call note summary without duplicating an existing tag
 * and strictly keeping total length within Firestore's 600-char summaryText limit.
 */
export function prependDurationTag(summaryText: string, durationSeconds: number): string {
  const tag = formatDurationTag(durationSeconds);
  const clean = (summaryText || '').trim();
  if (!tag) return clean.slice(0, 600);
  if (extractDurationSecondsFromSummary(clean) !== null) {
    return clean.slice(0, 600);
  }
  const combined = clean ? `${tag} ${clean}` : `${tag} Call logged`;
  return combined.slice(0, 600);
}

/**
 * Replaces (or removes when durationSeconds <= 0) any existing leading duration tag
 * so edited durations stay perfectly synchronized with Call Stats.
 */
export function replaceDurationTag(summaryText: string, durationSeconds: number): string {
  const body = stripDurationTag(summaryText);
  const tag = formatDurationTag(durationSeconds);
  if (!tag) return body.slice(0, 600);
  const combined = body ? `${tag} ${body}` : `${tag} Call logged`;
  return combined.slice(0, 600);
}

/**
 * Formats an exact call date, start time, and optional end time range (e.g.
 * "Dec 24, 2026 · 11:02 AM → 11:06 AM").
 */
export function formatCallTimeRange(
  calledAtIso: string | undefined,
  durationSeconds = 0,
): string {
  const startDt = toValidDate(calledAtIso);
  if (!startDt) return calledAtIso ? String(calledAtIso).slice(0, 16) : 'Unknown time';

  const datePart = startDt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const startTimePart = startDt.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });

  const safeDur = Math.max(0, Math.min(MAX_CALL_DURATION_SECONDS, Math.floor(durationSeconds || 0)));
  if (safeDur <= 0) {
    return `${datePart} · ${startTimePart}`;
  }
  const endDt = new Date(startDt.getTime() + safeDur * 1000);
  const endTimePart = endDt.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${datePart} · ${startTimePart} → ${endTimePart}`;
}

export function computeElapsedSeconds(session: ActiveCallSession | null, nowMs: number): number {
  if (!session || !Number.isFinite(session.startedAtMs)) return 0;
  const diff = Math.floor((nowMs - session.startedAtMs) / 1000);
  return Math.max(0, Math.min(MAX_CALL_DURATION_SECONDS, diff));
}

export function saveActiveCallSession(session: ActiveCallSession | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!session) {
      window.localStorage.removeItem(CALL_TIMER_STORAGE_KEY);
    } else {
      window.localStorage.setItem(CALL_TIMER_STORAGE_KEY, JSON.stringify(session));
    }
    window.dispatchEvent(new CustomEvent(CALL_SESSION_EVENT, { detail: session }));
  } catch {
    // ignore storage quota errors
  }
}

export function loadActiveCallSession(): ActiveCallSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CALL_TIMER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveCallSession>;
    if (!parsed || typeof parsed.startedAtMs !== 'number' || !parsed.phone) return null;
    // Discard stale sessions older than 24h automatically
    if (Date.now() - parsed.startedAtMs > MAX_CALL_DURATION_SECONDS * 1000) {
      window.localStorage.removeItem(CALL_TIMER_STORAGE_KEY);
      return null;
    }
    return {
      id: String(parsed.id || `cs_${parsed.startedAtMs}`),
      startedAtMs: parsed.startedAtMs,
      businessName: String(parsed.businessName || parsed.phone),
      contactName: String(parsed.contactName || ''),
      phone: String(parsed.phone),
      reminderId: parsed.reminderId ? String(parsed.reminderId) : undefined,
      leadId: parsed.leadId ? String(parsed.leadId) : undefined,
      clientId: parsed.clientId ? String(parsed.clientId) : undefined,
      source: parsed.source || 'other',
    };
  } catch {
    return null;
  }
}

export function startActiveCallSession(
  input: Omit<ActiveCallSession, 'id' | 'startedAtMs'> & { startedAtMs?: number },
): ActiveCallSession {
  const cleanPhone = String(input.phone || '').trim();
  const startedAtMs = input.startedAtMs ?? Date.now();
  const session: ActiveCallSession = {
    id: `cs_${startedAtMs}_${Math.random().toString(36).slice(2, 7)}`,
    startedAtMs,
    businessName: String(input.businessName || cleanPhone || 'Client Call').trim().slice(0, 140),
    contactName: String(input.contactName || '').trim().slice(0, 100),
    phone: cleanPhone.slice(0, 40),
    reminderId: input.reminderId,
    leadId: input.leadId,
    clientId: input.clientId,
    source: input.source,
  };
  saveActiveCallSession(session);
  return session;
}

export function computeCallStats(
  reminders: FollowUpReminder[],
  todayIso: string,
): CallTrackerStats {
  let todayCalls = 0;
  let todayConnected = 0;
  let todayNoAnswer = 0;
  let todayTalkSeconds = 0;
  let todayTimedCalls = 0;

  let totalCalls = 0;
  let totalConnected = 0;
  let totalTalkSeconds = 0;
  let totalTimedCalls = 0;

  const callerMap = new Map<string, CallerCallStat>();

  for (const rem of reminders) {
    const updates = Array.isArray(rem.callUpdates) ? rem.callUpdates : [];
    for (const entry of updates) {
      if (!entry) continue;
      const localDate = toLocalDateIso(entry.calledAt);
      const isToday = localDate === todayIso;
      const durationSec = extractDurationSecondsFromSummary(entry.summaryText) ?? 0;
      const isConnected = CONNECTED_OUTCOMES.has(entry.outcome);
      const isNoAnswer = entry.outcome === 'no_answer';
      const callerName = (entry.loggedBy || 'Team Member').trim() || 'Team Member';

      totalCalls += 1;
      if (isConnected) totalConnected += 1;
      totalTalkSeconds += durationSec;
      if (durationSec > 0) totalTimedCalls += 1;

      if (isToday) {
        todayCalls += 1;
        if (isConnected) todayConnected += 1;
        if (isNoAnswer) todayNoAnswer += 1;
        todayTalkSeconds += durationSec;
        if (durationSec > 0) todayTimedCalls += 1;
      }

      const prev = callerMap.get(callerName) ?? {
        caller: callerName,
        calls: 0,
        connected: 0,
        noAnswer: 0,
        talkSeconds: 0,
      };
      prev.calls += 1;
      if (isConnected) prev.connected += 1;
      if (isNoAnswer) prev.noAnswer += 1;
      prev.talkSeconds += durationSec;
      callerMap.set(callerName, prev);
    }
  }

  const byCaller = Array.from(callerMap.values()).sort(
    (a, b) => b.calls - a.calls || b.talkSeconds - a.talkSeconds,
  );

  return {
    todayCalls,
    todayConnected,
    todayNoAnswer,
    todayTalkSeconds,
    todayTimedCalls,
    todayAvgSeconds: todayTimedCalls > 0 ? Math.round(todayTalkSeconds / todayTimedCalls) : 0,
    totalCalls,
    totalConnected,
    totalTalkSeconds,
    totalTimedCalls,
    totalAvgSeconds: totalTimedCalls > 0 ? Math.round(totalTalkSeconds / totalTimedCalls) : 0,
    completionRatePct: totalCalls > 0 ? Math.round((totalConnected / totalCalls) * 100) : 0,
    byCaller,
  };
}

/**
 * Flattens all logged calls across reminders into newest-first audit rows
 * containing exact local date, start time, end time, and duration.
 */
export function buildCallLogRows(reminders: FollowUpReminder[]): CallLogRow[] {
  const rows: CallLogRow[] = [];

  for (const rem of reminders) {
    const updates = Array.isArray(rem.callUpdates) ? rem.callUpdates : [];
    for (const entry of updates) {
      if (!entry) continue;
      const durationSeconds = extractDurationSecondsFromSummary(entry.summaryText) ?? 0;
      const startDt = toValidDate(entry.calledAt);
      const endDt =
        startDt && durationSeconds > 0
          ? new Date(startDt.getTime() + durationSeconds * 1000)
          : null;

      rows.push({
        id: entry.id,
        reminderId: rem.id,
        businessName: rem.businessName || rem.phone || 'Lead Call',
        contactName: rem.contactName || '',
        phone: rem.phone || '',
        caller: (entry.loggedBy || 'Team Member').trim() || 'Team Member',
        outcome: entry.outcome,
        calledAtIso: entry.calledAt || '',
        localDate: toLocalDateIso(entry.calledAt),
        startTimeHm: toLocalTimeHm(entry.calledAt),
        endTimeHm: endDt ? toLocalTimeHm(endDt) : '',
        durationSeconds,
        timeRangeLabel: formatCallTimeRange(entry.calledAt, durationSeconds),
        summaryClean: stripDurationTag(entry.summaryText),
      });
    }
  }

  return rows.sort((a, b) => (b.calledAtIso || '').localeCompare(a.calledAtIso || ''));
}

function csvCell(value: string | number): string {
  const text = String(value ?? '').replace(/\r?\n/g, ' ');
  return `"${text.replace(/"/g, '""')}"`;
}

export function buildCallLogCsv(rows: CallLogRow[]): string {
  const header = [
    'Date',
    'Start Time',
    'End Time',
    'Duration (Seconds)',
    'Duration',
    'Business / Client',
    'Contact',
    'Phone',
    'Caller',
    'Outcome',
    'Summary',
  ]
    .map(csvCell)
    .join(',');

  const lines = rows.map((row) =>
    [
      row.localDate,
      row.startTimeHm,
      row.endTimeHm,
      row.durationSeconds,
      formatCallDuration(row.durationSeconds),
      row.businessName,
      row.contactName,
      row.phone,
      row.caller,
      row.outcome,
      row.summaryClean,
    ]
      .map(csvCell)
      .join(','),
  );

  return [header, ...lines].join('\n');
}

export function findMatchingReminderForSession(
  reminders: FollowUpReminder[],
  session: ActiveCallSession,
): FollowUpReminder | null {
  if (session.reminderId) {
    const byId = reminders.find((r) => r.id === session.reminderId);
    if (byId) return byId;
  }
  if (session.leadId) {
    const byLead = reminders.find((r) => r.leadId === session.leadId);
    if (byLead) return byLead;
  }
  const phoneDigits = session.phone.replace(/\D+/g, '').slice(-10);
  if (phoneDigits.length >= 7) {
    const byPhone = reminders.find(
      (r) => (r.phone || '').replace(/\D+/g, '').slice(-10) === phoneDigits,
    );
    if (byPhone) return byPhone;
  }
  const biz = session.businessName.trim().toLowerCase();
  if (biz && biz !== session.phone.trim().toLowerCase()) {
    const byBiz = reminders.find((r) => r.businessName.trim().toLowerCase() === biz);
    if (byBiz) return byBiz;
  }
  return null;
}

export function doesSessionMatchReminder(
  session: ActiveCallSession | null,
  reminder: FollowUpReminder | null,
): boolean {
  if (!session || !reminder) return false;
  if (session.reminderId && session.reminderId === reminder.id) return true;
  if (session.leadId && reminder.leadId && session.leadId === reminder.leadId) return true;
  const sessionDigits = session.phone.replace(/\D+/g, '').slice(-10);
  const remDigits = (reminder.phone || '').replace(/\D+/g, '').slice(-10);
  if (sessionDigits.length >= 7 && sessionDigits === remDigits) return true;
  return false;
}
