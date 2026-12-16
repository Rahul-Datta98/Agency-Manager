import {
  OWNER_NOTE_CATEGORIES,
  OWNER_NOTE_PRIORITIES,
  type OwnerNote,
  type OwnerNoteCategory,
  type OwnerNotePriorityLevel,
  type OwnerNoteSeverity,
  type OwnerNoteStatus,
  type OwnerPhoneChannel,
  type OwnerPhoneMinPriority,
  type OwnerPhoneTarget,
} from '../types/erp';

export type OwnerNoteFilterTab = 'all' | 'urgent' | 'minor' | 'open' | 'resolved';

export interface OwnerNoteSummary {
  totalCount: number;
  openCount: number;
  urgentOpenCount: number;
  minorOpenCount: number;
  resolvedCount: number;
  pinnedOpenCount: number;
}

export interface OwnerNotePrioritySummary {
  p1: number;
  p2: number;
  p3: number;
  p4: number;
}

export interface OwnerCategoryCount {
  category: string;
  count: number;
  urgentCount: number;
}

export interface ParsedDiscussionReply {
  author: string;
  timeLabel: string;
  text: string;
}

export const OWNER_NOTE_LIMITS = {
  titleMax: 160,
  detailsMax: 1200,
  categoryMax: 48,
  actorMax: 100,
  maxReplies: 15,
  replyMaxChars: 220,
  phoneNotesMax: 200,
} as const;

const VALID_SEVERITIES: readonly OwnerNoteSeverity[] = ['urgent', 'minor'];
const VALID_STATUSES: readonly OwnerNoteStatus[] = ['open', 'acknowledged', 'resolved'];
const VALID_PRIORITIES: readonly OwnerNotePriorityLevel[] = [
  'p1_critical',
  'p2_high',
  'p3_normal',
  'p4_low',
];
const VALID_CHANNELS: readonly OwnerPhoneChannel[] = [
  'sms_whatsapp',
  'sms',
  'whatsapp',
  'webhook',
];
const VALID_MIN_PRIORITIES: readonly OwnerPhoneMinPriority[] = ['all', 'p1_p2_urgent'];

export function sanitizeOwnerNoteCategory(
  raw: string | undefined | null,
  fallback: string = 'Urgent Work',
): string {
  const cleaned = String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, OWNER_NOTE_LIMITS.categoryMax);
  return cleaned || fallback;
}

export function collectOwnerNoteCategories(
  notes: Pick<OwnerNote, 'category'>[],
  customTags: string[] = [],
  defaults: readonly string[] = OWNER_NOTE_CATEGORIES,
): string[] {
  const seenLower = new Set<string>();
  const result: string[] = [];

  const pushUnique = (raw: string | undefined | null) => {
    const clean = sanitizeOwnerNoteCategory(raw, '');
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seenLower.has(key)) return;
    seenLower.add(key);
    result.push(clean);
  };

  for (const tag of defaults) pushUnique(tag);
  for (const tag of customTags) pushUnique(tag);
  for (const note of notes) pushUnique(note.category);

  return result;
}

export function summarizeOwnerNoteCategories(
  notes: Pick<OwnerNote, 'category' | 'status' | 'severity'>[],
  categories: readonly string[],
  includeResolved: boolean = false,
): OwnerCategoryCount[] {
  const bucket = new Map<string, { category: string; count: number; urgentCount: number }>();

  for (const cat of categories) {
    const clean = sanitizeOwnerNoteCategory(cat, '');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!bucket.has(key)) {
      bucket.set(key, { category: clean, count: 0, urgentCount: 0 });
    }
  }

  for (const n of notes) {
    if (!includeResolved && n.status === 'resolved') continue;
    const clean = sanitizeOwnerNoteCategory(n.category);
    const key = clean.toLowerCase();
    let entry = bucket.get(key);
    if (!entry) {
      entry = { category: clean, count: 0, urgentCount: 0 };
      bucket.set(key, entry);
    }
    entry.count += 1;
    if (n.severity === 'urgent' && n.status !== 'resolved') {
      entry.urgentCount += 1;
    }
  }

  return Array.from(bucket.values());
}

export function resolveOwnerNotePriority(
  note: Pick<OwnerNote, 'priorityLevel' | 'severity'>,
): OwnerNotePriorityLevel {
  if (note.priorityLevel && VALID_PRIORITIES.includes(note.priorityLevel)) {
    return note.priorityLevel;
  }
  return note.severity === 'urgent' ? 'p1_critical' : 'p3_normal';
}

