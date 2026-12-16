import type { LeadContact, LeadContactSource } from '../types/erp';
import {
  LEAD_SHEET_MAX_IMPORT_ROWS,
  parseEstimatedValue,
  parseSpreadsheetPasteOrCsv,
  sanitizeLeadContact,
} from './leadSheetUtils';
import { sanitizeText } from './erpCalculations';

export interface PdfLeadExtractionResult {
  leads: LeadContact[];
  extractedLines: string[];
  rawPreviewText: string;
  decompressedStreams: number;
  error?: string;
}

const PDF_MAX_BYTES = 10 * 1024 * 1024; // 10 MB client-side parsing cap

async function inflateBytes(compressed: Uint8Array): Promise<Uint8Array | null> {
  // Browser & Node 18+ standard Web Streams API (supports both zlib 'deflate' and raw 'deflate-raw')
  if (typeof DecompressionStream !== 'undefined') {
    for (const format of ['deflate', 'deflate-raw'] as const) {
      try {
        const ds = new DecompressionStream(format);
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
            chunks.push(value);
            total += value.byteLength;
            if (total > 8 * 1024 * 1024) break; // safety cap
          }
        }
        await writePromise;
        if (total > 0) {
          const out = new Uint8Array(total);
          let offset = 0;
          for (const c of chunks) {
            out.set(c, offset);
            offset += c.byteLength;
          }
          return out;
        }
      } catch {
        // try next deflate format
      }
    }
  }
  return null;
}

function bytesToLatin1(bytes: Uint8Array, limit = 1_500_000): string {
  const len = Math.min(bytes.length, limit);
  const parts: string[] = [];
  const chunkSize = 32768;
  for (let i = 0; i < len; i += chunkSize) {
    const end = Math.min(len, i + chunkSize);
    let s = '';
    for (let j = i; j < end; j += 1) {
      s += String.fromCharCode(bytes[j]);
    }
    parts.push(s);
  }
  return parts.join('');
}

function decodePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\([0-7]{1,3})/g, (_, oct: string) => String.fromCharCode(parseInt(oct, 8)))
    .replace(/[^\x09\x0A\x20-\x7E]/g, ' ');
}

function decodePdfHexString(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length < 2) return '';
  let out = '';
  // Handle UTF-16BE BOM (FEFF) or 4-hex-digit glyph codes vs 2-hex-digit ASCII
  const step = clean.startsWith('FEFF') || clean.startsWith('feff') ? 4 : 2;
  const start = step === 4 ? 4 : 0;
  for (let i = start; i + step <= clean.length; i += step) {
    const code = parseInt(clean.slice(i, i + step), 16);
    if (code >= 32 && code <= 126) out += String.fromCharCode(code);
    else if (code === 9 || code === 10) out += ' ';
  }
  return out;
}

