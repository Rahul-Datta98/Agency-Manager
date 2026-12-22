import type { CallNoteOutcome, FollowUpReminder } from '../types/erp';

export const CALL_TIMER_STORAGE_KEY = 'dm_active_call_session_v1';
export const CALL_SESSION_EVENT = 'dm:call-session-updated';
export const MAX_CALL_DURATION_SECONDS = 24 * 3600;

export type CallSessionSource =
  | 'lead_sheet'
  | 'pipeline'
  | 'follow_ups'
  | 'power_dialer'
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
  todayAvgSeconds: number;
  totalCalls: number;
  totalConnected: number;
  totalTalkSeconds: number;
  completionRatePct: number;
  byCaller: CallerCallStat[];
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

export function formatCallDuration(rawSeconds: number): string {
  const s = Math.max(0, Math.min(MAX_CALL_DURATION_SECONDS, Math.floor(Number(rawSeconds) || 0)));
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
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
  if (hours > 0) return `[${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s]`;
  if (mins > 0) return `[${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s]`;
  return `[${secs}s]`;
}

/**
 * Extracts duration in seconds from a call note summary prefix like "[04m 18s]",
 * "[42s]", or "[1h 02m 05s]".
 */
export function extractDurationSecondsFromSummary(summaryText: string | undefined | null): number | null {
  const text = (summaryText || '').trim();
  if (!text) return null;

  const hmsMatch = text.match(/\[(\d+)h\s+(\d{1,2})m\s+(\d{1,2})s\]/i);
  if (hmsMatch) {
    const total = Number(hmsMatch[1]) * 3600 + Number(hmsMatch[2]) * 60 + Number(hmsMatch[3]);
    return Number.isFinite(total) ? Math.min(MAX_CALL_DURATION_SECONDS, total) : null;
  }

  const msMatch = text.match(/\[(\d{1,3})m\s+(\d{1,2})s\]/i);
  if (msMatch) {
    const total = Number(msMatch[1]) * 60 + Number(msMatch[2]);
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
  let todayTimedCount = 0;

  let totalCalls = 0;
  let totalConnected = 0;
  let totalTalkSeconds = 0;

  const callerMap = new Map<string, CallerCallStat>();

  for (const rem of reminders) {
    const updates = Array.isArray(rem.callUpdates) ? rem.callUpdates : [];
    for (const entry of updates) {
      if (!entry) continue;
      const isToday = (entry.calledAt || '').slice(0, 10) === todayIso;
      const durationSec = extractDurationSecondsFromSummary(entry.summaryText) ?? 0;
      const isConnected = CONNECTED_OUTCOMES.has(entry.outcome);
      const isNoAnswer = entry.outcome === 'no_answer';
      const callerName = (entry.loggedBy || 'Team Member').trim() || 'Team Member';

      totalCalls += 1;
      if (isConnected) totalConnected += 1;
      totalTalkSeconds += durationSec;

      if (isToday) {
        todayCalls += 1;
        if (isConnected) todayConnected += 1;
        if (isNoAnswer) todayNoAnswer += 1;
        todayTalkSeconds += durationSec;
        if (durationSec > 0) todayTimedCount += 1;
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
    todayAvgSeconds: todayTimedCount > 0 ? Math.round(todayTalkSeconds / todayTimedCount) : 0,
    totalCalls,
    totalConnected,
    totalTalkSeconds,
    completionRatePct: totalCalls > 0 ? Math.round((totalConnected / totalCalls) * 100) : 0,
    byCaller,
  };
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
