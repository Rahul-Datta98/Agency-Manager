import type { LeadContact, LeadContactSource } from '../types/erp';
import {
  LEAD_SHEET_MAX_IMPORT_ROWS,
  normalizeLeadSource,
  normalizeLeadStatus,
  parseEstimatedValue,
  parseSpreadsheetPasteOrCsv,
  sanitizeLeadContact,
} from './leadSheetUtils';
import {
  extractPdfTextLines,
  parseExtractedPdfLinesToLeads,
} from './pdfLeadParser';
import { sanitizeText } from './erpCalculations';

export interface UniversalLeadParseOptions {
  ownerId: string;
  defaultSource?: LeadContactSource;
  defaultGeneratedBy?: string;
  maxRows?: number;
}

export type UniversalLeadFormatKind =
  | 'pdf'
  | 'image'
  | 'spreadsheet'
  | 'docx'
  | 'json'
  | 'vcard'
  | 'html'
  | 'text'
  | 'binary';

export interface UniversalLeadParseResult {
  leads: LeadContact[];
  formatLabel: string;
  formatKind?: UniversalLeadFormatKind;
  rawPreviewText: string;
  rawFullText?: string;
  truncatedCount: number;
  warning?: string;
}

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB upload limit
const MAX_ZIP_ENTRIES = 250;
const MAX_ZIP_ENTRY_BYTES = 15 * 1024 * 1024;
const MAX_ZIP_TOTAL_BYTES = 20 * 1024 * 1024;

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    });
}

async function inflateRawBytes(compressed: Uint8Array, capBytes = MAX_ZIP_ENTRY_BYTES): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is unavailable in this environment.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const writePromise = writer
    .write(compressed as unknown as BufferSource)
    .then(() => writer.close())
    .catch(() => undefined);

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > capBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error('Document exceeded safe uncompressed size limit.');
      }
      chunks.push(value);
    }
  }
  await writePromise;

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function isZipSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06)
  );
}

function isPdfSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 // F
  );
}

/**
 * Pure TypeScript ZIP reader with strict entry & uncompressed-size caps (zip-bomb safe).
 * Extracts only files matching `filterName`.
 */
export async function extractZipTextEntries(
  bytes: Uint8Array,
  filterName: (name: string) => boolean,
): Promise<Map<string, string>> {
  const entries = new Map<string, string>();
  if (!isZipSignature(bytes) || bytes.length < 22) return entries;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  const searchFloor = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= searchFloor; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return entries;

  const totalEntries = Math.min(view.getUint16(eocdOffset + 10, true), MAX_ZIP_ENTRIES);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset >= bytes.length) return entries;

  const decoder = new TextDecoder('utf-8', { fatal: false });
  let ptr = cdOffset;
  let totalUncompressed = 0;

  for (let idx = 0; idx < totalEntries && ptr + 46 <= bytes.length; idx += 1) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const uncompressedSize = view.getUint32(ptr + 24, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localOffset = view.getUint32(ptr + 42, true);

    const nameStart = ptr + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > bytes.length) break;
    const entryName = decoder.decode(bytes.subarray(nameStart, nameEnd));
    ptr = nameEnd + extraLen + commentLen;

    if (!filterName(entryName)) continue;
    if (uncompressedSize > MAX_ZIP_ENTRY_BYTES) continue;
    if (totalUncompressed + uncompressedSize > MAX_ZIP_TOTAL_BYTES) break;
    if (localOffset + 30 > bytes.length) continue;
    if (view.getUint32(localOffset, true) !== 0x04034b50) continue;

    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) continue;

    const rawSlice = bytes.subarray(dataStart, dataEnd);
    try {
      let plainBytes: Uint8Array;
      if (method === 0) {
        plainBytes = rawSlice;
      } else if (method === 8) {
        plainBytes = await inflateRawBytes(rawSlice, MAX_ZIP_ENTRY_BYTES);
      } else {
        continue;
      }
      totalUncompressed += plainBytes.byteLength;
      if (totalUncompressed > MAX_ZIP_TOTAL_BYTES) break;
      entries.set(entryName, decoder.decode(plainBytes));
    } catch {
      // Skip malformed entry safely
    }
  }

  return entries;
}

function excelColLettersToIndex(letters: string): number {
  let idx = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i += 1) {
    const code = upper.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      idx = idx * 26 + (code - 64);
    }
  }
  return Math.max(0, idx - 1);
}

function parseSharedStringsXml(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/gi;
  let match: RegExpExecArray | null = siRegex.exec(xml);
  while (match !== null) {
    const block = match[1];
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/gi;
    let tMatch: RegExpExecArray | null = tRegex.exec(block);
    let combined = '';
    while (tMatch !== null) {
      combined += decodeXmlEntities(tMatch[1]);
      tMatch = tRegex.exec(block);
    }
    strings.push(combined.replace(/\r?\n/g, ' ').trim());
    match = siRegex.exec(xml);
  }
  return strings;
}

