import type { ChatterLog, CurrencyCode, NavSection } from '../types/erp';
import { formatCurrency } from './erpCalculations';

export type ActivityScopeFilter = 'all' | 'crm' | 'finance' | 'delivery' | 'ops';

export interface ActivityNavTarget {
  nav: NavSection;
  crmSubTab?: 'pipeline' | 'clients' | 'sheet' | 'reminders';
  label: string;
  scope: Exclude<ActivityScopeFilter, 'all'>;
}

export interface FieldChangeSpec {
  key: string;
  label: string;
  format?: 'text' | 'currency' | 'boolean' | 'number';
}

const DEFAULT_MAX_AUTHOR = 100;
const DEFAULT_MAX_MESSAGE = 1000;
const DEFAULT_MAX_TITLE = 160;
const DEFAULT_MAX_TYPE = 40;

/**
 * Formats a human-readable actor label including email when available so the owner
 * and other team members can see exactly which mail/person made a change.
 * Bounded to 1..100 chars to satisfy Firestore chatterLogs.author rules.
 */
export function formatActorLabel(
  displayName?: string | null,
  email?: string | null,
  fallback = 'Team Member',
): string {
  const cleanName = (displayName ?? '').trim();
  const cleanEmail = (email ?? '').trim().toLowerCase();

  let combined = fallback;
  if (cleanName && cleanEmail) {
    combined =
      cleanName.toLowerCase() === cleanEmail
        ? cleanEmail
        : `${cleanName} (${cleanEmail})`;
  } else if (cleanEmail) {
    combined = cleanEmail;
  } else if (cleanName) {
    combined = cleanName;
  }

  return combined.slice(0, DEFAULT_MAX_AUTHOR) || fallback;
}