export function getOwnerPriorityWeight(level: OwnerNotePriorityLevel): number {
  switch (level) {
    case 'p1_critical':
      return 1;
    case 'p2_high':
      return 2;
    case 'p3_normal':
      return 3;
    case 'p4_low':
      return 4;
    default:
      return 3;
  }
}

export function getOwnerPriorityMeta(level: OwnerNotePriorityLevel) {
  return (
    OWNER_NOTE_PRIORITIES.find((item) => item.value === level) ?? OWNER_NOTE_PRIORITIES[2]
  );
}

export function sanitizeOwnerNoteInput(input: {
  id: string;
  ownerId: string;
  title: string;
  details: string;
  severity: OwnerNoteSeverity;
  priorityLevel?: OwnerNotePriorityLevel;
  category: OwnerNoteCategory;
  status?: OwnerNoteStatus;
  pinned?: boolean;
  targetOwner?: string;
  handledBy?: string;
  createdBy: string;
  resolvedBy?: string;
  discussionLog?: string[];
  pushNotifyOnCreate?: boolean;
  pushNotifyOnUpdate?: boolean;
  lastPushAt?: string;
  lastPushSummary?: string;
  updatedAtMs?: number;
}): OwnerNote {
  const severity: OwnerNoteSeverity = VALID_SEVERITIES.includes(input.severity)
    ? input.severity
    : 'urgent';
  const priorityLevel = resolveOwnerNotePriority({
    priorityLevel: input.priorityLevel,
    severity,
  });
  const status: OwnerNoteStatus = VALID_STATUSES.includes(input.status as OwnerNoteStatus)
    ? (input.status as OwnerNoteStatus)
    : 'open';
  const category: OwnerNoteCategory = sanitizeOwnerNoteCategory(
    input.category,
    severity === 'urgent' ? 'Urgent Work' : 'Business Update',
  );

  const cleanTitle = input.title.trim().slice(0, OWNER_NOTE_LIMITS.titleMax) || 'Owner Important Note';
  const cleanDetails = (input.details ?? '').trim().slice(0, OWNER_NOTE_LIMITS.detailsMax);
  const cleanCreatedBy =
    (input.createdBy ?? '').trim().slice(0, OWNER_NOTE_LIMITS.actorMax) || 'Agency Owner';
  const cleanTargetOwner =
    (input.targetOwner ?? '').trim().slice(0, OWNER_NOTE_LIMITS.actorMax) || 'All Owners';
  const cleanHandledBy = (input.handledBy ?? '').trim().slice(0, OWNER_NOTE_LIMITS.actorMax);
  const cleanResolvedBy = (input.resolvedBy ?? '').trim().slice(0, OWNER_NOTE_LIMITS.actorMax);
  const cleanReplies = Array.isArray(input.discussionLog)
    ? input.discussionLog
        .map((r) => String(r).trim().slice(0, OWNER_NOTE_LIMITS.replyMaxChars))
        .filter((r) => r.length > 0)
        .slice(-OWNER_NOTE_LIMITS.maxReplies)
    : [];

  return {
    id: input.id,
    ownerId: input.ownerId,
    title: cleanTitle,
    details: cleanDetails,
    severity,
    priorityLevel,
    category,
    status,
    pinned: Boolean(input.pinned),
    targetOwner: cleanTargetOwner,
    handledBy: cleanHandledBy,
    createdBy: cleanCreatedBy,
    resolvedBy: cleanResolvedBy,
    discussionLog: cleanReplies,
    pushNotifyOnCreate: input.pushNotifyOnCreate !== false,
    pushNotifyOnUpdate: input.pushNotifyOnUpdate !== false,
    ...(typeof input.lastPushAt === 'string' && input.lastPushAt
      ? { lastPushAt: input.lastPushAt.slice(0, 64) }
      : {}),
    ...(typeof input.lastPushSummary === 'string' && input.lastPushSummary
      ? { lastPushSummary: input.lastPushSummary.slice(0, 200) }
      : {}),
    ...(typeof input.updatedAtMs === 'number' ? { updatedAtMs: input.updatedAtMs } : {}),
  };
}

