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
  LayoutGrid,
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
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Table2,
  Target,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type {
  AttendanceLog,
  CalendarEvent,
  ChatterLog,
  ClientVisitStatus,
  CurrencyCode,
  DeliverableTask,
  EmployeeLeadSubmission,
  EmployeeProfile,
  FollowUpReminder,
  HelpdeskTicket,
  Invoice,
  LeadContact,
  LeadContactStatus,
  LeaveRequest,
  LeaveStatus,
  NavSection,
  OwnerNote,
  OwnerPhoneTarget,
  OwnerPushDispatchLog,
  RecurringExpense,
  TaskStatus,
  TeamMember,
  TimeEntry,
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
import type {
  DashboardTabMode,
  DashboardTabOption,
  WorkspaceSwitcherOption,
} from '../utils/workspaceTabs';
import {
  loadPinnedApps,
  loadRecentApps,
  pushRecentApp,
  savePinnedApps,
  saveRecentApps,
  togglePinnedApp,
} from '../utils/studioDrilldown';
import { EmployeeWorkFieldsView } from './EmployeeWorkFieldsView';
import { DESI_MUCHADS_LOGO } from './LoginView';
import { OwnerDailyDigestCard } from './OwnerDailyDigestCard';
import { MorningFocusEodPanel } from './MorningFocusEodPanel';
import { OwnerLeadReviewBox } from './OwnerLeadReviewBox';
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
  canViewImportantNotes?: boolean;
  canManageImportantNotes?: boolean;
  canReplyImportantNotes?: boolean;
  activeDashboardTab?: DashboardTabMode;
  availableDashboardTabs?: DashboardTabOption[];
  onSelectDashboardTab?: (tab: DashboardTabMode) => void;
  workspaceSwitcherOptions?: WorkspaceSwitcherOption[];
  activeWorkspaceOwnerId?: string;
  onSwitchWorkspace?: (targetOwnerId: string) => void;
  viewerEmail?: string | null;
  leadContacts?: LeadContact[];
  followUpReminders?: FollowUpReminder[];
  tasks?: DeliverableTask[];
  calendarEvents?: CalendarEvent[];
  timeEntries?: TimeEntry[];
  attendanceLogs?: AttendanceLog[];
  leaveRequests?: LeaveRequest[];
  teamMembers?: TeamMember[];
  employeeProfiles?: EmployeeProfile[];
  invoices?: Invoice[];
  recurringExpenses?: RecurringExpense[];
  onUpdateLeadStatus?: (id: string, status: LeadContactStatus) => Promise<void> | void;
  onUpdateLeadNotes?: (id: string, notes: string) => Promise<void> | void;
  onUpdateTaskStatus?: (id: string, status: TaskStatus) => Promise<void> | void;
  onCompleteReminder?: (id: string) => Promise<void> | void;
  onUpdateFollowUpReminder?: (id: string, patch: Partial<FollowUpReminder>) => Promise<void>;
  onCreateFollowUpReminder?: (reminder: FollowUpReminder) => Promise<void>;
  onUpdateReminderVisitStatus?: (
    id: string,
    visitStatus: ClientVisitStatus,
  ) => Promise<void> | void;
  onNotify?: (msg: string) => void;
  onClockIn?: (notes: string) => void | Promise<void>;
  onClockOut?: (logId: string, notes: string) => void | Promise<void>;
  onAddLeaveRequest?: (input: Omit<LeaveRequest, 'id' | 'ownerId'>) => void;
  onUpdateLeaveStatus?: (id: string, status: LeaveStatus) => void;
  onDeleteLeaveRequest?: (id: string) => void;
  onDeleteLeadContact?: (id: string) => Promise<void> | void;
  onDeleteTask?: (id: string) => Promise<void> | void;
  onDeleteReminder?: (id: string) => Promise<void> | void;
  onDeleteAttendanceLog?: (id: string) => Promise<void> | void;
  onLogCallClick?: (targetName: string) => void;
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
  tickets?: HelpdeskTicket[];
  onPostEodToDiscuss?: (message: string) => void;
  onEnableOwnerAppPush?: () => Promise<void> | void;
  onSendOwnerTestPush?: () => Promise<void> | void;
  employeeLeadSubmissions?: EmployeeLeadSubmission[];
  onSubmitLeadToOwner?: (submission: EmployeeLeadSubmission) => Promise<void>;
  onResubmitLeadToOwner?: (
    id: string,
    patch: Partial<EmployeeLeadSubmission>,
  ) => Promise<void>;
  onOwnerSendSubmissionToFollowUp?: (
    submission: EmployeeLeadSubmission,
    opts: { followUpDate: string; followUpTime: string; assignedTo: string; ownerNote: string },
  ) => Promise<void>;
  onOwnerSendSubmissionToPipeline?: (
    submission: EmployeeLeadSubmission,
    opts: { expectedCloseDate: string; ownerNote: string },
  ) => Promise<void>;
  onOwnerSendSubmissionToBoth?: (
    submission: EmployeeLeadSubmission,
    opts: {
      followUpDate: string;
      followUpTime: string;
      assignedTo: string;
      expectedCloseDate: string;
      ownerNote: string;
    },
  ) => Promise<void>;
  onOwnerReturnSubmission?: (id: string, ownerNote: string) => Promise<void>;
  onOwnerArchiveSubmission?: (id: string) => Promise<void>;
  onOwnerDeleteSubmission?: (id: string) => Promise<void>;
}

