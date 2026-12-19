import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FollowUpReminder } from '../types/erp';
import {
  buildCallHistoryStudyDigest,
  buildUpdatedReminderWithCallNote,
  getEffectiveCallHistory,
  MAX_CALL_UPDATES_PER_REMINDER,
  normalizeVoiceMimeType,
} from './callNotesUtils';

function makeReminder(overrides: Partial<FollowUpReminder> = {}): FollowUpReminder {
  return {
    id: 'fup_1',
    ownerId: 'desi_muchads_hq',
    leadId: 'lead_1',
    clientId: '',
    businessName: 'Chai Craft Cafe',
    contactName: 'Ritu Verma',
    phone: '+91 98765 43210',
    followUpDate: '2026-12-20',
    followUpTime: '11:00',
    clientRemarks: 'Asked for Reels package pricing and callback tomorrow.',
    nextAction: 'Send Reels pricing',
    priority: 'normal',
    status: 'upcoming',
    assignedTo: 'Priya',
    createdBy: 'Priya',
    notifyAdmin: true,
    ...overrides,
  };
}

describe('callNotesUtils', () => {
  it('normalizes MediaRecorder audio MIME types cleanly', () => {
    assert.equal(normalizeVoiceMimeType('audio/webm;codecs=opus'), 'audio/webm');
    assert.equal(normalizeVoiceMimeType('audio/x-m4a'), 'audio/mp4');
    assert.equal(normalizeVoiceMimeType('audio/mp3'), 'audio/mpeg');
    assert.equal(normalizeVoiceMimeType('audio/ogg;codecs=opus'), 'audio/ogg');
    assert.equal(normalizeVoiceMimeType(''), 'audio/webm');
  });

  it('preserves legacy clientRemarks as Call #1 when appending the first structured update', () => {
    const rem = makeReminder();
    const initialHistory = getEffectiveCallHistory(rem);
    assert.equal(initialHistory.length, 1);
    assert.equal(initialHistory[0].summaryText, rem.clientRemarks);

    const patch = buildUpdatedReminderWithCallNote(
      rem,
      {
        id: 'cn_new',
        calledAt: '2026-12-20T12:00:00.000Z',
        loggedBy: 'Rohan',
        outcome: 'interested',
        spokenLanguage: 'hinglish',
        summaryText: 'She liked the 12 reels plan and wants to start next month with 30k budget.',
        clientObjection: 'Wants to confirm with co-founder first',
        nextCallTalkTrack: 'Share 2 cafe reel samples and confirm start date with co-founder.',
      },
      { nextDate: '2026-12-22', nextTime: '16:00' },
    );

    assert.equal(patch.callUpdates?.length, 2);
    assert.equal(patch.callUpdates?.[0].id, 'cn_new');
    assert.equal(patch.callUpdates?.[1].id, 'legacy_fup_1');
    assert.equal(patch.clientRemarks, 'She liked the 12 reels plan and wants to start next month with 30k budget.');
    assert.equal(patch.followUpDate, '2026-12-22');
    assert.equal(patch.followUpTime, '16:00');
  });

  it('caps stored call updates at MAX_CALL_UPDATES_PER_REMINDER', () => {
    const existing = Array.from({ length: MAX_CALL_UPDATES_PER_REMINDER }, (_, idx) => ({
      id: `cn_${idx}`,
      calledAt: `2026-12-01T10:${String(idx).padStart(2, '0')}:00.000Z`,
      loggedBy: 'Priya',
      outcome: 'connected' as const,
      spokenLanguage: 'english' as const,
      summaryText: `Call update ${idx}`,
      clientObjection: '',
      nextCallTalkTrack: '',
    }));
    const rem = makeReminder({ callUpdates: existing });
    const patch = buildUpdatedReminderWithCallNote(rem, {
      id: 'cn_latest',
      calledAt: '2026-12-25T10:00:00.000Z',
      loggedBy: 'Priya',
      outcome: 'won',
      spokenLanguage: 'bengali',
      summaryText: 'Client approved the monthly retainer and will pay advance tomorrow.',
    });
    assert.equal(patch.callUpdates?.length, MAX_CALL_UPDATES_PER_REMINDER);
    assert.equal(patch.callUpdates?.[0].id, 'cn_latest');
  });

  it('builds instant local study digest with outcomes and objections', () => {
    const rem = makeReminder({
      callUpdates: [
        {
          id: 'cn_2',
          calledAt: '2026-12-20T14:00:00.000Z',
          loggedBy: 'Priya',
          outcome: 'objection',
          spokenLanguage: 'hindi',
          summaryText: 'Client said budget is tight right now, maybe 20k instead of 30k.',
          clientObjection: 'Budget is tight right now',
          nextCallTalkTrack: 'Offer a smaller 8-reel starter pack at 20k.',
        },
        {
          id: 'cn_1',
          calledAt: '2026-12-19T11:00:00.000Z',
          loggedBy: 'Priya',
          outcome: 'connected',
          spokenLanguage: 'hinglish',
          summaryText: 'Intro call went well, asked to call back with quote.',
          clientObjection: '',
          nextCallTalkTrack: '',
        },
      ],
    });
    const digest = buildCallHistoryStudyDigest(rem);
    assert.equal(digest.totalCalls, 2);
    assert.equal(digest.outcomeCounts.objection, 1);
    assert.equal(digest.outcomeCounts.connected, 1);
    assert.deepEqual(digest.recentObjections, ['Budget is tight right now']);
    assert.equal(digest.latestNextTip, 'Offer a smaller 8-reel starter pack at 20k.');
    assert.ok(digest.quickStudyLine.includes('Budget is tight right now'));
  });
});
