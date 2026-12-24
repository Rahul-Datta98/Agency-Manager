import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  Calculator,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  Check,
  ClipboardList,
  ContactRound,
  Download,
  FolderLock,
  Link2,
  Mail,
  Pencil,
  Plus,
  Shield,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { RecruitmentPipelinePanel } from './RecruitmentPipelinePanel';
import { FreelancerDirectoryPanel } from './FreelancerDirectoryPanel';
import { OnboardingChecklistsPanel } from './OnboardingChecklistsPanel';
import { ShiftRosterPanel } from './ShiftRosterPanel';
import { DigitalBusinessCardModal } from './DigitalBusinessCardModal';
import type {
  AttendanceLog,
  Client,
  CurrencyCode,
  Department,
  EmployeePdfDocument,
  EmployeeProfile,
  LeadContact,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
  RecruitmentCandidate,
  SalesPerformanceRecord,
  TeamMember,
  TeamMemberStatus,
  TimeEntry,
  VaultFile,
  WorkspaceRole,
  WorkspaceRoleType,
} from '../types/erp';
import { DEPARTMENTS, LEAVE_TYPES, WORKSPACE_ROLES } from '../types/erp';
import {
  buildGmailComposeUrl,
  buildTeamInviteUrl,
  computeAvailableTeamCapacity,
  formatCurrency,
  isValidEmailAddress,
  normalizeEmail,
} from '../utils/erpCalculations';
import {
  buildMonthlyPayrollCsv,
  computeLeaveQuotasForEmployee,
  computeMonthlyPayrollSummary,
} from '../utils/hrPayroll';
import {
  calculateInclusiveLeaveDays,
  filterLeaveRequestsForEmployee,
  findEmployeeMatchingMember,
} from '../utils/hrEmployeeUtils';
import { Modal } from './Modal';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { EmployeeSelfPortalView } from './EmployeeSelfPortalView';
import { FileVaultPanel } from './FileVaultPanel';
import { StaffScorecardPanel } from './StaffScorecardPanel';

interface HrTimeOffViewProps {
  ownerId: string;
  agencyName: string;
  canManageTeam?: boolean;
  viewerEmail?: string | null;
  viewerName?: string;
  employeeProfiles?: EmployeeProfile[];
  salesPerformance?: SalesPerformanceRecord[];
  leadContacts?: LeadContact[];
  onFetchEmployeePdf?: (empId: string) => Promise<EmployeePdfDocument | null>;
  onOpenAdminPanel?: () => void;
  onBack?: () => void;
  onNotify?: (msg: string) => void;
  teamMembers: TeamMember[];
  leaveRequests: LeaveRequest[];
  clients: Client[];
  workspaceRoles: WorkspaceRole[];
  activeRole: WorkspaceRoleType;
  currency: CurrencyCode;
  onChangeActiveRole: (role: WorkspaceRoleType) => void;
  onAddTeamMember: (input: Omit<TeamMember, 'id' | 'ownerId'>) => void;
  onUpdateTeamMember?: (
    id: string,
    patch: Partial<Omit<TeamMember, 'id' | 'ownerId'>>,
  ) => void;
  onDeleteTeamMember?: (id: string) => Promise<void> | void;
  onAddLeaveRequest: (input: Omit<LeaveRequest, 'id' | 'ownerId'>) => void;
  onUpdateLeaveStatus: (id: string, status: LeaveStatus) => void;
  onDeleteLeaveRequest: (id: string) => void;
  onCreateWorkspaceRole: (input: Omit<WorkspaceRole, 'id' | 'ownerId'>) => void;
  onUpdateWorkspaceRole: (id: string, patch: Partial<WorkspaceRole>) => void;
  onDeleteWorkspaceRole: (id: string) => void;
  timeEntries?: TimeEntry[];
  attendanceLogs?: AttendanceLog[];
  vaultFiles?: VaultFile[];
  onCreateVaultFile?: (file: VaultFile) => Promise<void>;
  onDeleteVaultFile?: (id: string) => Promise<void>;
  recruitmentCandidates?: RecruitmentCandidate[];
  onCreateRecruitmentCandidate?: (candidate: RecruitmentCandidate) => Promise<void>;
  onUpdateRecruitmentCandidate?: (id: string, patch: Partial<RecruitmentCandidate>) => Promise<void>;
  onDeleteRecruitmentCandidate?: (id: string) => Promise<void>;
  tasks?: import('../types/erp').DeliverableTask[];
  followUpReminders?: import('../types/erp').FollowUpReminder[];
}

const LEAVE_BADGE: Record<LeaveStatus, string> = {
  pending: 'bg-[#FEF3C7] text-[#92400E] border-[#14121E]',
  approved: 'bg-[#CCFBF1] text-[#0F766E] border-[#14121E]',
  refused: 'bg-[#FFE4E6] text-[#9F1239] border-[#14121E]',
};

const MEMBER_STATUS_BADGE: Record<TeamMemberStatus, string> = {
  active: 'bg-[#CCFBF1] text-[#0F766E] border-[#14121E]',
  contractor: 'bg-[#E0E7FF] text-[#3730A3] border-[#14121E]',
  away: 'bg-[#FEF3C7] text-[#92400E] border-[#14121E]',
};

