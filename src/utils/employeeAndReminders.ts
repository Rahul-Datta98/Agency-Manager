import type {
  Department,
  EmployeeProfile,
  FollowUpReminder,
  LeadContact,
  SalesPerformanceRecord,
} from '../types/erp';
import { BLUEPRINT_LIMITS } from '../types/erp';

export interface PdfValidationResult {
  valid: boolean;
  error?: string;
}

export function validateEmployeePdfUpload(
  fileName: string,
  mimeType: string,
  sizeBytes: number,
): PdfValidationResult {
  const lowerName = (fileName || '').trim().toLowerCase();
  const lowerMime = (mimeType || '').trim().toLowerCase();
  const looksPdf = lowerName.endsWith('.pdf') || lowerMime === 'application/pdf';

  if (!looksPdf) {
    return { valid: false, error: 'Only PDF files (.pdf) are supported for employee documents.' };
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { valid: false, error: 'Selected PDF file appears to be empty.' };
  }
  if (sizeBytes > BLUEPRINT_LIMITS.employeePdfMaxBytes) {
    const maxKb = Math.round(BLUEPRINT_LIMITS.employeePdfMaxBytes / 1024);
    const actualKb = Math.round(sizeBytes / 1024);
    return {
      valid: false,
      error: `PDF is ${actualKb} KB (max ${maxKb} KB for instant live Firestore sync). Please compress or upload a smaller PDF.`,
    };
  }
  return { valid: true };
}

export interface ExtractedPdfHints {
  summaryText: string;
  detectedEmail: string;
  detectedPhone: string;
  detectedName: string;
}

/**
 * Lightweight zero-dependency PDF text extractor for standard text PDFs.
 * Reads uncompressed PDF literal string tokens `(...) Tj/TJ` and extracts
 * readable summary text + email/phone/name hints to help prefill employee forms.
 * Compressed/scanned PDFs degrade gracefully while the original PDF file is still stored intact.
 */
