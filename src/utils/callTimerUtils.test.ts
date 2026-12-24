import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FollowUpReminder } from '../types/erp';
import {
  buildCalledAtIso,
  buildCallLogCsv,
  buildCallLogRows,
  computeCallStats,
  computeElapsedSeconds,
  doesSessionMatchReminder,
  extractDurationSecondsFromSummary,
  findMatchingReminderForSession,
  formatCallDuration,
  formatCallTimeRange,
  formatCompactTalkTime,
  formatDurationEditable,
  formatDurationTag,
  parseDurationInput,
  prependDurationTag,
  replaceDurationTag,
  stripDurationTag,
  toLocalDateIso,
  toLocalTimeHm,
} from './callTimerUtils';

describe('callTimerUtils', () => {
  it('formats durations cleanly across seconds, minutes, and hours', () => {
    assert.equal(formatCallDuration(42), '00:42');
    assert.equal(formatCallDuration(258), '04:18');
    assert.equal(formatCallDuration(3725), '1h 02m 05s');
    assert.equal(formatDurationEditable(258), '04:18');
    assert.equal(formatDurationEditable(3725), '1:02:05');
    assert.equal(formatCompactTalkTime(0), '0s');
    assert.equal(formatCompactTalkTime(45), '45s');
    assert.equal(formatCompactTalkTime(185), '3m 5s');
    assert.equal(formatCompactTalkTime(3900), '1h 5m');
  });

  it('parses flexible duration inputs accurately', () => {
    assert.equal(parseDurationInput(''), 0);
    assert.equal(parseDurationInput('04:18'), 258);
    assert.equal(parseDurationInput('1:02:05'), 3725);
    assert.equal(parseDurationInput('4m 18s'), 258);
    assert.equal(parseDurationInput('5m'), 300);
    assert.equal(parseDurationInput('90s'), 90);
    assert.equal(parseDurationInput('120'), 120);
    assert.equal(parseDurationInput('bad'), null);
  });

  it('prepends, replaces, strips, and extracts duration tags idempotently within 600 chars', () => {
    assert.equal(formatDurationTag(258), '[04m 18s]');
    assert.equal(formatDurationTag(42), '[42s]');
    const tagged = prependDurationTag('Client asked for proposal', 258);
    assert.equal(tagged, '[04m 18s] Client asked for proposal');
    assert.equal(extractDurationSecondsFromSummary(tagged), 258);
    assert.equal(prependDurationTag(tagged, 999), tagged);
    assert.equal(replaceDurationTag(tagged, 125), '[02m 05s] Client asked for proposal');
    assert.equal(replaceDurationTag(tagged, 0), 'Client asked for proposal');
    assert.equal(stripDurationTag(tagged), 'Client asked for proposal');
    assert.equal(extractDurationSecondsFromSummary('[1h 02m 05s] Deep dive'), 3725);
    assert.equal(extractDurationSecondsFromSummary('[1h 20m] Strategy'), 4800);
    assert.equal(extractDurationSecondsFromSummary('[5m] Quick check'), 300);
    assert.equal(extractDurationSecondsFromSummary('No duration here'), null);
  });

  it('round-trips local date and start time into ISO and formats time ranges', () => {
    const iso = buildCalledAtIso('2026-12-24', '14:35');
    assert.equal(toLocalDateIso(iso), '2026-12-24');
    assert.equal(toLocalTimeHm(iso), '14:35');
    const range = formatCallTimeRange(iso, 258);
    assert.ok(range.includes('→'), `Expected time range arrow in: ${range}`);
    const single = formatCallTimeRange(iso, 0);
    assert.ok(!single.includes('→'), `Did not expect arrow when duration is 0: ${single}`);
  });

  it('clamps elapsed call duration safely', () => {
    const start = 1_700_000_000_000;
    const session = {
      id: 'cs_1',
      startedAtMs: start,
      businessName: 'Cafe Aroma',
      contactName: 'Riya',
      phone: '9876543210',
      source: 'lead_sheet' as const,
    };
    assert.equal(computeElapsedSeconds(session, start + 95_000), 95);
    assert.equal(computeElapsedSeconds(session, start - 5_000), 0);
    assert.equal(computeElapsedSeconds(session, start + 48 * 3600 * 1000), 24 * 3600);
  });

  it('computes local-date daily/total call stats, flat audit rows, CSV, and matches reminders', () => {
    const call1Iso = buildCalledAtIso('2026-12-21', '09:15');
    const call2Iso = buildCalledAtIso('2026-12-21', '18:40');
    const call3Iso = buildCalledAtIso('2026-12-20', '11:05');

    const reminders: FollowUpReminder[] = [
      {
        id: 'rem_1',
        ownerId: 'desi_muchads_hq',
        leadId: 'lead_1',
        clientId: '',
        businessName: 'Cafe Aroma',
        contactName: 'Riya',
        phone: '+91 98765 43210',
        followUpDate: '2026-12-21',
        followUpTime: '11:00',
        clientRemarks: '',
        nextAction: '',
        priority: 'normal',
        status: 'upcoming',
        assignedTo: 'Ankit',
        createdBy: 'Ankit',
        notifyAdmin: false,
        callUpdates: [
          {
            id: 'cn_1',
            calledAt: call1Iso,
            loggedBy: 'Ankit',
            outcome: 'interested',
            spokenLanguage: 'english',
            summaryText: '[03m 20s] Liked reel package',
          },
          {
            id: 'cn_2',
            calledAt: call2Iso,
            loggedBy: 'Ankit',
            outcome: 'no_answer',
            spokenLanguage: 'english',
            summaryText: '[25s] Rang out',
          },
          {
            id: 'cn_3',
            calledAt: call3Iso,
            loggedBy: 'Priya',
            outcome: 'connected',
            spokenLanguage: 'english',
            summaryText: '[05m 00s] Intro call',
          },
        ],
      },
    ];

    const stats = computeCallStats(reminders, '2026-12-21');
    assert.equal(stats.todayCalls, 2);
    assert.equal(stats.todayConnected, 1);
    assert.equal(stats.todayNoAnswer, 1);
    assert.equal(stats.todayTalkSeconds, 225);
    assert.equal(stats.todayTimedCalls, 2);
    assert.equal(stats.todayAvgSeconds, 113);
    assert.equal(stats.totalCalls, 3);
    assert.equal(stats.totalTimedCalls, 3);
    assert.equal(stats.completionRatePct, 67);
    assert.equal(stats.byCaller[0].caller, 'Ankit');
    assert.equal(stats.byCaller[0].calls, 2);

    const rows = buildCallLogRows(reminders);
    assert.equal(rows.length, 3);
    assert.equal(rows[0].id, 'cn_2');
    assert.equal(rows[0].localDate, '2026-12-21');
    assert.equal(rows[0].startTimeHm, '18:40');
    assert.equal(rows[0].durationSeconds, 25);
    assert.equal(rows[0].summaryClean, 'Rang out');

    const csv = buildCallLogCsv(rows);
    assert.ok(csv.includes('"Date","Start Time","End Time"'));
    assert.ok(csv.includes('"Cafe Aroma"'));
    assert.ok(csv.includes('"Rang out"'));

    const session = {
      id: 'cs_2',
      startedAtMs: Date.now(),
      businessName: '9876543210',
      contactName: '',
      phone: '9876543210',
      source: 'other' as const,
    };
    const matched = findMatchingReminderForSession(reminders, session);
    assert.equal(matched?.id, 'rem_1');
    assert.equal(doesSessionMatchReminder(session, reminders[0]), true);
  });
});
