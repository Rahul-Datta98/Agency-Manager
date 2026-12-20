import type { Invoice, NavSection, WorkspaceRoleType } from '../types/erp';
import { computeInvoiceBalance } from './invoiceUtils';

export type AgingBucketId = 'current' | 'd1_30' | 'd31_60' | 'd60_plus';

export interface ReceivablesAgingBucket {
  id: AgingBucketId;
  label: string;
  amount: number;
  count: number;
  tone: 'emerald' | 'amber' | 'orange' | 'rose';
}

export interface ReceivablesAgingSummary {
  buckets: ReceivablesAgingBucket[];
  totalUnpaid: number;
  overdueCount: number;
  overdueAmount: number;
}

const DAY_MS = 86_400_000;

function parseIsoDayUtc(iso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '').trim());
  if (!match) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Computes unpaid receivables aging buckets (Current, 1-30d, 31-60d, 60+d overdue)
 * using computeInvoiceBalance so partial payments are accurately excluded.
 */
export function computeReceivablesAgingBuckets(
  invoices: Invoice[],
  todayIso: string,
): ReceivablesAgingSummary {
  const todayMs = parseIsoDayUtc(todayIso) ?? Date.UTC(2026, 0, 1);

  const buckets: ReceivablesAgingBucket[] = [
    { id: 'current', label: 'Current', amount: 0, count: 0, tone: 'emerald' },
    { id: 'd1_30', label: '1–30d Late', amount: 0, count: 0, tone: 'amber' },
    { id: 'd31_60', label: '31–60d Late', amount: 0, count: 0, tone: 'orange' },
    { id: 'd60_plus', label: '60+d Late', amount: 0, count: 0, tone: 'rose' },
  ];

  let totalUnpaid = 0;
  let overdueCount = 0;
  let overdueAmount = 0;

  for (const inv of invoices) {
    if (inv.status === 'paid' || inv.status === 'void' || inv.status === 'draft') continue;
    const due = Math.max(0, computeInvoiceBalance(inv).balanceDue);
    if (due <= 0) continue;

    const dueMs = parseIsoDayUtc(inv.dueDate);
    const daysLate = dueMs === null ? (inv.status === 'overdue' ? 1 : 0) : Math.floor((todayMs - dueMs) / DAY_MS);

    let bucketIdx = 0;
    if (daysLate >= 61) bucketIdx = 3;
    else if (daysLate >= 31) bucketIdx = 2;
    else if (daysLate >= 1 || inv.status === 'overdue') bucketIdx = 1;

    buckets[bucketIdx].amount = Math.round(buckets[bucketIdx].amount + due);
    buckets[bucketIdx].count += 1;
    totalUnpaid = Math.round(totalUnpaid + due);

    if (bucketIdx > 0) {
      overdueCount += 1;
      overdueAmount = Math.round(overdueAmount + due);
    }
  }

  return { buckets, totalUnpaid, overdueCount, overdueAmount };
}

export type OverviewKpiId =
  | 'mrr'
  | 'pipeline'
  | 'roas'
  | 'receivables'
  | 'margin'
  | 'utilization';

export interface OverviewKpiDrilldown {
  nav: NavSection;
  crmSubTab?: 'pipeline' | 'clients' | 'sheet' | 'reminders';
  actionLabel: string;
}

const KPI_DRILLDOWN_MAP: Record<OverviewKpiId, OverviewKpiDrilldown> = {
  mrr: { nav: 'crm', crmSubTab: 'clients', actionLabel: 'View Clients' },
  pipeline: { nav: 'crm', crmSubTab: 'pipeline', actionLabel: 'Open Pipeline' },
  roas: { nav: 'campaigns', actionLabel: 'Open Campaigns' },
  receivables: { nav: 'finance', actionLabel: 'Open Billing' },
  margin: { nav: 'finance', actionLabel: 'Open P&L' },
  utilization: { nav: 'time', actionLabel: 'Open Capacity' },
};

export function resolveOverviewKpiAction(id: OverviewKpiId): OverviewKpiDrilldown {
  return KPI_DRILLDOWN_MAP[id];
}

