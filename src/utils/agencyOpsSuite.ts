import type {
  Client,
  DeliverableTask,
  Expense,
  ExpenseCategory,
  LeaveRequest,
  Quotation,
  RecurringExpense,
} from '../types/erp';

/* ============================================================================
 * 1. RECEIPT PHOTO COMPRESSION & LOCAL CACHE (Expense Claims & Mobile Snap)
 * ============================================================================ */

export const MAX_RECEIPT_DATA_URL_BYTES = 220_000; // ~220 KB compressed JPEG limit
export const RECEIPT_KEY_PREFIX = 'dm_receipt_img:';

export function saveLocalReceiptImage(expenseId: string, dataUrl: string): boolean {
  if (typeof window === 'undefined' || !expenseId || !dataUrl) return false;
  if (!dataUrl.startsWith('data:image/')) return false;
  if (dataUrl.length > MAX_RECEIPT_DATA_URL_BYTES * 1.5) return false;
  try {
    window.localStorage.setItem(`${RECEIPT_KEY_PREFIX}${expenseId}`, dataUrl);
    return true;
  } catch {
    return false;
  }
}

export function getLocalReceiptImage(expenseId: string): string | null {
  if (typeof window === 'undefined' || !expenseId) return null;
  try {
    return window.localStorage.getItem(`${RECEIPT_KEY_PREFIX}${expenseId}`);
  } catch {
    return null;
  }
}

export function removeLocalReceiptImage(expenseId: string): void {
  if (typeof window === 'undefined' || !expenseId) return;
  try {
    window.localStorage.removeItem(`${RECEIPT_KEY_PREFIX}${expenseId}`);
  } catch {
    // ignore storage errors
  }
}

export function compressReceiptFile(
  file: File,
  maxWidth = 840,
  quality = 0.65,
): Promise<{ dataUrl: string; approxKb: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please choose an image file (JPG, PNG, WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the receipt image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode the receipt image.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser canvas unavailable for image compression.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let q = quality;
        let dataUrl = canvas.toDataURL('image/jpeg', q);
        while (dataUrl.length > MAX_RECEIPT_DATA_URL_BYTES && q > 0.32) {
          q -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', q);
        }
        const approxKb = Math.max(1, Math.round((dataUrl.length * 3) / 4 / 1024));
        resolve({ dataUrl, approxKb, width, height });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/* ============================================================================
 * 2. UPCOMING RENEWAL RADAR (Domains, Hosting, SaaS, Freelancers)
 * ============================================================================ */

export interface UpcomingRenewalAlert {
  id: string;
  vendor: string;
  category: ExpenseCategory;
  amount: number;
  nextRunDate: string;
  daysUntilDue: number;
  urgency: 'overdue' | 'due_soon' | 'upcoming';
  clientName: string;
}

function parseIsoDayUtc(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function daysBetweenIsoDates(fromIso: string, toIso: string): number | null {
  const a = parseIsoDayUtc(fromIso);
  const b = parseIsoDayUtc(toIso);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86_400_000);
}

export function getUpcomingRenewals(
  recurring: RecurringExpense[],
  todayIso: string,
  windowDays = 14,
): UpcomingRenewalAlert[] {
  const alerts: UpcomingRenewalAlert[] = [];
  for (const r of recurring) {
    if (r.status !== 'active') continue;
    const days = daysBetweenIsoDates(todayIso, r.nextRunDate);
    if (days === null || days > windowDays) continue;
    const urgency: UpcomingRenewalAlert['urgency'] =
      days < 0 ? 'overdue' : days <= 5 ? 'due_soon' : 'upcoming';
    alerts.push({
      id: r.id,
      vendor: r.vendor,
      category: r.category,
      amount: r.amount,
      nextRunDate: r.nextRunDate,
      daysUntilDue: days,
      urgency,
      clientName: r.clientName || 'Agency Overhead',
    });
  }
  return alerts.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
}

/* ============================================================================
 * 3. UNIFIED OWNER APPROVAL INBOX
 * ============================================================================ */

export type ApprovalItemKind =
  | 'leave'
  | 'expense'
  | 'quote_discount'
  | 'vendor_bill'
  | 'scope_review';

export interface UnifiedApprovalItem {
  id: string;
  sourceId: string;
  kind: ApprovalItemKind;
  title: string;
  subtitle: string;
  amount?: number;
  dateLabel: string;
  priority: 'high' | 'normal';
  meta?: string;
}

export function buildUnifiedApprovalInbox(input: {
  leaveRequests: LeaveRequest[];
  expenses: Expense[];
  quotations: Quotation[];
  recurringExpenses: RecurringExpense[];
  tasks: DeliverableTask[];
  todayIso: string;
  discountApprovalThresholdPct?: number;
}): UnifiedApprovalItem[] {
  const threshold = input.discountApprovalThresholdPct ?? 10;
  const items: UnifiedApprovalItem[] = [];

  for (const lv of input.leaveRequests) {
    if (lv.status !== 'pending') continue;
    items.push({
      id: `leave:${lv.id}`,
      sourceId: lv.id,
      kind: 'leave',
      title: `${lv.memberName} — ${lv.leaveType}`,
      subtitle: `${lv.startDate} to ${lv.endDate} (${lv.days}d)`,
      dateLabel: lv.startDate,
      priority: lv.days >= 3 ? 'high' : 'normal',
      meta: lv.notes || undefined,
    });
  }

  for (const exp of input.expenses) {
    if (exp.status !== 'pending') continue;
    items.push({
      id: `expense:${exp.id}`,
      sourceId: exp.id,
      kind: 'expense',
      title: exp.vendor,
      subtitle: `${exp.category} · ${exp.clientName || 'Agency Overhead'}`,
      amount: exp.amount,
      dateLabel: exp.date,
      priority: exp.amount >= 5000 ? 'high' : 'normal',
      meta: exp.notes || undefined,
    });
  }

  for (const q of input.quotations) {
    if (q.status === 'confirmed' || q.status === 'invoiced' || q.status === 'cancelled') continue;
    if ((q.discountPct ?? 0) < threshold) continue;
    items.push({
      id: `quote:${q.id}`,
      sourceId: q.id,
      kind: 'quote_discount',
      title: `${q.quoteNumber} — ${q.discountPct}% discount`,
      subtitle: `${q.clientName} · ${q.title}`,
      amount: q.totalAmount,
      dateLabel: q.validUntil || input.todayIso,
      priority: q.discountPct >= 20 ? 'high' : 'normal',
      meta: 'Discount exceeds standard threshold',
    });
  }

  const dueBills = getUpcomingRenewals(input.recurringExpenses, input.todayIso, 3);
  for (const b of dueBills) {
    items.push({
      id: `bill:${b.id}`,
      sourceId: b.id,
      kind: 'vendor_bill',
      title: b.vendor,
      subtitle: `${b.category} · ${b.clientName}`,
      amount: b.amount,
      dateLabel: b.nextRunDate,
      priority: b.daysUntilDue <= 0 ? 'high' : 'normal',
      meta:
        b.daysUntilDue < 0
          ? `Overdue by ${Math.abs(b.daysUntilDue)} day(s)`
          : b.daysUntilDue === 0
            ? 'Due today'
            : `Due in ${b.daysUntilDue} day(s)`,
    });
  }

  for (const t of input.tasks) {
    if (t.status !== 'client_review') continue;
    items.push({
      id: `scope:${t.id}`,
      sourceId: t.id,
      kind: 'scope_review',
      title: t.title,
      subtitle: `${t.clientName} · Assigned to ${t.assignee}`,
      dateLabel: t.dueDate,
      priority: t.priority === 'urgent' || t.priority === 'high' ? 'high' : 'normal',
      meta: t.notes || 'Waiting for sign-off / scope approval',
    });
  }

  return items.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority === 'high' ? -1 : 1;
    return a.dateLabel.localeCompare(b.dateLabel);
  });
}

