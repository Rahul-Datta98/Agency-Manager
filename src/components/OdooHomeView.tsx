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
  Pencil,
  PhoneCall,
  Radio,
  Receipt,
  Repeat,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Table2,
  Target,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import type {
  ChatterLog,
  CurrencyCode,
  NavSection,
  OwnerNote,
  OwnerPhoneTarget,
  OwnerPushDispatchLog,
  WorkspaceRoleType,
} from '../types/erp';
import type {
  AppNotificationPermissionState,
  DispatchPushStatusInfo,
} from '../utils/ownerPushNotifications';
import type { AgencySummaryKPIs } from '../utils/erpCalculations';
import { formatCurrency } from '../utils/erpCalculations';
import {
  filterActivityLogsByScope,
  formatRelativeActivityTime,
  mapRecordTypeToNav,
} from '../utils/liveActivity';
import type { CloudSyncState } from '../utils/workspaceSync';
import { DESI_MUCHADS_LOGO } from './LoginView';
import { OwnerUrgentNotesPanel } from './OwnerUrgentNotesPanel';

export type StudioThemeId = 'pop' | 'acid' | 'sunset';
type AppCategory = 'all' | 'growth' | 'delivery' | 'finance_ops';

interface AppTile {
  id: NavSection;
  label: string;
  subtitle: string;
  category: Exclude<AppCategory, 'all'>;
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
    leadSheetCount?: number;
    leadFollowUpsDue?: number;
    followUpRemindersDue?: number;
    draftQuotes: number;
    activeCampaigns: number;
    pendingReviews: number;
    overdueInvoices: number;
    recurringDueCount?: number;
    pendingLeaves: number;
    openTickets: number;
    knowledgeDocs: number;
    calendarDueCount?: number;
  };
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
  syncState?: CloudSyncState;
  mrrGoal: number;
  onChangeMrrGoal: (nextGoal: number) => void;
  activeRole?: WorkspaceRoleType;
  allowedSections?: Set<NavSection>;
  canOpenAdmin?: boolean;
  onOpenApp: (section: NavSection) => void;
  onOpenCrmTab?: (subTab: 'pipeline' | 'clients' | 'sheet' | 'reminders') => void;
  onOpenAutomations?: () => void;
  onJumpToRecord?: (recordType: string) => void;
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

const CATEGORY_TABS: { id: AppCategory; label: string }[] = [
  { id: 'all', label: 'All Apps' },
  { id: 'growth', label: 'Growth & CRM' },
  { id: 'delivery', label: 'Delivery & Studio' },
  { id: 'finance_ops', label: 'Finance & Ops' },
];