export function HrTimeOffView({
  ownerId,
  agencyName,
  canManageTeam = true,
  viewerEmail = null,
  viewerName = '',
  employeeProfiles = [],
  salesPerformance = [],
  leadContacts = [],
  onFetchEmployeePdf,
  onOpenAdminPanel,
  onBack,
  onNotify,
  teamMembers,
  leaveRequests,
  clients,
  workspaceRoles,
  activeRole,
  currency,
  onChangeActiveRole,
  onAddTeamMember,
  onUpdateTeamMember,
  onDeleteTeamMember,
  onAddLeaveRequest,
  onUpdateLeaveStatus,
  onDeleteLeaveRequest,
  onCreateWorkspaceRole,
  onUpdateWorkspaceRole,
  onDeleteWorkspaceRole,
  timeEntries = [],
  attendanceLogs = [],
  vaultFiles = [],
  onCreateVaultFile,
  onDeleteVaultFile,
  recruitmentCandidates = [],
  onCreateRecruitmentCandidate,
  onUpdateRecruitmentCandidate,
  onDeleteRecruitmentCandidate,
  tasks = [],
  followUpReminders = [],
}: HrTimeOffViewProps) {
  const isAdminViewer = Boolean(canManageTeam && activeRole === 'owner');
  const hideFinancials = activeRole === 'creative_media';
  const [tab, setTab] = useState<
    | 'portal'
    | 'scorecard'
    | 'directory'
    | 'timeoff'
    | 'recruitment'
    | 'freelancers'
    | 'checklists'
    | 'roster'
    | 'payroll'
    | 'vault'
    | 'rbac'
  >('portal');
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [leaveStatusFilter, setLeaveStatusFilter] = useState<'ALL' | LeaveStatus>('ALL');
  const [payrollMonth, setPayrollMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [commissionPerLead, setCommissionPerLead] = useState(() =>
    currency === 'USD' ? 75 : 1500,
  );
  const [bonusByEmployeeKey, setBonusByEmployeeKey] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!isAdminViewer && (tab === 'directory' || tab === 'rbac' || tab === 'payroll')) {
      setTab('portal');
    } else if (hideFinancials && tab === 'payroll') {
      setTab('portal');
    }
  }, [isAdminViewer, hideFinancials, tab]);

  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState<WorkspaceRoleType>('creative_media');
  const [invClientIds, setInvClientIds] = useState<string[]>([]);

  const teamInviteUrl =
    typeof window !== 'undefined'
      ? buildTeamInviteUrl(window.location.origin, window.location.pathname, ownerId)
      : `?workspace=${encodeURIComponent(ownerId)}`;

  const handleCopyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(teamInviteUrl);
    } catch {
      // fallback if clipboard blocked
    }
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 2500);
  };

  const [mName, setMName] = useState('');
  const [mRole, setMRole] = useState('');
  const [mDept, setMDept] = useState<Department>('Creative');
  const [mWeekly, setMWeekly] = useState(40);
  const [mCost, setMCost] = useState(65);
  const [mBill, setMBill] = useState(185);
  const [mTarget, setMTarget] = useState(80);
  const [mStatus, setMStatus] = useState<TeamMemberStatus>('active');

  const [lMemberId, setLMemberId] = useState(teamMembers[0]?.id ?? '');
  const [lType, setLType] = useState<LeaveType>('Paid Time Off');
  const [lStart, setLStart] = useState('2026-12-22');
  const [lEnd, setLEnd] = useState('2026-12-24');
  const [lDays, setLDays] = useState(3);
  const [lNotes, setLNotes] = useState('');

  const capacity = useMemo(
    () => computeAvailableTeamCapacity(teamMembers, leaveRequests),
    [teamMembers, leaveRequests],
  );

  const departmentBreakdown = useMemo(() => {
    return DEPARTMENTS.map((dept) => {
      const members = teamMembers.filter((m) => m.department === dept);
      const weeklyHrs = members.reduce((s, m) => s + m.weeklyCapacityHours, 0);
      const avgMargin =
        members.length > 0
          ? Math.round(
              members.reduce(
                (s, m) =>
                  s +
                  (m.billableRate > 0
                    ? ((m.billableRate - m.hourlyCostRate) / m.billableRate) * 100
                    : 0),
                0,
              ) / members.length,
            )
          : 0;
      return { dept, count: members.length, weeklyHrs, avgMargin };
    }).filter((d) => d.count > 0);
  }, [teamMembers]);

  const visibleMembers = useMemo(
    () =>
      deptFilter === 'ALL'
        ? teamMembers
        : teamMembers.filter((m) => m.department === deptFilter),
    [teamMembers, deptFilter],
  );

  const matchedEmployee = useMemo(
    () =>
      findEmployeeMatchingMember({
        viewerEmail,
        viewerName,
        teamMembers,
        employeeProfiles,
      }),
    [viewerEmail, viewerName, teamMembers, employeeProfiles],
  );

  const leaveCandidates = useMemo(() => {
    const out: { id: string; name: string; label: string }[] = [];
    const seen = new Set<string>();
    for (const tm of teamMembers) {
      out.push({ id: tm.id, name: tm.name, label: `${tm.name} (${tm.department})` });
      seen.add(tm.name.trim().toLowerCase());
    }
    for (const ep of employeeProfiles) {
      if (ep.status === 'inactive') continue;
      if (seen.has(ep.fullName.trim().toLowerCase())) continue;
      out.push({ id: ep.id, name: ep.fullName, label: `${ep.fullName} (Staff DB)` });
    }
    return out;
  }, [teamMembers, employeeProfiles]);

  const visibleLeaves = useMemo(() => {
    const base = isAdminViewer
      ? leaveRequests
      : filterLeaveRequestsForEmployee(leaveRequests, {
          memberIds: [matchedEmployee.matchedProfile?.id, matchedEmployee.memberId],
          memberNames: [matchedEmployee.matchedProfile?.fullName, matchedEmployee.memberName, viewerName],
        });
    return leaveStatusFilter === 'ALL' ? base : base.filter((l) => l.status === leaveStatusFilter);
  }, [isAdminViewer, leaveRequests, leaveStatusFilter, matchedEmployee, viewerName]);

  const teamQuotaSummaries = useMemo(() => {
    const namesMap = new Map<string, { id?: string; name: string }>();
    for (const ep of employeeProfiles) {
      if (ep.status === 'inactive') continue;
      const key = ep.fullName.trim().toLowerCase();
      if (key) namesMap.set(key, { id: ep.id, name: ep.fullName });
    }
    for (const tm of teamMembers) {
      const key = tm.name.trim().toLowerCase();
      if (key && !namesMap.has(key)) namesMap.set(key, { id: tm.id, name: tm.name });
    }
    return Array.from(namesMap.values()).map((person) =>
      computeLeaveQuotasForEmployee({
        employeeId: person.id,
        employeeName: person.name,
        leaveRequests,
      }),
    );
  }, [employeeProfiles, teamMembers, leaveRequests]);

  const payrollSummary = useMemo(
    () =>
      computeMonthlyPayrollSummary({
        monthKey: payrollMonth,
        employeeProfiles,
        teamMembers,
        timeEntries,
        leaveRequests,
        salesPerformance,
        commissionPerWonLead: commissionPerLead,
        bonusByEmployeeKey,
      }),
    [
      payrollMonth,
      employeeProfiles,
      teamMembers,
      timeEntries,
      leaveRequests,
      salesPerformance,
      commissionPerLead,
      bonusByEmployeeKey,
    ],
  );

  const handleExportPayrollCsv = () => {
    const csv = buildMonthlyPayrollCsv(payrollSummary, currency);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `payroll-${payrollSummary.monthKey}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify?.(`Exported payroll-${payrollSummary.monthKey}.csv.`);
  };

  const openCreateMember = () => {
    setEditingMember(null);
    setMName('');
    setMRole('');
    setMDept('Creative');
    setMWeekly(40);
    setMCost(65);
    setMBill(185);
    setMTarget(80);
    setMStatus('active');
    setMemberModalOpen(true);
  };

  const openEditMember = (member: TeamMember) => {
    setEditingMember(member);
    setMName(member.name);
    setMRole(member.role);
    setMDept(member.department);
    setMWeekly(member.weeklyCapacityHours);
    setMCost(member.hourlyCostRate);
    setMBill(member.billableRate);
    setMTarget(member.targetUtilization);
    setMStatus(member.status);
    setMemberModalOpen(true);
  };

  const handleSaveMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mName.trim() || !mRole.trim()) return;
    const payload: Omit<TeamMember, 'id' | 'ownerId'> = {
      name: mName.trim(),
      role: mRole.trim(),
      department: mDept,
      weeklyCapacityHours: Math.max(0, Number(mWeekly) || 0),
      hourlyCostRate: Math.max(0, Number(mCost) || 0),
      billableRate: Math.max(0, Number(mBill) || 0),
      targetUtilization: Math.max(0, Math.min(100, Number(mTarget) || 75)),
      status: mStatus,
    };

    if (editingMember && onUpdateTeamMember) {
      onUpdateTeamMember(editingMember.id, payload);
    } else {
      onAddTeamMember(payload);
    }
    setMemberModalOpen(false);
  };

  const handleCreateLeave = (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = isAdminViewer
      ? leaveCandidates.find((c) => c.id === lMemberId) ?? leaveCandidates[0]
      : matchedEmployee.memberId
        ? { id: matchedEmployee.memberId, name: matchedEmployee.memberName }
        : null;
    if (!chosen) {
      onNotify?.('Ask Admin/Owner to add your record in Team Directory or Employee Database first.');
      return;
    }
    const safeEnd = lEnd >= lStart ? lEnd : lStart;
    onAddLeaveRequest({
      memberId: chosen.id,
      memberName: chosen.name,
      leaveType: lType,
      startDate: lStart,
      endDate: safeEnd,
      days: Math.max(0.5, Math.min(90, Number(lDays) || 1)),
      status: 'pending',
      notes: lNotes.trim(),
    });
    setLeaveModalOpen(false);
    setLNotes('');
    onNotify?.('Leave request submitted for Owner / Admin review.');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="studio-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#EC4899]">
            <Users className="w-3.5 h-3.5" />
            <span>
              {isAdminViewer
                ? 'Employee Portal, Sales Competition & HR'
                : 'My Profile & Sales Performance Data'}
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#14121E] mt-0.5">
            {isAdminViewer ? 'Employees & Sales Competition' : 'My Profile & Sales Competition'}
          </h1>
          <p className="text-xs sm:text-sm text-[#5B586B] mt-1">
            {isAdminViewer
              ? 'View the Sales Performance Data competition leaderboard, manage rate cards, and approve time off. Private employee files & PDFs live in Admin Panel.'
              : 'View your own private personal details and compete on the live team Sales Performance Data leaderboard.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="studio-btn-outline px-3 py-2 text-xs"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
          )}
          <div className="flex w-full lg:w-auto overflow-x-auto flex-nowrap rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-1 gap-1 scrollbar-thin">
            <button
              type="button"
              onClick={() => setTab('portal')}
              className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap ${
                tab === 'portal'
                  ? 'bg-[#14121E] text-[#D7FF40]'
                  : 'text-[#5B586B] hover:text-[#14121E]'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              My Profile
            </button>
            <button
              type="button"
              onClick={() => setTab('scorecard')}
              className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap shrink-0 ${
                tab === 'scorecard'
                  ? 'bg-[#14121E] text-[#D7FF40]'
                  : 'text-[#5B586B] hover:text-[#14121E]'
              }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              Scorecard
            </button>
            {isAdminViewer && (
              <button
                type="button"
                onClick={() => setTab('directory')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap shrink-0 ${
                  tab === 'directory'
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'text-[#5B586B] hover:text-[#14121E]'
                }`}
              >
                Directory ({teamMembers.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab('timeoff')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap shrink-0 ${
                tab === 'timeoff'
                  ? 'bg-[#14121E] text-[#D7FF40]'
                  : 'text-[#5B586B] hover:text-[#14121E]'
              }`}
            >
              Time Off ({capacity.pendingLeaveCount} pending)
            </button>
            {isAdminViewer && (
              <button
                type="button"
                onClick={() => setTab('recruitment')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap shrink-0 ${
                  tab === 'recruitment'
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'text-[#5B586B] hover:text-[#14121E]'
                }`}
              >
                <Briefcase className="w-3.5 h-3.5" />
                Recruitment
              </button>
            )}
            {isAdminViewer && !hideFinancials && (
              <button
                type="button"
                onClick={() => setTab('payroll')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap shrink-0 ${
                  tab === 'payroll'
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'text-[#5B586B] hover:text-[#14121E]'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                Payroll &amp; Quotas
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab('vault')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap shrink-0 ${
                tab === 'vault'
                  ? 'bg-[#14121E] text-[#D7FF40]'
                  : 'text-[#5B586B] hover:text-[#14121E]'
              }`}
            >
              <FolderLock className="w-3.5 h-3.5" />
              File Vault ({vaultFiles.length})
            </button>
              <button
                type="button"
                onClick={() => setTab('freelancers')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap shrink-0 ${
                  tab === 'freelancers'
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'text-[#5B586B] hover:text-[#14121E]'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                Freelancers
              </button>
              <button
                type="button"
                onClick={() => setTab('roster')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap shrink-0 ${
                  tab === 'roster'
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'text-[#5B586B] hover:text-[#14121E]'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                Shift Roster
              </button>
              {isAdminViewer && (
                <button
                  type="button"
                  onClick={() => setTab('checklists')}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap shrink-0 ${
                    tab === 'checklists'
                      ? 'bg-[#14121E] text-[#D7FF40]'
                      : 'text-[#5B586B] hover:text-[#14121E]'
                  }`}
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  Checklists
                </button>
              )}
              <button
                type="button"
                onClick={() => setCardModalOpen(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-extrabold rounded-lg border border-[#14121E] bg-[#D7FF40] text-[#14121E] whitespace-nowrap"
              >
                <ContactRound className="w-3.5 h-3.5" />
                My ID Card
              </button>
            {isAdminViewer && (
              <button
                type="button"
                onClick={() => setTab('rbac')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap shrink-0 ${
                  tab === 'rbac'
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'text-[#5B586B] hover:text-[#14121E]'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                Roles &amp; Access ({workspaceRoles.length})
              </button>
            )}
          </div>

          {tab === 'rbac' && isAdminViewer ? (
            <button
              type="button"
              onClick={() => setInviteModalOpen(true)}
              className="studio-btn-primary px-4 py-2 text-xs"
            >
              <UserPlus className="w-4 h-4" />
              Invite User / Client
            </button>
          ) : tab === 'directory' || tab === 'timeoff' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setLMemberId(
                    isAdminViewer
                      ? (leaveCandidates[0]?.id ?? '')
                      : matchedEmployee.memberId,
                  );
                  setLeaveModalOpen(true);
                }}
                className="studio-btn-outline px-3.5 py-2 text-xs"
              >
                <CalendarOff className="w-3.5 h-3.5" />
                {isAdminViewer ? 'Add Leave Request' : 'Apply for Leave'}
              </button>

              {isAdminViewer && (
                <button
                  type="button"
                  onClick={openCreateMember}
                  className="studio-btn-primary px-4 py-2 text-xs"
                >
                  <UserPlus className="w-4 h-4" />
                  Add Employee
                </button>
              )}
            </>
          ) : null}
        </div>
      </div>

      {/* Capacity KPI Matrix (Admin Directory / Time Off views) */}
      {isAdminViewer && (tab === 'directory' || tab === 'timeoff') && (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="studio-card-sm p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
            Team Headcount
          </div>
          <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
            {teamMembers.length}
          </div>
          <div className="text-xs text-[#5B586B] mt-0.5">
            {teamMembers.filter((m) => m.status === 'active').length} full-time ·{' '}
            {teamMembers.filter((m) => m.status === 'contractor').length} contractors
          </div>
        </div>

        <div className="studio-card-sm p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
            Gross Monthly Hours
          </div>
          <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
            {capacity.grossMonthlyHours}h
          </div>
          <div className="text-xs text-[#5B586B] mt-0.5">4-week agency baseline</div>
        </div>

        <div className="studio-card-sm p-4 bg-[#D7FF40]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#14121E]">
            Net Available Hours
          </div>
          <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
            {capacity.netAvailableHours}h
          </div>
          <div className="text-xs font-bold text-[#14121E]/80 mt-0.5 tabular-nums">
            -{capacity.approvedLeaveHours}h approved PTO
          </div>
        </div>

        <div className="studio-card-sm p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
            Pending Approvals
          </div>
          <div className="font-display text-2xl font-extrabold text-[#FF5C35] mt-1 tabular-nums">
            {capacity.pendingLeaveCount}
          </div>
          <div className="text-xs text-[#5B586B] mt-0.5 tabular-nums">
            {capacity.approvedLeaveDays} leave days approved
          </div>
        </div>
      </div>
      )}

      {/* Department Capacity Strip */}
      {isAdminViewer && tab === 'directory' && departmentBreakdown.length > 0 && (
        <div className="studio-card-sm p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B] mb-2.5">
            {activeRole === 'creative_media'
              ? 'Department Weekly Capacity'
              : 'Department Weekly Capacity & Avg Rate Margin'}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {departmentBreakdown.map((d) => (
              <button
                key={d.dept}
                type="button"
                onClick={() => setDeptFilter(deptFilter === d.dept ? 'ALL' : d.dept)}
                className={`rounded-xl border-2 border-[#14121E] p-2.5 text-left transition ${
                  deptFilter === d.dept
                    ? 'bg-[#14121E] text-white'
                    : 'bg-[#FFFBF4] text-[#14121E] hover:bg-[#F5F2EB]'
                }`}
              >
                <div className="font-display text-xs font-extrabold truncate">{d.dept}</div>
                <div
                  className={`font-mono text-[11px] mt-1 tabular-nums ${
                    deptFilter === d.dept ? 'text-[#D7FF40]' : 'text-[#7C3AED] font-bold'
                  }`}
                >
                  {activeRole === 'creative_media'
                    ? `${d.weeklyHrs}h/wk`
                    : `${d.weeklyHrs}h/wk · ${d.avgMargin}% mgn`}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === 'portal' ? (
        <EmployeeSelfPortalView
          currency={currency}
          viewerEmail={viewerEmail}
          viewerName={viewerName}
          isAdmin={isAdminViewer}
          employeeProfiles={employeeProfiles}
          teamMembers={teamMembers}
          salesPerformance={salesPerformance}
          leadContacts={leadContacts}
          leaveRequests={leaveRequests}
          attendanceLogs={attendanceLogs}
          vaultFiles={vaultFiles}
          onFetchEmployeePdf={
            onFetchEmployeePdf ?? (async () => null)
          }
          onAddLeaveRequest={onAddLeaveRequest}
          onUpdateLeaveStatus={isAdminViewer ? onUpdateLeaveStatus : undefined}
          onDeleteLeaveRequest={isAdminViewer ? onDeleteLeaveRequest : undefined}
          onOpenAdminPanel={isAdminViewer ? onOpenAdminPanel : undefined}
          onBack={onBack}
          onNotify={onNotify}
        />
      ) : tab === 'scorecard' ? (
        <StaffScorecardPanel
          agencyName={agencyName}
          isAdminViewer={isAdminViewer}
          viewerEmail={viewerEmail}
          viewerName={viewerName}
          teamMembers={teamMembers}
          employeeProfiles={employeeProfiles}
          attendanceLogs={attendanceLogs}
          timeEntries={timeEntries}
          tasks={tasks}
          followUpReminders={followUpReminders}
          leadContacts={leadContacts}
          salesPerformance={salesPerformance}
          onNotify={onNotify}
        />
      ) : tab === 'vault' ? (
        <FileVaultPanel
          ownerId={ownerId}
          agencyName={agencyName}
          currentUserName={viewerName || viewerEmail || 'Team Member'}
          viewerEmail={viewerEmail}
          isAdminViewer={isAdminViewer}
          canUpload={Boolean(onCreateVaultFile)}
          files={vaultFiles}
          clients={clients}
          employeeProfiles={employeeProfiles}
          onCreateFile={
            onCreateVaultFile ?? (async () => undefined)
          }
          onDeleteFile={
            onDeleteVaultFile ?? (async () => undefined)
          }
          onNotify={onNotify}
        />
      ) : tab === 'payroll' && isAdminViewer && !hideFinancials ? (
        <div className="space-y-4">
          <div className="studio-card-sm p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-3 bg-[#FFFDF8]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-xl">
              <div>
                <label htmlFor="payroll-month" className="block text-[11px] font-extrabold uppercase text-[#14121E] mb-1">
                  Payroll Month
                </label>
                <input
                  id="payroll-month"
                  type="month"
                  value={payrollMonth}
                  onChange={(e) => setPayrollMonth(e.target.value || new Date().toISOString().slice(0, 7))}
                  className="studio-input text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label htmlFor="payroll-commission" className="block text-[11px] font-extrabold uppercase text-[#14121E] mb-1">
                  Commission / Won Lead ({currency})
                </label>
                <input
                  id="payroll-commission"
                  type="number"
                  min={0}
                  step={50}
                  value={commissionPerLead}
                  onChange={(e) => setCommissionPerLead(Math.max(0, Number(e.target.value) || 0))}
                  className="studio-input text-xs font-mono font-bold"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={payrollSummary.rows.length === 0}
              onClick={handleExportPayrollCsv}
              className="studio-btn-primary px-4 py-2 text-xs shrink-0 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Export Payroll CSV
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="studio-card-sm p-3.5">
              <div className="text-[11px] font-extrabold uppercase text-[#5B586B]">Base Payroll</div>
              <div className="font-display text-xl font-extrabold text-[#14121E] mt-0.5 tabular-nums">
                {formatCurrency(payrollSummary.totalBasePayroll, currency)}
              </div>
            </div>
            <div className="studio-card-sm p-3.5 bg-[#EDE9FE]">
              <div className="text-[11px] font-extrabold uppercase text-[#6D28D9]">Sales Commissions</div>
              <div className="font-display text-xl font-extrabold text-[#14121E] mt-0.5 tabular-nums">
                {formatCurrency(payrollSummary.totalCommissions, currency)}
              </div>
            </div>
            <div className="studio-card-sm p-3.5 bg-[#FFE4E6]">
              <div className="text-[11px] font-extrabold uppercase text-[#9F1239]">Unpaid Deductions</div>
              <div className="font-display text-xl font-extrabold text-[#9F1239] mt-0.5 tabular-nums">
                -{formatCurrency(payrollSummary.totalDeductions, currency)}
              </div>
            </div>
            <div className="studio-card-sm p-3.5 bg-[#D7FF40]">
              <div className="text-[11px] font-extrabold uppercase text-[#14121E]">Total Net Payout</div>
              <div className="font-display text-xl font-extrabold text-[#14121E] mt-0.5 tabular-nums">
                {formatCurrency(payrollSummary.totalNetPayout, currency)}
              </div>
            </div>
          </div>

          <div className="studio-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-[#14121E] bg-[#F5F2EB] text-[11px] font-extrabold uppercase tracking-wider text-[#14121E]">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-3 text-right">Base Salary</th>
                    <th className="py-3 px-3 text-right">Hours (Billable)</th>
                    <th className="py-3 px-3 text-right">Leave / Unpaid</th>
                    <th className="py-3 px-3 text-right">Closed Leads</th>
                    <th className="py-3 px-3 text-right">Commission</th>
                    <th className="py-3 px-3 text-right">Bonus</th>
                    <th className="py-3 px-4 text-right">Net Payout</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-[#14121E]/10 text-xs bg-white">
                  {payrollSummary.rows.map((row) => (
                    <tr key={row.employeeKey} className="hover:bg-[#FFFBF4]">
                      <td className="py-3 px-4">
                        <div className="font-display font-extrabold text-[#14121E]">{row.fullName}</div>
                        <div className="text-[11px] text-[#5B586B]">
                          {row.designation} · {row.department}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold tabular-nums">
                        {formatCurrency(row.baseSalary, currency)}
                        {row.salarySource === 'capacity_rate' && (
                          <span className="block text-[9px] font-normal text-[#5B586B]">est. from hourly cost</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {row.loggedHours}h ({row.billableHours}h)
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span>{row.approvedLeaveDays}d</span>
                        {row.leaveDeduction > 0 && (
                          <span className="block text-[10px] font-bold text-[#E11D48]">
                            -{formatCurrency(row.leaveDeduction, currency)} ({row.excessUnpaidDays}d)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold tabular-nums">
                        {row.leadsCompleted}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-[#6D28D9] tabular-nums">
                        {formatCurrency(row.commissionAmount, currency)}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          step={100}
                          aria-label={`Bonus for ${row.fullName}`}
                          value={bonusByEmployeeKey[row.employeeKey] ?? 0}
                          onChange={(e) =>
                            setBonusByEmployeeKey((prev) => ({
                              ...prev,
                              [row.employeeKey]: Math.max(0, Number(e.target.value) || 0),
                            }))
                          }
                          className="studio-input !w-24 !py-1 !px-2 text-right font-mono text-xs"
                        />
                      </td>
                      <td className="py-3 px-4 text-right font-display text-sm font-extrabold text-[#0F766E] tabular-nums">
                        {formatCurrency(row.netPayout, currency)}
                      </td>
                    </tr>
                  ))}
                  {payrollSummary.rows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-sm text-[#5B586B]">
                        Add employees in Directory or Admin Panel → Employee Database to generate monthly payroll.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : tab === 'directory' && isAdminViewer ? (
        <div className="space-y-4">
          {/* Department Filter Bar */}
          <div className="flex flex-wrap items-center gap-2">
            {['ALL', ...DEPARTMENTS].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDeptFilter(d)}
                className={`px-3 py-1.5 rounded-xl border-2 border-[#14121E] text-xs font-bold transition whitespace-nowrap ${
                  deptFilter === d
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'bg-white text-[#14121E] hover:bg-[#F5F2EB]'
                }`}
              >
                {d === 'ALL' ? 'All Departments' : d}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleMembers.map((m) => {
              const marginPct =
                m.billableRate > 0
                  ? Math.round(((m.billableRate - m.hourlyCostRate) / m.billableRate) * 100)
                  : 0;
              return (
                <div key={m.id} className="studio-card p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl border-2 border-[#14121E] bg-[#7C3AED] text-white font-display font-extrabold text-sm flex items-center justify-center shrink-0">
                        {m.name
                          .split(' ')
                          .map((w) => w[0])
                          .join('')
                          .slice(0, 2)
                          .toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="font-display text-base font-extrabold text-[#14121E] truncate">
                          {m.name}
                        </div>
                        <div className="text-xs text-[#5B586B] truncate">{m.role}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${MEMBER_STATUS_BADGE[m.status]}`}
                      >
                        {m.status}
                      </span>
                      {onUpdateTeamMember && (
                        <button
                          type="button"
                          onClick={() => openEditMember(m)}
                          aria-label={`Edit ${m.name}`}
                          className="p-1 text-[#5B586B] hover:text-[#14121E]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onDeleteTeamMember && (
                        <ConfirmDeleteButton
                          ariaLabel={`Delete employee ${m.name}`}
                          onConfirm={() => onDeleteTeamMember(m.id)}
                          size="xs"
                        />
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-2 border-t-2 border-[#14121E]/10">
                    <span className="inline-flex items-center gap-1 font-bold text-[#14121E]">
                      <Briefcase className="w-3.5 h-3.5 text-[#7C3AED]" />
                      {m.department}
                    </span>
                    <span className="font-mono text-[#5B586B] tabular-nums">
                      {m.weeklyCapacityHours}h/wk · Target {m.targetUtilization}%
                    </span>
                  </div>

                  {hideFinancials ? (
                    <div className="rounded-xl border-2 border-[#14121E]/15 bg-[#F5F2EB] p-2.5 text-center text-xs font-bold text-[#5B586B]">
                      Cost &amp; margin rates restricted for Creative &amp; Media role
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 rounded-xl border-2 border-[#14121E]/15 bg-[#F5F2EB] p-2.5 text-center tabular-nums">
                      <div>
                        <div className="text-[10px] font-bold uppercase text-[#5B586B]">Cost</div>
                        <div className="font-mono text-xs font-extrabold text-[#14121E]">
                          {formatCurrency(m.hourlyCostRate, currency)}/h
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase text-[#5B586B]">Billable</div>
                        <div className="font-mono text-xs font-extrabold text-[#7C3AED]">
                          {formatCurrency(m.billableRate, currency)}/h
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase text-[#5B586B]">Margin</div>
                        <div className="font-mono text-xs font-extrabold text-[#0D9488]">
                          {marginPct}%
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : tab === 'recruitment' && isAdminViewer ? (
        <RecruitmentPipelinePanel
          ownerId={ownerId}
          canManage={isAdminViewer}
          canDelete={isAdminViewer}
          candidates={recruitmentCandidates}
          onCreateCandidate={async (cand) => {
            if (onCreateRecruitmentCandidate) await onCreateRecruitmentCandidate(cand);
          }}
          onUpdateCandidate={async (id, patch) => {
            if (onUpdateRecruitmentCandidate) await onUpdateRecruitmentCandidate(id, patch);
          }}
          onDeleteCandidate={async (id) => {
            if (onDeleteRecruitmentCandidate) await onDeleteRecruitmentCandidate(id);
          }}
          onHireToTeam={async (member) => {
            onAddTeamMember({
              name: member.name,
              role: member.role,
              department: member.department,
              weeklyCapacityHours: member.weeklyCapacityHours,
              hourlyCostRate: member.hourlyCostRate,
              billableRate: member.billableRate,
              targetUtilization: member.targetUtilization,
              status: member.status,
            });
            onNotify?.(`Hired ${member.name} into Team Roster!`);
          }}
        />
      ) : tab === 'freelancers' ? (
        <FreelancerDirectoryPanel
          ownerId={ownerId}
          agencyName={agencyName}
          currency={currency}
          isOwnerView={isAdminViewer}
        />
      ) : tab === 'checklists' && isAdminViewer ? (
        <OnboardingChecklistsPanel
          ownerId={ownerId}
          teamMembers={teamMembers}
          recruitmentCandidates={recruitmentCandidates}
        />
      ) : tab === 'roster' ? (
        <ShiftRosterPanel
          ownerId={ownerId}
          teamMembers={teamMembers}
          viewerName={viewerName || 'Team Member'}
          isOwnerView={isAdminViewer}
        />
      ) : tab === 'rbac' ? (
        /* ROLES & ACCESS CONTROL TAB */
        <div className="space-y-4">
          <div className="studio-card p-5 bg-[#14121E] text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#D7FF40]">
                Live Role Preview Mode
              </div>
              <h2 className="font-display text-lg font-extrabold text-white mt-0.5">
                Preview Permissions as Any Agency or Client Role
              </h2>
              <p className="text-xs text-white/75 mt-1">
                Switch active workspace role to verify hidden payroll margins for Creative pods or
                read-only Client Portal scoping.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {WORKSPACE_ROLES.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => onChangeActiveRole(r.value)}
                  className={`rounded-xl border-2 px-3 py-1.5 text-xs font-bold transition ${
                    activeRole === r.value
                      ? 'border-[#D7FF40] bg-[#D7FF40] text-[#14121E]'
                      : 'border-white/25 bg-white/10 text-white hover:border-[#D7FF40]'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="studio-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-[#14121E] text-[11px] font-bold uppercase tracking-wider text-[#14121E] bg-[#F5F2EB]">
                    <th className="py-3 px-4">User / Email</th>
                    <th className="py-3 px-4">Workspace Role</th>
                    <th className="py-3 px-4">Assigned Clients</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-[#14121E]/10 text-sm">
                  {workspaceRoles.map((wr) => (
                    <tr key={wr.id} className="hover:bg-[#FFFBF4]">
                      <td className="py-3 px-4">
                        <div className="font-display font-bold text-[#14121E]">{wr.name}</div>
                        <div className="text-xs font-mono text-[#5B586B]">{wr.email}</div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Change role for ${wr.name}`}
                          value={wr.role}
                          onChange={(e) =>
                            onUpdateWorkspaceRole(wr.id, {
                              role: e.target.value as WorkspaceRoleType,
                            })
                          }
                          className="studio-input w-auto px-2.5 py-1 text-xs font-bold"
                        >
                          {WORKSPACE_ROLES.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#5B586B]">
                        {wr.assignedClientIds.length === 0
                          ? 'All Agency Accounts'
                          : wr.assignedClientIds
                              .map((cid) => clients.find((c) => c.id === cid)?.name ?? cid)
                              .join(', ')}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-md border capitalize ${
                            wr.status === 'active'
                              ? 'bg-[#CCFBF1] text-[#0F766E] border-[#14121E]'
                              : wr.status === 'invited'
                                ? 'bg-[#FEF3C7] text-[#92400E] border-[#14121E]'
                                : 'bg-[#FFE4E6] text-[#9F1239] border-[#14121E]'
                          }`}
                        >
                          {wr.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleCopyInviteLink()}
                            className="studio-btn-outline px-2.5 py-1 text-[11px]"
                            title="Copy direct workspace invite link"
                          >
                            {copiedInvite ? <Check className="w-3 h-3" /> : <Link2 className="w-3 h-3" />}
                            {copiedInvite ? 'Copied' : 'Link'}
                          </button>
                          <a
                            href={buildGmailComposeUrl(
                              wr.email,
                              `You're invited to collaborate on ${agencyName}`,
                              `Hi ${wr.name},\n\nYou have been granted ${WORKSPACE_ROLES.find((r) => r.value === wr.role)?.label ?? wr.role} access to ${agencyName}.\n\nOpen the workspace and sign in with this Google account (${wr.email}):\n${teamInviteUrl}`,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="studio-btn-outline px-2.5 py-1 text-[11px]"
                            title="Send Gmail invite"
                          >
                            <Mail className="w-3 h-3" />
                            Gmail
                          </a>
                          {canManageTeam && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateWorkspaceRole(wr.id, {
                                  status: wr.status === 'revoked' ? 'active' : 'revoked',
                                })
                              }
                              className="studio-btn-outline px-2.5 py-1 text-[11px]"
                            >
                              {wr.status === 'revoked' ? 'Reactivate' : 'Revoke'}
                            </button>
                          )}
                          {canManageTeam && (
                            <ConfirmDeleteButton
                              ariaLabel={`Remove ${wr.name}`}
                              onConfirm={() => onDeleteWorkspaceRole(wr.id)}
                              size="sm"
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {workspaceRoles.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-sm text-[#5B586B]">
                        No teammates invited yet. Click &ldquo;Invite User&rdquo; above to grant Google Firebase workspace access.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* TIME OFF TAB */
        <div className="space-y-4">
          {teamQuotaSummaries.length > 0 && (
            <div className="studio-card-sm p-4 bg-[#FFFDF8] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                  <CalendarClock className="w-4 h-4 text-[#6D28D9]" />
                  Annual Leave Quota Balances (PTO 18d · Sick 8d · Remote 24d · Training 5d)
                </div>
                <span className="text-[11px] font-bold text-[#5B586B]">
                  Excess days auto-flag unpaid deductions in Payroll
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {teamQuotaSummaries.map((qs) => (
                  <div
                    key={qs.employeeKey}
                    className="rounded-xl border-2 border-[#14121E]/20 bg-white p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-xs font-extrabold text-[#14121E] truncate">
                        {qs.employeeName}
                      </span>
                      <span className="font-mono text-[11px] font-extrabold text-[#0F766E] tabular-nums">
                        {qs.totalRemainingDays}d left
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[10px] font-bold text-[#5B586B]">
                      {qs.buckets.map((b) => (
                        <span
                          key={b.leaveType}
                          className={`rounded border px-1.5 py-0.5 ${
                            b.overQuotaDays > 0
                              ? 'border-[#E11D48] bg-[#FFE4E6] text-[#9F1239]'
                              : 'border-[#14121E]/20 bg-[#F5F2EB]'
                          }`}
                        >
                          {b.leaveType.split(' ')[0]} {b.remainingDays}/{b.annualAllowance}d
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'pending', 'approved', 'refused'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setLeaveStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl border-2 border-[#14121E] text-xs font-bold capitalize transition ${
                  leaveStatusFilter === st
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'bg-white text-[#14121E] hover:bg-[#F5F2EB]'
                }`}
              >
                {st === 'ALL' ? 'All Requests' : st}
              </button>
            ))}
          </div>

          <div className="studio-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-[#14121E] text-[11px] font-bold uppercase tracking-wider text-[#14121E] bg-[#F5F2EB]">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Leave Type</th>
                    <th className="py-3 px-4">Dates</th>
                    <th className="py-3 px-4 text-right">Days</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-[#14121E]/10 text-sm">
                  {visibleLeaves.map((lv) => (
                    <tr key={lv.id} className="hover:bg-[#FFFBF4] transition">
                      <td className="py-3.5 px-4">
                        <div className="font-display font-bold text-[#14121E]">{lv.memberName}</div>
                        {lv.notes && <div className="text-xs text-[#5B586B]">{lv.notes}</div>}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-bold text-[#14121E]">
                        {lv.leaveType}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-[#5B586B] whitespace-nowrap">
                        {lv.startDate} → {lv.endDate}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-[#14121E] tabular-nums">
                        {lv.days}d
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-md border capitalize ${LEAVE_BADGE[lv.status]}`}
                        >
                          {lv.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {isAdminViewer && lv.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => onUpdateLeaveStatus(lv.id, 'approved')}
                                className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#0D9488] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0f766e]"
                              >
                                <Check className="w-3 h-3" />
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => onUpdateLeaveStatus(lv.id, 'refused')}
                                className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#FFE4E6] px-2.5 py-1 text-[11px] font-bold text-[#9F1239]"
                              >
                                <X className="w-3 h-3" />
                                Refuse
                              </button>
                            </>
                          )}
                          <ConfirmDeleteButton
                            ariaLabel={`Delete leave request for ${lv.memberName}`}
                            onConfirm={() => onDeleteLeaveRequest(lv.id)}
                            size="sm"
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                  {visibleLeaves.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-sm text-[#5B586B]">
                        No time off requests match this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Employee Modal */}
      <Modal
        open={memberModalOpen}
        onClose={() => setMemberModalOpen(false)}
        title={editingMember ? `Edit Rate Card · ${editingMember.name}` : 'Add Agency Employee'}
      >
        <form onSubmit={handleSaveMember} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={mName}
                onChange={(e) => setMName(e.target.value)}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Role Title *</label>
              <input
                type="text"
                required
                value={mRole}
                onChange={(e) => setMRole(e.target.value)}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Department</label>
              <select
                value={mDept}
                onChange={(e) => setMDept(e.target.value as Department)}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Status</label>
              <select
                value={mStatus}
                onChange={(e) => setMStatus(e.target.value as TeamMemberStatus)}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                <option value="active">Active (Full-time)</option>
                <option value="contractor">Contractor</option>
                <option value="away">Away / On Leave</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Weekly Capacity (h)
              </label>
              <input
                type="number"
                min="0"
                max="80"
                value={mWeekly}
                onChange={(e) => setMWeekly(Number(e.target.value))}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Target Utilization (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={mTarget}
                onChange={(e) => setMTarget(Number(e.target.value))}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Internal Cost ({currency}/h)
              </label>
              <input
                type="number"
                min="0"
                value={mCost}
                onChange={(e) => setMCost(Number(e.target.value))}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Billable Rate ({currency}/h)
              </label>
              <input
                type="number"
                min="0"
                value={mBill}
                onChange={(e) => setMBill(Number(e.target.value))}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setMemberModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" className="studio-btn-primary px-5 py-2 text-xs">
              {editingMember ? 'Save Changes' : 'Add Employee'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Request Leave Modal */}
      <Modal
        open={leaveModalOpen}
        onClose={() => setLeaveModalOpen(false)}
        title="Submit Time Off Request"
      >
        <form onSubmit={handleCreateLeave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Employee</label>
              {isAdminViewer ? (
                <select
                  value={lMemberId}
                  onChange={(e) => setLMemberId(e.target.value)}
                  className="studio-input w-full px-3 py-2 text-sm"
                >
                  {leaveCandidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="studio-input w-full px-3 py-2 text-sm bg-[#F5F2EB] font-bold text-[#14121E]">
                  {matchedEmployee.memberName}
                  {matchedEmployee.source === 'none' && (
                    <span className="block text-[10px] font-semibold text-[#9F1239] mt-0.5">
                      Ask Admin/Owner to add your email in Employee Database first.
                    </span>
                  )}
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Leave Type</label>
              <select
                value={lType}
                onChange={(e) => setLType(e.target.value as LeaveType)}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {LEAVE_TYPES.map((lt) => (
                  <option key={lt} value={lt}>
                    {lt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Start Date</label>
              <input
                type="date"
                value={lStart}
                onChange={(e) => {
                  const next = e.target.value;
                  setLStart(next);
                  const nextEnd = lEnd < next ? next : lEnd;
                  setLEnd(nextEnd);
                  setLDays(calculateInclusiveLeaveDays(next, nextEnd));
                }}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">End Date</label>
              <input
                type="date"
                min={lStart}
                value={lEnd}
                onChange={(e) => {
                  const next = e.target.value;
                  setLEnd(next);
                  setLDays(calculateInclusiveLeaveDays(lStart, next));
                }}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Total Days</label>
              <input
                type="number"
                min="0.5"
                max="90"
                step="0.5"
                value={lDays}
                onChange={(e) => setLDays(Number(e.target.value))}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">Coverage Notes</label>
              <textarea
                rows={2}
                value={lNotes}
                onChange={(e) => setLNotes(e.target.value)}
                placeholder="Who is covering client accounts during this leave?"
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLeaveModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" className="studio-btn-primary px-5 py-2 text-xs">
              <Plus className="w-3.5 h-3.5" />
              Submit Request
            </button>
          </div>
        </form>
      </Modal>

      {/* Invite Workspace User / Client Modal */}
      <Modal
        open={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        title="Invite Team Member or Client Viewer"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setInviteError(null);
            const cleanName = invName.trim();
            const cleanEmail = normalizeEmail(invEmail);
            if (!cleanName) {
              setInviteError('Enter the teammate’s full name.');
              return;
            }
            if (!isValidEmailAddress(cleanEmail)) {
              setInviteError('Enter a valid Google email address.');
              return;
            }
            onCreateWorkspaceRole({
              name: cleanName.slice(0, 120),
              email: cleanEmail,
              role: invRole,
              assignedClientIds: invClientIds,
              status: 'active',
            });
            setInvName('');
            setInvEmail('');
            setInvClientIds([]);
            setInviteError(null);
            setInviteModalOpen(false);
          }}
          className="space-y-4"
        >
          {inviteError && (
            <div
              role="alert"
              className="rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] px-3 py-2 text-xs font-bold text-[#9F1239]"
            >
              {inviteError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={invName}
                onChange={(e) => setInvName(e.target.value)}
                placeholder="Alex Rivera"
                className="studio-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Google Email *</label>
              <input
                type="email"
                required
                value={invEmail}
                onChange={(e) => setInvEmail(e.target.value)}
                placeholder="alex@youragency.com"
                className="studio-input text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">Access Role</label>
              <select
                value={invRole}
                onChange={(e) => setInvRole(e.target.value as WorkspaceRoleType)}
                className="studio-input text-sm"
              >
                {WORKSPACE_ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label} — {r.desc}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Assigned Client Accounts (Leave empty for all agency clients)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {clients.map((c) => {
                  const selected = invClientIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        setInvClientIds((prev) =>
                          prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id],
                        )
                      }
                      className={`rounded-lg border-2 px-2.5 py-1 text-xs font-bold ${
                        selected
                          ? 'border-[#14121E] bg-[#6D3BFF] text-white'
                          : 'border-[#14121E]/25 bg-[#F5F2EB] text-[#14121E]'
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setInviteModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" className="studio-btn-primary px-5 py-2 text-xs">
              Send Workspace Invite
            </button>
          </div>
        </form>
      </Modal>
      <DigitalBusinessCardModal
        open={cardModalOpen}
        onClose={() => setCardModalOpen(false)}
        defaultCard={{
          fullName: viewerName || 'Team Member',
          roleTitle: activeRole === 'owner' ? 'Founder / Director' : 'Agency Specialist',
          agencyName,
          email: viewerEmail || '',
        }}
      />
    </div>
  );
}
