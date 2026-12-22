import test from 'node:test';
import assert from 'node:assert/strict';
import type { GoogleGenAI } from '@google/genai';
import {
  FAST_VOICE_MODEL,
  handleCallStudyRequest,
  handleVoiceCallNoteRequest,
  TRANSCRIBE_VOICE_MODEL,
} from './voiceCallNotes';

const FULL_EXTRACTION_PAYLOAD = {
  originalTranscript: 'AI fallback transcript',
  englishTranslation:
    'Client liked the reels work, said budget is around 20 thousand right now, wants 8 reels monthly, and asked to call tomorrow at 5 PM.',
  summaryText:
    'Client likes the work, has a ~₹20,000 budget, wants 8 reels/month, and requested a callback tomorrow at 5 PM.',
  detectedLanguage: 'bengali',
  mixedLanguages: 'Bengali + English',
  suggestedOutcome: 'objection',
  keyPoints: ['Likes previous cafe reels', 'Wants 8 reels per month', 'Needs partner sign-off'],
  mentionedAmounts: ['₹20,000/month', '8 reels'],
  mentionedDates: ['Tomorrow 5 PM'],
  questionsAsked: ['Do you include shoot and edit?'],
  contactsMentioned: ['Ritu'],
  suggestedFollowUpDate: '2026-12-23',
  clientObjection: 'Budget is tight right now',
  nextAction: 'Share starter package and call tomorrow',
  nextCallTalkTrack: 'Offer a smaller 8-reel starter option before pitching the full retainer.',
};

test('handleVoiceCallNoteRequest validates empty payload, handles missing key, and runs 2-stage transcribe + extract pipeline', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const noKey = await handleVoiceCallNoteRequest(
      { rawText: 'Client bolche budget ektu kom' },
      '198.51.100.71',
    );
    assert.equal(noKey.status, 503);

    const seenModels: string[] = [];
    let stage2InputText = '';

    const mockAudioAi = {
      interactions: {
        create: async (args: { model: string }) => {
          seenModels.push(args.model);
          return {
            output_text:
              'Kaaj ta bhalo legeche, budget 20 hajar er moto, 8 ta reel chai, kaal bikal 5 tay phone korben.',
          };
        },
      },
    } as unknown as GoogleGenAI;

    const mockAi = {
      interactions: {
        create: async (args: { model: string; input: Array<{ type: string; text?: string }> }) => {
          seenModels.push(args.model);
          stage2InputText = JSON.stringify(args.input);
          return {
            output_text: JSON.stringify(FULL_EXTRACTION_PAYLOAD),
          };
        },
      },
    } as unknown as GoogleGenAI;

    const empty = await handleVoiceCallNoteRequest({}, '198.51.100.71', mockAi, mockAudioAi);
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
      mockAudioAi,
    );

    assert.equal(audioOk.status, 200);
    assert.deepEqual(seenModels, [TRANSCRIBE_VOICE_MODEL, FAST_VOICE_MODEL]);
    assert.ok(stage2InputText.includes('Kaaj ta bhalo legeche'));

    const note = audioOk.body.note as {
      summaryText: string;
      detectedLanguage: string;
      mixedLanguages: string;
      suggestedOutcome: string;
      originalTranscript: string;
      englishTranslation: string;
      keyPoints: string[];
      mentionedAmounts: string[];
      mentionedDates: string[];
      questionsAsked: string[];
      contactsMentioned: string[];
      suggestedFollowUpDate: string;
      pipelineUsed: string;
    };
    assert.equal(note.detectedLanguage, 'bengali');
    assert.equal(note.mixedLanguages, 'Bengali + English');
    assert.equal(note.suggestedOutcome, 'objection');
    assert.equal(note.pipelineUsed, 'transcribe+extract');
    // Verbatim Stage 1 transcript must be preserved without overwriting.
    assert.equal(
      note.originalTranscript,
      'Kaaj ta bhalo legeche, budget 20 hajar er moto, 8 ta reel chai, kaal bikal 5 tay phone korben.',
    );
    assert.ok(note.englishTranslation.includes('8 reels monthly'));
    assert.equal(note.mentionedAmounts.length, 2);
    assert.equal(note.mentionedDates[0], 'Tomorrow 5 PM');
    assert.equal(note.questionsAsked[0], 'Do you include shoot and edit?');
    assert.equal(note.contactsMentioned[0], 'Ritu');
    assert.equal(note.suggestedFollowUpDate, '2026-12-23');
    assert.ok(note.keyPoints.length === 3);
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});

test('handleVoiceCallNoteRequest falls back cleanly to direct multimodal audio when Stage 1 transcription fails', async () => {
  const failingAudioAi = {
    interactions: {
      create: async () => {
        throw new Error('Transient transcribe failure');
      },
    },
  } as unknown as GoogleGenAI;

  let receivedAudioBlock = false;
  const mockAi = {
    interactions: {
      create: async (args: { input: Array<{ type: string }> }) => {
        receivedAudioBlock = args.input.some((blk) => blk.type === 'audio');
        return {
          output_text: JSON.stringify(FULL_EXTRACTION_PAYLOAD),
        };
      },
    },
  } as unknown as GoogleGenAI;

  const res = await handleVoiceCallNoteRequest(
    {
      audioBase64: 'data:audio/mp4;base64,BBBB',
      mimeType: 'audio/m4a',
      spokenLanguage: 'auto',
      businessName: 'Cafe Roast',
    },
    '198.51.100.73',
    mockAi,
    failingAudioAi,
  );

  assert.equal(res.status, 200);
  assert.equal(receivedAudioBlock, true);
  const note = res.body.note as { pipelineUsed: string; originalTranscript: string };
  assert.equal(note.pipelineUsed, 'direct-audio');
  assert.equal(note.originalTranscript, 'AI fallback transcript');
});

test('handleVoiceCallNoteRequest rejects oversized audio cleanly with 413', async () => {
  const mockAi = {
    interactions: { create: async () => ({ output_text: '{}' }) },
  } as unknown as GoogleGenAI;

  const res = await handleVoiceCallNoteRequest(
    {
      audioBase64: 'A'.repeat(8_600_000),
      mimeType: 'audio/webm',
    },
    '198.51.100.74',
    mockAi,
  );
  assert.equal(res.status, 413);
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
