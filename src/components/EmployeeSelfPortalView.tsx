import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  Check,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Fingerprint,
  Flame,
  FolderLock,
  Lock,
  Phone,
  Plus,
  Printer,
  ShieldCheck,
  Target,
  Trophy,
  Unlock,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AttendanceLog,
  CurrencyCode,
  EmployeePdfDocument,
  EmployeeProfile,
  LeadContact,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
  SalesPerformanceRecord,
  TeamMember,
  VaultFile,
} from '../types/erp';
import { LEAVE_TYPES } from '../types/erp';
import { formatCurrency, isSafeHttpUrl } from '../utils/erpCalculations';
import {
  buildSalesPerformanceLeaderboard,
  filterVisibleEmployeeProfiles,
} from '../utils/employeeAndReminders';
import {
  AGENCY_HOLIDAYS,
  buildEmployeeAttendanceMonthSummary,
  buildEmployeePayslipEstimate,
  calculateInclusiveLeaveDays,
  filterLeaveRequestsForEmployee,
  findEmployeeMatchingMember,
  HR_POLICY_HIGHLIGHTS,
} from '../utils/hrEmployeeUtils';
import { computeLeaveQuotasForEmployee } from '../utils/hrPayroll';
import { filterVisibleVaultFiles, formatVaultFileSize } from '../utils/vaultFiles';
import {
  checkWebAuthnSupport,
  enrollBiometricPasskey,
  formatBiometricError,
  isPortalReauthStale,
  loadBiometricCredential,
  saveBiometricCredential,
  verifyBiometricPasskey,
  type BiometricCredentialRecord,
  type WebAuthnSupportInfo,
} from '../utils/webAuthnBiometric';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { Modal } from './Modal';
import { SalarySlipModal } from './SalarySlipModal';

interface EmployeeSelfPortalViewProps {
  currency: CurrencyCode;
  viewerEmail: string | null;
  viewerName: string;
  isAdmin: boolean;
  employeeProfiles: EmployeeProfile[];
  teamMembers?: TeamMember[];
  salesPerformance: SalesPerformanceRecord[];
  leadContacts: LeadContact[];
  leaveRequests?: LeaveRequest[];
  attendanceLogs?: AttendanceLog[];
  vaultFiles?: VaultFile[];
  onFetchEmployeePdf: (empId: string) => Promise<EmployeePdfDocument | null>;
  onAddLeaveRequest?: (input: Omit<LeaveRequest, 'id' | 'ownerId'>) => void;
  onUpdateLeaveStatus?: (id: string, status: LeaveStatus) => void;
  onDeleteLeaveRequest?: (id: string) => void;
  onOpenAdminPanel?: () => void;
  onBack?: () => void;
  onNotify?: (msg: string) => void;
}

