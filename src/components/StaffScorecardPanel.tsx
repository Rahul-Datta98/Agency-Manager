import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  MessageCircle,
  PhoneCall,
  Search,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type {
  AttendanceLog,
  DeliverableTask,
  EmployeeProfile,
  FollowUpReminder,
  LeadContact,
  SalesPerformanceRecord,
  TeamMember,
  TimeEntry,
} from '../types/erp';
import { formatCompactTalkTime } from '../utils/callTimerUtils';
import { getLocalDateString } from '../utils/attendanceUtils';
import {
  buildMonthlyStaffScorecard,
  buildScorecardWhatsAppText,
  buildStaffScorecardCsv,
  isScorecardRowForViewer,
  type StaffScorecardRow,
} from '../utils/staffScorecard';

interface StaffScorecardPanelProps {
  agencyName: string;
  isAdminViewer: boolean;
  viewerEmail?: string | null;
  viewerName?: string;
  teamMembers: TeamMember[];
  employeeProfiles: EmployeeProfile[];
  attendanceLogs: AttendanceLog[];
  timeEntries: TimeEntry[];
  tasks: DeliverableTask[];
  followUpReminders: FollowUpReminder[];
  leadContacts: LeadContact[];
  salesPerformance: SalesPerformanceRecord[];
  onNotify?: (msg: string) => void;
}

type SortKey = 'score' | 'calls' | 'hours' | 'tasks';

const GRADE_STYLE: Record<StaffScorecardRow['grade'], string> = {
  'A+': 'bg-[#D7FF40] text-[#14121E] border-[#14121E]',
  A: 'bg-[#CCFBF1] text-[#0F766E] border-[#0F766E]',
  B: 'bg-[#E0E7FF] text-[#3730A3] border-[#3730A3]',
  C: 'bg-[#FFE4E6] text-[#9F1239] border-[#E11D48]',
  New: 'bg-[#F5F2EB] text-[#5B586B] border-[#14121E]/30',
};

