import type { ErpDataset } from '../data/demoSeed';
import type {
  Campaign,
  ChatterLog,
  Client,
  Deal,
  DeliverableTask,
  FollowUpReminder,
  HelpdeskTicket,
  Invoice,
  LeadContact,
  Quotation,
  TimeEntry,
} from '../types/erp';

export type UniqueIdPrefix = 'CL' | 'PL';

/**
 * Computes a deterministic 4-digit code from a record ID so existing/legacy
 * CRM records without a stored `uniqueCode` still have a permanent, searchable ID.
 */
export function deriveFallbackUniqueCode(prefix: UniqueIdPrefix, recordId: string): string {
  let hash = 2166136261;
  const clean = recordId || 'seed';
  for (let i = 0; i < clean.length; i += 1) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = 1000 + (Math.abs(hash) % 9000);
  return `DM-${prefix}-${num}`;
}

export function getEffectiveUniqueCode(
  prefix: UniqueIdPrefix,
  record: { id: string; uniqueCode?: string },
): string {
  const explicit = (record.uniqueCode ?? '').trim().toUpperCase();
  if (explicit) return explicit;
  return deriveFallbackUniqueCode(prefix, record.id);
}

/**
 * Generates a collision-safe human-readable CRM Unique ID (`DM-CL-XXXX` or `DM-PL-XXXX`).
 */
export function generateUniqueRecordCode(
  prefix: UniqueIdPrefix,
  existingCodes: Iterable<string> = [],
): string {
  const taken = new Set<string>();
  for (const c of existingCodes) {
    if (c) taken.add(c.trim().toUpperCase());
  }

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const num = Math.floor(1000 + Math.random() * 9000);
    const candidate = `DM-${prefix}-${num}`;
    if (!taken.has(candidate)) return candidate;
  }

  const tail = String(Date.now()).slice(-5);
  return `DM-${prefix}-${tail}`;
}

export interface OwnerRecordDossier {
  primaryCode: string;
  recordKind: 'client' | 'deal';
  displayName: string;
  client: Client | null;
  primaryDeal: Deal | null;
  deals: Deal[];
  quotations: Quotation[];
  invoices: Invoice[];
  campaigns: Campaign[];
  tasks: DeliverableTask[];
  timeEntries: TimeEntry[];
  tickets: HelpdeskTicket[];
  reminders: FollowUpReminder[];
  chatterLogs: ChatterLog[];
  matchingLeads: LeadContact[];
  totalInvoiced: number;
  totalCollected: number;
  totalLoggedHours: number;
}

function buildDossierForClient(client: Client, dataset: ErpDataset): OwnerRecordDossier {
  const clientCode = getEffectiveUniqueCode('CL', client);
  const nameLower = client.name.trim().toLowerCase();

  const linkedDeals = dataset.deals.filter(
    (d) =>
      d.companyName.trim().toLowerCase() === nameLower ||
      (client.uniqueCode && d.uniqueCode === client.uniqueCode),
  );
  const quotations = dataset.quotations.filter(
    (q) => q.clientId === client.id || q.clientName.trim().toLowerCase() === nameLower,
  );
  const invoices = dataset.invoices.filter(
    (inv) => inv.clientId === client.id || inv.clientName.trim().toLowerCase() === nameLower,
  );
  const campaigns = dataset.campaigns.filter((c) => c.clientId === client.id);
  const tasks = dataset.tasks.filter((t) => t.clientId === client.id);
  const timeEntries = dataset.timeEntries.filter((te) => te.clientId === client.id);
  const tickets = dataset.tickets.filter((tk) => tk.clientId === client.id);
  const reminders = (dataset.followUpReminders ?? []).filter(
    (r) => r.clientId === client.id || r.businessName.trim().toLowerCase() === nameLower,
  );
  const chatterLogs = dataset.chatterLogs.filter(
    (l) => l.recordId === client.id || l.recordTitle.toLowerCase().includes(nameLower),
  );
  const matchingLeads = (dataset.leadContacts ?? []).filter(
    (lc) => lc.businessName.trim().toLowerCase() === nameLower,
  );

  const totalInvoiced = invoices
    .filter((i) => i.status !== 'void')
    .reduce((s, i) => s + i.totalAmount, 0);
  const totalCollected = invoices
    .filter((i) => i.status === 'paid')
    .reduce((s, i) => s + i.totalAmount, 0);
  const totalLoggedHours = Math.round(timeEntries.reduce((s, t) => s + t.hours, 0) * 10) / 10;

  return {
    primaryCode: clientCode,
    recordKind: 'client',
    displayName: client.name,
    client,
    primaryDeal: linkedDeals[0] ?? null,
    deals: linkedDeals,
    quotations,
    invoices,
    campaigns,
    tasks,
    timeEntries,
    tickets,
    reminders,
    chatterLogs,
    matchingLeads,
    totalInvoiced,
    totalCollected,
    totalLoggedHours,
  };
}