function parseWorksheetXmlRows(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/gi;
  let rowMatch: RegExpExecArray | null = rowRegex.exec(xml);
  while (rowMatch !== null) {
    const rowBody = rowMatch[1];
    const cells: string[] = [];
    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gi;
    let cellMatch: RegExpExecArray | null = cellRegex.exec(rowBody);
    let sequentialCol = 0;
    while (cellMatch !== null) {
      const attrs = cellMatch[1] ?? '';
      const inner = cellMatch[2] ?? '';

      const refMatch = /\br=["']([A-Z]+)\d+["']/i.exec(attrs);
      const colIdx = refMatch ? excelColLettersToIndex(refMatch[1]) : sequentialCol;
      sequentialCol = colIdx + 1;

      const typeMatch = /\bt=["']([^"']+)["']/i.exec(attrs);
      const cellType = typeMatch ? typeMatch[1] : '';

      let val = '';
      if (cellType === 'inlineStr') {
        const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/gi;
        let tm: RegExpExecArray | null = tRegex.exec(inner);
        while (tm !== null) {
          val += decodeXmlEntities(tm[1]);
          tm = tRegex.exec(inner);
        }
      } else {
        const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/i.exec(inner);
        const rawV = vMatch ? decodeXmlEntities(vMatch[1]).trim() : '';
        if (cellType === 's') {
          const idx = Number(rawV);
          val = Number.isInteger(idx) && idx >= 0 && idx < sharedStrings.length
            ? sharedStrings[idx]
            : '';
        } else if (cellType === 'b') {
          val = rawV === '1' ? 'TRUE' : 'FALSE';
        } else {
          val = rawV;
        }
      }

      if (colIdx < 60) {
        cells[colIdx] = val.replace(/[\r\n\t]+/g, ' ').trim();
      }
      cellMatch = cellRegex.exec(rowBody);
    }

    for (let i = 0; i < cells.length; i += 1) {
      if (cells[i] === undefined) cells[i] = '';
    }
    if (cells.some((c) => c.length > 0)) {
      rows.push(cells);
    }
    if (rows.length >= 2000) break;
    rowMatch = rowRegex.exec(xml);
  }
  return rows;
}

function rowsToTsv(rows: string[][]): string {
  return rows
    .map((r) => r.map((c) => c.replace(/\t+/g, ' ').replace(/\r?\n/g, ' ').trim()).join('\t'))
    .join('\n');
}

function parseOdsContentXml(xml: string): string[][] {
  const rows: string[][] = [];
  const rowRegex = /<table:table-row\b[^>]*>([\s\S]*?)<\/table:table-row>/gi;
  let rm: RegExpExecArray | null = rowRegex.exec(xml);
  while (rm !== null) {
    const body = rm[1];
    const rowCells: string[] = [];
    const cellRegex = /<table:table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:table-cell>)/gi;
    let cm: RegExpExecArray | null = cellRegex.exec(body);
    while (cm !== null) {
      const attrs = cm[1] ?? '';
      const inner = cm[2] ?? '';
      const repeatMatch = /table:number-columns-repeated=["'](\d+)["']/i.exec(attrs);
      const repeat = Math.min(20, Math.max(1, repeatMatch ? Number(repeatMatch[1]) : 1));

      const pParts: string[] = [];
      const pRegex = /<text:p\b[^>]*>([\s\S]*?)<\/text:p>/gi;
      let pm: RegExpExecArray | null = pRegex.exec(inner);
      while (pm !== null) {
        const plain = decodeXmlEntities(pm[1].replace(/<[^>]+>/g, '')).trim();
        if (plain) pParts.push(plain);
        pm = pRegex.exec(inner);
      }
      const cellText = pParts.join(' ');
      if (cellText || rowCells.length < 40) {
        for (let r = 0; r < repeat && rowCells.length < 60; r += 1) {
          rowCells.push(cellText);
        }
      }
      cm = cellRegex.exec(body);
    }
    while (rowCells.length > 0 && rowCells[rowCells.length - 1] === '') {
      rowCells.pop();
    }
    if (rowCells.some((c) => c.length > 0)) {
      rows.push(rowCells);
    }
    if (rows.length >= 2000) break;
    rm = rowRegex.exec(xml);
  }
  return rows;
}

function parseDocxDocumentXml(xml: string): { tableRows: string[][]; lines: string[] } {
  const tableRows: string[][] = [];
  const trRegex = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/gi;
  let trm: RegExpExecArray | null = trRegex.exec(xml);
  while (trm !== null) {
    const cells: string[] = [];
    const tcRegex = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/gi;
    let tcm: RegExpExecArray | null = tcRegex.exec(trm[1]);
    while (tcm !== null) {
      const tParts: string[] = [];
      const tRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi;
      let tm: RegExpExecArray | null = tRegex.exec(tcm[1]);
      while (tm !== null) {
        tParts.push(decodeXmlEntities(tm[1]));
        tm = tRegex.exec(tcm[1]);
      }
      cells.push(tParts.join('').replace(/\s+/g, ' ').trim());
      tcm = tcRegex.exec(trm[1]);
    }
    if (cells.some((c) => c.length > 0)) {
      tableRows.push(cells);
    }
    trm = trRegex.exec(xml);
  }

  const lines: string[] = [];
  const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi;
  let pm: RegExpExecArray | null = pRegex.exec(xml);
  while (pm !== null) {
    const normalized = pm[1]
      .replace(/<w:tab\s*\/>/gi, '\t')
      .replace(/<w:br\b[^>]*\/>/gi, '\n');
    const pieces: string[] = [];
    const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|(\t|\n)/gi;
    let tm: RegExpExecArray | null = tokenRegex.exec(normalized);
    while (tm !== null) {
      if (tm[1] !== undefined) pieces.push(decodeXmlEntities(tm[1]));
      else if (tm[2] !== undefined) pieces.push(tm[2]);
      tm = tokenRegex.exec(normalized);
    }
    const text = pieces.join('');
    for (const sub of text.split('\n')) {
      const clean = sub.replace(/[ ]{2,}/g, ' ').trim();
      if (clean) lines.push(clean);
    }
    pm = pRegex.exec(xml);
  }

  return { tableRows, lines };
}

function parseJsonToLeads(
  rawText: string,
  options: UniversalLeadParseOptions,
): { leads: LeadContact[]; truncatedCount: number } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return null;
  }

  let items: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    items = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    for (const key of ['leads', 'leadContacts', 'contacts', 'data', 'rows', 'records', 'items', 'clients']) {
      if (Array.isArray(obj[key])) {
        items = obj[key] as unknown[];
        break;
      }
    }
    if (!items) {
      items = [obj];
    }
  }
  if (!items || items.length === 0) return null;

  const maxRows = Math.max(1, Math.min(LEAD_SHEET_MAX_IMPORT_ROWS, options.maxRows ?? LEAD_SHEET_MAX_IMPORT_ROWS));
  const defaultSource = options.defaultSource ?? 'Other';
  const defaultGeneratedBy = sanitizeText(options.defaultGeneratedBy ?? '', 100);

  const pickStr = (rec: Record<string, unknown>, keys: string[]): string => {
    const lowerMap = new Map<string, unknown>();
    for (const [k, v] of Object.entries(rec)) {
      lowerMap.set(k.toLowerCase().replace(/[^a-z0-9]/g, ''), v);
    }
    for (const k of keys) {
      const val = lowerMap.get(k);
      if (typeof val === 'string' && val.trim()) return val.trim();
      if (typeof val === 'number' && Number.isFinite(val)) return String(val);
    }
    return '';
  };

  const leads: LeadContact[] = [];
  let truncatedCount = 0;

  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    if (leads.length >= maxRows) {
      truncatedCount += 1;
      continue;
    }
    const rec = item as Record<string, unknown>;
    const businessName = pickStr(rec, [
      'businessname', 'companyname', 'company', 'business', 'brand', 'clientname', 'client', 'leadname', 'organization', 'org', 'name',
    ]);
    const contactPerson = pickStr(rec, ['contactperson', 'contactname', 'contact', 'person', 'poc', 'founder', 'manager']);
    const phone = pickStr(rec, ['phone', 'phonenumber', 'mobile', 'mobilenumber', 'whatsapp', 'tel', 'telephone', 'number']);
    const email = pickStr(rec, ['email', 'emailaddress', 'mail']);
    const area = pickStr(rec, ['area', 'city', 'location', 'address', 'locality', 'region']);
    const category = pickStr(rec, ['category', 'niche', 'industry', 'sector', 'type']);
    const sourceRaw = pickStr(rec, ['source', 'leadsource', 'channel', 'platform']);
    const generatedBy = pickStr(rec, ['generatedby', 'referredby', 'assignedto', 'owner', 'rep', 'salesrep']) || defaultGeneratedBy;
    const statusRaw = pickStr(rec, ['status', 'stage', 'state']);
    const followUpDate = pickStr(rec, ['followupdate', 'followup', 'nextcall', 'duedate']);
    const estValRaw = pickStr(rec, ['estimatedvalue', 'estvalue', 'value', 'budget', 'retainer', 'amount', 'dealvalue']);
    const website = pickStr(rec, ['website', 'url', 'link', 'instagram', 'social']);
    const companyAbout = pickStr(rec, ['companyabout', 'aboutcompany', 'aboutbrand', 'about', 'companyoverview', 'overview', 'companydetails', 'brandinfo']);
    const pitchAngle = pickStr(rec, ['pitchangle', 'pitch', 'whattopitch', 'salespitch', 'proposal', 'recommendedpitch']);
    const notes = pickStr(rec, ['notes', 'note', 'remarks', 'comments', 'description', 'details']);

    const fallbackName = businessName || contactPerson || phone || email;
    if (!fallbackName) continue;

    leads.push(
      sanitizeLeadContact(
        {
          businessName: fallbackName,
          contactPerson,
          phone,
          email,
          area,
          category,
          source: normalizeLeadSource(sourceRaw, defaultSource),
          generatedBy,
          status: normalizeLeadStatus(statusRaw, 'new'),
          followUpDate,
          estimatedValue: parseEstimatedValue(estValRaw),
          website,
          companyAbout,
          pitchAngle,
          notes,
        },
        options.ownerId,
      ),
    );
  }

  return { leads, truncatedCount };
}