function extractLinesFromContentStream(content: string): string[] {
  const lines: string[] = [];
  let currentLine = '';

  const flush = () => {
    const cleaned = currentLine.replace(/[ \t]+/g, ' ').trim();
    if (
      cleaned.length >= 2 &&
      /[a-zA-Z0-9]/.test(cleaned) &&
      !/^D:\d{8}/.test(cleaned) &&
      !/^(Adobe|ReportLab|Chrome|Skia|PDFKit|Microsoft|Acrobat|Quartz|Mozilla|Helvetica|Arial|Calibri|Times)/i.test(
        cleaned,
      )
    ) {
      lines.push(cleaned);
    }
    currentLine = '';
  };

  // Scan PDF text blocks & operators: (str) Tj, [(str) -10 (str)] TJ, <hex> Tj, T*, Td/TD/Tm, ET
  const tokenRegex =
    /\[((?:[^\[\]]|\([^()\\]*(?:\\.[^()\\]*)*\))*)\]\s*TJ|\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|'|")|<([0-9A-Fa-f\s]{4,})>\s*Tj|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(?:Td|TD)\b|(?:^|[\s\])])(T\*|ET)(?=$|[\s\[(\/<])/g;

  let m: RegExpExecArray | null = tokenRegex.exec(content);
  while (m !== null) {
    if (m[1] !== undefined) {
      // Array TJ
      const innerRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)|<([0-9A-Fa-f\s]{4,})>|(-?\d+(?:\.\d+)?)/g;
      let im: RegExpExecArray | null = innerRegex.exec(m[1]);
      let chunk = '';
      while (im !== null) {
        if (im[1] !== undefined) chunk += decodePdfLiteralString(im[1]);
        else if (im[2] !== undefined) chunk += decodePdfHexString(im[2]);
        else if (im[3] !== undefined && Number(im[3]) < -120) chunk += ' ';
        im = innerRegex.exec(m[1]);
      }
      if (chunk.includes('\n')) {
        const split = chunk.split('\n');
        currentLine += split[0];
        for (let i = 1; i < split.length; i += 1) {
          flush();
          currentLine = split[i];
        }
      } else {
        currentLine += (currentLine && !currentLine.endsWith(' ') ? ' ' : '') + chunk;
      }
    } else if (m[2] !== undefined) {
      const text = decodePdfLiteralString(m[2]);
      if (text.includes('\n')) {
        const split = text.split('\n');
        currentLine += split[0];
        for (let i = 1; i < split.length; i += 1) {
          flush();
          currentLine = split[i];
        }
      } else {
        currentLine += (currentLine && !currentLine.endsWith(' ') ? ' ' : '') + text;
      }
    } else if (m[3] !== undefined) {
      const text = decodePdfHexString(m[3]);
      currentLine += (currentLine && !currentLine.endsWith(' ') ? ' ' : '') + text;
    } else if (m[4] !== undefined && m[5] !== undefined) {
      // Td / TD: vertical movement starts a new line, horizontal movement separates columns
      const dy = Number(m[5]);
      const dx = Number(m[4]);
      if (Math.abs(dy) >= 4) {
        flush();
      } else if (Math.abs(dx) >= 20 && currentLine) {
        currentLine += '\t';
      }
    } else if (m[6] === 'T*' || m[6] === 'ET') {
      flush();
    }

    if (lines.length > 6000) break;
    m = tokenRegex.exec(content);
  }

  flush();
  return lines;
}

/**
 * Extracts readable text lines from both uncompressed AND FlateDecode-compressed PDFs.
 */
export async function extractPdfTextLines(bytes: Uint8Array): Promise<{
  lines: string[];
  decompressedStreams: number;
}> {
  if (!bytes || bytes.length === 0) {
    return { lines: [], decompressedStreams: 0 };
  }

  const rawText = bytesToLatin1(bytes);
  const allLines: string[] = [];
  let decompressedStreams = 0;

  // 1. Decompress any FlateDecode streams inside the PDF
  const streamStartRegex = /<<([\s\S]{0,600}?)>>\s*stream\r?\n/g;
  let match: RegExpExecArray | null = streamStartRegex.exec(rawText);
  while (match !== null) {
    const dict = match[1];
    const startIdx = match.index + match[0].length;
    const endIdx = rawText.indexOf('endstream', startIdx);
    if (endIdx > startIdx) {
      let sliceEnd = endIdx;
      while (sliceEnd > startIdx && (bytes[sliceEnd - 1] === 10 || bytes[sliceEnd - 1] === 13)) {
        sliceEnd -= 1;
      }
      if (/\/FlateDecode\b/.test(dict) && sliceEnd > startIdx && sliceEnd - startIdx <= 2_500_000) {
        const compressed = bytes.subarray(startIdx, sliceEnd);
        const inflated = await inflateBytes(compressed);
        if (inflated && inflated.length > 0) {
          decompressedStreams += 1;
          const streamStr = bytesToLatin1(inflated, 1_500_000);
          const streamLines = extractLinesFromContentStream(streamStr);
          allLines.push(...streamLines);
        }
      }
    }
    if (decompressedStreams >= 120) break;
    match = streamStartRegex.exec(rawText);
  }

  // 2. Also scan uncompressed PDF operators & bare literal strings (fallback for simple PDFs)
  const directLines = extractLinesFromContentStream(rawText);
  if (directLines.length > 0) {
    allLines.push(...directLines);
  } else if (allLines.length === 0) {
    const literalRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
    let lm: RegExpExecArray | null = literalRegex.exec(rawText);
    while (lm !== null) {
      const txt = decodePdfLiteralString(lm[1]).replace(/\s+/g, ' ').trim();
      if (txt.length >= 2 && /[a-zA-Z0-9]/.test(txt)) {
        allLines.push(txt);
      }
      if (allLines.length > 4000) break;
      lm = literalRegex.exec(rawText);
    }
  }

  return { lines: allLines, decompressedStreams };
}

