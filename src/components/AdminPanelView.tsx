import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  Briefcase,
  Building2,
  Check,
  CheckSquare,
  Cloud,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import type {
  Campaign,
  Client,
  CurrencyCode,
  Deal,
  DeliverableTask,
  EmployeePdfDocument,
  EmployeeProfile,
  FollowUpReminder,
  HelpdeskTicket,
  Invoice,
  LeadContact,
  LeaveRequest,
  NavSection,
  RecurringExpense,
  SalesPerformanceRecord,
  WorkspaceRole,
  WorkspaceRoleType,
} from '../types/erp';
import { ALL_ASSIGNABLE_SECTIONS, WORKSPACE_ROLES } from '../types/erp';
import {
  buildGmailComposeUrl,
  buildTeamInviteUrl,
  generateSafeId,
  getDefaultSectionsForRole,
  isValidEmailAddress,
  normalizeEmail,
} from '../utils/erpCalculations';
import {
  buildTeamInviteMessage,
  buildWhatsAppInviteUrl,
  DESI_MUCHADS_SHARED_WORKSPACE_ID,
  type CloudSyncState,
} from '../utils/workspaceSync';
import { formatIsoDateLocal, formatNowTimeLocal } from '../utils/calendarUtils';
import { evaluateFollowUpReminders } from '../utils/employeeAndReminders';
import { formatRelativeActivityTime } from '../utils/liveActivity';
import type {
  AutomationConfig,
  AutomationExecutionLog,
  CampaignGuardrailAlert,
  ClientRenewalHealthAlert,
  ScopeCreepAlert,
  StuckDeliverableAlert,
} from '../utils/automationEngine';
import { DESI_MUCHADS_LOGO, type AdminSessionInfo } from './LoginView';
import { AdminPasswordGate } from './AdminPasswordGate';
import { EmployeeDatabasePanel } from './EmployeeDatabasePanel';
import { FollowUpRemindersPanel } from './FollowUpRemindersPanel';
import { AutomationsCenterPanel } from './AutomationsCenterPanel';

interface SecurityAuditResponse {
  adminUsername: string;
  configuredViaEnv: boolean;
  activeSessions: number;
  activeLockouts: number;
  sessionEpoch: number;
  rateLimitPolicy: {
    maxLoginAttempts: number;
    lockoutMinutes: number;
    apiRequestsPerMinute: number;
  };
  events: {
    id: string;
    timestamp: string;
    event: string;
    actor: string;
    ipMasked: string;
    detail: string;
  }[];
}

interface AdminPanelViewProps {
  ownerId: string;
  agencyName: string;
  currency: CurrencyCode;
  currentUserName: string;
  isFirebaseAuthenticated: boolean;
  firebaseEmail: string | null;
  adminSession: AdminSessionInfo | null;
  workspaceRoles: WorkspaceRole[];
  clients?: Client[];
  leadContacts?: LeadContact[];
  employeeProfiles?: EmployeeProfile[];
  salesPerformance?: SalesPerformanceRecord[];
  followUpReminders?: FollowUpReminder[];
  syncState?: CloudSyncState;
  lastSyncedAt?: number | null;
  isOnline?: boolean;
  localPendingCount: number;
  syncingLocal: boolean;
  canEditAccess?: boolean;
  initialTab?: 'access' | 'automations' | 'employees' | 'reminders';
  deals?: Deal[];
  invoices?: Invoice[];
  recurringExpenses?: RecurringExpense[];
  tasks?: DeliverableTask[];
  campaigns?: Campaign[];
  tickets?: HelpdeskTicket[];
  leaveRequests?: LeaveRequest[];
  repPool?: string[];
  lastBackupIso?: string | null;
  automationConfig?: AutomationConfig;
  automationLogs?: AutomationExecutionLog[];
  onUpdateAutomationConfig?: (patch: Partial<AutomationConfig>) => void;
  onRunMonthlyRetainers?: () => Promise<number>;
  onRunOverdueInvoiceReminders?: () => Promise<number>;
  onRunDueRecurringExpenses?: () => Promise<number>;
  onRunAllDueAutomations?: () => Promise<void>;
  onCreateReminderForDeal?: (deal: Deal) => Promise<void>;
  onCreateReminderForAlert?: (alert: ClientRenewalHealthAlert) => Promise<void>;
  onCreateScopeCreepQuote?: (alert: ScopeCreepAlert) => Promise<void>;
  onNudgeStuckDeliverable?: (alert: StuckDeliverableAlert) => Promise<void>;
  onCreateCampaignOptTask?: (alert: CampaignGuardrailAlert) => Promise<void>;
  onRunUntouchedLeadReassign?: () => Promise<number>;
  onExportBackupNow?: () => void;
  onLogCallClick?: (targetName: string) => void;
  onCreateRole: (role: WorkspaceRole) => void;
  onUpdateRole: (id: string, patch: Partial<WorkspaceRole>) => void;
  onDeleteRole: (id: string) => void;
  onCreateEmployeeProfile: (
    profile: EmployeeProfile,
    pdfDoc?: EmployeePdfDocument | null,
  ) => Promise<void>;
  onUpdateEmployeeProfile: (
    id: string,
    patch: Partial<EmployeeProfile>,
    pdfDoc?: EmployeePdfDocument | null,
  ) => Promise<void>;
  onDeleteEmployeeProfile: (id: string) => Promise<void>;
  onFetchEmployeePdf: (empId: string) => Promise<EmployeePdfDocument | null>;
  onCreateSalesPerformance: (rec: SalesPerformanceRecord) => Promise<void>;
  onUpdateSalesPerformance: (id: string, patch: Partial<SalesPerformanceRecord>) => Promise<void>;
  onDeleteSalesPerformance: (id: string) => Promise<void>;
  onCreateFollowUpReminder: (reminder: FollowUpReminder) => Promise<void>;
  onUpdateFollowUpReminder: (id: string, patch: Partial<FollowUpReminder>) => Promise<void>;
  onDeleteFollowUpReminder: (id: string) => Promise<void>;
  onConnectFirebase: () => Promise<void>;
  onForceRefresh?: () => Promise<void>;
  onSyncLocalToCloud: () => Promise<void>;
  onRevokeAllAdminSessions: () => Promise<void>;
  onLockAdminPanel: () => Promise<void>;
  onLockAndSignOut: () => Promise<void>;
  onAdminUnlocked: (session: AdminSessionInfo) => void;
  onSessionExpired?: () => void;
  onBack?: () => void;
  onReturnHome: () => void;
  onNotify?: (msg: string) => void;
}

