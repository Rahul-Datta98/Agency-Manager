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
import { ArrowRight, CheckCircle2, Filter, Flame, MapPin, Table2, TrendingUp } from 'lucide-react';
import type {
  Campaign,
  Client,
  CurrencyCode,
  Deal,
  DeliverableTask,
  Expense,
  Invoice,
  LeadContact,
  NavSection,
  TeamMember,
  TimeEntry,
  WorkspaceRoleType,
} from '../types/erp';
import {
  computeAgencySummary,
  computeClientProfitability,
  computeRetainerAlerts,
  formatCurrency,
  formatCurrencyCompact,
} from '../utils/erpCalculations';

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
  activeRole?: WorkspaceRoleType;
  onNavigate: (section: NavSection) => void;
  onOpenCrmTab?: (subTab: 'pipeline' | 'clients' | 'sheet' | 'leads') => void;
  onQuickApproveTask?: (taskId: string) => void;
  onQuickMarkInvoicePaid?: (invoiceId: string) => void;
}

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
  activeRole = 'owner',
  onNavigate,
  onOpenCrmTab,
  onQuickApproveTask,
  onQuickMarkInvoicePaid,
}: OverviewViewProps) {
  const [clientScope, setClientScope] = useState<string>('all');
  const hideMargins = activeRole === 'creative_media';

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

  const summary = useMemo(
    () =>
      computeAgencySummary(
        scopedClients,
        deals,
        scopedCampaigns,
        teamMembers,
        scopedTime,
        scopedInvoices,
        scopedExpenses,
      ),
    [scopedClients, deals, scopedCampaigns, teamMembers, scopedTime, scopedInvoices, scopedExpenses],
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

  const unpaidInvoices = useMemo(
    () =>
      scopedInvoices
        .filter((inv) => inv.status === 'overdue' || inv.status === 'sent')
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        .slice(0, 5),
    [scopedInvoices],
  );

  const funnelStats = useMemo(() => {
    const activeLeads = leadContacts.filter((l) => l.status !== 'not_interested');
    const leadSheetValue = activeLeads.reduce((sum, l) => sum + (l.estimatedValue || 0), 0);
    const openDealsCount = deals.filter((d) => d.stage !== 'won' && d.stage !== 'lost').length;
    return {
      leadSheetTotal: leadContacts.length,
      leadSheetValue,
      openDealsCount,
      activeClients: summary.activeClientCount,
    };
  }, [leadContacts, deals, summary.activeClientCount]);

  const kpis = [
    {
      label: 'Monthly Retainer MRR',
      value: formatCurrency(summary.activeRetainerMRR, currency),
      detail: `${summary.activeClientCount} active & onboarding accounts`,
      accentText: 'text-[#0F766E]',
      tag: 'Recurring',
    },
    {
      label: 'Weighted Sales Pipeline',
      value: formatCurrency(summary.weightedPipelineValue, currency),
      detail: `${formatCurrency(summary.totalPipelineValue, currency)} total open value`,
      accentText: 'text-[var(--studio-accent)]',
      tag: 'Forecast',
    },
    {
      label: 'Blended Media ROAS',
      value: `${summary.blendedROAS.toFixed(2)}x`,
      detail: `${formatCurrency(summary.totalMediaSpend, currency)} spent of ${formatCurrency(summary.totalMediaBudget, currency)}`,
      accentText: 'text-[var(--studio-teal)]',
      tag: 'Performance',
    },
    {
      label: 'Outstanding Receivables',
      value: formatCurrency(summary.outstandingReceivables, currency),
      detail: `${formatCurrency(summary.collectedAgencyRevenue, currency)} collected fees`,
      accentText: 'text-[var(--studio-coral)]',
      tag: 'Cashflow',
    },
    {
      label: 'Agency Gross Margin',
      value: hideMargins ? 'Restricted' : `${summary.agencyGrossMarginPct.toFixed(1)}%`,
      detail: hideMargins
        ? 'Hidden in Creative & Media role preview'
        : `Delivery cost ${formatCurrency(summary.totalLaborCost + summary.totalAgencyExpenses, currency)}`,
      accentText: 'text-[#14121E]',
      tag: 'Profitability',
    },
    {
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

      {/* KPI Strip */}
      <section aria-label="Agency key performance indicators">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {kpis.map((kpi) => (
            <div
              key={kpi.label}
              className="studio-card-sm p-5 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#58546B]">
                  {kpi.label}
                </span>
                <span className={`text-[11px] font-extrabold uppercase tracking-wider ${kpi.accentText}`}>
                  {kpi.tag}
                </span>
              </div>
              <span className="font-mono text-2xl sm:text-3xl font-bold text-[#14121E] tabular-nums mt-2.5 tracking-tight">
                {kpi.value}
              </span>
              <span className="text-xs font-medium text-[#58546B] mt-1.5">{kpi.detail}</span>
            </div>
          ))}
        </div>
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
              Open Lead Sheet
            </button>
            <button
              type="button"
              onClick={() => (onOpenCrmTab ? onOpenCrmTab('leads') : onNavigate('crm'))}
              className="studio-btn-outline px-3 py-1.5 text-xs"
            >
              <MapPin className="w-3.5 h-3.5 text-[#FF5C35]" />
              Find Area Leads
            </button>
          </div>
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
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={profitability.map((p) => ({
                    name: p.clientName.split(' ')[0],
                    Retainer: p.retainerRevenue,
                    Cost: p.totalDeliveryCost,
                  }))}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#14121E20" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#14121E', fontWeight: 600 }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#58546B', fontFamily: 'JetBrains Mono' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatCurrencyCompact(Number(v), currency)}
                  />
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val), currency)}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '2px solid #14121E',
                      boxShadow: '3px 3px 0 #14121E',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                  />
                  <Bar dataKey="Retainer" fill="#7C3AED" stroke="#14121E" strokeWidth={1.5} radius={[6, 6, 0, 0]} maxBarSize={34} />
                  <Bar dataKey="Cost" fill="#FF5C35" stroke="#14121E" strokeWidth={1.5} radius={[6, 6, 0, 0]} maxBarSize={34} />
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
                <span className="w-3 h-3 rounded-xs border border-[#14121E] bg-[#14121E] shrink-0" aria-hidden="true" />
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
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={channelChartData}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#14121E20" vertical={false} />
                  <XAxis
                    dataKey="channel"
                    tick={{ fontSize: 11, fill: '#14121E', fontWeight: 600 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: string) => v.replace(' Ads', '').replace(' & Content', '')}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#58546B', fontFamily: 'JetBrains Mono' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatCurrencyCompact(Number(v), currency)}
                  />
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val), currency)}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '2px solid #14121E',
                      boxShadow: '3px 3px 0 #14121E',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                  />
                  <Bar dataKey="spend" name="Media Spend" fill="#14121E" radius={[6, 6, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="revenue" name="Attributed Revenue" fill="#0D9488" stroke="#14121E" strokeWidth={1.5} radius={[6, 6, 0, 0]} maxBarSize={28} />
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
                    <div key={row.clientId} className="py-3 first:pt-0 last:pb-0">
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
                    </div>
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
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-extrabold text-[#14121E]">
              Receivables Queue
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="text-xs font-bold text-[var(--studio-accent)] hover:underline whitespace-nowrap"
            >
              Billing Ledger
            </button>
          </div>
          {unpaidInvoices.length === 0 ? (
            <p className="text-sm text-[#58546B] py-6">No outstanding client invoices.</p>
          ) : (
            <div className="divide-y-2 divide-[#14121E]/10">
              {unpaidInvoices.map((inv) => (
                <div key={inv.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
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
                            ? 'bg-rose-500 text-white'
                            : 'bg-amber-300 text-[#14121E]'
                        }`}
                      >
                        {inv.status === 'overdue' ? 'Overdue' : 'Sent'}
                      </span>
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