export function normalizeOwnerPhoneNumber(raw: string): {
  normalized: string;
  digits: string;
  valid: boolean;
  error?: string;
} {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { normalized: '', digits: '', valid: false, error: 'Phone number is required.' };
  }

  let cleaned = trimmed.replace(/[\s\-().]/g, '');
  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }

  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1).replace(/\D/g, '');
    const normalized = `+${digits}`;
    const valid = /^\+[1-9]\d{7,14}$/.test(normalized);
    return {
      normalized,
      digits,
      valid,
      ...(valid ? {} : { error: 'Enter a valid international number (e.g., +919820111223).' }),
    };
  }

  const digits = cleaned.replace(/\D/g, '');
  if (!digits) {
    return { normalized: '', digits: '', valid: false, error: 'Phone number must contain digits.' };
  }

  let normalizedDigits = digits;
  // Standard Indian 10-digit mobile numbers auto-normalized to +91
  if (/^[6-9]\d{9}$/.test(digits)) {
    normalizedDigits = `91${digits}`;
  } else if (/^0[6-9]\d{9}$/.test(digits)) {
    normalizedDigits = `91${digits.slice(1)}`;
  }

  const normalized = `+${normalizedDigits}`;
  const valid = /^\+[1-9]\d{7,14}$/.test(normalized);
  return {
    normalized,
    digits: normalizedDigits,
    valid,
    ...(valid ? {} : { error: 'Enter 10-digit mobile number or +country code (8–15 digits).' }),
  };
}

export function sanitizeOwnerPhoneTargetInput(input: {
  id: string;
  ownerId: string;
  ownerName: string;
  phoneNumber: string;
  channel?: OwnerPhoneChannel;
  minPriority?: OwnerPhoneMinPriority;
  enabled?: boolean;
  notes?: string;
  updatedAtMs?: number;
}): { ok: true; target: OwnerPhoneTarget } | { ok: false; error: string } {
  const cleanName = (input.ownerName ?? '').trim().slice(0, OWNER_NOTE_LIMITS.actorMax);
  if (!cleanName) {
    return { ok: false, error: 'Owner name is required.' };
  }
  const phoneCheck = normalizeOwnerPhoneNumber(input.phoneNumber);
  if (!phoneCheck.valid) {
    return { ok: false, error: phoneCheck.error || 'Enter a valid Owner phone number.' };
  }
  const channel: OwnerPhoneChannel = VALID_CHANNELS.includes(input.channel as OwnerPhoneChannel)
    ? (input.channel as OwnerPhoneChannel)
    : 'sms_whatsapp';
  const minPriority: OwnerPhoneMinPriority = VALID_MIN_PRIORITIES.includes(
    input.minPriority as OwnerPhoneMinPriority,
  )
    ? (input.minPriority as OwnerPhoneMinPriority)
    : 'all';

  return {
    ok: true,
    target: {
      id: input.id,
      ownerId: input.ownerId,
      ownerName: cleanName,
      phoneNumber: phoneCheck.normalized,
      channel,
      minPriority,
      enabled: input.enabled !== false,
      notes: (input.notes ?? '').trim().slice(0, OWNER_NOTE_LIMITS.phoneNotesMax),
      ...(typeof input.updatedAtMs === 'number' ? { updatedAtMs: input.updatedAtMs } : {}),
    },
  };
}

export function shouldPushToOwnerTarget(
  note: Pick<OwnerNote, 'severity' | 'priorityLevel' | 'pushNotifyOnCreate' | 'pushNotifyOnUpdate'>,
  target: Pick<OwnerPhoneTarget, 'enabled' | 'minPriority'>,
  trigger: 'created' | 'updated',
): boolean {
  if (!target.enabled) return false;
  if (trigger === 'created' && note.pushNotifyOnCreate === false) return false;
  if (trigger === 'updated' && note.pushNotifyOnUpdate === false) return false;
  if (target.minPriority === 'all') return true;
  const level = resolveOwnerNotePriority(note);
  return note.severity === 'urgent' || level === 'p1_critical' || level === 'p2_high';
}