export function AdminPanelView({
  ownerId,
  agencyName,
  currency,
  currentUserName,
  isFirebaseAuthenticated,
  firebaseEmail,
  adminSession,
  workspaceRoles,
  clients = [],
  leadContacts = [],
  employeeProfiles = [],
  salesPerformance = [],
  followUpReminders = [],
  syncState = 'local_only',
  lastSyncedAt = null,
  isOnline = true,
  localPendingCount,
  syncingLocal,
  canEditAccess = false,
  initialTab,
  deals = [],
  invoices = [],
  recurringExpenses = [],
  tasks = [],
  campaigns = [],
  tickets = [],
  leaveRequests = [],
  repPool = [],
  lastBackupIso = null,
  automationConfig,
  automationLogs = [],
  onUpdateAutomationConfig,
  onRunMonthlyRetainers,
  onRunOverdueInvoiceReminders,
  onRunDueRecurringExpenses,
  onRunAllDueAutomations,
  onCreateReminderForDeal,
  onCreateReminderForAlert,
  onCreateScopeCreepQuote,
  onNudgeStuckDeliverable,
  onCreateCampaignOptTask,
  onRunUntouchedLeadReassign,
  onExportBackupNow,
  onLogCallClick,
  onCreateRole,
  onUpdateRole,
  onDeleteRole,
  onCreateEmployeeProfile,
  onUpdateEmployeeProfile,
  onDeleteEmployeeProfile,
  onFetchEmployeePdf,
  onCreateSalesPerformance,
  onUpdateSalesPerformance,
  onDeleteSalesPerformance,
  onCreateFollowUpReminder,
  onUpdateFollowUpReminder,
  onDeleteFollowUpReminder,
  onConnectFirebase,
  onForceRefresh,
  onSyncLocalToCloud,
  onRevokeAllAdminSessions,
  onLockAdminPanel,
  onLockAndSignOut,
  onAdminUnlocked,
  onSessionExpired,
  onBack,
  onReturnHome,
  onNotify,
}: AdminPanelViewProps) {
  const [adminTab, setAdminTab] = useState<'access' | 'automations' | 'employees' | 'reminders'>(
    () => initialTab ?? (canEditAccess ? 'access' : 'automations'),
  );
  useEffect(() => {
    if (initialTab) setAdminTab(initialTab);
  }, [initialTab]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<WorkspaceRoleType>('account_manager');
  const [selectedSections, setSelectedSections] = useState<NavSection[]>(() =>
    getDefaultSectionsForRole('account_manager'),
  );
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMemberId, setCopiedMemberId] = useState<string | null>(null);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'invited' | 'revoked'>('all');
  const [refreshingSync, setRefreshingSync] = useState(false);

  const adminAlertSummary = useMemo(() => {
    const now = new Date();
    const evaluated = evaluateFollowUpReminders(
      followUpReminders.filter((r) => r.notifyAdmin),
      formatIsoDateLocal(now),
      formatNowTimeLocal(now),
    );
    return {
      urgentCount: evaluated.overdueCount + evaluated.dueNowCount,
      activeCount: evaluated.items.filter((i) => i.urgency !== 'completed').length,
      todayCount: evaluated.todayCount,
    };
  }, [followUpReminders]);

  // Server security audit telemetry
  const [auditData, setAuditData] = useState<SecurityAuditResponse | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [revokingAll, setRevokingAll] = useState(false);
  const [lockingPanel, setLockingPanel] = useState(false);

  // Change Admin Panel Password form state
  const [currentAdminPassword, setCurrentAdminPassword] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [confirmNewAdminPassword, setConfirmNewAdminPassword] = useState('');
  const [showChangePasswords, setShowChangePasswords] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [changePasswordError, setChangePasswordError] = useState<string | null>(null);
  const [changePasswordSuccess, setChangePasswordSuccess] = useState<string | null>(null);

  const inviteUrl =
    typeof window !== 'undefined'
      ? buildTeamInviteUrl(window.location.origin, window.location.pathname, ownerId)
      : '';

  const roleCounts = useMemo(() => {
    let active = 0;
    let invited = 0;
    let revoked = 0;
    for (const r of workspaceRoles) {
      if (r.status === 'active') active += 1;
      else if (r.status === 'invited') invited += 1;
      else if (r.status === 'revoked') revoked += 1;
    }
    return { total: workspaceRoles.length, active, invited, revoked };
  }, [workspaceRoles]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return workspaceRoles.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q)
      );
    });
  }, [workspaceRoles, memberSearch, statusFilter]);

  const isFirebaseOwnerMode = adminSession?.authMode === 'firebase_owner';

  const fetchAudit = useCallback(async () => {
    if (!adminSession?.token || adminSession.authMode === 'firebase_owner') return;
    setAuditLoading(true);
    try {
      const res = await fetch('/api/auth/security-audit', {
        headers: { Authorization: `Bearer ${adminSession.token}` },
      });
      if (res.status === 401) {
        onSessionExpired?.();
        return;
      }
      if (res.ok) {
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = (await res.json()) as SecurityAuditResponse;
          setAuditData(data);
        }
      }
    } catch {
      // non-fatal audit load error
    } finally {
      setAuditLoading(false);
    }
  }, [adminSession?.token, adminSession?.authMode, onSessionExpired]);

  useEffect(() => {
    void fetchAudit();
  }, [fetchAudit]);

  const handleRolePresetChange = (nextRole: WorkspaceRoleType) => {
    setRole(nextRole);
    setSelectedSections(getDefaultSectionsForRole(nextRole));
    if (nextRole !== 'client_viewer') {
      setSelectedClientIds([]);
    }
  };

  const toggleNewUserSection = (section: NavSection) => {
    setSelectedSections((prev) =>
      prev.includes(section) ? prev.filter((s) => s !== section) : [...prev, section],
    );
  };

  const toggleNewUserClient = (clientId: string) => {
    setSelectedClientIds((prev) =>
      prev.includes(clientId) ? prev.filter((id) => id !== clientId) : [...prev, clientId],
    );
  };

  const handleGrantUser = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanName = name.trim();
    const cleanEmail = normalizeEmail(email);

    if (!cleanName) {
      setFormError('Enter the team member’s full name.');
      return;
    }
    if (!isValidEmailAddress(cleanEmail)) {
      setFormError('Enter a valid email address (Google or Email Sign-In).');
      return;
    }
    if (selectedSections.length === 0) {
      setFormError('Select at least one ERP section for this user.');
      return;
    }
    if (workspaceRoles.some((r) => normalizeEmail(r.email) === cleanEmail)) {
      setFormError(
        'This email is already configured below. Use "Edit Access" on their row to update roles, sections, or status.',
      );
      return;
    }

    onCreateRole({
      id: generateSafeId('rol'),
      ownerId,
      name: cleanName.slice(0, 120),
      email: cleanEmail.slice(0, 160),
      role,
      assignedClientIds: selectedClientIds.slice(0, 25),
      allowedSections: selectedSections,
      status: 'active',
    });

    setName('');
    setEmail('');
    setRole('account_manager');
    setSelectedSections(getDefaultSectionsForRole('account_manager'));
    setSelectedClientIds([]);
  };

  const toggleExistingUserSection = (member: WorkspaceRole, section: NavSection) => {
    const current =
      member.allowedSections && member.allowedSections.length > 0
        ? member.allowedSections
        : getDefaultSectionsForRole(member.role);
    const next = current.includes(section)
      ? current.filter((s) => s !== section)
      : [...current, section];
    if (next.length === 0) return;
    onUpdateRole(member.id, { allowedSections: next });
  };

  const toggleExistingUserClient = (member: WorkspaceRole, clientId: string) => {
    const current = member.assignedClientIds ?? [];
    const next = current.includes(clientId)
      ? current.filter((id) => id !== clientId)
      : [...current, clientId];
    onUpdateRole(member.id, { assignedClientIds: next.slice(0, 25) });
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
    } catch {
      // ignore clipboard fallback
    }
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2200);
  };

  const handleCopyMemberInvite = async (member: WorkspaceRole, message: string) => {
    try {
      await navigator.clipboard.writeText(message);
    } catch {
      // ignore clipboard fallback
    }
    setCopiedMemberId(member.id);
    window.setTimeout(() => setCopiedMemberId((prev) => (prev === member.id ? null : prev)), 2200);
  };

  const handleForceRefreshClick = async () => {
    if (!onForceRefresh) return;
    setRefreshingSync(true);
    try {
      await onForceRefresh();
    } finally {
      setRefreshingSync(false);
    }
  };

  const handleTriggerRevokeAll = async () => {
    setRevokingAll(true);
    try {
      await onRevokeAllAdminSessions();
      await fetchAudit();
    } finally {
      setRevokingAll(false);
    }
  };

  const handleLockPanelClick = async () => {
    setLockingPanel(true);
    try {
      await onLockAdminPanel();
    } finally {
      setLockingPanel(false);
    }
  };

  const handleChangeAdminPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminSession?.token) return;
    setChangePasswordError(null);
    setChangePasswordSuccess(null);

    if (!currentAdminPassword) {
      setChangePasswordError('Enter your current Admin password.');
      return;
    }
    if (newAdminPassword.length < 8 || newAdminPassword.length > 128) {
      setChangePasswordError('New Admin password must be between 8 and 128 characters.');
      return;
    }
    if (newAdminPassword !== confirmNewAdminPassword) {
      setChangePasswordError('New password and confirmation do not match.');
      return;
    }
    if (newAdminPassword === currentAdminPassword) {
      setChangePasswordError('New password must be different from your current password.');
      return;
    }

    setChangingPassword(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminSession.token}`,
        },
        body: JSON.stringify({
          currentPassword: currentAdminPassword,
          newPassword: newAdminPassword,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        expiresAt?: string;
        username?: string;
        error?: string;
      };
      if (res.status === 401 && data.error === 'Admin authentication required.') {
        onSessionExpired?.();
        return;
      }
      if (!res.ok || !data.token || !data.expiresAt || !data.username) {
        setChangePasswordError(data.error || 'Could not update Admin Panel password.');
        return;
      }
      onAdminUnlocked({
        token: data.token,
        expiresAt: data.expiresAt,
        username: data.username,
      });
      setCurrentAdminPassword('');
      setNewAdminPassword('');
      setConfirmNewAdminPassword('');
      setChangePasswordSuccess(
        'Admin Panel password updated. Earlier sessions have been invalidated.',
      );
      onNotify?.('Admin Panel password updated successfully.');
    } catch {
      setChangePasswordError('Network error while updating Admin password.');
    } finally {
      setChangingPassword(false);
    }
  };

  const syncBadgeLabel = !isOnline
    ? 'Offline (Queued)'
    : !isFirebaseAuthenticated
      ? 'Local Browser Mode'
      : syncState === 'live'
        ? 'Live Firebase Sync Active'
        : syncState === 'saving' || syncState === 'connecting'
          ? 'Syncing Live...'
          : syncState === 'unverified_email'
            ? 'Email Verification Needed'
            : syncState === 'offline_cached'
              ? 'Offline Cache Mode'
              : 'Sync Attention Needed';

  if (!adminSession?.token) {
    return (
      <AdminPasswordGate
        agencyName={agencyName}
        isFirebaseOwnerVerified={Boolean(isFirebaseAuthenticated && canEditAccess)}
        firebaseEmail={firebaseEmail}
        onUnlocked={(session) => {
          onAdminUnlocked(session);
          onNotify?.('Admin Panel unlocked.');
        }}
        onReturnHome={onReturnHome}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Desi Muchads Admin Masthead */}
      <div className="rounded-[24px] border-2 border-[#14121E] bg-[#14121E] text-white p-5 sm:p-6 shadow-[6px_6px_0_#14121E]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 rounded-2xl border-2 border-[#D7FF40] bg-white p-1.5 flex items-center justify-center shrink-0">
              <img
                src={DESI_MUCHADS_LOGO}
                alt="Desi Muchads"
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#D7FF40]">
                <KeyRound className="w-3.5 h-3.5" />
                Desi Muchads Super-Admin Command Center
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                User Access, Live Sync &amp; Security Control
              </h1>
              <p className="text-xs text-white/75 mt-0.5">
                {adminSession
                  ? `Authenticated as ${adminSession.username} · Session active until ${new Date(adminSession.expiresAt).toLocaleTimeString()}`
                  : isFirebaseAuthenticated
                    ? `Firebase Workspace Owner (${firebaseEmail}) · Real-time RBAC sync enabled`
                    : 'Unlocked local admin workspace · Connect Firebase to sync team permissions live across all devices'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBack ?? onReturnHome}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-white/30 bg-white/10 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-white/20 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#D7FF40] bg-[#D7FF40] px-3.5 py-2 text-xs font-extrabold text-[#14121E] hover:brightness-95 transition"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink ? 'Invite Link Copied' : 'Copy Team Invite Link'}
            </button>
            {isFirebaseAuthenticated && onForceRefresh && (
              <button
                type="button"
                disabled={refreshingSync}
                onClick={() => void handleForceRefreshClick()}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-white/25 bg-white/10 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-white/20 transition disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingSync ? 'animate-spin' : ''}`} />
                {refreshingSync ? 'Syncing...' : 'Force Sync'}
              </button>
            )}
            <button
              type="button"
              disabled={lockingPanel}
              onClick={() => void handleLockPanelClick()}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#FBBF24] bg-[#FEF3C7] px-3.5 py-2 text-xs font-extrabold text-[#14121E] hover:brightness-95 transition disabled:opacity-60"
            >
              <Lock className="w-3.5 h-3.5" />
              {lockingPanel ? 'Locking...' : 'Lock Admin Panel'}
            </button>
            <button
              type="button"
              onClick={() => void onLockAndSignOut()}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-white/25 bg-white/10 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#E11D48] hover:border-[#E11D48] transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Live Sync & Access Health Strip */}
        <div className="mt-4 pt-4 border-t border-white/15 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-white/15 bg-white/5 px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/60">
              Sync Engine
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs font-extrabold text-[#D7FF40]">
              {isOnline ? <Wifi className="w-3.5 h-3.5 shrink-0" /> : <WifiOff className="w-3.5 h-3.5 shrink-0 text-[#FBBF24]" />}
              <span className="truncate">{syncBadgeLabel}</span>
            </div>
          </div>

          <div className="rounded-xl border border-white/15 bg-white/5 px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/60">
              Active Workspace
            </div>
            <div className="mt-0.5 text-xs font-extrabold text-white truncate">
              {ownerId === DESI_MUCHADS_SHARED_WORKSPACE_ID
                ? `${agencyName} HQ (Shared)`
                : ownerId === 'local_workspace'
                  ? 'Local Browser'
                  : 'Personal Cloud Workspace'}
            </div>
          </div>

          <div className="rounded-xl border border-white/15 bg-white/5 px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/60">
              Team Access Roster
            </div>
            <div className="mt-0.5 text-xs font-extrabold text-white">
              {roleCounts.active} Active · {roleCounts.invited} Invited · {roleCounts.revoked} Revoked
            </div>
          </div>

          <div className="rounded-xl border border-white/15 bg-white/5 px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/60">
              Last Server Sync
            </div>
            <div className="mt-0.5 text-xs font-extrabold text-white">
              {isFirebaseAuthenticated && lastSyncedAt
                ? formatRelativeActivityTime(lastSyncedAt)
                : isFirebaseAuthenticated
                  ? 'Live Listener Ready'
                  : 'Connect Cloud to Sync'}
            </div>
          </div>
        </div>
      </div>

      {/* Firebase Direct Sync Banner for Admin Session */}
      {!isFirebaseAuthenticated ? (
        <div className="rounded-2xl border-2 border-[#14121E] bg-[#FEF3C7] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[4px_4px_0_#14121E]">
          <div className="flex items-start gap-2.5">
            <Cloud className="w-5 h-5 text-[#92400E] shrink-0 mt-0.5" />
            <div>
              <div className="font-display text-sm font-extrabold text-[#14121E]">
                Connect Firebase to Push Permissions &amp; ERP Records Live Across All Devices
              </div>
              <p className="text-xs text-[#78350F] mt-0.5">
                Any role change, section toggle, or revocation saved while signed into Firebase updates every teammate&apos;s Mobile &amp; PC dashboard instantly without page reload.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onConnectFirebase()}
            className="studio-btn-primary px-4 py-2 text-xs shrink-0"
          >
            <Cloud className="w-3.5 h-3.5" />
            Connect Firebase Cloud
          </button>
        </div>
      ) : localPendingCount > 0 ? (
        <div className="rounded-2xl border-2 border-[#14121E] bg-[#CCFBF1] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs font-bold text-[#0F766E]">
            {localPendingCount} local record(s) ready to push directly into Firebase Firestore ({firebaseEmail}).
          </div>
          <button
            type="button"
            disabled={syncingLocal}
            onClick={() => void onSyncLocalToCloud()}
            className="studio-btn-primary px-4 py-2 text-xs shrink-0"
          >
            <Cloud className="w-3.5 h-3.5" />
            {syncingLocal ? 'Syncing...' : 'Sync Now to Firebase'}
          </button>
        </div>
      ) : null}

      {/* Admin Panel Sub-Navigation: Access & Sync | Automations | Employee Database (PDF) | Follow-Up Alerts */}
      <div className="studio-card-sm p-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAdminTab('access')}
            className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-3.5 py-2 text-xs font-extrabold transition ${
              adminTab === 'access'
                ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40] shadow-[2px_2px_0_#14121E]'
                : 'border-transparent bg-transparent text-[#14121E] hover:bg-[#F5F2EB]'
            }`}
          >
            {canEditAccess ? <Shield className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            Access &amp; Live Sync ({workspaceRoles.length})
            {!canEditAccess && (
              <span className="rounded bg-[#FEF3C7] border border-[#14121E] px-1.5 py-0.5 text-[9px] font-extrabold text-[#92400E]">
                OWNER ONLY
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setAdminTab('automations')}
            className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-3.5 py-2 text-xs font-extrabold transition ${
              adminTab === 'automations'
                ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40] shadow-[2px_2px_0_#14121E]'
                : 'border-transparent bg-transparent text-[#14121E] hover:bg-[#F5F2EB]'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            Automations (8)
          </button>
          <button
            type="button"
            onClick={() => setAdminTab('employees')}
            className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-3.5 py-2 text-xs font-extrabold transition ${
              adminTab === 'employees'
                ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40] shadow-[2px_2px_0_#14121E]'
                : 'border-transparent bg-transparent text-[#14121E] hover:bg-[#F5F2EB]'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            Employee Database ({employeeProfiles.length})
          </button>
          <button
            type="button"
            onClick={() => setAdminTab('reminders')}
            className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-3.5 py-2 text-xs font-extrabold transition ${
              adminTab === 'reminders'
                ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40] shadow-[2px_2px_0_#14121E]'
                : 'border-transparent bg-transparent text-[#14121E] hover:bg-[#F5F2EB]'
            }`}
          >
            <BellRing className="w-3.5 h-3.5" />
            Follow-Up Alerts
            {(adminAlertSummary.urgentCount > 0 || adminAlertSummary.activeCount > 0) && (
              <span
                className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-extrabold ${
                  adminAlertSummary.urgentCount > 0
                    ? 'bg-[#E11D48] text-white'
                    : 'bg-[#D7FF40] text-[#14121E] border border-[#14121E]'
                }`}
              >
                {adminAlertSummary.urgentCount > 0
                  ? `${adminAlertSummary.urgentCount} DUE`
                  : adminAlertSummary.activeCount}
              </span>
            )}
          </button>
        </div>

        <span className="text-[11px] font-bold text-[#5B586B] px-2">
          {adminTab === 'automations'
            ? 'All 8 live automation workflows (1–5 + 6, 7, 10), batch runners & Owner Digest'
            : adminTab === 'employees'
              ? 'Private personal info & PDF vault (Admin-only) + shared Sales Performance Data'
              : adminTab === 'reminders'
                ? 'Timed calling reminders with client remarks for Owners & Admins'
                : canEditAccess
                  ? 'Owner-only live Firebase RBAC & server security controls'
                  : 'Read-only view — only the Owner can edit Admin Access'}
        </span>
      </div>

      {adminTab === 'automations' && automationConfig && onUpdateAutomationConfig && (
        <AutomationsCenterPanel
          config={automationConfig}
          onUpdateConfig={onUpdateAutomationConfig}
          currency={currency}
          agencyName={agencyName}
          canEditAutomations
          clients={clients}
          deals={deals}
          invoices={invoices}
          recurringExpenses={recurringExpenses}
          leadContacts={leadContacts}
          followUpReminders={followUpReminders}
          salesPerformance={salesPerformance}
          tasks={tasks}
          campaigns={campaigns}
          tickets={tickets}
          leaveRequests={leaveRequests}
          repPool={repPool}
          lastBackupIso={lastBackupIso}
          automationLogs={automationLogs}
          onRunMonthlyRetainers={onRunMonthlyRetainers ?? (async () => 0)}
          onRunOverdueInvoiceReminders={onRunOverdueInvoiceReminders ?? (async () => 0)}
          onRunDueRecurringExpenses={onRunDueRecurringExpenses ?? (async () => 0)}
          onRunAllDueAutomations={onRunAllDueAutomations ?? (async () => undefined)}
          onCreateReminderForDeal={onCreateReminderForDeal}
          onCreateReminderForAlert={onCreateReminderForAlert}
          onCreateScopeCreepQuote={onCreateScopeCreepQuote}
          onNudgeStuckDeliverable={onNudgeStuckDeliverable}
          onCreateCampaignOptTask={onCreateCampaignOptTask}
          onRunUntouchedLeadReassign={onRunUntouchedLeadReassign}
          onExportBackupNow={onExportBackupNow}
          onNotify={onNotify}
        />
      )}

      {adminTab === 'employees' && (
        <EmployeeDatabasePanel
          ownerId={ownerId}
          currency={currency}
          employeeProfiles={employeeProfiles}
          salesPerformance={salesPerformance}
          leadContacts={leadContacts}
          readOnly={!canEditAccess}
          onCreateEmployeeProfile={onCreateEmployeeProfile}
          onUpdateEmployeeProfile={onUpdateEmployeeProfile}
          onDeleteEmployeeProfile={onDeleteEmployeeProfile}
          onFetchEmployeePdf={onFetchEmployeePdf}
          onCreateSalesPerformance={onCreateSalesPerformance}
          onUpdateSalesPerformance={onUpdateSalesPerformance}
          onDeleteSalesPerformance={onDeleteSalesPerformance}
          onNotify={onNotify}
        />
      )}

      {adminTab === 'reminders' && (
        <FollowUpRemindersPanel
          ownerId={ownerId}
          agencyName={agencyName}
          currentUserName={currentUserName}
          reminders={followUpReminders}
          leadContacts={leadContacts}
          clients={clients}
          automationConfig={automationConfig}
          onLogCallClick={onLogCallClick}
          adminMode
          onCreateReminder={onCreateFollowUpReminder}
          onUpdateReminder={onUpdateFollowUpReminder}
          onDeleteReminder={onDeleteFollowUpReminder}
          onNotify={onNotify}
        />
      )}

      {/* Section 1: Grant User Email & Section-Level Access */}
      {adminTab === 'access' && (
      <div className="space-y-6">
        {!canEditAccess && (
          <div
            role="status"
            className="rounded-2xl border-2 border-[#14121E] bg-[#FEF3C7] p-4 flex items-start gap-3 shadow-[4px_4px_0_#14121E]"
          >
            <Lock className="w-5 h-5 text-[#92400E] shrink-0 mt-0.5" />
            <div>
              <div className="font-display text-sm font-extrabold text-[#14121E]">
                Owner-Only Access Control Lock
              </div>
              <p className="text-xs text-[#78350F] mt-0.5">
                Only the <strong>Owner</strong> role can edit Admin Access, invite new users, change roles, modify allowed sections, or revoke permissions. You can review the team directory below in read-only mode.
              </p>
            </div>
          </div>
        )}
      <div className="studio-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#6D28D9]">
              <Users className="w-3.5 h-3.5" />
              Live Granular Team Access Matrix
            </div>
            <h2 className="font-display text-xl font-extrabold text-[#14121E]">
              Assign Team &amp; Client Emails with Instant Live Sync
            </h2>
            <p className="text-xs text-[#5B586B] mt-0.5">
              Works seamlessly with both Google Sign-In and Email/Password Sign-In on Mobile &amp; PC. Edits take effect immediately on the user&apos;s screen.
            </p>
          </div>
          <span className="text-xs font-bold text-[#5B586B] shrink-0">
            {workspaceRoles.length} authorized email{workspaceRoles.length === 1 ? '' : 's'}
          </span>
        </div>

        {!isFirebaseAuthenticated && (
          <div className="rounded-xl border-2 border-[#14121E] bg-[#FEF3C7] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs font-bold text-[#92400E]">
            <span>
              <strong>Local Session Only:</strong> Sign in with Google or Email first so team/co-owner invites save to Firebase Cloud and work across their Mobile &amp; PC devices.
            </span>
            <button
              type="button"
              onClick={() => void onConnectFirebase?.()}
              className="studio-btn-primary px-3.5 py-1.5 text-xs shrink-0 justify-center"
            >
              Connect Firebase
            </button>
          </div>
        )}

        {canEditAccess && (
        <form
          onSubmit={handleGrantUser}
          className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-4"
          noValidate
        >
          {formError && (
            <div
              role="alert"
              className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] p-3 text-xs font-bold text-[#9F1239] flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-4">
              <label htmlFor="admin-user-name" className="block text-xs font-bold text-[#14121E] mb-1">
                Team Member / Client Name *
              </label>
              <input
                id="admin-user-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Rohan Verma"
                className="studio-input"
              />
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="admin-user-email" className="block text-xs font-bold text-[#14121E] mb-1">
                Login Email (Google or Email Sign-In) *
              </label>
              <input
                id="admin-user-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="rohan@desimuchads.com"
                className="studio-input"
              />
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="admin-user-role" className="block text-xs font-bold text-[#14121E] mb-1">
                Base Role Preset
              </label>
              <select
                id="admin-user-role"
                value={role}
                onChange={(e) => handleRolePresetChange(e.target.value as WorkspaceRoleType)}
                className="studio-input"
              >
                {WORKSPACE_ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Section Checkboxes */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                Allowed Sections ({selectedSections.length} / {ALL_ASSIGNABLE_SECTIONS.length})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedSections(ALL_ASSIGNABLE_SECTIONS.map((s) => s.id))}
                  className="text-[11px] font-extrabold text-[#6D28D9] hover:underline"
                >
                  Select All
                </button>
                <span className="text-[#5B586B]">·</span>
                <button
                  type="button"
                  onClick={() => setSelectedSections(getDefaultSectionsForRole(role))}
                  className="text-[11px] font-extrabold text-[#14121E] hover:underline"
                >
                  Reset to Role Default
                </button>
                <span className="text-[#5B586B]">·</span>
                <button
                  type="button"
                  onClick={() => setSelectedSections(['portal'])}
                  className="text-[11px] font-extrabold text-[#5B586B] hover:underline"
                >
                  Client Portal Only
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {ALL_ASSIGNABLE_SECTIONS.map((sec) => {
                const checked = selectedSections.includes(sec.id);
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => toggleNewUserSection(sec.id)}
                    aria-pressed={checked}
                    className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-left text-xs font-bold transition ${
                      checked
                        ? 'border-[#14121E] bg-[#D7FF40] text-[#14121E] shadow-[2px_2px_0_#14121E]'
                        : 'border-[#14121E]/25 bg-white text-[#5B586B] hover:border-[#14121E]'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 shrink-0 text-[#14121E]" />
                    ) : (
                      <Square className="w-4 h-4 shrink-0 text-[#5B586B]" />
                    )}
                    <span className="truncate">{sec.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Client Brand Scope (especially for Client Viewer) */}
          {clients.length > 0 && (role === 'client_viewer' || selectedClientIds.length > 0) && (
            <div className="space-y-2 rounded-xl border-2 border-[#14121E]/20 bg-[#F5F2EB] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                  <Building2 className="w-3.5 h-3.5 text-[#6D28D9]" />
                  Assigned Client Brands ({selectedClientIds.length})
                </span>
                <span className="text-[11px] text-[#5B586B]">
                  {role === 'client_viewer'
                    ? 'Restricts Client Portal to these brand(s)'
                    : 'Optional brand focus'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {clients.map((cli) => {
                  const picked = selectedClientIds.includes(cli.id);
                  return (
                    <button
                      key={cli.id}
                      type="button"
                      onClick={() => toggleNewUserClient(cli.id)}
                      aria-pressed={picked}
                      className={`rounded-lg border-2 px-2.5 py-1 text-xs font-bold transition ${
                        picked
                          ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                          : 'border-[#14121E]/25 bg-white text-[#14121E] hover:border-[#14121E]'
                      }`}
                    >
                      {cli.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button type="submit" className="studio-btn-primary px-5 py-2.5 text-xs">
              <UserPlus className="w-4 h-4" />
              Grant Live Access
            </button>
          </div>
        </form>
        )}

        {/* Filter & Search Bar for Authorized Team Members */}
        {workspaceRoles.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-[#5B586B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search teammates by name, email, or role..."
                aria-label="Search authorized team members"
                className="studio-input !pl-9 !py-2 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'active', 'invited', 'revoked'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg border-2 border-[#14121E] px-2.5 py-1 text-[11px] font-extrabold capitalize transition ${
                    statusFilter === st
                      ? 'bg-[#14121E] text-[#D7FF40]'
                      : 'bg-white text-[#14121E] hover:bg-[#F5F2EB]'
                  }`}
                >
                  {st}
                  {st === 'all'
                    ? ` (${roleCounts.total})`
                    : st === 'active'
                      ? ` (${roleCounts.active})`
                      : st === 'invited'
                        ? ` (${roleCounts.invited})`
                        : ` (${roleCounts.revoked})`}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Authorized Team Members & Live Section Editor */}
        {filteredMembers.length > 0 ? (
          <div className="space-y-3">
            {filteredMembers.map((member) => {
              const memberSections =
                member.allowedSections && member.allowedSections.length > 0
                  ? member.allowedSections
                  : getDefaultSectionsForRole(member.role);
              const isExpanded = expandedUserId === member.id;
              const isConfirmingDelete = confirmDeleteId === member.id;
              const roleLabel =
                WORKSPACE_ROLES.find((r) => r.value === member.role)?.label ?? member.role;
              const inviteMsg = buildTeamInviteMessage({
                memberName: member.name,
                memberEmail: member.email,
                agencyName,
                roleLabel,
                sectionCount: memberSections.length,
                inviteUrl,
              });
              const gmailUrl = buildGmailComposeUrl(
                member.email,
                `Your ${agencyName} Live Workspace Access`,
                inviteMsg,
              );
              const whatsAppUrl = buildWhatsAppInviteUrl(inviteMsg);

              return (
                <div
                  key={member.id}
                  className="rounded-2xl border-2 border-[#14121E] bg-white overflow-hidden"
                >
                  <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-extrabold text-[#14121E]">
                          {member.name}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded border border-[#14121E] ${
                            member.status === 'active'
                              ? 'bg-[#CCFBF1] text-[#0F766E]'
                              : member.status === 'invited'
                                ? 'bg-[#FEF3C7] text-[#92400E]'
                                : 'bg-[#FFE4E6] text-[#9F1239]'
                          }`}
                        >
                          {member.status}
                        </span>
                        <span className="text-[11px] font-bold text-[#6D28D9]">
                          {memberSections.length} sections
                        </span>
                        {member.assignedClientIds.length > 0 && (
                          <span className="text-[11px] font-bold text-[#0F766E]">
                            · {member.assignedClientIds.length} brand
                            {member.assignedClientIds.length === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-[#5B586B] truncate mt-0.5">
                        {member.email} · {roleLabel}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canEditAccess && (
                        <button
                          type="button"
                          onClick={() => setExpandedUserId(isExpanded ? null : member.id)}
                          className={`rounded-xl border-2 border-[#14121E] px-3 py-1.5 text-xs font-extrabold transition ${
                            isExpanded
                              ? 'bg-[#14121E] text-[#D7FF40]'
                              : 'bg-[#F5F2EB] text-[#14121E] hover:bg-[#D7FF40]'
                          }`}
                        >
                          {isExpanded ? 'Hide Access' : 'Edit Access'}
                        </button>
                      )}

                      {canEditAccess ? (
                        <select
                          aria-label={`Role for ${member.name}`}
                          value={member.role}
                          onChange={(e) => {
                            const nextRole = e.target.value as WorkspaceRoleType;
                            onUpdateRole(member.id, {
                              role: nextRole,
                              allowedSections: getDefaultSectionsForRole(nextRole),
                            });
                          }}
                          className="studio-input !w-auto !py-1.5 !px-2.5 text-xs font-bold"
                        >
                          {WORKSPACE_ROLES.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="rounded-lg border-2 border-[#14121E] bg-[#F5F2EB] px-2.5 py-1 text-xs font-extrabold text-[#14121E]">
                          {roleLabel}
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleCopyMemberInvite(member, inviteMsg)}
                        className="studio-btn-outline px-2.5 py-1.5 text-xs"
                        title="Copy personalized invite message & link"
                      >
                        {copiedMemberId === member.id ? (
                          <Check className="w-3.5 h-3.5 text-[#0F766E]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedMemberId === member.id ? 'Copied' : 'Copy Invite'}
                      </button>

                      <a
                        href={whatsAppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="studio-btn-outline px-2.5 py-1.5 text-xs"
                        title="Share invite via WhatsApp"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-[#0F766E]" />
                        WhatsApp
                      </a>

                      <a
                        href={gmailUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="studio-btn-outline px-2.5 py-1.5 text-xs"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Email
                      </a>

                      {canEditAccess && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateRole(member.id, {
                              status: member.status === 'revoked' ? 'active' : 'revoked',
                            })
                          }
                          className={`rounded-xl border-2 border-[#14121E] px-2.5 py-1.5 text-xs font-extrabold transition ${
                            member.status === 'revoked'
                              ? 'bg-[#CCFBF1] text-[#0F766E] hover:brightness-95'
                              : 'bg-white text-[#9F1239] hover:bg-[#FFE4E6]'
                          }`}
                        >
                          {member.status === 'revoked' ? 'Reactivate' : 'Revoke'}
                        </button>
                      )}

                      {canEditAccess && (
                        isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] px-2 py-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteRole(member.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-lg border border-[#14121E] bg-[#E11D48] px-2 py-0.5 text-[11px] font-extrabold text-white"
                            >
                              Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-[#14121E] bg-white px-2 py-0.5 text-[11px] font-bold text-[#14121E]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(member.id)}
                            aria-label={`Remove ${member.name}`}
                            className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E] hover:bg-[#FFE4E6] hover:text-[#9F1239]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  {isExpanded && canEditAccess && (
                    <div className="border-t-2 border-[#14121E] bg-[#FAF7F0] p-4 space-y-4">
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#5B586B]">
                            Live Sections Visible to {member.email}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateRole(member.id, {
                                  allowedSections: ALL_ASSIGNABLE_SECTIONS.map((s) => s.id),
                                })
                              }
                              className="text-[11px] font-extrabold text-[#6D28D9] hover:underline"
                            >
                              All Sections
                            </button>
                            <span className="text-[#5B586B]">·</span>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateRole(member.id, {
                                  allowedSections: getDefaultSectionsForRole(member.role),
                                })
                              }
                              className="text-[11px] font-extrabold text-[#14121E] hover:underline"
                            >
                              Role Default
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                          {ALL_ASSIGNABLE_SECTIONS.map((sec) => {
                            const enabled = memberSections.includes(sec.id);
                            return (
                              <button
                                key={sec.id}
                                type="button"
                                onClick={() => toggleExistingUserSection(member, sec.id)}
                                aria-pressed={enabled}
                                className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-left text-xs font-bold transition ${
                                  enabled
                                    ? 'border-[#14121E] bg-[#D7FF40] text-[#14121E]'
                                    : 'border-[#14121E]/20 bg-white text-[#5B586B] hover:border-[#14121E]'
                                }`}
                              >
                                {enabled ? (
                                  <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <Square className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span className="truncate">{sec.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {clients.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-[#14121E]/15">
                          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#5B586B]">
                            Assigned Client Brands ({member.assignedClientIds.length}) — locks Client Portal view for Client Viewers
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {clients.map((cli) => {
                              const picked = member.assignedClientIds.includes(cli.id);
                              return (
                                <button
                                  key={cli.id}
                                  type="button"
                                  onClick={() => toggleExistingUserClient(member, cli.id)}
                                  aria-pressed={picked}
                                  className={`rounded-lg border-2 px-2.5 py-1 text-xs font-bold transition ${
                                    picked
                                      ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                                      : 'border-[#14121E]/25 bg-white text-[#14121E] hover:border-[#14121E]'
                                  }`}
                                >
                                  {cli.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : workspaceRoles.length > 0 ? (
          <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#F5F2EB]/60 p-5 text-center text-xs text-[#5B586B]">
            No team members match your search or status filter.
          </div>
        ) : (
          <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#F5F2EB]/60 p-5 text-center text-xs text-[#5B586B]">
            {canEditAccess
              ? 'No team emails configured yet. Add your first team member above and choose their exact allowed sections.'
              : 'No team emails configured yet. Only the Workspace Owner can invite team members and edit Admin Access.'}
          </div>
        )}
      </div>

      {/* Section 2: Rate Limiting, Breach Defense & Live Audit Log */}
      <div className="studio-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0D9488]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Rate Limiting &amp; Data-Breach Defense
            </div>
            <h2 className="font-display text-xl font-extrabold text-[#14121E]">
              Server Authentication Shield &amp; Audit Trail
            </h2>
          </div>

          {adminSession && canEditAccess && !isFirebaseOwnerMode && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={auditLoading}
                onClick={() => void fetchAudit()}
                className="studio-btn-outline px-3 py-1.5 text-xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${auditLoading ? 'animate-spin' : ''}`} />
                Refresh Audit
              </button>
              <button
                type="button"
                disabled={revokingAll}
                onClick={() => void handleTriggerRevokeAll()}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] px-3 py-1.5 text-xs font-extrabold text-[#9F1239] hover:bg-[#E11D48] hover:text-white transition"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                {revokingAll ? 'Revoking...' : 'Revoke All Admin Sessions'}
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="studio-card-sm p-3.5 bg-white">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
              Password Protection
            </div>
            <div className="font-display text-sm font-extrabold text-[#14121E] mt-1">
              Scrypt + Timing-Safe
            </div>
            <div className="text-[11px] text-[#0D9488] font-bold mt-0.5">
              {auditData?.configuredViaEnv
                ? 'Locked via Server Env Var'
                : 'Server-hashed one-time claim'}
            </div>
          </div>

          <div className="studio-card-sm p-3.5 bg-white">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
              Brute-Force Shield
            </div>
            <div className="font-display text-sm font-extrabold text-[#14121E] mt-1">
              {auditData?.rateLimitPolicy.maxLoginAttempts ?? 5} tries /{' '}
              {auditData?.rateLimitPolicy.lockoutMinutes ?? 15}m lock
            </div>
            <div className="text-[11px] text-[#5B586B] mt-0.5">
              Active lockouts: {auditData?.activeLockouts ?? 0}
            </div>
          </div>

          <div className="studio-card-sm p-3.5 bg-white">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
              API Rate Limit
            </div>
            <div className="font-display text-sm font-extrabold text-[#14121E] mt-1">
              {auditData?.rateLimitPolicy.apiRequestsPerMinute ?? 80} req / min
            </div>
            <div className="text-[11px] text-[#5B586B] mt-0.5">
              Enforced on all /api/* routes
            </div>
          </div>

          <div className="studio-card-sm p-3.5 bg-white">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
              Session Storage
            </div>
            <div className="font-display text-sm font-extrabold text-[#14121E] mt-1">
              In-Memory HMAC Token
            </div>
            <div className="text-[11px] text-[#0D9488] font-bold mt-0.5">
              Zero token exposure in localStorage
            </div>
          </div>
        </div>

        {/* Change Admin Panel Password Card (Owner Only) */}
        {canEditAccess && (
          <div className="rounded-2xl border-2 border-[#14121E] bg-[#F5F2EB] p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#6D28D9]">
                  <KeyRound className="w-3.5 h-3.5" />
                  Admin Panel Password Management
                </div>
                <h3 className="font-display text-base font-extrabold text-[#14121E]">
                  Change Admin Panel Password
                </h3>
              </div>
              {!auditData?.configuredViaEnv && (
                <button
                  type="button"
                  onClick={() => setShowChangePasswords((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition"
                >
                  {showChangePasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {showChangePasswords ? 'Hide Passwords' : 'Show Passwords'}
                </button>
              )}
            </div>

            {isFirebaseOwnerMode ? (
              <div className="rounded-xl border-2 border-[#14121E] bg-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#5B586B]">
                <div>
                  Unlocked via verified Firebase Owner ({firebaseEmail || adminSession.username}).
                  To inspect server authentication logs or rotate the Admin Panel password, lock
                  and sign in with the Admin ID &amp; password.
                </div>
                <button
                  type="button"
                  onClick={() => void handleLockPanelClick()}
                  className="studio-btn-outline px-3 py-1.5 text-xs shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Use Admin Password
                </button>
              </div>
            ) : auditData?.configuredViaEnv ? (
              <div className="rounded-xl border-2 border-[#14121E] bg-white px-3.5 py-3 text-xs text-[#5B586B]">
                The Admin Panel password is controlled by the server{' '}
                <code className="font-mono font-bold text-[#14121E]">ADMIN_PASSWORD</code> secret.
                To set or change it, open <strong>Settings → Secrets</strong>, update{' '}
                <code className="font-mono font-bold text-[#14121E]">ADMIN_PASSWORD</code>, and
                refresh the app.
              </div>
            ) : (
              <form onSubmit={handleChangeAdminPassword} className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="admin-current-password"
                      className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-1"
                    >
                      Current Password
                    </label>
                    <input
                      id="admin-current-password"
                      type={showChangePasswords ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={currentAdminPassword}
                      onChange={(e) => setCurrentAdminPassword(e.target.value)}
                      placeholder="Current Admin password"
                      className="w-full rounded-xl border-2 border-[#14121E] bg-white px-3 py-2 text-xs font-bold text-[#14121E]"
                      required
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="admin-new-password"
                      className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-1"
                    >
                      New Password (min 8 chars)
                    </label>
                    <input
                      id="admin-new-password"
                      type={showChangePasswords ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={newAdminPassword}
                      onChange={(e) => setNewAdminPassword(e.target.value)}
                      placeholder="New strong password"
                      className="w-full rounded-xl border-2 border-[#14121E] bg-white px-3 py-2 text-xs font-bold text-[#14121E]"
                      required
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="admin-confirm-new-password"
                      className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-1"
                    >
                      Confirm New Password
                    </label>
                    <input
                      id="admin-confirm-new-password"
                      type={showChangePasswords ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmNewAdminPassword}
                      onChange={(e) => setConfirmNewAdminPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full rounded-xl border-2 border-[#14121E] bg-white px-3 py-2 text-xs font-bold text-[#14121E]"
                      required
                    />
                  </div>
                </div>

                {changePasswordError && (
                  <div
                    role="alert"
                    className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] px-3 py-2 text-xs font-bold text-[#9F1239]"
                  >
                    {changePasswordError}
                  </div>
                )}

                {changePasswordSuccess && (
                  <div className="rounded-xl border-2 border-[#0F766E] bg-[#CCFBF1] px-3 py-2 text-xs font-bold text-[#0F766E]">
                    {changePasswordSuccess}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[#5B586B]">
                    Updating the password automatically invalidates older Admin Panel sessions.
                  </span>
                  <button
                    type="submit"
                    disabled={changingPassword}
                    className="studio-btn-primary px-4 py-2 text-xs disabled:opacity-60"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {changingPassword ? 'Updating...' : 'Update Admin Password'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {auditData && auditData.events.length > 0 && (
          <div className="rounded-xl border-2 border-[#14121E] overflow-hidden bg-white">
            <div className="px-4 py-2.5 bg-[#F5F2EB] border-b-2 border-[#14121E] text-xs font-extrabold uppercase tracking-wider text-[#14121E] flex items-center gap-2">
              <Lock className="w-3.5 h-3.5" />
              Recent Authentication &amp; Rate-Limit Events
            </div>
            <div className="divide-y divide-[#14121E]/10 max-h-64 overflow-y-auto">
              {auditData.events.map((ev) => (
                <div
                  key={ev.id}
                  className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`font-mono text-[10px] font-extrabold px-2 py-0.5 rounded border border-[#14121E] ${
                        ev.event.includes('FAILED') || ev.event.includes('LOCKOUT')
                          ? 'bg-[#FFE4E6] text-[#9F1239]'
                          : 'bg-[#CCFBF1] text-[#0F766E]'
                      }`}
                    >
                      {ev.event}
                    </span>
                    <span className="font-bold text-[#14121E]">{ev.actor}</span>
                    <span className="text-[#5B586B]">{ev.detail}</span>
                  </div>
                  <div className="font-mono text-[11px] text-[#5B586B] shrink-0">
                    {ev.ipMasked} · {new Date(ev.timestamp).toLocaleTimeString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      </div>
      )}
    </div>
  );
}
