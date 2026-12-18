import { createEmptyDataset, type ErpDataset } from '../data/demoSeed';
import type { CurrencyCode } from '../types/erp';

export interface ParsedBackupSummary {
  agencyName: string;
  currency: CurrencyCode;
  totalRecords: number;
  counts: {
    clients: number;
    deals: number;
    leadContacts: number;
    invoices: number;
    expenses: number;
    recurringExpenses: number;
    campaigns: number;
    tasks: number;
    calendarEvents: number;
    teamMembers: number;
    other: number;
  };
}

export type BackupParseResult =
  | { ok: true; dataset: ErpDataset; summary: ParsedBackupSummary }
  | { ok: false; error: string };

const MAX_BACKUP_BYTES = 5 * 1024 * 1024; // 5 MB safety guard

function sanitizeOwnedArray<T extends { id?: unknown; ownerId?: unknown }>(
  raw: unknown,
  targetOwnerId: string,
  fallbackPrefix: string,
): T[] {
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const safeId =
      typeof record.id === 'string' && record.id.trim().length > 0
        ? record.id.trim()
        : `${fallbackPrefix}_${Date.now()}_${i}`;
    out.push({
      ...(record as T),
      id: safeId,
      ownerId: targetOwnerId,
    });
  }
  return out;
}

/**
 * Safely parses, validates, and re-owns a Desi Muchads ERP JSON backup snapshot.
 * Rejects malformed JSON, non-object files, or files lacking any recognizable ERP collections.
 */