const PHONE_REGEX = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4,6}/;
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const URL_REGEX = /https?:\/\/[^\s,|]+/i;

function extractPhoneFromLine(line: string): string {
  const matches = line.match(/(?:\+?\d[\d\s().-]{7,18}\d)/g);
  if (!matches) return '';
  for (const m of matches) {
    const digits = m.replace(/[^0-9]/g, '');
    if (digits.length >= 8 && digits.length <= 15 && !/^\d{4}\d{2}\d{2}$/.test(digits)) {
      return m.trim();
    }
  }
  return '';
}

/**
 * Converts extracted PDF lines into structured LeadContact rows.
 * Supports:
 * 1) CSV / TSV / pipe-delimited tables inside PDFs
 * 2) Key-value blocks (Business: ..., Phone: ..., Contact: ...)
 * 3) Freeform directory rows containing phone numbers or emails
 */
export function parseExtractedPdfLinesToLeads(
  lines: string[],
  options: {
    ownerId: string;
    defaultSource?: LeadContactSource;
    defaultGeneratedBy?: string;
    maxRows?: number;
  },
): LeadContact[] {
  const defaultSource = options.defaultSource ?? 'Other';
  const defaultGeneratedBy = sanitizeText(options.defaultGeneratedBy ?? '', 100);
  const maxRows = Math.max(1, Math.min(LEAD_SHEET_MAX_IMPORT_ROWS, options.maxRows ?? LEAD_SHEET_MAX_IMPORT_ROWS));

  const cleanLines = lines.map((l) => l.trim()).filter((l) => l.length > 0);
  if (cleanLines.length === 0) return [];

  // Strategy A: Delimited table (tabs, pipes, or CSV commas with consistent columns)
  const pipeLines = cleanLines.filter((l) => l.includes('|') && l.split('|').length >= 3);
  if (pipeLines.length >= 2 || (pipeLines.length === 1 && cleanLines.length === 1)) {
    const asTsv = pipeLines
      .map((l) =>
        l
          .split('|')
          .map((c) => c.trim())
          .filter((c, i, arr) => !(c === '' && (i === 0 || i === arr.length - 1)))
          .join('\t'),
      )
      .join('\n');
    const parsed = parseSpreadsheetPasteOrCsv(asTsv, {
      ownerId: options.ownerId,
      defaultSource,
      defaultGeneratedBy,
      maxRows,
    });
    if (parsed.leads.length > 0) return parsed.leads;
  }

  const tabOrCsvLines = cleanLines.filter(
    (l) => l.includes('\t') || (l.split(',').length >= 3 && !/^[A-Za-z\s]+:\s/.test(l)),
  );
  if (tabOrCsvLines.length >= 2) {
    const parsed = parseSpreadsheetPasteOrCsv(tabOrCsvLines.join('\n'), {
      ownerId: options.ownerId,
      defaultSource,
      defaultGeneratedBy,
      maxRows,
    });
    if (parsed.leads.length > 0) return parsed.leads;
  }

  // Strategy B: Key-value lead blocks (e.g. "Business: BrewHouse" / "Phone: 9820112233")
  const kvLeads: LeadContact[] = [];
  let current: Partial<LeadContact> | null = null;
  const commitKv = () => {
    if (!current) return;
    if (current.businessName || current.phone || current.email) {
      kvLeads.push(
        sanitizeLeadContact(
          {
            businessName:
              current.businessName || current.contactPerson || current.phone || current.email || 'PDF Lead',
            contactPerson: current.contactPerson ?? '',
            phone: current.phone ?? '',
            email: current.email ?? '',
            area: current.area ?? '',
            category: current.category ?? '',
            source: defaultSource,
            generatedBy: current.generatedBy || defaultGeneratedBy,
            estimatedValue: current.estimatedValue ?? 0,
            website: current.website ?? '',
            companyAbout: current.companyAbout ?? '',
            pitchAngle: current.pitchAngle ?? '',
            notes: current.notes ?? '',
          },
          options.ownerId,
        ),
      );
    }
    current = null;
  };

  let kvMatches = 0;
  for (const line of cleanLines) {
    const kv = /^(Business(?:\s*Name)?|Company(?:\s*Name)?|Lead(?:\s*Name)?|Brand|Client|Contact(?:\s*Person|\s*Name)?|Phone(?:\s*No\.?|\s*Number)?|Mobile|WhatsApp|Email|Area|City|Location|Address|Locality|Category|Niche|Industry|Value|Budget|Est\.?\s*Value|Generated\s*By|Rep|Website|About(?:\s*(?:Company|Brand|Business))?|Brand\s*Info|Overview|Company\s*Details|What\s*to\s*Pitch|Pitch(?:\s*Angle|\s*Idea)?|Services?\s*(?:Needed|Pitch)|Proposal|Notes?)\s*[:\-]\s*(.+)$/i.exec(
      line,
    );
    if (!kv) {
      // Preserve continuation context for active block
      if (current && line.length >= 4 && !/^(page\s+\d+|confidential)/i.test(line)) {
        const inlinePhone = extractPhoneFromLine(line);
        const inlineEmail = line.match(EMAIL_REGEX)?.[0];
        if (inlinePhone && !current.phone) current.phone = inlinePhone;
        if (inlineEmail && !current.email) current.email = inlineEmail;
        if (!inlinePhone && !inlineEmail) {
          current.companyAbout = current.companyAbout
            ? `${current.companyAbout} ${line}`
            : line;
        }
      }
      continue;
    }
    kvMatches += 1;
    const key = kv[1].toLowerCase();
    const val = kv[2].trim();

    if (/^(business|company\s*name|company$|lead|brand$|client)/.test(key)) {
      if (current && (current.businessName || current.phone || current.email)) {
        commitKv();
      }
      current = { businessName: val };
    } else {
      if (!current) current = {};
      if (/^(contact)/.test(key)) current.contactPerson = val;
      else if (/^(phone|mobile|whatsapp)/.test(key)) current.phone = val;
      else if (/^(email)/.test(key)) current.email = val;
      else if (/^(area|city|location|address|locality)/.test(key)) current.area = val;
      else if (/^(category|niche|industry)/.test(key)) current.category = val;
      else if (/^(value|budget|est)/.test(key)) current.estimatedValue = parseEstimatedValue(val);
      else if (/^(generated|rep)/.test(key)) current.generatedBy = val;
      else if (/^(website)/.test(key)) current.website = val;
      else if (/^(about|brand\s*info|overview|company\s*details)/.test(key)) {
        current.companyAbout = current.companyAbout ? `${current.companyAbout} ${val}` : val;
      } else if (/^(what\s*to\s*pitch|pitch|services|proposal)/.test(key)) {
        current.pitchAngle = current.pitchAngle ? `${current.pitchAngle}; ${val}` : val;
      } else if (/^(note)/.test(key)) {
        current.notes = current.notes ? `${current.notes} | ${val}` : val;
      }
    }
    if (kvLeads.length >= maxRows) break;
  }
  commitKv();
  if (kvMatches >= 2 && kvLeads.length > 0) {
    return kvLeads.slice(0, maxRows);
  }

  // Strategy C: Smart directory line scanner (every line containing a phone number or email becomes a lead)
  const smartLeads: LeadContact[] = [];
  for (let i = 0; i < cleanLines.length; i += 1) {
    if (smartLeads.length >= maxRows) break;
    const line = cleanLines[i];
    const phone = extractPhoneFromLine(line);
    const emailMatch = line.match(EMAIL_REGEX);
    const email = emailMatch ? emailMatch[0] : '';
    const urlMatch = line.match(URL_REGEX);
    const website = urlMatch ? urlMatch[0] : '';

    if (!phone && !email) continue;

    // Strip phone, email, url, serial number prefixes to recover business name & contact/area segments
    let remainder = line;
    if (phone) remainder = remainder.replace(phone, ' | ');
    if (email) remainder = remainder.replace(email, ' | ');
    if (website) remainder = remainder.replace(website, ' | ');
    remainder = remainder.replace(/^\d+[.)]\s*/, '');

    const segments = remainder
      .split(/[|,\t•–—]+|(?:\s+-\s+)|(?:\s{2,})/)
      .map((s) => s.replace(/^[-–—:•\s]+|[-–—:•\s]+$/g, '').trim())
      .filter((s) => s.length >= 2 && !/^(phone|mobile|email|tel|call|contact)$/i.test(s));

    // If the phone/email was on its own line, borrow the preceding line as the business name if it didn't have a phone/email
    let businessName = segments[0] ?? '';
    if (!businessName && i > 0) {
      const prev = cleanLines[i - 1];
      if (!extractPhoneFromLine(prev) && !EMAIL_REGEX.test(prev) && prev.length <= 80) {
        businessName = prev.replace(/^\d+[.)]\s*/, '');
      }
    }

    const valueSeg = segments.find((s) => /(?:₹|rs\.?|inr|\$|k\b|lakh)/i.test(s));
    const estimatedValue = valueSeg ? parseEstimatedValue(valueSeg) : 0;
    const nonValueSegs = segments.filter((s) => s !== valueSeg);
    const extraDetails = nonValueSegs.slice(3).join(' · ');

    smartLeads.push(
      sanitizeLeadContact(
        {
          businessName: businessName || email.split('@')[0] || phone,
          contactPerson: nonValueSegs[1] ?? '',
          phone,
          email,
          area: nonValueSegs[2] ?? '',
          source: defaultSource,
          generatedBy: defaultGeneratedBy,
          estimatedValue,
          website,
          companyAbout: extraDetails,
          notes: extraDetails,
        },
        options.ownerId,
      ),
    );
  }

  // Fallback for simple single-line comma/phone strings if PHONE_REGEX matched nothing
  if (smartLeads.length === 0 && cleanLines.some((l) => PHONE_REGEX.test(l))) {
    const parsed = parseSpreadsheetPasteOrCsv(cleanLines.join('\n'), {
      ownerId: options.ownerId,
      defaultSource,
      defaultGeneratedBy,
      maxRows,
    });
    return parsed.leads;
  }

  return smartLeads;
}