function parseVcfToLeads(
  rawText: string,
  options: UniversalLeadParseOptions,
): { leads: LeadContact[]; truncatedCount: number } {
  const maxRows = Math.max(1, Math.min(LEAD_SHEET_MAX_IMPORT_ROWS, options.maxRows ?? LEAD_SHEET_MAX_IMPORT_ROWS));
  const defaultSource = options.defaultSource ?? 'Other';
  const defaultGeneratedBy = sanitizeText(options.defaultGeneratedBy ?? '', 100);

  // Unfold RFC 6350 continuation lines
  const unfolded = rawText.replace(/\r?\n[ \t]/g, '');
  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const leads: LeadContact[] = [];
  let truncatedCount = 0;

  for (const card of cards) {
    if (leads.length >= maxRows) {
      truncatedCount += 1;
      continue;
    }
    const lines = card.split(/\r?\n/);
    let fn = '';
    let org = '';
    let phone = '';
    let email = '';
    let area = '';
    let website = '';
    let notes = '';

    for (const line of lines) {
      if (/^END:VCARD/i.test(line)) break;
      const colonIdx = line.indexOf(':');
      if (colonIdx <= 0) continue;
      const key = line.slice(0, colonIdx).toUpperCase().split(';')[0];
      const val = line.slice(colonIdx + 1).trim();
      if (!val) continue;
      if (key === 'FN' && !fn) fn = val;
      else if (key === 'ORG' && !org) org = val.split(';')[0].trim();
      else if (key === 'TEL' && !phone) phone = val;
      else if (key === 'EMAIL' && !email) email = val;
      else if (key === 'ADR' && !area) {
        area = val
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean)
          .join(', ');
      } else if (key === 'URL' && !website) website = val;
      else if (key === 'NOTE' && !notes) notes = val.replace(/\\n/g, ' ');
    }

    const businessName = org || fn || phone || email;
    if (!businessName) continue;

    leads.push(
      sanitizeLeadContact(
        {
          businessName,
          contactPerson: org && fn && fn !== org ? fn : '',
          phone,
          email,
          area,
          source: defaultSource,
          generatedBy: defaultGeneratedBy,
          website,
          notes,
        },
        options.ownerId,
      ),
    );
  }

  return { leads, truncatedCount };
}