export function buildOwnerPushMessage(
  note: Pick<
    OwnerNote,
    'title' | 'details' | 'severity' | 'priorityLevel' | 'category' | 'status' | 'createdBy' | 'handledBy'
  >,
  trigger: 'created' | 'updated',
): string {
  const level = resolveOwnerNotePriority(note);
  const meta = getOwnerPriorityMeta(level);
  const sevTag = note.severity === 'urgent' ? 'URGENT' : 'IMPORTANT';
  const verb = trigger === 'created' ? 'CREATED' : 'UPDATED';
  const actor = note.handledBy?.trim()
    ? `Handler: ${note.handledBy.trim()}`
    : `By: ${note.createdBy || 'Owner'}`;
  const detailPreview = note.details.trim()
    ? ` — ${note.details.trim().replace(/\s+/g, ' ').slice(0, 140)}`
    : '';
  return `[${meta.code} ${sevTag} · ${verb}] ${note.title} (${note.category} · ${note.status.toUpperCase()} · ${actor})${detailPreview}`;
}

export function formatOwnerDiscussionEntry(
  author: string,
  message: string,
  now: Date = new Date(),
): string {
  const cleanAuthor = (author.trim() || 'Owner').replace(/\|/g, '-').slice(0, 48);
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const cleanMsg = message.trim().replace(/\s+/g, ' ');
  const prefix = `${cleanAuthor} · ${hh}:${mm} | `;
  const maxMsgLen = Math.max(20, OWNER_NOTE_LIMITS.replyMaxChars - prefix.length);
  return `${prefix}${cleanMsg.slice(0, maxMsgLen)}`;
}

export function appendOwnerDiscussionReply(
  existingReplies: string[] | undefined,
  author: string,
  message: string,
  now: Date = new Date(),
): string[] {
  const cleanMsg = message.trim();
  if (!cleanMsg) return Array.isArray(existingReplies) ? existingReplies : [];
  const nextEntry = formatOwnerDiscussionEntry(author, cleanMsg, now);
  const prev = Array.isArray(existingReplies)
    ? existingReplies.map((r) => String(r).slice(0, OWNER_NOTE_LIMITS.replyMaxChars))
    : [];
  return [...prev, nextEntry].slice(-OWNER_NOTE_LIMITS.maxReplies);
}

export function parseOwnerDiscussionEntry(raw: string): ParsedDiscussionReply {
  const idx = raw.indexOf(' | ');
  if (idx === -1) {
    return { author: 'Owner', timeLabel: '', text: raw };
  }
  const meta = raw.slice(0, idx);
  const text = raw.slice(idx + 3);
  const sep = meta.lastIndexOf(' · ');
  if (sep === -1) {
    return { author: meta.trim() || 'Owner', timeLabel: '', text };
  }
  return {
    author: meta.slice(0, sep).trim() || 'Owner',
    timeLabel: meta.slice(sep + 3).trim(),
    text,
  };
}

export function summarizeOwnerNotes(notes: OwnerNote[]): OwnerNoteSummary {
  let openCount = 0;
  let urgentOpenCount = 0;
  let minorOpenCount = 0;
  let resolvedCount = 0;
  let pinnedOpenCount = 0;

  for (const n of notes) {
    if (n.status === 'resolved') {
      resolvedCount += 1;
    } else {
      openCount += 1;
      if (n.severity === 'urgent') urgentOpenCount += 1;
      else minorOpenCount += 1;
      if (n.pinned) pinnedOpenCount += 1;
    }
  }

  return {
    totalCount: notes.length,
    openCount,
    urgentOpenCount,
    minorOpenCount,
    resolvedCount,
    pinnedOpenCount,
  };
}

export function summarizeOwnerNotePriorities(notes: OwnerNote[]): OwnerNotePrioritySummary {
  const counts: OwnerNotePrioritySummary = { p1: 0, p2: 0, p3: 0, p4: 0 };
  for (const n of notes) {
    if (n.status === 'resolved') continue;
    const p = resolveOwnerNotePriority(n);
    if (p === 'p1_critical') counts.p1 += 1;
    else if (p === 'p2_high') counts.p2 += 1;
    else if (p === 'p3_normal') counts.p3 += 1;
    else counts.p4 += 1;
  }
  return counts;
}