export const OdooHomeView: React.FC<OdooHomeViewProps> = ({
  agencyName,
  currency,
  summary,
  counts,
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
  syncState = 'local_only',
  mrrGoal,
  onChangeMrrGoal,
  activeRole = 'owner',
  allowedSections,
  canOpenAdmin = false,
  onOpenApp,
  onOpenCrmTab,
  onOpenAutomations,
  onJumpToRecord,
  onCreateOwnerNote,
  onUpdateOwnerNote,
  onReplyOwnerNote,
  onDeleteOwnerNote,
  onCreateOwnerPhoneTarget,
  onUpdateOwnerPhoneTarget,
  onDeleteOwnerPhoneTarget,
  onEnableOwnerAppPush,
  onSendOwnerTestPush,
}) => {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<AppCategory>('all');
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState(String(mrrGoal));

  const latestLiveChanges = useMemo(
    () => filterActivityLogsByScope(chatterLogs, 'all', 3),
    [chatterLogs],
  );

  const crmTotalBadge = counts.openDeals + (counts.leadSheetCount ?? 0);
  const financeAlertBadge = counts.overdueInvoices + (counts.recurringDueCount ?? 0);

  const apps: AppTile[] = useMemo(
    () => [
      {
        id: 'copilot',
        label: 'AI Copilot',
        subtitle: 'Proposals, Reports & Briefs',
        category: 'growth',
        icon: Sparkles,
        iconBoxClass: 'bg-gradient-to-br from-[#7C3AED] to-[#FF5C35] text-[#D7FF40]',
      },
      {
        id: 'calendar',
        label: 'Calendar',
        subtitle: 'Events, Posts & Work',
        category: 'delivery',
        icon: CalendarDays,
        iconBoxClass: 'bg-[#FF5C35] text-white',
        badgeCount: counts.calendarDueCount,
      },
      {
        id: 'crm',
        label: 'CRM',
        subtitle: 'Pipeline, Datasheet & Calls',
        category: 'growth',
        icon: Briefcase,
        iconBoxClass: 'bg-[#C8FF2E] text-[#14121E]',
        badgeCount: crmTotalBadge,
      },
      {
        id: 'overview',
        label: 'Dashboards',
        subtitle: 'Executive BI & KPIs',
        category: 'finance_ops',
        icon: BarChart3,
        iconBoxClass: 'bg-[#7C3AED] text-white',
      },
      {
        id: 'sales',
        label: 'Sales',
        subtitle: 'Quotes & Proposals',
        category: 'growth',
        icon: FileSpreadsheet,
        iconBoxClass: 'bg-[#2563EB] text-white',
        badgeCount: counts.draftQuotes,
      },
      {
        id: 'campaigns',
        label: 'Marketing',
        subtitle: 'Media, UTMs & Ads',
        category: 'growth',
        icon: Megaphone,
        iconBoxClass: 'bg-[#F59E0B] text-[#14121E]',
        badgeCount: counts.activeCampaigns,
      },
      {
        id: 'deliverables',
        label: 'Projects',
        subtitle: 'Kanban, Gantt & .ics',
        category: 'delivery',
        icon: KanbanSquare,
        iconBoxClass: 'bg-[#0D9488] text-white',
        badgeCount: counts.pendingReviews,
      },
      {
        id: 'finance',
        label: 'Accounting',
        subtitle: 'INR Billing, P&L & Recurring',
        category: 'finance_ops',
        icon: Receipt,
        iconBoxClass: 'bg-[#9333EA] text-white',
        badgeCount: financeAlertBadge,
      },
      {
        id: 'discuss',
        label: 'Discuss',
        subtitle: 'Channels & Chatter',
        category: 'delivery',
        icon: MessageSquare,
        iconBoxClass: 'bg-[#F97316] text-white',
        badgeCount: counts.openActivities,
      },
      {
        id: 'time',
        label: 'Timesheets',
        subtitle: 'Live Timer & Logs',
        category: 'delivery',
        icon: Clock,
        iconBoxClass: 'bg-[#0284C7] text-white',
      },
      {
        id: 'hr',
        label: 'Employees',
        subtitle: 'Roles, Roster & Leave',
        category: 'finance_ops',
        icon: Users,
        iconBoxClass: 'bg-[#10B981] text-[#14121E]',
        badgeCount: counts.pendingLeaves,
      },
      {
        id: 'helpdesk',
        label: 'Helpdesk',
        subtitle: 'Revisions & SLA',
        category: 'delivery',
        icon: LifeBuoy,
        iconBoxClass: 'bg-[#E11D48] text-white',
        badgeCount: counts.openTickets,
      },
      {
        id: 'knowledge',
        label: 'Knowledge',
        subtitle: 'Agency SOPs & Wiki',
        category: 'delivery',
        icon: BookOpen,
        iconBoxClass: 'bg-[#FDE047] text-[#14121E]',
        badgeCount: counts.knowledgeDocs,
      },
      {
        id: 'portal',
        label: 'Client Portal',
        subtitle: 'Shareable Reports',
        category: 'growth',
        icon: Globe,
        iconBoxClass: 'bg-[#4F46E5] text-white',
      },
      {
        id: 'settings',
        label: 'Settings',
        subtitle: 'Backup, PWA & Sync',
        category: 'finance_ops',
        icon: Settings,
        iconBoxClass: 'bg-[#14121E] text-white',
      },
      ...(canOpenAdmin
        ? [
            {
              id: 'admin' as NavSection,
              label: 'Admin Panel',
              subtitle: 'Sections, Security & Audit',
              category: 'finance_ops' as const,
              icon: ShieldCheck,
              iconBoxClass: 'bg-[#14121E] text-[#D7FF40]',
            },
          ]
        : []),
    ],
    [counts, canOpenAdmin, crmTotalBadge, financeAlertBadge],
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
    return visibleApps.filter((a) => {
      if (activeCategory !== 'all' && a.category !== activeCategory) return false;
      if (!q) return true;
      return a.label.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q);
    });
  }, [visibleApps, query, activeCategory]);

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

  const canSee = (sec: NavSection) => !allowedSections || allowedSections.has(sec);

  const dailyFocusItems = [
    canSee('calendar') && {
      key: 'cal',
      label: 'Schedule',
      value: counts.calendarDueCount ?? 0,
      hint: (counts.calendarDueCount ?? 0) > 0 ? 'Due today' : 'All clear',
      icon: CalendarDays,
      accent: 'text-[#FF5C35]',
      onClick: () => onOpenApp('calendar'),
    },
    canSee('crm') && {
      key: 'reminders',
      label: 'Follow-Ups',
      value: (counts.followUpRemindersDue ?? 0) + (counts.leadFollowUpsDue ?? 0),
      hint:
        (counts.followUpRemindersDue ?? 0) > 0
          ? 'Call reminders due'
          : `${counts.leadSheetCount ?? 0} in datasheet`,
      icon: PhoneCall,
      accent: 'text-[#7C3AED]',
      onClick: () => (onOpenCrmTab ? onOpenCrmTab('reminders') : onOpenApp('crm')),
    },
    canSee('finance') && {
      key: 'recurring',
      label: 'Recurring',
      value: counts.recurringDueCount ?? 0,
      hint: (counts.recurringDueCount ?? 0) > 0 ? 'Ready to post' : 'Up to date',
      icon: Repeat,
      accent: 'text-[#0D9488]',
      onClick: () => onOpenApp('finance'),
    },
    canSee('deliverables') && {
      key: 'reviews',
      label: 'Reviews',
      value: counts.pendingReviews,
      hint: counts.pendingReviews > 0 ? 'Pending sign-off' : 'All clear',
      icon: KanbanSquare,
      accent: 'text-[#2563EB]',
      onClick: () => onOpenApp('deliverables'),
    },
  ].filter(Boolean) as {
    key: string;
    label: string;
    value: number;
    hint: string;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
    onClick: () => void;
  }[];

  return (
    <div className="min-h-[calc(100vh-56px)] studio-grid-bg px-3 pt-4 pb-24 sm:px-8 sm:py-7 md:pb-12">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Editorial Agency Studio Masthead */}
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
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.12em] text-[var(--studio-accent)]">
                      <Sparkles className="h-3.5 w-3.5" />
                      Creative Agency OS · {currency} · Firebase Live
                    </div>
                    <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#14121E]">
                      {agencyName}
                    </h1>
                    <p className="mt-1 text-xs sm:text-sm text-[#58546B]">
                      {visibleApps.length} connected studio apps.{' '}
                      <span className="hidden sm:inline">
                        Press{' '}
                        <kbd className="rounded border border-[#14121E] bg-[var(--studio-canvas)] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#14121E]">
                          Ctrl+K
                        </kbd>{' '}
                        to search records &amp; jump anywhere.
                      </span>
                      <span className="sm:hidden">Tap search above to jump anywhere.</span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Editable Monthly Revenue Goal Bar */}
              <div className="rounded-xl border-2 border-[#14121E] bg-[var(--studio-soft)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                    <Target className="h-4 w-4 text-[var(--studio-accent)]" />
                    Monthly MRR Goal
                  </div>
                  <div className="flex items-center gap-2.5">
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
                    <span className="font-mono text-xs font-extrabold tabular-nums text-[var(--studio-accent)]">
                      {goalPct}%
                    </span>
                  </div>
                </div>
                <div className="mt-2.5 h-3 w-full overflow-hidden rounded-full border-2 border-[#14121E] bg-white">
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

        {/* Today's Studio Action Brief */}
        {dailyFocusItems.length > 0 && (
          <section aria-label="Today's agency priorities" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {dailyFocusItems.map((item) => {
              const Icon = item.icon;
              const hasAttention = item.value > 0;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={item.onClick}
                  className="group studio-card-sm p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:bg-[var(--studio-soft)] flex flex-col justify-between gap-1.5"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#58546B] min-w-0">
                      <Icon className={`h-3.5 w-3.5 shrink-0 ${item.accent}`} />
                      <span className="truncate">{item.label}</span>
                    </div>
                    <ArrowUpRight className="h-3.5 w-3.5 text-[#58546B] group-hover:text-[#14121E] shrink-0 transition" />
                  </div>
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span
                      className={`font-mono text-xl font-extrabold tabular-nums shrink-0 ${
                        hasAttention ? 'text-[#14121E]' : 'text-[#58546B]'
                      }`}
                    >
                      {item.value}
                    </span>
                    <span className="text-[11px] font-medium text-[#58546B] truncate">
                      {item.hint}
                    </span>
                  </div>
                </button>
              );
            })}
          </section>
        )}

        {/* Owner Urgent Discussions & Important Notes Board */}
        {isOwnerView &&
          onCreateOwnerNote &&
          onUpdateOwnerNote &&
          onReplyOwnerNote &&
          onDeleteOwnerNote && (
            <OwnerUrgentNotesPanel
              ownerId={ownerId}
              notes={ownerNotes}
              phoneTargets={ownerPhoneTargets}
              pushLogs={ownerPushLogs}
              appPushPermission={appPushPermission}
              providerStatus={ownerPushProviderStatus}
              currentOwnerName={currentOwnerName}
              ownerCandidates={ownerCandidates}
              syncState={syncState}
              compact
              onCreateNote={onCreateOwnerNote}
              onUpdateNote={onUpdateOwnerNote}
              onReplyNote={onReplyOwnerNote}
              onDeleteNote={onDeleteOwnerNote}
              onCreatePhoneTarget={onCreateOwnerPhoneTarget}
              onUpdatePhoneTarget={onUpdateOwnerPhoneTarget}
              onDeletePhoneTarget={onDeleteOwnerPhoneTarget}
              onEnableAppPush={onEnableOwnerAppPush}
              onSendTestPush={onSendOwnerTestPush}
            />
          )}

        {/* Live Team Updates Strip (instant cross-device visibility on Home) */}
        <section
          aria-label="Live team updates"
          className="studio-card-sm overflow-hidden bg-white"
        >
          <div className="px-4 py-2.5 bg-[#14121E] text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${
                  syncState === 'live'
                    ? 'bg-[#34D399] animate-pulse'
                    : syncState === 'saving' || syncState === 'connecting'
                      ? 'bg-[#D7FF40] animate-pulse'
                      : 'bg-amber-400'
                }`}
              />
              <Radio className="w-3.5 h-3.5 text-[#D7FF40] shrink-0" />
              <span className="font-display text-xs font-extrabold uppercase tracking-wider truncate">
                Live Team Updates
              </span>
              <span className="hidden sm:inline text-[11px] text-white/70 truncate">
                · Instant sync across Owner &amp; Member dashboards
              </span>
            </div>
            {canSee('overview') && (
              <button
                type="button"
                onClick={() => onOpenApp('overview')}
                className="text-[11px] font-extrabold text-[#D7FF40] hover:underline whitespace-nowrap shrink-0 inline-flex items-center gap-1"
              >
                Full Live Feed
                <ArrowUpRight className="w-3 h-3" />
              </button>
            )}
          </div>

          {latestLiveChanges.length === 0 ? (
            <div className="px-4 py-3 text-xs font-medium text-[#58546B]">
              Any client, deal, lead, invoice, or calendar change made from any signed-in email on Mobile or PC will appear here live.
            </div>
          ) : (
            <div className="divide-y divide-[#14121E]/10">
              {latestLiveChanges.map((log) => {
                const target = mapRecordTypeToNav(log.recordType);
                return (
                  <button
                    key={log.id}
                    type="button"
                    onClick={() => {
                      if (onJumpToRecord) {
                        onJumpToRecord(log.recordType);
                      } else if (target.nav === 'crm' && target.crmSubTab && onOpenCrmTab) {
                        onOpenCrmTab(target.crmSubTab);
                      } else {
                        onOpenApp(target.nav);
                      }
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-[#FFFBF4] transition flex items-start sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded border border-[#14121E] bg-[var(--studio-pop)] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#14121E]">
                          {target.label}
                        </span>
                        <span className="font-bold text-[#14121E] truncate">{log.author}</span>
                        <span className="font-mono text-[#58546B]">
                          · {formatRelativeActivityTime(log.updatedAtMs)}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-[#14121E] mt-0.5 line-clamp-1">
                        {log.message}
                      </p>
                    </div>
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#58546B] shrink-0 mt-0.5 sm:mt-0" />
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Quick-Launch Shortcuts */}
        <div className="flex flex-nowrap sm:flex-wrap items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
          <span className="inline-flex items-center gap-1 text-xs font-extrabold uppercase tracking-wider text-[#58546B] mr-1 shrink-0">
            <Zap className="h-3.5 w-3.5 text-[var(--studio-coral)]" />
            Quick Launch:
          </span>
          {canSee('copilot') && (
            <button
              type="button"
              onClick={() => onOpenApp('copilot')}
              className="studio-btn-primary px-3 py-1.5 text-xs shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#D7FF40]" />
              AI Copilot
            </button>
          )}
          {canSee('crm') && (
            <button
              type="button"
              onClick={() => (onOpenCrmTab ? onOpenCrmTab('sheet') : onOpenApp('crm'))}
              className="studio-btn-pop px-3 py-1.5 text-xs shrink-0"
            >
              <Table2 className="h-3.5 w-3.5" />
              Lead Datasheet
            </button>
          )}
          {canSee('crm') && (
            <button
              type="button"
              onClick={() => (onOpenCrmTab ? onOpenCrmTab('reminders') : onOpenApp('crm'))}
              className="studio-btn-outline px-3 py-1.5 text-xs shrink-0"
            >
              <PhoneCall className="h-3.5 w-3.5 text-[#FF5C35]" />
              Call Reminders
            </button>
          )}
          {canSee('hr') && (
            <button
              type="button"
              onClick={() => onOpenApp('hr')}
              className="studio-btn-outline px-3 py-1.5 text-xs shrink-0"
            >
              <Trophy className="h-3.5 w-3.5 text-[#7C3AED]" />
              Sales Competition
            </button>
          )}
          {canSee('calendar') && (
            <button
              type="button"
              onClick={() => onOpenApp('calendar')}
              className="studio-btn-outline px-3 py-1.5 text-xs shrink-0"
            >
              <CalendarDays className="h-3.5 w-3.5 text-[#7C3AED]" />
              Calendar
            </button>
          )}
          {canSee('overview') && (
            <button
              type="button"
              onClick={() => onOpenApp('overview')}
              className="studio-btn-outline px-3 py-1.5 text-xs shrink-0"
            >
              Executive BI
            </button>
          )}
          {canSee('finance') && (
            <button
              type="button"
              onClick={() => onOpenApp('finance')}
              className="studio-btn-outline px-3 py-1.5 text-xs shrink-0"
            >
              INR Accounting
            </button>
          )}
          {canOpenAdmin && onOpenAutomations && (
            <button
              type="button"
              onClick={onOpenAutomations}
              className="studio-btn-outline px-3 py-1.5 text-xs shrink-0 !bg-[#EDE9FE] !text-[#4C1D95]"
            >
              <Zap className="h-3.5 w-3.5 text-[#6D28D9]" />
              Automations (8)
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

        {/* Category Filter Tabs + Search */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div
            role="tablist"
            aria-label="Filter studio apps by category"
            className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-white p-1 overflow-x-auto no-scrollbar max-w-full"
          >
            {CATEGORY_TABS.map((tab) => {
              const active = activeCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveCategory(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition whitespace-nowrap ${
                    active
                      ? 'bg-[#14121E] text-[#D7FF40]'
                      : 'text-[#14121E] hover:bg-[var(--studio-canvas)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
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

        {/* Tactile App Studio Grid */}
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
          <div className="studio-card p-10 text-center space-y-2">
            <p className="text-sm font-bold text-[#14121E]">
              No studio apps match &ldquo;{query}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setActiveCategory('all');
              }}
              className="studio-btn-outline px-3 py-1.5 text-xs"
            >
              Show All Apps
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
