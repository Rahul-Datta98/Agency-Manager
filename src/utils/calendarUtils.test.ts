import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CalendarEvent } from '../types/erp';
import {
  buildCalendarEventsIcs,
  buildGoogleCalendarUrl,
  buildMonthGrid,
  buildWeekDays,
  computeCalendarStats,
  formatTimeRange,
  isCalendarEventOverdue,
  shiftIsoDate,
  sortCalendarEvents,
  validateCalendarEventInput,
} from './calendarUtils';

const sampleEvents: CalendarEvent[] = [
  {
    id: 'cal_1',
    ownerId: 'owner_1',
    title: 'Instagram Reel: Diwali Teaser',
    category: 'post',
    date: '2026-12-12',
    startTime: '10:00',
    endTime: '11:00',
    status: 'scheduled',
    priority: 'high',
    clientId: 'cli_1',
    clientName: 'Chai Craft Co.',
    platform: 'Instagram',
    assignee: 'Aarav',
    location: 'https://drive.google.com/folder',
    notes: 'Hook caption + trending audio',
  },
  {
    id: 'cal_2',
    ownerId: 'owner_1',
    title: 'Client Strategy Sync',
    category: 'event',
    date: '2026-12-13',
    startTime: '15:00',
    endTime: '16:00',
    status: 'scheduled',
    priority: 'medium',
    clientId: 'cli_1',
    clientName: 'Chai Craft Co.',
    platform: '',
    assignee: 'Meera',
    location: 'Google Meet',
    notes: 'Review Q1 plan',
  },
  {
    id: 'cal_3',
    ownerId: 'owner_1',
    title: 'Edit 5 YouTube Shorts',
    category: 'work',
    date: '2026-12-13',
    startTime: '09:00',
    endTime: '11:30',
    status: 'completed',
    priority: 'medium',
    clientId: '',
    clientName: '',
    platform: '',
    assignee: 'Rohan',
    location: '',
    notes: 'Exported 1080x1920',
  },
  {
    id: 'cal_4',
    ownerId: 'owner_1',
    title: 'LinkedIn Carousel Drop',
    category: 'post',
    date: '2026-12-15',
    startTime: '12:00',
    endTime: '12:30',
    status: 'in_progress',
    priority: 'low',
    clientId: '',
    clientName: '',
    platform: 'LinkedIn',
    assignee: 'Aarav',
    location: '',
    notes: '6 slides PDF',
  },
];

describe('calendarUtils', () => {
  it('builds a Sunday-first Google Calendar month grid with correct today marker', () => {
    const cells = buildMonthGrid(2026, 11, '2026-12-13'); // December 2026
    assert.ok(cells.length === 35 || cells.length === 42);
    const todayCell = cells.find((c) => c.iso === '2026-12-13');
    assert.ok(todayCell);
    assert.equal(todayCell.isToday, true);
    assert.equal(todayCell.inCurrentMonth, true);
    assert.equal(todayCell.dayOfMonth, 13);
    // Dec 1, 2026 is Tuesday (index 2), so first cell should be Nov 29
    assert.equal(cells[0].iso, '2026-11-29');
    assert.equal(cells[0].inCurrentMonth, false);
  });

  it('builds a 7-day Sunday-to-Saturday week containing the anchor date', () => {
    const week = buildWeekDays('2026-12-13', '2026-12-13');
    assert.equal(week.length, 7);
    assert.equal(week[0].iso, '2026-12-13');
    assert.equal(week[6].iso, '2026-12-19');
    assert.equal(week[0].isToday, true);
  });

  it('shifts ISO dates accurately across month/year boundaries', () => {
    assert.equal(shiftIsoDate('2026-12-31', 1), '2027-01-01');
    assert.equal(shiftIsoDate('2026-03-01', -1), '2026-02-28');
  });

  it('detects overdue events by past date, same-day end time, or missed status', () => {
    // Past date
    assert.equal(isCalendarEventOverdue(sampleEvents[0], '2026-12-13', '14:00'), true);
    // Same date, future end time (16:00 > 14:00)
    assert.equal(isCalendarEventOverdue(sampleEvents[1], '2026-12-13', '14:00'), false);
    // Same date, past end time (16:00 < 17:00)
    assert.equal(isCalendarEventOverdue(sampleEvents[1], '2026-12-13', '17:00'), true);
    // Completed item is never overdue
    assert.equal(isCalendarEventOverdue(sampleEvents[2], '2026-12-13', '18:00'), false);
  });

  it('computes accurate on-time KPIs and overdue metrics', () => {
    const stats = computeCalendarStats(sampleEvents, '2026-12-13', '14:00');
    assert.equal(stats.todayCount, 1); // cal_2 (cal_3 is completed)
    assert.equal(stats.overdueCount, 1); // cal_1
    assert.equal(stats.scheduledPostsCount, 2); // cal_1 + cal_4
    assert.equal(stats.completedCount, 1); // cal_3
    assert.equal(stats.onTimeRatePct, 50); // 1 completed / (1 completed + 1 overdue)
  });

  it('sorts calendar events chronologically by date then startTime', () => {
    const sorted = sortCalendarEvents([...sampleEvents].reverse());
    assert.deepEqual(
      sorted.map((e) => e.id),
      ['cal_1', 'cal_3', 'cal_2', 'cal_4'],
    );
  });

  it('formats time ranges cleanly', () => {
    assert.equal(formatTimeRange('09:30', '10:30'), '09:30 – 10:30');
    assert.equal(formatTimeRange('', ''), 'All day');
  });

  it('builds a valid Google Calendar template URL and RFC-5545 .ics export', () => {
    const url = buildGoogleCalendarUrl(sampleEvents[0], 'Desi Muchads');
    assert.ok(url.startsWith('https://calendar.google.com/calendar/render?'));
    assert.ok(url.includes('action=TEMPLATE'));
    assert.ok(url.includes('20261212T100000%2F20261212T110000'));
    assert.ok(url.includes('Instagram'));

    const ics = buildCalendarEventsIcs(sampleEvents, 'Desi Muchads');
    assert.ok(ics.includes('BEGIN:VCALENDAR'));
    assert.ok(ics.includes('END:VCALENDAR'));
    assert.ok(ics.includes('SUMMARY:[POST] Instagram Reel: Diwali Teaser'));
    assert.ok(ics.includes('DTSTART:20261212T100000'));
    assert.ok(ics.includes('SUMMARY:[WORK] Edit 5 YouTube Shorts'));
  });

  it('validates calendar event input fields', () => {
    assert.ok(
      validateCalendarEventInput({
        title: '   ',
        date: '2026-12-13',
        startTime: '10:00',
        endTime: '11:00',
        category: 'event',
      }),
    );
    assert.ok(
      validateCalendarEventInput({
        title: 'Reel Shoot',
        date: '2026-12-13',
        startTime: '14:00',
        endTime: '12:00',
        category: 'post',
      }),
    );
    assert.equal(
      validateCalendarEventInput({
        title: 'Reel Shoot',
        date: '2026-12-13',
        startTime: '10:00',
        endTime: '11:30',
        category: 'post',
      }),
      null,
    );
  });
});
