import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FollowUpReminder } from '../types/erp';
import {
  computeCallStats,
  computeElapsedSeconds,
  extractDurationSecondsFromSummary,
  findMatchingReminderForSession,
  formatCallDuration,
  formatCompactTalkTime,
  formatDurationTag,
  prependDurationTag,
} from './callTimerUtils';

describe('callTimerUtils', () => {
  it('formats durations cleanly across seconds, minutes, and hours', () => {
    assert.equal(formatCallDuration(42), '00:42');
    assert.equal(formatCallDuration(258), '04:18');
    assert.equal(formatCallDuration(3725), '1h 02m 05s');
    assert.equal(formatCompactTalkTime(0), '0s');
    assert.equal(formatCompactTalkTime(45), '45s');
    assert.equal(formatCompactTalkTime(185), '3m 5s');
    assert.equal(formatCompactTalkTime(3900), '1h 5m');
  });

  it('prepends and extracts duration tags idempotently within 600 chars', () => {
    assert.equal(formatDurationTag(258), '[04m 18s]');
    assert.equal(formatDurationTag(42), '[42s]');
    const tagged = prependDurationTag('Client asked for proposal', 258);
    assert.equal(tagged, '[04m 18s] Client asked for proposal');
    assert.equal(extractDurationSecondsFromSummary(tagged), 258);
    assert.equal(prependDurationTag(tagged, 999), tagged);
    assert.equal(extractDurationSecondsFromSummary('[1h 02m 05s] Deep dive'), 3725);
    assert.equal(extractDurationSecondsFromSummary('No duration here'), null);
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

  it('computes daily/total call stats and matches reminders by id/phone/name', () => {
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
            calledAt: '2026-12-21T08:00:00.000Z',
            loggedBy: 'Ankit',
            outcome: 'interested',
            spokenLanguage: 'english',
            summaryText: '[03m 20s] Liked reel package',
          },
          {
            id: 'cn_2',
            calledAt: '2026-12-21T09:00:00.000Z',
            loggedBy: 'Ankit',
            outcome: 'no_answer',
            spokenLanguage: 'english',
            summaryText: '[25s] Rang out',
          },
          {
            id: 'cn_3',
            calledAt: '2026-12-20T09:00:00.000Z',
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
    assert.equal(stats.todayAvgSeconds, 113);
    assert.equal(stats.totalCalls, 3);
    assert.equal(stats.completionRatePct, 67);
    assert.equal(stats.byCaller[0].caller, 'Ankit');
    assert.equal(stats.byCaller[0].calls, 2);

    const matched = findMatchingReminderForSession(reminders, {
      id: 'cs_2',
      startedAtMs: Date.now(),
      businessName: '9876543210',
      contactName: '',
      phone: '9876543210',
      source: 'other',
    });
    assert.equal(matched?.id, 'rem_1');
  });
});