/* ============================================================================
 * 4. SHOOT / PRODUCTION CALL SHEETS
 * ============================================================================ */

export interface CallSheetCrewMember {
  id: string;
  name: string;
  role: string;
  phone: string;
  callTime: string;
}

export interface CallSheetChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface ShootCallSheet {
  id: string;
  title: string;
  clientName: string;
  shootDate: string;
  callTime: string;
  wrapTime: string;
  venueName: string;
  mapsUrl: string;
  parkingNotes: string;
  crew: CallSheetCrewMember[];
  shotList: CallSheetChecklistItem[];
  packingList: CallSheetChecklistItem[];
  updatedAt: string;
}

export function buildCallSheetSummaryText(sheet: ShootCallSheet, agencyName: string): string {
  const lines: string[] = [
    `*CALL SHEET — ${sheet.title}*`,
    `${agencyName} · Client: ${sheet.clientName}`,
    `Date: ${sheet.shootDate} | Call: ${sheet.callTime} | Est Wrap: ${sheet.wrapTime}`,
    `Venue: ${sheet.venueName}`,
  ];
  if (sheet.mapsUrl.trim()) lines.push(`Maps: ${sheet.mapsUrl.trim()}`);
  if (sheet.parkingNotes.trim()) lines.push(`Access/Parking: ${sheet.parkingNotes.trim()}`);
  if (sheet.crew.length > 0) {
    lines.push('', '*Crew Roll Call:*');
    sheet.crew.forEach((c) => {
      lines.push(`• ${c.name} (${c.role}) — ${c.callTime}${c.phone ? ` · ${c.phone}` : ''}`);
    });
  }
  if (sheet.shotList.length > 0) {
    lines.push('', '*Shot List:*');
    sheet.shotList.forEach((s, i) => lines.push(`${i + 1}. [${s.done ? 'x' : ' '}] ${s.label}`));
  }
  if (sheet.packingList.length > 0) {
    lines.push('', '*Packing Gear:*');
    sheet.packingList.forEach((p) => lines.push(`• [${p.done ? 'x' : ' '}] ${p.label}`));
  }
  return lines.join('\n');
}

