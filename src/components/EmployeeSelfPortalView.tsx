import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CalendarClock,
  Download,
  ExternalLink,
  FileText,
  Flame,
  FolderLock,
  Lock,
  Phone,
  ShieldCheck,
  Target,
  Trophy,
  UserCheck,
} from 'lucide-react';
import type {
  CurrencyCode,
  EmployeePdfDocument,
  EmployeeProfile,
  LeadContact,
  LeaveRequest,
  SalesPerformanceRecord,
  VaultFile,
} from '../types/erp';
import { formatCurrency, isSafeHttpUrl } from '../utils/erpCalculations';
import {
  buildSalesPerformanceLeaderboard,
  filterVisibleEmployeeProfiles,
} from '../utils/employeeAndReminders';
import { computeLeaveQuotasForEmployee } from '../utils/hrPayroll';
import { filterVisibleVaultFiles, formatVaultFileSize } from '../utils/vaultFiles';

interface EmployeeSelfPortalViewProps {
  currency: CurrencyCode;
  viewerEmail: string | null;
  viewerName: string;
  isAdmin: boolean;
  employeeProfiles: EmployeeProfile[];
  salesPerformance: SalesPerformanceRecord[];
  leadContacts: LeadContact[];
  leaveRequests?: LeaveRequest[];
  vaultFiles?: VaultFile[];
  onFetchEmployeePdf: (empId: string) => Promise<EmployeePdfDocument | null>;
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
  salesPerformance,
  leadContacts,
  leaveRequests = [],
  vaultFiles = [],
  onFetchEmployeePdf,
  onOpenAdminPanel,
  onBack,
  onNotify,
}: EmployeeSelfPortalViewProps) {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // Strict self-only personal profile isolation for non-admin employees
  const myProfiles = useMemo(
    () => filterVisibleEmployeeProfiles(employeeProfiles, viewerEmail, false),
    [employeeProfiles, viewerEmail],
  );
  const myProfile = myProfiles[0] ?? null;

  const myQuotas = useMemo(
    () =>
      computeLeaveQuotasForEmployee({
        employeeId: myProfile?.id,
        employeeName: myProfile?.fullName || viewerName || viewerEmail || 'Team Member',
        leaveRequests,
      }),
    [myProfile, viewerName, viewerEmail, leaveRequests],
  );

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

        {myProfile ? (
          <div className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-4">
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

        {/* My Remaining Leave Quotas */}
        <div className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
              <CalendarClock className="w-4 h-4 text-[#6D28D9]" />
              My Remaining Leave Quotas
            </div>
            <span className="text-[11px] font-bold text-[#5B586B] tabular-nums">
              {myQuotas.totalRemainingDays} / {myQuotas.totalAnnualAllowance} days remaining
              {myQuotas.totalPendingDays > 0 ? ` · ${myQuotas.totalPendingDays}d pending` : ''}
            </span>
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
    </div>
  );
}