export function extractPdfTextPreviewAndHints(bytes: Uint8Array): ExtractedPdfHints {
  if (!bytes || bytes.length === 0) {
    return { summaryText: '', detectedEmail: '', detectedPhone: '', detectedName: '' };
  }

  // Decode as latin1 so raw PDF syntax tokens stay intact
  const maxInspect = Math.min(bytes.length, 300_000);
  let raw = '';
  for (let i = 0; i < maxInspect; i += 1) {
    raw += String.fromCharCode(bytes[i]);
  }

  const collectedChunks: string[] = [];

  // Match PDF text strings like `(Hello World) Tj` or `[(Hello) -10 (World)] TJ`
  const literalRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
  let match: RegExpExecArray | null = literalRegex.exec(raw);
  while (match !== null) {
    const rawChunk = match[1]
      .replace(/\\n/g, ' ')
      .replace(/\\r/g, ' ')
      .replace(/\\t/g, ' ')
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\')
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    // Filter out pure PDF font/metadata noise tokens
    if (
      rawChunk.length >= 2 &&
      /[a-zA-Z0-9]/.test(rawChunk) &&
      !/^D:\d{8}/.test(rawChunk) &&
      !/^(Adobe|ReportLab|Chrome|Skia|PDFKit|Microsoft|Acrobat|Quartz|Mozilla)/i.test(rawChunk)
    ) {
      collectedChunks.push(rawChunk);
    }
    if (collectedChunks.length > 250) break;
    match = literalRegex.exec(raw);
  }

  const combinedLines = collectedChunks.join('\n').trim();
  const summaryText = collectedChunks.join(' · ').replace(/\s+/g, ' ').trim().slice(0, 1400);

  const emailMatch = combinedLines.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const detectedEmail = emailMatch ? emailMatch[0].toLowerCase() : '';

  const phoneMatch = combinedLines.match(
    /(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|\+\d{1,3}[\s-]?\d{6,12}/,
  );
  const detectedPhone = phoneMatch ? phoneMatch[0].trim() : '';

  const nameMatch = combinedLines.match(
    /(?:Employee\s*Name|Full\s*Name|Name)\s*[:\-]\s*([A-Z][a-zA-Z]+(?:[ \t]+[A-Z][a-zA-Z]+){0,3})/,
  );
  const detectedName = nameMatch ? nameMatch[1].trim() : '';

  return {
    summaryText,
    detectedEmail,
    detectedPhone,
    detectedName,
  };
}

/**
 * Enforces UI-level PII isolation mirroring Firestore rules:
 * - Admin / Workspace Owner can view all employee profiles.
 * - Employees can ONLY view their own personal details (matched strictly by email).
 */
export function filterVisibleEmployeeProfiles(
  profiles: EmployeeProfile[],
  viewerEmail: string | null | undefined,
  isAdmin: boolean,
): EmployeeProfile[] {
  if (isAdmin) return profiles;
  const cleanViewer = (viewerEmail || '').trim().toLowerCase();
  if (!cleanViewer) return [];
  return profiles.filter((p) => p.email.trim().toLowerCase() === cleanViewer);
}

export interface SalesLeaderboardRow {
  id: string;
  rank: number;
  employeeName: string;
  employeeCode: string;
  department: Department | 'Sales';
  leadsCollected: number;
  leadsWorking: number;
  leadsCompleted: number;
  callsMade: number;
  followUpsDone: number;
  targetLeads: number;
  completionRatePct: number;
  targetProgressPct: number;
  periodLabel: string;
  updatedNote: string;
  source: 'admin_tracked' | 'live_sheet' | 'combined';
}

export interface SalesLeaderboardSummary {
  rows: SalesLeaderboardRow[];
  totalCollected: number;
  totalWorking: number;
  totalCompleted: number;
  totalCalls: number;
  topPerformerName: string;
}

/**
 * Builds the non-PII Sales Performance Competition Leaderboard visible to every employee.
 * Combines Admin-updated performance metrics with live Lead Datasheet counts (generatedBy)
 * without exposing any private employee PII (email, phone, salary, address, or PDF).
 */
export function buildSalesPerformanceLeaderboard(
  salesPerformance: SalesPerformanceRecord[],
  leadContacts: LeadContact[],
): SalesLeaderboardSummary {
  type Bucket = {
    id: string;
    employeeName: string;
    employeeCode: string;
    department: Department | 'Sales';
    adminCollected: number;
    adminWorking: number;
    adminCompleted: number;
    sheetCollected: number;
    sheetWorking: number;
    sheetCompleted: number;
    callsMade: number;
    followUpsDone: number;
    targetLeads: number;
    periodLabel: string;
    updatedNote: string;
    hasAdmin: boolean;
    hasSheet: boolean;
  };

  const map = new Map<string, Bucket>();
  const keyOf = (name: string) => name.trim().toLowerCase();

  for (const rec of salesPerformance) {
    const cleanName = rec.employeeName.trim();
    if (!cleanName) continue;
    const k = keyOf(cleanName);
    const existing = map.get(k);
    if (existing) {
      existing.adminCollected += Math.max(0, rec.leadsCollected || 0);
      existing.adminWorking += Math.max(0, rec.leadsWorking || 0);
      existing.adminCompleted += Math.max(0, rec.leadsCompleted || 0);
      existing.callsMade += Math.max(0, rec.callsMade || 0);
      existing.followUpsDone += Math.max(0, rec.followUpsDone || 0);
      existing.targetLeads = Math.max(existing.targetLeads, rec.targetLeads || 0);
      existing.hasAdmin = true;
    } else {
      map.set(k, {
        id: rec.id,
        employeeName: cleanName,
        employeeCode: rec.employeeCode || '',
        department: rec.department || 'Account Management',
        adminCollected: Math.max(0, rec.leadsCollected || 0),
        adminWorking: Math.max(0, rec.leadsWorking || 0),
        adminCompleted: Math.max(0, rec.leadsCompleted || 0),
        sheetCollected: 0,
        sheetWorking: 0,
        sheetCompleted: 0,
        callsMade: Math.max(0, rec.callsMade || 0),
        followUpsDone: Math.max(0, rec.followUpsDone || 0),
        targetLeads: Math.max(0, rec.targetLeads || 0),
        periodLabel: rec.periodLabel || 'Current Period',
        updatedNote: rec.updatedNote || '',
        hasAdmin: true,
        hasSheet: false,
      });
    }
  }

  for (const lead of leadContacts) {
    const rep = (lead.generatedBy || '').trim();
    if (!rep) continue;
    const k = keyOf(rep);
    let bucket = map.get(k);
    if (!bucket) {
      bucket = {
        id: `live_${k.replace(/[^a-z0-9]/g, '_')}`,
        employeeName: rep,
        employeeCode: '',
        department: 'Sales',
        adminCollected: 0,
        adminWorking: 0,
        adminCompleted: 0,
        sheetCollected: 0,
        sheetWorking: 0,
        sheetCompleted: 0,
        callsMade: 0,
        followUpsDone: 0,
        targetLeads: 0,
        periodLabel: 'Live Datasheet',
        updatedNote: '',
        hasAdmin: false,
        hasSheet: true,
      };
      map.set(k, bucket);
    }
    bucket.hasSheet = true;
    bucket.sheetCollected += 1;
    if (
      lead.status === 'new' ||
      lead.status === 'contacted' ||
      lead.status === 'follow_up' ||
      lead.status === 'qualified'
    ) {
      bucket.sheetWorking += 1;
    }
    if (lead.status === 'converted') {
      bucket.sheetCompleted += 1;
    }
  }

  const rows: SalesLeaderboardRow[] = Array.from(map.values())
    .map((b) => {
      // If both Admin manual metrics and Live Sheet rows exist, take the higher tracked total
      // or combined totals cleanly: use max so Admin overrides aren't double-counted when synced,
      // while purely sheet-driven or admin-driven reps show exact counts.
      const leadsCollected = Math.max(b.adminCollected, b.sheetCollected);
      const leadsWorking = Math.max(b.adminWorking, b.sheetWorking);
      const leadsCompleted = Math.max(b.adminCompleted, b.sheetCompleted);
      const completionRatePct =
        leadsCollected > 0 ? Math.min(100, Math.round((leadsCompleted / leadsCollected) * 100)) : 0;
      const targetProgressPct =
        b.targetLeads > 0 ? Math.min(100, Math.round((leadsCollected / b.targetLeads) * 100)) : 0;

      return {
        id: b.id,
        rank: 0,
        employeeName: b.employeeName,
        employeeCode: b.employeeCode,
        department: b.department,
        leadsCollected,
        leadsWorking,
        leadsCompleted,
        callsMade: b.callsMade,
        followUpsDone: b.followUpsDone,
        targetLeads: b.targetLeads,
        completionRatePct,
        targetProgressPct,
        periodLabel: b.periodLabel,
        updatedNote: b.updatedNote,
        source:
          b.hasAdmin && b.hasSheet
            ? ('combined' as const)
            : b.hasAdmin
              ? ('admin_tracked' as const)
              : ('live_sheet' as const),
      };
    })
    .sort(
      (a, b) =>
        b.leadsCompleted - a.leadsCompleted ||
        b.leadsCollected - a.leadsCollected ||
        b.leadsWorking - a.leadsWorking ||
        a.employeeName.localeCompare(b.employeeName),
    )
    .map((row, index) => ({ ...row, rank: index + 1 }));

  const totalCollected = rows.reduce((s, r) => s + r.leadsCollected, 0);
  const totalWorking = rows.reduce((s, r) => s + r.leadsWorking, 0);
  const totalCompleted = rows.reduce((s, r) => s + r.leadsCompleted, 0);
  const totalCalls = rows.reduce((s, r) => s + r.callsMade, 0);

  return {
    rows,
    totalCollected,
    totalWorking,
    totalCompleted,
    totalCalls,
    topPerformerName: rows[0]?.employeeName ?? '',
  };
}

export type ReminderUrgency = 'overdue' | 'due_now' | 'today_later' | 'upcoming' | 'completed';

export interface EvaluatedFollowUpReminder {
  reminder: FollowUpReminder;
  urgency: ReminderUrgency;
  sortKey: string;
}

function parseTimeToMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) return 23 * 60 + 59;
  const h = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  return h * 60 + min;
}