export function EmployeeSelfPortalView({
  currency,
  viewerEmail,
  viewerName,
  isAdmin,
  employeeProfiles,
  teamMembers = [],
  salesPerformance,
  leadContacts,
  leaveRequests = [],
  attendanceLogs = [],
  vaultFiles = [],
  onFetchEmployeePdf,
  onAddLeaveRequest,
  onUpdateLeaveStatus,
  onDeleteLeaveRequest,
  onOpenAdminPanel,
  onBack,
  onNotify,
}: EmployeeSelfPortalViewProps) {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [salarySlipOpen, setSalarySlipOpen] = useState(false);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const todayIso = new Date().toISOString().slice(0, 10);
  const currentMonthYm = todayIso.slice(0, 7);
  const [lType, setLType] = useState<LeaveType>('Paid Time Off');
  const [lStart, setLStart] = useState(todayIso);
  const [lEnd, setLEnd] = useState(todayIso);
  const [lDays, setLDays] = useState(1);
  const [lNotes, setLNotes] = useState('');
  const [bioSupport, setBioSupport] = useState<WebAuthnSupportInfo>({
    supported: false,
    platformAvailable: false,
  });
  const [bioCred, setBioCred] = useState<BiometricCredentialRecord | null>(() =>
    viewerEmail ? loadBiometricCredential(viewerEmail) : null,
  );
  const [unlockedAtMs, setUnlockedAtMs] = useState<number | null>(() => {
    const existing = viewerEmail ? loadBiometricCredential(viewerEmail) : null;
    return existing?.lastVerifiedAtMs ?? null;
  });
  const [bioBusy, setBioBusy] = useState(false);
  const [bioError, setBioError] = useState<string | null>(null);
  const [bioJustUnlocked, setBioJustUnlocked] = useState(false);

  useEffect(() => {
    let active = true;
    const loaded = viewerEmail ? loadBiometricCredential(viewerEmail) : null;
    setBioCred(loaded);
    setUnlockedAtMs(loaded?.lastVerifiedAtMs ?? null);
    void checkWebAuthnSupport().then((info) => {
      if (active) setBioSupport(info);
    });
    return () => {
      active = false;
    };
  }, [viewerEmail]);

  const isPortalLocked = Boolean(
    bioCred?.portalLockEnabled && isPortalReauthStale(unlockedAtMs),
  );

  const handleEnableBioLock = async () => {
    if (bioBusy || !viewerEmail?.trim()) return;
    setBioBusy(true);
    setBioError(null);
    try {
      if (bioCred) {
        const updated = { ...bioCred, portalLockEnabled: true, lastVerifiedAtMs: Date.now() };
        saveBiometricCredential(updated);
        setBioCred(updated);
        setUnlockedAtMs(updated.lastVerifiedAtMs);
        onNotify?.('Biometric portal privacy lock enabled on this device.');
      } else {
        const created = await enrollBiometricPasskey({
          userEmail: viewerEmail,
          displayName: viewerName || viewerEmail,
          portalLockEnabled: true,
        });
        setBioCred(created);
        setUnlockedAtMs(created.lastVerifiedAtMs);
        onNotify?.(`Biometric privacy lock enabled using ${created.deviceLabel}.`);
      }
    } catch (err) {
      setBioError(formatBiometricError(err));
    } finally {
      setBioBusy(false);
    }
  };

  const handleUnlockPortal = async () => {
    if (bioBusy || !viewerEmail?.trim()) return;
    setBioBusy(true);
    setBioError(null);
    try {
      const res = await verifyBiometricPasskey({ userEmail: viewerEmail });
      setUnlockedAtMs(res.verifiedAtMs);
      setBioCred(loadBiometricCredential(viewerEmail));
      setBioJustUnlocked(true);
      window.setTimeout(() => setBioJustUnlocked(false), 1800);
      onNotify?.(`Portal unlocked with ${res.deviceLabel}.`);
    } catch (err) {
      setBioError(formatBiometricError(err));
    } finally {
      setBioBusy(false);
    }
  };

  const handleLockPortalNow = () => {
    if (!bioCred) return;
    const updated = { ...bioCred, lastVerifiedAtMs: null };
    saveBiometricCredential(updated);
    setBioCred(updated);
    setUnlockedAtMs(null);
    setBioError(null);
    onNotify?.('Personal details locked. Use biometrics to unlock.');
  };

  const handleDisableBioLock = () => {
    if (!bioCred) return;
    const updated = { ...bioCred, portalLockEnabled: false };
    saveBiometricCredential(updated);
    setBioCred(updated);
    setBioError(null);
    onNotify?.('Biometric privacy lock turned off for this device.');
  };

  // Strict self-only personal profile isolation for non-admin employees
  const myProfiles = useMemo(
    () => filterVisibleEmployeeProfiles(employeeProfiles, viewerEmail, false),
    [employeeProfiles, viewerEmail],
  );
  const myProfile = myProfiles[0] ?? null;

  const matchedIdentity = useMemo(
    () =>
      findEmployeeMatchingMember({
        viewerEmail,
        viewerName,
        teamMembers,
        employeeProfiles,
      }),
    [viewerEmail, viewerName, teamMembers, employeeProfiles],
  );

  const myQuotas = useMemo(
    () =>
      computeLeaveQuotasForEmployee({
        employeeId: myProfile?.id ?? (matchedIdentity.memberId || undefined),
        employeeName: myProfile?.fullName || matchedIdentity.memberName || viewerName || viewerEmail || 'Team Member',
        leaveRequests,
      }),
    [myProfile, matchedIdentity, viewerName, viewerEmail, leaveRequests],
  );

  const myLeaveHistory = useMemo(
    () =>
      filterLeaveRequestsForEmployee(leaveRequests, {
        memberIds: [myProfile?.id, matchedIdentity.memberId],
        memberNames: [myProfile?.fullName, matchedIdentity.memberName, viewerName],
      }),
    [leaveRequests, myProfile, matchedIdentity, viewerName],
  );

  const myAttendanceMonth = useMemo(
    () => buildEmployeeAttendanceMonthSummary(attendanceLogs, viewerEmail, currentMonthYm),
    [attendanceLogs, viewerEmail, currentMonthYm],
  );

  const myPayslipEstimate = useMemo(
    () =>
      buildEmployeePayslipEstimate({
        monthlySalary: myProfile?.monthlySalary ?? 0,
        employeeId: myProfile?.id,
        employeeName: myProfile?.fullName || viewerName || 'Team Member',
        leaveRequests,
      }),
    [myProfile, viewerName, leaveRequests],
  );

  const handleSubmitSelfLeave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddLeaveRequest) return;
    if (!matchedIdentity.memberId) {
      onNotify?.('Ask Admin/Owner to add your name in Team Directory or Employee Database before requesting leave.');
      return;
    }
    onAddLeaveRequest({
      memberId: matchedIdentity.memberId,
      memberName: matchedIdentity.memberName,
      leaveType: lType,
      startDate: lStart,
      endDate: lEnd >= lStart ? lEnd : lStart,
      days: Math.max(0.5, Math.min(90, Number(lDays) || 1)),
      status: 'pending',
      notes: lNotes.trim(),
    });
    setLeaveModalOpen(false);
    setLNotes('');
    onNotify?.('Leave request submitted for Owner / Admin approval.');
  };

  const visibleVaultDocs = useMemo(
    () =>
      filterVisibleVaultFiles({
        files: vaultFiles,
        isAdminViewer: isAdmin,
        isInternalStaff: true,
        userEmail: viewerEmail ?? '',
      }),
    [vaultFiles, isAdmin, viewerEmail],
  );

  const leaderboard = useMemo(
    () => buildSalesPerformanceLeaderboard(salesPerformance, leadContacts),
    [salesPerformance, leadContacts],
  );

  const handleDownloadOwnPdf = async (emp: EmployeeProfile) => {
    setDownloadingId(emp.id);
    try {
      const pdfDoc = await onFetchEmployeePdf(emp.id);
      if (!pdfDoc || !pdfDoc.pdfDataUrl) {
        onNotify?.('No PDF file found for your profile yet.');
        return;
      }
      const a = document.createElement('a');
      a.href = pdfDoc.pdfDataUrl;
      a.download = pdfDoc.fileName || emp.pdfFileName || 'my-employee-file.pdf';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      onNotify?.(`Downloaded ${pdfDoc.fileName}.`);
    } finally {
      setDownloadingId(null);
    }
  };

  const podiumStyles = [
    'bg-[#FEF08A] border-[#14121E] shadow-[4px_4px_0_#14121E]',
    'bg-[#E2E8F0] border-[#14121E] shadow-[3px_3px_0_#14121E]',
    'bg-[#FED7AA] border-[#14121E] shadow-[3px_3px_0_#14121E]',
  ];

  return (
    <div className="space-y-6">
      {/* Section 1: My Personal Details (Strictly Isolated to Logged-in Employee) */}
      <section className="studio-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0F766E]">
              <Lock className="w-3.5 h-3.5" />
              Private Self-Only Profile
            </div>
            <h2 className="font-display text-xl font-extrabold text-[#14121E]">
              My Personal Details
            </h2>
            <p className="text-xs text-[#5B586B] mt-0.5">
              Only you and the Admin can view your personal details and uploaded PDF file. Other employees cannot see your private info.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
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
            {viewerEmail?.trim() && (bioCred || bioSupport.supported) && (
              bioCred?.portalLockEnabled ? (
                !isPortalLocked ? (
                  <button
                    type="button"
                    onClick={handleLockPortalNow}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#CCFBF1] px-3 py-1.5 text-xs font-extrabold text-[#0F766E] hover:bg-[#D7FF40] hover:text-[#14121E] transition"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Lock Now
                  </button>
                ) : null
              ) : (
                <button
                  type="button"
                  disabled={bioBusy}
                  onClick={() => void handleEnableBioLock()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-white px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition disabled:opacity-60"
                >
                  <Fingerprint className="w-3.5 h-3.5 text-[#0F766E]" />
                  {bioBusy ? 'Enabling...' : 'Enable Bio Lock'}
                </button>
              )
            )}
            {isAdmin && onOpenAdminPanel && (
              <button
                type="button"
                onClick={onOpenAdminPanel}
                className="studio-btn-primary px-3.5 py-2 text-xs shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Manage All Employees in Admin Panel
              </button>
            )}
          </div>
        </div>

        {bioError && !isPortalLocked && (
          <div
            role="status"
            className="rounded-xl border border-[#14121E]/20 bg-[#F5F2EB] px-3 py-2 text-xs font-bold text-[#14121E]"
          >
            {bioError}
          </div>
        )}

        {isPortalLocked ? (
          <div className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-6 sm:p-8 text-center space-y-3 shadow-[3px_3px_0_#14121E]">
            <div className="mx-auto h-14 w-14 rounded-2xl border-2 border-[#14121E] bg-[#D7FF40] text-[#14121E] flex items-center justify-center">
              <Fingerprint className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display text-base sm:text-lg font-extrabold text-[#14121E]">
                Private Profile Locked
              </h3>
              <p className="text-xs text-[#5B586B] max-w-md mx-auto">
                Verify with {bioCred?.deviceLabel || 'biometrics'} to re-open your personal details, salary summary, and private PDF file.
              </p>
            </div>
            {bioError && (
              <div
                role="alert"
                className="mx-auto max-w-md rounded-xl border border-[#E11D48] bg-[#FFE4E6] px-3 py-2 text-[11px] font-bold text-[#9F1239]"
              >
                {bioError}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                disabled={bioBusy}
                onClick={() => void handleUnlockPortal()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#0F766E] px-5 py-2 text-xs font-extrabold text-white shadow-[3px_3px_0_#14121E] hover:brightness-110 transition disabled:opacity-60"
              >
                <Unlock className="w-4 h-4" />
                {bioBusy ? 'Verifying...' : 'Unlock with Biometrics'}
              </button>
              <button
                type="button"
                onClick={handleDisableBioLock}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#14121E]/25 bg-white px-3.5 py-2 text-xs font-bold text-[#5B586B] hover:text-[#14121E]"
              >
                Turn Off Lock
              </button>
            </div>
          </div>
        ) : myProfile ? (
          <div
            className={`rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-4 ${
              bioJustUnlocked ? 'studio-clock-pulse-in' : ''
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl border-2 border-[#14121E] bg-[#6D28D9] text-white font-display font-extrabold text-base flex items-center justify-center shrink-0">
                  {myProfile.fullName
                    .split(' ')
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-lg font-extrabold text-[#14121E]">
                      {myProfile.fullName}
                    </span>
                    {myProfile.employeeCode && (
                      <span className="rounded border border-[#14121E] bg-[#D7FF40] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#14121E]">
                        {myProfile.employeeCode}
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-bold text-[#6D28D9]">
                    {myProfile.designation || 'Team Member'} · {myProfile.department}
                  </div>
                  <div className="text-xs font-mono text-[#5B586B]">{myProfile.email}</div>
                </div>
              </div>

              {myProfile.pdfFileName && (
                <button
                  type="button"
                  disabled={downloadingId === myProfile.id}
                  onClick={() => void handleDownloadOwnPdf(myProfile)}
                  className="studio-btn-pop px-3.5 py-2 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  {downloadingId === myProfile.id
                    ? 'Downloading...'
                    : `Download My PDF (${myProfile.pdfFileName})`}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-[#14121E]/15 bg-white p-3 text-xs">
              <div>
                <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">Phone</div>
                <div className="font-mono font-bold text-[#14121E] mt-0.5">
                  {myProfile.phone || '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">Join Date</div>
                <div className="font-mono font-bold text-[#14121E] mt-0.5">
                  {myProfile.joinDate || '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">
                  Date of Birth
                </div>
                <div className="font-mono font-bold text-[#14121E] mt-0.5">
                  {myProfile.dateOfBirth || '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">
                  Monthly Salary
                </div>
                <div className="font-mono font-extrabold text-[#0F766E] mt-0.5">
                  {myProfile.monthlySalary > 0
                    ? formatCurrency(myProfile.monthlySalary, currency)
                    : '—'}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">Address</div>
                <div className="font-medium text-[#14121E] mt-0.5">
                  {myProfile.address || '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">
                  Govt ID Ref
                </div>
                <div className="font-mono text-[#14121E] mt-0.5">
                  {myProfile.govtIdRef || '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">
                  Emergency Contact
                </div>
                <div className="text-[#14121E] mt-0.5">
                  {myProfile.emergencyContact || '—'}
                </div>
              </div>
            </div>

            {myProfile.pdfSummaryText && (
              <div className="rounded-xl border border-[#14121E]/15 bg-[#EEF2FF]/60 p-3 text-xs">
                <div className="inline-flex items-center gap-1.5 font-extrabold text-[#4F46E5] mb-1">
                  <FileText className="w-3.5 h-3.5" />
                  Stored PDF Summary
                </div>
                <p className="text-[#14121E] leading-relaxed">{myProfile.pdfSummaryText}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border-2 border-dashed border-[#14121E]/30 bg-[#FAF8F2] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <UserCheck className="w-5 h-5 text-[#6D28D9] shrink-0 mt-0.5" />
              <div>
                <div className="font-display text-sm font-extrabold text-[#14121E]">
                  No personal employee dossier matched to {viewerEmail || viewerName}
                </div>
                <p className="text-xs text-[#5B586B] mt-0.5">
                  {isAdmin
                    ? `There are ${employeeProfiles.length} employee record(s) in the Admin Panel. Add your own email (${viewerEmail || 'your login email'}) in Admin Panel → Employee Database to see your personal card here.`
                    : 'Your personal details and PDF dossier are managed by Admin. Once added with your login email, your private details will appear here automatically.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* My Remaining Leave Quotas + Self-Service Apply for Leave */}
        <div className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
              <CalendarClock className="w-4 h-4 text-[#6D28D9]" />
              My Leave Quotas &amp; Requests
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-[#5B586B] tabular-nums">
                {myQuotas.totalRemainingDays} / {myQuotas.totalAnnualAllowance} days remaining
                {myQuotas.totalPendingDays > 0 ? ` · ${myQuotas.totalPendingDays}d pending` : ''}
              </span>
              {onAddLeaveRequest && (
                <button
                  type="button"
                  onClick={() => {
                    setLStart(todayIso);
                    setLEnd(todayIso);
                    setLDays(1);
                    setLeaveModalOpen(true);
                  }}
                  className="studio-btn-primary px-3 py-1.5 text-xs"
                >
                  <CalendarOff className="w-3.5 h-3.5" />
                  Apply for Leave
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {myQuotas.buckets.map((bucket) => (
              <div
                key={bucket.leaveType}
                className="rounded-xl border-2 border-[#14121E]/20 bg-white p-3 space-y-1"
              >
                <div className="text-[11px] font-extrabold text-[#14121E] truncate">
                  {bucket.leaveType}
                </div>
                <div className="flex items-baseline justify-between gap-1 tabular-nums">
                  <span className="font-display text-lg font-extrabold text-[#0F766E]">
                    {bucket.remainingDays}d left
                  </span>
                  <span className="text-[10px] font-mono text-[#5B586B]">
                    /{bucket.annualAllowance}d
                  </span>
                </div>
                <div className="text-[10px] font-bold text-[#5B586B] tabular-nums">
                  {bucket.approvedDays}d used
                  {bucket.pendingDays > 0 ? ` · ${bucket.pendingDays}d pending` : ''}
                  {bucket.overQuotaDays > 0 ? (
                    <span className="text-[#E11D48]"> · {bucket.overQuotaDays}d unpaid</span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          {/* My Leave History Table */}
          {myLeaveHistory.length > 0 && (
            <div className="rounded-xl border-2 border-[#14121E]/15 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#14121E]/15 bg-[#F5F2EB] text-[10px] font-extrabold uppercase tracking-wider text-[#14121E]">
                      <th className="py-2 px-3">Leave Type</th>
                      <th className="py-2 px-3">Dates</th>
                      <th className="py-2 px-3 text-right">Days</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Notes</th>
                      {isAdmin && <th className="py-2 px-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#14121E]/10">
                    {myLeaveHistory.map((lv) => (
                      <tr key={lv.id}>
                        <td className="py-2 px-3 font-bold text-[#14121E] whitespace-nowrap">
                          {lv.leaveType}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-[#5B586B] whitespace-nowrap">
                          {lv.startDate} → {lv.endDate}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold tabular-nums">
                          {lv.days}d
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`inline-block rounded border border-[#14121E] px-2 py-0.5 text-[10px] font-extrabold capitalize ${
                              lv.status === 'approved'
                                ? 'bg-[#CCFBF1] text-[#0F766E]'
                                : lv.status === 'refused'
                                  ? 'bg-[#FFE4E6] text-[#9F1239]'
                                  : 'bg-[#FEF3C7] text-[#92400E]'
                            }`}
                          >
                            {lv.status}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-[#5B586B] max-w-[200px] truncate">
                          {lv.notes || '—'}
                        </td>
                        {isAdmin && (
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {lv.status === 'pending' && onUpdateLeaveStatus && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onUpdateLeaveStatus(lv.id, 'approved')}
                                    aria-label="Approve leave request"
                                    className="rounded border border-[#14121E] bg-[#0D9488] p-1 text-white"
                                  >
                                    <Check className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onUpdateLeaveStatus(lv.id, 'refused')}
                                    aria-label="Refuse leave request"
                                    className="rounded border border-[#14121E] bg-[#FFE4E6] p-1 text-[#9F1239]"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </>
                              )}
                              {onDeleteLeaveRequest && (
                                <ConfirmDeleteButton
                                  ariaLabel={`Delete leave request ${lv.startDate}`}
                                  onConfirm={() => onDeleteLeaveRequest(lv.id)}
                                  size="xs"
                                />
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* My Monthly Attendance & Payslip Estimate */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                <Clock className="w-4 h-4 text-[#0F766E]" />
                Attendance ({currentMonthYm})
              </div>
              {myAttendanceMonth.activeShiftOpen && (
                <span className="rounded border border-[#14121E] bg-[#CCFBF1] px-2 py-0.5 text-[10px] font-extrabold text-[#0F766E]">
                  Clocked In
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 tabular-nums">
              <div className="rounded-xl border border-[#14121E]/15 bg-white p-2.5">
                <div className="text-[10px] font-bold uppercase text-[#5B586B]">Days</div>
                <div className="font-display text-lg font-extrabold text-[#14121E]">
                  {myAttendanceMonth.daysWorked}
                </div>
              </div>
              <div className="rounded-xl border border-[#14121E]/15 bg-white p-2.5">
                <div className="text-[10px] font-bold uppercase text-[#5B586B]">Hours</div>
                <div className="font-display text-lg font-extrabold text-[#0F766E]">
                  {myAttendanceMonth.totalHours}h
                </div>
              </div>
              <div className="rounded-xl border border-[#14121E]/15 bg-white p-2.5">
                <div className="text-[10px] font-bold uppercase text-[#5B586B]">Avg/Shift</div>
                <div className="font-display text-lg font-extrabold text-[#6D28D9]">
                  {myAttendanceMonth.avgShiftHours}h
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                <Wallet className="w-4 h-4 text-[#6D28D9]" />
                Estimated Monthly Pay
              </div>
              {myPayslipEstimate.monthlySalary > 0 && (
                <button
                  type="button"
                  onClick={() => setSalarySlipOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1 text-[10px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition"
                >
                  <Printer className="w-3 h-3" />
                  Print Slip PDF
                </button>
              )}
            </div>
            {myPayslipEstimate.monthlySalary > 0 ? (
              <div className="grid grid-cols-3 gap-2 tabular-nums">
                <div className="rounded-xl border border-[#14121E]/15 bg-white p-2.5">
                  <div className="text-[10px] font-bold uppercase text-[#5B586B]">Base</div>
                  <div className="font-display text-sm font-extrabold text-[#14121E]">
                    {formatCurrency(myPayslipEstimate.monthlySalary, currency)}
                  </div>
                </div>
                <div className="rounded-xl border border-[#14121E]/15 bg-white p-2.5">
                  <div className="text-[10px] font-bold uppercase text-[#5B586B]">Unpaid Ded.</div>
                  <div className="font-display text-sm font-extrabold text-[#E11D48]">
                    -{formatCurrency(myPayslipEstimate.leaveDeduction, currency)}
                  </div>
                </div>
                <div className="rounded-xl border border-[#14121E]/15 bg-[#D7FF40]/40 p-2.5">
                  <div className="text-[10px] font-bold uppercase text-[#14121E]">Est. Net</div>
                  <div className="font-display text-sm font-extrabold text-[#14121E]">
                    {formatCurrency(myPayslipEstimate.estimatedNetPay, currency)}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#5B586B]">
                Monthly salary estimate will appear here once Admin sets your salary in Employee Database.
              </p>
            )}
          </div>
        </div>

        {/* HR Policy & Leave Guide */}
        <div className="rounded-2xl border-2 border-[#14121E]/20 bg-[#FAF8F2] p-4 space-y-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
            <BookOpen className="w-4 h-4 text-[#6D28D9]" />
            HR Policies &amp; Guidelines
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {HR_POLICY_HIGHLIGHTS.map((p) => (
              <div key={p.id} className="rounded-xl border border-[#14121E]/15 bg-white p-3 space-y-1">
                <div className="text-[10px] font-black uppercase text-[#6D28D9]">{p.badge}</div>
                <div className="font-display text-xs font-extrabold text-[#14121E]">{p.title}</div>
                <p className="text-[11px] text-[#5B586B] leading-snug">{p.detail}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Company Holiday Calendar */}
        <div className="rounded-2xl border-2 border-[#14121E]/20 bg-white p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
              <CalendarDays className="w-4 h-4 text-[#0F766E]" />
              Company Holiday Calendar (2026–2027)
            </div>
            <span className="text-[11px] font-bold text-[#5B586B]">
              {AGENCY_HOLIDAYS.length} scheduled holidays
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {AGENCY_HOLIDAYS.map((hol) => (
              <div
                key={hol.date}
                className="rounded-xl border border-[#14121E]/15 bg-[#FAF8F2] px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#14121E] truncate">{hol.name}</div>
                  <div className="font-mono text-[10px] font-bold text-[#5B586B]">{hol.date}</div>
                </div>
                <span
                  className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase shrink-0 ${
                    hol.type === 'National'
                      ? 'bg-[#E0E7FF] text-[#3730A3]'
                      : hol.type === 'Festival'
                        ? 'bg-[#D7FF40] text-[#14121E]'
                        : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {hol.type}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Team & Private Vault Documents Accessible to Viewer */}
        {visibleVaultDocs.length > 0 && (
          <div className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                <FolderLock className="w-4 h-4 text-[#0F766E]" />
                Accessible Cloud Vault Files ({visibleVaultDocs.length})
              </div>
              <span className="text-[11px] font-bold text-[#5B586B]">
                Team SOPs, Contracts &amp; Self KYC
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {visibleVaultDocs.slice(0, 6).map((vf) => (
                <div
                  key={vf.id}
                  className="rounded-xl border-2 border-[#14121E]/20 bg-white p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-display text-xs font-extrabold text-[#14121E] truncate">
                      {vf.title}
                    </div>
                    <div className="text-[10px] font-bold text-[#5B586B] truncate">
                      {vf.category} ·{' '}
                      {vf.storageType === 'inline'
                        ? formatVaultFileSize(vf.sizeBytes)
                        : 'Cloud Link'}
                    </div>
                  </div>
                  <div className="shrink-0">
                    {vf.storageType === 'url' && isSafeHttpUrl(vf.externalUrl) ? (
                      <a
                        href={vf.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-1 text-[10px] font-extrabold text-[#14121E]"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Open
                      </a>
                    ) : vf.storageType === 'inline' && vf.fileDataUrl ? (
                      <a
                        href={vf.fileDataUrl}
                        download={vf.fileName || `${vf.title}.pdf`}
                        className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#CCFBF1] px-2.5 py-1 text-[10px] font-extrabold text-[#0F766E]"
                      >
                        <Download className="w-3 h-3" />
                        Download
                      </a>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Sales Performance Data (Live Team Competition Leaderboard — Visible to All Employees) */}
      <section className="studio-card overflow-hidden">
        <div className="bg-[#14121E] text-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#D7FF40]">
              <Trophy className="w-3.5 h-3.5" />
              Live Team Competition
            </div>
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-white mt-0.5">
              Sales Performance Data
            </h2>
            <p className="text-xs text-white/75 mt-0.5">
              Real-time competition showing total leads collected, leads currently being worked on, and leads completed across the whole team.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 shrink-0">
            <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-center">
              <div className="text-[10px] font-bold uppercase text-white/70">Collected</div>
              <div className="font-display text-xl font-extrabold text-[#D7FF40] tabular-nums">
                {leaderboard.totalCollected}
              </div>
            </div>
            <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-center">
              <div className="text-[10px] font-bold uppercase text-white/70">Working</div>
              <div className="font-display text-xl font-extrabold text-white tabular-nums">
                {leaderboard.totalWorking}
              </div>
            </div>
            <div className="rounded-xl border border-[#D7FF40] bg-[#D7FF40] px-3 py-2 text-center">
              <div className="text-[10px] font-extrabold uppercase text-[#14121E]">Completed</div>
              <div className="font-display text-xl font-extrabold text-[#14121E] tabular-nums">
                {leaderboard.totalCompleted}
              </div>
            </div>
          </div>
        </div>

        <div className="p-5 space-y-5 bg-white">
          {/* Top 3 Competition Podium */}
          {leaderboard.rows.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {leaderboard.rows.slice(0, 3).map((row, idx) => (
                <div
                  key={row.id}
                  className={`rounded-2xl border-2 p-4 space-y-3 ${podiumStyles[idx]}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-white px-2 py-0.5 font-display text-xs font-extrabold text-[#14121E]">
                      {idx === 0 ? (
                        <Trophy className="w-3.5 h-3.5 text-[#D97706]" />
                      ) : (
                        <Award className="w-3.5 h-3.5 text-[#14121E]" />
                      )}
                      Rank #{row.rank}
                    </span>
                    <span className="font-mono text-xs font-extrabold text-[#14121E]">
                      {row.completionRatePct}% win rate
                    </span>
                  </div>

                  <div>
                    <div className="font-display text-lg font-extrabold text-[#14121E] truncate">
                      {row.employeeName}
                    </div>
                    <div className="text-xs font-bold text-[#14121E]/70">
                      {row.department} {row.periodLabel ? `· ${row.periodLabel}` : ''}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl border-2 border-[#14121E] bg-white p-2 text-center tabular-nums">
                    <div>
                      <div className="text-[9px] font-extrabold uppercase text-[#5B586B]">
                        Collected
                      </div>
                      <div className="font-mono text-sm font-extrabold text-[#14121E]">
                        {row.leadsCollected}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] font-extrabold uppercase text-[#5B586B]">
                        Working
                      </div>
                      <div className="font-mono text-sm font-extrabold text-[#7C3AED]">
                        {row.leadsWorking}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] font-extrabold uppercase text-[#5B586B]">
                        Done
                      </div>
                      <div className="font-mono text-sm font-extrabold text-[#0F766E]">
                        {row.leadsCompleted}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Full Team Competition Table */}
          {leaderboard.rows.length > 0 ? (
            <div className="rounded-2xl border-2 border-[#14121E] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b-2 border-[#14121E] bg-[#F5F2EB] text-[11px] font-extrabold uppercase tracking-wider text-[#14121E]">
                      <th className="py-3 px-4 w-16">Rank</th>
                      <th className="py-3 px-4">Team Member</th>
                      <th className="py-3 px-3 text-right">Leads Collected</th>
                      <th className="py-3 px-3 text-right">Working On</th>
                      <th className="py-3 px-3 text-right">Completed</th>
                      <th className="py-3 px-3 text-right">Calls</th>
                      <th className="py-3 px-4">Target Progress</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#14121E]/15 text-xs bg-white">
                    {leaderboard.rows.map((row) => (
                      <tr key={row.id} className="hover:bg-[#FFFBF4]">
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border-2 border-[#14121E] font-mono text-xs font-extrabold ${
                              row.rank === 1
                                ? 'bg-[#D7FF40] text-[#14121E]'
                                : row.rank <= 3
                                  ? 'bg-[#EDE9FE] text-[#6D28D9]'
                                  : 'bg-white text-[#14121E]'
                            }`}
                          >
                            #{row.rank}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-display font-extrabold text-[#14121E] flex items-center gap-1.5">
                            <span>{row.employeeName}</span>
                            {row.rank === 1 && <Flame className="w-3.5 h-3.5 text-[#FF5C35]" />}
                          </div>
                          <div className="text-[11px] text-[#5B586B]">
                            {row.department}
                            {row.updatedNote ? ` · ${row.updatedNote}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-extrabold text-[#14121E] tabular-nums">
                          {row.leadsCollected}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-[#7C3AED] tabular-nums">
                          {row.leadsWorking}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-extrabold text-[#0F766E] tabular-nums">
                          {row.leadsCompleted}
                          <span className="ml-1 text-[10px] font-normal text-[#5B586B]">
                            ({row.completionRatePct}%)
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-[#14121E] tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Phone className="w-3 h-3 text-[#5B586B]" />
                            {row.callsMade}
                          </span>
                        </td>
                        <td className="py-3 px-4 min-w-[150px]">
                          {row.targetLeads > 0 ? (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10px] font-bold text-[#5B586B]">
                                <span className="inline-flex items-center gap-1">
                                  <Target className="w-3 h-3 text-[#7C3AED]" />
                                  {row.leadsCollected}/{row.targetLeads}
                                </span>
                                <span className="font-mono font-extrabold text-[#14121E]">
                                  {row.targetProgressPct}%
                                </span>
                              </div>
                              <div className="h-2 rounded-full border border-[#14121E] bg-[#F5F2EB] overflow-hidden">
                                <div
                                  className="h-full bg-[#7C3AED] transition-all"
                                  style={{ width: `${row.targetProgressPct}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#5B586B]">Live from Datasheet</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF8F2] p-8 text-center">
              <Trophy className="w-8 h-8 text-[#7C3AED] mx-auto" />
              <p className="font-display text-sm font-extrabold text-[#14121E] mt-2">
                Sales Performance Leaderboard is ready!
              </p>
              <p className="text-xs text-[#5B586B] mt-1 max-w-md mx-auto">
                Add leads in the Lead Datasheet (with &ldquo;Generated By&rdquo;) or log performance updates in Admin Panel to ignite live team competition rankings.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Self-Service Apply for Leave Modal */}
      <Modal
        open={leaveModalOpen}
        onClose={() => setLeaveModalOpen(false)}
        title="Apply for Leave"
      >
        <form onSubmit={handleSubmitSelfLeave} className="space-y-4">
          <div className="rounded-xl border border-[#14121E]/15 bg-[#F5F2EB] px-3 py-2 text-xs">
            <span className="font-bold text-[#5B586B]">Requesting as: </span>
            <span className="font-extrabold text-[#14121E]">
              {matchedIdentity.memberName}
            </span>
            {matchedIdentity.source === 'none' && (
              <p className="text-[11px] text-[#9F1239] mt-1 font-bold">
                Ask Admin/Owner to add your email in Employee Database or name in Team Directory first.
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Start Date</label>
              <input
                type="date"
                required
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
                required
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
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Reason &amp; Handover Note
              </label>
              <textarea
                rows={2}
                value={lNotes}
                onChange={(e) => setLNotes(e.target.value)}
                placeholder="Reason for leave and who is covering your active leads/tasks..."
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
            <button
              type="submit"
              disabled={!matchedIdentity.memberId}
              className="studio-btn-primary px-5 py-2 text-xs disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Submit for Approval
            </button>
          </div>
        </form>
      </Modal>
      <SalarySlipModal
        open={salarySlipOpen}
        onClose={() => setSalarySlipOpen(false)}
        currency={currency}
        employeeName={viewerName}
        employeeProfile={myProfile ?? null}
        attendanceSummary={myAttendanceMonth}
        payslipEstimate={myPayslipEstimate}
        monthLabel={new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
      />
    </div>
  );
}