function buildDossierForDeal(deal: Deal, dataset: ErpDataset): OwnerRecordDossier {
  const dealCode = getEffectiveUniqueCode('PL', deal);
  const companyLower = deal.companyName.trim().toLowerCase();
  const matchedClient =
    dataset.clients.find((c) => c.name.trim().toLowerCase() === companyLower) ?? null;

  if (matchedClient) {
    const base = buildDossierForClient(matchedClient, dataset);
    return {
      ...base,
      primaryCode: dealCode,
      recordKind: 'deal',
      primaryDeal: deal,
      deals: base.deals.some((d) => d.id === deal.id) ? base.deals : [deal, ...base.deals],
    };
  }

  const relatedDeals = dataset.deals.filter(
    (d) => d.companyName.trim().toLowerCase() === companyLower,
  );
  const quotations = dataset.quotations.filter(
    (q) => q.clientName.trim().toLowerCase() === companyLower,
  );
  const invoices = dataset.invoices.filter(
    (i) => i.clientName.trim().toLowerCase() === companyLower,
  );
  const reminders = (dataset.followUpReminders ?? []).filter(
    (r) => r.businessName.trim().toLowerCase() === companyLower,
  );
  const chatterLogs = dataset.chatterLogs.filter(
    (l) => l.recordId === deal.id || l.recordTitle.toLowerCase().includes(companyLower),
  );
  const matchingLeads = (dataset.leadContacts ?? []).filter(
    (lc) => lc.businessName.trim().toLowerCase() === companyLower,
  );

  const displayName = deal.title.trim().toLowerCase().startsWith(companyLower)
    ? deal.title.trim()
    : `${deal.companyName} — ${deal.title}`;

  return {
    primaryCode: dealCode,
    recordKind: 'deal',
    displayName,
    client: null,
    primaryDeal: deal,
    deals: relatedDeals,
    quotations,
    invoices,
    campaigns: [],
    tasks: [],
    timeEntries: [],
    tickets: [],
    reminders,
    chatterLogs,
    matchingLeads,
    totalInvoiced: invoices.reduce((s, i) => s + i.totalAmount, 0),
    totalCollected: invoices
      .filter((i) => i.status === 'paid')
      .reduce((s, i) => s + i.totalAmount, 0),
    totalLoggedHours: 0,
  };
}

/**
 * Owner-focused Unique ID & Full Record Lookup.
 * Matches DM-CL-XXXX, DM-PL-XXXX, raw record IDs, or exact/partial company/deal names.
 */
export function findOwnerDossierByQuery(
  rawQuery: string,
  dataset: ErpDataset,
): OwnerRecordDossier[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];

  const results: OwnerRecordDossier[] = [];
  const seenKeys = new Set<string>();

  for (const client of dataset.clients) {
    const code = getEffectiveUniqueCode('CL', client).toLowerCase();
    const matches =
      code === q ||
      code.includes(q) ||
      client.id.toLowerCase() === q ||
      client.name.toLowerCase().includes(q) ||
      client.contactName.toLowerCase().includes(q) ||
      (client.contactPhone ?? '').toLowerCase().includes(q) ||
      client.contactEmail.toLowerCase().includes(q);
    if (matches) {
      const key = `client:${client.id}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        results.push(buildDossierForClient(client, dataset));
      }
    }
  }

  for (const deal of dataset.deals) {
    const code = getEffectiveUniqueCode('PL', deal).toLowerCase();
    const matches =
      code === q ||
      code.includes(q) ||
      deal.id.toLowerCase() === q ||
      deal.title.toLowerCase().includes(q) ||
      deal.companyName.toLowerCase().includes(q) ||
      deal.contactName.toLowerCase().includes(q) ||
      deal.contactEmail.toLowerCase().includes(q);
    if (matches) {
      const key = `deal:${deal.id}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        results.push(buildDossierForDeal(deal, dataset));
      }
    }
  }

  // Exact unique ID match ranks first
  return results.sort((a, b) => {
    const aExact = a.primaryCode.toLowerCase() === q ? 1 : 0;
    const bExact = b.primaryCode.toLowerCase() === q ? 1 : 0;
    return bExact - aExact;
  });
}