export function parseWorkspaceBackupJson(
  rawText: string,
  targetOwnerId: string,
  fallbackEmail = '',
): BackupParseResult {
  if (!rawText || typeof rawText !== 'string') {
    return { ok: false, error: 'Backup file is empty.' };
  }
  if (rawText.length > MAX_BACKUP_BYTES) {
    return { ok: false, error: 'Backup file exceeds the 5 MB safety limit.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Invalid JSON format. Please upload a Desi Muchads JSON snapshot file.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Backup file must be a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;
  const hasKnownKey =
    'profile' in obj ||
    Array.isArray(obj.clients) ||
    Array.isArray(obj.deals) ||
    Array.isArray(obj.leadContacts) ||
    Array.isArray(obj.invoices) ||
    Array.isArray(obj.calendarEvents) ||
    Array.isArray(obj.tasks);

  if (!hasKnownKey) {
    return {
      ok: false,
      error: 'Unrecognized JSON file. Expected a Desi Muchads ERP workspace snapshot.',
    };
  }

  const base = createEmptyDataset(targetOwnerId, fallbackEmail ? { email: fallbackEmail } : {});
  const rawProfile =
    obj.profile && typeof obj.profile === 'object' && !Array.isArray(obj.profile)
      ? (obj.profile as Record<string, unknown>)
      : {};

  const rawCurrency = rawProfile.currency;
  const currency: CurrencyCode =
    rawCurrency === 'INR' || rawCurrency === 'USD' || rawCurrency === 'EUR' || rawCurrency === 'GBP'
      ? rawCurrency
      : base.profile.currency;

  const defaultTaxRate =
    typeof rawProfile.defaultTaxRate === 'number' &&
    Number.isFinite(rawProfile.defaultTaxRate) &&
    rawProfile.defaultTaxRate >= 0 &&
    rawProfile.defaultTaxRate <= 100
      ? rawProfile.defaultTaxRate
      : base.profile.defaultTaxRate;

  const targetUtilization =
    typeof rawProfile.targetUtilization === 'number' &&
    Number.isFinite(rawProfile.targetUtilization) &&
    rawProfile.targetUtilization >= 10 &&
    rawProfile.targetUtilization <= 100
      ? rawProfile.targetUtilization
      : base.profile.targetUtilization;

  const dataset: ErpDataset = {
    profile: {
      ...base.profile,
      id: targetOwnerId,
      email: fallbackEmail || (typeof rawProfile.email === 'string' ? rawProfile.email : base.profile.email),
      displayName:
        typeof rawProfile.displayName === 'string' && rawProfile.displayName.trim()
          ? rawProfile.displayName.trim().slice(0, 80)
          : base.profile.displayName,
      agencyName:
        typeof rawProfile.agencyName === 'string' && rawProfile.agencyName.trim()
          ? rawProfile.agencyName.trim().slice(0, 80)
          : base.profile.agencyName,
      currency,
      defaultTaxRate,
      targetUtilization,
    },
    clients: sanitizeOwnedArray(obj.clients, targetOwnerId, 'cli'),
    deals: sanitizeOwnedArray(obj.deals, targetOwnerId, 'dl'),
    quotations: sanitizeOwnedArray(obj.quotations, targetOwnerId, 'quo'),
    campaigns: sanitizeOwnedArray(obj.campaigns, targetOwnerId, 'cmp'),
    automations: sanitizeOwnedArray(obj.automations, targetOwnerId, 'aut'),
    tasks: sanitizeOwnedArray(obj.tasks, targetOwnerId, 'tsk'),
    teamMembers: sanitizeOwnedArray(obj.teamMembers, targetOwnerId, 'tm'),
    timeEntries: sanitizeOwnedArray(obj.timeEntries, targetOwnerId, 'te'),
    leaveRequests: sanitizeOwnedArray(obj.leaveRequests, targetOwnerId, 'lv'),
    invoices: sanitizeOwnedArray(obj.invoices, targetOwnerId, 'inv'),
    expenses: sanitizeOwnedArray(obj.expenses, targetOwnerId, 'exp'),
    recurringExpenses: sanitizeOwnedArray(obj.recurringExpenses, targetOwnerId, 'rec'),
    tickets: sanitizeOwnedArray(obj.tickets, targetOwnerId, 'tkt'),
    knowledgeDocs: sanitizeOwnedArray(obj.knowledgeDocs, targetOwnerId, 'knw'),
    chatterLogs: sanitizeOwnedArray(obj.chatterLogs, targetOwnerId, 'log'),
    workspaceRoles: sanitizeOwnedArray(obj.workspaceRoles, targetOwnerId, 'rol'),
    utmLinks: sanitizeOwnedArray(obj.utmLinks, targetOwnerId, 'utm'),
    creativeAssets: sanitizeOwnedArray(obj.creativeAssets, targetOwnerId, 'ast'),
    mediaPlans: sanitizeOwnedArray(obj.mediaPlans, targetOwnerId, 'mp'),
    calendarEvents: sanitizeOwnedArray(obj.calendarEvents, targetOwnerId, 'cal'),
    leadContacts: sanitizeOwnedArray(obj.leadContacts, targetOwnerId, 'lc'),
    employeeProfiles: sanitizeOwnedArray(obj.employeeProfiles, targetOwnerId, 'emp'),
    salesPerformance: sanitizeOwnedArray(obj.salesPerformance, targetOwnerId, 'perf'),
    followUpReminders: sanitizeOwnedArray(obj.followUpReminders, targetOwnerId, 'fup'),
    ownerNotes: sanitizeOwnedArray(obj.ownerNotes, targetOwnerId, 'own'),
    ownerPhoneTargets: sanitizeOwnedArray(obj.ownerPhoneTargets, targetOwnerId, 'opt'),
    vaultFiles: sanitizeOwnedArray(obj.vaultFiles, targetOwnerId, 'vlt'),
    attendanceLogs: sanitizeOwnedArray(obj.attendanceLogs, targetOwnerId, 'att'),
    clientMessages: sanitizeOwnedArray(obj.clientMessages, targetOwnerId, 'cmsg'),
  };

  const other =
    dataset.quotations.length +
    dataset.automations.length +
    dataset.timeEntries.length +
    dataset.leaveRequests.length +
    dataset.tickets.length +
    dataset.knowledgeDocs.length +
    dataset.utmLinks.length +
    dataset.creativeAssets.length +
    dataset.mediaPlans.length +
    dataset.employeeProfiles.length +
    dataset.salesPerformance.length +
    dataset.followUpReminders.length +
    dataset.ownerNotes.length +
    (dataset.ownerPhoneTargets?.length ?? 0) +
    (dataset.vaultFiles?.length ?? 0) +
    (dataset.attendanceLogs?.length ?? 0) +
    (dataset.clientMessages?.length ?? 0);

  const totalRecords =
    dataset.clients.length +
    dataset.deals.length +
    dataset.leadContacts.length +
    dataset.invoices.length +
    dataset.expenses.length +
    dataset.recurringExpenses.length +
    dataset.campaigns.length +
    dataset.tasks.length +
    dataset.calendarEvents.length +
    dataset.teamMembers.length +
    other;

  return {
    ok: true,
    dataset,
    summary: {
      agencyName: dataset.profile.agencyName,
      currency: dataset.profile.currency,
      totalRecords,
      counts: {
        clients: dataset.clients.length,
        deals: dataset.deals.length,
        leadContacts: dataset.leadContacts.length,
        invoices: dataset.invoices.length,
        expenses: dataset.expenses.length,
        recurringExpenses: dataset.recurringExpenses.length,
        campaigns: dataset.campaigns.length,
        tasks: dataset.tasks.length,
        calendarEvents: dataset.calendarEvents.length,
        teamMembers: dataset.teamMembers.length,
        other,
      },
    },
  };
}
