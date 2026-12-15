import type {
  Campaign,
  Client,
  Deal,
  DealStage,
  DeliverableTask,
  HelpdeskTicket,
  Invoice,
  Quotation,
  ServiceCatalogItem,
  TimeEntry,
} from '../types/erp';
import { DEAL_STAGES } from '../types/erp';
import { computeInvoiceTotal, generateSafeId } from './erpCalculations';

export const SERVICE_CATALOG_STORAGE_KEY = 'desimuchads_service_catalog_v1';

export const DEFAULT_SERVICE_CATALOG: ServiceCatalogItem[] = [
  {
    id: 'svc_social_retainer',
    sku: 'DM-RET-01',
    name: 'Full-Stack Social Media Retainer',
    category: 'Retainer',
    billingUnit: 'per month',
    unitPrice: 45000,
    taxRate: 18,
    defaultHours: 40,
    description: '12 Reels, 16 Static/Carousel Posts, Community Management & Monthly Growth Report.',
  },
  {
    id: 'svc_reels_pack',
    sku: 'DM-VID-02',
    name: 'Viral Reels & Short-Form Video Pack (10 Videos)',
    category: 'Creative & Video',
    billingUnit: 'per pack',
    unitPrice: 35000,
    taxRate: 18,
    defaultHours: 28,
    description: 'Scripting, Shoot Direction, Motion Graphics, Captions & Hook Variations.',
  },
  {
    id: 'svc_perf_ads',
    sku: 'DM-ADS-03',
    name: 'Meta & Google Performance Ads Management',
    category: 'Paid Media',
    billingUnit: 'per month',
    unitPrice: 30000,
    taxRate: 18,
    defaultHours: 25,
    description: 'Campaign Architecture, Creative Testing, Pixel/CAPI Tracking & Weekly ROAS Audits.',
  },
  {
    id: 'svc_seo_growth',
    sku: 'DM-SEO-04',
    name: 'Local + National SEO & Content Growth',
    category: 'SEO & Web',
    billingUnit: 'per month',
    unitPrice: 25000,
    taxRate: 18,
    defaultHours: 22,
    description: 'Technical SEO, Google Business Profile Optimization, 4 Authority Blogs & Backlinks.',
  },
  {
    id: 'svc_cro_landing',
    sku: 'DM-WEB-05',
    name: 'High-Converting Landing Page & Funnel Sprint',
    category: 'SEO & Web',
    billingUnit: 'one-time',
    unitPrice: 40000,
    taxRate: 18,
    defaultHours: 32,
    description: 'Copywriting, Mobile-First Design, WhatsApp Lead Capture & Speed Optimization.',
  },
  {
    id: 'svc_brand_kit',
    sku: 'DM-STR-06',
    name: 'Brand Identity & Creative Playbook',
    category: 'Strategy',
    billingUnit: 'one-time',
    unitPrice: 55000,
    taxRate: 18,
    defaultHours: 45,
    description: 'Logo Suite, Color & Typography System, Brand Voice & Social Design Templates.',
  },
];

