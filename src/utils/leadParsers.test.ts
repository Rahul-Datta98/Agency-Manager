import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseSpreadsheetPasteOrCsv } from './leadSheetUtils';
import { parseExtractedPdfLinesToLeads } from './pdfLeadParser';
import { parseUniversalLeadBuffer } from './universalLeadParser';

describe('Lead Sheet CSV, PDF & Universal Parsers', () => {
  it('parses CSV columns including area, phone, email, companyAbout, and pitchAngle', () => {
    const csv = [
      'Business Name,Contact Person,Phone,Email,Area,Category,About Company,What to Pitch',
      'Kala Ghoda Espresso,Siddharth Nair,+91 98201 99887,sid@kgcoffee.in,Fort Mumbai,Cafe,Specialty coffee & bakery house,Daily Reels + Google Maps SEO',
    ].join('\n');

    const res = parseSpreadsheetPasteOrCsv(csv, {
      ownerId: 'desi_muchads_hq',
      defaultSource: 'Cold Call',
    });

    assert.equal(res.leads.length, 1);
    assert.equal(res.leads[0].businessName, 'Kala Ghoda Espresso');
    assert.equal(res.leads[0].phone, '+91 98201 99887');
    assert.equal(res.leads[0].email, 'sid@kgcoffee.in');
    assert.equal(res.leads[0].area, 'Fort Mumbai');
    assert.equal(res.leads[0].companyAbout, 'Specialty coffee & bakery house');
    assert.equal(res.leads[0].pitchAngle, 'Daily Reels + Google Maps SEO');
  });

  it('extracts multi-line PDF key-value blocks with area, about, and pitch angle', () => {
    const lines = [
      'Business: Velvet Loom Studio',
      'Contact: Meera Joshi',
      'Phone: +91 98765 43210',
      'Email: meera@velvetloom.in',
      'Area: Indiranagar, Bengaluru',
      'About Brand: Handloom ethnic wear boutique targeting festive shoppers.',
      'What to Pitch: Festive Lookbook shoots + Meta Carousel Ads.',
      'Business: Urban Paws Vet',
      'Phone: +91 91234 56789',
      'Email: care@urbanpaws.in',
      'Area: Koregaon Park, Pune',
      'About Company: 24x7 pet clinic & grooming lounge.',
      'Pitch: Local Google Search Ads + Grooming subscription campaign.',
    ];

    const leads = parseExtractedPdfLinesToLeads(lines, {
      ownerId: 'desi_muchads_hq',
      defaultSource: 'Referral / Partner',
    });

    assert.equal(leads.length, 2);
    assert.equal(leads[0].businessName, 'Velvet Loom Studio');
    assert.equal(leads[0].area, 'Indiranagar, Bengaluru');
    assert.equal(
      leads[0].companyAbout,
      'Handloom ethnic wear boutique targeting festive shoppers.',
    );
    assert.equal(leads[0].pitchAngle, 'Festive Lookbook shoots + Meta Carousel Ads.');
    assert.equal(leads[1].email, 'care@urbanpaws.in');
    assert.equal(leads[1].area, 'Koregaon Park, Pune');
  });

  it('parses JSON lead buffers with companyAbout, pitchAngle, and rawFullText populated', async () => {
    const payload = JSON.stringify([
      {
        businessName: 'FitBox Kitchen',
        contactPerson: 'Rohan Malhotra',
        phone: '9911002233',
        email: 'rohan@fitbox.co',
        area: 'CyberHub, Gurugram',
        aboutBrand: 'Macro-counted corporate lunch subscriptions.',
        whatToPitch: 'B2B LinkedIn outreach + Instagram transformation Reels.',
      },
    ]);
    const bytes = new TextEncoder().encode(payload);
    const parsed = await parseUniversalLeadBuffer(bytes, 'leads.json', 'application/json', {
      ownerId: 'desi_muchads_hq',
    });

    assert.equal(parsed.formatKind, 'json');
    assert.equal(parsed.leads.length, 1);
    assert.equal(parsed.leads[0].area, 'CyberHub, Gurugram');
    assert.equal(parsed.leads[0].companyAbout, 'Macro-counted corporate lunch subscriptions.');
    assert.equal(
      parsed.leads[0].pitchAngle,
      'B2B LinkedIn outreach + Instagram transformation Reels.',
    );
    assert.ok((parsed.rawFullText ?? '').includes('FitBox Kitchen'));
  });
});
