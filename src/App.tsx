import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  Clock,
  ContactRound,
  Database,
  FolderKanban,
  Inbox,
  LayoutGrid,
  Lock,
  LogIn,
  LogOut,
  Maximize2,
  Menu,
  MessageSquare,
  Minimize2,
  Moon,
  PhoneCall,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import {
  auth,
  googleProvider,
  registerWithEmailPassword,
  requestEmailPasswordReset,
  resendCurrentUserVerificationEmail,
  signInWithEmailPassword,
} from './lib/firebase';
import { setApiAdminSessionToken } from './lib/apiClient';
import {
  batchUpdateFirestoreRecords,
  clearWorkspaceInFirestore,
  createFirestoreRecord,
  createFirestoreRecordsBatch,
  createWorkspaceRoleWithAccess,
  createWorkspaceRealtimeController,
  deleteEmployeeActivation,
  deleteEmployeePdfDocument,
  deleteFirestoreRecord,
  deleteWorkspaceRoleWithAccess,
  exportAllWorkspaceCollectionsForBackup,
  fetchAccessibleWorkspaces,
  fetchEmployeePdfDocument,
  fetchMyEmployeeActivation,
  loadWorkspaceFromFirestore,
  reconcileWorkspaceAccessFromRoles,
  saveEmployeePdfDocument,
  saveWorkspaceSettingsInFirestore,
  subscribeEmployeeActivations,
  subscribeMyEmployeeActivation,
  subscribeToUserWorkspaceAccess,
  syncLocalWorkspaceToFirestore,
  updateEmployeeActivationAsAdmin,
  updateFirestoreRecord,
  updateMyEmployeeActivation,
  updateUserProfileInFirestore,
  updateWorkspaceRoleWithAccess,
  upsertSelfEmployeeActivation,
  type WorkspaceRealtimeController,
} from './lib/erpStore';
import {
  COLLECTION_LIMIT_STEP,
  DEFAULT_COLLECTION_LIMIT,
  getCollectionsForNav,
  type CollectionKey,
} from './utils/collectionRouting';
import {
  classifySyncError,
  DESI_MUCHADS_SHARED_WORKSPACE_ID,
  detectAccessPermissionChange,
  PRIMARY_ADMIN_EMAIL,
  resolveEffectiveWorkspacePermissions,
  resolveTargetWorkspaceOwnerId,
  shouldOfferLocalMerge,
  type CloudSyncState,
} from './utils/workspaceSync';
import {
  buildLiveChangeMessage,
  describePatchChanges,
  findNewRemoteActivityLogs,
  formatActorLabel,
  mapRecordTypeToNav,
  sanitizeLiveLogFields,
} from './utils/liveActivity';
import { createEmptyDataset, type ErpDataset } from './data/demoSeed';
import type {
  AttendanceLog,
  AutomationFlow,
  AutomationStatus,
  CalendarEvent,
  Campaign,
  ChatterLog,
  Client,
  ClientMessage,
  ClientVisitStatus,
  CommsBroadcast,
  CreativeAsset,
  CreativeStatus,
  Deal,
  DeliverableTask,
  Department,
  EmployeeActivationRecord,
  EmployeePdfDocument,
  EmployeeProfile,
  Expense,
  FollowUpReminder,
  HelpdeskTicket,
  Invoice,
  KnowledgeDoc,
  LeadContact,
  EmployeeLeadSubmission,
  LeadRoutingRule,
  LeaveRequest,
  LeaveStatus,
  MediaPlanRow,
  NavSection,
  NpsSurveyResponse,
  OwnerNote,
  OwnerPhoneTarget,
  OwnerPushDispatchLog,
  QuotaCounters,
  Quotation,
  QuotationStatus,
  RecruitmentCandidate,
  RecurringExpense,
  SalesPerformanceRecord,
  StudioThemeId,
  TeamMember,
  TicketStage,
  TimeEntry,
  UserProfile,
  UtmLink,
  VaultFile,
  WorkspaceAccess,
  WorkspaceRole,
  WorkspaceRoleType,
} from './types/erp';
import { WORKSPACE_ROLES } from './types/erp';
import {
  appendOwnerDiscussionReply,
  buildOwnerNoteSignature,
  findRemoteOwnerNoteChanges,
  getOwnerPriorityMeta,
  resolveOwnerNotePriority,
  sanitizeOwnerNoteCategory,
  sanitizeOwnerNoteInput,
  sanitizeOwnerPhoneTargetInput,
  sortOwnerNotes,
} from './utils/ownerNotes';
import {
  dispatchOwnerNotePushNotifications,
  fetchOwnerPushProviderStatus,
  getAppNotificationPermission,
  requestAppNotificationPermission,
  sendAppPushNotification,
  type AppNotificationPermissionState,
  type DispatchPushStatusInfo,
} from './utils/ownerPushNotifications';
import {
  computeAgencyNotifications,
  computeAgencySummary,
  computeInvoiceTotal,
  computeQuotationTotal,
  countDatasetRecords,
  generateSafeId,
  sanitizeText,
  getDefaultSectionsForRole,
  getEffectiveAllowedSections,
  isSectionAllowed,
  normalizeEmail,
  type RetainerAlert,
} from './utils/erpCalculations';
import {
  calculateShiftHours,
  getActiveShiftForUser,
  getLocalDateString,
  getLocalTimeString,
} from './utils/attendanceUtils';
import { OdooHomeView } from './components/OdooHomeView';
import { OdooChatterDrawer, type ChatterRecordContext } from './components/OdooChatterDrawer';
import type { AgencyBillingMeta } from './components/InvoicePdfModal';
import { NotificationBell } from './components/NotificationBell';
import { DeletePermissionProvider } from './components/ConfirmDeleteButton';
const OverviewView = lazy(() =>
  import('./components/OverviewView').then((m) => ({ default: m.OverviewView })),
);
const DiscussChatterView = lazy(() =>
  import('./components/DiscussChatterView').then((m) => ({ default: m.DiscussChatterView })),
);
const CrmPipelineView = lazy(() =>
  import('./components/CrmPipelineView').then((m) => ({ default: m.CrmPipelineView })),
);
const SalesQuotationsView = lazy(() =>
  import('./components/SalesQuotationsView').then((m) => ({ default: m.SalesQuotationsView })),
);
const CampaignsView = lazy(() =>
  import('./components/CampaignsView').then((m) => ({ default: m.CampaignsView })),
);
const DeliverablesView = lazy(() =>
  import('./components/DeliverablesView').then((m) => ({ default: m.DeliverablesView })),
);
const TimeCapacityView = lazy(() =>
  import('./components/TimeCapacityView').then((m) => ({ default: m.TimeCapacityView })),
);
const FinanceView = lazy(() =>
  import('./components/FinanceView').then((m) => ({ default: m.FinanceView })),
);
const HrTimeOffView = lazy(() =>
  import('./components/HrTimeOffView').then((m) => ({ default: m.HrTimeOffView })),
);
const HelpdeskView = lazy(() =>
  import('./components/HelpdeskView').then((m) => ({ default: m.HelpdeskView })),
);
const KnowledgeWikiView = lazy(() =>
  import('./components/KnowledgeWikiView').then((m) => ({ default: m.KnowledgeWikiView })),
);
const ClientPortalView = lazy(() =>
  import('./components/PortalAndSettingsView').then((m) => ({ default: m.ClientPortalView })),
);
const SettingsView = lazy(() =>
  import('./components/PortalAndSettingsView').then((m) => ({ default: m.SettingsView })),
);
const AiCopilotView = lazy(() =>
  import('./components/AiCopilotView').then((m) => ({ default: m.AiCopilotView })),
);
const CalendarView = lazy(() =>
  import('./components/CalendarView').then((m) => ({ default: m.CalendarView })),
);
import {
  AndroidDirectInstallBanner,
  OfflineIndicator,
  PWAInstallButton,
} from './components/PWAInstallButton';
import { MobileQuickActionFab } from './components/MobileQuickActionFab';
import { MobileMicPermissionBanner } from './components/MobileMicPermissionBanner';
import { CallReturnTrackerBar } from './components/CallReturnTrackerBar';
import { AutomationCommandBar } from './components/AutomationCommandBar';
import {
  coerceUiAccentPreset,
  coerceUiDensity,
  coerceUiThemeMode,
  getRoleRibbonBorderClass,
  resolveEffectiveTheme,
  UI_ACCENT_STORAGE_KEY,
  UI_DENSITY_STORAGE_KEY,
  UI_THEME_STORAGE_KEY,
  type UiAccentPreset,
  type UiDensity,
  type UiStudioTheme,
  type UiThemeMode,
} from './utils/studioPreferences';
import { ThemeCustomizerPopover } from './components/ThemeCustomizerPopover';
import { StudioCardGridSkeleton } from './components/StudioSkeleton';
import { DESI_MUCHADS_LOGO, LoginView, type AdminSessionInfo } from './components/LoginView';
import { EmployeeOnboardingGate } from './components/EmployeeOnboardingGate';
import { FirstLoginWelcomeModal } from './components/FirstLoginWelcomeModal';
const AdminPanelView = lazy(() =>
  import('./components/AdminPanelView').then((m) => ({ default: m.AdminPanelView })),
);
import {
  buildEmployeeStarterKit,
  buildSafeActivationPayload,
  deriveEmployeeIdCode,
  generateEmployeeIdCode,
  hasSeenWelcomeTour,
  markWelcomeTourSeen,
  PENDING_ACTIVATION_STORAGE_KEY,
  resolveSectionsForActivation,
} from './utils/employeeActivation';
import {
  formatIsoDateLocal,
  formatNowTimeLocal,
  isCalendarEventOverdue,
} from './utils/calendarUtils';
import {
  buildExpenseFromRecurring,
  getTodayIsoLocal,
  isRecurringExpenseDue,
} from './utils/recurringExpenses';
import { parseShortcutSectionParam } from './utils/pwaPlatform';
import {
  buildUnifiedApprovalInbox,
  enqueueOfflineAction,
  loadOfflineQueue,
  parseShareTargetParams,
  removeOfflineAction,
  saveOfflineQueue,
  type OfflineQueuedAction,
  type SharedPayload,
} from './utils/agencyOpsSuite';
import { ApprovalInboxPanel } from './components/ApprovalInboxPanel';
import { DigitalBusinessCardModal } from './components/DigitalBusinessCardModal';
import { ExpenseClaimModal } from './components/ExpenseClaimModal';
import { ShareTargetBanner } from './components/ShareTargetBanner';
import { OfflineQueueBadge } from './components/OfflineQueueBadge';
import { Modal } from './components/Modal';
import { buildCommandPaletteItems, type CommandPaletteItem } from './utils/commandPalette';
import {
  buildRetainerInvoiceForClient,
  computeSubscriptionBillingQueue,
} from './utils/odooFeatures';
import { evaluateFollowUpReminders } from './utils/employeeAndReminders';
import { buildDealFromLeadContact, buildSafeTelHref } from './utils/leadSheetUtils';
import { buildLeadConversionBundle } from './utils/salesWorkflowUtils';
import {
  buildDealFromSubmission,
  buildFollowUpFromSubmission,
  buildLeadContactFromSubmission,
} from './utils/employeeLeadSubmissions';
import { buildAppNotifications } from './utils/notificationUtils';
import { generateUniqueRecordCode } from './utils/uniqueIdLookup';
import type { ParsedBackupSummary } from './utils/backupRestore';
import {
  applyRoundRobinAndDedupe,
  buildApprovalChatterLog,
  buildAutoFollowUpFromLead,
  buildCalendarSyncForDeliverable,
  buildCampaignOptimizationTask,
  buildDealWonOnboardingBundle,
  buildInvoiceFromConfirmedQuotation,
  buildLeaveCoverageHandoverPlan,
  buildPaymentReminderFromInvoice,
  buildScopeCreepAddOnQuotation,
  computeEscalatedReminders,
  computeSalesPerformanceAutoPatch,
  evaluateBackupReminderStatus,
  evaluateCampaignGuardrails,
  findOverdueInvoicesForReminder,
  findUntouchedLeadsForReassignment,
  loadAutomationConfig,
  loadLastBackupIso,
  recordBackupExportedNow,
  saveAutomationConfig,
  type AutomationConfig,
  type AutomationExecutionLog,
  type CampaignGuardrailAlert,
  type ClientRenewalHealthAlert,
  type ScopeCreepAlert,
  type StuckDeliverableAlert,
} from './utils/automationEngine';
import {
  buildWorkspaceSwitcherOptions,
  isLegacyMeridianWorkspaceName,
  normalizeAgencyBrandName,
  resolveAvailableDashboardTabs,
  resolveDashboardTabFromRole,
  resolveImportantNotesAccess,
  type DashboardTabMode,
} from './utils/workspaceTabs';

const LEGACY_SANDBOX_KEY = 'meridian_erp_sandbox_v3';
const WORKSPACE_STORAGE_KEY = 'meridian_erp_workspace_v4';
const EMPLOYEE_PDFS_LOCAL_KEY = 'meridian_erp_emp_pdfs_v1';
const DEFAULT_STUDIO_THEME: StudioThemeId = 'pop';
const MRR_GOAL_KEY = 'meridian_mrr_goal_v1';
const ACTIVE_ROLE_KEY = 'meridian_active_role_v1';
const LAST_WORKSPACE_KEY_PREFIX = 'meridian_last_workspace_v1_';
const OWNER_PUSH_LOGS_KEY = 'meridian_owner_push_logs_v1';

function loadLocalOwnerPushLogs(): OwnerPushDispatchLog[] {
  try {
    const raw = window.localStorage.getItem(OWNER_PUSH_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OwnerPushDispatchLog[]).slice(0, 25) : [];
  } catch {
    return [];
  }
}

function saveLocalOwnerPushLogs(logs: OwnerPushDispatchLog[]): void {
  try {
    window.localStorage.setItem(OWNER_PUSH_LOGS_KEY, JSON.stringify(logs.slice(0, 25)));
  } catch {
    // ignore storage quota errors
  }
}

