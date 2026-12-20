import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseVoiceLeadTranscript } from './voiceLeadParser.ts';

describe('parseVoiceLeadTranscript', () => {
  it('extracts all fields from a natural sales rep voice sentence', () => {
    const parsed = parseVoiceLeadTranscript(
      'Roast Club Cafe, contact Riya Kapoor, phone 98765 43210, email riya at roastclub dot in, area Bandra Mumbai, budget 45 thousand, Instagram referral, website roastclub.in, follow up tomorrow, wants 12 reels and Meta ads',
      '2026-12-20',
    );

    assert.equal(parsed.businessName, 'Roast Club Cafe');
    assert.equal(parsed.contactPerson, 'Riya Kapoor');
    assert.equal(parsed.phone, '9876543210');
    assert.equal(parsed.email, 'riya@roastclub.in');
    assert.equal(parsed.area, 'Bandra Mumbai');
    assert.equal(parsed.category, 'Cafe');
    assert.equal(parsed.estimatedValue, '45000');
    assert.equal(parsed.source, 'Instagram / DM');
    assert.equal(parsed.website, 'roastclub.in');
    assert.equal(parsed.followUpDate, '2026-12-21');
    assert.match(parsed.pitchAngle, /12 reels and Meta ads/i);
    assert.ok(parsed.filledFields.length >= 9);
  });

  it('parses lakh budgets, WhatsApp source, and relative days', () => {
    const parsed = parseVoiceLeadTranscript(
      'Business Zenith Real Estate contact Aarav mobile 9820011223 budget 1.5 lakh via WhatsApp follow up in 3 days',
      '2026-12-20',
    );

    assert.equal(parsed.businessName, 'Zenith Real Estate');
    assert.equal(parsed.contactPerson, 'Aarav');
    assert.equal(parsed.phone, '9820011223');
    assert.equal(parsed.estimatedValue, '150000');
    assert.equal(parsed.source, 'WhatsApp');
    assert.equal(parsed.category, 'Real Estate');
    assert.equal(parsed.followUpDate, '2026-12-23');
  });

  it('returns empty fields gracefully for blank input', () => {
    const parsed = parseVoiceLeadTranscript('   ', '2026-12-20');
    assert.equal(parsed.businessName, '');
    assert.equal(parsed.filledFields.length, 0);
  });
});
