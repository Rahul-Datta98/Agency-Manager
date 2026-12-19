import test from 'node:test';
import assert from 'node:assert/strict';
import type { GoogleGenAI } from '@google/genai';
import {
  handleCallStudyRequest,
  handleVoiceCallNoteRequest,
} from './voiceCallNotes';

test('handleVoiceCallNoteRequest validates empty payload, handles missing key, and converts Hinglish/Bengali audio to plain English', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const noKey = await handleVoiceCallNoteRequest(
      { rawText: 'Client bolche budget ektu kom' },
      '198.51.100.71',
    );
    assert.equal(noKey.status, 503);

    const mockAi = {
      interactions: {
        create: async () => ({
          output_text: JSON.stringify({
            summaryText: 'Client likes the work but said budget is slightly tight right now and asked to call tomorrow.',
            detectedLanguage: 'bengali',
            suggestedOutcome: 'objection',
            clientObjection: 'Budget is tight right now',
            nextAction: 'Share starter package and call tomorrow',
            nextCallTalkTrack: 'Offer a smaller 8-reel starter option before pitching the full retainer.',
          }),
        }),
      },
    } as unknown as GoogleGenAI;

    const empty = await handleVoiceCallNoteRequest({}, '198.51.100.71', mockAi);
    assert.equal(empty.status, 400);

    const audioOk = await handleVoiceCallNoteRequest(
      {
        audioBase64: 'data:audio/webm;codecs=opus;base64,AAAA',
        mimeType: 'audio/webm;codecs=opus',
        spokenLanguage: 'bengali',
        businessName: 'Cafe Roast',
        contactName: 'Ritu',
      },
      '198.51.100.71',
      mockAi,
    );
    assert.equal(audioOk.status, 200);
    const note = audioOk.body.note as {
      summaryText: string;
      detectedLanguage: string;
      suggestedOutcome: string;
    };
    assert.equal(note.detectedLanguage, 'bengali');
    assert.equal(note.suggestedOutcome, 'objection');
    assert.ok(note.summaryText.includes('budget is slightly tight'));
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});

test('handleCallStudyRequest validates history and returns plain-English next-call coaching', async () => {
  const mockAi = {
    interactions: {
      create: async () => ({
        output_text: JSON.stringify({
          overallSummary: 'Client showed strong interest in Reels across 2 calls but hesitated on the 30k retainer.',
          clientPreferences: ['Wants 8-12 short Reels monthly', 'Prefers evening callbacks'],
          objectionsToHandle: ['Budget concern around 30k/month'],
          whatToSayNext: 'Start by confirming the 20k starter pack and show 2 local cafe reel examples.',
          suggestedQuestions: ['Would you like to test a 1-month trial?', 'When is the next menu launch?'],
          suggestedWhatsapp: 'Hi Ritu, sharing a simple 20k starter Reels plan for Cafe Roast as discussed. Free for a quick call tomorrow evening?',
        }),
      }),
    },
  } as unknown as GoogleGenAI;

  const missing = await handleCallStudyRequest({ businessName: 'Cafe Roast', calls: [] }, '198.51.100.72', mockAi);
  assert.equal(missing.status, 400);

  const ok = await handleCallStudyRequest(
    {
      businessName: 'Cafe Roast',
      contactName: 'Ritu',
      calls: [
        {
          calledAt: '2026-12-19T12:00:00Z',
          outcome: 'objection',
          summaryText: 'Liked the concept, hesitated at 30k pricing.',
          clientObjection: 'Budget concern',
        },
      ],
    },
    '198.51.100.72',
    mockAi,
  );
  assert.equal(ok.status, 200);
  const study = ok.body.study as {
    overallSummary: string;
    whatToSayNext: string;
    combinedBriefLine: string;
  };
  assert.ok(study.overallSummary.includes('strong interest'));
  assert.ok(study.combinedBriefLine.includes('Next Call:'));
});