function formatFieldValue(
  value: unknown,
  format: FieldChangeSpec['format'],
  currency: CurrencyCode,
): string {
  if (value === null || value === undefined || value === '') return 'empty';
  if (format === 'currency') {
    const num = Number(value);
    return Number.isFinite(num) ? formatCurrency(num, currency) : String(value);
  }
  if (format === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  if (format === 'number') {
    const num = Number(value);
    return Number.isFinite(num) ? String(num) : String(value);
  }
  if (Array.isArray(value)) {
    return value.length > 0 ? value.join(', ') : 'none';
  }
  const str = String(value).trim();
  return str.length > 60 ? `${str.slice(0, 57)}...` : str;
}

/**
 * Computes a concise, readable diff summary comparing previous record values
 * against an incoming update patch.
 */
export function describePatchChanges<T extends Record<string, unknown>>(
  prevRecord: T | undefined,
  patch: Partial<T>,
  specs: FieldChangeSpec[],
  currency: CurrencyCode = 'INR',
): string {
  const parts: string[] = [];

  for (const spec of specs) {
    if (!(spec.key in patch)) continue;
    const nextVal = patch[spec.key as keyof T];
    if (nextVal === undefined) continue;

    const prevVal = prevRecord ? prevRecord[spec.key] : undefined;
    if (prevRecord && JSON.stringify(prevVal) === JSON.stringify(nextVal)) {
      continue;
    }

    const nextText = formatFieldValue(nextVal, spec.format, currency);
    if (prevRecord) {
      const prevText = formatFieldValue(prevVal, spec.format, currency);
      parts.push(`${spec.label}: ${prevText} → ${nextText}`);
    } else {
      parts.push(`${spec.label}: ${nextText}`);
    }
  }

  if (parts.length > 0) {
    return parts.join(' · ');
  }

  const changedKeys = Object.keys(patch).filter((k) => patch[k as keyof T] !== undefined);
  if (changedKeys.length > 0) {
    return `Updated ${changedKeys.slice(0, 4).join(', ')}`;
  }

  return 'Details updated';
}

/**
 * Formats a concise, schema-safe activity log message (<= 1000 chars).
 */
export function buildLiveChangeMessage(
  verb: 'Added' | 'Updated' | 'Deleted' | 'Converted' | 'Posted' | 'Imported',
  entityLabel: string,
  title: string,
  detail?: string,
): string {
  const safeTitle = title.trim().slice(0, 120) || entityLabel;
  const base = `${verb} ${entityLabel} "${safeTitle}"`;
  const full = detail && detail.trim().length > 0 ? `${base} — ${detail.trim()}` : base;
  return full.slice(0, DEFAULT_MAX_MESSAGE);
}

/**
 * Sanitizes recordType and recordTitle lengths so every emitted chatter log
 * conforms strictly to Firestore security rules.
 */
export function sanitizeLiveLogFields(input: {
  recordType: string;
  recordId: string;
  recordTitle: string;
  author: string;
  message: string;
}): {
  recordType: string;
  recordId: string;
  recordTitle: string;
  author: string;
  message: string;
} {
  return {
    recordType: input.recordType.trim().slice(0, DEFAULT_MAX_TYPE),
    recordId: input.recordId.trim().slice(0, 128),
    recordTitle: input.recordTitle.trim().slice(0, DEFAULT_MAX_TITLE),
    author: (input.author.trim() || 'Team Member').slice(0, DEFAULT_MAX_AUTHOR),
    message: (input.message.trim() || 'Updated workspace record').slice(0, DEFAULT_MAX_MESSAGE),
  };
}

/**
 * Maps a ChatterLog.recordType to the exact destination view, optional CRM tab,
 * badge label, and dashboard filter scope.
 */
export function mapRecordTypeToNav(recordType: string): ActivityNavTarget {
  const key = recordType.trim().toLowerCase();
  switch (key) {
    case 'client':
      return { nav: 'crm', crmSubTab: 'clients', label: 'CRM Client', scope: 'crm' };
    case 'deal':
      return { nav: 'crm', crmSubTab: 'pipeline', label: 'CRM Deal', scope: 'crm' };
    case 'lead':
    case 'lead_contact':
      return { nav: 'crm', crmSubTab: 'sheet', label: 'Lead Sheet', scope: 'crm' };
    case 'follow_up':
    case 'follow_up_reminder':
      return { nav: 'crm', crmSubTab: 'reminders', label: 'Call Reminder', scope: 'crm' };
    case 'employee_profile':
    case 'sales_performance':
      return { nav: 'hr', label: 'Sales Performance', scope: 'ops' };
    case 'quotation':
      return { nav: 'sales', label: 'Sales Quote', scope: 'crm' };
    case 'invoice':
      return { nav: 'finance', label: 'Invoice', scope: 'finance' };
    case 'expense':
      return { nav: 'finance', label: 'Expense', scope: 'finance' };
    case 'recurring':
    case 'recurring_expense':
      return { nav: 'finance', label: 'Recurring Bill', scope: 'finance' };
    case 'task':
    case 'deliverable':
      return { nav: 'deliverables', label: 'Deliverable', scope: 'delivery' };
    case 'calendar':
    case 'calendar_event':
      return { nav: 'calendar', label: 'Calendar', scope: 'delivery' };
    case 'campaign':
    case 'automation':
    case 'utm':
    case 'creative':
    case 'mediaplan':
      return { nav: 'campaigns', label: 'Marketing', scope: 'delivery' };
    case 'time':
    case 'time_entry':
      return { nav: 'time', label: 'Timesheet', scope: 'delivery' };
    case 'ticket':
      return { nav: 'helpdesk', label: 'Helpdesk', scope: 'ops' };
    case 'member':
    case 'leave':
    case 'role':
      return { nav: 'hr', label: 'Team & HR', scope: 'ops' };
    case 'team_access':
      return { nav: 'settings', label: 'Team Access', scope: 'ops' };
    case 'knowledge':
      return { nav: 'knowledge', label: 'Knowledge', scope: 'ops' };
    case 'settings':
      return { nav: 'settings', label: 'Settings', scope: 'ops' };
    default:
      return { nav: 'discuss', label: 'Team Update', scope: 'ops' };
  }
}

/**
 * Pure detector for incoming remote live changes from Firestore onSnapshot.
 * Excludes already-seen log IDs and IDs created locally by this browser tab.
 */
export function findNewRemoteActivityLogs(
  logs: ChatterLog[],
  seenIds: ReadonlySet<string>,
  localEmittedIds: ReadonlySet<string>,
): ChatterLog[] {
  return logs
    .filter((log) => !seenIds.has(log.id) && !localEmittedIds.has(log.id))
    .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
}

/**
 * Filters and sorts live activity logs for Dashboard & Home feeds.
 */
export function filterActivityLogsByScope(
  logs: ChatterLog[],
  scope: ActivityScopeFilter,
  maxItems = 25,
): ChatterLog[] {
  const sorted = [...logs].sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
  const filtered =
    scope === 'all'
      ? sorted
      : sorted.filter((log) => mapRecordTypeToNav(log.recordType).scope === scope);
  return filtered.slice(0, maxItems);
}

/**
 * Formats a millisecond timestamp as a short, clear relative or clock time string.
 */
export function formatRelativeActivityTime(updatedAtMs?: number, nowMs = Date.now()): string {
  if (!updatedAtMs || !Number.isFinite(updatedAtMs)) return 'Synced';
  const diffSec = Math.max(0, Math.floor((nowMs - updatedAtMs) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  try {
    return new Date(updatedAtMs).toLocaleDateString('en-IN', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return 'Synced';
  }
}