export function buildCrewWhatsAppPingText(
  sheet: ShootCallSheet,
  crew: CallSheetCrewMember,
  agencyName: string,
): string {
  const lines = [
    `Hi ${crew.name} (${crew.role}),`,
    `Shoot call time update from *${agencyName}*:`,
    `• Shoot: *${sheet.title}* (${sheet.clientName})`,
    `• Date: ${sheet.shootDate}`,
    `• Your Call Time: *${crew.callTime || sheet.callTime}* (Est wrap: ${sheet.wrapTime})`,
    `• Venue: ${sheet.venueName}`,
  ];
  if (sheet.mapsUrl.trim()) lines.push(`• Maps: ${sheet.mapsUrl.trim()}`);
  if (sheet.parkingNotes.trim()) lines.push(`• Access/Parking: ${sheet.parkingNotes.trim()}`);
  lines.push('Please reply YES once confirmed.');
  return lines.join('\n');
}

export function normalizeCrewWhatsAppPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D+/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildCallSheetTaskHandoff(input: {
  taskId: string;
  ownerId: string;
  sheet: ShootCallSheet;
  clients: Client[];
  assignee: string;
  shotLabel?: string;
}): DeliverableTask {
  const cleanClient = input.sheet.clientName.trim().toLowerCase();
  const matchedClient = input.clients.find(
    (c) => c.name.trim().toLowerCase() === cleanClient,
  );
  const title = input.shotLabel
    ? `${input.sheet.title} — ${input.shotLabel}`.slice(0, 140)
    : `Shoot: ${input.sheet.title} (${input.sheet.shootDate})`.slice(0, 140);
  const pendingShots = input.sheet.shotList.filter((s) => !s.done);
  const checklistLogs = input.shotLabel
    ? undefined
    : pendingShots.slice(0, 15).map((s) => `0|${s.label}`);

  const noteLines = [
    `Venue: ${input.sheet.venueName} · Call: ${input.sheet.callTime}–${input.sheet.wrapTime}`,
    input.sheet.mapsUrl.trim() ? `Maps: ${input.sheet.mapsUrl.trim()}` : '',
    input.sheet.parkingNotes.trim() ? `Access: ${input.sheet.parkingNotes.trim()}` : '',
    input.sheet.crew.length > 0
      ? `Crew: ${input.sheet.crew.map((c) => `${c.name} (${c.role})`).join(', ')}`
      : '',
  ].filter(Boolean);

  return {
    id: input.taskId,
    ownerId: input.ownerId,
    clientId: matchedClient?.id || '',
    clientName: matchedClient?.name || input.sheet.clientName || 'Client Shoot',
    campaignId: '',
    title,
    deliverableType: 'Video Asset',
    status: 'in_production',
    priority: 'high',
    assignee: input.assignee.trim() || input.sheet.crew[0]?.name || 'Production Team',
    dueDate: input.sheet.shootDate,
    estimatedHours: input.shotLabel ? 2 : 6,
    assetUrl: input.sheet.mapsUrl.trim(),
    notes: noteLines.join('\n').slice(0, 600),
    checklistLogs,
  };
}

/* ============================================================================
 * 5. TIMESTAMPED VIDEO / DESIGN REVIEW NOTES (Free Frame.io replacement)
 * ============================================================================ */

export interface ProofingNote {
  id: string;
  taskId: string;
  taskTitle: string;
  timestamp: string; // e.g., "00:14" or "01:22"
  seconds: number;
  author: string;
  text: string;
  resolved: boolean;
  createdAt: string;
}

