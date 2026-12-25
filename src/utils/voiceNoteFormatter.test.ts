import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPackedSummaryText,
  formatAudioDuration,
  formatFullVoiceReport,
  getSpeechRecognitionLang,
  isSupportedAudioFile,
  mergeDictationSegments,
  type VoiceNoteRichResult,
} from './voiceNoteFormatter';

test('getSpeechRecognitionLang maps languages accurately for Indian speech recognition', () => {
  assert.equal(getSpeechRecognitionLang('hindi'), 'hi-IN');
  assert.equal(getSpeechRecognitionLang('bengali'), 'bn-IN');
  assert.equal(getSpeechRecognitionLang('hinglish'), 'en-IN');
  assert.equal(getSpeechRecognitionLang('english'), 'en-IN');
  assert.equal(getSpeechRecognitionLang('auto'), 'en-IN');
});

test('mergeDictationSegments and formatAudioDuration clean spacing and format MM:SS', () => {
  assert.equal(mergeDictationSegments('  Client wants   reels ', 'by  Tuesday '), 'Client wants reels by Tuesday');
  assert.equal(mergeDictationSegments('', 'Hello  world'), 'Hello world');
  assert.equal(formatAudioDuration(0), '00:00');
  assert.equal(formatAudioDuration(125.9), '02:05');
  assert.equal(formatAudioDuration(-5), '00:00');
});

test('isSupportedAudioFile validates both MIME type and fallback extensions', () => {
  assert.equal(isSupportedAudioFile({ type: 'audio/mp4;codecs=mp4a', name: 'call.bin' }), true);
  assert.equal(isSupportedAudioFile({ type: '', name: 'whatsapp_voice.m4a' }), true);
  assert.equal(isSupportedAudioFile({ type: 'image/png', name: 'photo.png' }), false);
  assert.equal(isSupportedAudioFile({ type: '', name: 'notes.pdf' }), false);
});

test('buildPackedSummaryText preserves amounts, dates, contacts, and caps cleanly within limit', () => {
  const sample: VoiceNoteRichResult = {
    summaryText: 'Client liked our cafe reels and wants a monthly starter plan.',
    detectedLanguage: 'bengali',
    suggestedOutcome: 'interested',
    clientObjection: 'Wants partner sign-off first',
    nextAction: 'Send 20k quote',
    nextCallTalkTrack: 'Highlight 2 local cafe case studies',
    mentionedAmounts: ['₹20,000/month', '₹20,000/month'],
    mentionedDates: ['Tuesday 5 PM'],
    contactsMentioned: ['Ritu (+91 9876543210)'],
    questionsAsked: ['Do you handle shoot + edit together?'],
    keyPoints: ['Needs 8 reels plus 4 static posts', 'Prefers evening shoot after 7 PM'],
  };
  const packed = buildPackedSummaryText(sample, 600);
  assert.ok(packed.includes('₹20,000/month'));
  assert.ok(packed.includes('Tuesday 5 PM'));
  assert.ok(packed.includes('Ritu'));
  assert.ok(packed.includes('Needs 8 reels plus 4 static posts'));
  assert.ok(packed.length <= 600);

  const tight = buildPackedSummaryText(sample, 90);
  assert.ok(tight.length <= 90);
});

test('formatFullVoiceReport includes verbatim original transcript and full English translation', () => {
  const sample: VoiceNoteRichResult = {
    summaryText: 'Client asked for a quote before Tuesday.',
    detectedLanguage: 'hindi',
    mixedLanguages: 'Hindi + English',
    suggestedOutcome: 'callback',
    clientObjection: '',
    nextAction: 'Share quote tomorrow',
    nextCallTalkTrack: 'Confirm shoot slot',
    originalTranscript: 'Bhai Tuesday tak quote bhej dena, budget 25 hazar ke around hai.',
    englishTranslation: 'Brother, please send the quote by Tuesday; the budget is around 25 thousand.',
    keyPoints: ['Quote deadline: Tuesday'],
    mentionedAmounts: ['₹25,000'],
    mentionedDates: ['Tuesday'],
    suggestedFollowUpDate: '2026-12-23',
  };
  const report = formatFullVoiceReport(sample, 'Cafe Roast');
  assert.ok(report.includes('Cafe Roast (Hindi + English)'));
  assert.ok(report.includes('ORIGINAL TRANSCRIPT (VERBATIM):'));
  assert.ok(report.includes('Bhai Tuesday tak quote bhej dena'));
  assert.ok(report.includes('FULL ENGLISH TRANSLATION:'));
  assert.ok(report.includes('Suggested Follow-Up Date: 2026-12-23'));
});

test('normalizeSpeechStops converts Hindi danda and cleans punctuation spacing', async () => {
  const { normalizeSpeechStops } = await import('./voiceNoteFormatter');
  assert.equal(
    normalizeSpeechStops('abhi budget nahi hai। lekin agle hafte baat karna॥  rate 10.5% kam karo ,please'),
    'Abhi budget nahi hai. Lekin agle hafte baat karna. Rate 10.5% kam karo, please',
  );
  assert.equal(normalizeSpeechStops('kya price hai??  haan..'), 'Kya price hai? Haan.');
  assert.equal(normalizeSpeechStops(''), '');
});

test('mergeDictationWithPauseStop adds sentence stops across pauses without duplicating punctuation', async () => {
  const { mergeDictationWithPauseStop } = await import('./voiceNoteFormatter');
  assert.equal(
    mergeDictationWithPauseStop('Client said kal call mat karna', 'parso shaam ko baat hogi', true),
    'Client said kal call mat karna. Parso shaam ko baat hogi',
  );
  assert.equal(
    mergeDictationWithPauseStop('Budget zyada hai.', 'lekin agar 10% kam ho to done', true),
    'Budget zyada hai. Lekin agar 10% kam ho to done',
  );
  assert.equal(
    mergeDictationWithPauseStop('Haan ji', 'proposal bhej do', false),
    'Haan ji proposal bhej do',
  );
});
