import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  Filter,
  Flame,
  MessageCircle,
  PhoneCall,
  Radio,
  Table2,
  TrendingUp,
} from 'lucide-react';
import type {
  Campaign,
  ChatterLog,
  Client,
  CurrencyCode,
  Deal,
  DeliverableTask,
  Expense,
  Invoice,
  LeadContact,
  NavSection,
  OwnerNote,
  OwnerPhoneTarget,
  OwnerPushDispatchLog,
  TeamMember,
  TimeEntry,
  WorkspaceRoleType,
} from '../types/erp';
import type {
  AppNotificationPermissionState,
  DispatchPushStatusInfo,
} from '../utils/ownerPushNotifications';
import {
  computeAgencySummary,
  computeClientProfitability,
  computeRetainerAlerts,
  formatCurrency,
  formatCurrencyCompact,
} from '../utils/erpCalculations';
import {
  computeReceivablesAgingBuckets,
  loadPersistedFilters,
  resolveOverviewKpiAction,
  savePersistedFilters,
  type OverviewKpiId,
} from '../utils/studioDrilldown';
import { buildEscalatingPaymentReminder } from '../utils/smartAutomationSuite';
import {
  filterActivityLogsByScope,
  formatRelativeActivityTime,
  mapRecordTypeToNav,
  type ActivityScopeFilter,
} from '../utils/liveActivity';
import type { CloudSyncState } from '../utils/workspaceSync';
import { OwnerUrgentNotesPanel } from './OwnerUrgentNotesPanel';

interface OverviewViewProps {
  currency: CurrencyCode;
  clients: Client[];
  deals: Deal[];
  leadContacts?: LeadContact[];
  campaigns: Campaign[];
  tasks: DeliverableTask[];
  teamMembers: TeamMember[];
  timeEntries: TimeEntry[];
  invoices: Invoice[];
  expenses: Expense[];
  chatterLogs?: ChatterLog[];
  ownerNotes?: OwnerNote[];
  ownerPhoneTargets?: OwnerPhoneTarget[];
  ownerPushLogs?: OwnerPushDispatchLog[];
  appPushPermission?: AppNotificationPermissionState;
  ownerPushProviderStatus?: DispatchPushStatusInfo;
  ownerId?: string;
  currentOwnerName?: string;
  ownerCandidates?: string[];
  isOwnerView?: boolean;
  canViewImportantNotes?: boolean;
  canManageImportantNotes?: boolean;
  canReplyImportantNotes?: boolean;
  syncState?: CloudSyncState;
  activeRole?: WorkspaceRoleType;
  onNavigate: (section: NavSection) => void;
  onOpenCrmTab?: (subTab: 'pipeline' | 'clients' | 'sheet' | 'reminders') => void;
  onJumpToRecord?: (recordType: string) => void;
  onQuickApproveTask?: (taskId: string) => void;
  onQuickMarkInvoicePaid?: (invoiceId: string) => void;
  onCreateOwnerNote?: (note: OwnerNote) => Promise<void> | void;
  onUpdateOwnerNote?: (id: string, patch: Partial<OwnerNote>) => Promise<void> | void;
  onReplyOwnerNote?: (id: string, message: string) => Promise<void> | void;
  onDeleteOwnerNote?: (id: string) => Promise<void> | void;
  onCreateOwnerPhoneTarget?: (target: OwnerPhoneTarget) => Promise<void> | void;
  onUpdateOwnerPhoneTarget?: (id: string, patch: Partial<OwnerPhoneTarget>) => Promise<void> | void;
  onDeleteOwnerPhoneTarget?: (id: string) => Promise<void> | void;
  onEnableOwnerAppPush?: () => Promise<void> | void;
  onSendOwnerTestPush?: () => Promise<void> | void;
}

const ACTIVITY_SCOPE_TABS: { id: ActivityScopeFilter; label: string }[] = [
  { id: 'all', label: 'All Changes' },
  { id: 'crm', label: 'CRM & Sales' },
  { id: 'finance', label: 'Finance' },
  { id: 'delivery', label: 'Delivery' },
  { id: 'ops', label: 'Ops' },
];

