import test from 'node:test';
import assert from 'node:assert/strict';
import type { GoogleGenAI } from '@google/genai';
import {
  getHealthResult,
  handleCallScriptRequest,
  handleLeadScoreRequest,
} from './aiHandlers';

test('getHealthResult exposes inviteEmailConfigured safely without leaking secrets', () => {
  const prevResend = process.env.RESEND_API_KEY;
  const prevFrom = process.env.INVITE_FROM_EMAIL;
  process.env.RESEND_API_KEY = 're_secret_123';
  process.env.INVITE_FROM_EMAIL = 'ERP <noreply@example.com>';
  try {
    const res = getHealthResult();
    assert.equal(res.status, 200);
    assert.equal(res.body.inviteEmailConfigured, true);
    assert.equal(JSON.stringify(res.body).includes('re_secret_123'), false);
  } finally {
    if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
    else delete process.env.RESEND_API_KEY;
    if (prevFrom !== undefined) process.env.INVITE_FROM_EMAIL = prevFrom;
    else delete process.env.INVITE_FROM_EMAIL;
  }
});

test('handleLeadScoreRequest validates input, returns 503 when key unset, and parses Interactions output', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const unconfigured = await handleLeadScoreRequest(
      { leads: [{ id: 'lead_1', businessName: 'Cafe Roast' }] },
      '198.51.100.51',
    );
    assert.equal(unconfigured.status, 503);

    const mockAi = {
      interactions: {
        create: async () => ({
          output_text: JSON.stringify({
            scores: [
              {
                leadId: 'lead_1',
                score: 88,
                tier: 'hot',
                urgencyReason: 'Active cafe expansion with no Reels funnel.',
                recommendedPitch: 'Pitch 12-Reel launch sprint + Meta store-visit ads.',
              },
              {
                leadId: 'hallucinated_id',
                score: 99,
                tier: 'hot',
                urgencyReason: 'Ignore',
                recommendedPitch: 'Ignore',
              },
            ],
          }),
        }),
      },
    } as unknown as GoogleGenAI;

    const badPayload = await handleLeadScoreRequest({ leads: [] }, '198.51.100.51', mockAi);
    assert.equal(badPayload.status, 400);

    const ok = await handleLeadScoreRequest(
      {
        agencyName: 'Desi Muchads',
        leads: [{ id: 'lead_1', businessName: 'Cafe Roast', area: 'Bandra', category: 'F&B' }],
      },
      '198.51.100.51',
      mockAi,
    );
    assert.equal(ok.status, 200);
    const scores = ok.body.scores as Array<{ leadId: string; score: number; tier: string }>;
    assert.equal(scores.length, 1);
    assert.equal(scores[0].leadId, 'lead_1');
    assert.equal(scores[0].score, 88);
    assert.equal(scores[0].tier, 'hot');
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});

test('handleCallScriptRequest validates businessName and generates Hinglish/English script via Interactions API', async () => {
  const mockAi = {
    interactions: {
      create: async () => ({
        output_text: JSON.stringify({
          openingHook: 'Hi Rohan, bandra me aapke Cafe Roast ke naye menu launch pe ek quick idea tha.',
          discoveryQuestions: ['Abhi Instagram Reels in-house shoot ho rahe hain?', 'Weekend footfall target kya hai?'],
          valuePitch: 'Hum local D2C & cafes ke liye high-retention Reels + store-visit Meta ads chalate hain.',
          objectionHandlers: [
            { objection: 'Already working with someone', response: 'Awesome, 15-min audit me gap dekh lete hain.' },
          ],
          whatsappMessage: 'Hi Rohan, shared a quick 30-day Reels + local ads blueprint for Cafe Roast!',
          callCta: 'Thursday 4 PM pe 15-min café visit ya call lock karein?',
        }),
      }),
    },
  } as unknown as GoogleGenAI;

  const missingName = await handleCallScriptRequest({ businessName: '' }, '198.51.100.52', mockAi);
  assert.equal(missingName.status, 400);

  const ok = await handleCallScriptRequest(
    { businessName: 'Cafe Roast', contactPerson: 'Rohan', tone: 'Hinglish' },
    '198.51.100.52',
    mockAi,
  );
  assert.equal(ok.status, 200);
  const script = ok.body.script as { openingHook: string; whatsappMessage: string };
  assert.equal(script.openingHook.includes('Cafe Roast'), true);
  assert.equal(script.whatsappMessage.includes('Cafe Roast'), true);
});