export function StaffScorecardPanel({
  agencyName,
  isAdminViewer,
  viewerEmail = null,
  viewerName = '',
  teamMembers,
  employeeProfiles,
  attendanceLogs,
  timeEntries,
  tasks,
  followUpReminders,
  leadContacts,
  salesPerformance,
  onNotify,
}: StaffScorecardPanelProps) {
  const todayIso = useMemo(() => getLocalDateString(new Date()), []);
  const [monthYm, setMonthYm] = useState(() => todayIso.slice(0, 7));
  const [sortBy, setSortBy] = useState<SortKey>('score');
  const [query, setQuery] = useState('');

  const summary = useMemo(
    () =>
      buildMonthlyStaffScorecard({
        monthYm,
        todayIso,
        teamMembers,
        employeeProfiles,
        attendanceLogs,
        timeEntries,
        tasks,
        followUpReminders,
        leadContacts,
        salesPerformance,
      }),
    [
      monthYm,
      todayIso,
      teamMembers,
      employeeProfiles,
      attendanceLogs,
      timeEntries,
      tasks,
      followUpReminders,
      leadContacts,
      salesPerformance,
    ],
  );

  const visibleRows = useMemo(() => {
    const base = isAdminViewer
      ? summary.rows
      : summary.rows.filter((r) => isScorecardRowForViewer(r, viewerEmail, viewerName));

    const q = query.trim().toLowerCase();
    const filtered = q
      ? base.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            r.role.toLowerCase().includes(q) ||
            r.department.toLowerCase().includes(q) ||
            (r.employeeCode || '').toLowerCase().includes(q),
        )
      : base;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'calls') return b.callsLogged - a.callsLogged || b.talkSeconds - a.talkSeconds;
      if (sortBy === 'hours') {
        return (
          Math.max(b.loggedHours, b.attendanceHours) - Math.max(a.loggedHours, a.attendanceHours)
        );
      }
      if (sortBy === 'tasks') return b.tasksCompleted - a.tasksCompleted || a.tasksOverdue - b.tasksOverdue;
      return b.score - a.score || b.callsLogged - a.callsLogged || b.loggedHours - a.loggedHours;
    });
  }, [summary.rows, isAdminViewer, viewerEmail, viewerName, query, sortBy]);

  const handleExportCsv = () => {
    const csv = buildStaffScorecardCsv(visibleRows, monthYm);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `desi-muchads-staff-scorecard-${monthYm}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify?.(`Exported ${visibleRows.length} scorecard rows for ${monthYm}.`);
  };

  const handleCopySummary = async (row: StaffScorecardRow) => {
    const text = buildScorecardWhatsAppText(row, monthYm, agencyName);
    try {
      await navigator.clipboard.writeText(text);
      onNotify?.(`Copied ${row.name}'s monthly scorecard.`);
    } catch {
      onNotify?.('Copy blocked by browser permissions.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="studio-card bg-white p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] text-[#14121E] flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base sm:text-lg font-extrabold text-[#14121E]">
                {isAdminViewer ? 'Monthly Staff Scorecard' : 'My Monthly Scorecard'}
              </h2>
              <p className="text-xs text-[#5B586B]">
                Live blend of CRM calls, talk time, attendance, logged hours, and deliverable completion.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={monthYm}
              onChange={(e) => setMonthYm(e.target.value || todayIso.slice(0, 7))}
              aria-label="Scorecard month"
              className="studio-input text-xs font-mono py-1.5 w-auto"
            />
            {visibleRows.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#CCFBF1] px-3 py-1.5 text-xs font-extrabold text-[#0F766E] hover:bg-[#D7FF40] hover:text-[#14121E] transition"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
          </div>
        </div>

        {/* Team KPI Summary Row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          <div className="rounded-xl border border-[#14121E]/15 bg-[#FFFDF7] px-3 py-2">
            <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[#5B586B]">
              <PhoneCall className="w-3 h-3 text-[#0F766E]" />
              Calls Logged
            </div>
            <div className="font-display text-lg font-black text-[#14121E] tabular-nums">
              {isAdminViewer
                ? summary.totalCalls
                : visibleRows.reduce((s, r) => s + r.callsLogged, 0)}
              <span className="ml-1 text-[10px] font-bold text-[#0F766E]">
                ({isAdminViewer
                  ? summary.totalConnected
                  : visibleRows.reduce((s, r) => s + r.callsConnected, 0)}{' '}
                conn)
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-[#14121E]/15 bg-[#FFFDF7] px-3 py-2">
            <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[#5B586B]">
              <Clock className="w-3 h-3 text-[#7C3AED]" />
              Talk Time
            </div>
            <div className="font-display text-lg font-black text-[#14121E] tabular-nums">
              {formatCompactTalkTime(
                isAdminViewer
                  ? summary.totalTalkSeconds
                  : visibleRows.reduce((s, r) => s + r.talkSeconds, 0),
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[#14121E]/15 bg-[#FFFDF7] px-3 py-2">
            <div className="text-[10px] font-bold uppercase text-[#5B586B]">Logged / Check-In</div>
            <div className="font-display text-lg font-black text-[#14121E] tabular-nums">
              {isAdminViewer
                ? summary.totalLoggedHours
                : visibleRows.reduce((s, r) => s + r.loggedHours, 0)}h
              <span className="ml-1 text-[10px] font-bold text-[#5B586B]">
                / {isAdminViewer
                  ? summary.totalAttendanceHours
                  : visibleRows.reduce((s, r) => s + r.attendanceHours, 0)}h
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-[#14121E]/15 bg-[#FFFDF7] px-3 py-2">
            <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[#5B586B]">
              <CheckCircle2 className="w-3 h-3 text-[#0F766E]" />
              Tasks Done
            </div>
            <div className="font-display text-lg font-black text-[#0F766E] tabular-nums">
              {isAdminViewer
                ? summary.totalTasksCompleted
                : visibleRows.reduce((s, r) => s + r.tasksCompleted, 0)}
              {(isAdminViewer
                ? summary.totalTasksOverdue
                : visibleRows.reduce((s, r) => s + r.tasksOverdue, 0)) > 0 && (
                <span className="ml-1 text-[10px] font-bold text-[#9F1239]">
                  ({isAdminViewer
                    ? summary.totalTasksOverdue
                    : visibleRows.reduce((s, r) => s + r.tasksOverdue, 0)}{' '}
                  late)
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-2 col-span-2 sm:col-span-1">
            <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-[#14121E]">
              <TrendingUp className="w-3 h-3" />
              {isAdminViewer ? 'Avg Score' : 'My Score'}
            </div>
            <div className="font-display text-lg font-black text-[#14121E] tabular-nums">
              {isAdminViewer ? summary.avgScore : (visibleRows[0]?.score ?? 0)}
              <span className="text-xs font-extrabold">/100</span>
            </div>
          </div>
        </div>

        {/* Search & Sort Controls */}
        {isAdminViewer && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-[#5B586B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, role, or dept..."
                className="studio-input text-xs pl-8 py-1.5"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto flex-nowrap pb-0.5">
              {(
                [
                  { id: 'score', label: 'Score' },
                  { id: 'calls', label: 'Calls' },
                  { id: 'hours', label: 'Hours' },
                  { id: 'tasks', label: 'Tasks' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSortBy(opt.id)}
                  className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap transition ${
                    sortBy === opt.id
                      ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                      : 'border-[#14121E]/20 bg-[#F5F2EB] text-[#14121E] hover:bg-[#D7FF40]/60'
                  }`}
                >
                  Sort: {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {visibleRows.length === 0 ? (
        <div className="studio-card bg-white p-8 text-center space-y-2">
          <Sparkles className="w-7 h-7 mx-auto text-[#5B586B]" />
          <div className="font-display text-sm font-extrabold text-[#14121E]">
            No scorecard activity for {monthYm}
          </div>
          <p className="text-xs text-[#5B586B] max-w-md mx-auto">
            {isAdminViewer
              ? 'Once staff log attendance, time entries, CRM calls, or complete deliverables this month, their scores appear here automatically.'
              : 'Your personal monthly scorecard updates automatically when you clock in, log calls, track hours, or finish assigned tasks.'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile-First Card Stack */}
          <div className="md:hidden space-y-2.5">
            {visibleRows.map((row, idx) => {
              const waHref = `https://wa.me/?text=${encodeURIComponent(
                buildScorecardWhatsAppText(row, monthYm, agencyName),
              )}`;
              return (
                <div
                  key={row.key}
                  className="rounded-2xl border-2 border-[#14121E] bg-white p-3.5 shadow-[3px_3px_0_#14121E] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] font-black text-[#5B586B]">
                          #{idx + 1}
                        </span>
                        <h3 className="font-display text-sm font-black text-[#14121E] truncate">
                          {row.name}
                        </h3>
                      </div>
                      <div className="text-[11px] text-[#5B586B] truncate">
                        {row.role} · {row.department}
                        {row.employeeCode ? ` · ${row.employeeCode}` : ''}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-black shrink-0 ${GRADE_STYLE[row.grade]}`}
                    >
                      {row.grade} · {row.score}
                    </span>
                  </div>

                  {/* Progress bar */}
                  <div className="h-2 rounded-full bg-[#F5F2EB] overflow-hidden border border-[#14121E]/15">
                    <div
                      className="h-full bg-[#0F766E] transition-all"
                      style={{ width: `${Math.max(4, row.score)}%` }}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-[#FFFDF7] border border-[#14121E]/15 p-2">
                      <div className="text-[9px] font-bold uppercase text-[#5B586B]">Calls</div>
                      <div className="font-display text-sm font-black text-[#14121E]">
                        {row.callsLogged}
                      </div>
                      <div className="text-[9px] font-mono text-[#0F766E]">
                        {formatCompactTalkTime(row.talkSeconds)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FFFDF7] border border-[#14121E]/15 p-2">
                      <div className="text-[9px] font-bold uppercase text-[#5B586B]">Hours</div>
                      <div className="font-display text-sm font-black text-[#14121E]">
                        {Math.max(row.loggedHours, row.attendanceHours)}h
                      </div>
                      <div className="text-[9px] font-mono text-[#5B586B]">
                        {row.attendanceDays}d {row.lateCheckIns > 0 ? `· ${row.lateCheckIns}L` : ''}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FFFDF7] border border-[#14121E]/15 p-2">
                      <div className="text-[9px] font-bold uppercase text-[#5B586B]">Tasks</div>
                      <div className="font-display text-sm font-black text-[#0F766E]">
                        {row.tasksCompleted}
                      </div>
                      <div className="text-[9px] font-mono text-[#9F1239]">
                        {row.tasksOverdue > 0 ? `${row.tasksOverdue} late` : `${row.tasksActive} open`}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-0.5">
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#25D366] px-3 py-1.5 text-xs font-extrabold text-[#14121E]"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Share WA
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopySummary(row)}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-3 py-1.5 text-xs font-extrabold text-[#14121E]"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop High-Density Table */}
          <div className="hidden md:block studio-card bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="bg-[#F5F2EB] border-b-2 border-[#14121E] text-[10px] font-black uppercase tracking-wider text-[#5B586B]">
                  <tr>
                    <th className="px-3 py-2.5">#</th>
                    <th className="px-3 py-2.5">Team Member</th>
                    <th className="px-3 py-2.5">Score</th>
                    <th className="px-3 py-2.5">Calls / Talk</th>
                    <th className="px-3 py-2.5">Attendance</th>
                    <th className="px-3 py-2.5">Logged Hrs</th>
                    <th className="px-3 py-2.5">Tasks</th>
                    <th className="px-3 py-2.5">Leads</th>
                    <th className="px-3 py-2.5 text-right">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#14121E]/10">
                  {visibleRows.map((row, idx) => {
                    const waHref = `https://wa.me/?text=${encodeURIComponent(
                      buildScorecardWhatsAppText(row, monthYm, agencyName),
                    )}`;
                    return (
                      <tr key={row.key} className="hover:bg-[#FFFDF7]">
                        <td className="px-3 py-2.5 font-mono font-black text-[#5B586B]">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-extrabold text-[#14121E]">{row.name}</div>
                          <div className="text-[10px] text-[#5B586B]">
                            {row.role} · {row.department}
                            {row.employeeCode ? ` · ${row.employeeCode}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-black ${GRADE_STYLE[row.grade]}`}
                          >
                            {row.grade} · {row.score}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono">
                          <div className="font-bold text-[#14121E]">
                            {row.callsLogged}{' '}
                            <span className="text-[10px] text-[#0F766E]">
                              ({row.callsConnected} conn)
                            </span>
                          </div>
                          <div className="text-[10px] text-[#5B586B]">
                            {formatCompactTalkTime(row.talkSeconds)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono">
                          <div className="font-bold text-[#14121E]">
                            {row.attendanceDays}d · {row.attendanceHours}h
                          </div>
                          {row.lateCheckIns > 0 && (
                            <div className="text-[10px] font-bold text-[#9F1239]">
                              {row.lateCheckIns} late
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-mono">
                          <div className="font-bold text-[#14121E]">{row.loggedHours}h</div>
                          <div className="text-[10px] text-[#0F766E]">
                            {row.billableHours}h billable
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono">
                          <div className="font-bold text-[#0F766E]">
                            {row.tasksCompleted} done
                          </div>
                          <div className="text-[10px] text-[#5B586B]">
                            {row.tasksActive} active
                            {row.tasksOverdue > 0 && (
                              <span className="ml-1 font-bold text-[#9F1239]">
                                ({row.tasksOverdue} late)
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono">
                          <span className="font-bold text-[#14121E]">{row.leadsHandled}</span>
                          {row.leadsWon > 0 && (
                            <span className="ml-1 text-[10px] font-bold text-[#0F766E]">
                              ({row.leadsWon} won)
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Share scorecard on WhatsApp"
                              className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-[#14121E] bg-[#25D366] text-[#14121E]"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              title="Copy scorecard text"
                              onClick={() => void handleCopySummary(row)}
                              className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-[#14121E]/25 bg-[#F5F2EB] text-[#14121E] hover:bg-[#D7FF40]"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
