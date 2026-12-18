import type { AttendanceLog } from '../types/erp';

/**
 * Formats a Date as local `YYYY-MM-DD`.
 */
export function getLocalDateString(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Formats a Date as local `HH:MM` (24-hour).
 */
export function getLocalTimeString(now: Date = new Date()): string {
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

/**
 * Converts `HH:MM` into total minutes since midnight, returning null if invalid.
 */
export function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm ?? '').trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Computes decimal hours between `timeIn` and `timeOut` (handling overnight shifts cleanly).
 */
export function calculateShiftHours(timeIn: string, timeOut: string): number {
  const start = parseTimeToMinutes(timeIn);
  const end = parseTimeToMinutes(timeOut);
  if (start === null || end === null) return 0;
  let diffMin = end - start;
  if (diffMin < 0) {
    // Shift crossed midnight
    diffMin += 24 * 60;
  }
  return Math.round((diffMin / 60) * 100) / 100;
}

/**
 * Formats decimal hours into human-friendly `Xh Ym` text.
 */
export function formatHoursLabel(hours: number): string {
  const safe = Number.isFinite(hours) && hours > 0 ? hours : 0;
  const totalMinutes = Math.round(safe * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/**
 * Finds the latest active (clocked_in) shift for the given user email.
 */
export function getActiveShiftForUser(
  logs: AttendanceLog[],
  userEmail: string,
): AttendanceLog | null {
  const cleanEmail = String(userEmail ?? '').trim().toLowerCase();
  if (!cleanEmail) return null;
  const matching = logs
    .filter(
      (log) =>
        log.status === 'clocked_in' &&
        String(log.userEmail ?? '').trim().toLowerCase() === cleanEmail,
    )
    .sort((a, b) => `${b.date} ${b.timeIn}`.localeCompare(`${a.date} ${a.timeIn}`));
  return matching[0] ?? null;
}

export interface AttendanceMemberSummary {
  userEmail: string;
  userName: string;
  shiftsCount: number;
  totalHours: number;
  currentlyClockedIn: boolean;
  lastDate: string;
  lastTimeIn: string;
  lastTimeOut: string;
}

/**
 * Aggregates attendance logs per employee/member for Owner review.
 */
export function summarizeAttendanceByMember(logs: AttendanceLog[]): AttendanceMemberSummary[] {
  const map = new Map<string, AttendanceMemberSummary>();
  const sorted = [...logs].sort((a, b) =>
    `${b.date} ${b.timeIn}`.localeCompare(`${a.date} ${a.timeIn}`),
  );

  for (const log of sorted) {
    const key = String(log.userEmail || log.userName || 'unknown').trim().toLowerCase();
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        userEmail: log.userEmail,
        userName: log.userName || log.userEmail || 'Team Member',
        shiftsCount: 1,
        totalHours: Number(log.totalHours) || 0,
        currentlyClockedIn: log.status === 'clocked_in',
        lastDate: log.date,
        lastTimeIn: log.timeIn,
        lastTimeOut: log.timeOut,
      });
    } else {
      existing.shiftsCount += 1;
      existing.totalHours = Math.round((existing.totalHours + (Number(log.totalHours) || 0)) * 100) / 100;
      if (log.status === 'clocked_in') {
        existing.currentlyClockedIn = true;
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.currentlyClockedIn !== b.currentlyClockedIn) {
      return a.currentlyClockedIn ? -1 : 1;
    }
    return b.totalHours - a.totalHours;
  });
}

/**
 * Builds elapsed minutes/label for an active shift relative to `now`.
 */
export function getActiveShiftElapsedLabel(
  log: AttendanceLog,
  now: Date = new Date(),
): string {
  const startMin = parseTimeToMinutes(log.timeIn);
  if (startMin === null) return '0m';
  const todayStr = getLocalDateString(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (log.date === todayStr) {
    const diff = Math.max(0, nowMin - startMin);
    const h = Math.floor(diff / 60);
    const m = diff % 60;
    return h === 0 ? `${m}m` : `${h}h ${m}m`;
  }
  const hours = calculateShiftHours(log.timeIn, getLocalTimeString(now));
  return `${formatHoursLabel(hours)}+`;
}