export function OverviewView({
  currency,
  clients,
  deals,
  leadContacts = [],
  campaigns,
  tasks,
  teamMembers,
  timeEntries,
  invoices,
  expenses,
  chatterLogs = [],
  ownerNotes = [],
  ownerPhoneTargets = [],
  ownerPushLogs = [],
  appPushPermission = 'default',
  ownerPushProviderStatus,
  ownerId = 'local_workspace',
  currentOwnerName = 'Agency Owner',
  ownerCandidates = [],
  isOwnerView = false,
  canViewImportantNotes,
  canManageImportantNotes,
  canReplyImportantNotes = true,
  syncState = 'local_only',
  activeRole = 'owner',
  onNavigate,
  onOpenCrmTab,
  onJumpToRecord,
  onQuickApproveTask,
  onQuickMarkInvoicePaid,
  onCreateOwnerNote,
  onUpdateOwnerNote,
  onReplyOwnerNote,
  onDeleteOwnerNote,
  onCreateOwnerPhoneTarget,
  onUpdateOwnerPhoneTarget,
  onDeleteOwnerPhoneTarget,
  onEnableOwnerAppPush,
  onSendOwnerTestPush,
}: OverviewViewProps) {
  const initialFilters = useMemo(
    () =>
      loadPersistedFilters('overview', {
        clientScope: 'all',
        invoiceClientFilter: 'all',
        activityScope: 'all',
      }),
    [],
  );
  const [clientScope, setClientScope] = useState<string>(initialFilters.clientScope);
  const [invoiceClientFilter, setInvoiceClientFilter] = useState<string>(
    initialFilters.invoiceClientFilter,
  );
  const [activityScope, setActivityScope] = useState<ActivityScopeFilter>(
    initialFilters.activityScope as ActivityScopeFilter,
  );
  const [copiedReminderId, setCopiedReminderId] = useState<string | null>(null);

  React.useEffect(() => {
    savePersistedFilters('overview', {
      clientScope,
      invoiceClientFilter,
      activityScope,
    });
  }, [clientScope, invoiceClientFilter, activityScope]);
  const hideMargins = activeRole === 'creative_media';
  const showImportantNotes = canViewImportantNotes ?? activeRole !== 'client_viewer';
  const allowManageNotes = canManageImportantNotes ?? isOwnerView;
  const allowReplyNotes = canReplyImportantNotes ?? showImportantNotes;

  const visibleActivityLogs = useMemo(
    () => filterActivityLogsByScope(chatterLogs, activityScope, 20),
    [chatterLogs, activityScope],
  );

  const scopedClients = useMemo(
    () => (clientScope === 'all' ? clients : clients.filter((c) => c.id === clientScope)),
    [clients, clientScope],
  );
  const scopedCampaigns = useMemo(
    () => (clientScope === 'all' ? campaigns : campaigns.filter((c) => c.clientId === clientScope)),
    [campaigns, clientScope],
  );
  const scopedTasks = useMemo(
    () => (clientScope === 'all' ? tasks : tasks.filter((t) => t.clientId === clientScope)),
    [tasks, clientScope],
  );
  const scopedTime = useMemo(
    () => (clientScope === 'all' ? timeEntries : timeEntries.filter((t) => t.clientId === clientScope)),
    [timeEntries, clientScope],
  );
  const scopedInvoices = useMemo(
    () => (clientScope === 'all' ? invoices : invoices.filter((i) => i.clientId === clientScope)),
    [invoices, clientScope],
  );
  const scopedExpenses = useMemo(
    () => (clientScope === 'all' ? expenses : expenses.filter((e) => e.clientId === clientScope)),
    [expenses, clientScope],
  );

  const scopedDeals = useMemo(() => {
    if (clientScope === 'all') return deals;
    const targetClient = clients.find((c) => c.id === clientScope);
    if (!targetClient) return deals;
    const normalized = targetClient.name.trim().toLowerCase();
    return deals.filter((d) => d.companyName.trim().toLowerCase() === normalized);
  }, [deals, clients, clientScope]);

  const summary = useMemo(
    () =>
      computeAgencySummary(
        scopedClients,
        scopedDeals,
        scopedCampaigns,
        teamMembers,
        scopedTime,
        scopedInvoices,
        scopedExpenses,
      ),
    [
      scopedClients,
      scopedDeals,
      scopedCampaigns,
      teamMembers,
      scopedTime,
      scopedInvoices,
      scopedExpenses,
    ],
  );

  const profitability = useMemo(
    () => computeClientProfitability(scopedClients, scopedTime, scopedExpenses),
    [scopedClients, scopedTime, scopedExpenses],
  );

  const retainerAlerts = useMemo(
    () => computeRetainerAlerts(scopedClients, scopedTime),
    [scopedClients, scopedTime],
  );

  const channelChartData = useMemo(() => {
    const map = new Map<string, { channel: string; spend: number; revenue: number; roas: number }>();
    for (const c of scopedCampaigns) {
      if (c.status === 'draft') continue;
      const existing = map.get(c.channel) ?? { channel: c.channel, spend: 0, revenue: 0, roas: 0 };
      existing.spend += c.spent;
      existing.revenue += c.revenueAttributed;
      existing.roas = existing.spend > 0 ? Math.round((existing.revenue / existing.spend) * 100) / 100 : 0;
      map.set(c.channel, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [scopedCampaigns]);

  const reviewTasks = useMemo(
    () =>
      scopedTasks
        .filter((t) => t.status === 'client_review' || t.priority === 'urgent')
        .slice(0, 5),
    [scopedTasks],
  );

  const invoiceClientOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of scopedClients) {
      map.set(c.id, c.name);
    }
    for (const inv of scopedInvoices) {
      if ((inv.status === 'overdue' || inv.status === 'sent') && !map.has(inv.clientId)) {
        map.set(inv.clientId || inv.clientName, inv.clientName);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [scopedClients, scopedInvoices]);

  const effectiveInvoiceClientFilter =
    invoiceClientFilter === 'all' ||
    invoiceClientOptions.some((o) => o.id === invoiceClientFilter)
      ? invoiceClientFilter
      : 'all';

  const unpaidInvoices = useMemo(
    () =>
      scopedInvoices
        .filter((inv) => {
          if (inv.status !== 'overdue' && inv.status !== 'sent') return false;
          if (effectiveInvoiceClientFilter === 'all') return true;
          return (
            inv.clientId === effectiveInvoiceClientFilter ||
            inv.clientName === effectiveInvoiceClientFilter
          );
        })
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        .slice(0, 5),
    [scopedInvoices, effectiveInvoiceClientFilter],
  );

  const funnelStats = useMemo(() => {
    const activeLeads = leadContacts.filter((l) => l.status !== 'not_interested');
    const leadSheetValue = activeLeads.reduce((sum, l) => sum + (l.estimatedValue || 0), 0);
    const openDealsCount = scopedDeals.filter((d) => d.stage !== 'won' && d.stage !== 'lost').length;
    return {
      leadSheetTotal: leadContacts.length,
      leadSheetValue,
      openDealsCount,
      activeClients: summary.activeClientCount,
    };
  }, [leadContacts, scopedDeals, summary.activeClientCount]);

  const todayIso = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  const agingSummary = useMemo(
    () => computeReceivablesAgingBuckets(scopedInvoices, todayIso),
    [scopedInvoices, todayIso],
  );

  const handleKpiDrilldown = (id: OverviewKpiId) => {
    if (id === 'margin' && hideMargins) return;
    const target = resolveOverviewKpiAction(id);
    if (target.nav === 'crm' && target.crmSubTab && onOpenCrmTab) {
      onOpenCrmTab(target.crmSubTab);
      return;
    }
    onNavigate(target.nav);
  };

  const kpis: {
    id: OverviewKpiId;
    label: string;
    value: string;
    detail: string;
    accentText: string;
    tag: string;
    disabled?: boolean;
  }[] = [
    {
      id: 'mrr',
      label: 'Monthly Retainer MRR',
      value: formatCurrency(summary.activeRetainerMRR, currency),
      detail: `${summary.activeClientCount} active & onboarding accounts`,
      accentText: 'text-[#0F766E]',
      tag: 'Recurring',
    },
    {
      id: 'pipeline',
      label: 'Weighted Sales Pipeline',
      value: formatCurrency(summary.weightedPipelineValue, currency),
      detail: `${formatCurrency(summary.totalPipelineValue, currency)} total open value`,
      accentText: 'text-[var(--studio-accent)]',
      tag: 'Forecast',
    },
    {
      id: 'roas',
      label: 'Blended Media ROAS',
      value: `${summary.blendedROAS.toFixed(2)}x`,
      detail: `${formatCurrency(summary.totalMediaSpend, currency)} spent of ${formatCurrency(summary.totalMediaBudget, currency)}`,
      accentText: 'text-[var(--studio-teal)]',
      tag: 'Performance',
    },
    {
      id: 'receivables',
      label: 'Outstanding Receivables',
      value: formatCurrency(summary.outstandingReceivables, currency),
      detail: `${formatCurrency(summary.collectedAgencyRevenue, currency)} collected fees`,
      accentText: 'text-[var(--studio-coral)]',
      tag: 'Cashflow',
    },
    {
      id: 'margin',
      label: 'Agency Gross Margin',
      value: hideMargins ? 'Restricted' : `${summary.agencyGrossMarginPct.toFixed(1)}%`,
      detail: hideMargins
        ? 'Hidden in Employee view'
        : `Delivery cost ${formatCurrency(summary.totalLaborCost + summary.totalAgencyExpenses, currency)}`,
      accentText: 'text-[#14121E]',
      tag: 'Profitability',
      disabled: hideMargins,
    },
    {
      id: 'utilization',
      label: 'Team Billable Utilization',
      value: `${summary.avgTeamUtilizationPct.toFixed(1)}%`,
      detail: `${teamMembers.length} staff & contractors tracked`,
      accentText: 'text-[#B45309]',
      tag: 'Capacity',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Studio BI Header + Client Scope Filter */}
      <div className="studio-card-sm px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-extrabold tracking-tight text-[#14121E]">
            Executive Agency BI
          </h1>
          <p className="text-xs font-medium text-[#58546B] mt-0.5">
            Real-time margin, media ROAS, retainer burn, and 1-click approvals across all modules
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-[#58546B] shrink-0" />
          <select
            aria-label="Filter dashboard by client"
            value={clientScope}
            onChange={(e) => setClientScope(e.target.value)}
            className="studio-input !w-auto !py-1.5 !text-xs font-bold"
          >
            <option value="all">All Agency Accounts ({clients.length})</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Team Important Notes & Urgent Discussions (visible to all internal members) */}
      {showImportantNotes && (
        <OwnerUrgentNotesPanel
          ownerId={ownerId}
          notes={ownerNotes}
          phoneTargets={allowManageNotes ? ownerPhoneTargets : []}
          pushLogs={allowManageNotes ? ownerPushLogs : []}
          appPushPermission={appPushPermission}
          providerStatus={ownerPushProviderStatus}
          currentOwnerName={currentOwnerName}
          ownerCandidates={ownerCandidates}
          syncState={syncState}
          compact
          canManageNotes={allowManageNotes}
          onCreateNote={onCreateOwnerNote}
          onUpdateNote={onUpdateOwnerNote}
          onReplyNote={allowReplyNotes ? onReplyOwnerNote : undefined}
          onDeleteNote={onDeleteOwnerNote}
          onCreatePhoneTarget={onCreateOwnerPhoneTarget}
          onUpdatePhoneTarget={onUpdateOwnerPhoneTarget}
          onDeletePhoneTarget={onDeleteOwnerPhoneTarget}
          onEnableAppPush={onEnableOwnerAppPush}
          onSendTestPush={onSendOwnerTestPush}
        />
      )}

      {/* Retainer Overburn Alert Strip */}
      {retainerAlerts.length > 0 && (
        <button
          type="button"
          onClick={() => onNavigate('finance')}
          className="w-full studio-card-sm p-4 bg-[#FFE4E6] hover:bg-[#FECDD3] transition text-left flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border-2 border-[#14121E] bg-[#FF5C35] text-white shrink-0">
              <Flame className="w-4 h-4" />
            </span>
            <div>
              <div className="font-display text-sm font-extrabold text-[#14121E]">
                {retainerAlerts.length} Retainer Account{retainerAlerts.length === 1 ? '' : 's'} at Risk of Overburn
              </div>
              <div className="text-xs font-medium text-[#5B586B]">
                {retainerAlerts
                  .slice(0, 3)
                  .map((a) => `${a.clientName} (${a.burnPct}%)`)
                  .join(' · ')}
              </div>
            </div>
          </div>
          <span className="studio-btn-primary px-3 py-1.5 text-xs">
            Review &amp; Issue Change-Order
            <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </button>
      )}

      {/* KPI Strip with 1-Click Drill-Downs */}
      <section aria-label="Agency key performance indicators" className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {kpis.map((kpi) => {
            const target = resolveOverviewKpiAction(kpi.id);
            return (
              <button
                key={`${clientScope}-${kpi.label}`}
                type="button"
                disabled={kpi.disabled}
                onClick={() => handleKpiDrilldown(kpi.id)}
                className={`group studio-card-sm studio-kpi-card p-5 flex flex-col justify-between text-left w-full ${
                  kpi.disabled ? 'cursor-default opacity-90' : 'cursor-pointer'
                }`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#58546B]">
                    {kpi.label}
                  </span>
                  <span className={`inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider ${kpi.accentText}`}>
                    {kpi.tag}
                    {!kpi.disabled && (
                      <ArrowUpRight className="h-3.5 w-3.5 opacity-0 -translate-x-0.5 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
                    )}
                  </span>
                </div>
                <span className="font-mono text-2xl sm:text-3xl font-bold text-[#14121E] tabular-nums mt-2.5 tracking-tight">
                  {kpi.value}
                </span>
                <div className="flex items-center justify-between gap-2 w-full mt-1.5">
                  <span className="text-xs font-medium text-[#58546B] truncate">{kpi.detail}</span>
                  {!kpi.disabled && (
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--studio-accent)] opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      {target.actionLabel}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Owner Receivables Aging & Cashflow Risk Strip */}
        {!hideMargins && (agingSummary.totalUnpaid > 0 || scopedInvoices.length > 0) && (
          <div
            aria-label="Receivables aging summary"
            className="studio-card-sm p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
                Receivables Aging · Cashflow Risk
              </div>
              <div className="text-xs font-medium text-[#14121E] mt-0.5">
                {agingSummary.overdueCount > 0 ? (
                  <>
                    <span className="font-mono font-extrabold text-[#9F1239]">
                      {formatCurrency(agingSummary.overdueAmount, currency)}
                    </span>{' '}
                    overdue across {agingSummary.overdueCount} invoice
                    {agingSummary.overdueCount === 1 ? '' : 's'} · Click any bucket to collect
                  </>
                ) : (
                  'All unpaid invoices are currently within due date.'
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
              {agingSummary.buckets.map((bucket) => {
                const toneClasses =
                  bucket.tone === 'rose'
                    ? 'bg-[#FFE4E6] text-[#9F1239] border-[#14121E]'
                    : bucket.tone === 'orange'
                      ? 'bg-[#FFEDD5] text-[#9A3412] border-[#14121E]'
                      : bucket.tone === 'amber'
                        ? 'bg-[#FEF3C7] text-[#92400E] border-[#14121E]'
                        : 'bg-[#ECFDF5] text-[#065F46] border-[#14121E]/25';
                return (
                  <button
                    key={bucket.id}
                    type="button"
                    onClick={() => onNavigate('finance')}
                    className={`rounded-lg border px-2.5 py-1.5 text-left transition hover:-translate-y-0.5 min-w-[106px] ${toneClasses}`}
                  >
                    <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-85">
                      {bucket.label} ({bucket.count})
                    </div>
                    <div className="font-mono text-xs font-extrabold tabular-nums mt-0.5">
                      {formatCurrencyCompact(bucket.amount, currency)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Lead-to-Retainer Funnel Snapshot */}
      <section aria-label="Lead to retainer funnel" className="studio-card-sm p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="grid grid-cols-3 gap-3 sm:gap-6 flex-1">
            <button
              type="button"
              onClick={() => (onOpenCrmTab ? onOpenCrmTab('sheet') : onNavigate('crm'))}
              className="text-left group"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#58546B] group-hover:text-[var(--studio-accent)] transition">
                Lead Sheet
              </div>
              <div className="font-mono text-xl sm:text-2xl font-extrabold tabular-nums text-[#14121E] mt-0.5">
                {funnelStats.leadSheetTotal}
              </div>
              <div className="text-[11px] font-medium text-[#58546B] truncate">
                {funnelStats.leadSheetValue > 0
                  ? `${formatCurrencyCompact(funnelStats.leadSheetValue, currency)} est.`
                  : 'Partner & team leads'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => (onOpenCrmTab ? onOpenCrmTab('pipeline') : onNavigate('crm'))}
              className="text-left border-l-2 border-[#14121E]/15 pl-3 sm:pl-5 group"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#58546B] group-hover:text-[var(--studio-accent)] transition">
                Open Pipeline
              </div>
              <div className="font-mono text-xl sm:text-2xl font-extrabold tabular-nums text-[var(--studio-accent)] mt-0.5">
                {funnelStats.openDealsCount}
              </div>
              <div className="text-[11px] font-medium text-[#58546B] truncate">
                {formatCurrencyCompact(summary.totalPipelineValue, currency)} active deals
              </div>
            </button>

            <button
              type="button"
              onClick={() => (onOpenCrmTab ? onOpenCrmTab('clients') : onNavigate('crm'))}
              className="text-left border-l-2 border-[#14121E]/15 pl-3 sm:pl-5 group"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#58546B] group-hover:text-[var(--studio-accent)] transition">
                Active Clients
              </div>
              <div className="font-mono text-xl sm:text-2xl font-extrabold tabular-nums text-[#0D9488] mt-0.5">
                {funnelStats.activeClients}
              </div>
              <div className="text-[11px] font-medium text-[#58546B] truncate">
                {formatCurrencyCompact(summary.activeRetainerMRR, currency)}/mo MRR
              </div>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => (onOpenCrmTab ? onOpenCrmTab('sheet') : onNavigate('crm'))}
              className="studio-btn-pop px-3 py-1.5 text-xs"
            >
              <Table2 className="w-3.5 h-3.5" />
              Lead Datasheet
            </button>
            <button
              type="button"
              onClick={() => (onOpenCrmTab ? onOpenCrmTab('reminders') : onNavigate('crm'))}
              className="studio-btn-outline px-3 py-1.5 text-xs"
            >
              <PhoneCall className="w-3.5 h-3.5 text-[#FF5C35]" />
              Call Reminders
            </button>
          </div>
        </div>
      </section>

      {/* Live Team Activity & Cross-Device Sync Feed */}
      <section
        aria-label="Live team changes and sync feed"
        className="studio-card overflow-hidden"
      >
        <div className="px-4 sm:px-6 py-4 bg-[#14121E] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#D7FF40] bg-[#14121E] text-[#D7FF40] shrink-0">
              <Radio className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-extrabold tracking-tight text-white">
                  Live Team Activity Feed
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#D7FF40]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      syncState === 'live'
                        ? 'bg-[#34D399] animate-pulse'
                        : syncState === 'saving' || syncState === 'connecting'
                          ? 'bg-[#D7FF40] animate-pulse'
                          : 'bg-amber-400'
                    }`}
                  />
                  {syncState === 'live'
                    ? 'Firebase Live'
                    : syncState === 'saving'
                      ? 'Syncing...'
                      : 'Local Mode'}
                </span>
              </div>
              <p className="text-[11px] font-medium text-white/75 mt-0.5">
                Every CRM &amp; ERP change by any member on Mobile or PC appears here immediately with full details.
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Filter live team activity"
            className="inline-flex items-center gap-1 rounded-xl border border-white/20 bg-white/10 p-1 overflow-x-auto no-scrollbar max-w-full"
          >
            {ACTIVITY_SCOPE_TABS.map((tab) => {
              const active = activityScope === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActivityScope(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition whitespace-nowrap ${
                    active
                      ? 'bg-[#D7FF40] text-[#14121E]'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="divide-y-2 divide-[#14121E]/10 bg-white max-h-[360px] overflow-y-auto">
          {visibleActivityLogs.length === 0 ? (
            <div className="px-6 py-8 text-center">
              <Activity className="w-6 h-6 text-[#58546B] mx-auto mb-2" />
              <p className="font-display text-sm font-extrabold text-[#14121E]">
                No live changes recorded in this view yet
              </p>
              <p className="text-xs font-medium text-[#58546B] mt-1">
                Add or update any Client, Deal, Lead Sheet row, Invoice, or Calendar item — every change syncs here instantly with who changed what.
              </p>
            </div>
          ) : (
            visibleActivityLogs.map((log) => {
              const target = mapRecordTypeToNav(log.recordType);
              return (
                <div
                  key={log.id}
                  className="px-4 sm:px-6 py-3.5 hover:bg-[#FFFBF4] transition flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded border border-[#14121E] bg-[var(--studio-pop)] px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#14121E] shrink-0">
                        {target.label}
                      </span>
                      <span className="font-display text-xs font-extrabold text-[#14121E] truncate">
                        {log.author}
                      </span>
                      <span className="text-[11px] font-mono font-bold text-[#58546B] shrink-0">
                        · {formatRelativeActivityTime(log.updatedAtMs)}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm font-medium text-[#14121E] leading-snug break-words">
                      {log.message}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (onJumpToRecord) {
                        onJumpToRecord(log.recordType);
                      } else if (target.nav === 'crm' && target.crmSubTab && onOpenCrmTab) {
                        onOpenCrmTab(target.crmSubTab);
                      } else {
                        onNavigate(target.nav);
                      }
                    }}
                    className="studio-btn-outline px-2.5 py-1 text-[11px] shrink-0 self-start sm:self-center"
                  >
                    Open {target.label}
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Primary Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6" aria-label="Financial and campaign analytics">
        <div className="studio-card p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-base font-extrabold text-[#14121E]">
                Retainer Revenue vs. Delivery Cost
              </h2>
              <p className="text-xs font-medium text-[#58546B] mt-0.5">
                Monthly retainer fee compared against internal labor and direct expenses
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="studio-btn-outline px-2.5 py-1 text-xs"
            >
              Full P&amp;L
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-5 text-xs font-bold text-[#14121E] mb-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs border border-[#14121E] bg-[#7C3AED] shrink-0" aria-hidden="true" />
              Retainer Fee
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs border border-[#14121E] bg-[#FF5C35] shrink-0" aria-hidden="true" />
              Delivery Cost
            </span>
          </div>
          {profitability.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center gap-3 px-4">
              <p className="text-sm font-medium text-[#58546B]">
                Add client accounts and time entries to track retainer margins.
              </p>
              <button
                type="button"
                onClick={() => (onOpenCrmTab ? onOpenCrmTab('clients') : onNavigate('crm'))}
                className="studio-btn-primary px-3.5 py-1.5 text-xs"
              >
                Add First Client
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={240}>
                <BarChart
                  data={profitability.map((p) => ({
                    name: p.clientName.split(' ')[0],
                    Retainer: p.retainerRevenue,
                    Cost: p.totalDeliveryCost,
                  }))}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--studio-border-soft)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: 'var(--studio-ink)', fontWeight: 600 }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'var(--studio-muted)', fontFamily: 'JetBrains Mono' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatCurrencyCompact(Number(v), currency)}
                  />
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val), currency)}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '2px solid var(--studio-chart-stroke)',
                      boxShadow: '3px 3px 0 rgba(20, 18, 30, 0.25)',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                  />
                  <Bar
                    dataKey="Retainer"
                    fill="#7C3AED"
                    stroke="var(--studio-chart-stroke)"
                    strokeWidth={1.5}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={34}
                    cursor="pointer"
                    onClick={() => onNavigate('finance')}
                  />
                  <Bar
                    dataKey="Cost"
                    fill="#FF5C35"
                    stroke="var(--studio-chart-stroke)"
                    strokeWidth={1.5}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={34}
                    cursor="pointer"
                    onClick={() => onNavigate('finance')}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="studio-card p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-base font-extrabold text-[#14121E]">
                Channel Spend vs. Attributed Revenue
              </h2>
              <p className="text-xs font-medium text-[#58546B] mt-0.5">
                Active media performance grouped across paid and organic channels
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('campaigns')}
              className="studio-btn-outline px-2.5 py-1 text-xs"
            >
              Campaigns
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-5 text-xs font-bold text-[#14121E]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs border border-[var(--studio-chart-stroke)] bg-[var(--studio-ink)] shrink-0" aria-hidden="true" />
                Media Spend
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs border border-[#14121E] bg-[#0D9488] shrink-0" aria-hidden="true" />
                Attributed Revenue
              </span>
            </div>
            {channelChartData[0] && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-[var(--studio-pop)] px-2 py-0.5 font-mono text-[11px] font-bold text-[#14121E]">
                <TrendingUp className="h-3 w-3" />
                Top: {channelChartData[0].channel.replace(' Ads', '')} ({channelChartData[0].roas.toFixed(1)}x)
              </span>
            )}
          </div>
          {channelChartData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center gap-3 px-4">
              <p className="text-sm font-medium text-[#58546B]">
                No active campaigns recorded yet. Launch a campaign to monitor ROAS.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('campaigns')}
                className="studio-btn-outline px-3.5 py-1.5 text-xs"
              >
                Open Marketing
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={240}>
                <BarChart
                  data={channelChartData}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--studio-border-soft)" vertical={false} />
                  <XAxis
                    dataKey="channel"
                    tick={{ fontSize: 11, fill: 'var(--studio-ink)', fontWeight: 600 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: string) => v.replace(' Ads', '').replace(' & Content', '')}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'var(--studio-muted)', fontFamily: 'JetBrains Mono' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatCurrencyCompact(Number(v), currency)}
                  />
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val), currency)}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '2px solid var(--studio-chart-stroke)',
                      boxShadow: '3px 3px 0 rgba(20, 18, 30, 0.25)',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                  />
                  <Bar
                    dataKey="spend"
                    name="Media Spend"
                    fill="var(--studio-ink)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={28}
                    cursor="pointer"
                    onClick={() => onNavigate('campaigns')}
                  />
                  <Bar
                    dataKey="revenue"
                    name="Attributed Revenue"
                    fill="#0D9488"
                    stroke="var(--studio-chart-stroke)"
                    strokeWidth={1.5}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={28}
                    cursor="pointer"
                    onClick={() => onNavigate('campaigns')}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Operational Queues with 1-Click Studio Actions */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6" aria-label="Operational attention queues">
        {/* Retainer Burn Watchlist */}
        <div className="studio-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-extrabold text-[#14121E]">
              Retainer Burn Watchlist
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('crm')}
              className="text-xs font-bold text-[var(--studio-accent)] hover:underline whitespace-nowrap"
            >
              Manage Clients
            </button>
          </div>
          {profitability.length === 0 ? (
            <p className="text-sm text-[#58546B] py-6">No retainers configured.</p>
          ) : (
            <div className="divide-y-2 divide-[#14121E]/10">
              {profitability
                .slice()
                .sort((a, b) => b.retainerBurnPct - a.retainerBurnPct)
                .map((row) => {
                  const isHigh = row.retainerBurnPct >= 85;
                  return (
                    <button
                      key={row.clientId}
                      type="button"
                      onClick={() => (onOpenCrmTab ? onOpenCrmTab('clients') : onNavigate('crm'))}
                      className="w-full text-left py-3 first:pt-0 last:pb-0 hover:bg-[var(--studio-soft)]/50 -mx-2 px-2 rounded-lg transition"
                    >
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-bold text-[#14121E] truncate">{row.clientName}</span>
                        <span
                          className={`font-mono tabular-nums text-xs font-bold shrink-0 ${
                            isHigh ? 'text-rose-600' : 'text-[#14121E]'
                          }`}
                        >
                          {row.loggedHours}h / {row.retainerHours}h ({row.retainerBurnPct}%)
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-[var(--studio-canvas)] border border-[#14121E] rounded-full mt-2 overflow-hidden">
                        <div
                          className={`h-full ${
                            row.retainerBurnPct > 100
                              ? 'bg-rose-500'
                              : isHigh
                                ? 'bg-amber-400'
                                : 'bg-[var(--studio-accent)]'
                          }`}
                          style={{ width: `${Math.min(100, row.retainerBurnPct)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-xs font-medium text-[#58546B] mt-1.5">
                        <span>
                          {hideMargins
                            ? 'Margin hidden (Creative role)'
                            : `Margin ${row.grossMarginPct.toFixed(1)}%`}
                        </span>
                        <span className="font-mono tabular-nums font-bold text-[#14121E]">
                          {formatCurrency(row.retainerRevenue, currency)}/mo
                        </span>
                      </div>
                    </button>
                  );
                })}
            </div>
          )}
        </div>

        {/* Deliverables Awaiting Review */}
        <div className="studio-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-extrabold text-[#14121E]">
              Priority Deliverables
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('deliverables')}
              className="text-xs font-bold text-[var(--studio-accent)] hover:underline whitespace-nowrap"
            >
              Open Board
            </button>
          </div>
          {reviewTasks.length === 0 ? (
            <p className="text-sm text-[#58546B] py-6">All urgent deliverables are cleared.</p>
          ) : (
            <div className="divide-y-2 divide-[#14121E]/10">
              {reviewTasks.map((task) => (
                <div key={task.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#14121E] leading-snug">{task.title}</p>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-medium text-[#58546B] mt-1">
                      <span>{task.clientName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{task.assignee}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Due {task.dueDate}</span>
                    </div>
                  </div>
                  {onQuickApproveTask && task.status === 'client_review' && (
                    <button
                      type="button"
                      onClick={() => onQuickApproveTask(task.id)}
                      className="studio-btn-pop px-2 py-1 text-[11px]"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Approve
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Open & Overdue Invoices */}
        <div className="studio-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="font-display text-base font-extrabold text-[#14121E]">
              Receivables Queue
            </h2>
            <div className="flex items-center gap-2">
              {invoiceClientOptions.length > 0 && (
                <select
                  aria-label="Filter invoices by client"
                  value={effectiveInvoiceClientFilter}
                  onChange={(e) => setInvoiceClientFilter(e.target.value)}
                  className="studio-input w-auto max-w-[160px] !py-1 !px-2 text-[11px] font-bold"
                >
                  <option value="all">All Clients</option>
                  {invoiceClientOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="text-xs font-bold text-[var(--studio-accent)] hover:underline whitespace-nowrap"
              >
                Billing Ledger
              </button>
            </div>
          </div>
          {unpaidInvoices.length === 0 ? (
            <p className="text-sm text-[#58546B] py-6">
              {effectiveInvoiceClientFilter === 'all'
                ? 'No outstanding client invoices.'
                : 'No outstanding invoices for this client.'}
            </p>
          ) : (
            <div className="divide-y-2 divide-[#14121E]/10">
              {unpaidInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="studio-invoice-row py-3 px-2 -mx-2 rounded-lg first:pt-2 last:pb-2 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#14121E] truncate">{inv.clientName}</p>
                    <p className="text-xs text-[#58546B] mt-0.5 font-mono tabular-nums whitespace-nowrap">
                      {inv.invoiceNumber} · Due {inv.dueDate}
                    </p>
                  </div>
                  <div className="text-right shrink-0 flex flex-col items-end gap-1">
                    <p className="text-sm font-bold text-[#14121E] font-mono tabular-nums">
                      {formatCurrency(inv.totalAmount, currency)}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded border border-[#14121E] px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                          inv.status === 'overdue'
                            ? 'bg-rose-500 text-white studio-overdue-pulse'
                            : 'bg-amber-300 text-[#14121E]'
                        }`}
                      >
                        {inv.status === 'overdue' ? 'Overdue' : 'Sent'}
                      </span>
                      {(() => {
                        const cli = clients.find((c) => c.id === inv.clientId);
                        const plan = buildEscalatingPaymentReminder(
                          inv,
                          cli,
                          'Desi Muchads',
                          todayIso,
                        );
                        if (!plan) return null;
                        return plan.whatsappUrl ? (
                          <a
                            href={plan.whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`Send ${plan.tone} WhatsApp reminder (${plan.stageLabel})`}
                            aria-label={`WhatsApp reminder for ${inv.invoiceNumber}`}
                            className="inline-flex items-center gap-1 rounded border border-[#14121E] bg-[#15803D] px-2 py-0.5 text-[10px] font-extrabold text-white hover:bg-[#166534] transition"
                          >
                            <MessageCircle className="w-3 h-3" />
                            Nudge
                          </a>
                        ) : (
                          <button
                            type="button"
                            title={`Copy ${plan.tone} reminder (${plan.stageLabel})`}
                            onClick={() => {
                              void navigator.clipboard?.writeText(plan.message);
                              setCopiedReminderId(inv.id);
                              window.setTimeout(() => setCopiedReminderId((cur) => (cur === inv.id ? null : cur)), 2000);
                            }}
                            className="inline-flex items-center gap-1 rounded border border-[#14121E]/50 bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#14121E] hover:bg-[#F5F2EB] transition"
                          >
                            <Copy className="w-3 h-3" />
                            {copiedReminderId === inv.id ? 'Copied' : 'Nudge'}
                          </button>
                        );
                      })()}
                      {onQuickMarkInvoicePaid && (
                        <button
                          type="button"
                          onClick={() => onQuickMarkInvoicePaid(inv.id)}
                          className="rounded border-2 border-[#14121E] bg-[var(--studio-pop)] px-2 py-0.5 text-[10px] font-extrabold text-[#14121E] hover:bg-[var(--studio-pop-hover)] transition"
                        >
                          Mark Paid
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
