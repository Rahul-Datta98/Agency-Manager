import type { CalendarEvent, CalendarEventCategory, CalendarEventStatus } from '../types/erp';

export interface CalendarDayCell {
  iso: string; // YYYY-MM-DD
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

export interface CalendarStats {
  todayCount: number;
  overdueCount: number;
  scheduledPostsCount: number;
  completedCount: number;
  onTimeRatePct: number;
}

export function formatIsoDateLocal(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatNowTimeLocal(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Generates a 35- or 42-cell Sunday-first month matrix matching Google Calendar's layout.
 */
export function buildMonthGrid(year: number, monthIndex: number, todayIso: string): CalendarDayCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const startOffset = firstOfMonth.getDay(); // 0 (Sun) - 6 (Sat)
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = startOffset + daysInMonth > 35 ? 42 : 35;

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(year, monthIndex, 1 - startOffset + i);
    const iso = formatIsoDateLocal(cellDate);
    cells.push({
      iso,
      dayOfMonth: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthIndex,
      isToday: iso === todayIso,
    });
  }
  return cells;
}

/**
 * Generates the 7 days (Sunday to Saturday) containing the anchor ISO date.
 */
export function buildWeekDays(anchorIso: string, todayIso: string): CalendarDayCell[] {
  const [y, m, d] = anchorIso.split('-').map(Number);
  const base = new Date(y || 2026, (m || 1) - 1, d || 1);
  const sundayOffset = base.getDay();
  const days: CalendarDayCell[] = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(base.getFullYear(), base.getMonth(), base.getDate() - sundayOffset + i);
    const iso = formatIsoDateLocal(dt);
    days.push({
      iso,
      dayOfMonth: dt.getDate(),
      inCurrentMonth: true,
      isToday: iso === todayIso,
    });
  }
  return days;
}

export function shiftIsoDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, (d || 1) + deltaDays);
  return formatIsoDateLocal(dt);
}

/**
 * Returns true if a non-completed calendar item's scheduled date/endTime has already passed.
 */
export function isCalendarEventOverdue(
  ev: Pick<CalendarEvent, 'date' | 'endTime' | 'startTime' | 'status'>,
  todayIso: string,
  nowTime = '23:59',
): boolean {
  if (ev.status === 'completed') return false;
  if (ev.status === 'missed') return true;
  if (!ev.date) return false;
  if (ev.date < todayIso) return true;
  if (ev.date === todayIso) {
    const cutoff = (ev.endTime || ev.startTime || '').trim();
    if (cutoff && /^\d{2}:\d{2}$/.test(cutoff) && cutoff < nowTime) {
      return true;
    }
  }
  return false;
}

export function sortCalendarEvents(events: CalendarEvent[]): CalendarEvent[] {
  return [...events].sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = (a.startTime || '00:00').localeCompare(b.startTime || '00:00');
    if (timeCmp !== 0) return timeCmp;
    return a.title.localeCompare(b.title);
  });
}

export function computeCalendarStats(
  events: CalendarEvent[],
  todayIso: string,
  nowTime = '23:59',
): CalendarStats {
  let todayCount = 0;
  let overdueCount = 0;
  let scheduledPostsCount = 0;
  let completedCount = 0;
  let dueOrCompleted = 0;

  for (const ev of events) {
    if (ev.date === todayIso && ev.status !== 'completed') {
      todayCount += 1;
    }
    const overdue = isCalendarEventOverdue(ev, todayIso, nowTime);
    if (overdue) {
      overdueCount += 1;
    }
    if (ev.category === 'post' && ev.status !== 'completed') {
      scheduledPostsCount += 1;
    }
    if (ev.status === 'completed') {
      completedCount += 1;
      dueOrCompleted += 1;
    } else if (overdue) {
      dueOrCompleted += 1;
    }
  }

  const onTimeRatePct =
    dueOrCompleted === 0 ? 100 : Math.round((completedCount / dueOrCompleted) * 100);

  return {
    todayCount,
    overdueCount,
    scheduledPostsCount,
    completedCount,
    onTimeRatePct,
  };
}

export function formatTimeRange(startTime: string, endTime: string): string {
  const s = startTime.trim();
  const e = endTime.trim();
  if (!s && !e) return 'All day';
  if (s && e) return `${s} – ${e}`;
  return s || e;
}