const CATEGORY_TABS: { id: AppCategory; label: string; mobileLabel: string }[] = [
  { id: 'all', label: 'All Apps', mobileLabel: 'All' },
  { id: 'growth', label: 'Growth & CRM', mobileLabel: 'Growth' },
  { id: 'delivery', label: 'Delivery', mobileLabel: 'Delivery' },
  { id: 'finance_ops', label: 'Finance & Ops', mobileLabel: 'Finance' },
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
  canViewImportantNotes,
  canManageImportantNotes,
  canReplyImportantNotes = true,
  activeDashboardTab,
  availableDashboardTabs = [],
  onSelectDashboardTab,
  workspaceSwitcherOptions = [],
  activeWorkspaceOwnerId,
  onSwitchWorkspace,
  viewerEmail = null,
  leadContacts = [],
  followUpReminders = [],
  tasks = [],
  calendarEvents = [],
  timeEntries = [],
  attendanceLogs = [],
  leaveRequests = [],
  teamMembers = [],
  employeeProfiles = [],
  invoices = [],
  recurringExpenses = [],
  tickets = [],
  onPostEodToDiscuss,
  onUpdateLeadStatus,
  onUpdateLeadNotes,
  onUpdateTaskStatus,
  onCompleteReminder,
  onUpdateFollowUpReminder,
  onCreateFollowUpReminder,
  onUpdateReminderVisitStatus,
  onNotify,
  onClockIn,
  onClockOut,
  onAddLeaveRequest,
  onUpdateLeaveStatus,
  onDeleteLeaveRequest,
  onDeleteLeadContact,
  onDeleteTask,
  onDeleteReminder,
  onDeleteAttendanceLog,
  onLogCallClick,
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
  employeeLeadSubmissions = [],
  onSubmitLeadToOwner,
  onResubmitLeadToOwner,
  onOwnerSendSubmissionToFollowUp,
  onOwnerSendSubmissionToPipeline,
  onOwnerSendSubmissionToBoth,
  onOwnerReturnSubmission,
  onOwnerArchiveSubmission,
  onOwnerDeleteSubmission,
}) => {
  const effectiveDashboardTab: DashboardTabMode =
    activeDashboardTab ?? (isOwnerView ? 'personal_owner' : 'employee');
  const showImportantNotes =
    canViewImportantNotes ?? activeRole !== 'client_viewer';
  const allowManageImportantNotes =
    canManageImportantNotes ?? isOwnerView;
  const allowReplyImportantNotes = canReplyImportantNotes ?? showImportantNotes;
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<AppCategory>('all');
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState(String(mrrGoal));
  const [pinnedAppIds, setPinnedAppIds] = useState<NavSection[]>(() =>
    loadPinnedApps(activeRole),
  );
  const [recentAppIds, setRecentAppIds] = useState<NavSection[]>(() =>
    loadRecentApps(activeRole),
  );

  React.useEffect(() => {
    setPinnedAppIds(loadPinnedApps(activeRole));
    setRecentAppIds(loadRecentApps(activeRole));
  }, [activeRole]);

  const handleTogglePin = (appId: NavSection) => {
    setPinnedAppIds((prev) => {
      const next = togglePinnedApp(prev, appId, 6);
      savePinnedApps(activeRole, next);
      return next;
    });
  };

  const handleLaunchApp = (section: NavSection) => {
    setRecentAppIds((prev) => {
      const next = pushRecentApp(prev, section, 4);
      saveRecentApps(activeRole, next);
      return next;
    });
    onOpenApp(section);
  };

  const latestLiveChanges = useMemo(
    () => filterActivityLogsByScope(chatterLogs, 'all', 3),
    [chatterLogs],
  );

  const openOwnerUrgentCount = useMemo(
    () => ownerNotes.filter((n) => n.status === 'open' && n.severity === 'urgent').length,
    [ownerNotes],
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

  const pinnedApps = useMemo(() => {
    const byId = new Map(visibleApps.map((a) => [a.id, a]));
    return pinnedAppIds.map((id) => byId.get(id)).filter((a): a is AppTile => Boolean(a));
  }, [visibleApps, pinnedAppIds]);

  const recentApps = useMemo(() => {
    const byId = new Map(visibleApps.map((a) => [a.id, a]));
    return recentAppIds.map((id) => byId.get(id)).filter((a): a is AppTile => Boolean(a));
  }, [visibleApps, recentAppIds]);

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
          ? 'Calls due'
          : `${counts.leadSheetCount ?? 0} leads`,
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
      hint: counts.pendingReviews > 0 ? 'Pending' : 'All clear',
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

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-[calc(100vh-52px)] studio-grid-bg px-3 pt-3 pb-24 sm:px-6 lg:px-8 sm:py-6 md:pb-12">
      <div className="mx-auto max-w-6xl space-y-4 sm:space-y-5">
        {/* Personal Owner & Employee Tab Bar + Workspace Switcher */}
        {(availableDashboardTabs.length > 0 || workspaceSwitcherOptions.length > 1) && (
          <section
            aria-label="Personal Owner and Employee mode switcher"
            className="rounded-2xl border-2 border-[#14121E] bg-white px-3 py-2.5 sm:px-4 shadow-[3px_3px_0_#14121E] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto no-scrollbar">
              {availableDashboardTabs.length > 0 && (
                <div
                  role="tablist"
                  aria-label="Workspace mode tabs"
                  className={`items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-1 ${
                    availableDashboardTabs.length > 1
                      ? 'grid grid-cols-2 w-full sm:w-auto sm:inline-flex shrink-0'
                      : 'inline-flex w-full sm:w-auto shrink-0'
                  }`}
                >
                  {availableDashboardTabs.map((tab) => {
                    const active = effectiveDashboardTab === tab.id;
                    const interactive =
                      availableDashboardTabs.length > 1 && Boolean(onSelectDashboardTab);
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        disabled={!interactive && active}
                        onClick={() => interactive && onSelectDashboardTab?.(tab.id)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 ${
                          active
                            ? 'bg-[#14121E] text-[#D7FF40]'
                            : 'text-[#14121E] hover:bg-white'
                        }`}
                      >
                        {tab.id === 'personal_owner' ? (
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <Users className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <span className="hidden md:inline text-[11px] font-semibold text-[#58546B] truncate">
                {effectiveDashboardTab === 'personal_owner'
                  ? 'Full executive controls, financials & push dispatch'
                  : 'Required daily fields & live Important Notes'}
              </span>
            </div>

            {workspaceSwitcherOptions.length > 1 && onSwitchWorkspace && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {workspaceSwitcherOptions.map((ws) => {
                  const selected = (activeWorkspaceOwnerId ?? ownerId) === ws.id;
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() => void onSwitchWorkspace(ws.id)}
                      className={`rounded-lg border-2 border-[#14121E] px-2.5 py-1 text-[11px] font-extrabold transition whitespace-nowrap shrink-0 ${
                        selected
                          ? 'bg-[#D7FF40] text-[#14121E]'
                          : 'bg-[#FAF7F0] text-[#14121E] hover:bg-white'
                      }`}
                    >
                      {ws.label}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Mobile Thumb-First Section Jump Strip */}
        <nav
          aria-label="Homepage quick jump"
          className="sm:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
        >
          {effectiveDashboardTab === 'employee' && (
            <button
              type="button"
              onClick={() => scrollToSection('home-employee-workspace')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#14121E] px-3 py-1.5 text-xs font-extrabold text-[#D7FF40] whitespace-nowrap shrink-0"
            >
              <Briefcase className="h-3.5 w-3.5" />
              Work Fields
            </button>
          )}
          <button
            type="button"
            onClick={() => scrollToSection('home-studio-apps')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] px-3 py-1.5 text-xs font-extrabold whitespace-nowrap shrink-0 ${
              effectiveDashboardTab === 'personal_owner'
                ? 'bg-[#14121E] text-[#D7FF40]'
                : 'bg-white text-[#14121E]'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Apps ({visibleApps.length})
          </button>
          {showImportantNotes && (
            <button
              type="button"
              onClick={() => scrollToSection('home-important-notes')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-white px-3 py-1.5 text-xs font-extrabold text-[#14121E] whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-[#DC2626]" />
              Notes {openOwnerUrgentCount > 0 ? `(${openOwnerUrgentCount})` : ''}
            </button>
          )}
          <button
            type="button"
            onClick={() => scrollToSection('home-live-feed')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-white px-3 py-1.5 text-xs font-extrabold text-[#14121E] whitespace-nowrap shrink-0"
          >
            <Radio className="h-3.5 w-3.5 text-[#0D9488]" />
            Live Feed
          </button>
          {canSee('crm') && (
            <button
              type="button"
              onClick={() => (onOpenCrmTab ? onOpenCrmTab('sheet') : onOpenApp('crm'))}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#C8FF2E] px-3 py-1.5 text-xs font-extrabold text-[#14121E] whitespace-nowrap shrink-0"
            >
              <Table2 className="h-3.5 w-3.5" />
              Lead Sheet
            </button>
          )}
        </nav>

        {/* Employee Required Working Fields Hub (shown first in Employee tab) */}
        {effectiveDashboardTab === 'employee' &&
          onUpdateLeadStatus &&
          onUpdateTaskStatus &&
          onCompleteReminder && (
            <EmployeeWorkFieldsView
              agencyName={agencyName}
              ownerId={ownerId}
              viewerName={currentOwnerName}
              viewerEmail={viewerEmail}
              leadContacts={leadContacts}
              followUpReminders={followUpReminders}
              tasks={tasks}
              calendarEvents={calendarEvents}
              timeEntries={timeEntries}
              attendanceLogs={attendanceLogs}
              leaveRequests={leaveRequests}
              teamMembers={teamMembers}
              employeeProfiles={employeeProfiles}
              allowedSections={allowedSections}
              onUpdateLeadStatus={onUpdateLeadStatus}
              onUpdateLeadNotes={onUpdateLeadNotes}
              onUpdateTaskStatus={onUpdateTaskStatus}
              onCompleteReminder={onCompleteReminder}
              onUpdateReminder={onUpdateFollowUpReminder}
              onCreateReminder={onCreateFollowUpReminder}
              onUpdateReminderVisitStatus={onUpdateReminderVisitStatus}
              onClockIn={onClockIn}
              onClockOut={onClockOut}
              onAddLeaveRequest={onAddLeaveRequest}
              onUpdateLeaveStatus={onUpdateLeaveStatus}
              onDeleteLeaveRequest={onDeleteLeaveRequest}
              onDeleteLeadContact={onDeleteLeadContact}
              onDeleteTask={onDeleteTask}
              onDeleteReminder={onDeleteReminder}
              onDeleteAttendanceLog={onDeleteAttendanceLog}
              onLogCallClick={onLogCallClick}
              onOpenApp={onOpenApp}
              onOpenCrmTab={onOpenCrmTab}
              onNotify={onNotify}
              ownerNotes={showImportantNotes ? ownerNotes : []}
              onReplyOwnerNote={allowReplyImportantNotes ? onReplyOwnerNote : undefined}
              onJumpToAllNotices={() => scrollToSection('home-important-notes')}
              employeeLeadSubmissions={employeeLeadSubmissions}
              onSubmitLeadToOwner={onSubmitLeadToOwner}
              onResubmitLeadToOwner={onResubmitLeadToOwner}
              isOwnerView={isOwnerView}
            />
          )}

        {/* Separate Owner Lead Review Box (Personal Owner Tab) */}
        {effectiveDashboardTab === 'personal_owner' &&
          isOwnerView &&
          onOwnerSendSubmissionToFollowUp &&
          onOwnerSendSubmissionToPipeline &&
          onOwnerSendSubmissionToBoth &&
          onOwnerReturnSubmission &&
          onOwnerArchiveSubmission && (
            <OwnerLeadReviewBox
              submissions={employeeLeadSubmissions}
              currency={currency}
              ownerCandidates={ownerCandidates}
              currentOwnerName={currentOwnerName}
              onSendToFollowUp={onOwnerSendSubmissionToFollowUp}
              onSendToPipeline={onOwnerSendSubmissionToPipeline}
              onSendToBoth={onOwnerSendSubmissionToBoth}
              onReturnToEmployee={onOwnerReturnSubmission}
              onArchiveSubmission={onOwnerArchiveSubmission}
              onDeleteSubmission={onOwnerDeleteSubmission}
              onOpenFollowUps={() => (onOpenCrmTab ? onOpenCrmTab('reminders') : onOpenApp('crm'))}
              onOpenPipeline={() => (onOpenCrmTab ? onOpenCrmTab('pipeline') : onOpenApp('crm'))}
            />
          )}

        {/* Morning Focus Cockpit & One-Tap EOD Summary (visible to Owner & Employee tabs) */}
        <MorningFocusEodPanel
          agencyName={agencyName}
          currency={currency}
          currentUserName={currentOwnerName}
          reminders={followUpReminders}
          leadContacts={leadContacts}
          tasks={tasks}
          invoices={invoices}
          tickets={tickets}
          leaveRequests={leaveRequests}
          attendanceLogs={attendanceLogs}
          onPostEodToDiscuss={onPostEodToDiscuss}
          onOpenCrmReminders={() => (onOpenCrmTab ? onOpenCrmTab('reminders') : onOpenApp('crm'))}
          onOpenDeliverables={() => onOpenApp('deliverables')}
          onOpenHelpdesk={() => onOpenApp('helpdesk')}
        />

        {/* Owner Daily Summary Digest (Attendance, Calls, Visits, Cash Due) */}
        {effectiveDashboardTab === 'personal_owner' && (
          <OwnerDailyDigestCard
            agencyName={agencyName}
            currency={currency}
            attendanceLogs={attendanceLogs}
            reminders={followUpReminders}
            leadContacts={leadContacts}
            invoices={invoices}
            recurringExpenses={recurringExpenses}
            onOpenApp={onOpenApp}
            onOpenCrmTab={onOpenCrmTab}
          />
        )}

        {/* Sleek Dark-Ink Agency Command Masthead + KPI Matrix (Personal Owner Tab) */}
        {effectiveDashboardTab === 'personal_owner' && (
          <section className="studio-card overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left Dark Command Identity + Monthly MRR Goal */}
            <div className="bg-[#14121E] text-white p-4 sm:p-6 lg:col-span-7 flex flex-col justify-between gap-4 border-b-2 lg:border-b-0 lg:border-r-2 border-[#14121E]">
              <div className="flex items-start gap-3.5">
                <div className="h-12 w-12 sm:h-14 sm:w-14 rounded-2xl border-2 border-[#D7FF40] bg-[#1E1A2D] p-1.5 shadow-[3px_3px_0_#D7FF40] flex items-center justify-center shrink-0">
                  <img
                    src={DESI_MUCHADS_LOGO}
                    alt="Desi Muchads Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold tracking-wide text-[#D7FF40]">
                    Creative Agency OS · {currency}
                  </div>
                  <h1 className="mt-0.5 font-display text-xl sm:text-3xl font-extrabold tracking-tight text-white truncate">
                    {agencyName}
                  </h1>
                  <p className="mt-0.5 text-xs text-white/75 leading-snug">
                    {visibleApps.length} connected studio apps
                    <span className="hidden sm:inline">
                      {' '}
                      · Press{' '}
                      <kbd className="rounded border border-white/25 bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#D7FF40]">
                        Ctrl+K
                      </kbd>{' '}
                      to search records &amp; jump anywhere
                    </span>
                  </p>
                </div>
              </div>

              {/* Editable Monthly Revenue Goal Bar */}
              <div className="rounded-xl border border-white/20 bg-white/[0.07] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider text-white/90">
                    <Target className="h-3.5 w-3.5 text-[#D7FF40]" />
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
                          className="w-28 rounded-lg border-2 border-[#D7FF40] bg-[#14121E] px-2 py-1 font-mono text-xs font-bold text-white outline-none"
                        />
                        <button
                          type="button"
                          onClick={commitGoal}
                          aria-label="Save MRR Goal"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#14121E] bg-[#D7FF40] text-[#14121E]"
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
                        className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-white hover:text-[#D7FF40] transition tabular-nums"
                      >
                        {formatCurrency(summary.activeRetainerMRR, currency)} /{' '}
                        {formatCurrency(mrrGoal, currency)}
                        <Pencil className="h-3 w-3 text-white/60" />
                      </button>
                    )}
                    <span className="font-mono text-xs font-extrabold tabular-nums text-[#D7FF40]">
                      {goalPct}%
                    </span>
                  </div>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full border border-white/25 bg-[#0C0B13]">
                  <div
                    className="h-full bg-[#D7FF40] transition-all duration-300"
                    style={{ width: `${goalPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Right Live 2x2 Financial & Delivery KPI Matrix */}
            <div className="lg:col-span-5 grid grid-cols-2 bg-[#FAF7F0]">
              <button
                type="button"
                onClick={() => onOpenApp('crm')}
                className="group p-3.5 sm:p-5 text-left border-b-2 border-r-2 border-[#14121E] hover:bg-white transition min-h-[82px] flex flex-col justify-between"
              >
                <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#58546B]">
                  Active MRR
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-60 group-hover:opacity-100 transition" />
                </div>
                <div className="mt-1 font-mono text-base sm:text-2xl font-bold tabular-nums text-[#14121E] truncate">
                  {formatCurrency(summary.activeRetainerMRR, currency)}
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-[#58546B] truncate">
                  {summary.activeClientCount} retainer accounts
                </div>
              </button>

              <button
                type="button"
                onClick={() => onOpenApp('campaigns')}
                className="group p-3.5 sm:p-5 text-left border-b-2 border-[#14121E] hover:bg-white transition min-h-[82px] flex flex-col justify-between"
              >
                <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#58546B]">
                  Blended ROAS
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-60 group-hover:opacity-100 transition" />
                </div>
                <div className="mt-1 font-mono text-base sm:text-2xl font-bold tabular-nums text-[var(--studio-teal)]">
                  {summary.blendedROAS.toFixed(2)}x
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-[#58546B] truncate">
                  {counts.activeCampaigns} live campaigns
                </div>
              </button>

              <button
                type="button"
                onClick={() => onOpenApp('overview')}
                className="group p-3.5 sm:p-5 text-left border-r-2 border-[#14121E] hover:bg-white transition min-h-[82px] flex flex-col justify-between"
              >
                <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#58546B]">
                  Gross Margin
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-60 group-hover:opacity-100 transition" />
                </div>
                <div className="mt-1 font-mono text-base sm:text-2xl font-bold tabular-nums text-[var(--studio-accent)]">
                  {activeRole === 'creative_media'
                    ? 'Restricted'
                    : `${summary.agencyGrossMarginPct.toFixed(1)}%`}
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-[#58546B] truncate">
                  {summary.avgTeamUtilizationPct.toFixed(0)}% utilization
                </div>
              </button>

              <button
                type="button"
                onClick={() => onOpenApp('finance')}
                className="group p-3.5 sm:p-5 text-left hover:bg-white transition min-h-[82px] flex flex-col justify-between"
              >
                <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#58546B]">
                  Receivables
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-60 group-hover:opacity-100 transition" />
                </div>
                <div className="mt-1 font-mono text-base sm:text-2xl font-bold tabular-nums text-[#14121E] truncate">
                  {formatCurrency(summary.outstandingReceivables, currency)}
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-[#58546B] truncate">
                  {counts.overdueInvoices > 0 ? `${counts.overdueInvoices} overdue` : 'All current'}
                </div>
              </button>
            </div>
          </div>

          {/* Integrated Daily Focus Bar (Hairline Separated — No Nested Card Clutter) */}
          {dailyFocusItems.length > 0 && (
            <div
              role="region"
              aria-label="Today's agency priorities"
              className="grid grid-cols-2 lg:grid-cols-4 border-t-2 border-[#14121E] bg-white divide-y-2 lg:divide-y-0 lg:divide-x-2 divide-[#14121E]/15"
            >
              {dailyFocusItems.map((item, idx) => {
                const Icon = item.icon;
                const hasAttention = item.value > 0;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={item.onClick}
                    className={`group px-3.5 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-[var(--studio-soft)] transition flex items-center justify-between gap-2 min-h-[52px] ${
                      idx % 2 === 0 ? 'border-r-2 border-[#14121E]/15 lg:border-r-0' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#14121E]/25 bg-[#FAF7F0] shrink-0">
                        <Icon className={`h-4 w-4 ${item.accent}`} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] truncate">
                          {item.label}
                        </div>
                        <div className="text-[11px] font-medium text-[#58546B] truncate">
                          {item.hint}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`font-mono text-lg font-extrabold tabular-nums shrink-0 ${
                        hasAttention ? 'text-[#14121E]' : 'text-[#58546B]'
                      }`}
                    >
                      {item.value}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          </section>
        )}

        {/* Thumb-Friendly Fast Action Dock */}
        <section aria-label="Quick launch actions" className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#58546B]">
              <Zap className="h-3.5 w-3.5 text-[var(--studio-coral)]" />
              Fast Actions
            </span>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            {isOwnerView && canSee('finance') && (
              <button
                type="button"
                onClick={() => onOpenApp('finance')}
                className={`px-3.5 py-2.5 sm:py-2 text-xs min-h-[44px] sm:min-h-0 justify-center ${
                  counts.overdueInvoices > 0 ? 'studio-btn-pop' : 'studio-btn-outline'
                }`}
              >
                <Receipt className="h-3.5 w-3.5 shrink-0" />
                <span>{counts.overdueInvoices > 0 ? 'Overdue Billing' : 'INR Accounting'}</span>
                {counts.overdueInvoices > 0 && (
                  <span className="ml-0.5 rounded bg-[#14121E] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#D7FF40] tabular-nums">
                    {counts.overdueInvoices}
                  </span>
                )}
              </button>
            )}
            {isOwnerView && canSee('deliverables') && (
              <button
                type="button"
                onClick={() => onOpenApp('deliverables')}
                className="studio-btn-outline px-3.5 py-2.5 sm:py-2 text-xs min-h-[44px] sm:min-h-0 justify-center"
              >
                <KanbanSquare className="h-3.5 w-3.5 text-[#0D9488] shrink-0" />
                <span>Reviews</span>
                {counts.pendingReviews > 0 && (
                  <span className="ml-0.5 rounded bg-[#EDE9FE] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#4C1D95] tabular-nums">
                    {counts.pendingReviews}
                  </span>
                )}
              </button>
            )}
            {canSee('crm') && (
              <button
                type="button"
                onClick={() => (onOpenCrmTab ? onOpenCrmTab('sheet') : onOpenApp('crm'))}
                className={`${isOwnerView ? 'studio-btn-outline' : 'studio-btn-pop'} px-3.5 py-2.5 sm:py-2 text-xs min-h-[44px] sm:min-h-0 justify-center`}
              >
                <Table2 className="h-3.5 w-3.5 shrink-0" />
                Lead Datasheet
              </button>
            )}
            {canSee('copilot') && (
              <button
                type="button"
                onClick={() => onOpenApp('copilot')}
                className="studio-btn-primary px-3.5 py-2.5 sm:py-2 text-xs min-h-[44px] sm:min-h-0 justify-center"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#D7FF40] shrink-0" />
                AI Copilot
              </button>
            )}
            {canSee('crm') && (
              <button
                type="button"
                onClick={() => (onOpenCrmTab ? onOpenCrmTab('reminders') : onOpenApp('crm'))}
                className="studio-btn-outline px-3.5 py-2.5 sm:py-2 text-xs min-h-[44px] sm:min-h-0 justify-center"
              >
                <PhoneCall className="h-3.5 w-3.5 text-[#FF5C35] shrink-0" />
                <span>Call Reminders</span>
                {((counts.followUpRemindersDue ?? 0) + (counts.leadFollowUpsDue ?? 0)) > 0 && (
                  <span className="ml-0.5 rounded bg-[#FFE4E6] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#9F1239] tabular-nums">
                    {(counts.followUpRemindersDue ?? 0) + (counts.leadFollowUpsDue ?? 0)}
                  </span>
                )}
              </button>
            )}
            {!isOwnerView && canSee('calendar') && (
              <button
                type="button"
                onClick={() => onOpenApp('calendar')}
                className="studio-btn-outline px-3.5 py-2.5 sm:py-2 text-xs min-h-[44px] sm:min-h-0 justify-center"
              >
                <CalendarDays className="h-3.5 w-3.5 text-[#7C3AED] shrink-0" />
                Calendar
              </button>
            )}
            {!isOwnerView && canSee('finance') && (
              <button
                type="button"
                onClick={() => onOpenApp('finance')}
                className="studio-btn-outline px-3.5 py-2.5 sm:py-2 text-xs min-h-[44px] sm:min-h-0 justify-center"
              >
                <Receipt className="h-3.5 w-3.5 text-[#0D9488] shrink-0" />
                INR Accounting
              </button>
            )}
            {canSee('hr') && (
              <button
                type="button"
                onClick={() => onOpenApp('hr')}
                className="studio-btn-outline px-3.5 py-2.5 sm:py-2 text-xs min-h-[44px] sm:min-h-0 justify-center"
              >
                <Trophy className="h-3.5 w-3.5 text-[#7C3AED] shrink-0" />
                Sales Competition
              </button>
            )}
            {canOpenAdmin && onOpenAutomations && (
              <button
                type="button"
                onClick={onOpenAutomations}
                className="studio-btn-outline px-3.5 py-2.5 sm:py-2 text-xs min-h-[44px] sm:min-h-0 justify-center !bg-[#EDE9FE] !text-[#4C1D95]"
              >
                <Zap className="h-3.5 w-3.5 text-[#6D28D9] shrink-0" />
                Automations (8)
              </button>
            )}
            {canOpenAdmin && (
              <button
                type="button"
                onClick={() => onOpenApp('admin')}
                className="studio-btn-outline px-3.5 py-2.5 sm:py-2 text-xs min-h-[44px] sm:min-h-0 justify-center"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#6D3BFF] shrink-0" />
                Admin Panel
              </button>
            )}
          </div>
        </section>

        {/* Pinned Favorite Shortcuts (persisted per role) */}
        {pinnedApps.length > 0 && (
          <section aria-label="Pinned favorite apps" className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#58546B]">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                Pinned Favorites
              </span>
              <span className="text-[11px] font-medium text-[#58546B]">
                Star any app below to pin up to 6
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {pinnedApps.map((app) => {
                const Icon = app.icon;
                return (
                  <button
                    key={`pin-${app.id}`}
                    type="button"
                    onClick={() => handleLaunchApp(app.id)}
                    className="studio-card-sm px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:border-[var(--studio-accent)] hover:bg-[var(--studio-soft)] transition min-h-[48px]"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#14121E] shrink-0 ${app.iconBoxClass}`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="font-display text-xs sm:text-sm font-extrabold text-[#14121E] truncate">
                        {app.label}
                      </span>
                    </span>
                    {typeof app.badgeCount === 'number' && app.badgeCount > 0 ? (
                      <span className="rounded border border-[#14121E] bg-[var(--studio-pop)] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#14121E] tabular-nums shrink-0">
                        {app.badgeCount}
                      </span>
                    ) : (
                      <ArrowUpRight className="h-3.5 w-3.5 text-[#58546B] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
            {recentApps.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#58546B] mr-1">
                  <Clock className="h-3 w-3" />
                  Jump Back In:
                </span>
                {recentApps.map((app) => (
                  <button
                    key={`recent-${app.id}`}
                    type="button"
                    onClick={() => handleLaunchApp(app.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#14121E]/25 bg-white px-2.5 py-1 text-[11px] font-bold text-[#14121E] hover:border-[var(--studio-accent)] hover:bg-[var(--studio-soft)] transition min-h-[32px]"
                  >
                    {app.label}
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Team Urgent Discussions & Important Notes Board (visible to ALL internal members including Employees) */}
        {showImportantNotes && (
          <div id="home-important-notes" className="scroll-mt-16">
            <OwnerUrgentNotesPanel
              ownerId={ownerId}
              notes={ownerNotes}
              phoneTargets={allowManageImportantNotes ? ownerPhoneTargets : []}
              pushLogs={allowManageImportantNotes ? ownerPushLogs : []}
              appPushPermission={appPushPermission}
              providerStatus={ownerPushProviderStatus}
              currentOwnerName={currentOwnerName}
              ownerCandidates={ownerCandidates}
              syncState={syncState}
              compact
              canManageNotes={allowManageImportantNotes}
              onCreateNote={onCreateOwnerNote}
              onUpdateNote={onUpdateOwnerNote}
              onReplyNote={allowReplyImportantNotes ? onReplyOwnerNote : undefined}
              onDeleteNote={onDeleteOwnerNote}
              onCreatePhoneTarget={onCreateOwnerPhoneTarget}
              onUpdatePhoneTarget={onUpdateOwnerPhoneTarget}
              onDeletePhoneTarget={onDeleteOwnerPhoneTarget}
              onEnableAppPush={onEnableOwnerAppPush}
              onSendTestPush={onSendOwnerTestPush}
            />
          </div>
        )}

        {/* Studio App Launcher */}
        <section id="home-studio-apps" aria-label="Studio applications" className="space-y-3 scroll-mt-16">
          <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
            <div
              role="tablist"
              aria-label="Filter studio apps by category"
              className="grid grid-cols-4 sm:inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-white p-1 w-full sm:w-auto"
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
                    className={`rounded-lg px-2 sm:px-3 py-2 sm:py-1.5 text-xs font-extrabold transition whitespace-nowrap shrink-0 min-h-[38px] sm:min-h-0 text-center ${
                      active
                        ? 'bg-[#14121E] text-[#D7FF40]'
                        : 'text-[#14121E] hover:bg-[var(--studio-canvas)]'
                    }`}
                  >
                    <span className="sm:hidden">{tab.mobileLabel}</span>
                    <span className="hidden sm:inline">{tab.label}</span>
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
                className="studio-input !pl-10 !pr-9 !py-2.5 sm:!py-2 min-h-[44px] sm:min-h-0"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear app search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-[#58546B] hover:bg-[#F5F2EB] hover:text-[#14121E]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Tactile App Studio Grid */}
          <div className="grid grid-cols-2 gap-2.5 sm:gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {filteredApps.map((app) => {
              const Icon = app.icon;
              const isPinned = pinnedAppIds.includes(app.id);
              return (
                <div key={app.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => handleLaunchApp(app.id)}
                    className="flex w-full flex-col items-start justify-between rounded-2xl border-2 border-[#14121E] bg-white p-3.5 sm:p-4 text-left shadow-[2px_2px_0_#14121E] sm:shadow-[4px_4px_0_#14121E] transition-all duration-150 hover:-translate-x-0.5 hover:-translate-y-1 hover:bg-[var(--studio-soft)] hover:shadow-[5px_5px_0_#14121E] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none focus:outline-none focus:ring-2 focus:ring-[var(--studio-accent)] min-h-[108px]"
                  >
                    <div className="flex w-full items-start justify-between gap-2 pr-7">
                      <div
                        className={`flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-xl border-2 border-[#14121E] shadow-[2px_2px_0_#14121E] transition-transform duration-150 group-hover:rotate-[-4deg] ${app.iconBoxClass}`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="flex items-center gap-1">
                        {typeof app.badgeCount === 'number' && app.badgeCount > 0 ? (
                          <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border-2 border-[#14121E] bg-[var(--studio-pop)] px-1.5 font-mono text-xs font-extrabold tabular-nums text-[#14121E]">
                            {app.badgeCount}
                          </span>
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5 text-[#58546B] opacity-0 group-hover:opacity-100 transition hidden sm:block" />
                        )}
                      </div>
                    </div>
                    <div className="mt-2.5 w-full min-w-0">
                      <div className="font-display text-sm sm:text-base font-extrabold tracking-tight text-[#14121E] truncate">
                        {app.label}
                      </div>
                      <div className="mt-0.5 text-[11px] sm:text-xs font-medium text-[#58546B] truncate">
                        {app.subtitle}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTogglePin(app.id)}
                    aria-label={isPinned ? `Unpin ${app.label} from favorites` : `Pin ${app.label} to favorites`}
                    aria-pressed={isPinned}
                    title={isPinned ? 'Pinned to Favorites' : 'Pin to Favorites'}
                    className={`absolute right-2.5 top-2.5 inline-flex h-7 w-7 items-center justify-center rounded-lg border transition ${
                      isPinned
                        ? 'border-[#14121E] bg-[#FEF3C7] text-amber-600'
                        : 'border-transparent bg-transparent text-[#58546B] opacity-70 hover:opacity-100 hover:bg-[#F5F2EB]'
                    }`}
                  >
                    <Star className={`h-3.5 w-3.5 ${isPinned ? 'fill-amber-400 text-amber-600' : ''}`} />
                  </button>
                </div>
              );
            })}
          </div>

          {filteredApps.length === 0 && (
            <div className="studio-card p-8 text-center space-y-2.5">
              <p className="text-sm font-bold text-[#14121E]">
                No studio apps match &ldquo;{query}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveCategory('all');
                }}
                className="studio-btn-outline px-4 py-2 text-xs min-h-[40px]"
              >
                Show All Apps
              </button>
            </div>
          )}
        </section>

        {/* Live Team Updates Strip */}
        <section
          id="home-live-feed"
          aria-label="Live team updates"
          className="studio-card-sm overflow-hidden bg-white scroll-mt-16"
        >
          <div className="px-4 py-2.5 bg-[#14121E] text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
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
                className="text-[11px] font-extrabold text-[#D7FF40] hover:underline whitespace-nowrap shrink-0 inline-flex items-center gap-1 min-h-[32px]"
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
                    className="w-full px-4 py-3 text-left hover:bg-[#FFFBF4] transition flex items-start sm:items-center justify-between gap-3 min-h-[52px]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="font-extrabold text-[#6D28D9]">{target.label}</span>
                        <span className="text-[#58546B]" aria-hidden="true">·</span>
                        <span className="font-bold text-[#14121E] truncate">{log.author}</span>
                        <span className="font-mono text-[#58546B]" aria-hidden="true">·</span>
                        <span className="font-mono text-[#58546B]">
                          {formatRelativeActivityTime(log.updatedAtMs)}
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
      </div>
    </div>
  );
};
