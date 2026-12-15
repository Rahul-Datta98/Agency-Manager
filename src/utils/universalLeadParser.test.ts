import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { parseUniversalLeadBuffer } from './universalLeadParser';

/** Helper to build a valid ZIP archive in memory (supports stored method 0 or deflate method 8) */
function buildTestZip(entries: { name: string; content: string; deflate?: boolean }[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = new TextEncoder().encode(entry.name);
    const plainBytes = new TextEncoder().encode(entry.content);
    const dataBytes = entry.deflate ? new Uint8Array(zlib.deflateRawSync(plainBytes)) : plainBytes;
    const method = entry.deflate ? 8 : 0;

    // Local file header (30 bytes + name + data)
    const lh = new Uint8Array(30 + nameBytes.length + dataBytes.length);
    const lhv = new DataView(lh.buffer);
    lhv.setUint32(0, 0x04034b50, true);
    lhv.setUint16(4, 20, true);
    lhv.setUint16(8, method, true);
    lhv.setUint32(18, dataBytes.length, true);
    lhv.setUint32(22, plainBytes.length, true);
    lhv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);
    lh.set(dataBytes, 30 + nameBytes.length);
    localParts.push(lh);

    // Central directory header (46 bytes + name)
    const cd = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(cd.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(10, method, true);
    cdv.setUint32(20, dataBytes.length, true);
    cdv.setUint32(24, plainBytes.length, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    cdParts.push(cd);

    offset += lh.length;
  }

  const cdOffset = offset;
  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const eocdv = new DataView(eocd.buffer);
  eocdv.setUint32(0, 0x06054b50, true);
  eocdv.setUint16(8, entries.length, true);
  eocdv.setUint16(10, entries.length, true);
  eocdv.setUint32(12, cdSize, true);
  eocdv.setUint32(16, cdOffset, true);

  const totalLen = offset + cdSize + 22;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of cdParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}

const OPTS = {
  ownerId: 'desi_muchads_hq',
  defaultSource: 'Referral / Partner' as const,
  defaultGeneratedBy: 'Rohan',
};

test('universal parser reads compressed Excel .xlsx workbooks with sharedStrings and cell column refs', async () => {
  const sharedStrings = `<?xml version="1.0" encoding="UTF-8"?>
    <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
      <si><t>Business Name</t></si>
      <si><t>Contact Person</t></si>
      <si><t>Phone</t></si>
      <si><t>Area</t></si>
      <si><t>Est Value</t></si>
      <si><t>Brew &amp; Bean Cafe</t></si>
      <si><t>Priya Nair</t></si>
      <si><t>Bandra West</t></si>
      <si><t>Spice Route Bistro</t></si>
      <si><t>Kabir Shah</t></si>
      <si><t>Indiranagar</t></si>
    </sst>`;

  const sheet1 = `<?xml version="1.0" encoding="UTF-8"?>
    <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
      <sheetData>
        <row r="1">
          <c r="A1" t="s"><v>0</v></c>
          <c r="B1" t="s"><v>1</v></c>
          <c r="C1" t="s"><v>2</v></c>
          <c r="D1" t="s"><v>3</v></c>
          <c r="E1" t="s"><v>4</v></c>
        </row>
        <row r="2">
          <c r="A2" t="s"><v>5</v></c>
          <c r="B2" t="s"><v>6</v></c>
          <c r="C2"><v>9820112233</v></c>
          <c r="D2" t="s"><v>7</v></c>
          <c r="E2"><v>45000</v></c>
        </row>
        <row r="3">
          <c r="A3" t="s"><v>8</v></c>
          <c r="B3" t="s"><v>9</v></c>
          <c r="C3"><v>9811445566</v></c>
          <c r="D3" t="s"><v>10</v></c>
          <c r="E3"><v>65000</v></c>
        </row>
      </sheetData>
    </worksheet>`;

  const xlsxBytes = buildTestZip([
    { name: 'xl/sharedStrings.xml', content: sharedStrings, deflate: true },
    { name: 'xl/worksheets/sheet1.xml', content: sheet1, deflate: true },
  ]);

  const res = await parseUniversalLeadBuffer(
    xlsxBytes,
    'mumbai-leads.xlsx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    OPTS,
  );

  assert.equal(res.leads.length, 2);
  assert.match(res.formatLabel, /Excel \(\.XLSX/);
  assert.equal(res.leads[0].businessName, 'Brew & Bean Cafe');
  assert.equal(res.leads[0].contactPerson, 'Priya Nair');
  assert.equal(res.leads[0].phone, '9820112233');
  assert.equal(res.leads[0].area, 'Bandra West');
  assert.equal(res.leads[0].estimatedValue, 45000);
  assert.equal(res.leads[1].businessName, 'Spice Route Bistro');
  assert.equal(res.leads[1].estimatedValue, 65000);
});

test('universal parser reads Word .docx tables and paragraphs', async () => {
  const docxXml = `<?xml version="1.0" encoding="UTF-8"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body>
        <w:tbl>
          <w:tr>
            <w:tc><w:p><w:r><w:t>Business</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>Phone</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>City</w:t></w:r></w:p></w:tc>
          </w:tr>
          <w:tr>
            <w:tc><w:p><w:r><w:t>Velvet Salon</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>+91 9876543210</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>Pune</w:t></w:r></w:p></w:tc>
          </w:tr>
        </w:tbl>
      </w:body>
    </w:document>`;

  const docxBytes = buildTestZip([{ name: 'word/document.xml', content: docxXml, deflate: true }]);
  const res = await parseUniversalLeadBuffer(
    docxBytes,
    'salon-leads.docx',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    OPTS,
  );

  assert.equal(res.leads.length, 1);
  assert.match(res.formatLabel, /Word \(\.DOCX/);
  assert.equal(res.leads[0].businessName, 'Velvet Salon');
  assert.equal(res.leads[0].phone, '+91 9876543210');
  assert.equal(res.leads[0].area, 'Pune');
});

test('universal parser handles CSV, JSON, vCard (.vcf), HTML-as-XLS, and plain text documents', async () => {
  // 1. Semicolon CSV
  const csvBytes = new TextEncoder().encode(
    'Business Name;Contact Person;Phone;Area\nChai Craft;Neha;9812345678;Jaipur',
  );
  const csvRes = await parseUniversalLeadBuffer(csvBytes, 'leads.csv', 'text/csv', OPTS);
  assert.equal(csvRes.leads.length, 1);
  assert.equal(csvRes.leads[0].businessName, 'Chai Craft');
  assert.equal(csvRes.leads[0].area, 'Jaipur');

  // 2. JSON array
  const jsonBytes = new TextEncoder().encode(
    JSON.stringify({
      leads: [
        { company: 'Neon Fitness', contact: 'Vikram', mobile: '9900112233', city: 'Delhi', budget: '55000' },
      ],
    }),
  );
  const jsonRes = await parseUniversalLeadBuffer(jsonBytes, 'leads.json', 'application/json', OPTS);
  assert.equal(jsonRes.leads.length, 1);
  assert.equal(jsonRes.leads[0].businessName, 'Neon Fitness');
  assert.equal(jsonRes.leads[0].estimatedValue, 55000);

  // 3. vCard (.vcf)
  const vcfBytes = new TextEncoder().encode(
    'BEGIN:VCARD\nVERSION:3.0\nFN:Ananya Rao\nORG:Lotus Interiors\nTEL:+919820334455\nEMAIL:ananya@lotus.in\nEND:VCARD',
  );
  const vcfRes = await parseUniversalLeadBuffer(vcfBytes, 'contacts.vcf', 'text/vcard', OPTS);
  assert.equal(vcfRes.leads.length, 1);
  assert.equal(vcfRes.leads[0].businessName, 'Lotus Interiors');
  assert.equal(vcfRes.leads[0].contactPerson, 'Ananya Rao');
  assert.equal(vcfRes.leads[0].phone, '+919820334455');

  // 4. HTML table exported as .xls (very common from Tally / CRM portals)
  const htmlXlsBytes = new TextEncoder().encode(
    '<html><body><table><tr><th>Company</th><th>Phone</th><th>City</th></tr><tr><td>Kala Jewellery</td><td>9833001122</td><td>Surat</td></tr></table></body></html>',
  );
  const htmlRes = await parseUniversalLeadBuffer(htmlXlsBytes, 'portal-export.xls', 'application/vnd.ms-excel', OPTS);
  assert.equal(htmlRes.leads.length, 1);
  assert.equal(htmlRes.leads[0].businessName, 'Kala Jewellery');
  assert.equal(htmlRes.leads[0].area, 'Surat');

  // 5. Plain text unstructured notes
  const txtBytes = new TextEncoder().encode(
    '1. Roast & Co - +91 9845001122 - hello@roast.in\n2. Pixel Craft Studio | 9765432109 | Mumbai',
  );
  const txtRes = await parseUniversalLeadBuffer(txtBytes, 'notes.txt', 'text/plain', OPTS);
  assert.equal(txtRes.leads.length, 2);
  assert.equal(txtRes.leads[0].businessName, 'Roast & Co');
  assert.equal(txtRes.leads[1].phone, '9765432109');
});