function readLocalEmployeePdfMap(): Record<string, EmployeePdfDocument> {
  try {
    const raw = window.localStorage.getItem(EMPLOYEE_PDFS_LOCAL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, EmployeePdfDocument>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalEmployeePdf(doc: EmployeePdfDocument): void {
  try {
    const map = readLocalEmployeePdfMap();
    map[doc.id] = doc;
    window.localStorage.setItem(EMPLOYEE_PDFS_LOCAL_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function removeLocalEmployeePdf(empId: string): void {
  try {
    const map = readLocalEmployeePdfMap();
    delete map[empId];
    window.localStorage.setItem(EMPLOYEE_PDFS_LOCAL_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function loadSavedWorkspaceId(uid: string): string | null {
  try {
    const val = window.localStorage.getItem(`${LAST_WORKSPACE_KEY_PREFIX}${uid}`);
    return val && val.trim().length > 0 ? val.trim() : null;
  } catch {
    return null;
  }
}

function saveLastWorkspaceId(uid: string, targetOwnerId: string): void {
  try {
    window.localStorage.setItem(`${LAST_WORKSPACE_KEY_PREFIX}${uid}`, targetOwnerId);
  } catch {
    // ignore storage quota errors
  }
}

const APP_META: Record<NavSection, { label: string; peers: NavSection[] }> = {
  home: { label: 'Desi Muchads', peers: ['calendar', 'copilot', 'overview', 'crm', 'finance'] },
  copilot: { label: 'AI Copilot', peers: ['calendar', 'crm', 'sales', 'campaigns', 'deliverables'] },
  calendar: { label: 'Calendar', peers: ['deliverables', 'campaigns', 'discuss', 'crm'] },
  overview: { label: 'Dashboards', peers: ['calendar', 'copilot', 'crm', 'sales', 'finance'] },
  discuss: { label: 'Discuss', peers: ['calendar', 'crm', 'sales', 'deliverables', 'helpdesk'] },
  crm: { label: 'CRM', peers: ['calendar', 'copilot', 'sales', 'campaigns', 'finance'] },
  sales: { label: 'Sales', peers: ['copilot', 'crm', 'finance', 'portal'] },
  campaigns: { label: 'Marketing', peers: ['calendar', 'copilot', 'crm', 'deliverables', 'overview'] },
  deliverables: { label: 'Projects', peers: ['calendar', 'time', 'helpdesk', 'knowledge', 'portal'] },
  time: { label: 'Timesheets', peers: ['calendar', 'deliverables', 'hr', 'finance'] },
  finance: { label: 'Accounting', peers: ['sales', 'crm', 'time', 'portal'] },
  hr: { label: 'Employees & HR', peers: ['calendar', 'time', 'deliverables', 'knowledge'] },
  helpdesk: { label: 'Helpdesk', peers: ['deliverables', 'crm', 'discuss', 'knowledge'] },
  knowledge: { label: 'Knowledge', peers: ['copilot', 'deliverables', 'hr', 'helpdesk'] },
  portal: { label: 'Client Portal', peers: ['overview', 'campaigns', 'deliverables', 'finance'] },
  settings: { label: 'Settings', peers: ['overview', 'hr', 'finance'] },
  admin: { label: 'Admin Panel', peers: ['calendar', 'overview', 'crm', 'finance', 'settings'] },
};

function loadLocalWorkspace(): ErpDataset {
  const defaults = createEmptyDataset('local_workspace');
  try {
    // Purge legacy demo sandbox key from older builds so delivered apps always start clean
    window.localStorage.removeItem(LEGACY_SANDBOX_KEY);
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ErpDataset>;
      if (parsed && typeof parsed === 'object') {
        const merged: ErpDataset = {
          ...defaults,
          ...parsed,
          profile:
            parsed.profile && typeof parsed.profile === 'object'
              ? { ...defaults.profile, ...parsed.profile }
              : defaults.profile,
          clients: Array.isArray(parsed.clients) ? parsed.clients : [],
          deals: Array.isArray(parsed.deals) ? parsed.deals : [],
          campaigns: Array.isArray(parsed.campaigns) ? parsed.campaigns : [],
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
          timeEntries: Array.isArray(parsed.timeEntries) ? parsed.timeEntries : [],
          invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
          expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
          teamMembers: Array.isArray(parsed.teamMembers) ? parsed.teamMembers : [],
          quotations: Array.isArray(parsed.quotations) ? parsed.quotations : [],
          automations: Array.isArray(parsed.automations) ? parsed.automations : [],
          leaveRequests: Array.isArray(parsed.leaveRequests) ? parsed.leaveRequests : [],
          tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
          knowledgeDocs: Array.isArray(parsed.knowledgeDocs) ? parsed.knowledgeDocs : [],
          chatterLogs: Array.isArray(parsed.chatterLogs) ? parsed.chatterLogs : [],
          workspaceRoles: Array.isArray(parsed.workspaceRoles) ? parsed.workspaceRoles : [],
          utmLinks: Array.isArray(parsed.utmLinks) ? parsed.utmLinks : [],
          creativeAssets: Array.isArray(parsed.creativeAssets) ? parsed.creativeAssets : [],
          mediaPlans: Array.isArray(parsed.mediaPlans) ? parsed.mediaPlans : [],
          calendarEvents: Array.isArray(parsed.calendarEvents) ? parsed.calendarEvents : [],
          recurringExpenses: Array.isArray(parsed.recurringExpenses) ? parsed.recurringExpenses : [],
          leadContacts: Array.isArray(parsed.leadContacts) ? parsed.leadContacts : [],
          employeeProfiles: Array.isArray(parsed.employeeProfiles) ? parsed.employeeProfiles : [],
          salesPerformance: Array.isArray(parsed.salesPerformance) ? parsed.salesPerformance : [],
          followUpReminders: Array.isArray(parsed.followUpReminders) ? parsed.followUpReminders : [],
          ownerNotes: Array.isArray(parsed.ownerNotes) ? parsed.ownerNotes : [],
          ownerPhoneTargets: Array.isArray(parsed.ownerPhoneTargets) ? parsed.ownerPhoneTargets : [],
        };
        const normalizedAgency = normalizeAgencyBrandName(merged.profile.agencyName);
        if (normalizedAgency !== merged.profile.agencyName) {
          merged.profile = {
            ...merged.profile,
            agencyName: normalizedAgency,
          };
        }
        // Auto-upgrade empty legacy default profile to Desi Muchads + INR + 18% GST
        if (countDatasetRecords(merged) === 0) {
          const isLegacyName =
            !parsed.profile?.agencyName ||
            parsed.profile?.agencyName === 'My Marketing Agency' ||
            isLegacyMeridianWorkspaceName(parsed.profile?.agencyName);
          if (isLegacyName) {
            merged.profile = {
              ...merged.profile,
              agencyName: 'Desi Muchads',
              currency: 'INR',
              defaultTaxRate: 18,
            };
          }
        }
        return merged;
      }
    }
  } catch {
    // ignore storage errors
  }
  return defaults;
}

function loadMrrGoal(): number {
  try {
    const raw = Number(window.localStorage.getItem(MRR_GOAL_KEY));
    if (Number.isFinite(raw) && raw >= 1000) return raw;
  } catch {
    // ignore
  }
  return 500000;
}

function parseInitialUrlParams(): {
  portalClientId: string | null;
  forceClientView: boolean;
  invitedWorkspaceId: string | null;
  shortcutSection: NavSection | null;
} {
  try {
    const params = new URLSearchParams(window.location.search);
    const portalClientId = params.get('portal');
    const view = params.get('view');
    const workspace = params.get('workspace');
    const shortcutSection = parseShortcutSectionParam(params.get('section'));
    return {
      portalClientId: portalClientId ? portalClientId.trim() : null,
      forceClientView: view === 'client' && Boolean(portalClientId),
      invitedWorkspaceId: workspace ? workspace.trim() : null,
      shortcutSection,
    };
  } catch {
    return {
      portalClientId: null,
      forceClientView: false,
      invitedWorkspaceId: null,
      shortcutSection: null,
    };
  }
}

function loadActiveRole(forceClientView: boolean): WorkspaceRoleType {
  if (forceClientView) return 'client_viewer';
  try {
    const raw = window.localStorage.getItem(ACTIVE_ROLE_KEY);
    if (raw === 'owner' || raw === 'creative_media' || raw === 'client_viewer') {
      return raw;
    }
    if (raw === 'account_manager') {
      return 'creative_media';
    }
  } catch {
    // ignore
  }
  return 'owner';
}

export default function App() {
  const initialUrl = useMemo(() => parseInitialUrlParams(), []);
  const [activeNav, setActiveNav] = useState<NavSection>(
    initialUrl.portalClientId ? 'portal' : initialUrl.shortcutSection ?? 'home',
  );
  const [crmSubTab, setCrmSubTab] = useState<'pipeline' | 'clients' | 'sheet' | 'reminders'>(
    'pipeline',
  );
  const [navHistory, setNavHistory] = useState<
    Array<{ nav: NavSection; crmSubTab?: 'pipeline' | 'clients' | 'sheet' | 'reminders' }>
  >([]);
  const [adminInitialTab, setAdminInitialTab] = useState<
    'access' | 'automations' | 'employees' | 'reminders' | undefined
  >(undefined);
  const [automationConfig, setAutomationConfig] = useState<AutomationConfig>(() =>
    loadAutomationConfig(),
  );
  const [automationLogs, setAutomationLogs] = useState<AutomationExecutionLog[]>([]);
  const [lastBackupIso, setLastBackupIso] = useState<string | null>(() => loadLastBackupIso());
  const [mrrGoal, setMrrGoal] = useState<number>(() => loadMrrGoal());
  const [billingMeta, setBillingMeta] = useState<AgencyBillingMeta>({});
  const [activeRole, setActiveRole] = useState<WorkspaceRoleType>(() =>
    loadActiveRole(initialUrl.forceClientView),
  );
  const [portalClientId, setPortalClientId] = useState<string | null>(initialUrl.portalClientId);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [approvalInboxOpen, setApprovalInboxOpen] = useState(false);
  const [digitalCardOpen, setDigitalCardOpen] = useState(false);
  const [quickExpenseOpen, setQuickExpenseOpen] = useState(false);
  const [myActivation, setMyActivation] = useState<EmployeeActivationRecord | null>(null);
  const [employeeActivations, setEmployeeActivations] = useState<EmployeeActivationRecord[]>([]);
  const [showWelcomeTour, setShowWelcomeTour] = useState(false);
  const [sharePayload, setSharePayload] = useState<SharedPayload | null>(() => {
    try {
      return parseShareTargetParams(window.location.search);
    } catch {
      return null;
    }
  });
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedAction[]>(() =>
    loadOfflineQueue(DESI_MUCHADS_SHARED_WORKSPACE_ID),
  );
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [themeMode, setThemeMode] = useState<UiThemeMode>(() => {
    try {
      return coerceUiThemeMode(window.localStorage.getItem(UI_THEME_STORAGE_KEY));
    } catch {
      return 'pop';
    }
  });
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    try {
      return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    } catch {
      return false;
    }
  });
  const [accentPreset, setAccentPreset] = useState<UiAccentPreset>(() => {
    try {
      return coerceUiAccentPreset(window.localStorage.getItem(UI_ACCENT_STORAGE_KEY));
    } catch {
      return 'violet';
    }
  });
  const uiTheme: UiStudioTheme = resolveEffectiveTheme(themeMode, systemPrefersDark);

  const [uiDensity, setUiDensity] = useState<UiDensity>(() => {
    try {
      return coerceUiDensity(window.localStorage.getItem(UI_DENSITY_STORAGE_KEY));
    } catch {
      return 'comfortable';
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    setSystemPrefersDark(mql.matches);
    mql.addEventListener?.('change', handleChange);
    return () => mql.removeEventListener?.('change', handleChange);
  }, []);

  const handleChangeThemeMode = useCallback((next: UiThemeMode) => {
    setThemeMode(next);
    try {
      window.localStorage.setItem(UI_THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage error
    }
  }, []);

  const handleChangeAccentPreset = useCallback((next: UiAccentPreset) => {
    setAccentPreset(next);
    try {
      window.localStorage.setItem(UI_ACCENT_STORAGE_KEY, next);
    } catch {
      // ignore storage error
    }
  }, []);

  const handleChangeDensity = useCallback((next: UiDensity) => {
    setUiDensity(next);
    try {
      window.localStorage.setItem(UI_DENSITY_STORAGE_KEY, next);
    } catch {
      // ignore storage error
    }
  }, []);

  const handleToggleUiDensity = useCallback(() => {
    setUiDensity((prev) => {
      const next: UiDensity = prev === 'compact' ? 'comfortable' : 'compact';
      try {
        window.localStorage.setItem(UI_DENSITY_STORAGE_KEY, next);
      } catch {
        // ignore storage error
      }
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.studioTheme = uiTheme;
    document.documentElement.dataset.studioAccent = accentPreset;
    document.documentElement.dataset.studioDensity = uiDensity;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', uiTheme === 'obsidian' ? '#0B0A12' : '#14121E');
    }
  }, [uiTheme, accentPreset, uiDensity]);
  const [mobileQuickAddOpen, setMobileQuickAddOpen] = useState(false);
  const [mobileNavMoreOpen, setMobileNavMoreOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [commandActiveIndex, setCommandActiveIndex] = useState(0);
  const [chatterCtx, setChatterCtx] = useState<ChatterRecordContext | null>(null);
  const [toast, setToast] = useState<{
    text: string;
    subtitle?: string;
    actionLabel?: string;
    actionNav?: NavSection;
    actionCrmTab?: 'pipeline' | 'clients' | 'sheet' | 'reminders';
    isRemoteLive?: boolean;
    variant?: 'default' | 'clock_in' | 'clock_out';
  } | null>(null);
  const seenLogIdsRef = useRef<Set<string>>(new Set());
  const localEmittedLogIdsRef = useRef<Set<string>>(new Set());
  const chatterHydratedRef = useRef(false);
  const seenOwnerNoteIdsRef = useRef<Set<string>>(new Set());
  const localEmittedOwnerNoteIdsRef = useRef<Set<string>>(new Set());
  const ownerNoteSignaturesRef = useRef<Map<string, string>>(new Map());
  const localEmittedOwnerNoteSigsRef = useRef<Set<string>>(new Set());
  const ownerNotesHydratedRef = useRef(false);
  const [appPushPermission, setAppPushPermission] = useState<AppNotificationPermissionState>(() =>
    getAppNotificationPermission(),
  );
  const [ownerPushProviderStatus, setOwnerPushProviderStatus] = useState<DispatchPushStatusInfo>({
    smsConfigured: false,
    whatsappConfigured: false,
    webhookConfigured: false,
  });
  const [ownerPushLogs, setOwnerPushLogs] = useState<OwnerPushDispatchLog[]>(() =>
    loadLocalOwnerPushLogs(),
  );

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  // In-memory only admin Bearer session (never persisted to localStorage/sessionStorage)
  const [adminSession, setAdminSession] = useState<AdminSessionInfo | null>(null);
  const [unlockedAdminMode, setUnlockedAdminMode] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [clearingData, setClearingData] = useState(false);
  const [syncingLocal, setSyncingLocal] = useState(false);
  const [syncState, setSyncState] = useState<CloudSyncState>('local_only');
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);

  const [sharedWorkspaces, setSharedWorkspaces] = useState<WorkspaceAccess[]>([]);
  const [activeWorkspaceOwnerId, setActiveWorkspaceOwnerId] = useState<string | null>(null);
  const activeWorkspaceOwnerIdRef = useRef<string | null>(null);
  activeWorkspaceOwnerIdRef.current = activeWorkspaceOwnerId;
  const userRef = useRef<User | null>(null);
  userRef.current = user;
  const adminSessionRef = useRef<AdminSessionInfo | null>(null);
  adminSessionRef.current = adminSession;
  const [localPendingCount, setLocalPendingCount] = useState<number>(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const prevActiveMembershipRef = useRef<WorkspaceAccess | null>(null);
  const accessHydratedRef = useRef(false);
  const reconciledRolesKeyRef = useRef<string>('');
  const autoSwitchedAccessRef = useRef<string | null>(null);

  const [data, setData] = useState<ErpDataset>(() => loadLocalWorkspace());
  const dealsRef = useRef<Deal[]>(data.deals);
  useEffect(() => {
    dealsRef.current = data.deals;
  }, [data.deals]);
  const [quota, setQuota] = useState<QuotaCounters>({ reads: 0, writes: 0, deletes: 0 });

  const activeMembership = useMemo(
    () =>
      activeWorkspaceOwnerId
        ? sharedWorkspaces.find((w) => w.ownerId === activeWorkspaceOwnerId) ?? null
        : null,
    [activeWorkspaceOwnerId, sharedWorkspaces],
  );

  const permissions = useMemo(
    () =>
      resolveEffectiveWorkspacePermissions({
        isFirebaseSignedIn: Boolean(user),
        userUid: user?.uid ?? null,
        userEmail: user?.email ?? null,
        activeWorkspaceOwnerId,
        activeMembership,
        unlockedAdminMode,
        hasAdminSession: Boolean(adminSession),
      }),
    [user, activeWorkspaceOwnerId, activeMembership, unlockedAdminMode, adminSession],
  );

  const isPrimaryAdminEmail = permissions.isPrimaryAdmin;
  const isOwnWorkspace = permissions.isOwnWorkspace;
  const isSharedHq = permissions.isSharedHq;
  const isRevoked = permissions.isRevoked;
  const isAccessPending = permissions.isAccessPending;
  const canManageTeam = permissions.canManageTeam;
  const canEditAccess = canManageTeam && activeRole === 'owner';
  const canDeleteRecords = Boolean(canManageTeam && activeRole === 'owner');
  const canEditActiveWorkspace = permissions.canEditOperations;

  // Keep client API auth helper in sync with any active server-signed Admin Panel token
  useEffect(() => {
    setApiAdminSessionToken(adminSession?.token ?? null);
  }, [adminSession]);

  const [collectionLimits, setCollectionLimits] = useState<Partial<Record<CollectionKey, number>>>({});
  const [collectionHasMore, setCollectionHasMore] = useState<Partial<Record<CollectionKey, boolean>>>({});
  const realtimeControllerRef = useRef<WorkspaceRealtimeController | null>(null);
  const collectionLimitsRef = useRef(collectionLimits);
  collectionLimitsRef.current = collectionLimits;

  const handleLoadMoreCollection = useCallback((col: CollectionKey) => {
    setCollectionLimits((prev) => ({
      ...prev,
      [col]: (prev[col] ?? DEFAULT_COLLECTION_LIMIT) + COLLECTION_LIMIT_STEP,
    }));
  }, []);
  const notesAccess = useMemo(
    () =>
      resolveImportantNotesAccess({
        activeRole,
        canManageTeam,
        canEditOperations: canEditActiveWorkspace,
      }),
    [activeRole, canManageTeam, canEditActiveWorkspace],
  );
  const isOwnerNotesVisible = notesAccess.canView;
  const canOpenAdminPanel = Boolean(user && user.emailVerified && canManageTeam);

  const activeDashboardTab = useMemo(
    () => resolveDashboardTabFromRole(activeRole, canManageTeam),
    [activeRole, canManageTeam],
  );
  const availableDashboardTabs = useMemo(
    () => resolveAvailableDashboardTabs({ canManageTeam, activeRole }),
    [canManageTeam, activeRole],
  );
  const workspaceSwitcherOptions = useMemo(
    () =>
      buildWorkspaceSwitcherOptions({
        userUid: user?.uid ?? null,
        sharedWorkspaces,
      }),
    [user?.uid, sharedWorkspaces],
  );

  const currentOwnerDisplayName = useMemo(
    () =>
      (user?.displayName || data.profile.displayName || user?.email || 'Agency Owner')
        .trim()
        .slice(0, 100),
    [user?.displayName, user?.email, data.profile.displayName],
  );

  const ownerCandidates = useMemo(() => {
    const set = new Set<string>();
    if (currentOwnerDisplayName) set.add(currentOwnerDisplayName);
    for (const r of data.workspaceRoles) {
      if (r.role === 'owner' && r.status !== 'revoked' && r.name.trim()) {
        set.add(r.name.trim());
      }
    }
    return Array.from(set);
  }, [currentOwnerDisplayName, data.workspaceRoles]);

  const allowedSections = useMemo(
    () =>
      getEffectiveAllowedSections(
        activeRole,
        activeMembership && activeMembership.status !== 'revoked'
          ? activeMembership.allowedSections
          : undefined,
        canManageTeam && activeRole === 'owner',
      ),
    [activeRole, activeMembership, canManageTeam],
  );

  const ownerId = user
    ? activeWorkspaceOwnerId ?? DESI_MUCHADS_SHARED_WORKSPACE_ID
    : 'local_workspace';

  // Keep current view strictly within allowedSections if permissions tighten live
  useEffect(() => {
    const firstAllowed = Array.from(allowedSections)[0] ?? 'home';
    if (activeNav === 'admin' && !canOpenAdminPanel) {
      setActiveNav(firstAllowed);
      return;
    }
    if (activeNav !== 'admin' && !isSectionAllowed(activeNav, allowedSections)) {
      setActiveNav(firstAllowed);
    }
  }, [activeNav, allowedSections, canOpenAdminPanel]);

  const handleUpdateAutomationConfig = useCallback((patch: Partial<AutomationConfig>) => {
    setAutomationConfig((prev) => {
      const next = { ...prev, ...patch };
      saveAutomationConfig(next);
      return next;
    });
  }, []);

  const appendAutomationLog = useCallback(
    (category: AutomationExecutionLog['category'], ruleName: string, summary: string) => {
      setAutomationLogs((prev) =>
        [
          {
            id: generateSafeId('alog'),
            timestamp: new Date().toISOString(),
            category,
            ruleName,
            summary,
          },
          ...prev,
        ].slice(0, 50),
      );
    },
    [],
  );

  const activeRepPool = useMemo(() => {
    const names: string[] = [];
    const seen = new Set<string>();
    const addName = (raw?: string) => {
      const clean = (raw ?? '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      names.push(clean);
    };
    for (const emp of data.employeeProfiles ?? []) {
      if (emp.status === 'active') addName(emp.fullName);
    }
    for (const tm of data.teamMembers ?? []) {
      if (tm.status !== 'away') addName(tm.name);
    }
    for (const wr of data.workspaceRoles ?? []) {
      if (wr.status === 'active' && wr.role !== 'client_viewer') addName(wr.name);
    }
    if (names.length === 0) {
      addName(user?.displayName || data.profile.displayName || 'Team Rep');
    }
    return names;
  }, [data.employeeProfiles, data.teamMembers, data.workspaceRoles, user, data.profile.displayName]);

  // Track browser online / offline transitions for smooth mobile reconnection
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setSyncState((prev) => (prev === 'offline_cached' ? 'live' : prev));
    };
    const handleOffline = () => {
      setIsOnline(false);
      if (user) {
        setSyncState('offline_cached');
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [user]);

  const handleChangeActiveRole = useCallback(
    (nextRole: WorkspaceRoleType) => {
      if (!canManageTeam && activeMembership && nextRole !== activeMembership.role) {
        return;
      }
      setActiveRole(nextRole);
      try {
        window.localStorage.setItem(ACTIVE_ROLE_KEY, nextRole);
      } catch {
        // ignore
      }
      if (nextRole === 'client_viewer') {
        setActiveNav('portal');
      } else if (nextRole === 'owner') {
        setPortalClientId(null);
      }
    },
    [canManageTeam, activeMembership],
  );

  const handleSelectDashboardTab = useCallback(
    (tab: DashboardTabMode) => {
      handleChangeActiveRole(tab === 'personal_owner' ? 'owner' : 'creative_media');
    },
    [handleChangeActiveRole],
  );

  const showToast = useCallback(
    (
      text: string,
      actionLabel?: string,
      actionNav?: NavSection,
      extra?: {
        subtitle?: string;
        actionCrmTab?: 'pipeline' | 'clients' | 'sheet' | 'reminders';
        isRemoteLive?: boolean;
        variant?: 'default' | 'clock_in' | 'clock_out';
      },
    ) => {
      setToast({
        text,
        actionLabel,
        actionNav,
        subtitle: extra?.subtitle,
        actionCrmTab: extra?.actionCrmTab,
        isRemoteLive: extra?.isRemoteLive,
        variant: extra?.variant,
      });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), toast.isRemoteLive ? 8500 : 5000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Ctrl+K / Cmd+K & "/" Studio Command Palette shortcut + Escape closes popovers
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        Boolean(target) &&
        (target!.tagName === 'INPUT' ||
          target!.tagName === 'TEXTAREA' ||
          target!.tagName === 'SELECT' ||
          target!.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setNotifOpen(false);
        setCommandOpen((prev) => !prev);
      } else if (e.key === '/' && !isTyping && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setNotifOpen(false);
        setCommandOpen(true);
      } else if (e.key === 'Escape') {
        setCommandOpen(false);
        setNotifOpen(false);
      } else if (!isTyping && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'l') {
          e.preventDefault();
          openCrmTab('sheet');
        } else if (key === 'f') {
          e.preventDefault();
          openCrmTab('reminders');
        } else if (key === 't') {
          e.preventDefault();
          navigateTo('deliverables');
        } else if (key === 'd') {
          e.preventDefault();
          navigateTo('discuss');
        } else if (key === 'h') {
          e.preventDefault();
          navigateTo('home');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close Notification Center popover when clicking outside
  useEffect(() => {
    if (!notifOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [notifOpen]);

  // Reset Command Palette highlight when query or open state changes
  useEffect(() => {
    setCommandActiveIndex(0);
  }, [commandQuery, commandOpen]);

  const navigateTo = useCallback(
    (section: NavSection) => {
      if (section !== 'home' && !isSectionAllowed(section, allowedSections)) {
        showToast('Access to that section is restricted by the Desi Muchads Admin.');
        return;
      }
      if (section === 'home') {
        setNavHistory([]);
      } else if (section !== activeNav) {
        setNavHistory((prev) => [
          ...prev.slice(-29),
          { nav: activeNav, crmSubTab: activeNav === 'crm' ? crmSubTab : undefined },
        ]);
      }
      setActiveNav(section);
      setCommandOpen(false);
      setNotifOpen(false);
      setCommandQuery('');
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
    },
    [allowedSections, showToast, activeNav, crmSubTab],
  );

  const openCrmTab = useCallback(
    (subTab: 'pipeline' | 'clients' | 'sheet' | 'reminders') => {
      if (activeNav !== 'crm' || crmSubTab !== subTab) {
        setNavHistory((prev) => [
          ...prev.slice(-29),
          { nav: activeNav, crmSubTab: activeNav === 'crm' ? crmSubTab : undefined },
        ]);
      }
      setCrmSubTab(subTab);
      if (activeNav !== 'crm') {
        setActiveNav('crm');
      }
      setCommandOpen(false);
      setNotifOpen(false);
      setCommandQuery('');
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
    },
    [activeNav, crmSubTab],
  );

  const goBack = useCallback(() => {
    setCommandOpen(false);
    setNotifOpen(false);
    setNavHistory((prev) => {
      for (let i = prev.length - 1; i >= 0; i -= 1) {
        const entry = prev[i];
        const allowed =
          entry.nav === 'home' ||
          (entry.nav === 'admin' ? canOpenAdminPanel : isSectionAllowed(entry.nav, allowedSections));
        if (allowed) {
          setActiveNav(entry.nav);
          if (entry.nav === 'crm' && entry.crmSubTab) {
            setCrmSubTab(entry.crmSubTab);
          }
          return prev.slice(0, i);
        }
      }
      const fallback = isSectionAllowed('home', allowedSections)
        ? 'home'
        : Array.from(allowedSections)[0] ?? 'home';
      setActiveNav(fallback);
      return [];
    });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [allowedSections, canOpenAdminPanel]);

  const bumpQuota = useCallback((delta: Partial<QuotaCounters>) => {
    setQuota((prev) => ({
      reads: prev.reads + (delta.reads ?? 0),
      writes: prev.writes + (delta.writes ?? 0),
      deletes: prev.deletes + (delta.deletes ?? 0),
    }));
  }, []);

  const actorLabel = useMemo(
    () =>
      formatActorLabel(
        user?.displayName || adminSession?.username || data.profile.displayName,
        user?.email || (unlockedAdminMode ? 'admin@desimuchads.local' : data.profile.email),
      ),
    [
      user?.displayName,
      user?.email,
      adminSession?.username,
      unlockedAdminMode,
      data.profile.displayName,
      data.profile.email,
    ],
  );

  const emitLiveChange = useCallback(
    (
      recordType: string,
      recordId: string,
      recordTitle: string,
      message: string,
      channel: ChatterLog['channel'] = 'record-note',
    ) => {
      const safe = sanitizeLiveLogFields({
        recordType,
        recordId,
        recordTitle,
        author: actorLabel,
        message,
      });
      const rec: ChatterLog = {
        id: generateSafeId('cht'),
        ownerId,
        channel,
        recordType: safe.recordType,
        recordId: safe.recordId,
        recordTitle: safe.recordTitle,
        author: safe.author,
        message: safe.message,
        logType: 'note',
        activityDueDate: '',
        done: false,
        updatedAtMs: Date.now(),
      };
      localEmittedLogIdsRef.current.add(rec.id);
      seenLogIdsRef.current.add(rec.id);
      setData((prev) => ({
        ...prev,
        chatterLogs: [rec, ...prev.chatterLogs.filter((l) => l.id !== rec.id)],
      }));
      if (user && user.emailVerified) {
        void createFirestoreRecord('chatterLogs', rec, bumpQuota).catch(() => {
          // Best-effort live audit log; primary record mutation already succeeded
        });
      }
    },
    [actorLabel, ownerId, user, bumpQuota],
  );

  const persistCloud = useCallback(
    async (
      task: () => Promise<void>,
      fallbackMsg = 'Could not sync change to Firebase.',
    ): Promise<boolean> => {
      if (!user) return true;
      if (!user.emailVerified) {
        setSyncState('unverified_email');
        setAuthError(
          'Your email is not verified yet. Click the verification link in your inbox (then tap "I Verified — Sync Now") or sign in with Google for instant Firebase sync.',
        );
        return false;
      }
      setSyncState('saving');
      try {
        await task();
        setSyncState('live');
        return true;
      } catch (err) {
        const classified = classifySyncError(err, user.emailVerified, fallbackMsg, {
          operation: 'write',
        });
        setSyncState(classified.kind === 'offline' ? 'offline_cached' : 'error');
        setAuthError(classified.message);
        return false;
      }
    },
    [user],
  );

  const handleChangeMrrGoal = useCallback(
    (nextGoal: number) => {
      const safe = Math.max(1000, Math.round(nextGoal));
      setMrrGoal(safe);
      try {
        window.localStorage.setItem(MRR_GOAL_KEY, String(safe));
      } catch {
        // ignore
      }
      if (user && canManageTeam) {
        void persistCloud(
          () =>
            saveWorkspaceSettingsInFirestore(
              ownerId,
              {
                ownerId,
                agencyName: data.profile.agencyName,
                currency: data.profile.currency,
                defaultTaxRate: data.profile.defaultTaxRate,
                targetUtilization: data.profile.targetUtilization,
                mrrGoal: safe,
                studioTheme: DEFAULT_STUDIO_THEME,
                ...billingMeta,
              },
              bumpQuota,
            ),
          'Could not save MRR goal to Firebase.',
        );
      }
    },
    [user, canManageTeam, ownerId, data.profile, billingMeta, bumpQuota, persistCloud],
  );

  // Persist local workspace whenever signed out
  useEffect(() => {
    if (!authReady || user) return;
    try {
      window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(data));
    } catch {
      // ignore storage quota errors
    }
  }, [data, authReady, user]);

  const refreshCloudWorkspace = useCallback(
    async (firebaseUser: User, explicitWorkspaceOwnerId?: string) => {
      setLoadingCloud(true);
      setAuthError(null);
      try {
        if (!firebaseUser.emailVerified) {
          setSyncState('unverified_email');
          setActiveWorkspaceOwnerId(DESI_MUCHADS_SHARED_WORKSPACE_ID);
          if (firebaseUser.email) {
            const existingAct = await fetchMyEmployeeActivation(firebaseUser.uid, bumpQuota);
            if (existingAct) {
              setMyActivation(existingAct);
            } else {
              try {
                const queuedRaw = window.localStorage.getItem(PENDING_ACTIVATION_STORAGE_KEY);
                const parsed = queuedRaw
                  ? (JSON.parse(queuedRaw) as {
                      uid?: string;
                      fullName?: string;
                      phone?: string;
                      department?: string;
                      employeeCode?: string;
                    })
                  : null;
                const safe = buildSafeActivationPayload({
                  ownerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
                  uid: firebaseUser.uid,
                  employeeCode:
                    parsed?.uid === firebaseUser.uid && parsed.employeeCode
                      ? parsed.employeeCode
                      : deriveEmployeeIdCode(firebaseUser.email),
                  fullName:
                    (parsed?.uid === firebaseUser.uid && parsed.fullName) ||
                    firebaseUser.displayName ||
                    firebaseUser.email.split('@')[0],
                  email: firebaseUser.email,
                  phone: parsed?.uid === firebaseUser.uid ? parsed.phone : '',
                  department: parsed?.uid === firebaseUser.uid ? parsed.department : 'Account Mgmt',
                  authProvider: firebaseUser.providerData.some((p) => p.providerId === 'google.com')
                    ? 'google'
                    : 'password',
                  emailVerified: false,
                });
                const saved = await upsertSelfEmployeeActivation(safe, bumpQuota);
                setMyActivation(saved);
                window.localStorage.removeItem(PENDING_ACTIVATION_STORAGE_KEY);
              } catch {
                // non-fatal background activation sync
              }
            }
          }
          setLoadingCloud(false);
          return;
        }

        setSyncState('connecting');

        // 1. Discover any explicit Admin RBAC memberships (for desi_muchads_hq or external workspaces)
        const memberships = firebaseUser.email
          ? await fetchAccessibleWorkspaces(firebaseUser.email, bumpQuota, [
              DESI_MUCHADS_SHARED_WORKSPACE_ID,
              initialUrl.invitedWorkspaceId ?? '',
              loadSavedWorkspaceId(firebaseUser.uid) ?? '',
            ])
          : [];
        setSharedWorkspaces(memberships);

        // 2. Resolve target workspace — defaults ALL signed-in Google & Email accounts to shared desi_muchads_hq
        const resolution = resolveTargetWorkspaceOwnerId({
          currentUserUid: firebaseUser.uid,
          explicitWorkspaceOwnerId,
          invitedWorkspaceIdFromUrl: initialUrl.invitedWorkspaceId,
          savedWorkspaceOwnerId: loadSavedWorkspaceId(firebaseUser.uid),
          currentActiveWorkspaceOwnerId: activeWorkspaceOwnerIdRef.current,
          memberships,
        });

        if (resolution.missingInviteWarning) {
          setAuthError(
            `Your account (${firebaseUser.email ?? 'unknown'}) is not yet on the invited team list for that workspace. Opened shared Desi Muchads HQ instead.`,
          );
        }

        const { targetOwnerId, matchedMembership } = resolution;
        activeWorkspaceOwnerIdRef.current = targetOwnerId;
        setActiveWorkspaceOwnerId(targetOwnerId);
        saveLastWorkspaceId(firebaseUser.uid, targetOwnerId);
        prevActiveMembershipRef.current = matchedMembership;
        autoSwitchedAccessRef.current = null;

        const resolvedPerms = resolveEffectiveWorkspacePermissions({
          isFirebaseSignedIn: true,
          userUid: firebaseUser.uid,
          userEmail: firebaseUser.email ?? null,
          activeWorkspaceOwnerId: targetOwnerId,
          activeMembership: matchedMembership,
          unlockedAdminMode: false,
          hasAdminSession: Boolean(adminSessionRef.current),
        });

        if (resolvedPerms.isRevoked || resolvedPerms.isAccessPending) {
          setActiveRole('client_viewer');
          setLocalPendingCount(0);
          setCollectionLimits({});
          setCollectionHasMore({});
          setSyncState('live');
          if (resolvedPerms.isAccessPending && firebaseUser.email) {
            try {
              const isGoogle = firebaseUser.providerData.some(
                (p) => p.providerId === 'google.com',
              );
              const existingAct = await fetchMyEmployeeActivation(firebaseUser.uid, bumpQuota);
              if (existingAct) {
                if (existingAct.status === 'pending_approval' && !existingAct.emailVerified) {
                  await updateMyEmployeeActivation(
                    firebaseUser.uid,
                    { emailVerified: true },
                    bumpQuota,
                  );
                  setMyActivation({ ...existingAct, emailVerified: true });
                } else {
                  setMyActivation(existingAct);
                }
              } else {
                const safe = buildSafeActivationPayload({
                  ownerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
                  uid: firebaseUser.uid,
                  employeeCode: deriveEmployeeIdCode(firebaseUser.email),
                  fullName: firebaseUser.displayName || firebaseUser.email.split('@')[0],
                  email: firebaseUser.email,
                  phone: '',
                  department: 'Account Mgmt',
                  authProvider: isGoogle ? 'google' : 'password',
                  emailVerified: true,
                });
                const saved = await upsertSelfEmployeeActivation(safe, bumpQuota);
                setMyActivation(saved);
              }
            } catch {
              // non-fatal activation sync
            }
          }
          if (resolvedPerms.isRevoked) {
            setAuthError(
              `Your access to ${matchedMembership?.agencyName ?? 'Desi Muchads HQ'} is currently suspended. Contact an admin or switch to your Personal Workspace.`,
            );
          }
          setLoadingCloud(false);
          return;
        }

        // Apply resolved role & portal scope immediately before loading collections
        // so lazy listeners and Home tab routing never flicker with a stale cached role.
        setActiveRole(resolvedPerms.effectiveRole);
        try {
          window.localStorage.setItem(ACTIVE_ROLE_KEY, resolvedPerms.effectiveRole);
        } catch {
          // ignore
        }
        if (matchedMembership && matchedMembership.role === 'client_viewer') {
          setActiveNav('portal');
          if (matchedMembership.assignedClientIds.length > 0) {
            setPortalClientId(matchedMembership.assignedClientIds[0]);
          }
        } else {
          setPortalClientId(null);
        }

        const loaded = await loadWorkspaceFromFirestore(
          targetOwnerId,
          firebaseUser.uid,
          firebaseUser.email ?? '',
          firebaseUser.displayName ?? 'Agency Owner',
          bumpQuota,
          resolvedPerms.canManageTeam,
          resolvedPerms.effectiveRole !== 'client_viewer',
          [],
        );
        setData(loaded.dataset);
        if (loaded.settings.mrrGoal >= 1000) {
          setMrrGoal(loaded.settings.mrrGoal);
        }
        setBillingMeta({
          gstin: loaded.settings.gstin ?? '',
          upiId: loaded.settings.upiId ?? '',
          bankDetails: loaded.settings.bankDetails ?? '',
          agencyAddress: loaded.settings.agencyAddress ?? '',
          agencyPhone: loaded.settings.agencyPhone ?? '',
        });

        // Offer 1-click upload of any unsynced local records into the active cloud workspace
        const localSnap = loadLocalWorkspace();
        const localCount = countDatasetRecords(localSnap);
        setLocalPendingCount(
          shouldOfferLocalMerge(localCount, resolvedPerms.canEditOperations) ? localCount : 0,
        );
        setLastSyncedAt(Date.now());
        setSyncState('live');
      } catch (err) {
        const classified = classifySyncError(
          err,
          firebaseUser.emailVerified,
          'Could not load cloud records. Please check your connection and retry.',
          { operation: 'read', area: 'workspace' },
        );
        setSyncState(classified.kind === 'offline' ? 'offline_cached' : 'error');
        setAuthError(classified.message);
      } finally {
        setLoadingCloud(false);
      }
    },
    [bumpQuota, initialUrl.invitedWorkspaceId],
  );

  useEffect(() => {
    const fallbackTimer = window.setTimeout(() => {
      setAuthReady(true);
    }, 2000);
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      window.clearTimeout(fallbackTimer);
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        // Real Firebase user permissions always take precedence over local unlocked mode
        setUnlockedAdminMode(false);
        void refreshCloudWorkspace(nextUser);
      } else {
        setSyncState('local_only');
        setSharedWorkspaces([]);
        setActiveWorkspaceOwnerId(null);
        setLocalPendingCount(0);
        setLastSyncedAt(null);
        prevActiveMembershipRef.current = null;
        accessHydratedRef.current = false;
        setMyActivation(null);
        setEmployeeActivations([]);
        setData(loadLocalWorkspace());
      }
    });
    return () => {
      window.clearTimeout(fallbackTimer);
      unsubscribe();
    };
  }, [refreshCloudWorkspace]);

  // Real-time Firestore onSnapshot listener on the signed-in user's workspaceAccess docs
  // so role promotions, section toggles, assigned clients, and revocations take effect LIVE
  const userUid = user?.uid ?? null;
  const userEmail = user?.email ?? null;
  const userEmailVerified = Boolean(user?.emailVerified);
  useEffect(() => {
    if (!authReady || !userUid || !userEmail || !userEmailVerified) {
      return;
    }

    accessHydratedRef.current = false;
    const unsubscribeAccess = subscribeToUserWorkspaceAccess(userEmail, {
      onAccessList: (memberships, meta) => {
        // Ignore empty IndexedDB cache snapshots if we already verified a membership via direct getDoc
        if (meta.fromCache && memberships.length === 0 && prevActiveMembershipRef.current) {
          return;
        }

        setSharedWorkspaces(memberships);
        if (!meta.fromCache) {
          setLastSyncedAt(Date.now());
        }

        const currentTargetId = activeWorkspaceOwnerId ?? DESI_MUCHADS_SHARED_WORKSPACE_ID;
        const nextMembership =
          memberships.find((m) => m.ownerId === currentTargetId) ?? null;

        // If user is waiting in a workspace without a membership (e.g. Access Pending on HQ)
        // and an invite for another workspace arrives live, switch into it automatically.
        if (!nextMembership) {
          const firstValidOther = memberships.find(
            (m) => m.status !== 'revoked' && m.ownerId !== currentTargetId,
          );
          if (
            firstValidOther &&
            currentTargetId !== userUid &&
            userEmail.trim().toLowerCase() !== PRIMARY_ADMIN_EMAIL &&
            autoSwitchedAccessRef.current !== firstValidOther.ownerId &&
            userRef.current
          ) {
            autoSwitchedAccessRef.current = firstValidOther.ownerId;
            void refreshCloudWorkspace(userRef.current, firstValidOther.ownerId);
            return;
          }
        } else {
          autoSwitchedAccessRef.current = null;
        }

        if (!accessHydratedRef.current) {
          prevActiveMembershipRef.current = nextMembership;
          accessHydratedRef.current = true;
          return;
        }

        const diff = detectAccessPermissionChange(
          prevActiveMembershipRef.current,
          nextMembership,
        );
        prevActiveMembershipRef.current = nextMembership;

        if (!diff.changed) return;

        const nextPerms = resolveEffectiveWorkspacePermissions({
          isFirebaseSignedIn: true,
          userUid,
          userEmail,
          activeWorkspaceOwnerId: currentTargetId,
          activeMembership: nextMembership,
          unlockedAdminMode: false,
          hasAdminSession: Boolean(adminSessionRef.current),
        });

        setActiveRole(nextPerms.effectiveRole);

        if (nextPerms.isRevoked) {
          setAuthError(diff.summary);
          showToast(diff.summary, 'Settings', 'settings', {
            subtitle: 'Live access change from workspace admin',
            isRemoteLive: true,
          });
          return;
        }

        if (diff.kind === 'restored' || diff.kind === 'granted') {
          setAuthError(null);
          if (userRef.current) {
            void refreshCloudWorkspace(userRef.current, currentTargetId);
          }
        }

        if (nextMembership?.role === 'client_viewer') {
          setActiveNav('portal');
          if (nextMembership.assignedClientIds.length > 0) {
            setPortalClientId(nextMembership.assignedClientIds[0]);
          }
        } else if (diff.kind === 'role_changed' || diff.kind === 'removed') {
          setPortalClientId(null);
        }

        showToast(diff.summary, undefined, undefined, {
          subtitle: 'Live Firebase permission update',
          isRemoteLive: true,
        });
      },
      onQuota: bumpQuota,
      onError: () => {
        // Non-fatal; workspace collection listeners surface connectivity state
      },
    });

    return () => {
      unsubscribeAccess();
    };
  }, [
    authReady,
    userUid,
    userEmail,
    userEmailVerified,
    activeWorkspaceOwnerId,
    bumpQuota,
    showToast,
    refreshCloudWorkspace,
  ]);

  // Self-heal: whenever an owner/admin views or loads workspaceRoles, backfill any missing
  // `workspaceAccess/{ownerId}__{emailLower}` gate documents so invited owners are never blocked.
  useEffect(() => {
    if (!authReady || !userUid || !userEmailVerified || (!canEditAccess && !isPrimaryAdminEmail)) return;
    if (!activeWorkspaceOwnerId || data.workspaceRoles.length === 0) return;

    const fingerprint = `${activeWorkspaceOwnerId}::${data.workspaceRoles
      .map(
        (r) =>
          `${r.id}:${r.email.toLowerCase()}:${r.role}:${r.status}:${(r.allowedSections ?? []).slice().sort().join(',')}:${(r.assignedClientIds ?? []).slice().sort().join(',')}`,
      )
      .sort()
      .join('|')}`;
    if (reconciledRolesKeyRef.current === fingerprint) return;
    reconciledRolesKeyRef.current = fingerprint;

    void reconcileWorkspaceAccessFromRoles(
      activeWorkspaceOwnerId,
      data.profile.agencyName,
      data.workspaceRoles,
      bumpQuota,
    );
  }, [
    authReady,
    userUid,
    userEmailVerified,
    canEditAccess,
    activeWorkspaceOwnerId,
    data.workspaceRoles,
    data.profile.agencyName,
    bumpQuota,
  ]);

  // Real-time quota-safe Firestore listeners: subscribe only to the active ERP module's
  // collections and cleanly unsubscribe when switching views or roles.
  useEffect(() => {
    if (
      !authReady ||
      !userUid ||
      !userEmailVerified ||
      !activeWorkspaceOwnerId ||
      isRevoked ||
      isAccessPending
    ) {
      realtimeControllerRef.current?.destroy();
      realtimeControllerRef.current = null;
      return;
    }

    chatterHydratedRef.current = false;
    seenLogIdsRef.current = new Set();
    ownerNotesHydratedRef.current = false;
    seenOwnerNoteIdsRef.current = new Set();
    ownerNoteSignaturesRef.current = new Map();

    const controller = createWorkspaceRealtimeController(
      activeWorkspaceOwnerId,
      {
        onCollectionData: (colName, items, meta) => {
          setCollectionHasMore((prev) => {
            const nextVal = Boolean(meta.hasMore);
            return prev[colName] === nextVal ? prev : { ...prev, [colName]: nextVal };
          });
          if (colName === 'ownerNotes') {
            const incomingOwnerNotes = items as unknown as OwnerNote[];
            if (!ownerNotesHydratedRef.current) {
              for (const n of incomingOwnerNotes) {
                seenOwnerNoteIdsRef.current.add(n.id);
                ownerNoteSignaturesRef.current.set(n.id, buildOwnerNoteSignature(n));
              }
              ownerNotesHydratedRef.current = true;
            } else if (!meta.hasPendingWrites && notesAccess.canView) {
              const remoteChanges = findRemoteOwnerNoteChanges(
                incomingOwnerNotes,
                ownerNoteSignaturesRef.current,
                localEmittedOwnerNoteSigsRef.current,
              );
              const nextSigMap = new Map<string, string>();
              for (const n of incomingOwnerNotes) {
                seenOwnerNoteIdsRef.current.add(n.id);
                nextSigMap.set(n.id, buildOwnerNoteSignature(n));
              }
              ownerNoteSignaturesRef.current = nextSigMap;
              if (remoteChanges.length > 0) {
                const latestChange = remoteChanges[0];
                const latestNote = latestChange.note;
                const pMeta = getOwnerPriorityMeta(resolveOwnerNotePriority(latestNote));
                const verb = latestChange.trigger === 'created' ? 'Posted' : 'Updated';
                showToast(
                  `[${pMeta.code} ${latestNote.severity === 'urgent' ? 'URGENT' : 'NOTE'} · ${verb}] ${latestNote.title}`,
                  'View Board',
                  'home',
                  {
                    subtitle: `By ${latestNote.handledBy || latestNote.createdBy} · ${latestNote.category}`,
                    isRemoteLive: true,
                  },
                );
                void sendAppPushNotification({
                  title: `${pMeta.code} Important Note ${verb}`,
                  body: `${latestNote.title} (${latestNote.category} · ${latestNote.handledBy || latestNote.createdBy})`,
                  tag: `owner-note-${latestNote.id}`,
                  requireInteraction:
                    latestNote.severity === 'urgent' ||
                    resolveOwnerNotePriority(latestNote) === 'p1_critical',
                });
              }
            }
          }
          if (colName === 'chatterLogs') {
            const incomingLogs = items as unknown as ChatterLog[];
            if (!chatterHydratedRef.current) {
              for (const log of incomingLogs) {
                seenLogIdsRef.current.add(log.id);
              }
              chatterHydratedRef.current = true;
            } else if (!meta.hasPendingWrites) {
              const remoteChanges = findNewRemoteActivityLogs(
                incomingLogs,
                seenLogIdsRef.current,
                localEmittedLogIdsRef.current,
              );
              for (const log of incomingLogs) {
                seenLogIdsRef.current.add(log.id);
              }
              if (remoteChanges.length > 0) {
                const latest = remoteChanges[0];
                const target = mapRecordTypeToNav(latest.recordType);
                const extraCount =
                  remoteChanges.length > 1 ? ` (+${remoteChanges.length - 1} more)` : '';
                showToast(
                  `${latest.author}: ${latest.message}${extraCount}`,
                  `View ${target.label}`,
                  target.nav,
                  {
                    subtitle: `Live change synced · ${latest.recordTitle || target.label}`,
                    actionCrmTab: target.crmSubTab,
                    isRemoteLive: true,
                  },
                );
              }
            }
          }
          setData((prev) => ({
            ...prev,
            [colName]: items,
          }));
          if (!meta.fromCache) {
            setLastSyncedAt(Date.now());
          }
          setSyncState(
            meta.hasPendingWrites ? 'saving' : meta.fromCache ? 'offline_cached' : 'live',
          );
        },
        onSettingsData: (settings, meta) => {
          if (settings.mrrGoal >= 1000) {
            setMrrGoal(settings.mrrGoal);
          }
          setBillingMeta({
            gstin: settings.gstin ?? '',
            upiId: settings.upiId ?? '',
            bankDetails: settings.bankDetails ?? '',
            agencyAddress: settings.agencyAddress ?? '',
            agencyPhone: settings.agencyPhone ?? '',
          });
          setData((prev) => ({
            ...prev,
            profile: {
              ...prev.profile,
              agencyName: normalizeAgencyBrandName(settings.agencyName),
              currency: settings.currency,
              defaultTaxRate: settings.defaultTaxRate,
              targetUtilization: settings.targetUtilization,
            },
          }));
          if (!meta.fromCache) {
            setLastSyncedAt(Date.now());
          }
          setSyncState(
            meta.hasPendingWrites ? 'saving' : meta.fromCache ? 'offline_cached' : 'live',
          );
        },
        onQuota: bumpQuota,
        onError: (path, err) => {
          const classified = classifySyncError(
            err,
            userEmailVerified,
            'Live Firebase sync paused. Check your connection or sign in again.',
            { operation: 'sync', area: path },
          );
          setSyncState(classified.kind === 'offline' ? 'offline_cached' : 'error');
          setAuthError(classified.message);
        },
      },
      {
        callerEmail: userEmail ?? '',
        canReadAllEmployeeProfiles: canManageTeam,
        canReadOwnerNotes: notesAccess.canView,
        isClientViewer: activeRole === 'client_viewer',
        assignedClientIds: activeMembership?.assignedClientIds,
      },
    );

    realtimeControllerRef.current = controller;
    controller.sync(
      getCollectionsForNav(activeNav, {
        dashboardTab: activeDashboardTab,
        canManageTeam,
        canViewOwnerNotes: notesAccess.canView,
      }),
      collectionLimitsRef.current,
    );

    return () => {
      controller.destroy();
      if (realtimeControllerRef.current === controller) {
        realtimeControllerRef.current = null;
      }
    };
  }, [
    authReady,
    userUid,
    userEmail,
    userEmailVerified,
    activeWorkspaceOwnerId,
    isRevoked,
    isAccessPending,
    canManageTeam,
    activeRole,
    notesAccess.canView,
    (activeMembership?.assignedClientIds ?? []).join('|'),
    bumpQuota,
    showToast,
  ]);

  // Diff active listeners whenever the user navigates modules, switches Home tabs, or clicks "Load More (+100)"
  useEffect(() => {
    const controller = realtimeControllerRef.current;
    if (!controller) return;
    controller.sync(
      getCollectionsForNav(activeNav, {
        dashboardTab: activeDashboardTab,
        canManageTeam,
        canViewOwnerNotes: notesAccess.canView,
      }),
      collectionLimits,
    );
  }, [activeNav, activeDashboardTab, canManageTeam, notesAccess.canView, collectionLimits]);

  const handleCheckEmailVerification = async () => {
    if (!auth.currentUser) return;
    setCheckingVerify(true);
    setAuthError(null);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const refreshedUser = auth.currentUser;
      if (refreshedUser.emailVerified) {
        setUser(refreshedUser);
        try {
          await updateMyEmployeeActivation(
            refreshedUser.uid,
            { emailVerified: true },
            bumpQuota,
          );
          setMyActivation((prev) => (prev ? { ...prev, emailVerified: true } : prev));
        } catch {
          // non-fatal
        }
        await refreshCloudWorkspace(refreshedUser);
        showToast('Email verified! Your Employee ID is updated for Admin activation.');
      } else {
        showToast('Email is not verified yet. Open the verification email in your inbox and click the link first.');
      }
    } catch {
      setAuthError('Could not check verification status. Please try signing in again.');
    } finally {
      setCheckingVerify(false);
    }
  };

  const handleResendVerification = async () => {
    setResendingVerify(true);
    try {
      await resendCurrentUserVerificationEmail();
      showToast('Verification email resent! Check your inbox and spam folder.');
    } catch {
      setAuthError('Could not resend verification email right now. Please wait a minute and retry.');
    } finally {
      setResendingVerify(false);
    }
  };

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      if (msg.includes('popup-closed-by-user')) {
        return;
      }
      let friendly = 'Google sign-in failed. Allow popups for this workspace and try again.';
      if (msg.includes('auth/unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        friendly = `Authorize "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`;
      } else if (msg.includes('auth/popup-blocked')) {
        friendly = 'Sign-in popup was blocked by your browser. Allow popups for this site and retry.';
      } else if (msg.includes('auth/operation-not-allowed')) {
        friendly = 'Google sign-in is disabled in Firebase Console → Authentication → Sign-in method.';
      } else if (msg.includes('auth/network-request-failed')) {
        friendly = 'Network error reaching Google/Firebase Auth. Check your connection and retry.';
      }
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    setAuthError(null);
    try {
      await signInWithEmailPassword(email, password);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      if (raw.includes('operation-not-allowed')) {
        throw new Error(
          'Email/Password sign-in is not yet enabled in Firebase Console → Authentication → Sign-in method. Use Google Sign-In or enable Email/Password.',
        );
      }
      if (raw.includes('invalid-credential') || raw.includes('wrong-password') || raw.includes('user-not-found')) {
        throw new Error('Incorrect email or password. Double-check your credentials or reset your password.');
      }
      if (raw.includes('too-many-requests')) {
        throw new Error('Too many failed sign-in attempts. Please wait a few minutes before retrying.');
      }
      throw new Error('Email sign-in failed. Please verify your email and password.');
    }
  };

  const handleEmailRegister = async (
    name: string,
    email: string,
    password: string,
    meta?: { phone?: string; department?: Department; employeeCode?: string },
  ) => {
    setAuthError(null);
    const cleanEmail = email.trim().toLowerCase();
    const chosenEmployeeCode =
      meta?.employeeCode && meta.employeeCode.trim().length >= 3
        ? meta.employeeCode.trim().toUpperCase()
        : deriveEmployeeIdCode(cleanEmail);
    try {
      const cred = await registerWithEmailPassword(name, cleanEmail, password);
      const safe = buildSafeActivationPayload({
        ownerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
        uid: cred.user.uid,
        employeeCode: chosenEmployeeCode,
        fullName: name.trim(),
        email: cleanEmail,
        phone: meta?.phone ?? '',
        department: meta?.department ?? 'Account Mgmt',
        authProvider: 'password',
        emailVerified: Boolean(cred.user.emailVerified),
        onboardingCompleted: Boolean(meta?.phone?.trim()),
      });
      try {
        // Persist safe non-password metadata briefly so onboarding retries seamlessly if offline
        window.localStorage.setItem(PENDING_ACTIVATION_STORAGE_KEY, JSON.stringify(safe));
      } catch {
        // ignore storage quota errors
      }
      try {
        const saved = await upsertSelfEmployeeActivation(safe, bumpQuota);
        setMyActivation(saved);
        try {
          window.localStorage.removeItem(PENDING_ACTIVATION_STORAGE_KEY);
        } catch {
          // ignore
        }
      } catch {
        setMyActivation(safe);
      }
      showToast(
        `Account created! Employee ID ${safe.employeeCode} registered & sent to Admin Panel.`,
      );
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      if (raw.includes('operation-not-allowed')) {
        throw new Error(
          'Email/Password registration is not yet enabled in Firebase Console → Authentication → Sign-in method.',
        );
      }
      if (raw.includes('email-already-in-use')) {
        throw new Error('An account with this email already exists. Switch to Sign In instead.');
      }
      if (raw.includes('weak-password')) {
        throw new Error('Password is too weak. Use at least 8 characters with letters and numbers.');
      }
      throw new Error('Could not create account. Please try again.');
    }
  };

  const handlePasswordReset = async (email: string) => {
    try {
      await requestEmailPasswordReset(email);
    } catch {
      throw new Error('Could not send reset email. Check the email address and try again.');
    }
  };

  // Real-time subscription for Admin/Owner to view new employee activations live
  useEffect(() => {
    if (!user || !user.emailVerified || !canManageTeam) {
      setEmployeeActivations([]);
      return;
    }
    const unsub = subscribeEmployeeActivations(
      DESI_MUCHADS_SHARED_WORKSPACE_ID,
      (rows) => setEmployeeActivations(rows),
      () => {
        // non-fatal listener notice
      },
    );
    return () => unsub();
  }, [user, canManageTeam]);

  // Real-time self listener: auto-unlock employee screen the instant Admin approves
  useEffect(() => {
    if (!user || !isAccessPending) return undefined;
    const unsub = subscribeMyEmployeeActivation(
      user.uid,
      (record) => {
        if (!record) return;
        setMyActivation(record);
        if (record.status === 'approved' && user.emailVerified) {
          showToast(
            `Approved! Welcome to ${data.profile.agencyName}, ${record.fullName} (${record.employeeCode}).`,
            'clock_in',
          );
          if (user.email && !hasSeenWelcomeTour(user.email)) {
            setShowWelcomeTour(true);
          }
          void refreshCloudWorkspace(user, DESI_MUCHADS_SHARED_WORKSPACE_ID);
        }
      },
      () => {
        // non-fatal listener notice
      },
    );
    return () => unsub();
  }, [user, isAccessPending, data.profile.agencyName]);

  // Trigger First-Login Welcome Tour once when a newly approved employee enters
  useEffect(() => {
    if (
      user &&
      user.email &&
      user.emailVerified &&
      !isAccessPending &&
      !isPrimaryAdminEmail &&
      myActivation?.status === 'approved' &&
      !hasSeenWelcomeTour(user.email)
    ) {
      setShowWelcomeTour(true);
    }
  }, [user, isAccessPending, isPrimaryAdminEmail, myActivation?.status]);

  const handleSaveOnboardingDetails = async (patch: {
    fullName: string;
    phone: string;
    department: Department;
    onboardingCompleted: boolean;
  }) => {
    if (!user || !user.email) {
      throw new Error('Please sign in first.');
    }
    const safe = buildSafeActivationPayload({
      ownerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
      uid: user.uid,
      employeeCode: myActivation?.employeeCode || deriveEmployeeIdCode(user.email),
      fullName: patch.fullName,
      email: user.email,
      phone: patch.phone,
      department: patch.department,
      authProvider: user.providerData.some((p) => p.providerId === 'google.com')
        ? 'google'
        : 'password',
      emailVerified: Boolean(user.emailVerified),
      onboardingCompleted: patch.onboardingCompleted,
    });
    const saved = await upsertSelfEmployeeActivation(safe, bumpQuota);
    setMyActivation(saved);
    showToast(`Onboarding profile saved for Employee ID ${saved.employeeCode}.`);
  };

  const handleApproveActivation = async (
    activation: EmployeeActivationRecord,
    role: WorkspaceRoleType,
    options?: {
      department?: Department;
      useDepartmentTemplate?: boolean;
      includeStarterTasks?: boolean;
    },
  ) => {
    if (!user) return;
    const cleanEmail = normalizeEmail(activation.email);
    const chosenDept = options?.department ?? activation.department;
    const useDeptTemplate = options?.useDepartmentTemplate ?? true;
    const includeStarterTasks = options?.includeStarterTasks ?? true;
    const existingRole = data.workspaceRoles.find(
      (r) => normalizeEmail(r.email) === cleanEmail,
    );
    const safeSections = useDeptTemplate
      ? resolveSectionsForActivation(role, chosenDept, true)
      : getDefaultSectionsForRole(role);
    const targetOwnerId = DESI_MUCHADS_SHARED_WORKSPACE_ID;

    if (existingRole) {
      await updateWorkspaceRoleWithAccess(
        targetOwnerId,
        data.profile.agencyName,
        existingRole,
        {
          name: activation.fullName,
          role,
          allowedSections: safeSections,
          status: 'active',
        },
        bumpQuota,
      );
      setData((prev) => ({
        ...prev,
        workspaceRoles: prev.workspaceRoles.map((r) =>
          r.id === existingRole.id
            ? { ...r, name: activation.fullName, role, allowedSections: safeSections, status: 'active' }
            : r,
        ),
      }));
    } else {
      const roleRec: WorkspaceRole = {
        id: generateSafeId('rol'),
        ownerId: targetOwnerId,
        name: activation.fullName,
        email: cleanEmail,
        role,
        assignedClientIds: [],
        allowedSections: safeSections,
        status: 'active',
      };
      await createWorkspaceRoleWithAccess(
        targetOwnerId,
        data.profile.agencyName,
        roleRec,
        bumpQuota,
      );
      setData((prev) => ({
        ...prev,
        workspaceRoles: [roleRec, ...prev.workspaceRoles],
      }));
    }

    // Ensure matching Employee Database profile exists with the same Employee ID
    const existingEmp = (data.employeeProfiles ?? []).find(
      (e) => normalizeEmail(e.email) === cleanEmail,
    );
    if (!existingEmp) {
      const existingCodes = (data.employeeProfiles ?? []).map((e) => e.employeeCode);
      const empCode = activation.employeeCode
        ? activation.employeeCode
        : generateEmployeeIdCode(existingCodes, activation.uid);
      const empRec: EmployeeProfile = {
        id: generateSafeId('emp'),
        ownerId: targetOwnerId,
        employeeCode: empCode,
        fullName: activation.fullName.slice(0, 120),
        email: cleanEmail,
        phone: activation.phone.slice(0, 40),
        department: chosenDept,
        designation: role === 'owner' ? 'Owner / Co-Owner' : role === 'client_viewer' ? 'Client Contact' : `${chosenDept} Specialist`,
        dateOfBirth: '',
        joinDate: new Date().toISOString().slice(0, 10),
        address: '',
        emergencyContact: '',
        govtIdRef: '',
        monthlySalary: 0,
        status: 'active',
        pdfFileName: '',
        pdfUploadedAt: '',
        pdfSizeBytes: 0,
        pdfSummaryText: '',
        notes: `Activated via onboarding (${activation.authProvider === 'password' ? 'Email + Password' : 'Google Sign-In'}).`,
      };
      try {
        await createFirestoreRecord('employeeProfiles', empRec, bumpQuota);
        setData((prev) => ({
          ...prev,
          employeeProfiles: [empRec, ...(prev.employeeProfiles ?? [])],
        }));
      } catch {
        // Non-fatal if employee profile already exists
      }
    }

    // Day-1 Starter Kit Automation (Welcome Calendar Event + Optional 3 Starter Tasks)
    let starterNote = '';
    if (role !== 'client_viewer') {
      const firstClient = data.clients[0] ? { id: data.clients[0].id, name: data.clients[0].name } : null;
      const kit = buildEmployeeStarterKit({
        ownerId: targetOwnerId,
        activation: { ...activation, department: chosenDept },
        todayIso: new Date().toISOString().slice(0, 10),
        firstClient,
        includeTasks: includeStarterTasks && Boolean(firstClient),
      });
      try {
        await createFirestoreRecord('calendarEvents', kit.welcomeEvent, bumpQuota);
        setData((prev) => ({
          ...prev,
          calendarEvents: [
            kit.welcomeEvent,
            ...(prev.calendarEvents ?? []).filter((ev) => ev.id !== kit.welcomeEvent.id),
          ],
        }));
        starterNote = ' + Day-1 welcome event';
      } catch {
        // non-fatal calendar event creation
      }
      if (kit.starterTasks.length > 0) {
        try {
          for (const task of kit.starterTasks) {
            await createFirestoreRecord('tasks', task, bumpQuota);
          }
          setData((prev) => ({
            ...prev,
            tasks: [
              ...kit.starterTasks,
              ...(prev.tasks ?? []).filter((t) => !kit.starterTasks.some((nt) => nt.id === t.id)),
            ],
          }));
          starterNote += ` & ${kit.starterTasks.length} starter tasks`;
        } catch {
          // non-fatal starter task creation
        }
      }
    }

    await updateEmployeeActivationAsAdmin(
      activation.uid,
      {
        department: chosenDept,
        status: 'approved',
        assignedRole: role,
        onboardingCompleted: true,
        adminNote: '',
      },
      bumpQuota,
    );
    showToast(
      `Activated ${activation.fullName} (${activation.employeeCode})${starterNote}.`,
      'clock_in',
    );
  };

  const handleRejectActivation = async (uid: string, reason = '') => {
    await updateEmployeeActivationAsAdmin(
      uid,
      { status: 'rejected', adminNote: reason.slice(0, 400) },
      bumpQuota,
    );
    showToast(reason ? 'Activation declined with note sent to employee.' : 'Activation request marked as declined.');
  };

  const handleDeleteActivation = async (uid: string) => {
    await deleteEmployeeActivation(uid, bumpQuota);
    showToast('Activation record removed.');
  };

  const handleAdminSendPasswordReset = async (targetEmail: string) => {
    try {
      await requestEmailPasswordReset(targetEmail);
      showToast(`Firebase password reset link sent to ${targetEmail}.`);
    } catch {
      showToast(`Could not send password reset email to ${targetEmail}.`);
    }
  };

  const handleAdminAuthenticated = (session: AdminSessionInfo) => {
    setAdminSession(session);
    setUnlockedAdminMode(false);
    setActiveRole('owner');
    setActiveNav('admin');
    showToast(`Signed in as ${session.username}. Desi Muchads Admin Panel unlocked.`);
  };

  const handleEnterUnlockedAdmin = (target: 'admin' | 'home' = 'admin') => {
    setUnlockedAdminMode(true);
    setActiveRole('owner');
    setActiveNav(
      target === 'home' && initialUrl.shortcutSection ? initialUrl.shortcutSection : target,
    );
    showToast('Desi Muchads Admin workspace opened (unlocked mode). Connect Google or Email to sync with Firebase.');
  };

  const handleAdminUnlocked = useCallback((session: AdminSessionInfo) => {
    setAdminSession(session);
  }, []);

  const handleLockAdminPanel = async () => {
    if (adminSession && adminSession.authMode !== 'firebase_owner') {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminSession.token}` },
        });
      } catch {
        // best-effort server token revocation
      }
    }
    setAdminSession(null);
    showToast('Admin Panel locked. Password required to re-enter.');
  };

  const handleRevokeAllAdminSessions = async () => {
    if (adminSession) {
      if (adminSession.authMode !== 'firebase_owner') {
        try {
          await fetch('/api/auth/revoke-all', {
            method: 'POST',
            headers: { Authorization: `Bearer ${adminSession.token}` },
          });
        } catch {
          // best-effort server revocation
        }
      }
      setAdminSession(null);
      if (!user) {
        setActiveNav('home');
      }
      showToast('All active Admin Panel sessions were revoked.');
    }
  };

  const handleSignOut = async () => {
    if (adminSession) {
      if (adminSession.authMode !== 'firebase_owner') {
        try {
          await fetch('/api/auth/logout', {
            method: 'POST',
            headers: { Authorization: `Bearer ${adminSession.token}` },
          });
        } catch {
          // best-effort logout
        }
      }
      setAdminSession(null);
    }
    setUnlockedAdminMode(false);
    if (user) {
      await signOut(auth);
    }
    setSharedWorkspaces([]);
    setActiveWorkspaceOwnerId(null);
    setLocalPendingCount(0);
    setCollectionLimits({});
    setCollectionHasMore({});
    setActiveRole('owner');
    setActiveNav('home');
    setData(loadLocalWorkspace());
  };

  const handleSwitchWorkspace = async (targetOwnerId: string) => {
    if (!user) return;
    await refreshCloudWorkspace(user, targetOwnerId);
    showToast(
      targetOwnerId === user.uid
        ? 'Switched back to your personal workspace.'
        : 'Switched to shared team workspace.',
    );
  };

  const handleSyncLocalToCloud = async () => {
    if (!user || !canEditActiveWorkspace) return;
    setSyncingLocal(true);
    setAuthError(null);
    try {
      const localSnap = loadLocalWorkspace();
      await syncLocalWorkspaceToFirestore(
        ownerId,
        localSnap,
        mrrGoal,
        DEFAULT_STUDIO_THEME,
        bumpQuota,
        canManageTeam,
      );
      setLocalPendingCount(0);
      try {
        window.localStorage.setItem(
          WORKSPACE_STORAGE_KEY,
          JSON.stringify(createEmptyDataset('local_workspace')),
        );
      } catch {
        // ignore
      }
      await refreshCloudWorkspace(user, ownerId);
      showToast('All local records synced live to Desi Muchads Firebase HQ!');
    } catch (err) {
      const classified = classifySyncError(
        err,
        user.emailVerified,
        'Failed to upload local records to Firebase. Please retry.',
      );
      setAuthError(classified.message);
    } finally {
      setSyncingLocal(false);
    }
  };

  const handleClearAllData = async () => {
    setClearingData(true);
    setAuthError(null);
    try {
      if (user) {
        const cleared = await clearWorkspaceInFirestore(
          ownerId,
          data.profile,
          isOwnWorkspace,
          bumpQuota,
        );
        setData(cleared);
        showToast('All Firestore workspace records cleared.');
      } else {
        const empty = createEmptyDataset('local_workspace');
        setData(empty);
        try {
          window.localStorage.removeItem(LEGACY_SANDBOX_KEY);
          window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(empty));
        } catch {
          // ignore
        }
        showToast('All local workspace data cleared.');
      }
      setPortalClientId(null);
      setChatterCtx(null);
    } catch {
      setAuthError('Failed to clear workspace records. Please try again.');
    } finally {
      setClearingData(false);
    }
  };

  const handleImportWorkspaceBackup = async (
    restoredDataset: ErpDataset,
    summary: ParsedBackupSummary,
  ) => {
    setAuthError(null);
    if (user) {
      setSyncingLocal(true);
      try {
        await syncLocalWorkspaceToFirestore(
          ownerId,
          restoredDataset,
          mrrGoal,
          DEFAULT_STUDIO_THEME,
          bumpQuota,
          canManageTeam,
        );
        const refreshed = await loadWorkspaceFromFirestore(
          ownerId,
          user.uid,
          user.email ?? restoredDataset.profile.email,
          user.displayName ?? restoredDataset.profile.displayName,
          bumpQuota,
          canManageTeam,
        );
        setData(refreshed.dataset);
        showToast(
          `Restored ${summary.totalRecords} records from backup & synced live to Firebase.`,
        );
      } finally {
        setSyncingLocal(false);
      }
    } else {
      setData(restoredDataset);
      try {
        window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(restoredDataset));
      } catch {
        // ignore storage quota errors
      }
      showToast(
        `Restored ${summary.totalRecords} records locally. Sign in with Google or Email to sync across devices.`,
      );
    }
  };

  // --- CRUD Handlers (Unified Cloud Firestore + Local Sandbox) ---

  const handleCreateClient = async (client: Client) => {
    const existingCodes = [
      ...data.clients.map((c) => c.uniqueCode).filter(Boolean),
      ...data.deals.map((d) => d.uniqueCode).filter(Boolean),
    ] as string[];
    const uniqueCode =
      client.uniqueCode && client.uniqueCode.trim()
        ? client.uniqueCode.trim().toUpperCase()
        : generateUniqueRecordCode('CL', existingCodes);
    const record: Client = { ...client, uniqueCode, ownerId };
    const ok = await persistCloud(() => createFirestoreRecord('clients', record, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      clients: [record, ...prev.clients.filter((c) => c.id !== record.id)],
    }));
    emitLiveChange(
      'client',
      record.id,
      record.name,
      buildLiveChangeMessage(
        'Added',
        'Client',
        record.name,
        `${record.industry || 'Account'} · Status: ${record.status} · Retainer: ${record.monthlyRetainer.toLocaleString('en-IN')} ${data.profile.currency}${record.accountManager ? ` · AM: ${record.accountManager}` : ''}`,
      ),
    );
    showToast(
      user
        ? `Client "${record.name}" synced live to Firebase.`
        : `Client "${record.name}" saved on this device only. Sign in via Sync Cloud to sync across devices.`,
    );
  };

  const handleUpdateClient = async (id: string, patch: Partial<Client>) => {
    const existing = data.clients.find((c) => c.id === id);
    const ok = await persistCloud(() =>
      updateFirestoreRecord('clients', id, patch as Record<string, unknown>, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      clients: prev.clients.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
    const clientName = patch.name ?? existing?.name ?? 'Client';
    const diff = describePatchChanges(
      existing as unknown as Record<string, unknown> | undefined,
      patch as Record<string, unknown>,
      [
        { key: 'name', label: 'Name' },
        { key: 'status', label: 'Status' },
        { key: 'health', label: 'Health' },
        { key: 'monthlyRetainer', label: 'Retainer', format: 'currency' },
        { key: 'retainerHours', label: 'Hours', format: 'number' },
        { key: 'accountManager', label: 'AM' },
        { key: 'contactName', label: 'Contact' },
        { key: 'contactEmail', label: 'Email' },
        { key: 'renewalDate', label: 'Renewal' },
      ],
      data.profile.currency,
    );
    emitLiveChange('client', id, clientName, buildLiveChangeMessage('Updated', 'Client', clientName, diff));
  };

  const handleDeleteClient = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = data.clients.find((c) => c.id === id);
    const ok = await persistCloud(() => deleteFirestoreRecord('clients', id, bumpQuota));
    if (!ok) return;
    setData((prev) => ({ ...prev, clients: prev.clients.filter((c) => c.id !== id) }));
    const clientName = existing?.name ?? id;
    emitLiveChange('client', id, clientName, buildLiveChangeMessage('Deleted', 'Client', clientName));
  };

  const handleCreateDeal = async (deal: Deal) => {
    const existingCodes = [
      ...data.clients.map((c) => c.uniqueCode).filter(Boolean),
      ...data.deals.map((d) => d.uniqueCode).filter(Boolean),
    ] as string[];
    const uniqueCode =
      deal.uniqueCode && deal.uniqueCode.trim()
        ? deal.uniqueCode.trim().toUpperCase()
        : generateUniqueRecordCode('PL', existingCodes);
    const record: Deal = { ...deal, uniqueCode, ownerId };
    const ok = await persistCloud(() => createFirestoreRecord('deals', record, bumpQuota));
    if (!ok) return;
    dealsRef.current = [record, ...dealsRef.current.filter((d) => d.id !== record.id)];
    setData((prev) => ({
      ...prev,
      deals: [record, ...prev.deals.filter((d) => d.id !== record.id)],
    }));
    emitLiveChange(
      'deal',
      record.id,
      `${record.companyName} · ${record.title}`,
      buildLiveChangeMessage(
        'Added',
        'Deal',
        `${record.companyName} (${record.title})`,
        `Stage: ${record.stage} · Value: ${record.value.toLocaleString('en-IN')} ${data.profile.currency}`,
      ),
    );
  };

  const handleUpdateDeal = async (id: string, patch: Partial<Deal>) => {
    const existing = data.deals.find((d) => d.id === id);
    const ok = await persistCloud(() =>
      updateFirestoreRecord('deals', id, patch as Record<string, unknown>, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      deals: prev.deals.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
    setChatterCtx((prev) =>
      prev && prev.recordId === id && patch.stage ? { ...prev, currentStage: patch.stage } : prev,
    );
    const title = patch.title ?? existing?.title ?? 'Deal';
    const company = patch.companyName ?? existing?.companyName ?? '';
    const diff = describePatchChanges(
      existing as unknown as Record<string, unknown> | undefined,
      patch as Record<string, unknown>,
      [
        { key: 'stage', label: 'Stage' },
        { key: 'value', label: 'Value', format: 'currency' },
        { key: 'probability', label: 'Prob %', format: 'number' },
        { key: 'expectedCloseDate', label: 'Close Date' },
        { key: 'contactName', label: 'Contact' },
      ],
      data.profile.currency,
    );
    emitLiveChange(
      'deal',
      id,
      company ? `${company} · ${title}` : title,
      buildLiveChangeMessage('Updated', 'Deal', company ? `${company} (${title})` : title, diff),
      patch.stage === 'won' ? 'sales-wins' : 'record-note',
    );

    // Category 3 Automation: Deal Won -> Auto-create Client, Starter GST Retainer Invoice, Kickoff Event & 3 Onboarding Tasks
    if (
      patch.stage === 'won' &&
      existing &&
      existing.stage !== 'won' &&
      automationConfig.dealWonAutoOnboard
    ) {
      const mergedDeal: Deal = { ...existing, ...patch };
      const todayIso = getTodayIsoLocal();
      const bundle = buildDealWonOnboardingBundle({
        deal: mergedDeal,
        existingClients: data.clients,
        existingInvoices: data.invoices,
        ownerId,
        defaultTaxRate: data.profile.defaultTaxRate,
        todayIso,
        assigneeName: user?.displayName || data.profile.displayName || 'Manager',
      });

      const ops: Array<() => Promise<void>> = [];
      if (bundle.newClient) {
        const c = bundle.newClient;
        ops.push(() => createFirestoreRecord('clients', c, bumpQuota));
      }
      if (bundle.starterInvoice) {
        const inv = bundle.starterInvoice;
        ops.push(() => createFirestoreRecord('invoices', inv, bumpQuota));
      }
      ops.push(() => createFirestoreRecord('calendarEvents', bundle.kickoffEvent, bumpQuota));
      for (const task of bundle.onboardingTasks) {
        ops.push(() => createFirestoreRecord('tasks', task, bumpQuota));
      }
      void persistCloud(async () => {
        for (const op of ops) await op();
      });

      setData((prev) => ({
        ...prev,
        clients: bundle.newClient
          ? [bundle.newClient, ...prev.clients.filter((c) => c.id !== bundle.newClient!.id)]
          : prev.clients,
        invoices: bundle.starterInvoice
          ? [
              bundle.starterInvoice,
              ...prev.invoices.filter((inv) => inv.id !== bundle.starterInvoice!.id),
            ]
          : prev.invoices,
        calendarEvents: [
          bundle.kickoffEvent,
          ...(prev.calendarEvents ?? []).filter((ev) => ev.id !== bundle.kickoffEvent.id),
        ],
        tasks: [
          ...bundle.onboardingTasks,
          ...prev.tasks.filter((t) => !bundle.onboardingTasks.some((nt) => nt.id === t.id)),
        ],
      }));

      const invTag = bundle.starterInvoice
        ? `Invoice ${bundle.starterInvoice.invoiceNumber} + `
        : '';
      appendAutomationLog(
        3,
        `Deal Won Onboarding · ${mergedDeal.companyName}`,
        `${bundle.newClient ? 'Created Client + ' : ''}${invTag}Kickoff Event + ${bundle.onboardingTasks.length} onboarding deliverables.`,
      );
      void autoBumpSalesPerformance(
        user?.displayName || data.profile.displayName || 'Team Rep',
        { leadsCompleted: 1 },
      );
      showToast(
        `Auto-Onboarded ${mergedDeal.companyName}: ${invTag}Kickoff & 3 Deliverables created.`,
        'Open Accounting',
        'finance',
      );
    }
  };

  const handleDeleteDeal = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = data.deals.find((d) => d.id === id);
    const ok = await persistCloud(() => deleteFirestoreRecord('deals', id, bumpQuota));
    if (!ok) return;
    setData((prev) => ({ ...prev, deals: prev.deals.filter((d) => d.id !== id) }));
    const label = existing ? `${existing.companyName} (${existing.title})` : id;
    emitLiveChange('deal', id, label, buildLiveChangeMessage('Deleted', 'Deal', label));
  };

  const handleConvertDealToClient = async (deal: Deal, newClient: Client) => {
    const existingCodes = [
      ...data.clients.map((c) => c.uniqueCode).filter(Boolean),
      ...data.deals.map((d) => d.uniqueCode).filter(Boolean),
    ] as string[];
    const uniqueCode =
      newClient.uniqueCode && newClient.uniqueCode.trim()
        ? newClient.uniqueCode.trim().toUpperCase()
        : generateUniqueRecordCode('CL', existingCodes);
    const clientRecord: Client = { ...newClient, uniqueCode, ownerId };
    const ok = await persistCloud(async () => {
      await createFirestoreRecord('clients', clientRecord, bumpQuota);
      await updateFirestoreRecord('deals', deal.id, { stage: 'won', probability: 100 }, bumpQuota);
    });
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      clients: [clientRecord, ...prev.clients.filter((c) => c.id !== clientRecord.id)],
      deals: prev.deals.map((d) =>
        d.id === deal.id ? { ...d, stage: 'won', probability: 100 } : d,
      ),
    }));
    emitLiveChange(
      'client',
      clientRecord.id,
      clientRecord.name,
      buildLiveChangeMessage(
        'Converted',
        'Deal to Client',
        clientRecord.name,
        `Marked "${deal.title}" Won · Retainer ${clientRecord.monthlyRetainer.toLocaleString('en-IN')} ${data.profile.currency}`,
      ),
      'sales-wins',
    );
    showToast(`Converted ${deal.companyName} into an onboarding client.`);
  };

  // Lead Contact Sheet (Google-Sheets-style directory for external & team leads)
  const handleCreateLeadContact = async (lead: LeadContact) => {
    const record: LeadContact = { ...lead, ownerId };
    const ok = await persistCloud(() => createFirestoreRecord('leadContacts', record, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      leadContacts: [record, ...(prev.leadContacts ?? []).filter((l) => l.id !== record.id)],
    }));
    emitLiveChange(
      'lead',
      record.id,
      record.businessName,
      buildLiveChangeMessage(
        'Added',
        'Lead Contact',
        record.businessName,
        [
          record.contactPerson ? `Contact: ${record.contactPerson}` : '',
          record.phone ? `Phone: ${record.phone}` : '',
          record.area ? `Area: ${record.area}` : '',
          record.generatedBy ? `By: ${record.generatedBy}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      ),
    );
    void autoBumpSalesPerformance(
      record.generatedBy || user?.displayName || data.profile.displayName || 'Team Rep',
      { leadsCollected: 1, leadsWorking: 1 },
    );
  };

  const handleBulkCreateLeadContacts = async (leads: LeadContact[]) => {
    if (leads.length === 0) return;
    // Category 1 Automation: Duplicate detection + Round-Robin rep distribution
    const processed = applyRoundRobinAndDedupe(leads, data.leadContacts ?? [], activeRepPool, {
      deduplicate: automationConfig.deduplicateLeadImports,
      roundRobin: automationConfig.roundRobinAssign,
    });
    if (processed.uniqueLeads.length === 0) {
      showToast(`All ${leads.length} lead(s) were skipped as duplicates already in the sheet.`);
      return;
    }
    const records = processed.uniqueLeads.map((l) => ({ ...l, ownerId }));
    const ok = await persistCloud(() => createFirestoreRecordsBatch('leadContacts', records, bumpQuota));
    if (!ok) return;
    const addedIds = new Set(records.map((r) => r.id));
    setData((prev) => ({
      ...prev,
      leadContacts: [...records, ...(prev.leadContacts ?? []).filter((l) => !addedIds.has(l.id))],
    }));
    emitLiveChange(
      'lead',
      records[0].id,
      `${records.length} Lead Contacts`,
      buildLiveChangeMessage(
        'Imported',
        'Lead Sheet',
        `${records.length} leads`,
        `First: ${records[0].businessName}${records[0].area ? ` (${records[0].area})` : ''}`,
      ),
    );
    if (processed.duplicateCount > 0 || processed.assignedCount > 0) {
      appendAutomationLog(
        1,
        `Imported ${records.length} leads`,
        [
          processed.assignedCount > 0
            ? `${processed.assignedCount} Round-Robin assigned`
            : '',
          processed.duplicateCount > 0
            ? `${processed.duplicateCount} duplicate(s) skipped`
            : '',
        ]
          .filter(Boolean)
          .join(' · '),
      );
    }
    // Category 5: Auto-sync collected count per rep
    const countsByRep = new Map<string, number>();
    for (const r of records) {
      const rep = r.generatedBy.trim() || user?.displayName || data.profile.displayName || 'Team Rep';
      countsByRep.set(rep, (countsByRep.get(rep) ?? 0) + 1);
    }
    for (const [rep, count] of countsByRep.entries()) {
      void autoBumpSalesPerformance(rep, { leadsCollected: count, leadsWorking: count });
    }
  };

  const handleUpdateLeadContact = async (id: string, patch: Partial<LeadContact>) => {
    const existing = (data.leadContacts ?? []).find((l) => l.id === id);
    const ok = await persistCloud(() =>
      updateFirestoreRecord('leadContacts', id, patch as Record<string, unknown>, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      leadContacts: (prev.leadContacts ?? []).map((l) =>
        l.id === id ? { ...l, ...patch } : l,
      ),
    }));
    const leadName = patch.businessName ?? existing?.businessName ?? 'Lead';
    const diff = describePatchChanges(
      existing as unknown as Record<string, unknown> | undefined,
      patch as Record<string, unknown>,
      [
        { key: 'status', label: 'Status' },
        { key: 'contactPerson', label: 'Contact' },
        { key: 'phone', label: 'Phone' },
        { key: 'followUpDate', label: 'Follow-Up' },
        { key: 'estimatedValue', label: 'Est. Value', format: 'currency' },
        { key: 'generatedBy', label: 'Owner' },
        { key: 'notes', label: 'Notes' },
      ],
      data.profile.currency,
    );
    emitLiveChange('lead', id, leadName, buildLiveChangeMessage('Updated', 'Lead', leadName, diff));

    if (!existing || !patch.status || patch.status === existing.status) return;
    const mergedLead: LeadContact = { ...existing, ...patch };
    const repName =
      mergedLead.generatedBy || user?.displayName || data.profile.displayName || 'Team Rep';

    // Category 1 Automation: Auto-create Follow-Up Reminder on Follow-Up / Contacted status
    if (
      automationConfig.autoFollowUpOnStatus &&
      (patch.status === 'follow_up' || patch.status === 'contacted')
    ) {
      const alreadyHasOpen = (data.followUpReminders ?? []).some(
        (r) => r.leadId === mergedLead.id && r.status !== 'completed',
      );
      if (!alreadyHasOpen) {
        const autoRem = buildAutoFollowUpFromLead(mergedLead, ownerId, repName);
        await handleCreateFollowUpReminder(autoRem);
        appendAutomationLog(
          1,
          `Auto Follow-Up · ${mergedLead.businessName}`,
          `Scheduled callback for ${autoRem.followUpDate} ${autoRem.followUpTime} (Admin alert ON).`,
        );
        showToast(
          `Auto-scheduled follow-up reminder for ${mergedLead.businessName} (${autoRem.followUpDate} ${autoRem.followUpTime}).`,
          'View Reminders',
          'crm',
          { actionCrmTab: 'reminders' },
        );
      }
    }

    // Category 1 Automation: Auto-promote Qualified / Converted Lead into Sales Pipeline Deal
    if (
      automationConfig.autoPromoteQualifiedLead &&
      (patch.status === 'qualified' || patch.status === 'converted')
    ) {
      const existsInDeals = dealsRef.current.some(
        (d) => d.companyName.trim().toLowerCase() === mergedLead.businessName.trim().toLowerCase(),
      );
      if (!existsInDeals) {
        const defaultRetainer = data.profile.currency === 'INR' ? 25000 : 1500;
        const autoDeal = buildDealFromLeadContact(
          mergedLead,
          ownerId,
          generateSafeId('deal'),
          defaultRetainer,
        );
        await handleCreateDeal(autoDeal);
        appendAutomationLog(
          1,
          `Auto-Promoted to Pipeline · ${mergedLead.businessName}`,
          `Created "${autoDeal.title}" in Sales Pipeline.`,
        );
        showToast(
          `Auto-promoted "${mergedLead.businessName}" to Sales Pipeline.`,
          'Open Pipeline',
          'crm',
          { actionCrmTab: 'pipeline' },
        );
      }
    }

    // Category 5 Automation: Lead marked Converted increments Completed leaderboard metric
    if (patch.status === 'converted') {
      void autoBumpSalesPerformance(repName, { leadsCompleted: 1 });
    }
  };

  const handleDeleteLeadContact = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = (data.leadContacts ?? []).find((l) => l.id === id);
    const ok = await persistCloud(() => deleteFirestoreRecord('leadContacts', id, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      leadContacts: (prev.leadContacts ?? []).filter((l) => l.id !== id),
    }));
    const leadName = existing?.businessName ?? id;
    emitLiveChange('lead', id, leadName, buildLiveChangeMessage('Deleted', 'Lead', leadName));
  };

  const handleBulkUpdateLeadContacts = async (
    updates: Array<{ id: string; patch: Partial<LeadContact> }>,
  ) => {
    if (updates.length === 0) return;
    const ok = await persistCloud(() =>
      batchUpdateFirestoreRecords(
        'leadContacts',
        updates.map((u) => ({
          id: u.id,
          patch: u.patch as Record<string, unknown>,
        })),
        bumpQuota,
      ),
    );
    if (!ok) return;
    const patchMap = new Map(updates.map((u) => [u.id, u.patch]));
    setData((prev) => ({
      ...prev,
      leadContacts: (prev.leadContacts ?? []).map((lead) => {
        const patch = patchMap.get(lead.id);
        return patch ? { ...lead, ...patch } : lead;
      }),
    }));
    emitLiveChange(
      'lead',
      updates[0].id,
      `${updates.length} leads`,
      buildLiveChangeMessage('Updated', 'Lead Sheet', `${updates.length} leads`, 'Batch assignment / AI update'),
    );
  };

  // Employee Database (Admin-Managed Personal Info + PDF Vault)
  const handleCreateEmployeeProfile = async (
    profile: EmployeeProfile,
    pdfDoc?: EmployeePdfDocument | null,
  ) => {
    const record: EmployeeProfile = {
      ...profile,
      ownerId,
      email: normalizeEmail(profile.email),
    };
    const ok = await persistCloud(async () => {
      await createFirestoreRecord('employeeProfiles', record, bumpQuota);
      if (pdfDoc) {
        await saveEmployeePdfDocument(
          { ...pdfDoc, id: record.id, ownerId, employeeEmail: record.email },
          bumpQuota,
        );
      }
    }, 'Could not save employee profile to Firebase.');
    if (!ok) return;
    if (pdfDoc) {
      writeLocalEmployeePdf({ ...pdfDoc, id: record.id, ownerId, employeeEmail: record.email });
    }
    setData((prev) => ({
      ...prev,
      employeeProfiles: [
        record,
        ...(prev.employeeProfiles ?? []).filter((e) => e.id !== record.id),
      ],
    }));
    emitLiveChange(
      'employee',
      record.id,
      record.fullName,
      buildLiveChangeMessage(
        'Added',
        'Employee Profile',
        record.fullName,
        `${record.designation || record.department}${record.pdfFileName ? ' · PDF attached' : ''}`,
      ),
    );
  };

  const handleUpdateEmployeeProfile = async (
    id: string,
    patch: Partial<EmployeeProfile>,
    pdfDoc?: EmployeePdfDocument | null,
  ) => {
    const existing = (data.employeeProfiles ?? []).find((e) => e.id === id);
    const cleanPatch: Partial<EmployeeProfile> = {
      ...patch,
      ...(patch.email !== undefined ? { email: normalizeEmail(patch.email) } : {}),
    };
    const resolvedEmail = normalizeEmail(
      cleanPatch.email ?? existing?.email ?? pdfDoc?.employeeEmail ?? '',
    );
    const ok = await persistCloud(async () => {
      await updateFirestoreRecord(
        'employeeProfiles',
        id,
        cleanPatch as Record<string, unknown>,
        bumpQuota,
      );
      if (pdfDoc) {
        await saveEmployeePdfDocument(
          {
            ...pdfDoc,
            id,
            ownerId,
            employeeEmail: resolvedEmail,
          },
          bumpQuota,
        );
      }
    }, 'Could not update employee profile in Firebase.');
    if (!ok) return;
    if (pdfDoc) {
      writeLocalEmployeePdf({
        ...pdfDoc,
        id,
        ownerId,
        employeeEmail: resolvedEmail,
      });
    }
    setData((prev) => ({
      ...prev,
      employeeProfiles: (prev.employeeProfiles ?? []).map((e) =>
        e.id === id ? { ...e, ...cleanPatch } : e,
      ),
    }));
    emitLiveChange(
      'employee',
      id,
      cleanPatch.fullName ?? existing?.fullName ?? id,
      buildLiveChangeMessage(
        'Updated',
        'Employee Profile',
        cleanPatch.fullName ?? existing?.fullName ?? id,
        pdfDoc ? 'Updated profile & PDF document' : 'Updated employee details',
      ),
    );
  };

  const handleDeleteEmployeeProfile = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = (data.employeeProfiles ?? []).find((e) => e.id === id);
    const ok = await persistCloud(async () => {
      await deleteFirestoreRecord('employeeProfiles', id, bumpQuota);
      await deleteEmployeePdfDocument(id, bumpQuota);
    }, 'Could not delete employee profile from Firebase.');
    if (!ok) return;
    removeLocalEmployeePdf(id);
    setData((prev) => ({
      ...prev,
      employeeProfiles: (prev.employeeProfiles ?? []).filter((e) => e.id !== id),
    }));
    emitLiveChange(
      'employee',
      id,
      existing?.fullName ?? id,
      buildLiveChangeMessage('Deleted', 'Employee Profile', existing?.fullName ?? id),
    );
  };

  const handleFetchEmployeePdf = async (empId: string): Promise<EmployeePdfDocument | null> => {
    if (user && user.emailVerified) {
      try {
        const cloudDoc = await fetchEmployeePdfDocument(empId, bumpQuota);
        if (cloudDoc) return cloudDoc;
      } catch {
        // fall through to local cache
      }
    }
    const localMap = readLocalEmployeePdfMap();
    return localMap[empId] ?? null;
  };

  // Sales Performance Competition Records (Shared Leaderboard)
  const handleCreateSalesPerformance = async (rec: SalesPerformanceRecord) => {
    const record: SalesPerformanceRecord = {
      ...rec,
      ownerId,
    };
    const ok = await persistCloud(() =>
      createFirestoreRecord('salesPerformance', record, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      salesPerformance: [
        record,
        ...(prev.salesPerformance ?? []).filter((s) => s.id !== record.id),
      ],
    }));
    emitLiveChange(
      'sales_performance',
      record.id,
      record.employeeName,
      buildLiveChangeMessage(
        'Updated',
        'Sales Performance',
        record.employeeName,
        `${record.leadsCollected} collected · ${record.leadsWorking} working · ${record.leadsCompleted} completed`,
      ),
    );
  };

  const handleUpdateSalesPerformance = async (
    id: string,
    patch: Partial<SalesPerformanceRecord>,
  ) => {
    const existing = (data.salesPerformance ?? []).find((s) => s.id === id);
    const ok = await persistCloud(() =>
      updateFirestoreRecord(
        'salesPerformance',
        id,
        patch as Record<string, unknown>,
        bumpQuota,
      ),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      salesPerformance: (prev.salesPerformance ?? []).map((s) =>
        s.id === id ? { ...s, ...patch } : s,
      ),
    }));
    emitLiveChange(
      'sales_performance',
      id,
      patch.employeeName ?? existing?.employeeName ?? id,
      buildLiveChangeMessage(
        'Updated',
        'Sales Performance',
        patch.employeeName ?? existing?.employeeName ?? id,
        'Leaderboard metrics updated',
      ),
    );
  };

  const handleDeleteSalesPerformance = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = (data.salesPerformance ?? []).find((s) => s.id === id);
    const ok = await persistCloud(() => deleteFirestoreRecord('salesPerformance', id, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      salesPerformance: (prev.salesPerformance ?? []).filter((s) => s.id !== id),
    }));
    emitLiveChange(
      'sales_performance',
      id,
      existing?.employeeName ?? id,
      buildLiveChangeMessage('Deleted', 'Sales Performance', existing?.employeeName ?? id),
    );
  };

  // Timed Follow-Up & Calling Reminders (with Client Remarks + Admin Alerts)
  const handleCreateFollowUpReminder = async (reminder: FollowUpReminder) => {
    const record: FollowUpReminder = { ...reminder, ownerId };
    const ok = await persistCloud(() =>
      createFirestoreRecord('followUpReminders', record, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      followUpReminders: [
        record,
        ...(prev.followUpReminders ?? []).filter((r) => r.id !== record.id),
      ],
    }));
    emitLiveChange(
      'followup_reminder',
      record.id,
      record.businessName,
      buildLiveChangeMessage(
        'Added',
        'Follow-Up Reminder',
        record.businessName,
        `${record.followUpDate} ${record.followUpTime} · "${record.clientRemarks.slice(0, 80)}"`,
      ),
    );
  };

  const handleUpdateFollowUpReminder = async (
    id: string,
    patch: Partial<FollowUpReminder>,
  ) => {
    const existing = (data.followUpReminders ?? []).find((r) => r.id === id);
    const ok = await persistCloud(() =>
      updateFirestoreRecord('followUpReminders', id, patch as Record<string, unknown>, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      followUpReminders: (prev.followUpReminders ?? []).map((r) =>
        r.id === id ? { ...r, ...patch } : r,
      ),
    }));
    emitLiveChange(
      'followup_reminder',
      id,
      patch.businessName ?? existing?.businessName ?? id,
      buildLiveChangeMessage(
        'Updated',
        'Follow-Up Reminder',
        patch.businessName ?? existing?.businessName ?? id,
        patch.status === 'completed'
          ? 'Marked Done'
          : patch.visitStatus
            ? `Visit status: ${patch.visitStatus.replace(/_/g, ' ')}`
            : `${patch.followUpDate ?? existing?.followUpDate ?? ''} ${patch.followUpTime ?? existing?.followUpTime ?? ''}`.trim(),
      ),
    );
    if (patch.status === 'completed' && existing && existing.status !== 'completed') {
      void autoBumpSalesPerformance(
        existing.assignedTo || user?.displayName || data.profile.displayName || 'Team Rep',
        { followUpsDone: 1 },
      );
    }
  };

  const handleUpdateReminderVisitStatus = async (
    id: string,
    visitStatus: ClientVisitStatus,
  ) => {
    const actor =
      currentOwnerDisplayName || user?.displayName || data.profile.displayName || 'Team Member';
    await handleUpdateFollowUpReminder(id, {
      visitStatus,
      visitUpdatedAt: new Date().toISOString(),
      visitUpdatedBy: actor,
    });
  };

  // Category 5 Automation: Real-Time Sales Competition Auto-Sync
  const autoBumpSalesPerformance = async (
    actorName: string,
    delta: {
      leadsCollected?: number;
      leadsWorking?: number;
      leadsCompleted?: number;
      callsMade?: number;
      followUpsDone?: number;
    },
  ) => {
    if (!automationConfig.salesCompetitionAutoSync) return;
    const cleanActor = actorName.trim() || user?.displayName || data.profile.displayName || 'Team Rep';
    const result = computeSalesPerformanceAutoPatch(
      data.salesPerformance ?? [],
      cleanActor,
      delta,
      ownerId,
    );
    if (!result) return;
    if (result.mode === 'update') {
      await persistCloud(() =>
        updateFirestoreRecord(
          'salesPerformance',
          result.id,
          result.patch as Record<string, unknown>,
          bumpQuota,
        ),
      );
      setData((prev) => ({
        ...prev,
        salesPerformance: (prev.salesPerformance ?? []).map((s) =>
          s.id === result.id ? { ...s, ...result.patch } : s,
        ),
      }));
    } else {
      await persistCloud(() => createFirestoreRecord('salesPerformance', result.record, bumpQuota));
      setData((prev) => ({
        ...prev,
        salesPerformance: [result.record, ...(prev.salesPerformance ?? [])],
      }));
    }
  };

  const handleLogCallClick = (targetName: string) => {
    const repName = user?.displayName || data.profile.displayName || 'Team Rep';
    void autoBumpSalesPerformance(repName, { callsMade: 1 });
    appendAutomationLog(5, `Call Logged · ${targetName}`, `Incremented Calls Made for ${repName}.`);
  };

  // Category 4 Batch Automation Runners
  const handleRunMonthlyRetainers = async (): Promise<number> => {
    const todayIso = getTodayIsoLocal();
    const queue = computeSubscriptionBillingQueue(
      data.clients,
      data.invoices,
      todayIso.slice(0, 7),
      data.profile.defaultTaxRate,
    ).filter((item) => !item.alreadyInvoicedThisMonth);
    if (queue.length === 0) {
      showToast('All active monthly client retainers are already billed for this cycle.');
      return 0;
    }
    let created = 0;
    for (const item of queue) {
      const cli = item.client;
      const inv = buildRetainerInvoiceForClient(
        cli,
        ownerId,
        data.profile.defaultTaxRate,
        todayIso,
        1046 + data.invoices.length + created,
      );
      await handleCreateInvoice(inv);
      created += 1;
    }
    appendAutomationLog(
      4,
      `Monthly Retainer Auto-Invoicing`,
      `Generated ${created} GST retainer invoice${created === 1 ? '' : 's'}.`,
    );
    showToast(`Generated ${created} monthly retainer invoice${created === 1 ? '' : 's'}.`, 'Open Accounting', 'finance');
    return created;
  };

  const handleRunOverdueInvoiceReminders = async (): Promise<number> => {
    const todayIso = getTodayIsoLocal();
    const overdue = findOverdueInvoicesForReminder(
      data.invoices,
      data.followUpReminders ?? [],
      todayIso,
    ).filter((c) => !c.alreadyReminded);
    let created = 0;
    for (const item of overdue) {
      const cli = data.clients.find((c) => c.id === item.invoice.clientId);
      const rem = buildPaymentReminderFromInvoice(
        item,
        cli,
        ownerId,
        data.profile.currency,
        todayIso,
      );
      await handleCreateFollowUpReminder(rem);
      created += 1;
    }
    appendAutomationLog(
      4,
      `Overdue Invoice Payment Reminders`,
      created > 0
        ? `Queued ${created} payment reminder${created === 1 ? '' : 's'} (3d/7d/15d+ tiers).`
        : 'All overdue invoices already have active reminders.',
    );
    showToast(
      created > 0
        ? `Queued ${created} overdue invoice payment reminder${created === 1 ? '' : 's'}.`
        : 'All overdue invoices already have active follow-up reminders.',
    );
    return created;
  };

  const handleRunDueRecurringExpenses = async (): Promise<number> => {
    const todayIso = getTodayIsoLocal();
    const due = data.recurringExpenses.filter((r) => isRecurringExpenseDue(r, todayIso));
    if (due.length === 0) {
      showToast('No recurring expenses are due today.');
      return 0;
    }
    for (const rec of due) {
      await handlePostRecurringExpense(rec);
    }
    appendAutomationLog(
      4,
      `Recurring Expense Auto-Posting`,
      `Posted ${due.length} due recurring expense${due.length === 1 ? '' : 's'} to Accounting.`,
    );
    return due.length;
  };

  const handleRunUntouchedLeadReassign = async (): Promise<number> => {
    const todayIso = getTodayIsoLocal();
    const candidates = findUntouchedLeadsForReassignment(
      data.leadContacts ?? [],
      data.followUpReminders ?? [],
      activeRepPool,
      todayIso,
    );
    if (candidates.length === 0) {
      showToast('No untouched New leads need reassignment right now.');
      return 0;
    }
    for (const item of candidates) {
      const nextNotes = `${item.lead.notes || ''} [Reassigned ${todayIso}: ${item.currentRep} → ${item.nextRep}]`.trim();
      await handleUpdateLeadContact(item.lead.id, {
        generatedBy: item.nextRep,
        notes: nextNotes,
      });
    }
    appendAutomationLog(
      10,
      `Untouched-Lead Auto-Reassignment`,
      `Rotated ${candidates.length} untouched New lead${candidates.length === 1 ? '' : 's'} via Round-Robin.`,
    );
    showToast(
      `Reassigned ${candidates.length} untouched lead${candidates.length === 1 ? '' : 's'} via Round-Robin.`,
      'Open Lead Datasheet',
      'crm',
    );
    return candidates.length;
  };

  const handleCreateScopeCreepQuote = async (alert: ScopeCreepAlert) => {
    const todayIso = getTodayIsoLocal();
    const rec = buildScopeCreepAddOnQuotation(
      alert,
      data.quotations,
      ownerId,
      data.profile.defaultTaxRate,
      todayIso,
    );
    const ok = await persistCloud(() => createFirestoreRecord('quotations', rec, bumpQuota));
    if (!ok) return;
    setData((prev) => ({ ...prev, quotations: [rec, ...prev.quotations] }));
    appendAutomationLog(
      6,
      `Scope-Creep Add-On Quote · ${alert.clientName}`,
      `Created draft ${rec.quoteNumber} for ${alert.revisionCount} revisions.`,
    );
    emitLiveChange(
      'quotation',
      rec.id,
      `${rec.quoteNumber} · ${alert.clientName}`,
      buildLiveChangeMessage('Added', 'Scope-Creep Add-On Quote', rec.quoteNumber, rec.title),
    );
    showToast(
      `Created paid revision add-on quotation ${rec.quoteNumber} for ${alert.clientName}.`,
      'Open Sales',
      'sales',
    );
  };

  const handleNudgeStuckDeliverable = async (alert: StuckDeliverableAlert) => {
    const todayIso = getTodayIsoLocal();
    const rem: FollowUpReminder = {
      id: generateSafeId('fup'),
      ownerId,
      leadId: '',
      clientId: alert.task.clientId,
      businessName: alert.task.clientName || alert.task.title,
      contactName: alert.task.assignee || 'Creative Team',
      phone: '',
      followUpDate: todayIso,
      followUpTime: '12:00',
      clientRemarks:
        alert.reason === 'overdue'
          ? `Deliverable "${alert.task.title}" is ${alert.daysOverdue}d overdue (due ${alert.task.dueDate}).`
          : `Deliverable "${alert.task.title}" is waiting in ${alert.task.status.replace('_', ' ')}.`,
      nextAction: `Unblock review & finalize "${alert.task.title}"`,
      priority: 'urgent',
      status: 'upcoming',
      assignedTo: alert.task.assignee || user?.displayName || data.profile.displayName || 'Manager',
      createdBy: 'Delivery Automation',
      notifyAdmin: true,
    };
    await handleCreateFollowUpReminder(rem);
    appendAutomationLog(
      6,
      `Delivery Bottleneck Nudge · ${alert.task.title}`,
      `Scheduled review unblock reminder for ${rem.assignedTo}.`,
    );
    showToast(`Scheduled delivery unblock nudge for "${alert.task.title}".`);
  };

  const handleCreateCampaignOptTask = async (alert: CampaignGuardrailAlert) => {
    const todayIso = getTodayIsoLocal();
    const assignee = user?.displayName || data.profile.displayName || 'Media Buyer';
    const task = buildCampaignOptimizationTask(
      alert,
      data.tasks,
      ownerId,
      assignee,
      todayIso,
    );
    if (!task) {
      showToast(`An optimization task is already open for "${alert.campaign.name}".`);
      return;
    }
    await handleCreateTask(task);
    appendAutomationLog(
      7,
      `Ad Guardrail Fix Task · ${alert.campaign.name}`,
      `Created urgent optimization task (${alert.type.replace('_', ' ')}).`,
    );
    showToast(
      `Created optimization task for "${alert.campaign.name}".`,
      'Open Projects',
      'deliverables',
    );
  };

  const handleExportFullBackupJson = async () => {
    const todayIso = getTodayIsoLocal();
    const datasetToExport =
      user && user.emailVerified && !isRevoked && !isAccessPending
        ? await exportAllWorkspaceCollectionsForBackup(
            ownerId,
            data.profile,
            bumpQuota,
            canManageTeam,
          )
        : data;
    const payload = {
      exportedAt: new Date().toISOString(),
      workspaceOwnerId: ownerId,
      ...datasetToExport,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `desi-muchads-erp-backup-${todayIso}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    recordBackupExportedNow(todayIso);
    setLastBackupIso(todayIso);
    appendAutomationLog(
      10,
      `Owner Agency Backup Export`,
      `Exported full JSON snapshot (${datasetToExport.clients.length} clients, ${(datasetToExport.leadContacts ?? []).length} leads).`,
    );
    showToast(`Exported full agency backup snapshot (desi-muchads-erp-backup-${todayIso}.json).`);
  };

  const handleExportBackupNow = () => {
    const iso = new Date().toISOString();
    setLastBackupIso(iso);
    try {
      window.localStorage.setItem('desimuchads_last_backup_iso', iso);
    } catch {
      // ignore storage write error
    }
    void handleExportFullBackupJson();
  };

  const handleRunAllDueAutomations = async () => {
    let total = 0;
    if (automationConfig.monthlyRetainerAutoInvoice) {
      total += await handleRunMonthlyRetainers();
    }
    if (automationConfig.overdueInvoiceReminders) {
      total += await handleRunOverdueInvoiceReminders();
    }
    if (automationConfig.recurringExpenseAutoPost) {
      total += await handleRunDueRecurringExpenses();
    }
    if (automationConfig.untouchedLeadAutoReassign) {
      total += await handleRunUntouchedLeadReassign();
    }
    showToast(
      total > 0
        ? `Completed due automations (${total} record${total === 1 ? '' : 's'} processed).`
        : 'All due automations are already up to date.',
    );
  };

  const handleCreateReminderForDeal = async (deal: Deal) => {
    const todayIso = getTodayIsoLocal();
    const repName = user?.displayName || data.profile.displayName || 'Manager';
    const rem: FollowUpReminder = {
      id: generateSafeId('fup'),
      ownerId,
      leadId: '',
      clientId: '',
      businessName: deal.companyName,
      contactName: deal.contactName,
      phone: '',
      followUpDate: todayIso,
      followUpTime: '11:30',
      clientRemarks: `Stale deal nudge: "${deal.title}" (${deal.stage}) past close date ${deal.expectedCloseDate}.`,
      nextAction: 'Follow-up call to unblock proposal',
      priority: 'urgent',
      status: 'upcoming',
      assignedTo: repName,
      createdBy: 'Sales Automation',
      notifyAdmin: true,
    };
    await handleCreateFollowUpReminder(rem);
    appendAutomationLog(3, `Stale Deal Nudge · ${deal.companyName}`, `Scheduled follow-up call for "${deal.title}".`);
    showToast(`Scheduled stale-deal follow-up call for ${deal.companyName}.`);
  };

  const handleCreateReminderForAlert = async (alert: ClientRenewalHealthAlert) => {
    const todayIso = getTodayIsoLocal();
    const repName = user?.displayName || data.profile.displayName || 'Manager';
    const summaryText =
      alert.reason === 'at_risk'
        ? `Client health marked At Risk${
            alert.daysUntilRenewal !== null ? ` (Renewal in ${alert.daysUntilRenewal}d)` : ''
          }`
        : `Retainer renewal due in ${alert.daysUntilRenewal ?? 0} day(s) (${alert.client.renewalDate})`;
    const rem: FollowUpReminder = {
      id: generateSafeId('fup'),
      ownerId,
      leadId: '',
      clientId: alert.client.id,
      businessName: alert.client.name,
      contactName: alert.client.contactName,
      phone: alert.client.contactPhone ?? '',
      followUpDate: todayIso,
      followUpTime: '15:00',
      clientRemarks: summaryText,
      nextAction:
        alert.reason === 'at_risk'
          ? 'Client health recovery call'
          : 'Retainer renewal & upsell review call',
      priority: alert.reason === 'at_risk' ? 'urgent' : 'normal',
      status: 'upcoming',
      assignedTo: alert.client.accountManager || repName,
      createdBy: 'Client Retention Automation',
      notifyAdmin: true,
    };
    await handleCreateFollowUpReminder(rem);
    appendAutomationLog(5, `Retention Call · ${alert.client.name}`, summaryText);
    showToast(`Scheduled retention call for ${alert.client.name}.`);
  };

  const handleDeleteFollowUpReminder = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = (data.followUpReminders ?? []).find((r) => r.id === id);
    const ok = await persistCloud(() => deleteFirestoreRecord('followUpReminders', id, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      followUpReminders: (prev.followUpReminders ?? []).filter((r) => r.id !== id),
    }));
    emitLiveChange(
      'followup_reminder',
      id,
      existing?.businessName ?? id,
      buildLiveChangeMessage('Deleted', 'Follow-Up Reminder', existing?.businessName ?? id),
    );
  };

  // Fetch external phone push provider status when Owner views the Important Notes board
  useEffect(() => {
    if ((activeRole !== 'owner' && !adminSession) || (!user && !adminSession)) return;
    let cancelled = false;
    void fetchOwnerPushProviderStatus().then((status) => {
      if (!cancelled) setOwnerPushProviderStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, [activeRole, adminSession, user?.uid, user?.emailVerified]);

  const recordAndBroadcastOwnerPush = async (
    note: OwnerNote,
    trigger: 'created' | 'updated',
  ): Promise<OwnerPushDispatchLog> => {
    const targets = data.ownerPhoneTargets ?? [];
    const receipt = await dispatchOwnerNotePushNotifications({
      note,
      trigger,
      targets,
      agencyName: data.profile.agencyName,
    });
    setOwnerPushLogs((prev) => {
      const next = [receipt, ...prev].slice(0, 25);
      saveLocalOwnerPushLogs(next);
      return next;
    });

    const pMeta = getOwnerPriorityMeta(resolveOwnerNotePriority(note));
    const activeTargets = receipt.recipients.filter((r) => r.status !== 'skipped').length;
    const summaryText = `${trigger === 'created' ? 'Created' : 'Updated'} · ${pMeta.code} · ${
      receipt.deliveredCount > 0
        ? `Sent to ${receipt.deliveredCount} phone(s)`
        : activeTargets > 0
          ? `Pushed to ${activeTargets} Owner phone(s)`
          : receipt.appNotified
            ? 'App Push sent'
            : 'App Alert logged'
    }`;

    setData((prev) => ({
      ...prev,
      ownerNotes: (prev.ownerNotes ?? []).map((n) =>
        n.id === note.id ? { ...n, lastPushAt: receipt.dispatchedAt, lastPushSummary: summaryText } : n,
      ),
    }));
    if (user && !localEmittedOwnerNoteSigsRef.current.has(`${note.id}::receipt`)) {
      void updateFirestoreRecord(
        'ownerNotes',
        note.id,
        { lastPushAt: receipt.dispatchedAt, lastPushSummary: summaryText },
        bumpQuota,
      ).catch(() => {
        // Non-fatal metadata stamp
      });
    }
    return receipt;
  };

  // Owner Important Notes & Urgent Discussions (Private to Workspace Owners, Never Logged to Shared Chatter)
  const handleCreateOwnerNote = async (note: OwnerNote) => {
    const clean = sanitizeOwnerNoteInput({
      ...note,
      ownerId,
      createdBy: currentOwnerDisplayName || note.createdBy || 'Agency Owner',
      updatedAtMs: Date.now(),
    });
    const sig = buildOwnerNoteSignature(clean);
    localEmittedOwnerNoteIdsRef.current.add(clean.id);
    seenOwnerNoteIdsRef.current.add(clean.id);
    localEmittedOwnerNoteSigsRef.current.add(`${clean.id}::${sig}`);
    ownerNoteSignaturesRef.current.set(clean.id, sig);
    const ok = await persistCloud(() => createFirestoreRecord('ownerNotes', clean, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      ownerNotes: [clean, ...(prev.ownerNotes ?? []).filter((n) => n.id !== clean.id)],
    }));
    const receipt = await recordAndBroadcastOwnerPush(clean, 'created');
    const phoneTargetsHit = receipt.recipients.filter((r) => r.status !== 'skipped').length;
    showToast(
      `${getOwnerPriorityMeta(resolveOwnerNotePriority(clean)).code} note posted live${
        phoneTargetsHit > 0 ? ` · pushed to ${phoneTargetsHit} Owner phone(s)` : ''
      }.`,
    );
  };

  const handleUpdateOwnerNote = async (id: string, patch: Partial<OwnerNote>) => {
    const existing = (data.ownerNotes ?? []).find((n) => n.id === id);
    if (!existing) return;
    const sanitizedPatch: Partial<OwnerNote> = {
      ...patch,
      ...(patch.title !== undefined ? { title: patch.title.trim().slice(0, 160) || existing.title } : {}),
      ...(patch.details !== undefined ? { details: patch.details.trim().slice(0, 1200) } : {}),
      ...(patch.category !== undefined
        ? { category: sanitizeOwnerNoteCategory(patch.category, existing.category || 'Urgent Work') }
        : {}),
      ...(patch.handledBy !== undefined ? { handledBy: patch.handledBy.trim().slice(0, 100) } : {}),
      ...(patch.resolvedBy !== undefined ? { resolvedBy: patch.resolvedBy.trim().slice(0, 100) } : {}),
    };
    const nowMs = Date.now();
    const updatedNote = sanitizeOwnerNoteInput({
      ...existing,
      ...sanitizedPatch,
      updatedAtMs: nowMs,
    });
    const sig = buildOwnerNoteSignature(updatedNote);
    localEmittedOwnerNoteSigsRef.current.add(`${id}::${sig}`);
    ownerNoteSignaturesRef.current.set(id, sig);

    const ok = await persistCloud(() =>
      updateFirestoreRecord('ownerNotes', id, sanitizedPatch as Record<string, unknown>, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      ownerNotes: (prev.ownerNotes ?? []).map((n) => (n.id === id ? updatedNote : n)),
    }));
    const receipt = await recordAndBroadcastOwnerPush(updatedNote, 'updated');
    const phoneTargetsHit = receipt.recipients.filter((r) => r.status !== 'skipped').length;
    showToast(
      `Note updated (${getOwnerPriorityMeta(resolveOwnerNotePriority(updatedNote)).code})${
        phoneTargetsHit > 0 ? ` · pushed update to ${phoneTargetsHit} Owner phone(s)` : ''
      }.`,
    );
  };

  const handleReplyOwnerNote = async (id: string, message: string) => {
    const existing = (data.ownerNotes ?? []).find((n) => n.id === id);
    if (!existing) return;
    const nextLog = appendOwnerDiscussionReply(
      existing.discussionLog,
      currentOwnerDisplayName || 'Owner',
      message,
    );
    const nowMs = Date.now();
    const updatedNote = sanitizeOwnerNoteInput({
      ...existing,
      discussionLog: nextLog,
      updatedAtMs: nowMs,
    });
    const sig = buildOwnerNoteSignature(updatedNote);
    localEmittedOwnerNoteSigsRef.current.add(`${id}::${sig}`);
    ownerNoteSignaturesRef.current.set(id, sig);

    const ok = await persistCloud(() =>
      updateFirestoreRecord('ownerNotes', id, { discussionLog: nextLog }, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      ownerNotes: (prev.ownerNotes ?? []).map((n) => (n.id === id ? updatedNote : n)),
    }));
    await recordAndBroadcastOwnerPush(updatedNote, 'updated');
  };

  const handleDeleteOwnerNote = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const ok = await persistCloud(() => deleteFirestoreRecord('ownerNotes', id, bumpQuota));
    if (!ok) return;
    ownerNoteSignaturesRef.current.delete(id);
    setData((prev) => ({
      ...prev,
      ownerNotes: (prev.ownerNotes ?? []).filter((n) => n.id !== id),
    }));
  };

  // Owner Phone Targets CRUD (Strict Owner PII Isolation)
  const handleCreateOwnerPhoneTarget = async (target: OwnerPhoneTarget) => {
    const res = sanitizeOwnerPhoneTargetInput({
      ...target,
      ownerId,
      updatedAtMs: Date.now(),
    });
    if (res.ok === false) {
      showToast(res.error);
      return;
    }
    const ok = await persistCloud(() =>
      createFirestoreRecord('ownerPhoneTargets', res.target, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      ownerPhoneTargets: [
        res.target,
        ...(prev.ownerPhoneTargets ?? []).filter((t) => t.id !== res.target.id),
      ],
    }));
    showToast(`Added Owner push phone ${res.target.phoneNumber} (${res.target.ownerName}).`);
  };

  const handleUpdateOwnerPhoneTarget = async (id: string, patch: Partial<OwnerPhoneTarget>) => {
    const existing = (data.ownerPhoneTargets ?? []).find((t) => t.id === id);
    if (!existing) return;
    const ok = await persistCloud(() =>
      updateFirestoreRecord('ownerPhoneTargets', id, patch as Record<string, unknown>, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      ownerPhoneTargets: (prev.ownerPhoneTargets ?? []).map((t) =>
        t.id === id ? { ...t, ...patch, updatedAtMs: Date.now() } : t,
      ),
    }));
  };

  const handleDeleteOwnerPhoneTarget = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const ok = await persistCloud(() =>
      deleteFirestoreRecord('ownerPhoneTargets', id, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      ownerPhoneTargets: (prev.ownerPhoneTargets ?? []).filter((t) => t.id !== id),
    }));
    showToast('Removed Owner phone push target.');
  };

  const handleEnableOwnerAppPush = async () => {
    const nextPerm = await requestAppNotificationPermission();
    setAppPushPermission(nextPerm);
    if (nextPerm === 'granted') {
      await sendAppPushNotification({
        title: `${data.profile.agencyName} · App Push Active`,
        body: 'Important Notes & Priority alerts will now notify you on create and update.',
        tag: 'owner-push-enabled',
      });
      showToast('App push notifications enabled for Important Notes.');
    } else if (nextPerm === 'denied') {
      showToast('Browser notifications are blocked in site permissions. Enable them in your browser settings.');
    } else if (nextPerm === 'unsupported') {
      showToast('Browser OS Notifications API unavailable here; live SLA Radar & Phone Push remain active.');
    }
  };

  const handleSendOwnerTestPush = async () => {
    const sampleNote = sanitizeOwnerNoteInput({
      id: `test_${Date.now()}`,
      ownerId,
      title: 'Test Priority Push Alert — Owner Notification System',
      details: 'Verifying live App Push + Owner Phone dispatch pipeline.',
      severity: 'urgent',
      priorityLevel: 'p1_critical',
      category: 'Operations',
      status: 'open',
      pinned: true,
      targetOwner: 'All Owners',
      handledBy: currentOwnerDisplayName || 'Owner',
      createdBy: currentOwnerDisplayName || 'Owner',
      resolvedBy: '',
      discussionLog: [],
    });
    const receipt = await dispatchOwnerNotePushNotifications({
      note: sampleNote,
      trigger: 'created',
      targets: data.ownerPhoneTargets ?? [],
      agencyName: data.profile.agencyName,
    });
    setOwnerPushLogs((prev) => {
      const next = [receipt, ...prev].slice(0, 25);
      saveLocalOwnerPushLogs(next);
      return next;
    });
    const activeCount = receipt.recipients.filter((r) => r.status !== 'skipped').length;
    showToast(
      `Test push complete: ${receipt.appNotified ? 'App Notification sent' : 'SLA Radar updated'}${
        activeCount > 0 ? ` · ${activeCount} Owner phone(s) dispatched` : ''
      }.`,
    );
  };

  // Quotations (Sales)
  const handleAddQuotation = (input: Omit<Quotation, 'id' | 'ownerId'>) => {
    const rec: Quotation = { ...input, id: generateSafeId('quo'), ownerId };
    void persistCloud(() => createFirestoreRecord('quotations', rec, bumpQuota));
    setData((prev) => ({ ...prev, quotations: [rec, ...prev.quotations] }));
    emitLiveChange(
      'quotation',
      rec.id,
      `${rec.quoteNumber} · ${rec.clientName}`,
      buildLiveChangeMessage(
        'Added',
        'Quotation',
        `${rec.quoteNumber} (${rec.clientName})`,
        `${rec.title} · Total: ${rec.totalAmount.toLocaleString('en-IN')} ${data.profile.currency}`,
      ),
    );
    showToast(`Quotation ${rec.quoteNumber} created.`);
  };

  const handleUpdateQuotation = (
    id: string,
    patch: Partial<Omit<Quotation, 'id' | 'ownerId'>>,
  ) => {
    const existing = data.quotations.find((q) => q.id === id);
    void persistCloud(() =>
      updateFirestoreRecord('quotations', id, patch as Record<string, unknown>, bumpQuota),
    );
    setData((prev) => ({
      ...prev,
      quotations: prev.quotations.map((q) => (q.id === id ? { ...q, ...patch } : q)),
    }));
    const label = existing ? `${existing.quoteNumber} · ${patch.clientName ?? existing.clientName}` : id;
    const diff = describePatchChanges(
      existing as unknown as Record<string, unknown> | undefined,
      patch as Record<string, unknown>,
      [
        { key: 'status', label: 'Status' },
        { key: 'totalAmount', label: 'Total', format: 'currency' },
        { key: 'validUntil', label: 'Valid Until' },
        { key: 'title', label: 'Title' },
      ],
      data.profile.currency,
    );
    emitLiveChange('quotation', id, label, buildLiveChangeMessage('Updated', 'Quotation', label, diff));
    showToast('Quotation updated.');
  };

  const handleUpdateQuotationStatus = (id: string, status: QuotationStatus) => {
    const existing = data.quotations.find((q) => q.id === id);
    void persistCloud(() => updateFirestoreRecord('quotations', id, { status }, bumpQuota));
    setData((prev) => ({
      ...prev,
      quotations: prev.quotations.map((q) => (q.id === id ? { ...q, status } : q)),
    }));
    setChatterCtx((prev) => (prev && prev.recordId === id ? { ...prev, currentStage: status } : prev));
    const label = existing ? `${existing.quoteNumber} · ${existing.clientName}` : id;
    emitLiveChange(
      'quotation',
      id,
      label,
      buildLiveChangeMessage(
        'Updated',
        'Quotation',
        label,
        `Status: ${existing?.status ?? 'draft'} → ${status}`,
      ),
      status === 'confirmed' ? 'sales-wins' : 'record-note',
    );

    // Category 3 Automation: Confirmed Quotation -> Auto-generate GST Invoice Draft
    if (
      status === 'confirmed' &&
      existing &&
      existing.status !== 'confirmed' &&
      automationConfig.quoteConfirmedAutoInvoice
    ) {
      const draftInv = buildInvoiceFromConfirmedQuotation(
        { ...existing, status: 'confirmed' },
        data.invoices,
        ownerId,
        getTodayIsoLocal(),
      );
      if (draftInv) {
        void handleCreateInvoice(draftInv);
        appendAutomationLog(
          3,
          `Confirmed Quote → Invoice · ${existing.quoteNumber}`,
          `Created GST invoice draft ${draftInv.invoiceNumber} for ${existing.clientName}.`,
        );
        showToast(
          `Auto-created GST Invoice ${draftInv.invoiceNumber} from confirmed quote ${existing.quoteNumber}.`,
          'Open Accounting',
          'finance',
        );
      }
    }
  };

  const handleDeleteQuotation = (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = data.quotations.find((q) => q.id === id);
    void persistCloud(() => deleteFirestoreRecord('quotations', id, bumpQuota));
    setData((prev) => ({ ...prev, quotations: prev.quotations.filter((q) => q.id !== id) }));
    const label = existing ? `${existing.quoteNumber} · ${existing.clientName}` : id;
    emitLiveChange('quotation', id, label, buildLiveChangeMessage('Deleted', 'Quotation', label));
  };

  const handleCreateQuotationFromDeal = (deal: Deal) => {
    const matchedClient = data.clients.find(
      (c) => c.name.toLowerCase() === deal.companyName.toLowerCase(),
    );
    const totals = computeQuotationTotal(deal.value, 0, 0, data.profile.defaultTaxRate);
    const quoteNumber = `S${String(44 + data.quotations.length).padStart(5, '0')}`;
    const validUntilDate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const rec: Quotation = {
      id: generateSafeId('quo'),
      ownerId,
      quoteNumber,
      clientId: matchedClient?.id ?? '',
      clientName: deal.companyName,
      title: deal.title,
      status: 'draft',
      validUntil: deal.expectedCloseDate || validUntilDate,
      retainerAmount: deal.value,
      setupFee: 0,
      discountPct: 0,
      taxRate: data.profile.defaultTaxRate,
      totalAmount: totals.grandTotal,
      lineItems:
        deal.serviceLines.length > 0
          ? deal.serviceLines.map((s) => `${s} Retainer Scope`)
          : [deal.title],
      notes: deal.notes || `Generated from CRM opportunity for ${deal.contactName}.`,
    };
    void persistCloud(() => createFirestoreRecord('quotations', rec, bumpQuota));
    setData((prev) => ({ ...prev, quotations: [rec, ...prev.quotations] }));
    emitLiveChange(
      'quotation',
      rec.id,
      `${quoteNumber} · ${deal.companyName}`,
      buildLiveChangeMessage('Added', 'Quotation from Deal', `${quoteNumber} (${deal.companyName})`, deal.title),
    );
    navigateTo('sales');
    showToast(`Draft quotation ${quoteNumber} created from CRM deal.`);
  };

  // Discuss & Chatter
  const handleAddChatterLog = (input: Omit<ChatterLog, 'id' | 'ownerId'>) => {
    const rec: ChatterLog = {
      ...input,
      author: input.author?.trim() ? input.author : actorLabel,
      id: generateSafeId('cht'),
      ownerId,
      updatedAtMs: Date.now(),
    };
    localEmittedLogIdsRef.current.add(rec.id);
    seenLogIdsRef.current.add(rec.id);
    void persistCloud(() => createFirestoreRecord('chatterLogs', rec, bumpQuota));
    setData((prev) => ({ ...prev, chatterLogs: [rec, ...prev.chatterLogs] }));
  };

  const handleToggleChatterDone = (id: string, done: boolean) => {
    void persistCloud(() => updateFirestoreRecord('chatterLogs', id, { done }, bumpQuota));
    setData((prev) => ({
      ...prev,
      chatterLogs: prev.chatterLogs.map((l) => (l.id === id ? { ...l, done } : l)),
    }));
  };

  const handleDeleteChatterLog = (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    void persistCloud(() => deleteFirestoreRecord('chatterLogs', id, bumpQuota));
    setData((prev) => ({ ...prev, chatterLogs: prev.chatterLogs.filter((l) => l.id !== id) }));
  };

  // Accounting (Invoices & Expenses)
  const handleCreateInvoice = async (inv: Invoice) => {
    const record: Invoice = { ...inv, ownerId };
    const ok = await persistCloud(() => createFirestoreRecord('invoices', record, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      invoices: [record, ...prev.invoices.filter((i) => i.id !== record.id)],
    }));
    emitLiveChange(
      'invoice',
      record.id,
      `${record.invoiceNumber} · ${record.clientName}`,
      buildLiveChangeMessage(
        'Added',
        'Invoice',
        `${record.invoiceNumber} (${record.clientName})`,
        `Total: ${record.totalAmount.toLocaleString('en-IN')} ${data.profile.currency} · Status: ${record.status}`,
      ),
    );
  };

  const handleUpdateInvoice = async (id: string, patch: Partial<Invoice>) => {
    const existing = data.invoices.find((i) => i.id === id);
    const ok = await persistCloud(() =>
      updateFirestoreRecord('invoices', id, patch as Record<string, unknown>, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      invoices: prev.invoices.map((i) => (i.id === id ? { ...i, ...patch } : i)),
    }));
    const label = existing ? `${existing.invoiceNumber} · ${existing.clientName}` : id;
    const diff = describePatchChanges(
      existing as unknown as Record<string, unknown> | undefined,
      patch as Record<string, unknown>,
      [
        { key: 'status', label: 'Status' },
        { key: 'totalAmount', label: 'Total', format: 'currency' },
        { key: 'dueDate', label: 'Due Date' },
      ],
      data.profile.currency,
    );
    emitLiveChange('invoice', id, label, buildLiveChangeMessage('Updated', 'Invoice', label, diff));
  };

  const handleDeleteInvoice = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = data.invoices.find((i) => i.id === id);
    const ok = await persistCloud(() => deleteFirestoreRecord('invoices', id, bumpQuota));
    if (!ok) return;
    setData((prev) => ({ ...prev, invoices: prev.invoices.filter((i) => i.id !== id) }));
    const label = existing ? `${existing.invoiceNumber} · ${existing.clientName}` : id;
    emitLiveChange('invoice', id, label, buildLiveChangeMessage('Deleted', 'Invoice', label));
  };

  const handleCreateExpense = async (exp: Expense) => {
    const record: Expense = { ...exp, ownerId };
    const ok = await persistCloud(() => createFirestoreRecord('expenses', record, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      expenses: [record, ...prev.expenses.filter((e) => e.id !== record.id)],
    }));
    emitLiveChange(
      'expense',
      record.id,
      record.vendor,
      buildLiveChangeMessage(
        'Added',
        'Expense',
        record.vendor,
        `${record.category} · ${record.amount.toLocaleString('en-IN')} ${data.profile.currency} · ${record.status}`,
      ),
    );
  };

  const handleUpdateExpense = async (id: string, patch: Partial<Expense>) => {
    const existing = data.expenses.find((e) => e.id === id);
    const ok = await persistCloud(() =>
      updateFirestoreRecord('expenses', id, patch as Record<string, unknown>, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      expenses: prev.expenses.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
    const label = patch.vendor ?? existing?.vendor ?? 'Expense';
    const diff = describePatchChanges(
      existing as unknown as Record<string, unknown> | undefined,
      patch as Record<string, unknown>,
      [
        { key: 'status', label: 'Status' },
        { key: 'amount', label: 'Amount', format: 'currency' },
        { key: 'category', label: 'Category' },
      ],
      data.profile.currency,
    );
    emitLiveChange('expense', id, label, buildLiveChangeMessage('Updated', 'Expense', label, diff));
  };

  const handleDeleteExpense = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = data.expenses.find((e) => e.id === id);
    const ok = await persistCloud(() => deleteFirestoreRecord('expenses', id, bumpQuota));
    if (!ok) return;
    setData((prev) => ({ ...prev, expenses: prev.expenses.filter((e) => e.id !== id) }));
    const label = existing?.vendor ?? id;
    emitLiveChange('expense', id, label, buildLiveChangeMessage('Deleted', 'Expense', label));
  };

  // Recurring Expenses (SaaS Subscriptions & Contractor Retainers)
  const handleCreateRecurringExpense = async (rec: RecurringExpense) => {
    const record: RecurringExpense = { ...rec, ownerId };
    const ok = await persistCloud(() => createFirestoreRecord('recurringExpenses', record, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      recurringExpenses: [record, ...prev.recurringExpenses.filter((r) => r.id !== record.id)],
    }));
    emitLiveChange(
      'recurring',
      record.id,
      record.vendor,
      buildLiveChangeMessage(
        'Added',
        'Recurring Expense',
        record.vendor,
        `${record.frequency} · ${record.amount.toLocaleString('en-IN')} ${data.profile.currency} · Next ${record.nextRunDate}`,
      ),
    );
    showToast(`Scheduled recurring expense for ${record.vendor}.`);
  };

  const handleUpdateRecurringExpense = async (id: string, patch: Partial<RecurringExpense>) => {
    const existing = data.recurringExpenses.find((r) => r.id === id);
    const ok = await persistCloud(() =>
      updateFirestoreRecord('recurringExpenses', id, patch as Record<string, unknown>, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      recurringExpenses: prev.recurringExpenses.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
    const label = patch.vendor ?? existing?.vendor ?? 'Recurring Expense';
    const diff = describePatchChanges(
      existing as unknown as Record<string, unknown> | undefined,
      patch as Record<string, unknown>,
      [
        { key: 'status', label: 'Status' },
        { key: 'amount', label: 'Amount', format: 'currency' },
        { key: 'frequency', label: 'Cycle' },
        { key: 'nextRunDate', label: 'Next Run' },
      ],
      data.profile.currency,
    );
    emitLiveChange('recurring', id, label, buildLiveChangeMessage('Updated', 'Recurring Expense', label, diff));
  };

  const handleDeleteRecurringExpense = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = data.recurringExpenses.find((r) => r.id === id);
    const ok = await persistCloud(() => deleteFirestoreRecord('recurringExpenses', id, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      recurringExpenses: prev.recurringExpenses.filter((r) => r.id !== id),
    }));
    const label = existing?.vendor ?? id;
    emitLiveChange('recurring', id, label, buildLiveChangeMessage('Deleted', 'Recurring Expense', label));
    showToast('Removed recurring expense schedule.');
  };

  const handlePostRecurringExpense = async (rec: RecurringExpense) => {
    const postingDate = getTodayIsoLocal();
    const { expense, nextPatch } = buildExpenseFromRecurring(
      { ...rec, ownerId },
      generateSafeId('exp'),
      postingDate,
    );
    const ok = await persistCloud(async () => {
      await createFirestoreRecord('expenses', expense, bumpQuota);
      await updateFirestoreRecord(
        'recurringExpenses',
        rec.id,
        nextPatch as Record<string, unknown>,
        bumpQuota,
      );
    });
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      expenses: [expense, ...prev.expenses.filter((e) => e.id !== expense.id)],
      recurringExpenses: prev.recurringExpenses.map((r) =>
        r.id === rec.id ? { ...r, ...nextPatch } : r,
      ),
    }));
    emitLiveChange(
      'recurring',
      rec.id,
      rec.vendor,
      buildLiveChangeMessage(
        'Posted',
        'Recurring Bill',
        rec.vendor,
        `${rec.amount.toLocaleString('en-IN')} ${data.profile.currency} logged · Next run ${nextPatch.nextRunDate}`,
      ),
    );
    showToast(`Posted ${rec.vendor} to Expenses · next run ${nextPatch.nextRunDate}.`);
  };

  const handleCreateInvoiceFromQuotation = async (quote: Quotation) => {
    let targetClientId = quote.clientId;
    let targetClientName = quote.clientName;

    if (!targetClientId) {
      const existing = data.clients.find(
        (c) => c.name.toLowerCase() === quote.clientName.toLowerCase(),
      );
      if (existing) {
        targetClientId = existing.id;
        targetClientName = existing.name;
      } else {
        const renewalDefault = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
        const createdClient: Client = {
          id: generateSafeId('cli'),
          ownerId,
          name: quote.clientName,
          industry: 'Growth Account',
          contactName: 'Primary Stakeholder',
          contactEmail: '',
          status: 'onboarding',
          health: 'healthy',
          monthlyRetainer: quote.retainerAmount,
          retainerHours: Math.max(20, Math.round(quote.retainerAmount / 200)),
          billingCycle: 'monthly',
          accountManager: data.profile.displayName || 'Agency Owner',
          renewalDate: renewalDefault,
          notes: `Auto-created from confirmed Sales Order ${quote.quoteNumber}.`,
        };
        await handleCreateClient(createdClient);
        targetClientId = createdClient.id;
        targetClientName = createdClient.name;
      }
    }

    const discountedRetainer =
      Math.round(quote.retainerAmount * (1 - quote.discountPct / 100) * 100) / 100;
    const discountedSetup = Math.round(quote.setupFee * (1 - quote.discountPct / 100) * 100) / 100;
    const total = computeInvoiceTotal(discountedRetainer, discountedSetup, 0, quote.taxRate);
    const todayStr = new Date().toISOString().slice(0, 10);
    const dueStr = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
    const invNum = `INV-${todayStr.slice(0, 4)}-${1046 + data.invoices.length}`;

    const newInvoice: Invoice = {
      id: generateSafeId('inv'),
      ownerId,
      clientId: targetClientId,
      clientName: targetClientName,
      invoiceNumber: invNum,
      issueDate: todayStr,
      dueDate: dueStr,
      status: 'draft',
      retainerFee: discountedRetainer,
      projectFee: discountedSetup,
      mediaPassThrough: 0,
      taxRate: quote.taxRate,
      totalAmount: total,
      lineSummary: quote.lineItems.slice(0, 10),
      notes: `Generated from Sales Order ${quote.quoteNumber} (${quote.title}).`,
    };

    await handleCreateInvoice(newInvoice);
    handleUpdateQuotationStatus(quote.id, 'invoiced');
    handleAddChatterLog({
      channel: 'sales-wins',
      recordType: 'quotation',
      recordId: quote.id,
      recordTitle: `${quote.quoteNumber} · ${quote.clientName}`,
      author: actorLabel,
      message: `Converted Sales Order ${quote.quoteNumber} into Draft Invoice ${invNum}.`,
      logType: 'note',
      activityDueDate: '',
      done: false,
    });
    showToast(`Draft invoice ${invNum} created from ${quote.quoteNumber}.`, 'Open Accounting', 'finance');
  };

  // Campaigns & Automations
  const handleCreateCampaign = async (campaign: Campaign) => {
    const record: Campaign = { ...campaign, ownerId };
    const ok = await persistCloud(() => createFirestoreRecord('campaigns', record, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      campaigns: [record, ...prev.campaigns.filter((c) => c.id !== record.id)],
    }));
    emitLiveChange(
      'campaign',
      record.id,
      record.name,
      buildLiveChangeMessage(
        'Added',
        'Campaign',
        record.name,
        `${record.clientName} · ${record.channel} · Budget ${record.budget.toLocaleString('en-IN')} ${data.profile.currency}`,
      ),
    );
  };

  const handleUpdateCampaign = async (id: string, patch: Partial<Campaign>) => {
    const existing = data.campaigns.find((c) => c.id === id);
    const ok = await persistCloud(() =>
      updateFirestoreRecord('campaigns', id, patch as Record<string, unknown>, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      campaigns: prev.campaigns.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
    const label = patch.name ?? existing?.name ?? 'Campaign';
    const diff = describePatchChanges(
      existing as unknown as Record<string, unknown> | undefined,
      patch as Record<string, unknown>,
      [
        { key: 'status', label: 'Status' },
        { key: 'budget', label: 'Budget', format: 'currency' },
        { key: 'spent', label: 'Spent', format: 'currency' },
        { key: 'revenueAttributed', label: 'Revenue', format: 'currency' },
      ],
      data.profile.currency,
    );
    emitLiveChange('campaign', id, label, buildLiveChangeMessage('Updated', 'Campaign', label, diff));
  };

  const handleDeleteCampaign = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = data.campaigns.find((c) => c.id === id);
    const ok = await persistCloud(() => deleteFirestoreRecord('campaigns', id, bumpQuota));
    if (!ok) return;
    setData((prev) => ({ ...prev, campaigns: prev.campaigns.filter((c) => c.id !== id) }));
    const label = existing?.name ?? id;
    emitLiveChange('campaign', id, label, buildLiveChangeMessage('Deleted', 'Campaign', label));
  };

  const handleCreateAutomation = (input: Omit<AutomationFlow, 'id' | 'ownerId'>) => {
    const rec: AutomationFlow = { ...input, id: generateSafeId('aut'), ownerId };
    void persistCloud(() => createFirestoreRecord('automations', rec, bumpQuota));
    setData((prev) => ({ ...prev, automations: [rec, ...prev.automations] }));
    emitLiveChange('automation', rec.id, rec.name, buildLiveChangeMessage('Added', 'Automation', rec.name, rec.channel));
  };

  const handleUpdateAutomationStatus = (id: string, status: AutomationStatus) => {
    const existing = data.automations.find((a) => a.id === id);
    void persistCloud(() => updateFirestoreRecord('automations', id, { status }, bumpQuota));
    setData((prev) => ({
      ...prev,
      automations: prev.automations.map((a) => (a.id === id ? { ...a, status } : a)),
    }));
    const label = existing?.name ?? id;
    emitLiveChange('automation', id, label, buildLiveChangeMessage('Updated', 'Automation', label, `Status → ${status}`));
  };

  const handleRunAutomation = (flow: AutomationFlow) => {
    const nextCount = flow.enrolledCount + 1;
    void persistCloud(() =>
      updateFirestoreRecord('automations', flow.id, { enrolledCount: nextCount }, bumpQuota),
    );
    setData((prev) => ({
      ...prev,
      automations: prev.automations.map((a) =>
        a.id === flow.id ? { ...a, enrolledCount: nextCount } : a,
      ),
    }));
    handleAddChatterLog({
      channel: 'media-buying',
      recordType: 'automation',
      recordId: flow.id,
      recordTitle: flow.name,
      author: actorLabel,
      message: `Triggered automation "${flow.name}" (${flow.channel}) — ${nextCount} total runs.`,
      logType: 'note',
      activityDueDate: '',
      done: false,
    });
    showToast(`Triggered "${flow.name}" (${nextCount} enrolled).`, 'View Discuss', 'discuss');
  };

  const handleDeleteAutomation = (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = data.automations.find((a) => a.id === id);
    void persistCloud(() => deleteFirestoreRecord('automations', id, bumpQuota));
    setData((prev) => ({ ...prev, automations: prev.automations.filter((a) => a.id !== id) }));
    emitLiveChange('automation', id, existing?.name ?? id, buildLiveChangeMessage('Deleted', 'Automation', existing?.name ?? id));
  };

  // Deliverables
  const handleCreateTask = async (task: DeliverableTask) => {
    const record: DeliverableTask = { ...task, ownerId };
    const ok = await persistCloud(() => createFirestoreRecord('tasks', record, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      tasks: [record, ...prev.tasks.filter((t) => t.id !== record.id)],
    }));
    emitLiveChange(
      'task',
      record.id,
      record.title,
      buildLiveChangeMessage(
        'Added',
        'Deliverable',
        record.title,
        `${record.clientName} · ${record.status} · Due ${record.dueDate}`,
      ),
    );
    // Category 6: Deliverable-to-Calendar Auto-Sync
    if (automationConfig.deliverableCalendarAutoSync && record.dueDate) {
      const syncAction = buildCalendarSyncForDeliverable(record, data.calendarEvents, ownerId);
      if (syncAction?.mode === 'create') {
        void handleCreateCalendarEvent(syncAction.event);
        appendAutomationLog(
          6,
          `Calendar Auto-Sync · ${record.title}`,
          `Added ${syncAction.event.category} slot on ${record.dueDate}.`,
        );
      } else if (syncAction?.mode === 'update') {
        void handleUpdateCalendarEvent(syncAction.id, syncAction.patch);
      }
    }
  };

  const handleCreateTaskFromCallTip = async (tip: {
    clientId: string;
    businessName: string;
    title: string;
    notes: string;
    dueDate: string;
  }) => {
    const task: DeliverableTask = {
      id: generateSafeId('tsk'),
      ownerId,
      clientId: tip.clientId || '',
      clientName: sanitizeText(tip.businessName, 140) || 'Lead Follow-Up',
      campaignId: '',
      title: sanitizeText(tip.title, 160) || `Follow up: ${tip.businessName}`,
      deliverableType: 'Strategy Deck',
      status: 'briefing',
      priority: 'high',
      assignee: sanitizeText(currentOwnerDisplayName || 'Team', 100),
      dueDate: tip.dueDate || getTodayIsoLocal(),
      estimatedHours: 1,
      assetUrl: '',
      notes: sanitizeText(tip.notes, 1000),
    };
    await handleCreateTask(task);
    showToast(
      `Created task "${task.title}" from AI call tip.`,
      'Open Tasks',
      'deliverables',
    );
  };

  const handleUpdateTask = async (id: string, patch: Partial<DeliverableTask>) => {
    const existing = data.tasks.find((t) => t.id === id);
    const ok = await persistCloud(() =>
      updateFirestoreRecord('tasks', id, patch as Record<string, unknown>, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
    setChatterCtx((prev) =>
      prev && prev.recordId === id && patch.status ? { ...prev, currentStage: patch.status } : prev,
    );
    const label = patch.title ?? existing?.title ?? 'Deliverable';
    const diff = describePatchChanges(
      existing as unknown as Record<string, unknown> | undefined,
      patch as Record<string, unknown>,
      [
        { key: 'status', label: 'Stage' },
        { key: 'priority', label: 'Priority' },
        { key: 'assignee', label: 'Assignee' },
        { key: 'dueDate', label: 'Due' },
      ],
      data.profile.currency,
    );
    emitLiveChange('task', id, label, buildLiveChangeMessage('Updated', 'Deliverable', label, diff));

    const updatedTask: DeliverableTask | null = existing ? { ...existing, ...patch } : null;
    if (updatedTask) {
      // Category 6: Deliverable-to-Calendar Auto-Sync on reschedule / status change
      if (
        automationConfig.deliverableCalendarAutoSync &&
        (patch.dueDate !== undefined || patch.status !== undefined || patch.title !== undefined || patch.assignee !== undefined)
      ) {
        const syncAction = buildCalendarSyncForDeliverable(updatedTask, data.calendarEvents, ownerId);
        if (syncAction?.mode === 'create') {
          void handleCreateCalendarEvent(syncAction.event);
        } else if (syncAction?.mode === 'update') {
          void handleUpdateCalendarEvent(syncAction.id, syncAction.patch);
        }
      }

      // Category 6: Client Approval Auto-Advance & Notify
      if (
        automationConfig.clientApprovalAutoAdvance &&
        patch.status === 'approved' &&
        existing?.status !== 'approved'
      ) {
        const todayIso = getTodayIsoLocal();
        const approver = user?.displayName || data.profile.displayName || 'Client Portal';
        const chatter = buildApprovalChatterLog(updatedTask, ownerId, approver, todayIso);
        handleAddChatterLog({
          channel: chatter.channel,
          recordType: chatter.recordType,
          recordId: chatter.recordId,
          recordTitle: chatter.recordTitle,
          author: chatter.author,
          message: chatter.message,
          logType: chatter.logType,
          activityDueDate: chatter.activityDueDate,
          done: chatter.done,
        });
        appendAutomationLog(
          6,
          `Client Approval Auto-Advance · ${updatedTask.title}`,
          `Marked Calendar completed & posted update to #creative-reviews.`,
        );
      }
    }
  };

  const handleDeleteTask = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = data.tasks.find((t) => t.id === id);
    const ok = await persistCloud(() => deleteFirestoreRecord('tasks', id, bumpQuota));
    if (!ok) return;
    setData((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }));
    emitLiveChange('task', id, existing?.title ?? id, buildLiveChangeMessage('Deleted', 'Deliverable', existing?.title ?? id));
  };

  // Studio Calendar (Events, Social Posts & Work Details)
  const handleCreateCalendarEvent = async (ev: CalendarEvent) => {
    const record: CalendarEvent = { ...ev, ownerId };
    const ok = await persistCloud(() => createFirestoreRecord('calendarEvents', record, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      calendarEvents: [record, ...prev.calendarEvents.filter((e) => e.id !== record.id)],
    }));
    emitLiveChange(
      'calendar',
      record.id,
      record.title,
      buildLiveChangeMessage(
        'Added',
        `Calendar ${record.category}`,
        record.title,
        `${record.date}${record.startTime ? ` ${record.startTime}` : ''}${record.platform ? ` · ${record.platform}` : ''}`,
      ),
    );
  };

  const handleUpdateCalendarEvent = async (id: string, patch: Partial<CalendarEvent>) => {
    const existing = data.calendarEvents.find((e) => e.id === id);
    const ok = await persistCloud(() =>
      updateFirestoreRecord('calendarEvents', id, patch as Record<string, unknown>, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      calendarEvents: prev.calendarEvents.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
    const label = patch.title ?? existing?.title ?? 'Calendar Event';
    const diff = describePatchChanges(
      existing as unknown as Record<string, unknown> | undefined,
      patch as Record<string, unknown>,
      [
        { key: 'status', label: 'Status' },
        { key: 'date', label: 'Date' },
        { key: 'startTime', label: 'Time' },
        { key: 'assignee', label: 'Assignee' },
      ],
      data.profile.currency,
    );
    emitLiveChange('calendar', id, label, buildLiveChangeMessage('Updated', 'Calendar', label, diff));
  };

  const handleDeleteCalendarEvent = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = data.calendarEvents.find((e) => e.id === id);
    const ok = await persistCloud(() => deleteFirestoreRecord('calendarEvents', id, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      calendarEvents: prev.calendarEvents.filter((e) => e.id !== id),
    }));
    emitLiveChange('calendar', id, existing?.title ?? id, buildLiveChangeMessage('Deleted', 'Calendar Event', existing?.title ?? id));
  };

  // HR & Time Off
  const handleCreateMember = async (member: TeamMember) => {
    const record: TeamMember = { ...member, ownerId };
    const ok = await persistCloud(() => createFirestoreRecord('teamMembers', record, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      teamMembers: [record, ...prev.teamMembers.filter((m) => m.id !== record.id)],
    }));
    emitLiveChange(
      'member',
      record.id,
      record.name,
      buildLiveChangeMessage('Added', 'Team Member', record.name, `${record.role} · ${record.department}`),
    );
  };

  const handleAddMemberFromHr = (input: Omit<TeamMember, 'id' | 'ownerId'>) => {
    const rec: TeamMember = { ...input, id: generateSafeId('mem'), ownerId };
    void handleCreateMember(rec);
  };

  const handleUpdateMember = (
    id: string,
    patch: Partial<Omit<TeamMember, 'id' | 'ownerId'>>,
  ) => {
    const existing = data.teamMembers.find((m) => m.id === id);
    void persistCloud(() =>
      updateFirestoreRecord('teamMembers', id, patch as Record<string, unknown>, bumpQuota),
    );
    setData((prev) => ({
      ...prev,
      teamMembers: prev.teamMembers.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
    const label = patch.name ?? existing?.name ?? 'Team Member';
    const diff = describePatchChanges(
      existing as unknown as Record<string, unknown> | undefined,
      patch as Record<string, unknown>,
      [
        { key: 'role', label: 'Role' },
        { key: 'status', label: 'Status' },
        { key: 'billableRate', label: 'Billable Rate', format: 'currency' },
      ],
      data.profile.currency,
    );
    emitLiveChange('member', id, label, buildLiveChangeMessage('Updated', 'Team Member', label, diff));
    showToast('Employee rate card updated.');
  };

  const handleDeleteMember = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = data.teamMembers.find((m) => m.id === id);
    await persistCloud(() => deleteFirestoreRecord('teamMembers', id, bumpQuota));
    setData((prev) => ({ ...prev, teamMembers: prev.teamMembers.filter((m) => m.id !== id) }));
    emitLiveChange('member', id, existing?.name ?? id, buildLiveChangeMessage('Deleted', 'Team Member', existing?.name ?? id));
  };

  const handleAddLeaveRequest = (input: Omit<LeaveRequest, 'id' | 'ownerId'>) => {
    const rec: LeaveRequest = {
      ...input,
      status: canDeleteRecords ? input.status : 'pending',
      id: generateSafeId('lvr'),
      ownerId,
    };
    void persistCloud(() => createFirestoreRecord('leaveRequests', rec, bumpQuota));
    setData((prev) => ({ ...prev, leaveRequests: [rec, ...prev.leaveRequests] }));
    emitLiveChange(
      'leave',
      rec.id,
      rec.memberName,
      buildLiveChangeMessage('Added', 'Leave Request', rec.memberName, `${rec.leaveType} · ${rec.startDate} to ${rec.endDate}`),
    );
  };

  const handleUpdateLeaveStatus = (id: string, status: LeaveStatus) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can approve or decline leave.');
      return;
    }
    const existing = data.leaveRequests.find((l) => l.id === id);
    void persistCloud(() => updateFirestoreRecord('leaveRequests', id, { status }, bumpQuota));
    setData((prev) => ({
      ...prev,
      leaveRequests: prev.leaveRequests.map((l) => (l.id === id ? { ...l, status } : l)),
    }));
    emitLiveChange(
      'leave',
      id,
      existing?.memberName ?? id,
      buildLiveChangeMessage('Updated', 'Leave Request', existing?.memberName ?? id, `Status → ${status}`),
    );

    // Category 10: Leave Approval → Task & Follow-Up Reminder Auto-Handover
    if (
      automationConfig.leaveCoverageAutoHandover &&
      status === 'approved' &&
      existing &&
      existing.status !== 'approved'
    ) {
      const plan = buildLeaveCoverageHandoverPlan({
        leave: { ...existing, status: 'approved' },
        reminders: data.followUpReminders ?? [],
        tasks: data.tasks,
        activeRepPool,
      });
      if (plan && (plan.reminderUpdates.length > 0 || plan.taskUpdates.length > 0)) {
        for (const rUpd of plan.reminderUpdates) {
          void handleUpdateFollowUpReminder(rUpd.id, rUpd.patch);
        }
        for (const tUpd of plan.taskUpdates) {
          void handleUpdateTask(tUpd.id, tUpd.patch);
        }
        handleAddChatterLog({
          channel: 'general',
          recordType: 'leave',
          recordId: existing.id,
          recordTitle: `${existing.memberName} Leave Handover`,
          author: 'HR Coverage Automation',
          message: `Approved leave for ${existing.memberName} (${existing.startDate} → ${existing.endDate}). Auto-handed over ${plan.reminderUpdates.length} follow-up call(s) & ${plan.taskUpdates.length} task(s) to ${plan.backupAssignee}.`,
          logType: 'message',
          activityDueDate: existing.startDate,
          done: true,
        });
        appendAutomationLog(
          10,
          `Leave Coverage Handover · ${existing.memberName}`,
          `Reassigned ${plan.reminderUpdates.length} reminder(s) & ${plan.taskUpdates.length} task(s) to ${plan.backupAssignee}.`,
        );
        showToast(
          `Auto-handed over ${plan.reminderUpdates.length} reminder(s) & ${plan.taskUpdates.length} task(s) from ${existing.memberName} to ${plan.backupAssignee}.`,
        );
      }
    }
  };

  const handleDeleteLeaveRequest = (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = data.leaveRequests.find((l) => l.id === id);
    void persistCloud(() => deleteFirestoreRecord('leaveRequests', id, bumpQuota));
    setData((prev) => ({ ...prev, leaveRequests: prev.leaveRequests.filter((l) => l.id !== id) }));
    emitLiveChange('leave', id, existing?.memberName ?? id, buildLiveChangeMessage('Deleted', 'Leave Request', existing?.memberName ?? id));
  };

  // Timesheets
  const handleCreateTimeEntry = async (entry: TimeEntry) => {
    await persistCloud(() => createFirestoreRecord('timeEntries', entry, bumpQuota));
    setData((prev) => ({ ...prev, timeEntries: [entry, ...prev.timeEntries] }));
    emitLiveChange(
      'time',
      entry.id,
      entry.taskTitle,
      buildLiveChangeMessage('Added', 'Timesheet', entry.taskTitle, `${entry.hours}h · ${entry.clientName}`),
    );
    showToast(`Logged ${entry.hours}h for ${entry.clientName}.`);
  };

  const handleDeleteTimeEntry = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = data.timeEntries.find((t) => t.id === id);
    await persistCloud(() => deleteFirestoreRecord('timeEntries', id, bumpQuota));
    setData((prev) => ({ ...prev, timeEntries: prev.timeEntries.filter((t) => t.id !== id) }));
    emitLiveChange('time', id, existing?.taskTitle ?? id, buildLiveChangeMessage('Deleted', 'Timesheet', existing?.taskTitle ?? id));
  };

  // Attendance Logs (Employee Time In / Time Out)
  const handleClockIn = async (notes: string) => {
    const emailLower = normalizeEmail(user?.email || data.profile.email || '');
    if (!emailLower) {
      showToast('Sign in with your verified email to clock in.');
      return;
    }
    const existingOpen = getActiveShiftForUser(data.attendanceLogs ?? [], emailLower);
    if (existingOpen) {
      showToast('You are already clocked in. Tap Time Out first.');
      return;
    }
    const now = new Date();
    const rec: AttendanceLog = {
      id: generateSafeId('att'),
      ownerId,
      userEmail: emailLower,
      userName: currentOwnerDisplayName || emailLower,
      date: getLocalDateString(now),
      timeIn: getLocalTimeString(now),
      timeOut: '',
      totalHours: 0,
      status: 'clocked_in',
      notes: notes.slice(0, 400),
    };
    setData((prev) => ({ ...prev, attendanceLogs: [rec, ...(prev.attendanceLogs ?? [])] }));
    await persistCloud(() => createFirestoreRecord('attendanceLogs', rec, bumpQuota));
    showToast(`Successfully clocked in at ${rec.timeIn}. Have a great shift!`, undefined, undefined, {
      subtitle: 'Clocked In',
      variant: 'clock_in',
    });
  };

  const handleClockOut = async (logId: string, notes: string) => {
    const target = (data.attendanceLogs ?? []).find((l) => l.id === logId);
    if (!target) return;
    const timeOut = getLocalTimeString(new Date());
    const totalHours = calculateShiftHours(target.timeIn, timeOut);
    const patch: Partial<AttendanceLog> = {
      timeOut,
      totalHours,
      status: 'clocked_out',
      notes: (notes ?? target.notes ?? '').slice(0, 400),
    };
    setData((prev) => ({
      ...prev,
      attendanceLogs: (prev.attendanceLogs ?? []).map((l) =>
        l.id === logId ? { ...l, ...patch } : l,
      ),
    }));
    await persistCloud(() => updateFirestoreRecord('attendanceLogs', logId, patch, bumpQuota));
    showToast(`Successfully clocked out at ${timeOut} · ${totalHours}h logged.`, undefined, undefined, {
      subtitle: 'Clocked Out',
      variant: 'clock_out',
    });
  };

  const handleQuickClockToggle = async () => {
    const emailLower = normalizeEmail(user?.email || data.profile.email || '');
    const openShift = getActiveShiftForUser(data.attendanceLogs ?? [], emailLower);
    if (openShift) {
      await handleClockOut(openShift.id, openShift.notes || '');
    } else {
      await handleClockIn('Quick mobile check-in');
    }
  };

  const handleDeleteAttendanceLog = async (logId: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    setData((prev) => ({
      ...prev,
      attendanceLogs: (prev.attendanceLogs ?? []).filter((l) => l.id !== logId),
    }));
    await persistCloud(() => deleteFirestoreRecord('attendanceLogs', logId, bumpQuota));
    showToast('Attendance log removed.');
  };

  // Dedicated Client Portal Chat Messages (Strictly separate from internal Discussions)
  const handleSendClientMessage = async (
    clientId: string,
    clientName: string,
    message: string,
  ) => {
    const cleaned = sanitizeText(message, 1200);
    if (!cleaned || !clientId) return;
    const senderRole: 'agency' | 'client' =
      activeRole === 'client_viewer' ? 'client' : 'agency';
    const senderEmail = (userEmail || data.profile.email || 'team@desimuchads.local')
      .trim()
      .toLowerCase();
    const senderName =
      sanitizeText(
        user?.displayName || data.profile.displayName || (senderRole === 'client' ? clientName : 'Agency Team'),
        120,
      ) || 'Team';
    const rec: ClientMessage = {
      id: generateSafeId('cmsg'),
      ownerId,
      clientId,
      clientName: sanitizeText(clientName, 120) || 'Client',
      senderEmail,
      senderName,
      senderRole,
      message: cleaned,
      sentAtIso: new Date().toISOString(),
    };
    setData((prev) => ({
      ...prev,
      clientMessages: [...(prev.clientMessages ?? []), rec],
    }));
    await persistCloud(() => createFirestoreRecord('clientMessages', rec, bumpQuota));
    showToast(
      senderRole === 'client'
        ? `Message sent to ${data.profile.agencyName}.`
        : `Sent message to ${clientName} in Client Portal.`,
    );
  };

  const handleDeleteClientMessage = async (msgId: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    setData((prev) => ({
      ...prev,
      clientMessages: (prev.clientMessages ?? []).filter((m) => m.id !== msgId),
    }));
    await persistCloud(() => deleteFirestoreRecord('clientMessages', msgId, bumpQuota));
    showToast('Client chat message removed.');
  };

  // One-Tap Qualified Lead -> Client + Won Deal + 3 Kickoff Deliverable Tasks
  const handleConvertLeadToClientBundle = async (lead: LeadContact) => {
    const bundle = buildLeadConversionBundle({
      lead,
      ownerId,
      actorName: actorLabel,
      defaultRetainer: data.profile.currency === 'INR' ? 25000 : 1500,
    });
    const existingClient = data.clients.find(
      (c) => c.name.trim().toLowerCase() === lead.businessName.trim().toLowerCase(),
    );
    const targetClient = existingClient ?? bundle.client;
    if (!existingClient) {
      await handleCreateClient(targetClient);
    }
    await handleCreateDeal({
      ...bundle.deal,
      companyName: targetClient.name,
    });
    for (const task of bundle.tasks) {
      await handleCreateTask({
        ...task,
        clientId: targetClient.id,
        clientName: targetClient.name,
      });
    }
    if (lead.status !== 'converted') {
      await handleUpdateLeadContact(lead.id, { status: 'converted' });
    }
    showToast(
      existingClient
        ? `Linked "${lead.businessName}" to existing Client + Won Deal + 3 kickoff tasks.`
        : `Converted "${lead.businessName}" into Client + Won Deal + 3 kickoff tasks!`,
      'Open Projects',
      'deliverables',
    );
  };

  // Helpdesk Tickets
  const handleAddTicket = (input: Omit<HelpdeskTicket, 'id' | 'ownerId'>) => {
    const rec: HelpdeskTicket = { ...input, id: generateSafeId('tkt'), ownerId };
    void persistCloud(() => createFirestoreRecord('tickets', rec, bumpQuota));
    setData((prev) => ({ ...prev, tickets: [rec, ...prev.tickets] }));
    emitLiveChange(
      'ticket',
      rec.id,
      `${rec.ticketNumber} · ${rec.subject}`,
      buildLiveChangeMessage('Added', 'Ticket', `${rec.ticketNumber} (${rec.clientName})`, `${rec.subject} · ${rec.priority}`),
    );
  };

  const handleUpdateTicket = (
    id: string,
    patch: Partial<Omit<HelpdeskTicket, 'id' | 'ownerId'>>,
  ) => {
    const existing = data.tickets.find((t) => t.id === id);
    void persistCloud(() =>
      updateFirestoreRecord('tickets', id, patch as Record<string, unknown>, bumpQuota),
    );
    setData((prev) => ({
      ...prev,
      tickets: prev.tickets.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
    const label = existing ? `${existing.ticketNumber} · ${patch.subject ?? existing.subject}` : id;
    const diff = describePatchChanges(
      existing as unknown as Record<string, unknown> | undefined,
      patch as Record<string, unknown>,
      [
        { key: 'stage', label: 'Stage' },
        { key: 'priority', label: 'Priority' },
        { key: 'assignee', label: 'Assignee' },
      ],
      data.profile.currency,
    );
    emitLiveChange('ticket', id, label, buildLiveChangeMessage('Updated', 'Ticket', label, diff));
    showToast('Helpdesk ticket updated.');
  };

  const handleUpdateTicketStage = (id: string, stage: TicketStage) => {
    const existing = data.tickets.find((t) => t.id === id);
    void persistCloud(() => updateFirestoreRecord('tickets', id, { stage }, bumpQuota));
    setData((prev) => ({
      ...prev,
      tickets: prev.tickets.map((t) => (t.id === id ? { ...t, stage } : t)),
    }));
    setChatterCtx((prev) => (prev && prev.recordId === id ? { ...prev, currentStage: stage } : prev));
    const label = existing ? `${existing.ticketNumber} · ${existing.subject}` : id;
    emitLiveChange('ticket', id, label, buildLiveChangeMessage('Updated', 'Ticket', label, `Stage: ${existing?.stage ?? 'new'} → ${stage}`));
  };

  const handleDeleteTicket = (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = data.tickets.find((t) => t.id === id);
    void persistCloud(() => deleteFirestoreRecord('tickets', id, bumpQuota));
    setData((prev) => ({ ...prev, tickets: prev.tickets.filter((t) => t.id !== id) }));
    const label = existing ? `${existing.ticketNumber} · ${existing.subject}` : id;
    emitLiveChange('ticket', id, label, buildLiveChangeMessage('Deleted', 'Ticket', label));
  };

  // Client Portal -> Revision Request creates a real Helpdesk ticket
  const handleRequestRevisionFromPortal = (client: Client, task: DeliverableTask) => {
    const tktNum = `HD-${String(105 + data.tickets.length).padStart(4, '0')}`;
    const defaultDue = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    handleAddTicket({
      ticketNumber: tktNum,
      clientId: client.id,
      clientName: client.name,
      subject: `Revision requested: ${task.title}`,
      category: 'Creative Revision',
      priority: 'high',
      stage: 'new',
      assignee: task.assignee || client.accountManager || 'Unassigned',
      dueDate: task.dueDate || defaultDue,
      notes: `Requested via Client Portal for deliverable "${task.title}" (${task.deliverableType}).`,
    });
    showToast(`Revision ticket ${tktNum} opened in Helpdesk.`, 'Open Helpdesk', 'helpdesk');
  };

  // Client Portal -> Inline Revision Request with feedback note updates deliverable cleanly
  const handleRequestRevisionWithNote = async (taskId: string, note: string) => {
    const cleaned = sanitizeText(note, 380);
    if (!cleaned) return;
    await handleUpdateTask(taskId, {
      status: 'in_production',
      revisionNote: cleaned,
    });
    showToast('Revision feedback sent to the creative team.');
  };

  // Knowledge Wiki
  const handleAddKnowledgeDoc = (input: Omit<KnowledgeDoc, 'id' | 'ownerId'>) => {
    const rec: KnowledgeDoc = { ...input, id: generateSafeId('knw'), ownerId };
    void persistCloud(() => createFirestoreRecord('knowledgeDocs', rec, bumpQuota));
    setData((prev) => ({ ...prev, knowledgeDocs: [rec, ...prev.knowledgeDocs] }));
    emitLiveChange('knowledge', rec.id, rec.title, buildLiveChangeMessage('Added', 'Playbook', rec.title, rec.category));
  };

  const handleUpdateKnowledgeDoc = (
    id: string,
    patch: Partial<Omit<KnowledgeDoc, 'id' | 'ownerId'>>,
  ) => {
    const existing = data.knowledgeDocs.find((d) => d.id === id);
    void persistCloud(() =>
      updateFirestoreRecord('knowledgeDocs', id, patch as Record<string, unknown>, bumpQuota),
    );
    setData((prev) => ({
      ...prev,
      knowledgeDocs: prev.knowledgeDocs.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
    const label = patch.title ?? existing?.title ?? 'Playbook';
    emitLiveChange('knowledge', id, label, buildLiveChangeMessage('Updated', 'Playbook', label));
  };

  const handleDeleteKnowledgeDoc = (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = data.knowledgeDocs.find((d) => d.id === id);
    void persistCloud(() => deleteFirestoreRecord('knowledgeDocs', id, bumpQuota));
    setData((prev) => ({ ...prev, knowledgeDocs: prev.knowledgeDocs.filter((d) => d.id !== id) }));
    emitLiveChange('knowledge', id, existing?.title ?? id, buildLiveChangeMessage('Deleted', 'Playbook', existing?.title ?? id));
  };

  // Workspace Roles & Real Firebase Team Access (Atomic workspaceRoles + workspaceAccess)
  const handleCreateWorkspaceRole = async (input: Omit<WorkspaceRole, 'id' | 'ownerId'>) => {
    const rec: WorkspaceRole = {
      ...input,
      email: normalizeEmail(input.email),
      id: generateSafeId('rol'),
      ownerId,
    };
    if (!user) {
      setData((prev) => ({ ...prev, workspaceRoles: [rec, ...prev.workspaceRoles] }));
      showToast(
        `Saved ${rec.name} locally only. Connect Google/Firebase Cloud Sync so co-owners can sign in from other devices.`,
      );
      return;
    }
    const ok = await persistCloud(
      () => createWorkspaceRoleWithAccess(ownerId, data.profile.agencyName, rec, bumpQuota),
      'Could not grant Firebase team access.',
    );
    if (!ok) return;
    setData((prev) => ({ ...prev, workspaceRoles: [rec, ...prev.workspaceRoles] }));
    emitLiveChange(
      'team_access',
      rec.id,
      rec.name,
      buildLiveChangeMessage(
        'Added',
        'Team Access',
        `${rec.name} (${rec.email})`,
        `Role: ${rec.role.replace('_', ' ')}`,
      ),
    );
    showToast(`Granted ${rec.role.replace('_', ' ')} live Firebase access to ${rec.name}.`);
  };

  const handleUpdateWorkspaceRole = async (id: string, patch: Partial<WorkspaceRole>) => {
    const existingRole = data.workspaceRoles.find((r) => r.id === id);
    if (existingRole) {
      const ok = await persistCloud(
        () =>
          updateWorkspaceRoleWithAccess(
            ownerId,
            data.profile.agencyName,
            existingRole,
            patch,
            bumpQuota,
          ),
        'Could not update Firebase team access.',
      );
      if (!ok) return;
    }
    setData((prev) => ({
      ...prev,
      workspaceRoles: prev.workspaceRoles.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
    const targetName = existingRole ? `${existingRole.name} (${existingRole.email})` : id;
    const detail =
      patch.status === 'revoked'
        ? 'Access suspended live'
        : patch.status === 'active'
          ? 'Access reactivated live'
          : patch.role
            ? `Role → ${patch.role.replace('_', ' ')}`
            : patch.allowedSections
              ? `${patch.allowedSections.length} sections enabled`
              : patch.assignedClientIds
                ? `${patch.assignedClientIds.length} client brand(s) assigned`
                : 'Permissions updated';
    emitLiveChange(
      'team_access',
      id,
      existingRole?.name ?? 'Team Member',
      buildLiveChangeMessage('Updated', 'Team Access', targetName, detail),
    );
    showToast(
      patch.status === 'revoked'
        ? 'Team access revoked live across all devices.'
        : 'Team permissions synced live.',
    );
  };

  const handleDeleteWorkspaceRole = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existingRole = data.workspaceRoles.find((r) => r.id === id);
    if (existingRole) {
      const ok = await persistCloud(
        () => deleteWorkspaceRoleWithAccess(ownerId, id, existingRole.email, bumpQuota),
        'Could not remove team access from Firebase.',
      );
      if (!ok) return;
    }
    setData((prev) => ({
      ...prev,
      workspaceRoles: prev.workspaceRoles.filter((r) => r.id !== id),
    }));
    emitLiveChange(
      'team_access',
      id,
      existingRole?.name ?? id,
      buildLiveChangeMessage(
        'Deleted',
        'Team Access',
        existingRole ? `${existingRole.name} (${existingRole.email})` : id,
      ),
    );
    showToast('Removed team member access.');
  };

  // Marketing Attribution: UTM Links, Creative Library, Media Plans
  const handleCreateUtmLink = (input: Omit<UtmLink, 'id' | 'ownerId'>) => {
    const rec: UtmLink = { ...input, id: generateSafeId('utm'), ownerId };
    void persistCloud(() => createFirestoreRecord('utmLinks', rec, bumpQuota));
    setData((prev) => ({ ...prev, utmLinks: [rec, ...prev.utmLinks] }));
    showToast(`Saved UTM tracking link "${rec.label}".`);
  };

  const handleDeleteUtmLink = (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    void persistCloud(() => deleteFirestoreRecord('utmLinks', id, bumpQuota));
    setData((prev) => ({ ...prev, utmLinks: prev.utmLinks.filter((u) => u.id !== id) }));
  };

  const handleCreateCreativeAsset = (input: Omit<CreativeAsset, 'id' | 'ownerId'>) => {
    const rec: CreativeAsset = { ...input, id: generateSafeId('cre'), ownerId };
    void persistCloud(() => createFirestoreRecord('creativeAssets', rec, bumpQuota));
    setData((prev) => ({ ...prev, creativeAssets: [rec, ...prev.creativeAssets] }));
    showToast(`Added creative asset "${rec.title}".`);
  };

  const handleUpdateCreativeStatus = (id: string, status: CreativeStatus) => {
    void persistCloud(() => updateFirestoreRecord('creativeAssets', id, { status }, bumpQuota));
    setData((prev) => ({
      ...prev,
      creativeAssets: prev.creativeAssets.map((c) => (c.id === id ? { ...c, status } : c)),
    }));
  };

  const handleDeleteCreativeAsset = (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    void persistCloud(() => deleteFirestoreRecord('creativeAssets', id, bumpQuota));
    setData((prev) => ({
      ...prev,
      creativeAssets: prev.creativeAssets.filter((c) => c.id !== id),
    }));
  };

  const handleCreateMediaPlan = (input: Omit<MediaPlanRow, 'id' | 'ownerId'>) => {
    const rec: MediaPlanRow = { ...input, id: generateSafeId('mpl'), ownerId };
    void persistCloud(() => createFirestoreRecord('mediaPlans', rec, bumpQuota));
    setData((prev) => ({ ...prev, mediaPlans: [rec, ...prev.mediaPlans] }));
    showToast(`Added media plan allocation for ${rec.clientName}.`);
  };

  const handleDeleteMediaPlan = (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    void persistCloud(() => deleteFirestoreRecord('mediaPlans', id, bumpQuota));
    setData((prev) => ({ ...prev, mediaPlans: prev.mediaPlans.filter((m) => m.id !== id) }));
  };

  // Cloud File Vault
  const handleCreateVaultFile = async (file: VaultFile) => {
    const record: VaultFile = { ...file, ownerId };
    const ok = await persistCloud(() => createFirestoreRecord('vaultFiles', record, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      vaultFiles: [record, ...(prev.vaultFiles ?? [])],
    }));
    emitLiveChange(
      'hr',
      record.id,
      record.title,
      buildLiveChangeMessage('Added', 'Cloud Vault', record.title, `${record.category} · ${record.accessScope}`),
    );
  };

  const handleDeleteVaultFile = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const existing = (data.vaultFiles ?? []).find((f) => f.id === id);
    const ok = await persistCloud(() => deleteFirestoreRecord('vaultFiles', id, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      vaultFiles: (prev.vaultFiles ?? []).filter((f) => f.id !== id),
    }));
    emitLiveChange(
      'hr',
      id,
      existing?.title ?? id,
      buildLiveChangeMessage('Deleted', 'Cloud Vault', existing?.title ?? id),
    );
  };

  // HR Recruitment Candidates (live Firestore sync)
  const handleCreateRecruitmentCandidate = async (candidate: RecruitmentCandidate) => {
    const ok = await persistCloud(() =>
      createFirestoreRecord('recruitmentCandidates', candidate, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      recruitmentCandidates: [candidate, ...(prev.recruitmentCandidates ?? [])],
    }));
    showToast(`Added candidate "${candidate.fullName}" to cloud pipeline.`);
  };

  const handleUpdateRecruitmentCandidate = async (
    id: string,
    patch: Partial<RecruitmentCandidate>,
  ) => {
    const ok = await persistCloud(() =>
      updateFirestoreRecord('recruitmentCandidates', id, patch, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      recruitmentCandidates: (prev.recruitmentCandidates ?? []).map((c) =>
        c.id === id ? { ...c, ...patch } : c,
      ),
    }));
  };

  const handleDeleteRecruitmentCandidate = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const ok = await persistCloud(() =>
      deleteFirestoreRecord('recruitmentCandidates', id, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      recruitmentCandidates: (prev.recruitmentCandidates ?? []).filter((c) => c.id !== id),
    }));
  };

  // Marketing Comms Broadcasts & Delivery Log (live Firestore sync)
  const handleCreateCommsBroadcast = async (item: CommsBroadcast) => {
    const ok = await persistCloud(() =>
      createFirestoreRecord('commsBroadcasts', item, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      commsBroadcasts: [item, ...(prev.commsBroadcasts ?? [])],
    }));
    showToast(`Saved ${item.channel} campaign "${item.subject}" to shared log.`);
  };

  const handleUpdateCommsBroadcast = async (id: string, patch: Partial<CommsBroadcast>) => {
    const ok = await persistCloud(() =>
      updateFirestoreRecord('commsBroadcasts', id, patch, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      commsBroadcasts: (prev.commsBroadcasts ?? []).map((b) =>
        b.id === id ? { ...b, ...patch } : b,
      ),
    }));
  };

  const handleDeleteCommsBroadcast = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const ok = await persistCloud(() =>
      deleteFirestoreRecord('commsBroadcasts', id, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      commsBroadcasts: (prev.commsBroadcasts ?? []).filter((b) => b.id !== id),
    }));
  };

  // Client Pulse NPS Surveys (live Firestore sync)
  const handleCreateNpsSurvey = async (item: NpsSurveyResponse) => {
    const ok = await persistCloud(() => createFirestoreRecord('npsSurveys', item, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      npsSurveys: [item, ...(prev.npsSurveys ?? [])],
    }));
    showToast(`Logged NPS ${item.score}/10 for ${item.clientName}.`);
  };

  const handleDeleteNpsSurvey = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const ok = await persistCloud(() => deleteFirestoreRecord('npsSurveys', id, bumpQuota));
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      npsSurveys: (prev.npsSurveys ?? []).filter((s) => s.id !== id),
    }));
  };

  // Rule-Based Lead Routing Rules (live Firestore sync)
  const handleCreateLeadRoutingRule = async (rule: LeadRoutingRule) => {
    const ok = await persistCloud(() =>
      createFirestoreRecord('leadRoutingRules', rule, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      leadRoutingRules: [...(prev.leadRoutingRules ?? []), rule],
    }));
  };

  const handleUpdateLeadRoutingRule = async (id: string, patch: Partial<LeadRoutingRule>) => {
    const ok = await persistCloud(() =>
      updateFirestoreRecord('leadRoutingRules', id, patch, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      leadRoutingRules: (prev.leadRoutingRules ?? []).map((r) =>
        r.id === id ? { ...r, ...patch } : r,
      ),
    }));
  };

  const handleDeleteLeadRoutingRule = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete records.');
      return;
    }
    const ok = await persistCloud(() =>
      deleteFirestoreRecord('leadRoutingRules', id, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      leadRoutingRules: (prev.leadRoutingRules ?? []).filter((r) => r.id !== id),
    }));
  };

  // Employee Lead Review Box (Submitted by Employees → Confirmed & Routed by Owners)
  const handleCreateEmployeeLeadSubmission = async (submission: EmployeeLeadSubmission) => {
    const record: EmployeeLeadSubmission = {
      ...submission,
      ownerId,
      submittedByEmail: (userEmail || submission.submittedByEmail || '').trim().toLowerCase(),
    };
    const ok = await persistCloud(() =>
      createFirestoreRecord('employeeLeadSubmissions', record, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      employeeLeadSubmissions: [
        record,
        ...(prev.employeeLeadSubmissions ?? []).filter((s) => s.id !== record.id),
      ],
    }));
    emitLiveChange(
      'lead_review_box',
      record.id,
      record.businessName,
      buildLiveChangeMessage(
        'Added',
        'Lead Review Box',
        record.businessName,
        `Submitted by ${record.submittedByName}`,
      ),
    );
  };

  const handleResubmitEmployeeLeadSubmission = async (
    id: string,
    patch: Partial<EmployeeLeadSubmission>,
  ) => {
    const ok = await persistCloud(() =>
      updateFirestoreRecord(
        'employeeLeadSubmissions',
        id,
        patch as Record<string, unknown>,
        bumpQuota,
      ),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      employeeLeadSubmissions: (prev.employeeLeadSubmissions ?? []).map((s) =>
        s.id === id ? { ...s, ...patch } : s,
      ),
    }));
  };

  const handleOwnerSendSubmissionToFollowUp = async (
    submission: EmployeeLeadSubmission,
    opts: { followUpDate: string; followUpTime: string; assignedTo: string; ownerNote: string },
  ) => {
    const rem = buildFollowUpFromSubmission({
      submission,
      ownerId,
      followUpDate: opts.followUpDate,
      followUpTime: opts.followUpTime,
      assignedTo: opts.assignedTo,
      createdBy: actorLabel,
      ownerNote: opts.ownerNote,
    });
    await handleCreateFollowUpReminder(rem);
    const patch: Partial<EmployeeLeadSubmission> = {
      status: 'sent_to_followup',
      ownerNote: opts.ownerNote.trim().slice(0, 500),
      reviewedBy: actorLabel.slice(0, 120),
      reviewedAtIso: new Date().toISOString().slice(0, 40),
      linkedReminderId: rem.id,
    };
    const ok = await persistCloud(() =>
      updateFirestoreRecord(
        'employeeLeadSubmissions',
        submission.id,
        patch as Record<string, unknown>,
        bumpQuota,
      ),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      employeeLeadSubmissions: (prev.employeeLeadSubmissions ?? []).map((s) =>
        s.id === submission.id ? { ...s, ...patch } : s,
      ),
    }));
    showToast(`Confirmed "${submission.businessName}" and sent to Follow-Up Queue.`);
  };

  const handleOwnerSendSubmissionToPipeline = async (
    submission: EmployeeLeadSubmission,
    opts: { expectedCloseDate: string; ownerNote: string },
  ) => {
    let linkedLeadId = submission.sourceLeadId || submission.linkedLeadId || '';
    if (!linkedLeadId) {
      const lead = buildLeadContactFromSubmission({
        submission,
        ownerId,
        status: 'qualified',
      });
      await handleCreateLeadContact(lead);
      linkedLeadId = lead.id;
    } else {
      await handleUpdateLeadContact(linkedLeadId, { status: 'qualified' });
    }
    const deal = buildDealFromSubmission({
      submission,
      ownerId,
      expectedCloseDate: opts.expectedCloseDate,
      ownerNote: opts.ownerNote,
    });
    await handleCreateDeal(deal);
    const patch: Partial<EmployeeLeadSubmission> = {
      status: 'sent_to_pipeline',
      ownerNote: opts.ownerNote.trim().slice(0, 500),
      reviewedBy: actorLabel.slice(0, 120),
      reviewedAtIso: new Date().toISOString().slice(0, 40),
      linkedDealId: deal.id,
      linkedLeadId,
    };
    const ok = await persistCloud(() =>
      updateFirestoreRecord(
        'employeeLeadSubmissions',
        submission.id,
        patch as Record<string, unknown>,
        bumpQuota,
      ),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      employeeLeadSubmissions: (prev.employeeLeadSubmissions ?? []).map((s) =>
        s.id === submission.id ? { ...s, ...patch } : s,
      ),
    }));
    showToast(`Confirmed "${submission.businessName}" and added to Lead Sales Pipeline.`);
  };

  const handleOwnerSendSubmissionToBoth = async (
    submission: EmployeeLeadSubmission,
    opts: {
      followUpDate: string;
      followUpTime: string;
      assignedTo: string;
      expectedCloseDate: string;
      ownerNote: string;
    },
  ) => {
    let linkedLeadId = submission.sourceLeadId || submission.linkedLeadId || '';
    if (!linkedLeadId) {
      const lead = buildLeadContactFromSubmission({
        submission,
        ownerId,
        followUpDate: opts.followUpDate,
        status: 'qualified',
      });
      await handleCreateLeadContact(lead);
      linkedLeadId = lead.id;
    } else {
      await handleUpdateLeadContact(linkedLeadId, {
        status: 'qualified',
        followUpDate: opts.followUpDate,
      });
    }
    const deal = buildDealFromSubmission({
      submission,
      ownerId,
      expectedCloseDate: opts.expectedCloseDate,
      ownerNote: opts.ownerNote,
    });
    await handleCreateDeal(deal);
    const rem = buildFollowUpFromSubmission({
      submission: { ...submission, linkedLeadId },
      ownerId,
      followUpDate: opts.followUpDate,
      followUpTime: opts.followUpTime,
      assignedTo: opts.assignedTo,
      createdBy: actorLabel,
      ownerNote: opts.ownerNote,
    });
    await handleCreateFollowUpReminder(rem);
    const patch: Partial<EmployeeLeadSubmission> = {
      status: 'sent_to_both',
      ownerNote: opts.ownerNote.trim().slice(0, 500),
      reviewedBy: actorLabel.slice(0, 120),
      reviewedAtIso: new Date().toISOString().slice(0, 40),
      linkedReminderId: rem.id,
      linkedDealId: deal.id,
      linkedLeadId,
    };
    const ok = await persistCloud(() =>
      updateFirestoreRecord(
        'employeeLeadSubmissions',
        submission.id,
        patch as Record<string, unknown>,
        bumpQuota,
      ),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      employeeLeadSubmissions: (prev.employeeLeadSubmissions ?? []).map((s) =>
        s.id === submission.id ? { ...s, ...patch } : s,
      ),
    }));
    showToast(`Sent "${submission.businessName}" to BOTH Sales Pipeline & Follow-Up Queue!`);
  };

  const handleOwnerReturnSubmission = async (id: string, ownerNote: string) => {
    const patch: Partial<EmployeeLeadSubmission> = {
      status: 'returned',
      ownerNote: ownerNote.trim().slice(0, 500),
      reviewedBy: actorLabel.slice(0, 120),
      reviewedAtIso: new Date().toISOString().slice(0, 40),
    };
    const ok = await persistCloud(() =>
      updateFirestoreRecord(
        'employeeLeadSubmissions',
        id,
        patch as Record<string, unknown>,
        bumpQuota,
      ),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      employeeLeadSubmissions: (prev.employeeLeadSubmissions ?? []).map((s) =>
        s.id === id ? { ...s, ...patch } : s,
      ),
    }));
    showToast('Returned lead to employee with feedback.');
  };

  const handleOwnerArchiveSubmission = async (id: string) => {
    const patch: Partial<EmployeeLeadSubmission> = {
      status: 'archived',
      reviewedBy: actorLabel.slice(0, 120),
      reviewedAtIso: new Date().toISOString().slice(0, 40),
    };
    const ok = await persistCloud(() =>
      updateFirestoreRecord(
        'employeeLeadSubmissions',
        id,
        patch as Record<string, unknown>,
        bumpQuota,
      ),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      employeeLeadSubmissions: (prev.employeeLeadSubmissions ?? []).map((s) =>
        s.id === id ? { ...s, ...patch } : s,
      ),
    }));
    showToast('Archived submission.');
  };

  const handleOwnerDeleteSubmission = async (id: string) => {
    if (!canDeleteRecords) {
      showToast('Only Admin and Owners can delete submissions.');
      return;
    }
    const ok = await persistCloud(() =>
      deleteFirestoreRecord('employeeLeadSubmissions', id, bumpQuota),
    );
    if (!ok) return;
    setData((prev) => ({
      ...prev,
      employeeLeadSubmissions: (prev.employeeLeadSubmissions ?? []).filter((s) => s.id !== id),
    }));
  };

  // Retainer Overburn -> 1-Click Change-Order Quote
  const handleCreateChangeOrderFromAlert = (alert: RetainerAlert) => {
    const totals = computeQuotationTotal(0, alert.suggestedOverageFee, 0, data.profile.defaultTaxRate);
    const quoteNumber = `S${String(44 + data.quotations.length).padStart(5, '0')}`;
    const validUntil = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
    const rec: Quotation = {
      id: generateSafeId('quo'),
      ownerId,
      quoteNumber,
      clientId: alert.clientId,
      clientName: alert.clientName,
      title: `Retainer Overage Change-Order (${alert.burnPct}% burn)`,
      status: 'draft',
      validUntil,
      retainerAmount: 0,
      setupFee: alert.suggestedOverageFee,
      discountPct: 0,
      taxRate: data.profile.defaultTaxRate,
      totalAmount: totals.grandTotal,
      lineItems: [
        `Supplemental Studio Capacity (${alert.loggedHours}h logged vs ${alert.retainerHours}h cap)`,
        alert.overageHours > 0
          ? `Approved Overage Coverage (+${alert.overageHours}h)`
          : 'Buffer Hours Top-Up (15% retainer expansion)',
      ],
      notes: `Auto-generated from Retainer Overburn Alert (${alert.burnPct}% utilization).`,
    };
    void persistCloud(() => createFirestoreRecord('quotations', rec, bumpQuota));
    setData((prev) => ({ ...prev, quotations: [rec, ...prev.quotations] }));
    navigateTo('sales');
    showToast(`Change-Order Quote ${quoteNumber} created for ${alert.clientName}.`);
  };

  // AI Copilot Save Callbacks
  const handleSaveAiQuotation = async (draft: Omit<Quotation, 'id' | 'ownerId'>) => {
    const rec: Quotation = { ...draft, id: generateSafeId('quo'), ownerId };
    await persistCloud(() => createFirestoreRecord('quotations', rec, bumpQuota));
    setData((prev) => ({ ...prev, quotations: [rec, ...prev.quotations] }));
    showToast(`AI Proposal saved as Quotation ${rec.quoteNumber}.`, 'Open Sales', 'sales');
  };

  const handleSaveAiTask = async (draft: Omit<DeliverableTask, 'id' | 'ownerId'>) => {
    const rec: DeliverableTask = { ...draft, id: generateSafeId('tsk'), ownerId };
    await persistCloud(() => createFirestoreRecord('tasks', rec, bumpQuota));
    setData((prev) => ({ ...prev, tasks: [rec, ...prev.tasks] }));
    showToast(`Saved "${rec.title}" to Projects.`, 'Open Projects', 'deliverables');
  };

  const handleSaveAiKnowledgeDoc = async (draft: Omit<KnowledgeDoc, 'id' | 'ownerId'>) => {
    const rec: KnowledgeDoc = { ...draft, id: generateSafeId('knw'), ownerId };
    await persistCloud(() => createFirestoreRecord('knowledgeDocs', rec, bumpQuota));
    setData((prev) => ({ ...prev, knowledgeDocs: [rec, ...prev.knowledgeDocs] }));
    showToast(`Saved "${rec.title}" to Knowledge Base.`, 'Open Wiki', 'knowledge');
  };

  const handleSaveProfile = async (patch: Partial<Omit<UserProfile, 'id' | 'email'>>) => {
    const nextProfile = { ...data.profile, ...patch };
    await persistCloud(async () => {
      if (user && isOwnWorkspace) {
        await updateUserProfileInFirestore(user.uid, patch, bumpQuota);
      }
      if (user && canManageTeam) {
        await saveWorkspaceSettingsInFirestore(
          ownerId,
          {
            ownerId,
            agencyName: nextProfile.agencyName,
            currency: nextProfile.currency,
            defaultTaxRate: nextProfile.defaultTaxRate,
            targetUtilization: nextProfile.targetUtilization,
            mrrGoal,
            studioTheme: DEFAULT_STUDIO_THEME,
            ...billingMeta,
          },
          bumpQuota,
        );
      }
    }, 'Could not save agency settings to Firebase.');
    setData((prev) => ({ ...prev, profile: nextProfile }));
  };

  const handleSaveBillingMeta = async (nextMeta: AgencyBillingMeta) => {
    const cleaned: AgencyBillingMeta = {
      gstin: sanitizeText(nextMeta.gstin ?? '', 40),
      upiId: sanitizeText(nextMeta.upiId ?? '', 120),
      bankDetails: sanitizeText(nextMeta.bankDetails ?? '', 300),
      agencyAddress: sanitizeText(nextMeta.agencyAddress ?? '', 240),
      agencyPhone: sanitizeText(nextMeta.agencyPhone ?? '', 40),
    };
    setBillingMeta(cleaned);
    if (user && canManageTeam) {
      await persistCloud(
        () =>
          saveWorkspaceSettingsInFirestore(
            ownerId,
            {
              ownerId,
              agencyName: data.profile.agencyName,
              currency: data.profile.currency,
              defaultTaxRate: data.profile.defaultTaxRate,
              targetUtilization: data.profile.targetUtilization,
              mrrGoal,
              studioTheme: DEFAULT_STUDIO_THEME,
              ...cleaned,
            },
            bumpQuota,
          ),
        'Could not save GST / UPI billing settings to Firebase.',
      );
    }
  };

  const handleJumpToRecord = useCallback(
    (recordType: string) => {
      const target = mapRecordTypeToNav(recordType);
      if (target.nav === 'crm' && target.crmSubTab) {
        openCrmTab(target.crmSubTab);
      } else {
        navigateTo(target.nav);
      }
    },
    [navigateTo, openCrmTab],
  );

  // Summary metrics & live badge counts
  const summary = useMemo(
    () =>
      computeAgencySummary(
        data.clients,
        data.deals,
        data.campaigns,
        data.teamMembers,
        data.timeEntries,
        data.invoices,
        data.expenses,
      ),
    [data],
  );

  const badgeCounts = useMemo(() => {
    const now = new Date();
    const todayIso = formatIsoDateLocal(now);
    const nowTime = formatNowTimeLocal(now);
    const calendarDueCount = data.calendarEvents.filter(
      (ev) =>
        ev.status !== 'completed' &&
        (ev.date === todayIso || isCalendarEventOverdue(ev, todayIso, nowTime)),
    ).length;
    const leadContacts = data.leadContacts ?? [];
    const leadSheetFollowUpsDue = leadContacts.filter(
      (l) =>
        l.followUpDate &&
        l.status !== 'converted' &&
        l.status !== 'not_interested' &&
        l.followUpDate <= todayIso,
    ).length;
    const followUpEval = evaluateFollowUpReminders(
      data.followUpReminders ?? [],
      todayIso,
      nowTime,
    );
    const adminFollowUpEval = evaluateFollowUpReminders(
      (data.followUpReminders ?? []).filter((r) => r.notifyAdmin),
      todayIso,
      nowTime,
    );
    const recurringDueCount = data.recurringExpenses.filter((r) =>
      isRecurringExpenseDue(r, todayIso),
    ).length;

    return {
      openActivities: data.chatterLogs.filter((l) => l.logType === 'activity' && !l.done).length,
      openDeals: data.deals.filter((d) => d.stage !== 'won' && d.stage !== 'lost').length,
      leadSheetCount: leadContacts.length,
      leadFollowUpsDue:
        leadSheetFollowUpsDue + followUpEval.overdueCount + followUpEval.dueNowCount + followUpEval.todayCount,
      adminFollowUpsDue: adminFollowUpEval.overdueCount + adminFollowUpEval.dueNowCount,
      draftQuotes: data.quotations.filter((q) => q.status === 'draft' || q.status === 'sent').length,
      activeCampaigns: data.campaigns.filter((c) => c.status === 'active').length,
      pendingReviews: data.tasks.filter((t) => t.status === 'client_review').length,
      overdueInvoices: data.invoices.filter((i) => i.status === 'overdue').length,
      recurringDueCount,
      pendingLeaves: data.leaveRequests.filter((l) => l.status === 'pending').length,
      openTickets: data.tickets.filter((t) => t.stage !== 'solved').length,
      knowledgeDocs: data.knowledgeDocs.length,
      calendarDueCount,
    };
  }, [data]);

  const notifications = useMemo(() => {
    const base = computeAgencyNotifications({
      clients: data.clients,
      invoices: data.invoices,
      quotations: data.quotations,
      tickets: data.tickets,
      leaveRequests: data.leaveRequests,
      timeEntries: data.timeEntries,
      calendarEvents: data.calendarEvents,
      recurringExpenses: data.recurringExpenses,
      leadContacts: data.leadContacts,
      followUpReminders: data.followUpReminders ?? [],
      currency: data.profile.currency,
    });
    const extraItems: typeof base = [];
    const now = new Date();
    const todayIso = formatIsoDateLocal(now);

    if (automationConfig.adminEscalationEnabled) {
      const escalated = computeEscalatedReminders(
        data.followUpReminders ?? [],
        todayIso,
        formatNowTimeLocal(now),
        automationConfig.escalationThresholdMinutes,
      );
      for (const e of escalated.slice(0, 4)) {
        extraItems.push({
          id: `esc_${e.reminder.id}`,
          severity: 'critical',
          category: 'ESCALATED',
          title: `${e.reminder.businessName} (${e.overdueMinutes}m overdue)`,
          detail: `${e.reminder.assignedTo}: "${e.reminder.clientRemarks.slice(0, 75) || e.reminder.nextAction}"`,
          targetSection: 'crm',
          subTab: 'reminders',
          phone: e.reminder.phone,
        });
      }
    }

    // Category 7: Ad Spend & ROAS Guardrail alerts
    const adGuardrails = evaluateCampaignGuardrails(data.campaigns, {
      budgetAlertEnabled: automationConfig.campaignBudgetPacingAlerts,
      budgetThresholdPct: automationConfig.budgetAlertThresholdPct,
      lowRoasEnabled: automationConfig.lowRoasWatchdogEnabled,
      minRoasThreshold: automationConfig.minRoasThreshold,
    });
    for (const alert of adGuardrails.slice(0, 3)) {
      extraItems.push({
        id: `camp_guard_${alert.campaign.id}_${alert.type}`,
        severity: alert.type === 'overspent' ? 'critical' : 'warning',
        category: 'AD GUARDRAIL',
        title: `${alert.campaign.name} (${alert.campaign.clientName})`,
        detail: alert.summary,
        targetSection: 'campaigns',
      });
    }

    // Category 10: Scheduled Owner Backup Reminder
    if (automationConfig.scheduledBackupReminderEnabled && activeRole === 'owner') {
      const bStatus = evaluateBackupReminderStatus(
        lastBackupIso,
        todayIso,
        automationConfig.backupReminderIntervalDays,
      );
      if (bStatus.isDue && countDatasetRecords(data) > 0) {
        extraItems.push({
          id: 'owner_backup_due',
          severity: 'warning',
          category: 'BACKUP DUE',
          title: 'Agency Backup Snapshot Recommended',
          detail: bStatus.lastBackupIso
            ? `Last backup was ${bStatus.daysSinceBackup}d ago (${bStatus.lastBackupIso}). Export JSON in Automations.`
            : 'No JSON backup exported yet. Export 1-click snapshot from Automations Center.',
          targetSection: 'admin',
        });
      }
    }

    // Team Urgent Alerts & Priority-Ordered Important Notes surfaced in SLA Radar for all internal members
    if (isOwnerNotesVisible) {
      const priorityNotes = sortOwnerNotes(
        (data.ownerNotes ?? []).filter((n) => n.status !== 'resolved'),
      );
      for (const n of priorityNotes.slice(0, 6)) {
        const pLevel = resolveOwnerNotePriority(n);
        const pMeta = getOwnerPriorityMeta(pLevel);
        extraItems.push({
          id: `owner_note_${n.id}`,
          severity: pLevel === 'p1_critical' || n.severity === 'urgent' ? 'critical' : 'warning',
          category: 'OWNER ALERT',
          title: `[${pMeta.code}] ${n.title}`,
          detail: `${n.category} · By ${n.createdBy}${n.handledBy ? ` · Handling: ${n.handledBy}` : ' · Unclaimed'}`,
          targetSection: 'home',
        });
      }
    }

    return [...extraItems, ...base];
  }, [
    data,
    activeRole,
    isOwnerNotesVisible,
    lastBackupIso,
    automationConfig.adminEscalationEnabled,
    automationConfig.escalationThresholdMinutes,
    automationConfig.campaignBudgetPacingAlerts,
    automationConfig.budgetAlertThresholdPct,
    automationConfig.lowRoasWatchdogEnabled,
    automationConfig.minRoasThreshold,
    automationConfig.scheduledBackupReminderEnabled,
    automationConfig.backupReminderIntervalDays,
  ]);

  const appNotifications = useMemo(
    () =>
      buildAppNotifications({
        todayIso: formatIsoDateLocal(new Date()),
        isClientViewer: activeRole === 'client_viewer',
        canSeeFinance: activeRole === 'owner' || canManageTeam,
        clientMessages: data.clientMessages ?? [],
        tasks: data.tasks,
        leadContacts: data.leadContacts ?? [],
        followUpReminders: data.followUpReminders ?? [],
        invoices: data.invoices,
      }),
    [
      activeRole,
      canManageTeam,
      data.clientMessages,
      data.tasks,
      data.leadContacts,
      data.followUpReminders,
      data.invoices,
    ],
  );

  // Upgraded Universal Command Palette (All 14 ERP Collections + Tools with Smart Ranking)
  const appLabelsMap = useMemo(() => {
    const map = {} as Record<NavSection, string>;
    for (const key of Object.keys(APP_META) as NavSection[]) {
      map[key] = APP_META[key].label;
    }
    return map;
  }, []);

  const commandSearch = useMemo(
    () =>
      buildCommandPaletteItems({
        query: commandQuery,
        dataset: data,
        appLabels: appLabelsMap,
        allowedSections,
        limit: 14,
      }),
    [commandQuery, data, appLabelsMap, allowedSections],
  );
  const commandResults = commandSearch.items;

  const activateCommandItem = useCallback(
    (res: CommandPaletteItem) => {
      if (res.actionId === 'theme-light') {
        handleChangeThemeMode('pop');
        setCommandOpen(false);
        return;
      }
      if (res.actionId === 'theme-obsidian') {
        handleChangeThemeMode('obsidian');
        setCommandOpen(false);
        return;
      }
      if (res.actionId === 'theme-auto') {
        handleChangeThemeMode('auto');
        setCommandOpen(false);
        return;
      }
      if (res.actionId === 'toggle-density') {
        handleToggleUiDensity();
        setCommandOpen(false);
        return;
      }
      if (res.actionId === 'open-approvals') {
        setApprovalInboxOpen(true);
        setCommandOpen(false);
        return;
      }
      if (res.actionId === 'open-digital-card') {
        setDigitalCardOpen(true);
        setCommandOpen(false);
        return;
      }
      if (res.nav === 'crm' && res.crmTab) {
        openCrmTab(res.crmTab);
      } else {
        navigateTo(res.nav);
      }
    },
    [handleChangeThemeMode, handleToggleUiDensity, navigateTo, openCrmTab],
  );

  const currentMeta = APP_META[activeNav];
  const visiblePeers = currentMeta.peers.filter((peerId) => isSectionAllowed(peerId, allowedSections));

  // Wait for Firebase auth restoration before showing login or workspace
  if (!authReady) {
    return (
      <div className="min-h-screen studio-grid-bg flex flex-col items-center justify-center p-6 text-center gap-6">
        <div className="flex flex-col items-center">
          <div className="h-14 w-14 rounded-2xl border-2 border-[#14121E] bg-[#14121E] p-2.5 shadow-[4px_4px_0_#D7FF40] flex items-center justify-center">
            <img src={DESI_MUCHADS_LOGO} alt="Desi Muchads" className="w-full h-full object-contain" />
          </div>
          <p className="mt-3 font-display text-sm font-extrabold text-[#14121E]">
            Loading Desi Muchads ERP...
          </p>
        </div>
        <div className="w-full max-w-3xl">
          <StudioCardGridSkeleton count={4} ariaLabel="Restoring workspace session" />
        </div>
      </div>
    );
  }

  // Enforce verified Firebase Login Gate (no local unlocked / non-Firebase bypass)
  if (!user) {
    return (
      <LoginView
        invitedWorkspaceId={initialUrl.invitedWorkspaceId}
        themeMode={themeMode}
        uiTheme={uiTheme}
        accentPreset={accentPreset}
        onChangeThemeMode={handleChangeThemeMode}
        onChangeAccentPreset={handleChangeAccentPreset}
        onGoogleSignIn={handleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailRegister={handleEmailRegister}
        onPasswordReset={handlePasswordReset}
      />
    );
  }

  return (
    <DeletePermissionProvider canDelete={canDeleteRecords}>
    <div
      data-studio-theme={uiTheme}
      data-studio-density={uiDensity}
      className="min-h-screen studio-grid-bg flex flex-col text-[#14121E] overflow-x-clip transition-colors duration-200"
    >
      {/* Executive Glass Top Application Ribbon (Role-Tinted Border + Safe-Area Aware) */}
      <header
        className={`bg-[var(--studio-ribbon)] studio-glass-bar text-white pt-[env(safe-area-inset-top)] sticky top-0 z-40 no-print ${getRoleRibbonBorderClass(activeRole)}`}
      >
        <div className="h-[52px] sm:h-14 px-2.5 sm:px-5 flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {/* Desi Muchads Branded Logo Home Button */}
          <button
            type="button"
            onClick={() => navigateTo('home')}
            aria-label="Desi Muchads Home"
            title="Desi Muchads Home"
            className="inline-flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border-2 border-[#D7FF40] bg-[#14121E] p-1.5 hover:brightness-110 transition shrink-0 shadow-[2px_2px_0_rgba(215,255,64,0.45)]"
          >
            <img
              src={DESI_MUCHADS_LOGO}
              alt="Desi Muchads Logo"
              className="h-full w-full object-contain"
            />
          </button>

          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="font-display font-extrabold text-sm sm:text-base tracking-tight text-white truncate hover:text-[var(--studio-pop)] transition min-w-0"
          >
            {activeNav === 'home' ? data.profile.agencyName || 'Desi Muchads' : currentMeta.label}
          </button>

          {/* Contextual Module Links */}
          <nav
            aria-label="Quick module navigation"
            className="hidden md:flex items-center gap-1 ml-1 border-l border-white/20 pl-3"
          >
            {visiblePeers.map((peerId) => (
              <button
                key={peerId}
                type="button"
                onClick={() => navigateTo(peerId)}
                className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-white/85 hover:bg-white/15 hover:text-white transition whitespace-nowrap"
              >
                {APP_META[peerId].label}
              </button>
            ))}
          </nav>
        </div>

        {/* Right Systray: Workspace Switcher, Theme Swatches, Command Palette, Alerts, Firebase Sync */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Active Cloud Workspace Switcher (Shared HQ, Personal Owner, or Invited Workspaces — excluding legacy names) */}
          {user && (
            <div className="hidden md:flex items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-2 py-1">
              <Users className="w-3.5 h-3.5 text-[var(--studio-pop)] shrink-0" />
              <select
                aria-label="Switch active agency workspace"
                value={ownerId}
                onChange={(e) => void handleSwitchWorkspace(e.target.value)}
                className="bg-transparent text-xs font-bold text-white outline-none cursor-pointer max-w-[155px]"
              >
                {workspaceSwitcherOptions.map((ws) => (
                  <option key={ws.id} value={ws.id} className="text-[#14121E]">
                    {ws.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            aria-label="Open Command Palette"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-2.5 text-xs font-bold text-white hover:bg-white/20 transition whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Jump</span>
            <kbd className="hidden lg:inline rounded bg-black/30 px-1.5 py-0.5 text-[10px] font-mono text-[var(--studio-pop)]">
              Ctrl+K
            </kbd>
          </button>

          {/* Compact Role Preview Switcher (Owners only) */}
          {canManageTeam && (
            <div className="hidden lg:flex items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-2 py-1">
              <Shield className="w-3.5 h-3.5 text-[var(--studio-pop)] shrink-0" />
              <select
                aria-label="Active workspace role preview"
                value={activeRole}
                onChange={(e) => handleChangeActiveRole(e.target.value as WorkspaceRoleType)}
                className="bg-transparent text-xs font-bold text-white outline-none cursor-pointer"
              >
                {WORKSPACE_ROLES.map((r) => (
                  <option key={r.value} value={r.value} className="text-[#14121E]">
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Subtle Live Sync Status Dot */}
          <span
            title={
              syncState === 'offline_cached' || syncState === 'unverified_email'
                ? 'Offline or sync paused — cached locally'
                : syncState === 'connecting' || syncState === 'saving'
                  ? 'Syncing updates...'
                  : 'Live cloud sync active'
            }
            aria-label="Live sync status"
            className={`hidden sm:inline-block studio-sync-dot ${
              syncState === 'offline_cached' || syncState === 'unverified_email'
                ? 'studio-sync-dot-offline'
                : syncState === 'connecting' || syncState === 'saving'
                  ? 'studio-sync-dot-busy'
                  : ''
            }`}
          />

          {/* Compact / Comfortable Density Toggle (Desktop Power Users) */}
          <button
            type="button"
            onClick={handleToggleUiDensity}
            aria-label={uiDensity === 'compact' ? 'Switch to comfortable spacing' : 'Switch to compact spacing'}
            title={uiDensity === 'compact' ? 'Comfortable Density' : 'Compact Density (More Rows)'}
            className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20 transition"
          >
            {uiDensity === 'compact' ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
          </button>

          {/* Appearance Popover: Light / Auto / Obsidian + Accent Presets + Density */}
          <ThemeCustomizerPopover
            themeMode={themeMode}
            effectiveTheme={uiTheme}
            accentPreset={accentPreset}
            density={uiDensity}
            onChangeThemeMode={handleChangeThemeMode}
            onChangeAccentPreset={handleChangeAccentPreset}
            onChangeDensity={handleChangeDensity}
            variant="ribbon"
          />

          {/* Digital Business Card (QR + .vcf) */}
          {user && (
            <button
              type="button"
              onClick={() => setDigitalCardOpen(true)}
              aria-label="Open Digital Business Card QR and vCard"
              title="My Digital Business Card (QR + .vcf)"
              className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20 transition"
            >
              <ContactRound className="w-4 h-4 text-[#D7FF40]" />
            </button>
          )}

          {/* Unified Owner Approval Inbox */}
          {user && canManageTeam && activeRole === 'owner' && (() => {
            const pendingCount = buildUnifiedApprovalInbox({
              leaveRequests: data.leaveRequests,
              expenses: data.expenses,
              quotations: data.quotations,
              recurringExpenses: data.recurringExpenses,
              tasks: data.tasks,
              todayIso: getTodayIsoLocal(),
            }).length;
            return (
              <button
                type="button"
                onClick={() => setApprovalInboxOpen(true)}
                aria-label={`Open Unified Owner Approval Inbox (${pendingCount} pending)`}
                title="Unified Approval Inbox (Leaves, Expenses, Discounts, Bills)"
                className="relative inline-flex h-9 items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-2.5 text-xs text-white hover:bg-white/20 transition"
              >
                <Inbox className="w-4 h-4 text-[#D7FF40]" />
                {pendingCount > 0 && (
                  <span className="rounded-md bg-[#D7FF40] px-1.5 py-0.5 font-mono text-[10px] font-black text-[#14121E]">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })()}

          {/* Live Alerts Bell (Client Chats, Revisions, Follow-Ups, Due Invoices) */}
          <NotificationBell
            items={appNotifications}
            onNavigate={(sec, cliId) => {
              if (sec === 'portal' && cliId) {
                setPortalClientId(cliId);
              }
              navigateTo(sec);
            }}
          />

          {/* Agency Notification Center & SLA Radar */}
          <div ref={notifRef} className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-expanded={notifOpen}
              aria-label="Open Agency SLA Radar & Alerts"
              title="Agency SLA Radar & Urgent Alerts"
              className="relative inline-flex h-9 items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-2.5 text-xs text-white hover:bg-white/20 transition"
            >
              <AlertTriangle className="w-4 h-4 text-[#D7FF40]" />
              {notifications.length > 0 && (
                <span className="rounded-md bg-[#FF5C35] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-white">
                  {notifications.length}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-auto sm:mt-2 w-[calc(100vw-1.5rem)] max-w-sm sm:w-96 rounded-2xl border-2 border-[#14121E] bg-white text-[#14121E] shadow-[6px_6px_0_#14121E] z-50 overflow-hidden">
                <div className="px-4 py-3 bg-[#14121E] text-white flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-[#D7FF40]" />
                    <span className="font-display text-xs font-extrabold uppercase tracking-wider">
                      SLA Radar &amp; Alerts ({notifications.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    aria-label="Close notifications"
                    className="text-white/70 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-[#14121E]/10">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#5B586B]">
                      All retainers, invoices, SLAs, and approvals are clear.
                    </div>
                  ) : (
                    notifications.map((n) => {
                      const telHref = n.phone ? buildSafeTelHref(n.phone) : '';
                      return (
                        <div
                          key={n.id}
                          className="w-full px-4 py-3 hover:bg-[#FFFBF4] transition flex items-start justify-between gap-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (n.targetSection === 'crm' && n.subTab) {
                                openCrmTab(n.subTab);
                              } else {
                                navigateTo(n.targetSection);
                              }
                            }}
                            className="flex-1 min-w-0 text-left flex items-start gap-2.5"
                          >
                            <span
                              className={`mt-0.5 shrink-0 rounded border border-[#14121E] px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                                n.severity === 'critical'
                                  ? 'bg-[#FFE4E6] text-[#9F1239]'
                                  : n.severity === 'warning'
                                    ? 'bg-[#FEF3C7] text-[#92400E]'
                                    : 'bg-[#E0E7FF] text-[#3730A3]'
                              }`}
                            >
                              {n.category}
                            </span>
                            <div className="min-w-0">
                              <div className="font-display text-xs font-extrabold text-[#14121E] leading-snug">
                                {n.title}
                              </div>
                              <div className="text-[11px] text-[#5B586B] mt-0.5 leading-snug">
                                {n.detail}
                              </div>
                            </div>
                          </button>
                          {telHref && (
                            <a
                              href={telHref}
                              onClick={(e) => e.stopPropagation()}
                              aria-label={`Call ${n.title}`}
                              className="shrink-0 mt-0.5 inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#16A34A] px-2 py-1 text-[10px] font-extrabold text-white hover:brightness-105 transition"
                            >
                              <PhoneCall className="w-3 h-3" />
                              Call
                            </a>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
                {canManageTeam && (
                  <div className="border-t-2 border-[#14121E]/15 bg-[#F5F2EB] px-4 py-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#5B586B]">
                      Owner &amp; Admin Call Alerts
                    </span>
                    <button
                      type="button"
                      onClick={() => openCrmTab('reminders')}
                      className="text-[11px] font-extrabold text-[#6D28D9] hover:underline"
                    >
                      Open Call Reminders →
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {isSectionAllowed('discuss', allowedSections) && (
            <button
              type="button"
              onClick={() => navigateTo('discuss')}
              aria-label="Open Discuss & Activities"
              title="Discuss & Scheduled Activities"
              className="relative hidden sm:inline-flex h-9 items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-2.5 text-xs text-white hover:bg-white/20 transition"
            >
              <MessageSquare className="w-4 h-4" />
              {badgeCounts.openActivities > 0 && (
                <span className="rounded-md bg-[var(--studio-pop)] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#14121E]">
                  {badgeCounts.openActivities}
                </span>
              )}
            </button>
          )}

          {canOpenAdminPanel && (
            <button
              type="button"
              onClick={() => {
                setAdminInitialTab(canEditAccess ? 'access' : 'automations');
                navigateTo('admin');
              }}
              aria-label="Open Admin Panel"
              title={
                canEditAccess
                  ? adminSession?.token
                    ? 'Desi Muchads Admin Panel (Unlocked)'
                    : 'Desi Muchads Admin Panel (Password Protected)'
                  : adminSession?.token
                    ? 'Admin Panel — Automations & Alerts (Unlocked)'
                    : 'Admin Panel — Password Protected'
              }
              className={`hidden sm:inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-extrabold transition whitespace-nowrap ${
                activeNav === 'admin'
                  ? 'border-[#14121E] bg-[#D7FF40] text-[#14121E]'
                  : 'border-white/25 bg-white/10 text-[#D7FF40] hover:bg-white/20'
              }`}
            >
              {adminSession?.token ? (
                <ShieldCheck className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              <span className="hidden lg:inline">{canEditAccess ? 'Admin' : 'Ops & Auto'}</span>
              {badgeCounts.adminFollowUpsDue > 0 && (
                <span className="rounded bg-[#E11D48] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-white">
                  {badgeCounts.adminFollowUpsDue}
                </span>
              )}
            </button>
          )}

          <PWAInstallButton compact />

          {user ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void refreshCloudWorkspace(user, ownerId)}
                disabled={loadingCloud}
                title={
                  syncState === 'live'
                    ? `Live Firebase sync active (${user.email ?? 'Signed in'}) — click to refresh`
                    : syncState === 'unverified_email'
                      ? 'Verify your email address to activate live Firebase sync'
                      : 'Refresh Firebase Cloud'
                }
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition whitespace-nowrap ${
                  syncState === 'live'
                    ? 'border-[#10B981]/60 bg-[#10B981]/20 text-[#D7FF40] hover:bg-[#10B981]/30'
                    : syncState === 'unverified_email' || syncState === 'error'
                      ? 'border-[#F59E0B]/70 bg-[#F59E0B]/20 text-[#FEF3C7] hover:bg-[#F59E0B]/30'
                      : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    syncState === 'live'
                      ? 'bg-[#34D399]'
                      : syncState === 'saving' || syncState === 'connecting' || loadingCloud
                        ? 'bg-[#D7FF40] animate-pulse'
                        : syncState === 'unverified_email' || syncState === 'error'
                          ? 'bg-[#F59E0B]'
                          : 'bg-slate-400'
                  }`}
                />
                <RefreshCw className={`w-3.5 h-3.5 ${loadingCloud ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">
                  {loadingCloud || syncState === 'connecting'
                    ? 'Syncing'
                    : syncState === 'saving'
                      ? 'Saving'
                      : syncState === 'live'
                        ? 'Live Sync'
                        : syncState === 'unverified_email'
                          ? 'Verify Email'
                          : syncState === 'offline_cached'
                            ? 'Offline'
                            : 'Cloud'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                title={`Sign out (${user.email ?? 'Account'})`}
                aria-label="Sign out"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[var(--studio-accent)] px-2.5 sm:px-3 text-xs font-extrabold text-[var(--studio-accent-fg)] hover:brightness-110 transition whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Sync Cloud</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                title="Lock & Sign Out"
                aria-label="Lock & Sign Out"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
        </div>
      </header>

      {/* Local-Only Mode Warning Banner (compact on mobile so hero & apps sit above the fold) */}
      {!user && (
        <div className="bg-[#FEF3C7] border-b-2 border-[#14121E] px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-bold text-[#14121E] flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            <AlertTriangle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#B45309] shrink-0" />
            <span className="sm:hidden text-[11px] leading-tight truncate">
              <strong>Local mode:</strong> Sync devices
            </span>
            <span className="hidden sm:inline">
              <strong>Local Device Only:</strong> Sign in with any Google or Email account on both
              Mobile &amp; PC to sync all clients &amp; data live across every device.
            </span>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleSignIn()}
              className="rounded-lg border-2 border-[#14121E] bg-[#6D3BFF] px-2.5 py-1 text-[11px] font-extrabold text-white hover:brightness-110 transition whitespace-nowrap"
            >
              <span className="sm:hidden">Google Sync</span>
              <span className="hidden sm:inline">Connect Google Sync</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition whitespace-nowrap"
            >
              Email Login
            </button>
          </div>
        </div>
      )}

      {/* Email Verification Required Banner (for Email/Password accounts before Firebase sync activates) */}
      {user && !user.emailVerified && (
        <div className="bg-[#FFE4E6] border-b-2 border-[#14121E] px-3 sm:px-4 py-2 text-xs font-bold text-[#881337] flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#BE123C] shrink-0" />
            <span>
              <strong>Verify Email to Sync Across Devices:</strong> Open the verification link sent to{' '}
              <strong className="underline">{user.email}</strong>, then tap &ldquo;I Verified — Sync Now&rdquo;.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={checkingVerify}
              onClick={() => void handleCheckEmailVerification()}
              className="rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95 transition whitespace-nowrap"
            >
              {checkingVerify ? 'Checking...' : 'I Verified — Sync Now'}
            </button>
            <button
              type="button"
              disabled={resendingVerify}
              onClick={() => void handleResendVerification()}
              className="rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:bg-[#FFFBF4] transition whitespace-nowrap"
            >
              {resendingVerify ? 'Sending...' : 'Resend Link'}
            </button>
          </div>
        </div>
      )}

      {/* Unsynced Local Records Push Banner (visible immediately after signing in on a device with local clients) */}
      {user && user.emailVerified && localPendingCount > 0 && canEditActiveWorkspace && (
        <div className="bg-[#ECFDF5] border-b-2 border-[#14121E] px-3 sm:px-4 py-2 text-xs font-bold text-[#065F46] flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2 min-w-0">
            <Database className="w-4 h-4 text-[#059669] shrink-0" />
            <span>
              <strong>{localPendingCount} unsynced local record{localPendingCount === 1 ? '' : 's'}</strong>{' '}
              found on this device from Local Mode. Push them to Desi Muchads Firebase HQ so they appear on all devices.
            </span>
          </div>
          <button
            type="button"
            disabled={syncingLocal}
            onClick={() => void handleSyncLocalToCloud()}
            className="rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95 transition whitespace-nowrap"
          >
            {syncingLocal ? 'Pushing to Firebase...' : `Push ${localPendingCount} to Firebase Now`}
          </button>
        </div>
      )}

      {/* Shared Team Workspace Banner (only for external partner workspaces outside Desi Muchads HQ) */}
      {user && !isOwnWorkspace && !isSharedHq && activeMembership && (
        <div className="bg-[#6D3BFF] border-b-2 border-[#14121E] px-3 sm:px-4 py-2 text-xs font-bold text-white flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#D7FF40] shrink-0" />
            <span>
              Collaborating in <strong className="underline">{data.profile.agencyName}</strong> as{' '}
              <strong className="text-[#D7FF40]">
                {WORKSPACE_ROLES.find((r) => r.value === activeMembership.role)?.label ??
                  activeMembership.role}
              </strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleSwitchWorkspace(DESI_MUCHADS_SHARED_WORKSPACE_ID)}
            className="rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition"
          >
            Back to Desi Muchads HQ
          </button>
        </div>
      )}

      {/* Live Revoked Access Banner (when admin suspends this user's workspace access) */}
      {user && isRevoked && (
        <div className="bg-[#FFE4E6] border-b-2 border-[#14121E] px-3 sm:px-4 py-3 text-xs font-bold text-[#881337] flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#BE123C] shrink-0" />
            <span>
              <strong>Workspace Access Suspended:</strong> An administrator has paused access for{' '}
              <strong className="underline">{user.email}</strong> in{' '}
              <strong>{activeMembership?.agencyName ?? 'Desi Muchads HQ'}</strong>. Live sync will resume automatically if reactivated.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleSwitchWorkspace(user.uid)}
              className="rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95 transition whitespace-nowrap"
            >
              Open Personal Owner Workspace
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:bg-[#FFFBF4] transition whitespace-nowrap"
            >
              Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Role Preview Banner (when owner/co-admin previews Employee or Manager tab) */}
      {canManageTeam && activeRole !== 'owner' && (
        <div className="bg-[#D7FF40] border-b-2 border-[#14121E] px-3 sm:px-4 py-2 text-xs font-bold text-[#14121E] flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 shrink-0" />
            <span>
              Viewing{' '}
              <strong className="underline">
                {activeRole === 'creative_media'
                  ? 'Employee Tab'
                  : WORKSPACE_ROLES.find((r) => r.value === activeRole)?.label ?? activeRole}
              </strong>
              {activeRole === 'creative_media'
                ? ' — Employee view: Lead Sheet, Discussions, Attendance (Time In / Out), Calendar & Important Notes.'
                : ' — Client view: Assigned Client Portal & sections managed by Admin only.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleChangeActiveRole('owner')}
            className="rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-0.5 text-[11px] font-extrabold hover:bg-[#14121E] hover:text-white transition"
          >
            Return to Personal Owner
          </button>
        </div>
      )}

      {/* Global Alert Banner (visible on home screen too) */}
      {authError && activeNav === 'home' && (
        <div className="px-3 sm:px-8 pt-4 max-w-6xl w-full mx-auto">
          <div
            role="alert"
            className="p-3.5 text-xs font-bold text-[#9F1239] bg-[#FFE4E6] border-2 border-[#14121E] rounded-2xl flex flex-wrap items-center justify-between gap-3"
          >
            <span className="min-w-0 flex-1">{authError}</span>
            <div className="flex items-center gap-2 shrink-0">
              {user && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    void refreshCloudWorkspace(user, ownerId);
                  }}
                  className="rounded-lg border border-[#9F1239] bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#9F1239] hover:bg-[#D7FF40] hover:text-[#14121E] hover:border-[#14121E]"
                >
                  Retry Sync
                </button>
              )}
              <button type="button" onClick={() => setAuthError(null)} className="underline">
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clean Verification Gate (unverified email accounts cannot query Firestore rules yet) */}
      {user && !user.emailVerified ? (
        <EmployeeOnboardingGate
          mode="verify_email"
          userUid={user.uid}
          userEmail={user.email ?? ''}
          userName={user.displayName ?? ''}
          emailVerified={false}
          activation={myActivation}
          agencyName={data.profile.agencyName}
          adminPhone={billingMeta?.agencyPhone || ''}
          authError={authError}
          syncErrorMode={false}
          checkingVerify={checkingVerify}
          resendingVerify={resendingVerify}
          onCheckVerification={handleCheckEmailVerification}
          onResendVerification={handleResendVerification}
          onSaveOnboardingDetails={handleSaveOnboardingDetails}
          onRecheckAccess={() => refreshCloudWorkspace(user, activeWorkspaceOwnerId ?? DESI_MUCHADS_SHARED_WORKSPACE_ID)}
          onGoogleSignIn={handleSignIn}
          onOpenPersonalWorkspace={() => handleSwitchWorkspace(user.uid)}
          onSignOut={handleSignOut}
        />
      ) : user && loadingCloud && !activeMembership && !isPrimaryAdminEmail && !isOwnWorkspace ? (
        <main
          className="flex-1 px-4 py-10 sm:py-16 max-w-2xl w-full mx-auto"
          data-testid="cloud-loading-screen"
        >
          <div className="studio-card p-6 sm:p-8 bg-white space-y-4">
            <div className="inline-flex items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#EEF2FF] px-3 py-1.5 text-xs font-extrabold text-[#3730A3]">
              <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
              <span>Verifying Workspace Access</span>
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#14121E]">
                Loading your Desi Muchads HQ workspace…
              </h1>
              <p className="text-sm text-[#5B586B] leading-relaxed">
                Checking team access and syncing live permissions for{' '}
                <strong className="text-[#14121E]">{user.email}</strong>.
              </p>
            </div>
          </div>
        </main>
      ) : user && isAccessPending ? (
        <EmployeeOnboardingGate
          mode="pending_approval"
          userUid={user.uid}
          userEmail={user.email ?? ''}
          userName={user.displayName ?? ''}
          emailVerified={Boolean(user.emailVerified)}
          activation={myActivation}
          agencyName={data.profile.agencyName}
          adminPhone={billingMeta?.agencyPhone || ''}
          authError={authError}
          syncErrorMode={syncState === 'error'}
          checkingVerify={checkingVerify}
          resendingVerify={resendingVerify}
          onCheckVerification={handleCheckEmailVerification}
          onResendVerification={handleResendVerification}
          onSaveOnboardingDetails={handleSaveOnboardingDetails}
          onRecheckAccess={() => refreshCloudWorkspace(user, activeWorkspaceOwnerId ?? DESI_MUCHADS_SHARED_WORKSPACE_ID)}
          onGoogleSignIn={handleSignIn}
          onOpenPersonalWorkspace={() => handleSwitchWorkspace(user.uid)}
          onSignOut={handleSignOut}
        />
      ) : activeNav === 'home' ? (
        <div className="space-y-4">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-3">
            {sharePayload && (
              <ShareTargetBanner
                payload={sharePayload}
                onDismiss={() => setSharePayload(null)}
                onRouteToLead={async (p) => {
                  const id = `lc_${Date.now()}`;
                  await handleCreateLeadContact({
                    id,
                    ownerId,
                    businessName: p.title || 'Shared Lead',
                    contactPerson: p.title || 'Shared Lead',
                    phone: p.extractedPhone || '',
                    email: p.extractedEmail || '',
                    area: '',
                    category: 'Web Share',
                    source: 'WhatsApp',
                    generatedBy: user?.displayName || data.profile.displayName || 'Mobile Share',
                    status: 'new',
                    followUpDate: getTodayIsoLocal(),
                    estimatedValue: p.extractedAmount ?? 0,
                    website: p.url || '',
                    notes: p.combined.slice(0, 280),
                  });
                  setSharePayload(null);
                  openCrmTab('sheet');
                  showToast('Shared contact saved as new Lead!');
                }}
                onRouteToExpense={() => {
                  setQuickExpenseOpen(true);
                }}
                onRouteToVault={async (p) => {
                  await handleCreateVaultFile({
                    id: `vlt_${Date.now()}`,
                    ownerId,
                    title: p.title || 'Shared Link',
                    category: 'General',
                    storageType: 'url',
                    externalUrl: p.url || 'https://desimuchads.in',
                    fileName: p.title || 'shared-link',
                    mimeType: 'text/uri-list',
                    sizeBytes: p.combined.length,
                    fileDataUrl: '',
                    accessScope: 'team',
                    clientId: '',
                    clientName: '',
                    employeeId: '',
                    employeeEmail: '',
                    uploadedBy: user?.displayName || data.profile.displayName || 'Team',
                    uploadedAt: new Date().toISOString(),
                    notes: p.combined.slice(0, 240),
                  });
                  setSharePayload(null);
                  navigateTo('hr');
                  showToast('Saved shared item to File Vault!');
                }}
              />
            )}
            <AutomationCommandBar
              agencyName={normalizeAgencyBrandName(data.profile.agencyName)}
              todayIso={getTodayIsoLocal()}
              isOwner={Boolean(canManageTeam && activeRole === 'owner')}
              clients={data.clients}
              invoices={data.invoices}
              expenses={data.expenses}
              recurringExpenses={data.recurringExpenses}
              timeEntries={data.timeEntries}
              tasks={data.tasks}
              reminders={data.followUpReminders ?? []}
              attendanceLogs={data.attendanceLogs ?? []}
              upiId={billingMeta?.upiId || ''}
              lastBackupIso={lastBackupIso}
              onExportBackup={handleExportBackupNow}
              onOpenReminders={() => openCrmTab('reminders')}
              onOpenFinance={() => navigateTo('finance')}
              onNotify={(msg) => showToast(msg)}
            />
          </div>
          <OdooHomeView
          agencyName={normalizeAgencyBrandName(data.profile.agencyName)}
          currency={data.profile.currency}
          summary={summary}
          counts={badgeCounts}
          chatterLogs={data.chatterLogs}
          ownerNotes={data.ownerNotes ?? []}
          ownerPhoneTargets={notesAccess.canViewOwnerPhones ? data.ownerPhoneTargets ?? [] : []}
          ownerPushLogs={notesAccess.canViewOwnerPhones ? ownerPushLogs : []}
          appPushPermission={appPushPermission}
          ownerPushProviderStatus={ownerPushProviderStatus}
          ownerId={ownerId}
          currentOwnerName={currentOwnerDisplayName}
          ownerCandidates={ownerCandidates}
          isOwnerView={notesAccess.canManage}
          canViewImportantNotes={notesAccess.canView}
          canManageImportantNotes={notesAccess.canManage}
          canReplyImportantNotes={notesAccess.canReply}
          activeDashboardTab={activeDashboardTab}
          availableDashboardTabs={availableDashboardTabs}
          onSelectDashboardTab={handleSelectDashboardTab}
          workspaceSwitcherOptions={user ? workspaceSwitcherOptions : []}
          activeWorkspaceOwnerId={ownerId}
          onSwitchWorkspace={user ? handleSwitchWorkspace : undefined}
          viewerEmail={userEmail}
          leadContacts={data.leadContacts ?? []}
          followUpReminders={data.followUpReminders ?? []}
          tasks={data.tasks}
          calendarEvents={data.calendarEvents}
          timeEntries={data.timeEntries}
          attendanceLogs={data.attendanceLogs ?? []}
          employeeProfiles={data.employeeProfiles ?? []}
          leaveRequests={data.leaveRequests}
          teamMembers={data.teamMembers}
          invoices={data.invoices}
          recurringExpenses={data.recurringExpenses}
          onUpdateLeadStatus={(id, status) => handleUpdateLeadContact(id, { status })}
          onUpdateLeadNotes={(id, notes) => handleUpdateLeadContact(id, { notes })}
          onUpdateTaskStatus={(id, status) => handleUpdateTask(id, { status })}
          onCompleteReminder={(id) =>
            handleUpdateFollowUpReminder(id, { status: 'completed' })
          }
          onUpdateFollowUpReminder={handleUpdateFollowUpReminder}
          onCreateFollowUpReminder={handleCreateFollowUpReminder}
          onUpdateReminderVisitStatus={handleUpdateReminderVisitStatus}
          onClockIn={handleClockIn}
          onClockOut={handleClockOut}
          onLogCallClick={handleLogCallClick}
          onNotify={showToast}
          employeeLeadSubmissions={data.employeeLeadSubmissions ?? []}
          onSubmitLeadToOwner={handleCreateEmployeeLeadSubmission}
          onResubmitLeadToOwner={handleResubmitEmployeeLeadSubmission}
          onOwnerSendSubmissionToFollowUp={
            notesAccess.canManage ? handleOwnerSendSubmissionToFollowUp : undefined
          }
          onOwnerSendSubmissionToPipeline={
            notesAccess.canManage ? handleOwnerSendSubmissionToPipeline : undefined
          }
          onOwnerSendSubmissionToBoth={
            notesAccess.canManage ? handleOwnerSendSubmissionToBoth : undefined
          }
          onOwnerReturnSubmission={
            notesAccess.canManage ? handleOwnerReturnSubmission : undefined
          }
          onOwnerArchiveSubmission={
            notesAccess.canManage ? handleOwnerArchiveSubmission : undefined
          }
          onOwnerDeleteSubmission={
            canDeleteRecords ? handleOwnerDeleteSubmission : undefined
          }
          onAddLeaveRequest={handleAddLeaveRequest}
          onUpdateLeaveStatus={canDeleteRecords ? handleUpdateLeaveStatus : undefined}
          onDeleteLeaveRequest={canDeleteRecords ? handleDeleteLeaveRequest : undefined}
          onDeleteLeadContact={canDeleteRecords ? handleDeleteLeadContact : undefined}
          onDeleteTask={canDeleteRecords ? handleDeleteTask : undefined}
          onDeleteReminder={canDeleteRecords ? handleDeleteFollowUpReminder : undefined}
          onDeleteAttendanceLog={canDeleteRecords ? handleDeleteAttendanceLog : undefined}
          syncState={syncState}
          mrrGoal={mrrGoal}
          onChangeMrrGoal={handleChangeMrrGoal}
          activeRole={activeRole}
          allowedSections={allowedSections}
          canOpenAdmin={canOpenAdminPanel}
          onOpenApp={(sec) => {
            if (sec === 'admin') {
              setAdminInitialTab(canEditAccess ? 'access' : 'automations');
            }
            navigateTo(sec);
          }}
          onOpenCrmTab={openCrmTab}
          onOpenAutomations={() => {
            setAdminInitialTab('automations');
            navigateTo('admin');
          }}
          onJumpToRecord={handleJumpToRecord}
          onCreateOwnerNote={handleCreateOwnerNote}
          onUpdateOwnerNote={handleUpdateOwnerNote}
          onReplyOwnerNote={handleReplyOwnerNote}
          onDeleteOwnerNote={handleDeleteOwnerNote}
          onCreateOwnerPhoneTarget={handleCreateOwnerPhoneTarget}
          onUpdateOwnerPhoneTarget={handleUpdateOwnerPhoneTarget}
          onDeleteOwnerPhoneTarget={handleDeleteOwnerPhoneTarget}
          tickets={data.tickets}
          onPostEodToDiscuss={(message) => {
            handleAddChatterLog({
              channel: 'general',
              recordType: 'workspace',
              recordId: 'workspace_eod',
              recordTitle: 'Daily Standup EOD',
              author: actorLabel,
              message,
              logType: 'message',
              activityDueDate: '',
              done: false,
            });
            showToast('Posted EOD summary to Team Discussions!');
          }}
          onEnableOwnerAppPush={handleEnableOwnerAppPush}
          onSendOwnerTestPush={handleSendOwnerTestPush}
        />
        </div>
      ) : (
        <main className="flex-1 px-3 pt-4 pb-24 sm:p-6 lg:p-7 md:pb-10 max-w-[1440px] w-full mx-auto space-y-5">
          {/* Universal Sticky Back & Breadcrumb Bar across all panels & options */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-[#14121E] bg-white px-3.5 py-2.5 shadow-[4px_4px_0_#14121E]">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={goBack}
                aria-label="Go back to previous screen"
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:brightness-95 transition shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {navHistory.length > 0
                  ? `Back to ${APP_META[navHistory[navHistory.length - 1].nav].label}`
                  : 'Back to Apps'}
              </button>
              {isSectionAllowed('home', allowedSections) && (
                <button
                  type="button"
                  onClick={() => navigateTo('home')}
                  className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#FFFBF4] px-2.5 py-1.5 text-xs font-extrabold text-[#14121E] hover:bg-[#F5F2EB] transition shrink-0"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">All Apps</span>
                </button>
              )}
              <span className="text-xs font-bold text-[#5B586B] truncate">
                {currentMeta.label}
                {activeNav === 'crm'
                  ? ` · ${
                      crmSubTab === 'sheet'
                        ? 'Lead Datasheet & Rush Dialer'
                        : crmSubTab === 'clients'
                          ? 'Client Directory'
                          : crmSubTab === 'reminders'
                            ? 'Follow-Up Reminders'
                            : 'Sales Pipeline'
                    }`
                  : ''}
              </span>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-[#14121E]/25 bg-[#F5F2EB] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E]">
              {WORKSPACE_ROLES.find((r) => r.value === activeRole)?.label ?? activeRole}
            </span>
          </div>

          {authError && (
            <div
              role="alert"
              className="p-3.5 text-xs font-bold text-[#9F1239] bg-[#FFE4E6] border-2 border-[#14121E] rounded-2xl flex flex-wrap items-center justify-between gap-3"
            >
              <span className="min-w-0 flex-1">{authError}</span>
              <div className="flex items-center gap-2 shrink-0">
                {user && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthError(null);
                      void refreshCloudWorkspace(user, ownerId);
                    }}
                    className="rounded-lg border border-[#9F1239] bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#9F1239] hover:bg-[#D7FF40] hover:text-[#14121E] hover:border-[#14121E]"
                  >
                    Retry Sync
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAuthError(null)}
                  className="underline"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Clean Workspace Onboarding Prompt */}
          {user && !loadingCloud && data.clients.length === 0 && activeNav !== 'crm' && activeNav !== 'settings' && (
            <div className="studio-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-extrabold text-[#14121E]">
                  Your private Firebase agency workspace is ready
                </h2>
                <p className="text-xs text-[#5B586B] mt-1">
                  Start by adding your first client in CRM or customizing your agency defaults in Settings.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => navigateTo('crm')}
                  className="studio-btn-primary px-4 py-2 text-xs"
                >
                  <Database className="w-4 h-4" />
                  Add First Client
                </button>
              </div>
            </div>
          )}

          {loadingCloud ? (
            <div className="space-y-4 animate-pulse" aria-label="Loading workspace data">
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="h-24 studio-card-sm" />
                ))}
              </div>
            </div>
          ) : (
            <Suspense
              fallback={
                <div className="py-4">
                  <StudioCardGridSkeleton count={4} ariaLabel="Loading screen" />
                </div>
              }
            >
              {activeNav === 'copilot' && (
                <AiCopilotView
                  agencyName={data.profile.agencyName}
                  authorName={data.profile.displayName}
                  currency={data.profile.currency}
                  defaultTaxRate={data.profile.defaultTaxRate}
                  clients={data.clients}
                  deals={data.deals}
                  campaigns={data.campaigns}
                  tasks={data.tasks}
                  timeEntries={data.timeEntries}
                  onSaveQuotation={handleSaveAiQuotation}
                  onSaveTask={handleSaveAiTask}
                  onSaveKnowledgeDoc={handleSaveAiKnowledgeDoc}
                  onNotify={(msg) => showToast(msg)}
                />
              )}

              {activeNav === 'calendar' && (
                <CalendarView
                  ownerId={ownerId}
                  agencyName={data.profile.agencyName}
                  events={data.calendarEvents}
                  clients={data.clients}
                  teamMembers={data.teamMembers}
                  tasks={data.tasks}
                  leaveRequests={data.leaveRequests}
                  defaultAssignee={data.profile.displayName || 'Agency Owner'}
                  onCreateEvent={handleCreateCalendarEvent}
                  onUpdateEvent={handleUpdateCalendarEvent}
                  onDeleteEvent={handleDeleteCalendarEvent}
                  onNotify={(msg) => showToast(msg)}
                />
              )}

              {activeNav === 'overview' && (
                <OverviewView
                  currency={data.profile.currency}
                  clients={data.clients}
                  deals={data.deals}
                  leadContacts={data.leadContacts ?? []}
                  campaigns={data.campaigns}
                  tasks={data.tasks}
                  teamMembers={data.teamMembers}
                  timeEntries={data.timeEntries}
                  invoices={data.invoices}
                  expenses={data.expenses}
                  chatterLogs={data.chatterLogs}
                  ownerNotes={data.ownerNotes ?? []}
                  ownerPhoneTargets={notesAccess.canViewOwnerPhones ? data.ownerPhoneTargets ?? [] : []}
                  ownerPushLogs={notesAccess.canViewOwnerPhones ? ownerPushLogs : []}
                  appPushPermission={appPushPermission}
                  ownerPushProviderStatus={ownerPushProviderStatus}
                  ownerId={ownerId}
                  currentOwnerName={currentOwnerDisplayName}
                  ownerCandidates={ownerCandidates}
                  isOwnerView={notesAccess.canManage}
                  canViewImportantNotes={notesAccess.canView}
                  canManageImportantNotes={notesAccess.canManage}
                  canReplyImportantNotes={notesAccess.canReply}
                  syncState={syncState}
                  activeRole={activeRole}
                  onNavigate={navigateTo}
                  onOpenCrmTab={openCrmTab}
                  onJumpToRecord={handleJumpToRecord}
                  onQuickApproveTask={(taskId) => {
                    void handleUpdateTask(taskId, { status: 'approved' });
                    showToast('Deliverable approved from Dashboard.');
                  }}
                  onQuickMarkInvoicePaid={(invoiceId) => {
                    void handleUpdateInvoice(invoiceId, { status: 'paid' });
                    showToast('Invoice marked paid.');
                  }}
                  onCreateOwnerNote={handleCreateOwnerNote}
                  onUpdateOwnerNote={handleUpdateOwnerNote}
                  onReplyOwnerNote={handleReplyOwnerNote}
                  onDeleteOwnerNote={handleDeleteOwnerNote}
                  onCreateOwnerPhoneTarget={handleCreateOwnerPhoneTarget}
                  onUpdateOwnerPhoneTarget={handleUpdateOwnerPhoneTarget}
                  onDeleteOwnerPhoneTarget={handleDeleteOwnerPhoneTarget}
                  onEnableOwnerAppPush={handleEnableOwnerAppPush}
                  onSendOwnerTestPush={handleSendOwnerTestPush}
                />
              )}

              {activeNav === 'discuss' && (
                <DiscussChatterView
                  logs={data.chatterLogs}
                  authorName={data.profile.displayName}
                  onAddLog={handleAddChatterLog}
                  onToggleDone={handleToggleChatterDone}
                  onDeleteLog={handleDeleteChatterLog}
                  onJumpToRecord={handleJumpToRecord}
                  hasMore={Boolean(collectionHasMore.chatterLogs)}
                  onLoadMore={() => handleLoadMoreCollection('chatterLogs')}
                />
              )}

              {activeNav === 'crm' && (
                <CrmPipelineView
                  ownerId={ownerId}
                  currency={data.profile.currency}
                  currentUserName={user?.displayName || data.profile.displayName}
                  isOwner={activeRole === 'owner' && canManageTeam}
                  onBack={goBack}
                  clients={data.clients}
                  deals={data.deals}
                  leadContacts={data.leadContacts ?? []}
                  followUpReminders={data.followUpReminders ?? []}
                  salesPerformance={data.salesPerformance ?? []}
                  teamMembers={data.teamMembers}
                  leaveRequests={data.leaveRequests}
                  timeEntries={data.timeEntries}
                  quotations={data.quotations}
                  campaigns={data.campaigns}
                  tasks={data.tasks}
                  invoices={data.invoices}
                  tickets={data.tickets}
                  chatterLogs={data.chatterLogs}
                  agencyName={data.profile.agencyName}
                  automationConfig={automationConfig}
                  repPool={activeRepPool}
                  onLogCallClick={handleLogCallClick}
                  initialSubTab={crmSubTab}
                  onSubTabChange={(nextTab) => {
                    if (nextTab !== crmSubTab) {
                      setNavHistory((prev) => [
                        ...prev.slice(-29),
                        { nav: 'crm', crmSubTab },
                      ]);
                      setCrmSubTab(nextTab);
                    }
                  }}
                  onCreateClient={handleCreateClient}
                  onUpdateClient={handleUpdateClient}
                  onDeleteClient={handleDeleteClient}
                  onCreateDeal={handleCreateDeal}
                  onConvertLeadToClientBundle={handleConvertLeadToClientBundle}
                  onUpdateDeal={handleUpdateDeal}
                  onDeleteDeal={handleDeleteDeal}
                  onDeleteQuotation={handleDeleteQuotation}
                  onDeleteTask={handleDeleteTask}
                  onDeleteInvoice={handleDeleteInvoice}
                  onDeleteTicket={handleDeleteTicket}
                  onDeleteChatterLog={handleDeleteChatterLog}
                  onAddClientNote={(client, noteText) =>
                    handleAddChatterLog({
                      channel: 'record-note',
                      recordType: 'client',
                      recordId: client.id,
                      recordTitle: client.name,
                      author: actorLabel,
                      message: noteText,
                      logType: 'note',
                      activityDueDate: '',
                      done: false,
                    })
                  }
                  onQuickCreateInvoiceForClient={async (client) => {
                    const inv = buildRetainerInvoiceForClient(
                      client,
                      ownerId,
                      data.profile.defaultTaxRate,
                      getTodayIsoLocal(),
                      1046 + data.invoices.length,
                    );
                    await handleCreateInvoice(inv);
                    showToast(
                      `Generated retainer invoice ${inv.invoiceNumber} for ${client.name}.`,
                      'Open Accounting',
                      'finance',
                    );
                  }}
                  onOpenPortal={(clientId) => {
                    setPortalClientId(clientId);
                    navigateTo('portal');
                  }}
                  onCreateLeadContact={handleCreateLeadContact}
                  onBulkCreateLeadContacts={handleBulkCreateLeadContacts}
                  onUpdateLeadContact={handleUpdateLeadContact}
                  onBulkUpdateLeadContacts={handleBulkUpdateLeadContacts}
                  onDeleteLeadContact={handleDeleteLeadContact}
                  leadRoutingRules={data.leadRoutingRules ?? []}
                  onCreateLeadRoutingRule={handleCreateLeadRoutingRule}
                  onUpdateLeadRoutingRule={handleUpdateLeadRoutingRule}
                  onDeleteLeadRoutingRule={handleDeleteLeadRoutingRule}
                  onCreateFollowUpReminder={handleCreateFollowUpReminder}
                  onUpdateFollowUpReminder={handleUpdateFollowUpReminder}
                  onDeleteFollowUpReminder={handleDeleteFollowUpReminder}
                  onConvertDealToClient={handleConvertDealToClient}
                  onCreateQuotationFromDeal={handleCreateQuotationFromDeal}
                  onOpenChatter={setChatterCtx}
                  onCreateTaskFromCallTip={handleCreateTaskFromCallTip}
                  hasMoreLeads={Boolean(collectionHasMore.leadContacts)}
                  onLoadMoreLeads={() => handleLoadMoreCollection('leadContacts')}
                  onNotify={(msg) => showToast(msg)}
                />
              )}

              {activeNav === 'sales' && (
                <SalesQuotationsView
                  agencyName={data.profile.agencyName}
                  upiId={billingMeta?.upiId || ''}
                  quotations={data.quotations}
                  clients={data.clients}
                  currency={data.profile.currency}
                  defaultTaxRate={data.profile.defaultTaxRate}
                  onAddQuotation={handleAddQuotation}
                  onUpdateQuotation={handleUpdateQuotation}
                  onUpdateQuotationStatus={handleUpdateQuotationStatus}
                  onDeleteQuotation={handleDeleteQuotation}
                  onCreateInvoiceFromQuotation={(q) => void handleCreateInvoiceFromQuotation(q)}
                  onOpenChatter={setChatterCtx}
                />
              )}

              {activeNav === 'campaigns' && (
                <CampaignsView
                  ownerId={ownerId}
                  currency={data.profile.currency}
                  clients={data.clients}
                  leadContacts={data.leadContacts ?? []}
                  campaigns={data.campaigns}
                  automations={data.automations}
                  utmLinks={data.utmLinks}
                  creativeAssets={data.creativeAssets}
                  mediaPlans={data.mediaPlans}
                  onCreateCampaign={handleCreateCampaign}
                  onUpdateCampaign={handleUpdateCampaign}
                  onDeleteCampaign={handleDeleteCampaign}
                  onCreateAutomation={handleCreateAutomation}
                  onUpdateAutomationStatus={handleUpdateAutomationStatus}
                  onRunAutomation={handleRunAutomation}
                  onDeleteAutomation={handleDeleteAutomation}
                  onCreateUtmLink={handleCreateUtmLink}
                  onDeleteUtmLink={handleDeleteUtmLink}
                  onCreateCreativeAsset={handleCreateCreativeAsset}
                  onUpdateCreativeStatus={handleUpdateCreativeStatus}
                  onDeleteCreativeAsset={handleDeleteCreativeAsset}
                  onCreateMediaPlan={handleCreateMediaPlan}
                  onDeleteMediaPlan={handleDeleteMediaPlan}
                  agencyName={data.profile.agencyName}
                  currentUserName={actorLabel}
                  canDeleteComms={canDeleteRecords}
                  commsBroadcasts={data.commsBroadcasts ?? []}
                  npsSurveys={data.npsSurveys ?? []}
                  onCreateCommsBroadcast={handleCreateCommsBroadcast}
                  onUpdateCommsBroadcast={handleUpdateCommsBroadcast}
                  onDeleteCommsBroadcast={handleDeleteCommsBroadcast}
                  onCreateNpsSurvey={handleCreateNpsSurvey}
                  onDeleteNpsSurvey={handleDeleteNpsSurvey}
                />
              )}

              {activeNav === 'deliverables' && (
                <DeliverablesView
                  ownerId={ownerId}
                  agencyName={data.profile.agencyName}
                  clients={data.clients}
                  campaigns={data.campaigns}
                  teamMembers={data.teamMembers}
                  tasks={data.tasks}
                  leaveRequests={data.leaveRequests}
                  onCreateTask={handleCreateTask}
                  onUpdateTask={handleUpdateTask}
                  onDeleteTask={handleDeleteTask}
                  onOpenChatter={setChatterCtx}
                />
              )}

              {activeNav === 'time' && (
                <TimeCapacityView
                  ownerId={ownerId}
                  currency={data.profile.currency}
                  clients={data.clients}
                  teamMembers={data.teamMembers}
                  timeEntries={data.timeEntries}
                  onCreateTimeEntry={handleCreateTimeEntry}
                  onDeleteTimeEntry={handleDeleteTimeEntry}
                  onCreateMember={handleCreateMember}
                  onDeleteMember={handleDeleteMember}
                  hasMore={Boolean(collectionHasMore.timeEntries)}
                  onLoadMore={() => handleLoadMoreCollection('timeEntries')}
                  attendanceLogs={data.attendanceLogs ?? []}
                  viewerEmail={user?.email || ''}
                  viewerName={currentOwnerDisplayName}
                  isOwnerView={canManageTeam && activeRole === 'owner'}
                  onClockIn={handleClockIn}
                  onClockOut={handleClockOut}
                  onDeleteAttendanceLog={handleDeleteAttendanceLog}
                />
              )}

              {activeNav === 'finance' && (
                <FinanceView
                  ownerId={ownerId}
                  agencyName={data.profile.agencyName}
                  currency={data.profile.currency}
                  defaultTaxRate={data.profile.defaultTaxRate}
                  clients={data.clients}
                  deals={data.deals}
                  invoices={data.invoices}
                  expenses={data.expenses}
                  recurringExpenses={data.recurringExpenses}
                  timeEntries={data.timeEntries}
                  employeeProfiles={data.employeeProfiles ?? []}
                  hideAgencyMargins={activeRole === 'creative_media'}
                  onCreateInvoice={handleCreateInvoice}
                  onUpdateInvoice={handleUpdateInvoice}
                  onDeleteInvoice={handleDeleteInvoice}
                  onCreateExpense={handleCreateExpense}
                  onUpdateExpense={handleUpdateExpense}
                  onDeleteExpense={handleDeleteExpense}
                  onCreateRecurringExpense={handleCreateRecurringExpense}
                  onUpdateRecurringExpense={handleUpdateRecurringExpense}
                  onDeleteRecurringExpense={handleDeleteRecurringExpense}
                  onPostRecurringExpense={handlePostRecurringExpense}
                  onCreateChangeOrderQuote={handleCreateChangeOrderFromAlert}
                  hasMoreInvoices={Boolean(collectionHasMore.invoices)}
                  onLoadMoreInvoices={() => handleLoadMoreCollection('invoices')}
                  hasMoreExpenses={Boolean(collectionHasMore.expenses)}
                  onLoadMoreExpenses={() => handleLoadMoreCollection('expenses')}
                  billingMeta={billingMeta}
                  onSaveBillingMeta={canManageTeam ? handleSaveBillingMeta : undefined}
                  actorName={currentOwnerDisplayName}
                  onNotify={(msg) => showToast(msg)}
                />
              )}

              {activeNav === 'hr' && (
                <HrTimeOffView
                  ownerId={ownerId}
                  agencyName={data.profile.agencyName}
                  canManageTeam={canManageTeam}
                  viewerEmail={user?.email ?? data.profile.email ?? null}
                  viewerName={user?.displayName || data.profile.displayName || 'Team Member'}
                  employeeProfiles={data.employeeProfiles ?? []}
                  salesPerformance={data.salesPerformance ?? []}
                  leadContacts={data.leadContacts ?? []}
                  onFetchEmployeePdf={handleFetchEmployeePdf}
                  onOpenAdminPanel={canManageTeam ? () => navigateTo('admin') : undefined}
                  onBack={goBack}
                  onNotify={(msg) => showToast(msg)}
                  teamMembers={data.teamMembers}
                  leaveRequests={data.leaveRequests}
                  clients={data.clients}
                  workspaceRoles={data.workspaceRoles}
                  activeRole={activeRole}
                  currency={data.profile.currency}
                  onChangeActiveRole={handleChangeActiveRole}
                  onAddTeamMember={handleAddMemberFromHr}
                  onUpdateTeamMember={handleUpdateMember}
                  onDeleteTeamMember={handleDeleteMember}
                  onAddLeaveRequest={handleAddLeaveRequest}
                  onUpdateLeaveStatus={handleUpdateLeaveStatus}
                  onDeleteLeaveRequest={handleDeleteLeaveRequest}
                  onCreateWorkspaceRole={handleCreateWorkspaceRole}
                  onUpdateWorkspaceRole={handleUpdateWorkspaceRole}
                  onDeleteWorkspaceRole={handleDeleteWorkspaceRole}
                  timeEntries={data.timeEntries}
                  attendanceLogs={data.attendanceLogs ?? []}
                  vaultFiles={data.vaultFiles ?? []}
                  onCreateVaultFile={handleCreateVaultFile}
                  onDeleteVaultFile={handleDeleteVaultFile}
                  recruitmentCandidates={data.recruitmentCandidates ?? []}
                  onCreateRecruitmentCandidate={handleCreateRecruitmentCandidate}
                  onUpdateRecruitmentCandidate={handleUpdateRecruitmentCandidate}
                  onDeleteRecruitmentCandidate={handleDeleteRecruitmentCandidate}
                  tasks={data.tasks}
                  followUpReminders={data.followUpReminders ?? []}
                />
              )}

              {activeNav === 'helpdesk' && (
                <HelpdeskView
                  tickets={data.tickets}
                  clients={data.clients}
                  teamMembers={data.teamMembers}
                  onAddTicket={handleAddTicket}
                  onUpdateTicket={handleUpdateTicket}
                  onUpdateTicketStage={handleUpdateTicketStage}
                  onDeleteTicket={handleDeleteTicket}
                  onOpenChatter={setChatterCtx}
                />
              )}

              {activeNav === 'knowledge' && (
                <KnowledgeWikiView
                  docs={data.knowledgeDocs}
                  authorName={data.profile.displayName}
                  onAddDoc={handleAddKnowledgeDoc}
                  onUpdateDoc={handleUpdateKnowledgeDoc}
                  onDeleteDoc={handleDeleteKnowledgeDoc}
                />
              )}

              {activeNav === 'portal' && (
                <ClientPortalView
                  agencyName={data.profile.agencyName}
                  currency={data.profile.currency}
                  clients={
                    activeRole === 'client_viewer' &&
                    activeMembership &&
                    activeMembership.assignedClientIds.length > 0
                      ? data.clients.filter((c) =>
                          activeMembership.assignedClientIds.includes(c.id),
                        )
                      : data.clients
                  }
                  campaigns={data.campaigns}
                  tasks={data.tasks}
                  timeEntries={data.timeEntries}
                  invoices={data.invoices}
                  vaultFiles={data.vaultFiles ?? []}
                  clientMessages={data.clientMessages ?? []}
                  viewerName={currentOwnerDisplayName}
                  chatSenderRole={activeRole === 'client_viewer' ? 'client' : 'agency'}
                  canDeleteClientMessages={canDeleteRecords}
                  onSendClientMessage={handleSendClientMessage}
                  onDeleteClientMessage={handleDeleteClientMessage}
                  initialClientId={portalClientId}
                  lockedClientView={activeRole === 'client_viewer' && Boolean(portalClientId)}
                  onApproveDeliverable={async (taskId) => {
                    await handleUpdateTask(taskId, { status: 'approved' });
                    showToast('Asset approved in Client Portal.');
                  }}
                  calendarEvents={data.calendarEvents}
                  onRequestRevisionWithNote={handleRequestRevisionWithNote}
                  onRequestRevision={handleRequestRevisionFromPortal}
                />
              )}

              {activeNav === 'admin' && canOpenAdminPanel && (
                <AdminPanelView
                  ownerId={ownerId}
                  agencyName={data.profile.agencyName}
                  currency={data.profile.currency}
                  currentUserName={user?.displayName || data.profile.displayName || 'Admin'}
                  isFirebaseAuthenticated={Boolean(user)}
                  firebaseEmail={user?.email ?? null}
                  adminSession={adminSession}
                  workspaceRoles={data.workspaceRoles}
                  clients={data.clients}
                  deals={data.deals}
                  invoices={data.invoices}
                  recurringExpenses={data.recurringExpenses}
                  tasks={data.tasks}
                  campaigns={data.campaigns}
                  tickets={data.tickets}
                  leaveRequests={data.leaveRequests}
                  repPool={activeRepPool}
                  lastBackupIso={lastBackupIso}
                  leadContacts={data.leadContacts ?? []}
                  employeeProfiles={data.employeeProfiles ?? []}
                  employeeActivations={employeeActivations}
                  salesPerformance={data.salesPerformance ?? []}
                  followUpReminders={data.followUpReminders ?? []}
                  syncState={syncState}
                  lastSyncedAt={lastSyncedAt}
                  isOnline={isOnline}
                  localPendingCount={localPendingCount}
                  syncingLocal={syncingLocal}
                  canEditAccess={canEditAccess}
                  initialTab={adminInitialTab}
                  automationConfig={automationConfig}
                  automationLogs={automationLogs}
                  onUpdateAutomationConfig={handleUpdateAutomationConfig}
                  onRunMonthlyRetainers={handleRunMonthlyRetainers}
                  onRunOverdueInvoiceReminders={handleRunOverdueInvoiceReminders}
                  onRunDueRecurringExpenses={handleRunDueRecurringExpenses}
                  onRunAllDueAutomations={handleRunAllDueAutomations}
                  onCreateReminderForDeal={handleCreateReminderForDeal}
                  onCreateReminderForAlert={handleCreateReminderForAlert}
                  onCreateScopeCreepQuote={handleCreateScopeCreepQuote}
                  onNudgeStuckDeliverable={handleNudgeStuckDeliverable}
                  onCreateCampaignOptTask={handleCreateCampaignOptTask}
                  onRunUntouchedLeadReassign={handleRunUntouchedLeadReassign}
                  onExportBackupNow={handleExportBackupNow}
                  onLogCallClick={handleLogCallClick}
                  onCreateRole={(role) =>
                    handleCreateWorkspaceRole({
                      name: role.name,
                      email: role.email,
                      role: role.role,
                      assignedClientIds: role.assignedClientIds,
                      allowedSections: role.allowedSections,
                      status: role.status,
                    })
                  }
                  onUpdateRole={handleUpdateWorkspaceRole}
                  onDeleteRole={handleDeleteWorkspaceRole}
                  onCreateEmployeeProfile={handleCreateEmployeeProfile}
                  onUpdateEmployeeProfile={handleUpdateEmployeeProfile}
                  onDeleteEmployeeProfile={handleDeleteEmployeeProfile}
                  onFetchEmployeePdf={handleFetchEmployeePdf}
                  onCreateSalesPerformance={handleCreateSalesPerformance}
                  onUpdateSalesPerformance={handleUpdateSalesPerformance}
                  onDeleteSalesPerformance={handleDeleteSalesPerformance}
                  onCreateFollowUpReminder={handleCreateFollowUpReminder}
                  onUpdateFollowUpReminder={handleUpdateFollowUpReminder}
                  onDeleteFollowUpReminder={handleDeleteFollowUpReminder}
                  onApproveActivation={handleApproveActivation}
                  onRejectActivation={handleRejectActivation}
                  onDeleteActivation={handleDeleteActivation}
                  onSendPasswordReset={handleAdminSendPasswordReset}
                  onConnectFirebase={handleSignIn}
                  onForceRefresh={
                    user ? () => refreshCloudWorkspace(user, ownerId) : undefined
                  }
                  onSyncLocalToCloud={handleSyncLocalToCloud}
                  onRevokeAllAdminSessions={handleRevokeAllAdminSessions}
                  onLockAdminPanel={handleLockAdminPanel}
                  onLockAndSignOut={handleSignOut}
                  onAdminUnlocked={handleAdminUnlocked}
                  onSessionExpired={() => {
                    setAdminSession(null);
                    showToast('Admin Panel session expired. Enter your password to unlock.');
                  }}
                  onBack={goBack}
                  onReturnHome={() => navigateTo('home')}
                  onNotify={(msg) => showToast(msg)}
                />
              )}

              {activeNav === 'settings' && (
                <SettingsView
                  ownerId={user?.uid ?? 'local_workspace'}
                  isAuthenticated={Boolean(user)}
                  userEmail={user?.email ?? null}
                  profile={data.profile}
                  quota={quota}
                  clients={data.clients}
                  deals={data.deals}
                  campaigns={data.campaigns}
                  tasks={data.tasks}
                  leaveRequests={data.leaveRequests}
                  timeEntries={data.timeEntries}
                  invoices={data.invoices}
                  expenses={data.expenses}
                  workspaceRoles={data.workspaceRoles}
                  sharedWorkspaces={sharedWorkspaces}
                  activeWorkspaceOwnerId={ownerId}
                  isOwnWorkspace={isOwnWorkspace}
                  canManageTeam={canManageTeam}
                  canEditWorkspace={canEditActiveWorkspace}
                  syncState={syncState}
                  lastSyncedAt={lastSyncedAt}
                  isOnline={isOnline}
                  localPendingCount={localPendingCount}
                  syncingLocal={syncingLocal}
                  activeRole={activeRole}
                  onChangeActiveRole={handleChangeActiveRole}
                  onSignIn={handleSignIn}
                  onSignOut={handleSignOut}
                  onForceRefresh={
                    user ? () => refreshCloudWorkspace(user, ownerId) : undefined
                  }
                  onSaveProfile={handleSaveProfile}
                  onClearAllData={handleClearAllData}
                  onSyncLocalToCloud={handleSyncLocalToCloud}
                  onSwitchWorkspace={handleSwitchWorkspace}
                  onCreateWorkspaceRole={handleCreateWorkspaceRole}
                  onUpdateWorkspaceRole={handleUpdateWorkspaceRole}
                  onDeleteWorkspaceRole={handleDeleteWorkspaceRole}
                  fullDataset={data}
                  clearingData={clearingData}
                  emailVerified={user ? user.emailVerified : null}
                  onExportFullBackup={handleExportFullBackupJson}
                  onImportWorkspaceBackup={handleImportWorkspaceBackup}
                />
              )}
            </Suspense>
          )}
        </main>
      )}

      {/* Global Form + Chatter Drawer */}
      <OdooChatterDrawer
        record={chatterCtx}
        logs={data.chatterLogs}
        authorName={data.profile.displayName}
        onClose={() => setChatterCtx(null)}
        onAddLog={handleAddChatterLog}
        onToggleDone={handleToggleChatterDone}
        onDeleteLog={handleDeleteChatterLog}
      />

      {/* Global Studio Command Palette (Ctrl+K / /) */}
      {commandOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Studio Command Palette"
          className="fixed inset-0 z-[70] flex items-start justify-center bg-[#14121E]/60 px-3 sm:px-4 pt-14 sm:pt-20 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCommandOpen(false);
          }}
        >
          <div className="w-full max-w-xl overflow-hidden rounded-2xl border-2 border-[#14121E] bg-white shadow-[8px_8px_0_#14121E]">
            <div className="flex items-center gap-2.5 border-b-2 border-[#14121E] bg-[#F5F2EB] px-4 py-3">
              <Sparkles className="h-4 w-4 text-[#7C3AED] shrink-0" />
              <input
                type="text"
                autoFocus
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setCommandActiveIndex((prev) =>
                      commandResults.length > 0 ? (prev + 1) % commandResults.length : 0,
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setCommandActiveIndex((prev) =>
                      commandResults.length > 0
                        ? (prev - 1 + commandResults.length) % commandResults.length
                        : 0,
                    );
                  } else if (e.key === 'Enter' && commandResults[commandActiveIndex]) {
                    e.preventDefault();
                    activateCommandItem(commandResults[commandActiveIndex]);
                  }
                }}
                placeholder="Search apps, leads, clients, invoices, campaigns, team, calendar..."
                aria-label="Search apps and records"
                className="flex-1 bg-transparent text-sm font-medium text-[#14121E] outline-none placeholder:text-[#5B586B]"
              />
              {commandQuery && (
                <button
                  type="button"
                  onClick={() => setCommandQuery('')}
                  className="text-[11px] font-bold text-[#5B586B] hover:text-[#14121E] px-1.5"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                aria-label="Close Command Palette"
                className="rounded-lg border border-[#14121E] bg-white p-1 text-[#14121E] hover:bg-[#D7FF40]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div
              role="listbox"
              aria-label="Matching apps and records"
              className="max-h-96 divide-y divide-[#14121E]/10 overflow-y-auto"
            >
              {commandResults.map((res, i) => {
                const isSelected = i === commandActiveIndex;
                return (
                  <button
                    key={res.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setCommandActiveIndex(i)}
                    onClick={() => activateCommandItem(res)}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition ${
                      isSelected ? 'bg-[var(--studio-soft)]' : 'hover:bg-[#FFFBF4]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-display text-sm font-bold text-[#14121E]">
                        {res.label}
                      </div>
                      <div className="truncate text-xs text-[#5B586B]">{res.sub}</div>
                    </div>
                    <span
                      className={`rounded-md border border-[#14121E] px-2 py-0.5 text-[10px] font-extrabold uppercase shrink-0 ${
                        isSelected
                          ? 'bg-[#14121E] text-[#D7FF40]'
                          : 'bg-[#D7FF40] text-[#14121E]'
                      }`}
                    >
                      {res.kind}
                    </span>
                  </button>
                );
              })}
              {commandResults.length === 0 && (
                <div className="px-4 py-8 text-center text-xs font-medium text-[#5B586B]">
                  No matching studio apps or records found for &ldquo;{commandQuery}&rdquo;.
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 border-t-2 border-[#14121E]/15 bg-[#F5F2EB] px-4 py-2 text-[11px] font-medium text-[#5B586B]">
              <span>
                {commandSearch.totalMatches} match{commandSearch.totalMatches === 1 ? '' : 'es'}
              </span>
              <span className="hidden sm:inline font-mono text-[10px]">
                ↑↓ Navigate · ↵ Open · Esc Close
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Slide-Up "More" Navigation Sheet */}
      {mobileNavMoreOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="More app sections"
          className="md:hidden fixed inset-0 z-50 bg-[#14121E]/60 backdrop-blur-[2px] flex items-end no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileNavMoreOpen(false);
          }}
        >
          <div className="w-full max-h-[82vh] overflow-y-auto rounded-t-3xl border-t-2 border-x-2 border-[#14121E] bg-[#FFFDF7] p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3 shadow-[0_-8px_24px_rgba(20,18,30,0.28)]">
            <div className="flex items-center justify-between gap-2 pb-2 border-b-2 border-[#14121E]/15">
              <div>
                <h2 className="font-display text-base font-black text-[#14121E]">All Workspace Apps</h2>
                <p className="text-[11px] text-[#5B586B]">Jump directly to any screen on mobile.</p>
              </div>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileNavMoreOpen(false)}
                className="h-10 w-10 rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] flex items-center justify-center text-[#14121E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setMobileNavMoreOpen(false);
                setCommandOpen(true);
              }}
              className="w-full min-h-[44px] flex items-center gap-2.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3.5 py-2 text-xs font-extrabold text-[#14121E]"
            >
              <Search className="w-4 h-4" />
              Quick Search &amp; Jump
            </button>

            <div className="grid grid-cols-2 gap-2">
              {([
                { id: 'overview' as NavSection, label: 'Dashboard', icon: LayoutGrid },
                { id: 'crm' as NavSection, label: 'CRM & Calls', icon: PhoneCall },
                { id: 'deliverables' as NavSection, label: 'Tasks & Shoots', icon: FolderKanban },
                { id: 'hr' as NavSection, label: 'HR & Scorecard', icon: Users },
                { id: 'calendar' as NavSection, label: 'Calendar', icon: CalendarDays },
                { id: 'time' as NavSection, label: 'Time Tracker', icon: Clock },
                { id: 'discuss' as NavSection, label: 'Team Discuss', icon: MessageSquare },
                { id: 'sales' as NavSection, label: 'Quotations', icon: Briefcase },
                { id: 'campaigns' as NavSection, label: 'Campaigns', icon: Sparkles },
                { id: 'finance' as NavSection, label: 'Finance', icon: Receipt },
                { id: 'helpdesk' as NavSection, label: 'Support', icon: Bell },
                { id: 'knowledge' as NavSection, label: 'Agency Wiki', icon: Database },
                { id: 'portal' as NavSection, label: 'Client Portal', icon: ContactRound },
                ...(canOpenAdminPanel
                  ? [{ id: 'admin' as NavSection, label: 'Admin Panel', icon: ShieldCheck }]
                  : []),
                { id: 'settings' as NavSection, label: 'Settings', icon: Settings },
              ])
                .filter((item) => item.id === 'home' || isSectionAllowed(item.id, allowedSections))
                .map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setMobileNavMoreOpen(false);
                        navigateTo(item.id);
                      }}
                      className={`min-h-[48px] flex items-center gap-2 rounded-xl border-2 border-[#14121E] px-3 py-2 text-left text-xs font-extrabold transition ${
                        active
                          ? 'bg-[#14121E] text-[#D7FF40]'
                          : 'bg-white text-[#14121E] active:bg-[#F5F2EB]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Fixed Mobile Bottom Navigation Bar (keeps sticky chrome <= 13% of mobile height) */}
      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--studio-ribbon)]/95 backdrop-blur-md border-t-2 border-[#14121E] px-2 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] no-print"
      >
        <div className="grid grid-cols-5 gap-1 max-w-md mx-auto">
          {(activeRole === 'client_viewer'
            ? [
                { id: 'home' as NavSection, label: 'Apps', icon: LayoutGrid },
                { id: 'portal' as NavSection, label: 'Portal', icon: Briefcase },
                { id: 'deliverables' as NavSection, label: 'Work', icon: FolderKanban },
                { id: 'helpdesk' as NavSection, label: 'Support', icon: MessageSquare },
              ]
            : canManageTeam
              ? [
                  { id: 'home' as NavSection, label: 'Apps', icon: LayoutGrid },
                  { id: 'crm' as NavSection, label: 'CRM', icon: PhoneCall },
                  { id: 'hr' as NavSection, label: 'Team', icon: Users },
                  { id: 'finance' as NavSection, label: 'Finance', icon: Receipt },
                ]
              : [
                  { id: 'home' as NavSection, label: 'Apps', icon: LayoutGrid },
                  { id: 'crm' as NavSection, label: 'Leads', icon: PhoneCall },
                  { id: 'hr' as NavSection, label: 'My HR', icon: Users },
                  { id: 'deliverables' as NavSection, label: 'Shoots', icon: FolderKanban },
                ]
          ).map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            const allowed = item.id === 'home' || isSectionAllowed(item.id, allowedSections);
            return (
              <button
                key={item.id}
                type="button"
                disabled={!allowed}
                aria-current={active ? 'page' : undefined}
                onClick={() => navigateTo(item.id)}
                className={`flex flex-col items-center justify-center min-h-[44px] rounded-xl px-1 py-1 text-[10px] font-extrabold transition ${
                  active
                    ? 'bg-[var(--studio-pop)] text-[#14121E]'
                    : allowed
                      ? 'text-white/85 hover:bg-white/10 hover:text-white'
                      : 'text-white/50 cursor-not-allowed'
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5 stroke-[2.25]" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            aria-expanded={mobileNavMoreOpen}
            onClick={() => setMobileNavMoreOpen((v) => !v)}
            className={`flex flex-col items-center justify-center min-h-[44px] rounded-xl px-1 py-1 text-[10px] font-extrabold transition ${
              mobileNavMoreOpen
                ? 'bg-[var(--studio-pop)] text-[#14121E]'
                : 'text-white/85 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Menu className="w-4 h-4 mb-0.5 stroke-[2.25]" />
            <span className="truncate">More</span>
          </button>
        </div>
      </nav>

      {/* Mobile Floating Quick-Add (+) Button & Action Sheet (only shown when MobileQuickActionFab is not mounted to avoid duplicate overlapping buttons) */}
      {!user && activeRole !== 'client_viewer' && (
        <div className="md:hidden no-print">
          {mobileQuickAddOpen && (
            <>
              <div
                aria-hidden="true"
                onClick={() => setMobileQuickAddOpen(false)}
                className="fixed inset-0 z-40 bg-[#14121E]/45 backdrop-blur-[1px]"
              />
              <div
                role="dialog"
                aria-label="Mobile quick add actions"
                className="fixed bottom-[134px] right-3 left-3 z-50 rounded-2xl border-2 border-[#14121E] bg-white p-3.5 shadow-[5px_5px_0_#14121E] space-y-2.5 max-w-sm ml-auto"
              >
                <div className="flex items-center justify-between border-b border-[#14121E]/15 pb-2">
                  <span className="font-display text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                    Quick Add Action
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileQuickAddOpen(false)}
                    aria-label="Close quick add"
                    className="rounded-md p-1 text-[#5B586B] hover:bg-[#F5F2EB]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileQuickAddOpen(false);
                      navigateTo('time');
                    }}
                    className="flex items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-2.5 text-left text-xs font-extrabold text-[#14121E]"
                  >
                    <Clock className="w-4 h-4 shrink-0" />
                    Time In / Out
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileQuickAddOpen(false);
                      openCrmTab('sheet');
                    }}
                    className="flex items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#FAF7F0] px-3 py-2.5 text-left text-xs font-extrabold text-[#14121E]"
                  >
                    <Briefcase className="w-4 h-4 shrink-0 text-[#0D9488]" />
                    New Lead / Call
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileQuickAddOpen(false);
                      openCrmTab('reminders');
                    }}
                    className="flex items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#FAF7F0] px-3 py-2.5 text-left text-xs font-extrabold text-[#14121E]"
                  >
                    <PhoneCall className="w-4 h-4 shrink-0 text-[#FF5C35]" />
                    Follow-Up
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileQuickAddOpen(false);
                      navigateTo('calendar');
                    }}
                    className="flex items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#FAF7F0] px-3 py-2.5 text-left text-xs font-extrabold text-[#14121E]"
                  >
                    <CalendarDays className="w-4 h-4 shrink-0 text-[#7C3AED]" />
                    Calendar Event
                  </button>
                  {canManageTeam && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileQuickAddOpen(false);
                        navigateTo('finance');
                      }}
                      className="col-span-2 flex items-center justify-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#14121E] px-3 py-2.5 text-xs font-extrabold text-[#D7FF40]"
                    >
                      <Receipt className="w-4 h-4 shrink-0" />
                      Finance / New Invoice
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
          <button
            type="button"
            aria-label={mobileQuickAddOpen ? 'Close quick add menu' : 'Open quick add menu'}
            aria-expanded={mobileQuickAddOpen}
            aria-haspopup="dialog"
            onClick={() => setMobileQuickAddOpen((v) => !v)}
            className={`fixed bottom-[76px] right-3.5 z-40 h-12 w-12 rounded-2xl border-2 border-[#14121E] shadow-[3px_3px_0_#14121E] flex items-center justify-center transition ${
              mobileQuickAddOpen
                ? 'bg-[#14121E] text-[#D7FF40]'
                : 'bg-[#D7FF40] text-[#14121E] hover:brightness-95'
            }`}
          >
            {mobileQuickAddOpen ? <X className="w-5 h-5" /> : <Plus className="w-6 h-6 stroke-[2.5]" />}
          </button>
        </div>
      )}

      {/* Neo-Pop Toast Notification (including Live Remote Team Change Alerts) */}
      {toast && (
        <div
          key={`${toast.variant ?? 'default'}-${toast.text}`}
          role="status"
          aria-live="polite"
          className={`studio-toast-in fixed bottom-20 md:bottom-5 left-3 right-3 md:left-auto md:right-5 md:max-w-lg z-50 flex items-center gap-3 rounded-2xl border-2 border-[#14121E] px-4 py-3 text-xs font-bold text-white no-print ${
            toast.variant === 'clock_in'
              ? 'studio-clock-pulse-in bg-[#0F766E] shadow-[6px_6px_0_#D7FF40]'
              : toast.variant === 'clock_out'
                ? 'studio-clock-pulse-out bg-[#14121E] shadow-[6px_6px_0_#FB7185]'
                : toast.isRemoteLive
                  ? 'bg-[#14121E] shadow-[6px_6px_0_#34D399]'
                  : 'bg-[#14121E] shadow-[5px_5px_0_#D7FF40]'
          }`}
        >
          {toast.variant === 'clock_in' ? (
            <span className="relative inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#D7FF40] text-[#14121E] shrink-0">
              <span className="absolute inset-0 rounded-full bg-[#D7FF40] animate-ping opacity-45" />
              <CheckCircle2 className="relative h-4 w-4 stroke-[2.5]" />
            </span>
          ) : toast.variant === 'clock_out' ? (
            <span className="relative inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#FFE4E6] text-[#9F1239] shrink-0">
              <span className="absolute inset-0 rounded-full bg-[#FB7185] animate-ping opacity-40" />
              <CheckCircle2 className="relative h-4 w-4 stroke-[2.5]" />
            </span>
          ) : toast.isRemoteLive ? (
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-[#34D399] animate-pulse shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-[#D7FF40] shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            {toast.subtitle && (
              <div
                className={`text-[10px] font-extrabold uppercase tracking-wider mb-0.5 truncate ${
                  toast.variant === 'clock_in'
                    ? 'text-[#D7FF40]'
                    : toast.variant === 'clock_out'
                      ? 'text-[#FDA4AF]'
                      : 'text-[#34D399]'
                }`}
              >
                {toast.subtitle}
              </div>
            )}
            <div className="leading-snug break-words">{toast.text}</div>
          </div>
          {toast.actionLabel && toast.actionNav && (
            <button
              type="button"
              onClick={() => {
                if (toast.actionNav === 'crm' && toast.actionCrmTab) {
                  openCrmTab(toast.actionCrmTab);
                } else {
                  navigateTo(toast.actionNav!);
                }
                setToast(null);
              }}
              className="rounded-lg bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95 whitespace-nowrap shrink-0"
            >
              {toast.actionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-white/80 hover:text-white shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Mobile Quick-Add Floating Action Button (Voice Notes, Lead Sheet, Time In/Out) */}
      {user && activeRole !== 'client_viewer' && (
        <>
          <MobileMicPermissionBanner
            onGranted={() => showToast('Microphone enabled for voice input.')}
          />
          <CallReturnTrackerBar
            ownerId={ownerId}
            currentUserName={currentOwnerDisplayName}
            todayIso={getLocalDateString(new Date())}
            reminders={data.followUpReminders ?? []}
            onUpdateReminder={handleUpdateFollowUpReminder}
            onCreateReminder={handleCreateFollowUpReminder}
            onNotify={(msg) => showToast(msg)}
          />
          <MobileQuickActionFab
            isClockedIn={Boolean(
              getActiveShiftForUser(
                data.attendanceLogs ?? [],
                normalizeEmail(user?.email || data.profile.email || ''),
              ),
            )}
            onQuickClockToggle={handleQuickClockToggle}
            onOpenVoiceNotes={() => openCrmTab('reminders')}
            onOpenLeadSheet={() => openCrmTab('sheet')}
            onOpenDiscuss={() => navigateTo('discuss')}
          />
        </>
      )}

      {/* Unified Owner Approval Inbox Modal */}
      <Modal
        open={approvalInboxOpen}
        onClose={() => setApprovalInboxOpen(false)}
        title="Unified Owner Approval Inbox"
        maxWidthClass="max-w-3xl"
      >
        <ApprovalInboxPanel
          currency={data.profile.currency}
          leaveRequests={data.leaveRequests}
          expenses={data.expenses}
          quotations={data.quotations}
          recurringExpenses={data.recurringExpenses}
          tasks={data.tasks}
          onApproveLeave={(id) => handleUpdateLeaveStatus(id, 'approved')}
          onRejectLeave={(id) => handleUpdateLeaveStatus(id, 'refused')}
          onApproveExpense={(id) => handleUpdateExpense(id, { status: 'approved' })}
          onRejectExpense={(id) => handleUpdateExpense(id, { status: 'pending' })}
          onPostVendorBill={(bill) => handlePostRecurringExpense(bill)}
          onApproveQuote={(id) => handleUpdateQuotationStatus(id, 'confirmed')}
          onDeclineQuote={(id) => handleUpdateQuotationStatus(id, 'cancelled')}
          onApproveScopeTask={(id) => handleUpdateTask(id, { status: 'approved' })}
          onSendBackScopeTask={(id) => handleUpdateTask(id, { status: 'in_production' })}
        />
      </Modal>

      {/* Digital Business Card (QR + .vcf) Modal */}
      <DigitalBusinessCardModal
        open={digitalCardOpen}
        onClose={() => setDigitalCardOpen(false)}
        defaultCard={{
          fullName: user?.displayName || data.profile.displayName || 'Team Member',
          roleTitle: activeRole === 'owner' ? 'Founder / Director' : 'Agency Specialist',
          agencyName: normalizeAgencyBrandName(data.profile.agencyName),
          phone: billingMeta?.agencyPhone || '',
          email: user?.email || data.profile.email || '',
          upiId: billingMeta?.upiId || '',
        }}
      />

      {/* Quick Expense Snap Modal (from Share Target or anywhere) */}
      <ExpenseClaimModal
        open={quickExpenseOpen}
        onClose={() => setQuickExpenseOpen(false)}
        ownerId={ownerId}
        currency={data.profile.currency}
        clients={data.clients}
        actorName={user?.displayName || data.profile.displayName || 'Staff'}
        prefillVendor={sharePayload?.title || ''}
        prefillAmount={sharePayload?.extractedAmount ?? null}
        prefillNotes={sharePayload?.combined?.slice(0, 200) || ''}
        onSubmitExpense={async (exp, savedLocal) => {
          await handleCreateExpense(exp);
          setSharePayload(null);
          showToast(
            savedLocal
              ? 'Expense claim saved with compressed receipt!'
              : 'Expense claim submitted for approval.',
          );
        }}
        onQueueOffline={(label, payload) => {
          setOfflineQueue((prev) => {
            const next = enqueueOfflineAction(prev, { kind: 'expense', label, payload });
            saveOfflineQueue(ownerId, next);
            return next;
          });
          setSharePayload(null);
          showToast('Saved offline — will auto-sync when online!');
        }}
      />

      {/* Android 1-Tap Direct Install Banner, Offline Action Queue & Indicator */}
      <OfflineQueueBadge
        queue={offlineQueue}
        syncing={syncingQueue}
        onSyncNow={async () => {
          if (syncingQueue || offlineQueue.length === 0) return;
          setSyncingQueue(true);
          let remaining = [...offlineQueue];
          for (const item of offlineQueue) {
            try {
              if (item.kind === 'expense' && item.payload.expense) {
                await handleCreateExpense(item.payload.expense as Expense);
              }
              remaining = removeOfflineAction(remaining, item.id);
            } catch {
              // keep in queue for retry
            }
          }
          setOfflineQueue(remaining);
          saveOfflineQueue(ownerId, remaining);
          setSyncingQueue(false);
          if (remaining.length < offlineQueue.length) {
            showToast(`Synced ${offlineQueue.length - remaining.length} offline action(s)!`);
          }
        }}
      />
      <AndroidDirectInstallBanner />
      <OfflineIndicator />
      <FirstLoginWelcomeModal
        open={showWelcomeTour && Boolean(user) && !isAccessPending}
        fullName={myActivation?.fullName || user?.displayName || 'Team Member'}
        employeeCode={myActivation?.employeeCode || (user?.email ? deriveEmployeeIdCode(user.email) : 'DM-EMP')}
        department={myActivation?.department || 'Agency Team'}
        agencyName={data.profile.agencyName}
        onNavigate={(section) => navigateTo(section)}
        onClose={() => {
          if (user?.email) markWelcomeTourSeen(user.email);
          setShowWelcomeTour(false);
        }}
      />
    </div>
    </DeletePermissionProvider>
  );
}