export function loadServiceCatalog(): ServiceCatalogItem[] {
  if (typeof window === 'undefined') return DEFAULT_SERVICE_CATALOG;
  try {
    const raw = window.localStorage.getItem(SERVICE_CATALOG_STORAGE_KEY);
    if (!raw) return DEFAULT_SERVICE_CATALOG;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as ServiceCatalogItem[];
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SERVICE_CATALOG;
}

export function saveServiceCatalog(items: ServiceCatalogItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SERVICE_CATALOG_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

export interface Client360Metrics {
  dealsCount: number;
  openDealsValue: number;
  quotationsCount: number;
  confirmedQuotesTotal: number;
  campaignsCount: number;
  totalAdSpend: number;
  tasksCount: number;
  openTasksCount: number;
  loggedHours: number;
  retainerBurnPct: number;
  invoicesCount: number;
  totalInvoiced: number;
  totalPaid: number;
  outstandingDue: number;
  ticketsCount: number;
  openTicketsCount: number;
}

export function computeClient360Metrics(
  client: Client,
  deals: Deal[],
  quotations: Quotation[],
  campaigns: Campaign[],
  tasks: DeliverableTask[],
  timeEntries: TimeEntry[],
  invoices: Invoice[],
  tickets: HelpdeskTicket[],
): Client360Metrics {
  const nameLower = client.name.trim().toLowerCase();

  const clientDeals = deals.filter(
    (d) => d.companyName.trim().toLowerCase() === nameLower,
  );
  const openDealsValue = clientDeals
    .filter((d) => d.stage !== 'lost')
    .reduce((sum, d) => sum + (d.value || 0), 0);

  const clientQuotes = quotations.filter(
    (q) => q.clientId === client.id || q.clientName.trim().toLowerCase() === nameLower,
  );
  const confirmedQuotesTotal = clientQuotes
    .filter((q) => q.status === 'confirmed' || q.status === 'invoiced')
    .reduce((sum, q) => sum + (q.totalAmount || 0), 0);

  const clientCampaigns = campaigns.filter((c) => c.clientId === client.id);
  const totalAdSpend = clientCampaigns.reduce((sum, c) => sum + (c.spent || 0), 0);

  const clientTasks = tasks.filter((t) => t.clientId === client.id);
  const openTasksCount = clientTasks.filter(
    (t) => t.status !== 'approved' && t.status !== 'live',
  ).length;

  const loggedHours =
    Math.round(
      timeEntries
        .filter((e) => e.clientId === client.id)
        .reduce((sum, e) => sum + (e.hours || 0), 0) * 10,
    ) / 10;

  const retainerBurnPct =
    client.retainerHours > 0 ? Math.round((loggedHours / client.retainerHours) * 100) : 0;

  const clientInvoices = invoices.filter(
    (inv) => inv.clientId === client.id || inv.clientName.trim().toLowerCase() === nameLower,
  );
  const nonVoidInvoices = clientInvoices.filter((inv) => inv.status !== 'void');
  const totalInvoiced = nonVoidInvoices.reduce((sum, inv) => sum + (inv.totalAmount || 0), 0);
  const totalPaid = nonVoidInvoices
    .filter((inv) => inv.status === 'paid')
    .reduce((sum, inv) => sum + (inv.totalAmount || 0), 0);
  const outstandingDue = Math.max(0, totalInvoiced - totalPaid);

  const clientTickets = tickets.filter((t) => t.clientId === client.id);
  const openTicketsCount = clientTickets.filter((t) => t.stage !== 'solved').length;

  return {
    dealsCount: clientDeals.length,
    openDealsValue,
    quotationsCount: clientQuotes.length,
    confirmedQuotesTotal,
    campaignsCount: clientCampaigns.length,
    totalAdSpend,
    tasksCount: clientTasks.length,
    openTasksCount,
    loggedHours,
    retainerBurnPct,
    invoicesCount: clientInvoices.length,
    totalInvoiced,
    totalPaid,
    outstandingDue,
    ticketsCount: clientTickets.length,
    openTicketsCount,
  };
}

export interface RetainerAdjustmentPreview {
  retainerDelta: number;
  retainerDeltaPct: number;
  hoursDelta: number;
  annualContractValue: number;
  effectiveHourlyRate: number;
  projectedBurnPct: number;
}

export function computeRetainerAdjustmentPreview(
  currentRetainer: number,
  currentHours: number,
  nextRetainer: number,
  nextHours: number,
  loggedHours: number,
): RetainerAdjustmentPreview {
  const safeCurrentRetainer = Math.max(0, currentRetainer);
  const safeNextRetainer = Math.max(0, nextRetainer);
  const safeCurrentHours = Math.max(0, currentHours);
  const safeNextHours = Math.max(0, nextHours);

  const retainerDelta = Math.round((safeNextRetainer - safeCurrentRetainer) * 100) / 100;
  const retainerDeltaPct =
    safeCurrentRetainer > 0
      ? Math.round(((safeNextRetainer - safeCurrentRetainer) / safeCurrentRetainer) * 1000) / 10
      : safeNextRetainer > 0
        ? 100
        : 0;

  const hoursDelta = Math.round((safeNextHours - safeCurrentHours) * 10) / 10;
  const annualContractValue = Math.round(safeNextRetainer * 12);
  const effectiveHourlyRate =
    safeNextHours > 0 ? Math.round((safeNextRetainer / safeNextHours) * 100) / 100 : 0;
  const projectedBurnPct =
    safeNextHours > 0 ? Math.round((Math.max(0, loggedHours) / safeNextHours) * 100) : 0;

  return {
    retainerDelta,
    retainerDeltaPct,
    hoursDelta,
    annualContractValue,
    effectiveHourlyRate,
    projectedBurnPct,
  };
}

export type CrmPivotGroupBy = 'stage' | 'service' | 'probability';

export interface CrmPivotRow {
  key: string;
  label: string;
  dealCount: number;
  totalValue: number;
  weightedValue: number;
  avgDealValue: number;
  sharePct: number;
}

export function computeCrmPivotMatrix(
  deals: Deal[],
  groupBy: CrmPivotGroupBy,
): { rows: CrmPivotRow[]; grandTotalValue: number; grandWeightedValue: number; grandDealCount: number } {
  const buckets = new Map<string, { label: string; count: number; total: number; weighted: number }>();

  const stageLabelMap = new Map<DealStage, string>(DEAL_STAGES.map((s) => [s.value, s.label]));

  const addToBucket = (key: string, label: string, deal: Deal) => {
    const existing = buckets.get(key) ?? { label, count: 0, total: 0, weighted: 0 };
    existing.count += 1;
    existing.total += deal.value || 0;
    existing.weighted += (deal.value || 0) * ((deal.probability || 0) / 100);
    buckets.set(key, existing);
  };

  for (const deal of deals) {
    if (groupBy === 'stage') {
      addToBucket(deal.stage, stageLabelMap.get(deal.stage) ?? deal.stage, deal);
    } else if (groupBy === 'service') {
      const primaryService = deal.serviceLines[0] || 'General Retainer';
      addToBucket(primaryService, primaryService, deal);
    } else {
      const p = deal.probability || 0;
      const tier =
        p >= 75
          ? { key: 'high', label: 'High Confidence (75–100%)' }
          : p >= 40
            ? { key: 'mid', label: 'Mid Pipeline (40–74%)' }
            : { key: 'early', label: 'Early Discovery (0–39%)' };
      addToBucket(tier.key, tier.label, deal);
    }
  }

  const grandTotalValue = deals.reduce((s, d) => s + (d.value || 0), 0);
  const grandWeightedValue = Math.round(
    deals.reduce((s, d) => s + (d.value || 0) * ((d.probability || 0) / 100), 0),
  );

  const rows: CrmPivotRow[] = Array.from(buckets.entries())
    .map(([key, b]) => ({
      key,
      label: b.label,
      dealCount: b.count,
      totalValue: Math.round(b.total),
      weightedValue: Math.round(b.weighted),
      avgDealValue: b.count > 0 ? Math.round(b.total / b.count) : 0,
      sharePct: grandTotalValue > 0 ? Math.round((b.total / grandTotalValue) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.totalValue - a.totalValue);

  return {
    rows,
    grandTotalValue: Math.round(grandTotalValue),
    grandWeightedValue,
    grandDealCount: deals.length,
  };
}

export interface SubscriptionBillingRow {
  client: Client;
  cycleAmount: number;
  taxAmount: number;
  totalWithTax: number;
  alreadyInvoicedThisMonth: boolean;
  existingInvoiceNumber?: string;
}

/**
 * Odoo Subscriptions → Monthly Retainer Billing Queue.
 * Finds all active/onboarding recurring clients (monthly or quarterly) and checks
 * whether an invoice was already issued during the target YYYY-MM period.
 */
export function computeSubscriptionBillingQueue(
  clients: Client[],
  invoices: Invoice[],
  monthPrefix: string, // YYYY-MM
  defaultTaxRate: number,
): SubscriptionBillingRow[] {
  const safePrefix = monthPrefix.slice(0, 7);
  return clients
    .filter(
      (c) =>
        (c.status === 'active' || c.status === 'onboarding') &&
        (c.billingCycle === 'monthly' || c.billingCycle === 'quarterly') &&
        c.monthlyRetainer > 0,
    )
    .map((client) => {
      const cycleAmount =
        client.billingCycle === 'quarterly'
          ? Math.round(client.monthlyRetainer * 3)
          : Math.round(client.monthlyRetainer);
      const totalWithTax = computeInvoiceTotal(cycleAmount, 0, 0, defaultTaxRate);
      const taxAmount = Math.round((totalWithTax - cycleAmount) * 100) / 100;

      const matched = invoices.find(
        (inv) =>
          inv.status !== 'void' &&
          inv.clientId === client.id &&
          inv.issueDate.startsWith(safePrefix),
      );

      return {
        client,
        cycleAmount,
        taxAmount,
        totalWithTax,
        alreadyInvoicedThisMonth: Boolean(matched),
        existingInvoiceNumber: matched?.invoiceNumber,
      };
    });
}

export function buildRetainerInvoiceForClient(
  client: Client,
  ownerId: string,
  defaultTaxRate: number,
  issueDateIso: string,
  sequenceNumber: number,
): Invoice {
  const cycleAmount =
    client.billingCycle === 'quarterly'
      ? Math.round(client.monthlyRetainer * 3)
      : Math.round(client.monthlyRetainer);
  const totalAmount = computeInvoiceTotal(cycleAmount, 0, 0, defaultTaxRate);
  const dueDate = new Date(`${issueDateIso}T00:00:00Z`);
  dueDate.setUTCDate(dueDate.getUTCDate() + 14);
  const dueIso = Number.isNaN(dueDate.getTime())
    ? issueDateIso
    : dueDate.toISOString().slice(0, 10);

  const cycleLabel = client.billingCycle === 'quarterly' ? 'Quarterly Retainer' : 'Monthly Retainer';

  return {
    id: generateSafeId('inv'),
    ownerId,
    clientId: client.id,
    clientName: client.name,
    invoiceNumber: `INV-${issueDateIso.slice(0, 4)}-${sequenceNumber}`,
    issueDate: issueDateIso,
    dueDate: dueIso,
    status: 'draft',
    retainerFee: cycleAmount,
    projectFee: 0,
    mediaPassThrough: 0,
    taxRate: defaultTaxRate,
    totalAmount,
    lineSummary: [
      `${cycleLabel} — ${client.name} (${client.retainerHours}h/mo included)`,
      `Billing Period: ${issueDateIso.slice(0, 7)}`,
    ],
    notes: client.gstin
      ? `Client GSTIN: ${client.gstin}. Auto-generated from Desi Muchads Retainer Subscriptions.`
      : 'Auto-generated from Desi Muchads Retainer Subscriptions.',
  };
}