export function parseTimestampToSeconds(raw: string): number {
  const clean = String(raw || '').trim();
  if (!clean) return 0;
  if (/^\d+$/.test(clean)) return Math.max(0, Number(clean));
  const parts = clean.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

export function formatSecondsToTimestamp(totalSec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSec) ? totalSec : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function sortProofingNotes(notes: ProofingNote[]): ProofingNote[] {
  return [...notes].sort((a, b) => {
    if (a.seconds !== b.seconds) return a.seconds - b.seconds;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

export function buildProofingNotesSummary(taskTitle: string, notes: ProofingNote[]): string {
  const sorted = sortProofingNotes(notes);
  if (sorted.length === 0) return `No review notes yet for ${taskTitle}.`;
  return [
    `*Review Notes — ${taskTitle}*`,
    ...sorted.map(
      (n, i) => `${i + 1}. [${n.timestamp}] ${n.resolved ? '(Done) ' : ''}${n.text} — ${n.author}`,
    ),
  ].join('\n');
}

/* ============================================================================
 * 6. TASK DEPENDENCIES & LIGHTWEIGHT TIMELINE BAR MATH
 * ============================================================================ */

export type TaskDependencyMap = Record<string, string[]>; // taskId -> array of prerequisite taskIds

export function wouldCreateCycle(
  deps: TaskDependencyMap,
  taskId: string,
  candidatePrereqId: string,
): boolean {
  if (!taskId || !candidatePrereqId) return false;
  if (taskId === candidatePrereqId) return true;
  const visited = new Set<string>();
  const stack = [candidatePrereqId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === taskId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const next = deps[cur] ?? [];
    for (const id of next) {
      if (!visited.has(id)) stack.push(id);
    }
  }
  return false;
}

export function getBlockedByTasks(
  task: DeliverableTask,
  allTasks: DeliverableTask[],
  deps: TaskDependencyMap,
): DeliverableTask[] {
  const prereqIds = deps[task.id] ?? [];
  if (prereqIds.length === 0) return [];
  const byId = new Map(allTasks.map((t) => [t.id, t]));
  return prereqIds
    .map((id) => byId.get(id))
    .filter((t): t is DeliverableTask => Boolean(t && t.status !== 'approved' && t.status !== 'live'));
}

export interface TimelineBarLayout {
  task: DeliverableTask;
  startIso: string;
  endIso: string;
  leftPct: number;
  widthPct: number;
  blockedBy: DeliverableTask[];
}

export function computeTimelineLayout(
  tasks: DeliverableTask[],
  deps: TaskDependencyMap,
  todayIso: string,
): { minIso: string; maxIso: string; totalDays: number; bars: TimelineBarLayout[] } {
  if (tasks.length === 0) {
    return { minIso: todayIso, maxIso: todayIso, totalDays: 14, bars: [] };
  }
  const todayMs = parseIsoDayUtc(todayIso) ?? Date.now();
  const spans = tasks.map((task) => {
    const dueMs = parseIsoDayUtc(task.dueDate) ?? todayMs + 3 * 86_400_000;
    const durationDays = Math.max(2, Math.min(14, Math.ceil((task.estimatedHours || 6) / 4)));
    const startMs = dueMs - (durationDays - 1) * 86_400_000;
    return { task, startMs, endMs: dueMs };
  });

  const minMs = Math.min(...spans.map((s) => s.startMs), todayMs - 86_400_000);
  const maxMs = Math.max(...spans.map((s) => s.endMs), todayMs + 10 * 86_400_000);
  const totalDays = Math.max(7, Math.round((maxMs - minMs) / 86_400_000) + 1);
  const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

  const bars: TimelineBarLayout[] = spans
    .sort((a, b) => a.startMs - b.startMs)
    .map((s) => {
      const startDay = (s.startMs - minMs) / 86_400_000;
      const spanDays = Math.max(1, (s.endMs - s.startMs) / 86_400_000 + 1);
      const leftPct = Math.max(0, Math.min(96, (startDay / totalDays) * 100));
      const widthPct = Math.max(6, Math.min(100 - leftPct, (spanDays / totalDays) * 100));
      return {
        task: s.task,
        startIso: toIso(s.startMs),
        endIso: toIso(s.endMs),
        leftPct: Math.round(leftPct * 10) / 10,
        widthPct: Math.round(widthPct * 10) / 10,
        blockedBy: getBlockedByTasks(s.task, tasks, deps),
      };
    });

  return {
    minIso: toIso(minMs),
    maxIso: toIso(maxMs),
    totalDays,
    bars,
  };
}

/* ============================================================================
 * 7. GPS GEOFENCE & DAILY ROTATING OFFICE QR TOKEN
 * ============================================================================ */

export interface OfficeGeofenceConfig {
  label: string;
  lat: number | null;
  lng: number | null;
  radiusMeters: number;
  qrSecret: string;
}

export const DEFAULT_OFFICE_GEOFENCE: OfficeGeofenceConfig = {
  label: 'Desi Muchads HQ Studio',
  lat: null,
  lng: null,
  radiusMeters: 250,
  qrSecret: 'DM-OFFICE-ROTATE-2026',
};

export function metersBetweenCoords(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6_371_000; // Earth radius in meters
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function checkOfficeGeofence(
  current: { lat: number; lng: number },
  office: OfficeGeofenceConfig,
): { configured: boolean; withinRadius: boolean; distanceMeters: number | null } {
  if (office.lat === null || office.lng === null) {
    return { configured: false, withinRadius: true, distanceMeters: null };
  }
  const distanceMeters = metersBetweenCoords(current.lat, current.lng, office.lat, office.lng);
  return {
    configured: true,
    withinRadius: distanceMeters <= Math.max(25, office.radiusMeters || 250),
    distanceMeters,
  };
}

export function computeDailyOfficeQrToken(
  ownerId: string,
  dateIso: string,
  secret = DEFAULT_OFFICE_GEOFENCE.qrSecret,
): string {
  const seed = `${ownerId}|${dateIso}|${secret}`;
  let h1 = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    h1 ^= seed.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193) >>> 0;
  }
  const code = (h1 % 1_000_000).toString().padStart(6, '0');
  return `DM-QR-${dateIso.replace(/-/g, '')}-${code}`;
}

export function verifyDailyOfficeQrToken(
  scannedValue: string,
  ownerId: string,
  dateIso: string,
  secret = DEFAULT_OFFICE_GEOFENCE.qrSecret,
): boolean {
  const expected = computeDailyOfficeQrToken(ownerId, dateIso, secret);
  return String(scannedValue || '').trim().toUpperCase() === expected.toUpperCase();
}

/* ============================================================================
 * 8. FREELANCER & VENDOR DIRECTORY + PAYOUT LEDGER
 * ============================================================================ */

export type FreelancerSpecialty =
  | 'Video Editor'
  | 'Photographer'
  | 'Videographer'
  | 'Influencer'
  | 'Voice-Over Artist'
  | 'Graphic Designer'
  | 'Copywriter'
  | 'Other';

export interface FreelancerRecord {
  id: string;
  name: string;
  specialty: FreelancerSpecialty;
  phone: string;
  email: string;
  rateLabel: string; // e.g. "₹3,500 / reel"
  gstOrPan: string;
  upiId: string;
  deliverablesOwed: string;
  totalAgreed: number;
  totalPaid: number;
  status: 'active' | 'on_hold' | 'settled';
  notes: string;
}

export function computeFreelancerPendingBalance(f: Pick<FreelancerRecord, 'totalAgreed' | 'totalPaid'>): number {
  return Math.max(0, Math.round(((Number(f.totalAgreed) || 0) - (Number(f.totalPaid) || 0)) * 100) / 100);
}

export function computeFreelancerSummary(list: FreelancerRecord[]): {
  count: number;
  totalAgreed: number;
  totalPaid: number;
  totalPending: number;
} {
  let totalAgreed = 0;
  let totalPaid = 0;
  let totalPending = 0;
  for (const f of list) {
    totalAgreed += Number(f.totalAgreed) || 0;
    totalPaid += Number(f.totalPaid) || 0;
    totalPending += computeFreelancerPendingBalance(f);
  }
  return {
    count: list.length,
    totalAgreed: Math.round(totalAgreed * 100) / 100,
    totalPaid: Math.round(totalPaid * 100) / 100,
    totalPending: Math.round(totalPending * 100) / 100,
  };
}

export function buildFreelancerWhatsAppUrl(f: FreelancerRecord, agencyName: string): string {
  const digits = String(f.phone || '').replace(/\D/g, '');
  const pending = computeFreelancerPendingBalance(f);
  const text = encodeURIComponent(
    `Hi ${f.name}, checking in from ${agencyName} regarding: ${f.deliverablesOwed || 'current assignment'}.${
      pending > 0 ? ` Pending payout balance: ₹${pending.toLocaleString('en-IN')}.` : ''
    }`,
  );
  return digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`;
}

/* ============================================================================
 * 9. ONBOARDING & OFFBOARDING CHECKLISTS
 * ============================================================================ */

export interface LifecycleChecklistItem {
  id: string;
  label: string;
  category: 'Access' | 'Legal' | 'Gear' | 'Payroll' | 'Handover';
  done: boolean;
}

export interface LifecycleChecklist {
  id: string;
  personName: string;
  roleTitle: string;
  kind: 'onboarding' | 'offboarding';
  effectiveDate: string;
  items: LifecycleChecklistItem[];
}

export function createDefaultOnboardingChecklist(
  personName: string,
  roleTitle: string,
  effectiveDate: string,
): LifecycleChecklist {
  const id = `lc_on_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    personName,
    roleTitle,
    kind: 'onboarding',
    effectiveDate,
    items: [
      { id: `${id}_1`, label: 'Signed NDA & Offer Letter collected', category: 'Legal', done: false },
      { id: `${id}_2`, label: 'Work email, Drive & ERP workspace access granted', category: 'Access', done: false },
      { id: `${id}_3`, label: 'PAN / Bank details added for payroll', category: 'Payroll', done: false },
      { id: `${id}_4`, label: 'Laptop / Camera / Studio gear issued & logged', category: 'Gear', done: false },
      { id: `${id}_5`, label: 'Brand book & SOP walkthrough completed', category: 'Handover', done: false },
    ],
  };
}

export function createDefaultOffboardingChecklist(
  personName: string,
  roleTitle: string,
  effectiveDate: string,
): LifecycleChecklist {
  const id = `lc_off_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    personName,
    roleTitle,
    kind: 'offboarding',
    effectiveDate,
    items: [
      { id: `${id}_1`, label: 'Active client files & passwords handed over', category: 'Handover', done: false },
      { id: `${id}_2`, label: 'Laptop, drives, badges & studio gear returned', category: 'Gear', done: false },
      { id: `${id}_3`, label: 'ERP, Drive, Meta & social account access revoked', category: 'Access', done: false },
      { id: `${id}_4`, label: 'Relieving letter & exit NDA acknowledgment signed', category: 'Legal', done: false },
      { id: `${id}_5`, label: 'Full & final settlement slip generated & paid', category: 'Payroll', done: false },
    ],
  };
}

/* ============================================================================
 * 10. SHIFT ROSTER & SWAP REQUESTS
 * ============================================================================ */

export type ShiftSlotType = 'Day' | 'Shoot' | 'Weekend' | 'Late Edit' | 'Off';

export interface ShiftEntry {
  id: string;
  day: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
  team: 'Social' | 'Editing' | 'Shoot' | 'Strategy';
  memberName: string;
  slot: ShiftSlotType;
  note?: string;
}

export interface ShiftSwapRequest {
  id: string;
  shiftId: string;
  day: ShiftEntry['day'];
  fromMember: string;
  toMember: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export const ROSTER_DAYS: ShiftEntry['day'][] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const ROSTER_TEAMS: ShiftEntry['team'][] = ['Social', 'Editing', 'Shoot', 'Strategy'];

/* ============================================================================
 * 11. GEAR INVENTORY (for Smart CSV Importer & Studio Ops)
 * ============================================================================ */

export interface StudioGearItem {
  id: string;
  name: string;
  category: string;
  serialNumber: string;
  assignedTo: string;
  status: 'available' | 'on_shoot' | 'maintenance';
}

/* ============================================================================
 * 12. NATIVE MOBILE WEB SHARE TARGET PARSER
 * ============================================================================ */

export interface SharedPayload {
  title: string;
  text: string;
  url: string;
  combined: string;
  extractedPhone: string;
  extractedEmail: string;
  extractedAmount: number | null;
}

export function parseShareTargetParams(search: string): SharedPayload | null {
  const params = new URLSearchParams(search);
  const title = (params.get('share_title') || params.get('title') || '').trim();
  const text = (params.get('share_text') || params.get('text') || '').trim();
  const url = (params.get('share_url') || params.get('url') || '').trim();
  const sharedFlag = params.get('shared') === '1';
  if (!sharedFlag && !title && !text && !url) return null;

  const combined = [title, text, url].filter(Boolean).join('\n');
  const phoneMatch = /(?:\+?\d[\d\s\-()]{8,}\d)/.exec(combined);
  const emailMatch = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.exec(combined);
  const amountMatch = /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i.exec(combined);
  const rawAmount = amountMatch ? Number(amountMatch[1].replace(/,/g, '')) : NaN;

  return {
    title,
    text,
    url,
    combined,
    extractedPhone: phoneMatch ? phoneMatch[0].replace(/\s+/g, ' ').trim() : '',
    extractedEmail: emailMatch ? emailMatch[0] : '',
    extractedAmount: Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : null,
  };
}

/* ============================================================================
 * 13. OFFLINE ACTION QUEUE
 * ============================================================================ */

export type OfflineActionKind = 'attendance_in' | 'attendance_out' | 'expense' | 'call_note';

export interface OfflineQueuedAction {
  id: string;
  kind: OfflineActionKind;
  label: string;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  lastError?: string;
}

const OFFLINE_QUEUE_PREFIX = 'dm_offline_queue:';

export function loadOfflineQueue(ownerId: string): OfflineQueuedAction[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${OFFLINE_QUEUE_PREFIX}${ownerId || 'default'}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(ownerId: string, queue: OfflineQueuedAction[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${OFFLINE_QUEUE_PREFIX}${ownerId || 'default'}`,
      JSON.stringify(queue.slice(0, 100)),
    );
  } catch {
    // ignore storage quota errors
  }
}