function extractMarkupTableRows(markup: string): string[][] {
  const cleaned = markup
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');

  // 1. HTML tables (<tr> -> <th>/<td>)
  const htmlRows: string[][] = [];
  const trRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let trm: RegExpExecArray | null = trRegex.exec(cleaned);
  while (trm !== null) {
    const cells: string[] = [];
    const tdRegex = /<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi;
    let tdm: RegExpExecArray | null = tdRegex.exec(trm[1]);
    while (tdm !== null) {
      const text = decodeXmlEntities(tdm[1].replace(/<[^>]+>/g, ' '))
        .replace(/\s+/g, ' ')
        .trim();
      cells.push(text);
      tdm = tdRegex.exec(trm[1]);
    }
    if (cells.some((c) => c.length > 0)) htmlRows.push(cells);
    trm = trRegex.exec(cleaned);
  }
  if (htmlRows.length > 0) return htmlRows;

  // 2. Excel SpreadsheetML XML (<Row> -> <Cell> -> <Data>)
  const xmlRows: string[][] = [];
  const rowRegex = /<Row\b[^>]*>([\s\S]*?)<\/Row>/gi;
  let rm: RegExpExecArray | null = rowRegex.exec(cleaned);
  while (rm !== null) {
    const cells: string[] = [];
    const cellRegex = /<Cell\b[^>]*>([\s\S]*?)<\/Cell>/gi;
    let cm: RegExpExecArray | null = cellRegex.exec(rm[1]);
    while (cm !== null) {
      const dataMatch = /<Data\b[^>]*>([\s\S]*?)<\/Data>/i.exec(cm[1]);
      const text = decodeXmlEntities(
        (dataMatch ? dataMatch[1] : cm[1]).replace(/<[^>]+>/g, ' '),
      )
        .replace(/\s+/g, ' ')
        .trim();
      cells.push(text);
      cm = cellRegex.exec(rm[1]);
    }
    if (cells.some((c) => c.length > 0)) xmlRows.push(cells);
    rm = rowRegex.exec(cleaned);
  }
  return xmlRows;
}

