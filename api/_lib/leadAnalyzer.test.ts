import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { GoogleGenAI } from '@google/genai';
import {
  handleLeadAnalyzeRequest,
  LEAD_ANALYZER_MODEL,
  MAX_DOCUMENT_BASE64_BYTES,
  normalizeAnalyzedLeadItem,
  normalizeAnalyzedLeadList,
} from './leadAnalyzer';

describe('leadAnalyzer normalization', () => {
  it('extracts businessName, area, phone, email, companyAbout, and pitchAngle cleanly', () => {
    const item = normalizeAnalyzedLeadItem(
      {
        businessName: 'Zesty Spoon Cafe',
        contactPerson: 'Aarav Mehta',
        phone: '+91 98201 55441',
        email: 'hello@zestyspoon.in',
        area: 'Bandra West, Mumbai',
        category: 'Hospitality',
        website: 'https://zestyspoon.in',
        companyAbout: 'Artisanal sourdough cafe & weekend brunch spot.',
        pitchAngle: 'Pitch hyper-local Reels + Meta Ads for weekday corporate breakfast.',
        estimatedValue: 45000,
        notes: 'Looking to grow delivery orders',
      },
      'Cold Outreach',
    );

    assert.ok(item);
    assert.equal(item.businessName, 'Zesty Spoon Cafe');
    assert.equal(item.contactPerson, 'Aarav Mehta');
    assert.equal(item.phone, '+91 98201 55441');
    assert.equal(item.email, 'hello@zestyspoon.in');
    assert.equal(item.area, 'Bandra West, Mumbai');
    assert.equal(item.companyAbout, 'Artisanal sourdough cafe & weekend brunch spot.');
    assert.equal(
      item.pitchAngle,
      'Pitch hyper-local Reels + Meta Ads for weekday corporate breakfast.',
    );
    assert.equal(item.estimatedValue, 45000);
    assert.equal(item.source, 'Cold Outreach');
  });

  it('parses markdown-fenced JSON response from model safely', () => {
    const raw = [
      '```json',
      JSON.stringify({
        documentSummary: '2 Mumbai skincare & fitness leads',
        leads: [
          {
            businessName: 'Glow Botanics',
            contactPerson: 'Rhea Kapoor',
            phone: '9820098200',
            email: 'rhea@glowbotanics.in',
            area: 'Juhu, Mumbai',
            category: 'D2C Skincare',
            website: 'https://glowbotanics.in',
            companyAbout: 'Clean Ayurvedic skincare brand launched 2024.',
            pitchAngle: 'UGC creator ads + retention WhatsApp flows.',
            estimatedValue: 75000,
            source: 'PDF Upload',
            notes: 'High repeat buyer potential',
          },
          {
            businessName: 'Pulse Studio',
            contactPerson: 'Kabir Shah',
            phone: '9811122233',
            email: 'kabir@pulsestudio.fit',
            area: 'Indiranagar, Bengaluru',
            category: 'Fitness',
            website: '',
            companyAbout: 'Boutique reformer pilates studio.',
            pitchAngle: 'Local lead-gen ads for trial passes.',
            estimatedValue: 50000,
            source: 'PDF Upload',
            notes: '',
          },
        ],
      }),
      '```',
    ].join('\n');

    const result = normalizeAnalyzedLeadList(raw, 'Referral / Partner');
    assert.equal(result.documentSummary, '2 Mumbai skincare & fitness leads');
    assert.equal(result.leads.length, 2);
    assert.equal(result.leads[0].area, 'Juhu, Mumbai');
    assert.equal(result.leads[1].pitchAngle, 'Local lead-gen ads for trial passes.');
  });
});

describe('handleLeadAnalyzeRequest', () => {
  it('returns 400 when neither fileBase64 nor textContent is sent', async () => {
    const res = await handleLeadAnalyzeRequest({}, '10.0.0.1');
    assert.equal(res.status, 400);
  });

  it('returns 413 when document payload exceeds size cap', async () => {
    const hugeBase64 = 'A'.repeat(MAX_DOCUMENT_BASE64_BYTES + 10);
    const res = await handleLeadAnalyzeRequest(
      {
        fileName: 'huge.pdf',
        mimeType: 'application/pdf',
        fileBase64: hugeBase64,
      },
      '10.0.0.2',
    );
    assert.equal(res.status, 413);
  });

  it('calls Interactions API with gemini-4-hydrogen and store:false when AI client is provided', async () => {
    let capturedParams: Record<string, unknown> | null = null;
    const fakeAi = {
      interactions: {
        create: async (params: Record<string, unknown>) => {
          capturedParams = params;
          return {
            output_text: JSON.stringify({
              documentSummary: '1 extracted lead',
              leads: [
                {
                  businessName: 'Chai & Co.',
                  contactPerson: 'Vikram Sethi',
                  phone: '+91 99887 76655',
                  email: 'vikram@chaiandco.in',
                  area: 'Koramangala, Bengaluru',
                  category: 'F&B',
                  website: 'https://chaiandco.in',
                  companyAbout: 'Modern craft tea chain with 4 outlets.',
                  pitchAngle: 'Store-visit footfall Meta Ads + Creator Reels.',
                  estimatedValue: 60000,
                  source: 'Referral / Partner',
                  notes: 'Expanding to 2 more stores',
                },
              ],
            }),
          };
        },
      },
    } as unknown as GoogleGenAI;

    const pdfBytes = Buffer.from('%PDF-1.4\n(Chai & Co.) Tj\n').toString('base64');
    const res = await handleLeadAnalyzeRequest(
      {
        fileName: 'prospects.pdf',
        mimeType: 'application/pdf',
        fileBase64: pdfBytes,
        textContent: 'Chai & Co. | Vikram Sethi | +91 99887 76655 | vikram@chaiandco.in | Koramangala',
        agencyName: 'Desi Muchads',
        defaultSource: 'Referral / Partner',
      },
      '10.0.0.3',
      fakeAi,
    );

    assert.equal(res.status, 200);
    assert.ok(capturedParams);
    assert.equal((capturedParams as Record<string, unknown>).model, LEAD_ANALYZER_MODEL);
    assert.equal((capturedParams as Record<string, unknown>).store, false);
    assert.equal(res.body.totalExtracted, 1);
    const leads = res.body.leads as Array<Record<string, unknown>>;
    assert.equal(leads[0].businessName, 'Chai & Co.');
    assert.equal(leads[0].area, 'Koramangala, Bengaluru');
    assert.equal(leads[0].pitchAngle, 'Store-visit footfall Meta Ads + Creator Reels.');
  });

  it('returns 503 gracefully when GEMINI_API_KEY is absent and no client injected', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const res = await handleLeadAnalyzeRequest(
        { fileName: 'leads.txt', textContent: 'BrewLab 9820123456' },
        '10.0.0.4',
      );
      assert.equal(res.status, 503);
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });
});