export function getDefaultPinnedApps(role: WorkspaceRoleType): NavSection[] {
  if (role === 'client_viewer') {
    return ['portal', 'helpdesk'];
  }
  if (role === 'owner' || role === 'account_manager') {
    return ['overview', 'finance', 'crm', 'deliverables'];
  }
  return ['crm', 'deliverables', 'calendar', 'hr'];
}

export function togglePinnedApp(
  current: NavSection[],
  appId: NavSection,
  maxPinned = 6,
): NavSection[] {
  if (current.includes(appId)) {
    return current.filter((id) => id !== appId);
  }
  if (current.length >= maxPinned) {
    return [...current.slice(1), appId];
  }
  return [...current, appId];
}

export function pruneSelectedIds(visibleIds: string[], selectedIds: string[]): string[] {
  if (selectedIds.length === 0) return selectedIds;
  const visible = new Set(visibleIds);
  const next = selectedIds.filter((id) => visible.has(id));
  return next.length === selectedIds.length ? selectedIds : next;
}

export function toggleAllVisibleIds(visibleIds: string[], selectedIds: string[]): string[] {
  if (visibleIds.length === 0) return [];
  const selectedSet = new Set(selectedIds);
  const allSelected = visibleIds.every((id) => selectedSet.has(id));
  if (allSelected) {
    const visSet = new Set(visibleIds);
    return selectedIds.filter((id) => !visSet.has(id));
  }
  const merged = new Set(selectedIds);
  for (const id of visibleIds) merged.add(id);
  return Array.from(merged);
}

export const PINNED_APPS_STORAGE_PREFIX = 'dm_erp_pinned_apps_v1_';

export function loadPinnedApps(role: WorkspaceRoleType): NavSection[] {
  try {
    const raw = localStorage.getItem(`${PINNED_APPS_STORAGE_PREFIX}${role}`);
    if (!raw) return getDefaultPinnedApps(role);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return getDefaultPinnedApps(role);
    return parsed.filter((x): x is NavSection => typeof x === 'string');
  } catch {
    return getDefaultPinnedApps(role);
  }
}

export function savePinnedApps(role: WorkspaceRoleType, ids: NavSection[]): void {
  try {
    localStorage.setItem(`${PINNED_APPS_STORAGE_PREFIX}${role}`, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors in restricted webviews.
  }
}

export const FILTER_MEMORY_PREFIX = 'dm_erp_filters_v1_';

export function loadPersistedFilters<T extends Record<string, string>>(
  viewKey: string,
  defaults: T,
): T {
  try {
    const raw = localStorage.getItem(`${FILTER_MEMORY_PREFIX}${viewKey}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return defaults;
    const merged = { ...defaults };
    for (const key of Object.keys(defaults) as Array<keyof T>) {
      if (typeof (parsed as Record<string, unknown>)[key as string] === 'string') {
        merged[key] = (parsed as Record<string, string>)[key as string] as T[keyof T];
      }
    }
    return merged;
  } catch {
    return defaults;
  }
}

export function savePersistedFilters<T extends Record<string, string>>(
  viewKey: string,
  value: T,
): void {
  try {
    localStorage.setItem(`${FILTER_MEMORY_PREFIX}${viewKey}`, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in restricted webviews.
  }
}

export function pushRecentApp(
  current: NavSection[],
  appId: NavSection,
  maxRecent = 4,
): NavSection[] {
  if (appId === 'home') return current;
  return [appId, ...current.filter((id) => id !== appId)].slice(0, maxRecent);
}

export const RECENT_APPS_STORAGE_PREFIX = 'dm_erp_recent_apps_v1_';

export function loadRecentApps(role: WorkspaceRoleType): NavSection[] {
  try {
    const raw = localStorage.getItem(`${RECENT_APPS_STORAGE_PREFIX}${role}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is NavSection => typeof x === 'string' && x !== 'home').slice(0, 4);
  } catch {
    return [];
  }
}

export function saveRecentApps(role: WorkspaceRoleType, ids: NavSection[]): void {
  try {
    localStorage.setItem(`${RECENT_APPS_STORAGE_PREFIX}${role}`, JSON.stringify(ids.slice(0, 4)));
  } catch {
    // Ignore storage quota errors in restricted webviews.
  }
}
