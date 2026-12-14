import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Briefcase,
  CalendarDays,
  Check,
  Clock,
  FileSpreadsheet,
  Globe,
  KanbanSquare,
  LifeBuoy,
  Megaphone,
  MessageSquare,
  Palette,
  Pencil,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  Zap,
} from 'lucide-react';
import type { CurrencyCode, NavSection, WorkspaceRoleType } from '../types/erp';
import type { AgencySummaryKPIs } from '../utils/erpCalculations';
import { formatCurrency } from '../utils/erpCalculations';
import { DESI_MUCHADS_LOGO } from './LoginView';

export type StudioThemeId = 'pop' | 'acid' | 'sunset';

interface AppTile {
  id: NavSection;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBoxClass: string;
  badgeCount?: number;
}

interface OdooHomeViewProps {
  agencyName: string;
  currency: CurrencyCode;
  summary: AgencySummaryKPIs;
  counts: {
    openActivities: number;
    openDeals: number;
    draftQuotes: number;
    activeCampaigns: number;
    pendingReviews: number;
    overdueInvoices: number;
    pendingLeaves: number;
    openTickets: number;
    knowledgeDocs: number;
    calendarDueCount?: number;
  };
  studioTheme: StudioThemeId;
  onChangeTheme: (theme: StudioThemeId) => void;
  mrrGoal: number;
  onChangeMrrGoal: (nextGoal: number) => void;
  activeRole?: WorkspaceRoleType;
  allowedSections?: Set<NavSection>;
  canOpenAdmin?: boolean;
  onOpenApp: (section: NavSection) => void;
}

const THEME_OPTIONS: { id: StudioThemeId; label: string; swatch: string }[] = [
  { id: 'pop', label: 'Pop Studio', swatch: 'bg-[#7C3AED]' },
  { id: 'acid', label: 'Acid Ink', swatch: 'bg-[#0F766E]' },
  { id: 'sunset', label: 'Sunset', swatch: 'bg-[#E11D48]' },
];