function toCompactUtcStamp(dateIso: string, timeHHMM?: string): string {
  const cleanDate = dateIso.replace(/-/g, '');
  if (!timeHHMM || !/^\d{2}:\d{2}$/.test(timeHHMM)) {
    return cleanDate;
  }
  const [hh, mm] = timeHHMM.split(':');
  return `${cleanDate}T${hh}${mm}00`;
}

/**
 * Builds a direct "Add to Google Calendar" template link (no OAuth or paid API needed).
 */
export function buildGoogleCalendarUrl(ev: CalendarEvent, agencyName = 'Desi Muchads'): string {
  const hasTime = Boolean(ev.startTime && /^\d{2}:\d{2}$/.test(ev.startTime));
  const startStamp = toCompactUtcStamp(ev.date, hasTime ? ev.startTime : undefined);
  const endStamp = hasTime
    ? toCompactUtcStamp(ev.date, ev.endTime && /^\d{2}:\d{2}$/.test(ev.endTime) ? ev.endTime : ev.startTime)
    : toCompactUtcStamp(shiftIsoDate(ev.date, 1));

  const tag =
    ev.category === 'post' ? '[POST]' : ev.category === 'work' ? '[WORK]' : '[EVENT]';
  const detailsParts = [
    ev.clientName ? `Client: ${ev.clientName}` : '',
    ev.platform ? `Platform: ${ev.platform}` : '',
    ev.assignee ? `Assignee: ${ev.assignee}` : '',
    ev.notes ? `\n${ev.notes}` : '',
    `\nManaged in ${agencyName} Calendar`,
  ].filter(Boolean);

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${tag} ${ev.title}`,
    dates: `${startStamp}/${endStamp}`,
    details: detailsParts.join('\n'),
  });
  if (ev.location.trim()) {
    params.set('location', ev.location.trim());
  }
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * Exports all or filtered calendar events into a standard RFC-5545 .ics calendar file
 * compatible with Google Calendar, Apple iOS Calendar, and Outlook.
 */
export function buildCalendarEventsIcs(events: CalendarEvent[], agencyName = 'Desi Muchads'): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${escapeIcsText(agencyName)}//Studio Calendar//EN`,
    'CALSCALE:GREGORIAN',
  ];

  for (const ev of events) {
    if (!ev.date || !/^\d{4}-\d{2}-\d{2}$/.test(ev.date)) continue;
    const hasTime = Boolean(ev.startTime && /^\d{2}:\d{2}$/.test(ev.startTime));
    const dtStart = hasTime
      ? `DTSTART:${toCompactUtcStamp(ev.date, ev.startTime)}`
      : `DTSTART;VALUE=DATE:${toCompactUtcStamp(ev.date)}`;
    const dtEnd = hasTime
      ? `DTEND:${toCompactUtcStamp(ev.date, ev.endTime && /^\d{2}:\d{2}$/.test(ev.endTime) ? ev.endTime : ev.startTime)}`
      : `DTEND;VALUE=DATE:${toCompactUtcStamp(shiftIsoDate(ev.date, 1))}`;
    const prefix =
      ev.category === 'post' ? '[POST]' : ev.category === 'work' ? '[WORK]' : '[EVENT]';
    const desc = [
      ev.clientName ? `Client: ${ev.clientName}` : '',
      ev.platform ? `Platform: ${ev.platform}` : '',
      ev.assignee ? `Assignee: ${ev.assignee}` : '',
      `Status: ${ev.status}`,
      ev.notes || '',
    ]
      .filter(Boolean)
      .join('\n');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@desimuchads.erp`);
    lines.push(dtStart);
    lines.push(dtEnd);
    lines.push(`SUMMARY:${escapeIcsText(`${prefix} ${ev.title}`)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(desc)}`);
    if (ev.location.trim()) {
      lines.push(`LOCATION:${escapeIcsText(ev.location.trim())}`);
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function validateCalendarEventInput(input: {
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  category: CalendarEventCategory;
  status?: CalendarEventStatus;
}): string | null {
  if (!input.title.trim()) return 'Please enter a title for this event, post, or work item.';
  if (input.title.trim().length > 160) return 'Title must be 160 characters or fewer.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date.trim())) return 'Please choose a valid date.';
  if (input.startTime && input.endTime && input.endTime < input.startTime) {
    return 'End time cannot be earlier than start time.';
  }
  return null;
}