function stripRtfToPlainText(rtf: string): string {
  return rtf
    .replace(/\{\\\*[^{}]*\}/g, ' ')
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\line\b/g, '\n')
    .replace(/\\tab\b/g, '\t')
    .replace(/\\'([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/[{}]/g, '')
    .replace(/\r/g, '');
}

function extractReadableRunsFromBinary(bytes: Uint8Array): string[] {
  const lines: string[] = [];
  const limit = Math.min(bytes.length, 2_000_000);

  // Pass 1: ASCII / Latin-1 runs
  let run = '';
  for (let i = 0; i < limit; i += 1) {
    const b = bytes[i];
    if ((b >= 32 && b <= 126) || b === 9) {
      run += String.fromCharCode(b);
    } else {
      const clean = run.replace(/[ ]{2,}/g, ' ').trim();
      if (clean.length >= 4 && /[a-zA-Z0-9]/.test(clean)) {
        lines.push(clean);
      }
      run = '';
      if (lines.length >= 2500) break;
    }
  }

  // Pass 2: UTF-16LE runs (used by legacy Microsoft Word .doc and Excel BIFF8 .xls)
  let uRun = '';
  for (let i = 0; i + 1 < limit; i += 2) {
    const lo = bytes[i];
    const hi = bytes[i + 1];
    if (hi === 0 && ((lo >= 32 && lo <= 126) || lo === 9)) {
      uRun += String.fromCharCode(lo);
    } else {
      const clean = uRun.replace(/[ ]{2,}/g, ' ').trim();
      if (clean.length >= 4 && /[a-zA-Z0-9]/.test(clean)) {
        lines.push(clean);
      }
      uRun = '';
      if (lines.length >= 4500) break;
    }
  }

  return lines;
}

function parseRowsOrFallback(
  rows: string[][],
  options: UniversalLeadParseOptions,
): { leads: LeadContact[]; rawPreviewText: string; rawFullText: string; truncatedCount: number } {
  const tsv = rowsToTsv(rows);
  const parsed = parseSpreadsheetPasteOrCsv(tsv, options);
  if (parsed.leads.length > 0) {
    return {
      leads: parsed.leads,
      rawPreviewText: tsv.slice(0, 8000),
      rawFullText: tsv.slice(0, 150_000),
      truncatedCount: parsed.truncatedCount,
    };
  }
  const flatLines = rows.map((r) => r.filter(Boolean).join(' | ')).filter(Boolean);
  const fallbackLeads = parseExtractedPdfLinesToLeads(flatLines, options);
  return {
    leads: fallbackLeads,
    rawPreviewText: tsv.slice(0, 8000),
    rawFullText: tsv.slice(0, 150_000),
    truncatedCount: 0,
  };
}

function parsePlainOrDelimitedText(
  rawText: string,
  options: UniversalLeadParseOptions,
): { leads: LeadContact[]; label: string; rawPreviewText: string; rawFullText: string; truncatedCount: number } {
  const text = rawText.replace(/^\uFEFF/, '');
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { leads: [], label: 'Text Document', rawPreviewText: '', rawFullText: '', truncatedCount: 0 };
  }

  // Check if semicolon-delimited CSV (common in European Excel exports)
  const firstLine = lines[0];
  if (!firstLine.includes('\t') && !firstLine.includes(',') && firstLine.split(';').length >= 3) {
    const asTsv = lines
      .map((l) =>
        l
          .split(';')
          .map((c) => c.trim())
          .join('\t'),
      )
      .join('\n');
    const parsed = parseSpreadsheetPasteOrCsv(asTsv, options);
    if (parsed.leads.length > 0) {
      return {
        leads: parsed.leads,
        label: 'CSV (Semicolon-Separated)',
        rawPreviewText: asTsv.slice(0, 8000),
        rawFullText: asTsv.slice(0, 150_000),
        truncatedCount: parsed.truncatedCount,
      };
    }
  }

  // Check if clearly tabular (TSV or CSV with >= 2 columns)
  const hasTabs = lines.some((l) => l.includes('\t'));
  const hasCommas = lines.filter((l) => l.includes(',')).length >= Math.max(1, Math.floor(lines.length * 0.5));
  if (hasTabs || hasCommas) {
    const parsed = parseSpreadsheetPasteOrCsv(text, options);
    if (parsed.leads.length > 0) {
      return {
        leads: parsed.leads,
        label: parsed.delimiter === '\t' ? 'TSV / Spreadsheet' : 'CSV Spreadsheet',
        rawPreviewText: text.slice(0, 8000),
        rawFullText: text.slice(0, 150_000),
        truncatedCount: parsed.truncatedCount,
      };
    }
  }

  // Otherwise use smart line/key-value/pipe/directory extractor
  const smartLeads = parseExtractedPdfLinesToLeads(lines, options);
  if (smartLeads.length > 0) {
    const joined = lines.join('\n');
    return {
      leads: smartLeads,
      label: 'Document Text Extractor',
      rawPreviewText: joined.slice(0, 8000),
      rawFullText: joined.slice(0, 150_000),
      truncatedCount: 0,
    };
  }

  // Last resort: single-column spreadsheet parse
  const fallback = parseSpreadsheetPasteOrCsv(text, options);
  return {
    leads: fallback.leads,
    label: 'Text Document',
    rawPreviewText: text.slice(0, 8000),
    rawFullText: text.slice(0, 150_000),
    truncatedCount: fallback.truncatedCount,
  };
}