/**
 * Classifies Follow-Up & Calling Reminders by exact date & time so Admins/Owners
 * receive instant alerts for overdue & due-now client calls along with what the client said.
 */
export function evaluateFollowUpReminders(
  reminders: FollowUpReminder[],
  nowIsoDate: string,
  nowTimeHHMM: string,
): {
  items: EvaluatedFollowUpReminder[];
  overdueCount: number;
  dueNowCount: number;
  todayCount: number;
  adminAlertCount: number;
} {
  const nowMinutes = parseTimeToMinutes(nowTimeHHMM);

  const urgencyWeight: Record<ReminderUrgency, number> = {
    overdue: 0,
    due_now: 1,
    today_later: 2,
    upcoming: 3,
    completed: 4,
  };

  let overdueCount = 0;
  let dueNowCount = 0;
  let todayCount = 0;
  let adminAlertCount = 0;

  const items: EvaluatedFollowUpReminder[] = reminders
    .map((reminder) => {
      let urgency: ReminderUrgency = 'upcoming';

      if (reminder.status === 'completed') {
        urgency = 'completed';
      } else if (reminder.followUpDate < nowIsoDate) {
        urgency = 'overdue';
        overdueCount += 1;
        if (reminder.notifyAdmin) adminAlertCount += 1;
      } else if (reminder.followUpDate === nowIsoDate) {
        todayCount += 1;
        const targetMin = parseTimeToMinutes(reminder.followUpTime);
        if (targetMin <= nowMinutes) {
          urgency = 'overdue';
          overdueCount += 1;
          if (reminder.notifyAdmin) adminAlertCount += 1;
        } else if (targetMin - nowMinutes <= 30) {
          urgency = 'due_now';
          dueNowCount += 1;
          if (reminder.notifyAdmin) adminAlertCount += 1;
        } else {
          urgency = 'today_later';
          if (reminder.notifyAdmin) adminAlertCount += 1;
        }
      } else {
        urgency = 'upcoming';
      }

      const sortKey = `${urgencyWeight[urgency]}_${reminder.followUpDate}_${reminder.followUpTime || '23:59'}`;
      return { reminder, urgency, sortKey };
    })
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  return {
    items,
    overdueCount,
    dueNowCount,
    todayCount,
    adminAlertCount,
  };
}