export function enqueueOfflineAction(
  queue: OfflineQueuedAction[],
  action: Omit<OfflineQueuedAction, 'id' | 'createdAt' | 'attempts'>,
): OfflineQueuedAction[] {
  const next: OfflineQueuedAction = {
    ...action,
    id: `off_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    attempts: 0,
  };
  return [...queue, next].slice(-100);
}

export function removeOfflineAction(
  queue: OfflineQueuedAction[],
  actionId: string,
): OfflineQueuedAction[] {
  return queue.filter((a) => a.id !== actionId);
}

/* ============================================================================
 * 14. DIGITAL BUSINESS CARD (vCard 3.0 .vcf GENERATOR)
 * ============================================================================ */

export interface DigitalCardInput {
  fullName: string;
  roleTitle: string;
  agencyName: string;
  phone?: string;
  email?: string;
  website?: string;
  location?: string;
  upiId?: string;
}

function escapeVCard(val: string): string {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export function buildVCardString(card: DigitalCardInput): string {
  const parts = card.fullName.trim().split(/\s+/);
  const firstName = parts[0] || card.fullName.trim();
  const lastName = parts.slice(1).join(' ');
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${escapeVCard(lastName)};${escapeVCard(firstName)};;;`,
    `FN:${escapeVCard(card.fullName)}`,
    `ORG:${escapeVCard(card.agencyName)}`,
    `TITLE:${escapeVCard(card.roleTitle)}`,
  ];
  if (card.phone?.trim()) lines.push(`TEL;TYPE=CELL,VOICE:${card.phone.trim()}`);
  if (card.email?.trim()) lines.push(`EMAIL;TYPE=INTERNET:${card.email.trim()}`);
  if (card.website?.trim()) lines.push(`URL:${card.website.trim()}`);
  if (card.location?.trim()) lines.push(`ADR;TYPE=WORK:;;${escapeVCard(card.location)};;;;`);
  if (card.upiId?.trim()) lines.push(`NOTE:UPI: ${escapeVCard(card.upiId.trim())}`);
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export function sanitizeVcfFilename(name: string): string {
  const slug = String(name || 'contact')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return `${slug || 'contact'}.vcf`;
}

/* ============================================================================
 * 15. SMART CSV PARSER & BULK IMPORTER (Expenses, Freelancers, Gear Lists)
 * ============================================================================ */

export function parseCsvRows(csvText: string): { headers: string[]; rows: string[][] } {
  const lines: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const normalized = String(csvText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    const next = normalized[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) lines.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) lines.push(row);

  if (lines.length === 0) return { headers: [], rows: [] };
  return {
    headers: lines[0].map((h) => h.trim()),
    rows: lines.slice(1),
  };
}

function findHeaderIdx(headers: string[], aliases: string[]): number {
  const lower = headers.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  for (const alias of aliases) {
    const norm = alias.toLowerCase().replace(/[^a-z0-9]/g, '');
    const exact = lower.indexOf(norm);
    if (exact !== -1) return exact;
  }
  for (const alias of aliases) {
    const norm = alias.toLowerCase().replace(/[^a-z0-9]/g, '');
    const partial = lower.findIndex((h) => h.includes(norm));
    if (partial !== -1) return partial;
  }
  return -1;
}

const VALID_EXPENSE_CATS: ExpenseCategory[] = [
  'MarTech SaaS',
  'Freelancer',
  'Production',
  'Media Tooling',
  'Overhead',
];

export function mapCsvToExpenses(
  csvText: string,
  ownerId: string,
  todayIso: string,
  clients: Client[] = [],
): Expense[] {
  const { headers, rows } = parseCsvRows(csvText);
  if (headers.length === 0) return [];
  const vendorIdx = findHeaderIdx(headers, ['vendor', 'name', 'merchant', 'payee', 'description']);
  const amountIdx = findHeaderIdx(headers, ['amount', 'cost', 'total', 'price', 'inr']);
  const catIdx = findHeaderIdx(headers, ['category', 'type', 'group']);
  const dateIdx = findHeaderIdx(headers, ['date', 'expensedate', 'day']);
  const clientIdx = findHeaderIdx(headers, ['client', 'clientname', 'project']);
  const notesIdx = findHeaderIdx(headers, ['notes', 'note', 'memo', 'details']);

  const out: Expense[] = [];
  rows.forEach((cols, i) => {
    const vendor = (vendorIdx >= 0 ? cols[vendorIdx] : cols[0] || '').trim();
    const rawAmt = Number(String(amountIdx >= 0 ? cols[amountIdx] : cols[1] || '0').replace(/[₹$,\s]/g, ''));
    if (!vendor || !Number.isFinite(rawAmt) || rawAmt <= 0) return;
    const rawCat = (catIdx >= 0 ? cols[catIdx] : '').trim();
    const matchedCat =
      VALID_EXPENSE_CATS.find((c) => c.toLowerCase() === rawCat.toLowerCase()) ?? 'Overhead';
    const rawDate = (dateIdx >= 0 ? cols[dateIdx] : '').trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayIso;
    const rawClient = (clientIdx >= 0 ? cols[clientIdx] : '').trim();
    const matchedClient = clients.find(
      (c) => c.name.toLowerCase() === rawClient.toLowerCase(),
    );
    out.push({
      id: `exp_csv_${Date.now()}_${i}`,
      ownerId,
      clientId: matchedClient?.id || 'overhead',
      clientName: matchedClient?.name || rawClient || 'Agency Overhead',
      vendor: vendor.slice(0, 80),
      category: matchedCat,
      amount: Math.round(rawAmt * 100) / 100,
      date,
      billableToClient: Boolean(matchedClient),
      status: 'pending',
      notes: ((notesIdx >= 0 ? cols[notesIdx] : '') || 'Imported via Smart CSV').slice(0, 300),
    });
  });
  return out;
}

export function mapCsvToFreelancers(csvText: string): FreelancerRecord[] {
  const { headers, rows } = parseCsvRows(csvText);
  if (headers.length === 0) return [];
  const nameIdx = findHeaderIdx(headers, ['name', 'freelancer', 'vendor', 'artist']);
  const specIdx = findHeaderIdx(headers, ['specialty', 'role', 'skill', 'category']);
  const phoneIdx = findHeaderIdx(headers, ['phone', 'mobile', 'whatsapp', 'contact']);
  const emailIdx = findHeaderIdx(headers, ['email', 'mail']);
  const rateIdx = findHeaderIdx(headers, ['rate', 'ratelabel', 'fee']);
  const taxIdx = findHeaderIdx(headers, ['gst', 'pan', 'gstpan', 'taxid']);
  const upiIdx = findHeaderIdx(headers, ['upi', 'upiid']);
  const delivIdx = findHeaderIdx(headers, ['deliverables', 'work', 'project', 'owed']);
  const agreedIdx = findHeaderIdx(headers, ['agreed', 'totalagreed', 'budget', 'total']);
  const paidIdx = findHeaderIdx(headers, ['paid', 'totalpaid', 'advance']);

  const specs: FreelancerSpecialty[] = [
    'Video Editor',
    'Photographer',
    'Videographer',
    'Influencer',
    'Voice-Over Artist',
    'Graphic Designer',
    'Copywriter',
    'Other',
  ];

  const out: FreelancerRecord[] = [];
  rows.forEach((cols, i) => {
    const name = (nameIdx >= 0 ? cols[nameIdx] : cols[0] || '').trim();
    if (!name) return;
    const rawSpec = (specIdx >= 0 ? cols[specIdx] : '').trim();
    const specialty =
      specs.find((s) => s.toLowerCase().includes(rawSpec.toLowerCase()) && rawSpec.length > 0) ??
      'Other';
    const totalAgreed = Math.max(
      0,
      Number(String(agreedIdx >= 0 ? cols[agreedIdx] : '0').replace(/[₹$,\s]/g, '')) || 0,
    );
    const totalPaid = Math.max(
      0,
      Number(String(paidIdx >= 0 ? cols[paidIdx] : '0').replace(/[₹$,\s]/g, '')) || 0,
    );
    out.push({
      id: `frl_csv_${Date.now()}_${i}`,
      name,
      specialty,
      phone: phoneIdx >= 0 ? cols[phoneIdx] || '' : '',
      email: emailIdx >= 0 ? cols[emailIdx] || '' : '',
      rateLabel: rateIdx >= 0 ? cols[rateIdx] || '' : '',
      gstOrPan: taxIdx >= 0 ? cols[taxIdx] || '' : '',
      upiId: upiIdx >= 0 ? cols[upiIdx] || '' : '',
      deliverablesOwed: delivIdx >= 0 ? cols[delivIdx] || '' : '',
      totalAgreed,
      totalPaid,
      status: totalAgreed > 0 && totalPaid >= totalAgreed ? 'settled' : 'active',
      notes: 'Imported via Smart CSV',
    });
  });
  return out;
}

export function mapCsvToGearItems(csvText: string): StudioGearItem[] {
  const { headers, rows } = parseCsvRows(csvText);
  if (headers.length === 0) return [];
  const nameIdx = findHeaderIdx(headers, ['name', 'item', 'gear', 'equipment']);
  const catIdx = findHeaderIdx(headers, ['category', 'type']);
  const serialIdx = findHeaderIdx(headers, ['serial', 'serialnumber', 'sku', 'id']);
  const assignedIdx = findHeaderIdx(headers, ['assigned', 'assignedto', 'holder', 'owner']);
  const statusIdx = findHeaderIdx(headers, ['status', 'state']);

  const out: StudioGearItem[] = [];
  rows.forEach((cols, i) => {
    const name = (nameIdx >= 0 ? cols[nameIdx] : cols[0] || '').trim();
    if (!name) return;
    const rawStatus = (statusIdx >= 0 ? cols[statusIdx] : '').toLowerCase();
    const status: StudioGearItem['status'] = rawStatus.includes('maint')
      ? 'maintenance'
      : rawStatus.includes('shoot') || rawStatus.includes('out')
        ? 'on_shoot'
        : 'available';
    out.push({
      id: `gear_csv_${Date.now()}_${i}`,
      name,
      category: (catIdx >= 0 ? cols[catIdx] : '') || 'Camera / Studio',
      serialNumber: serialIdx >= 0 ? cols[serialIdx] || '' : '',
      assignedTo: assignedIdx >= 0 ? cols[assignedIdx] || '' : '',
      status,
    });
  });
  return out;
}

/* ============================================================================
 * WORKSPACE-SCOPED LOCAL STORAGE HELPER FOR AUXILIARY OPS DATA
 * ============================================================================ */

export function loadOpsStore<T>(namespace: string, ownerId: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(`dm_ops:${namespace}:${ownerId || 'default'}`);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveOpsStore<T>(namespace: string, ownerId: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `dm_ops:${namespace}:${ownerId || 'default'}`,
      JSON.stringify(value),
    );
  } catch {
    // ignore storage quota errors
  }
}

export function collectAuxiliaryOpsSnapshot(ownerId: string): Record<string, unknown> {
  return {
    callSheets: loadOpsStore<ShootCallSheet[]>('call_sheets', ownerId, []),
    proofingNotes: loadOpsStore<ProofingNote[]>('proofing_notes', ownerId, []),
    taskDependencies: loadOpsStore<TaskDependencyMap>('task_deps', ownerId, {}),
    officeGeofence: loadOpsStore<OfficeGeofenceConfig>('office_geo', ownerId, DEFAULT_OFFICE_GEOFENCE),
    freelancers: loadOpsStore<FreelancerRecord[]>('freelancers', ownerId, []),
    checklists: loadOpsStore<LifecycleChecklist[]>('checklists', ownerId, []),
    shiftRoster: loadOpsStore<ShiftEntry[]>('shift_roster', ownerId, []),
    shiftSwaps: loadOpsStore<ShiftSwapRequest[]>('shift_swaps', ownerId, []),
    gearInventory: loadOpsStore<StudioGearItem[]>('gear_inventory', ownerId, []),
  };
}