/**
 * Pure buffer-based universal lead document parser (testable in Node.js & Browser).
 * Supports: CSV, TSV, XLSX, XLS, ODS, PDF, DOCX, DOC, RTF, JSON, VCF (vCard), HTML, XML, TXT, MD, and any text/binary document.
 */
export async function parseUniversalLeadBuffer(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string,
  options: UniversalLeadParseOptions,
): Promise<UniversalLeadParseResult> {
  if (!bytes || bytes.length === 0) {
    return {
      leads: [],
      formatLabel: 'Empty File',
      rawPreviewText: '',
      truncatedCount: 0,
      warning: 'The selected file is empty.',
    };
  }
  if (bytes.length > MAX_UPLOAD_BYTES) {
    return {
      leads: [],
      formatLabel: 'Oversized File',
      rawPreviewText: '',
      truncatedCount: 0,
      warning: 'File exceeds the 15 MB upload limit. Please split it into smaller batches.',
    };
  }

  const lower = (fileName || '').toLowerCase().trim();
  const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.')) : '';
  const mime = (mimeType || '').toLowerCase();

  // 1. PDF (.pdf or %PDF signature)
  if (ext === '.pdf' || mime === 'application/pdf' || isPdfSignature(bytes)) {
    const { lines, decompressedStreams } = await extractPdfTextLines(bytes);
    const leads = parseExtractedPdfLinesToLeads(lines, options);
    const joinedText = lines.join('\n');
    const formatLabel =
      decompressedStreams > 0
        ? `PDF (${decompressedStreams} stream${decompressedStreams === 1 ? '' : 's'})`
        : 'PDF Document';
    return {
      leads,
      formatLabel,
      formatKind: 'pdf',
      rawPreviewText: joinedText.slice(0, 8000),
      rawFullText: joinedText.slice(0, 150_000),
      truncatedCount: 0,
      warning:
        leads.length === 0
          ? lines.length === 0
            ? 'This PDF appears to be a scanned/image or font-encoded PDF. Deep AI Reader can inspect all pages automatically.'
            : 'Text was read from the PDF, but no lead rows with phone numbers, emails, or tabular columns were detected locally.'
          : undefined,
    };
  }

  // 1b. Image screenshots / scans (.png, .jpg, .jpeg, .webp, .gif) -> handled via Deep AI Reader
  if (
    mime.startsWith('image/') ||
    ext === '.png' ||
    ext === '.jpg' ||
    ext === '.jpeg' ||
    ext === '.webp' ||
    ext === '.gif'
  ) {
    return {
      leads: [],
      formatLabel: 'Image / Screenshot',
      formatKind: 'image',
      rawPreviewText: '',
      rawFullText: '',
      truncatedCount: 0,
    };
  }

  // 2. ZIP-based office documents: .xlsx, .xlsm, .docx, .ods, .odt
  if (
    isZipSignature(bytes) ||
    ext === '.xlsx' ||
    ext === '.xlsm' ||
    ext === '.docx' ||
    ext === '.ods' ||
    ext === '.odt'
  ) {
    const zipEntries = await extractZipTextEntries(
      bytes,
      (name) =>
        name === 'xl/sharedStrings.xml' ||
        /^xl\/worksheets\/sheet\d+\.xml$/i.test(name) ||
        name === 'word/document.xml' ||
        name === 'content.xml',
    );

    // 2a. Excel .XLSX / .XLSM
    const sheetNames = Array.from(zipEntries.keys())
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    if (sheetNames.length > 0) {
      const sharedStringsXml = zipEntries.get('xl/sharedStrings.xml') ?? '';
      const sharedStrings = sharedStringsXml ? parseSharedStringsXml(sharedStringsXml) : [];
      const allRows: string[][] = [];
      for (const sName of sheetNames) {
        const xml = zipEntries.get(sName) ?? '';
        const sheetRows = parseWorksheetXmlRows(xml, sharedStrings);
        allRows.push(...sheetRows);
      }
      const res = parseRowsOrFallback(allRows, options);
      return {
        leads: res.leads,
        formatLabel: `Excel (.XLSX · ${sheetNames.length} sheet${sheetNames.length === 1 ? '' : 's'})`,
        formatKind: 'spreadsheet',
        rawPreviewText: res.rawPreviewText,
        rawFullText: res.rawFullText,
        truncatedCount: res.truncatedCount,
        warning:
          res.leads.length === 0
            ? 'Read the Excel workbook, but no lead rows were found. Check the sheet contents below.'
            : undefined,
      };
    }

    // 2b. Word .DOCX
    const docxXml = zipEntries.get('word/document.xml');
    if (docxXml) {
      const { tableRows, lines } = parseDocxDocumentXml(docxXml);
      if (tableRows.length > 0) {
        const res = parseRowsOrFallback(tableRows, options);
        if (res.leads.length > 0) {
          return {
            leads: res.leads,
            formatLabel: 'Word (.DOCX Table)',
            formatKind: 'docx',
            rawPreviewText: res.rawPreviewText,
            rawFullText: res.rawFullText,
            truncatedCount: res.truncatedCount,
          };
        }
      }
      const leads = parseExtractedPdfLinesToLeads(lines, options);
      const joinedLines = lines.join('\n');
      return {
        leads,
        formatLabel: 'Word (.DOCX Document)',
        formatKind: 'docx',
        rawPreviewText: joinedLines.slice(0, 8000),
        rawFullText: joinedLines.slice(0, 150_000),
        truncatedCount: 0,
        warning:
          leads.length === 0
            ? 'Text was extracted from the Word document, but no lead rows with contacts/phones were detected locally.'
            : undefined,
      };
    }

    // 2c. OpenDocument Spreadsheet / Text (.ODS / .ODT)
    const odfXml = zipEntries.get('content.xml');
    if (odfXml) {
      const odsRows = parseOdsContentXml(odfXml);
      if (odsRows.length > 0) {
        const res = parseRowsOrFallback(odsRows, options);
        return {
          leads: res.leads,
          formatLabel: 'OpenDocument Spreadsheet (.ODS)',
          formatKind: 'spreadsheet',
          rawPreviewText: res.rawPreviewText,
          rawFullText: res.rawFullText,
          truncatedCount: res.truncatedCount,
          warning:
            res.leads.length === 0
              ? 'Read the OpenDocument file, but no lead rows were detected.'
              : undefined,
        };
      }
      const plainLines = decodeXmlEntities(odfXml.replace(/<[^>]+>/g, '\n'))
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const leads = parseExtractedPdfLinesToLeads(plainLines, options);
      const joinedPlain = plainLines.join('\n');
      return {
        leads,
        formatLabel: 'OpenDocument (.ODT)',
        formatKind: 'text',
        rawPreviewText: joinedPlain.slice(0, 8000),
        rawFullText: joinedPlain.slice(0, 150_000),
        truncatedCount: 0,
      };
    }
  }

  // Decode UTF-8 text for text-based formats
  const utf8Text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const trimmedHead = utf8Text.slice(0, 1024).trim();

  // 3. JSON (.json or starts with { / [)
  if (ext === '.json' || mime.includes('json') || trimmedHead.startsWith('[') || trimmedHead.startsWith('{')) {
    const jsonResult = parseJsonToLeads(utf8Text, options);
    if (jsonResult) {
      const preview = jsonResult.leads
        .map((l) => [l.businessName, l.contactPerson, l.phone, l.email, l.area].join('\t'))
        .join('\n');
      return {
        leads: jsonResult.leads,
        formatLabel: 'JSON Lead File',
        formatKind: 'json',
        rawPreviewText: preview.slice(0, 8000),
        rawFullText: utf8Text.slice(0, 150_000),
        truncatedCount: jsonResult.truncatedCount,
        warning:
          jsonResult.leads.length === 0
            ? 'Valid JSON was read, but no contact/business entries were found.'
            : undefined,
      };
    }
  }

  // 4. vCard (.vcf)
  if (ext === '.vcf' || mime.includes('vcard') || /BEGIN:VCARD/i.test(trimmedHead)) {
    const vcfResult = parseVcfToLeads(utf8Text, options);
    const preview = vcfResult.leads
      .map((l) => [l.businessName, l.contactPerson, l.phone, l.email, l.area].join('\t'))
      .join('\n');
    return {
      leads: vcfResult.leads,
      formatLabel: 'vCard Contacts (.VCF)',
      formatKind: 'vcard',
      rawPreviewText: preview.slice(0, 8000),
      rawFullText: utf8Text.slice(0, 150_000),
      truncatedCount: vcfResult.truncatedCount,
      warning:
        vcfResult.leads.length === 0
          ? 'No contacts were detected inside the vCard file.'
          : undefined,
    };
  }

  // 5. RTF (.rtf or {\rtf signature)
  if (ext === '.rtf' || trimmedHead.startsWith('{\\rtf')) {
    const plain = stripRtfToPlainText(utf8Text);
    const res = parsePlainOrDelimitedText(plain, options);
    return {
      leads: res.leads,
      formatLabel: 'Rich Text (.RTF)',
      formatKind: 'text',
      rawPreviewText: res.rawPreviewText,
      rawFullText: res.rawFullText,
      truncatedCount: res.truncatedCount,
      warning:
        res.leads.length === 0
          ? 'Extracted text from the RTF document, but no structured lead rows were found.'
          : undefined,
    };
  }

  // 6. HTML / XML / Legacy HTML-wrapped .XLS
  if (
    ext === '.html' ||
    ext === '.htm' ||
    ext === '.xml' ||
    mime.includes('html') ||
    mime.includes('xml') ||
    /<(?:!doctype\s+html|html|table|workbook|row)\b/i.test(trimmedHead)
  ) {
    const markupRows = extractMarkupTableRows(utf8Text);
    if (markupRows.length > 0) {
      const res = parseRowsOrFallback(markupRows, options);
      return {
        leads: res.leads,
        formatLabel: ext === '.xls' ? 'Excel HTML/XML (.XLS)' : 'Table Document (HTML/XML)',
        formatKind: 'html',
        rawPreviewText: res.rawPreviewText,
        rawFullText: res.rawFullText,
        truncatedCount: res.truncatedCount,
        warning:
          res.leads.length === 0
            ? 'Read table cells from the document, but no lead rows were detected.'
            : undefined,
      };
    }
    const strippedLines = decodeXmlEntities(
      utf8Text
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '\n')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '\n')
        .replace(/<[^>]+>/g, '\n'),
    )
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const leads = parseExtractedPdfLinesToLeads(strippedLines, options);
    const joinedStripped = strippedLines.join('\n');
    return {
      leads,
      formatLabel: 'HTML / XML Document',
      formatKind: 'html',
      rawPreviewText: joinedStripped.slice(0, 8000),
      rawFullText: joinedStripped.slice(0, 150_000),
      truncatedCount: 0,
    };
  }

  // 7. Legacy Binary Excel (.xls) / Binary Word (.doc) / Unknown Binary
  const sampleLen = Math.min(bytes.length, 512);
  let nullBytes = 0;
  for (let i = 0; i < sampleLen; i += 1) {
    if (bytes[i] === 0) nullBytes += 1;
  }
  const looksBinary = nullBytes > sampleLen * 0.08 || ext === '.xls' || ext === '.doc';
  if (looksBinary) {
    const runs = extractReadableRunsFromBinary(bytes);
    const leads = parseExtractedPdfLinesToLeads(runs, options);
    const joinedRuns = runs.join('\n');
    return {
      leads,
      formatLabel:
        ext === '.xls'
          ? 'Legacy Excel (.XLS)'
          : ext === '.doc'
            ? 'Legacy Word (.DOC)'
            : 'Document Scanner',
      formatKind: 'binary',
      rawPreviewText: runs.slice(0, 200).join('\n').slice(0, 8000),
      rawFullText: joinedRuns.slice(0, 150_000),
      truncatedCount: 0,
      warning:
        leads.length === 0
          ? 'This binary document did not contain directly readable lead rows. Save/export as .XLSX, .CSV, or .PDF for best accuracy, or paste rows below.'
          : undefined,
    };
  }

  // 8. CSV, TSV, TXT, MD, or any plain-text document
  const textResult = parsePlainOrDelimitedText(utf8Text, options);
  return {
    leads: textResult.leads,
    formatLabel: textResult.label,
    formatKind: ext === '.csv' || ext === '.tsv' ? 'spreadsheet' : 'text',
    rawPreviewText: textResult.rawPreviewText,
    rawFullText: textResult.rawFullText,
    truncatedCount: textResult.truncatedCount,
    warning:
      textResult.leads.length === 0
        ? 'No lead rows were detected in this file. You can edit or paste rows directly below.'
        : undefined,
  };
}

export async function extractLeadsFromAnyFile(
  file: File,
  options: UniversalLeadParseOptions,
): Promise<UniversalLeadParseResult> {
  if (file.size <= 0) {
    return {
      leads: [],
      formatLabel: 'Empty File',
      rawPreviewText: '',
      truncatedCount: 0,
      warning: 'The selected file is empty.',
    };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      leads: [],
      formatLabel: 'Oversized File',
      rawPreviewText: '',
      truncatedCount: 0,
      warning: 'File exceeds the 15 MB upload limit. Please upload a smaller file.',
    };
  }
  const buffer = await file.arrayBuffer();
  return parseUniversalLeadBuffer(
    new Uint8Array(buffer),
    file.name || 'document',
    file.type || '',
    options,
  );
}
