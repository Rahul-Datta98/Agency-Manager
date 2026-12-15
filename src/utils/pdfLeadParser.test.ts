import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { extractPdfTextLines, parseExtractedPdfLinesToLeads } from './pdfLeadParser';

describe('PDF Lead Sheet Parser (Uncompressed & FlateDecode Compressed)', () => {
  it('extracts tabular pipe/CSV leads from uncompressed PDF content streams', async () => {
    const fakePdf = `%PDF-1.4
1 0 obj << /Type /Catalog >> endobj
BT /F1 12 Tf
(Business Name | Contact | Phone | Area | Est Value) Tj T*
(Chai Craft | Ritu Verma | +91 98201 11223 | Bandra West | 45000) Tj T*
(Urban Glow Salon | Meera Shah | 9876543210 | Indiranagar | 60k) Tj T*
ET
%%EOF`;

    const bytes = new TextEncoder().encode(fakePdf);
    const { lines } = await extractPdfTextLines(bytes);
    const leads = parseExtractedPdfLinesToLeads(lines, {
      ownerId: 'ws_1',
      defaultSource: 'Cold Call',
      defaultGeneratedBy: 'Priya',
    });

    assert.equal(leads.length, 2);
    assert.equal(leads[0].businessName, 'Chai Craft');
    assert.equal(leads[0].contactPerson, 'Ritu Verma');
    assert.equal(leads[0].phone, '+91 98201 11223');
    assert.equal(leads[0].area, 'Bandra West');
    assert.equal(leads[0].estimatedValue, 45000);
    assert.equal(leads[1].businessName, 'Urban Glow Salon');
    assert.equal(leads[1].estimatedValue, 60000);
  });

  it('decompresses FlateDecode streams (like Excel / Google Sheets PDF exports) and extracts key-value & phone leads', async () => {
    const streamBody = `BT /F1 10 Tf
(Business: BrewHouse Roasters) Tj T*
(Contact: Rohan Kapoor) Tj T*
(Phone: +91 98111 22334) Tj T*
(Email: rohan@brewhouse.in) Tj T*
(Area: Koramangala) Tj T*
(Business: FitPulse Studio) Tj T*
(Phone: 9822233445) Tj T*
(Area: Pune) Tj T*
ET`;

    const compressed = deflateSync(Buffer.from(streamBody, 'latin1'));
    const prefix = Buffer.from(
      `%PDF-1.4\n1 0 obj\n<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`,
      'latin1',
    );
    const suffix = Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1');
    const fullPdf = Buffer.concat([prefix, compressed, suffix]);

    const { lines, decompressedStreams } = await extractPdfTextLines(new Uint8Array(fullPdf));
    assert.equal(decompressedStreams, 1);

    const leads = parseExtractedPdfLinesToLeads(lines, {
      ownerId: 'ws_1',
      defaultSource: 'Referral / Partner',
    });

    assert.equal(leads.length, 2);
    assert.equal(leads[0].businessName, 'BrewHouse Roasters');
    assert.equal(leads[0].contactPerson, 'Rohan Kapoor');
    assert.equal(leads[0].phone, '+91 98111 22334');
    assert.equal(leads[0].email, 'rohan@brewhouse.in');
    assert.equal(leads[1].businessName, 'FitPulse Studio');
    assert.equal(leads[1].phone, '9822233445');
  });

  it('extracts leads from freeform directory lines containing phone numbers or emails', () => {
    const lines = [
      'Mumbai D2C Prospects List',
      '1. Saffron Bakery - +91 98333 44556 - hello@saffron.in - Andheri',
      '2. Aura Fitness Studio   9844455667   Powai   ₹35,000',
    ];
    const leads = parseExtractedPdfLinesToLeads(lines, {
      ownerId: 'ws_1',
      defaultSource: 'Cold Call',
    });
    assert.equal(leads.length, 2);
    assert.equal(leads[0].businessName, 'Saffron Bakery');
    assert.equal(leads[0].phone, '+91 98333 44556');
    assert.equal(leads[0].email, 'hello@saffron.in');
    assert.equal(leads[1].businessName, 'Aura Fitness Studio');
    assert.equal(leads[1].phone, '9844455667');
  });
});