export function sortOwnerNotes(notes: OwnerNote[]): OwnerNote[] {
  return [...notes].sort((a, b) => {
    const aResolved = a.status === 'resolved' ? 1 : 0;
    const bResolved = b.status === 'resolved' ? 1 : 0;
    if (aResolved !== bResolved) return aResolved - bResolved;

    const pA = getOwnerPriorityWeight(resolveOwnerNotePriority(a));
    const pB = getOwnerPriorityWeight(resolveOwnerNotePriority(b));
    if (pA !== pB) return pA - pB;

    const pinA = a.pinned ? 0 : 1;
    const pinB = b.pinned ? 0 : 1;
    if (pinA !== pinB) return pinA - pinB;

    const sevA = a.severity === 'urgent' ? 0 : 1;
    const sevB = b.severity === 'urgent' ? 0 : 1;
    if (sevA !== sevB) return sevA - sevB;

    const msDiff = (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0);
    if (msDiff !== 0) return msDiff;
    return b.id.localeCompare(a.id);
  });
}

export function filterOwnerNotes(
  notes: OwnerNote[],
  options: {
    tab?: OwnerNoteFilterTab;
    priority?: OwnerNotePriorityLevel | 'all';
    category?: OwnerNoteCategory | 'all';
    query?: string;
  } = {},
): OwnerNote[] {
  const tab = options.tab ?? 'all';
  const priority = options.priority ?? 'all';
  const category = options.category ?? 'all';
  const q = (options.query ?? '').trim().toLowerCase();

  const normalizedCategoryFilter = category === 'all' ? 'all' : category.trim().toLowerCase();

  const filtered = notes.filter((n) => {
    if (tab === 'urgent' && (n.severity !== 'urgent' || n.status === 'resolved')) return false;
    if (tab === 'minor' && (n.severity !== 'minor' || n.status === 'resolved')) return false;
    if (tab === 'open' && n.status === 'resolved') return false;
    if (tab === 'resolved' && n.status !== 'resolved') return false;
    if (priority !== 'all' && resolveOwnerNotePriority(n) !== priority) return false;
    if (
      normalizedCategoryFilter !== 'all' &&
      n.category.trim().toLowerCase() !== normalizedCategoryFilter
    ) {
      return false;
    }
    if (!q) return true;
    return (
      n.title.toLowerCase().includes(q) ||
      n.details.toLowerCase().includes(q) ||
      n.category.toLowerCase().includes(q) ||
      resolveOwnerNotePriority(n).toLowerCase().includes(q) ||
      n.createdBy.toLowerCase().includes(q) ||
      n.handledBy.toLowerCase().includes(q) ||
      n.targetOwner.toLowerCase().includes(q) ||
      (n.discussionLog ?? []).some((reply) => reply.toLowerCase().includes(q))
    );
  });

  return sortOwnerNotes(filtered);
}

export function buildOwnerNoteSignature(note: OwnerNote): string {
  return [
    note.title,
    note.details,
    note.severity,
    resolveOwnerNotePriority(note),
    note.category,
    note.status,
    note.pinned ? '1' : '0',
    note.handledBy,
    note.resolvedBy,
    (note.discussionLog ?? []).join('||'),
  ].join('::');
}

export function findNewRemoteOwnerNotes(
  notes: OwnerNote[],
  seenIds: ReadonlySet<string>,
  localEmittedIds: ReadonlySet<string>,
): OwnerNote[] {
  return notes
    .filter((n) => !seenIds.has(n.id) && !localEmittedIds.has(n.id))
    .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
}

export function findRemoteOwnerNoteChanges(
  notes: OwnerNote[],
  previousSignatures: ReadonlyMap<string, string>,
  localEmittedSignatures: ReadonlySet<string>,
): { note: OwnerNote; trigger: 'created' | 'updated' }[] {
  const changes: { note: OwnerNote; trigger: 'created' | 'updated' }[] = [];
  for (const n of notes) {
    const sig = buildOwnerNoteSignature(n);
    const localKey = `${n.id}::${sig}`;
    if (localEmittedSignatures.has(localKey)) continue;
    const prevSig = previousSignatures.get(n.id);
    if (prevSig === undefined) {
      changes.push({ note: n, trigger: 'created' });
    } else if (prevSig !== sig) {
      changes.push({ note: n, trigger: 'updated' });
    }
  }
  return changes.sort((a, b) => {
    const wDiff =
      getOwnerPriorityWeight(resolveOwnerNotePriority(a.note)) -
      getOwnerPriorityWeight(resolveOwnerNotePriority(b.note));
    if (wDiff !== 0) return wDiff;
    return (b.note.updatedAtMs ?? 0) - (a.note.updatedAtMs ?? 0);
  });
}