export const OdooHomeView: React.FC<OdooHomeViewProps> = ({
  agencyName,
  currency,
  summary,
  counts,
  studioTheme,
  onChangeTheme,
  mrrGoal,
  onChangeMrrGoal,
  activeRole = 'owner',
  allowedSections,
  canOpenAdmin = false,
  onOpenApp,
}) => {
  const [query, setQuery] = useState('');
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState(String(mrrGoal));

  const apps: AppTile[] = useMemo(
    () => [
      {
        id: 'copilot',
        label: 'AI Copilot',
        subtitle: 'Proposals, Reports & Briefs',
        icon: Sparkles,
        iconBoxClass: 'bg-gradient-to-br from-[#7C3AED] to-[#FF5C35] text-[#D7FF40]',
      },
      {
        id: 'calendar',
        label: 'Calendar',
        subtitle: 'Events, Posts & Work',
        icon: CalendarDays,
        iconBoxClass: 'bg-[#FF5C35] text-white',
        badgeCount: counts.calendarDueCount,
      },
      {
        id: 'discuss',
        label: 'Discuss',
        subtitle: 'Channels & Chatter',
        icon: MessageSquare,
        iconBoxClass: 'bg-[#F97316] text-white',
        badgeCount: counts.openActivities,
      },
      {
        id: 'overview',
        label: 'Dashboards',
        subtitle: 'Executive BI & KPIs',
        icon: BarChart3,
        iconBoxClass: 'bg-[#7C3AED] text-white',
      },
      {
        id: 'crm',
        label: 'CRM',
        subtitle: 'Drag & Drop Pipeline',
        icon: Briefcase,
        iconBoxClass: 'bg-[#C8FF2E] text-[#14121E]',
        badgeCount: counts.openDeals,
      },
      {
        id: 'sales',
        label: 'Sales',
        subtitle: 'Quotes & Proposals',
        icon: FileSpreadsheet,
        iconBoxClass: 'bg-[#2563EB] text-white',
        badgeCount: counts.draftQuotes,
      },
      {
        id: 'campaigns',
        label: 'Marketing',
        subtitle: 'Media, UTMs & Ads',
        icon: Megaphone,
        iconBoxClass: 'bg-[#F59E0B] text-[#14121E]',
        badgeCount: counts.activeCampaigns,
      },
      {
        id: 'deliverables',
        label: 'Projects',
        subtitle: 'Kanban, Gantt & .ics',
        icon: KanbanSquare,
        iconBoxClass: 'bg-[#0D9488] text-white',
        badgeCount: counts.pendingReviews,
      },
      {
        id: 'time',
        label: 'Timesheets',
        subtitle: 'Live Timer & Logs',
        icon: Clock,
        iconBoxClass: 'bg-[#0284C7] text-white',
      },
      {
        id: 'finance',
        label: 'Accounting',
        subtitle: 'Forecast, P&L & Billing',
        icon: Receipt,
        iconBoxClass: 'bg-[#9333EA] text-white',
        badgeCount: counts.overdueInvoices,
      },
      {
        id: 'hr',
        label: 'Employees',
        subtitle: 'Roles, Roster & Leave',
        icon: Users,
        iconBoxClass: 'bg-[#10B981] text-[#14121E]',
        badgeCount: counts.pendingLeaves,
      },
      {
        id: 'helpdesk',
        label: 'Helpdesk',
        subtitle: 'Revisions & SLA',
        icon: LifeBuoy,
        iconBoxClass: 'bg-[#E11D48] text-white',
        badgeCount: counts.openTickets,
      },
      {
        id: 'knowledge',
        label: 'Knowledge',
        subtitle: 'Agency SOPs & Wiki',
        icon: BookOpen,
        iconBoxClass: 'bg-[#FDE047] text-[#14121E]',
        badgeCount: counts.knowledgeDocs,
      },
      {
        id: 'portal',
        label: 'Client Portal',
        subtitle: 'Shareable Reports',
        icon: Globe,
        iconBoxClass: 'bg-[#4F46E5] text-white',
      },
      {
        id: 'settings',
        label: 'Settings',
        subtitle: 'PWA, Calendar & Quota',
        icon: Settings,
        iconBoxClass: 'bg-[#14121E] text-white',
      },
      ...(canOpenAdmin
        ? [
            {
              id: 'admin' as NavSection,
              label: 'Admin Panel',
              subtitle: 'Sections, Security & Audit',
              icon: ShieldCheck,
              iconBoxClass: 'bg-[#14121E] text-[#D7FF40]',
            },
          ]
        : []),
    ],
    [counts, canOpenAdmin],
  );

  const visibleApps = useMemo(() => {
    if (allowedSections) {
      return apps.filter((a) => allowedSections.has(a.id));
    }
    if (activeRole === 'client_viewer') {
      return apps.filter((a) => a.id === 'portal' || a.id === 'helpdesk');
    }
    return apps;
  }, [apps, activeRole, allowedSections]);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return visibleApps;
    return visibleApps.filter(
      (a) => a.label.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q),
    );
  }, [visibleApps, query]);

  const goalPct = mrrGoal > 0 ? Math.min(100, Math.round((summary.activeRetainerMRR / mrrGoal) * 100)) : 0;

  const commitGoal = () => {
    const parsed = Number(goalDraft);
    if (Number.isFinite(parsed) && parsed > 0) {
      onChangeMrrGoal(Math.round(parsed));
    } else {
      setGoalDraft(String(mrrGoal));
    }
    setEditingGoal(false);
  };

  return (
    <div className="min-h-[calc(100vh-56px)] studio-grid-bg px-3 pt-4 pb-24 sm:px-8 sm:py-8 md:pb-12">
      <div className="mx-auto max-w-6xl space-y-5 sm:space-y-6">
        {/* Funky Editorial Agency Studio Masthead */}
        <section className="studio-card overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left Identity + Monthly MRR Goal */}
            <div className="p-4 sm:p-7 lg:col-span-7 flex flex-col justify-between gap-4 sm:gap-5 border-b-2 lg:border-b-0 lg:border-r-2 border-[#14121E] bg-white">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3.5">
                  <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-2xl border-2 border-[#14121E] bg-[#14121E] p-2 shadow-[3px_3px_0_#D7FF40] flex items-center justify-center shrink-0">
                    <img
                      src={DESI_MUCHADS_LOGO}
                      alt="Desi Muchads Logo"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div>
                    <div className="inline-flex items-center gap-1.5 rounded-md border-2 border-[#14121E] bg-[var(--studio-pop)] px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#14121E]">
                      <Sparkles className="h-3.5 w-3.5" />
                      Creative Agency OS · {currency}
                    </div>
                    <h1 className="mt-2 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#14121E]">
                      {agencyName}
                    </h1>
                    <p className="mt-1 text-sm text-[#58546B]">
                      {visibleApps.length} connected studio apps · Firebase Live Sync. Press{' '}
                      <kbd className="rounded border-2 border-[#14121E] bg-[var(--studio-canvas)] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#14121E]">
                        Ctrl+K
                      </kbd>{' '}
                      to jump anywhere.
                    </p>
                  </div>
                </div>

                {/* Live Studio Palette Switcher */}
                <div
                  className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[var(--studio-canvas)] p-1"
                  role="group"
                  aria-label="Studio color palette"
                >
                  <Palette className="ml-1.5 mr-1 h-3.5 w-3.5 text-[#58546B]" />
                  {THEME_OPTIONS.map((opt) => {
                    const active = studioTheme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeTheme(opt.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition whitespace-nowrap ${
                          active
                            ? 'bg-[#14121E] text-white'
                            : 'text-[#14121E] hover:bg-white'
                        }`}
                      >
                        <span className={`h-2.5 w-2.5 rounded-full border border-white/60 ${opt.swatch}`} />
                        <span className="hidden sm:inline">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Editable Monthly Revenue Goal Bar */}
              <div className="rounded-xl border-2 border-[#14121E] bg-[var(--studio-soft)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                    <Target className="h-4 w-4 text-[var(--studio-accent)]" />
                    Monthly MRR Goal
                  </div>
                  <div className="flex items-center gap-2">
                    {editingGoal ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="1000"
                          step="1000"
                          value={goalDraft}
                          onChange={(e) => setGoalDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitGoal();
                          }}
                          aria-label="Monthly MRR Target"
                          className="w-28 rounded-lg border-2 border-[#14121E] bg-white px-2 py-0.5 font-mono text-xs font-bold text-[#14121E]"
                        />
                        <button
                          type="button"
                          onClick={commitGoal}
                          aria-label="Save MRR Goal"
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md border-2 border-[#14121E] bg-[var(--studio-pop)] text-[#14121E]"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setGoalDraft(String(mrrGoal));
                          setEditingGoal(true);
                        }}
                        className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[#14121E] hover:underline tabular-nums"
                      >
                        {formatCurrency(summary.activeRetainerMRR, currency)} /{' '}
                        {formatCurrency(mrrGoal, currency)}
                        <Pencil className="h-3 w-3 text-[#58546B]" />
                      </button>
                    )}
                    <span className="rounded-md border-2 border-[#14121E] bg-[var(--studio-pop)] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-[#14121E]">
                      {goalPct}%
                    </span>
                  </div>
                </div>
                <div className="mt-2.5 h-3.5 w-full overflow-hidden rounded-full border-2 border-[#14121E] bg-white">
                  <div
                    className="h-full bg-[var(--studio-accent)] transition-all duration-300"
                    style={{ width: `${goalPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Right Live KPI Matrix */}
            <div className="lg:col-span-5 grid grid-cols-2 bg-[var(--studio-canvas)]">
              <button
                type="button"
                onClick={() => onOpenApp('crm')}
                className="group p-3.5 sm:p-5 text-left border-b-2 border-r-2 border-[#14121E] hover:bg-white transition"
              >
                <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#58546B]">
                  Active MRR
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition" />
                </div>
                <div className="mt-1.5 sm:mt-2 font-mono text-lg sm:text-2xl font-bold tabular-nums text-[#14121E]">
                  {formatCurrency(summary.activeRetainerMRR, currency)}
                </div>
                <div className="mt-0.5 sm:mt-1 text-[11px] sm:text-xs font-medium text-[#58546B]">
                  {summary.activeClientCount} retainer accounts
                </div>
              </button>

              <button
                type="button"
                onClick={() => onOpenApp('campaigns')}
                className="group p-3.5 sm:p-5 text-left border-b-2 border-[#14121E] hover:bg-white transition"
              >
                <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#58546B]">
                  Blended ROAS
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition" />
                </div>
                <div className="mt-1.5 sm:mt-2 font-mono text-lg sm:text-2xl font-bold tabular-nums text-[var(--studio-teal)]">
                  {summary.blendedROAS.toFixed(2)}x
                </div>
                <div className="mt-0.5 sm:mt-1 text-[11px] sm:text-xs font-medium text-[#58546B]">
                  {counts.activeCampaigns} live campaigns
                </div>
              </button>

              <button
                type="button"
                onClick={() => onOpenApp('overview')}
                className="group p-3.5 sm:p-5 text-left border-r-2 border-[#14121E] hover:bg-white transition"
              >
                <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#58546B]">
                  Gross Margin
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition" />
                </div>
                <div className="mt-1.5 sm:mt-2 font-mono text-lg sm:text-2xl font-bold tabular-nums text-[var(--studio-accent)]">
                  {activeRole === 'creative_media'
                    ? 'Restricted'
                    : `${summary.agencyGrossMarginPct.toFixed(1)}%`}
                </div>
                <div className="mt-0.5 sm:mt-1 text-[11px] sm:text-xs font-medium text-[#58546B]">
                  {summary.avgTeamUtilizationPct.toFixed(0)}% utilization
                </div>
              </button>

              <button
                type="button"
                onClick={() => onOpenApp('finance')}
                className="group p-3.5 sm:p-5 text-left hover:bg-white transition"
              >
                <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#58546B]">
                  Receivables
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition" />
                </div>
                <div className="mt-1.5 sm:mt-2 font-mono text-lg sm:text-2xl font-bold tabular-nums text-[#14121E]">
                  {formatCurrency(summary.outstandingReceivables, currency)}
                </div>
                <div className="mt-0.5 sm:mt-1 text-[11px] sm:text-xs font-medium text-[#58546B]">
                  {counts.overdueInvoices > 0 ? `${counts.overdueInvoices} overdue` : 'All current'}
                </div>
              </button>
            </div>
          </div>
        </section>

        {/* Quick-Launch Bar + App Filter */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-nowrap sm:flex-wrap items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
            <span className="inline-flex items-center gap-1 text-xs font-extrabold uppercase tracking-wider text-[#58546B] mr-1 shrink-0">
              <Zap className="h-3.5 w-3.5 text-[var(--studio-coral)]" />
              Jump:
            </span>
            {(!allowedSections || allowedSections.has('copilot')) && (
              <button
                type="button"
                onClick={() => onOpenApp('copilot')}
                className="studio-btn-primary px-3 py-1.5 text-xs shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#D7FF40]" />
                AI Copilot
              </button>
            )}
            {(!allowedSections || allowedSections.has('calendar')) && (
              <button
                type="button"
                onClick={() => onOpenApp('calendar')}
                className="studio-btn-pop px-3 py-1.5 text-xs shrink-0"
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Calendar
              </button>
            )}
            {(!allowedSections || allowedSections.has('overview')) && (
              <button
                type="button"
                onClick={() => onOpenApp('overview')}
                className="studio-btn-pop px-3 py-1.5 text-xs shrink-0"
              >
                Executive BI
              </button>
            )}
            {(!allowedSections || allowedSections.has('crm')) && (
              <button
                type="button"
                onClick={() => onOpenApp('crm')}
                className="studio-btn-outline px-3 py-1.5 text-xs shrink-0"
              >
                Pipeline Board
              </button>
            )}
            {(!allowedSections || allowedSections.has('sales')) && (
              <button
                type="button"
                onClick={() => onOpenApp('sales')}
                className="studio-btn-outline px-3 py-1.5 text-xs shrink-0"
              >
                Proposals &amp; Quotes
              </button>
            )}
            {(!allowedSections || allowedSections.has('time')) && (
              <button
                type="button"
                onClick={() => onOpenApp('time')}
                className="studio-btn-outline px-3 py-1.5 text-xs shrink-0"
              >
                Live Timer
              </button>
            )}
            {(!allowedSections || allowedSections.has('portal')) && (
              <button
                type="button"
                onClick={() => onOpenApp('portal')}
                className="studio-btn-outline px-3 py-1.5 text-xs shrink-0"
              >
                Client Portal
              </button>
            )}
            {canOpenAdmin && (
              <button
                type="button"
                onClick={() => onOpenApp('admin')}
                className="studio-btn-outline px-3 py-1.5 text-xs shrink-0"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#6D3BFF]" />
                Admin Panel
              </button>
            )}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#58546B]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Filter ${visibleApps.length} studio apps...`}
              aria-label="Filter applications"
              className="studio-input !pl-10 !py-2"
            />
          </div>
        </div>

        {/* Funky Tactile App Studio Grid */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredApps.map((app) => {
            const Icon = app.icon;
            return (
              <button
                key={app.id}
                type="button"
                onClick={() => onOpenApp(app.id)}
                className="group relative flex flex-col items-start rounded-2xl border-2 border-[#14121E] bg-white p-3.5 sm:p-4 text-left shadow-[3px_3px_0_#14121E] sm:shadow-[4px_4px_0_#14121E] transition-all duration-150 hover:-translate-x-0.5 hover:-translate-y-1 hover:bg-[var(--studio-soft)] hover:shadow-[6px_6px_0_#14121E] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none focus:outline-none focus:ring-2 focus:ring-[var(--studio-accent)]"
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <div
                    className={`flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-xl border-2 border-[#14121E] shadow-[2px_2px_0_#14121E] transition-transform duration-150 group-hover:rotate-[-4deg] ${app.iconBoxClass}`}
                  >
                    <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
                  </div>
                  {typeof app.badgeCount === 'number' && app.badgeCount > 0 && (
                    <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border-2 border-[#14121E] bg-[var(--studio-pop)] px-1.5 font-mono text-xs font-extrabold tabular-nums text-[#14121E]">
                      {app.badgeCount}
                    </span>
                  )}
                </div>
                <span className="mt-3 font-display text-sm sm:text-base font-extrabold tracking-tight text-[#14121E]">
                  {app.label}
                </span>
                <span className="mt-0.5 text-[11px] sm:text-xs font-medium text-[#58546B] line-clamp-1">
                  {app.subtitle}
                </span>
              </button>
            );
          })}
        </div>

        {filteredApps.length === 0 && (
          <div className="studio-card p-10 text-center text-sm font-medium text-[#58546B]">
            No studio apps match &ldquo;{query}&rdquo;.
          </div>
        )}
      </div>
    </div>
  );
};