export type DueTimePresetMode =
  | '15m'
  | '30m'
  | '1h'
  | '2h'
  | 'today_4pm'
  | 'tomorrow_11am';

/**
 * Formats a 24-hour HH:MM string into a friendly 12-hour label (e.g. "16:30" -> "4:30 PM").
 */
export function formatDisplayTime12h(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) return hhmm || '11:00 AM';
  const rawHour = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(rawHour) || !Number.isFinite(min) || rawHour < 0 || rawHour > 23 || min < 0 || min > 59) {
    return hhmm || '11:00 AM';
  }
  const suffix = rawHour >= 12 ? 'PM' : 'AM';
  const h12 = rawHour % 12 === 0 ? 12 : rawHour % 12;
  return `${h12}:${String(min).padStart(2, '0')} ${suffix}`;
}

/**
 * Validates exact due date (YYYY-MM-DD) and due time (HH:MM) inputs before saving.
 */
export function validateDueDateTime(
  followUpDate: string,
  followUpTime: string,
): { valid: boolean; error?: string; normalizedDate?: string; normalizedTime?: string } {
  const cleanDate = (followUpDate || '').trim();
  const cleanTime = (followUpTime || '').trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return { valid: false, error: 'Choose a valid due date (YYYY-MM-DD).' };
  }
  const [yr, mo, da] = cleanDate.split('-').map(Number);
  const parsedDate = new Date(yr, mo - 1, da);
  if (
    parsedDate.getFullYear() !== yr ||
    parsedDate.getMonth() !== mo - 1 ||
    parsedDate.getDate() !== da
  ) {
    return { valid: false, error: 'Selected calendar date is invalid.' };
  }

  const tm = /^(\d{1,2}):(\d{2})$/.exec(cleanTime);
  if (!tm) {
    return { valid: false, error: 'Choose a valid due time (HH:MM).' };
  }
  const hh = Number(tm[1]);
  const mm = Number(tm[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return { valid: false, error: 'Due time must be between 00:00 and 23:59.' };
  }

  return {
    valid: true,
    normalizedDate: cleanDate,
    normalizedTime: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
  };
}

/**
 * Computes next date & time when rescheduling or snoozing a follow-up reminder.
 */
export function computeSnoozedFollowUp(
  mode: DueTimePresetMode,
  now: Date = new Date(),
): { followUpDate: string; followUpTime: string } {
  const pad = (n: number) => String(n).padStart(2, '0');
  const formatDate = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const offsetMinutesMap: Partial<Record<DueTimePresetMode, number>> = {
    '15m': 15,
    '30m': 30,
    '1h': 60,
    '2h': 120,
  };
  const offsetMins = offsetMinutesMap[mode];
  if (offsetMins !== undefined) {
    const later = new Date(now.getTime() + offsetMins * 60 * 1000);
    return {
      followUpDate: formatDate(later),
      followUpTime: `${pad(later.getHours())}:${pad(later.getMinutes())}`,
    };
  }

  if (mode === 'today_4pm') {
    const today4pm = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 16, 0, 0);
    if (today4pm.getTime() <= now.getTime()) {
      const tomorrow4pm = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 16, 0, 0);
      return {
        followUpDate: formatDate(tomorrow4pm),
        followUpTime: '16:00',
      };
    }
    return {
      followUpDate: formatDate(today4pm),
      followUpTime: '16:00',
    };
  }

  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 11, 0, 0);
  return {
    followUpDate: formatDate(tomorrow),
    followUpTime: '11:00',
  };
}