export async function extractLeadsFromPdfFile(
  file: File,
  options: {
    ownerId: string;
    defaultSource?: LeadContactSource;
    defaultGeneratedBy?: string;
    maxRows?: number;
  },
): Promise<PdfLeadExtractionResult> {
  const lowerName = (file.name || '').toLowerCase();
  if (!lowerName.endsWith('.pdf') && file.type !== 'application/pdf') {
    return {
      leads: [],
      extractedLines: [],
      rawPreviewText: '',
      decompressedStreams: 0,
      error: 'Please choose a valid PDF (.pdf) file.',
    };
  }
  if (file.size <= 0) {
    return {
      leads: [],
      extractedLines: [],
      rawPreviewText: '',
      decompressedStreams: 0,
      error: 'The selected PDF file is empty.',
    };
  }
  if (file.size > PDF_MAX_BYTES) {
    return {
      leads: [],
      extractedLines: [],
      rawPreviewText: '',
      decompressedStreams: 0,
      error: 'PDF exceeds 10 MB limit. Please upload a smaller lead sheet PDF.',
    };
  }

  const buffer = await file.arrayBuffer();
  const { lines, decompressedStreams } = await extractPdfTextLines(new Uint8Array(buffer));
  const leads = parseExtractedPdfLinesToLeads(lines, options);

  if (leads.length === 0) {
    return {
      leads: [],
      extractedLines: lines,
      rawPreviewText: lines.join('\n').slice(0, 4000),
      decompressedStreams,
      error:
        lines.length === 0
          ? 'This PDF appears to be a scanned image without selectable text. Export as a text PDF or CSV, or paste rows manually.'
          : 'Text was read from the PDF, but no lead rows with phone numbers, emails, or tabular columns were detected. You can edit the extracted text in the Paste box below.',
    };
  }

  return {
    leads,
    extractedLines: lines,
    rawPreviewText: lines.join('\n').slice(0, 8000),
    decompressedStreams,
  };
}
