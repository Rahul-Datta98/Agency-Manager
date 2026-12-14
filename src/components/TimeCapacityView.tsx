import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Download,
  Play,
  Plus,
  Square,
  Timer,
  Trash2,
  UserPlus,
  Zap,
} from 'lucide-react';
import type {
  Client,
  CurrencyCode,
  Department,
  TeamMember,
  TeamMemberStatus,
  TimeEntry,
} from '../types/erp';
import { BLUEPRINT_LIMITS, DEPARTMENTS } from '../types/erp';
import {
  computeMemberUtilization,
  formatCurrency,
  generateSafeId,
  sanitizeText,
  toCsv,
} from '../utils/erpCalculations';
import { Modal } from './Modal';

interface TimeCapacityViewProps {
  ownerId: string;
  currency: CurrencyCode;
  clients: Client[];
  teamMembers: TeamMember[];
  timeEntries: TimeEntry[];
  onCreateTimeEntry: (entry: TimeEntry) => Promise<void>;
  onDeleteTimeEntry: (id: string) => Promise<void>;
  onCreateMember: (member: TeamMember) => Promise<void>;
  onDeleteMember: (id: string) => Promise<void>;
}

export function TimeCapacityView({
  ownerId,
  currency,
  clients,
  teamMembers,
  timeEntries,
  onCreateTimeEntry,
  onDeleteTimeEntry,
  onCreateMember,
  onDeleteMember,
}: TimeCapacityViewProps) {
  const [running, setRunning] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [timerClientId, setTimerClientId] = useState(clients[0]?.id ?? '');
  const [timerMemberId, setTimerMemberId] = useState(teamMembers[0]?.id ?? '');
  const [timerTask, setTimerTask] = useState('');
  const [timerBillable, setTimerBillable] = useState(true);

  const [clientFilter, setClientFilter] = useState('all');
  const [memberFilter, setMemberFilter] = useState('all');
  const [billableFilter, setBillableFilter] = useState<'all' | 'billable' | 'non_billable'>('all');

  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [entryForm, setEntryForm] = useState({
    clientId: clients[0]?.id ?? '',
    memberId: teamMembers[0]?.id ?? '',
    taskTitle: '',
    date: '2026-12-12',
    hours: '2',
    billable: true,
    notes: '',
  });

  const [memberForm, setMemberForm] = useState({
    name: '',
    role: '',
    department: 'Creative' as Department,
    weeklyCapacityHours: '40',
    hourlyCostRate: '65',
    billableRate: '185',
    targetUtilization: '78',
    status: 'active' as TeamMemberStatus,
  });

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const utilization = useMemo(
    () => computeMemberUtilization(teamMembers, timeEntries),
    [teamMembers, timeEntries],
  );

  const filteredEntries = useMemo(() => {
    return timeEntries.filter((e) => {
      if (clientFilter !== 'all' && e.clientId !== clientFilter) return false;
      if (memberFilter !== 'all' && e.memberId !== memberFilter) return false;
      if (billableFilter === 'billable' && !e.billable) return false;
      if (billableFilter === 'non_billable' && e.billable) return false;
      return true;
    });
  }, [timeEntries, clientFilter, memberFilter, billableFilter]);

  const totalBillableValue = useMemo(
    () =>
      filteredEntries
        .filter((e) => e.billable)
        .reduce((s, e) => s + e.hours * e.hourlyRate, 0),
    [filteredEntries],
  );
  const totalLoggedHours = useMemo(
    () => Math.round(filteredEntries.reduce((s, e) => s + e.hours, 0) * 10) / 10,
    [filteredEntries],
  );

  const formatTimer = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const quickLogHours = async (hoursToLog: number, labelSuffix?: string) => {
    const client = clients.find((c) => c.id === timerClientId) ?? clients[0];
    const member = teamMembers.find((m) => m.id === timerMemberId) ?? teamMembers[0];
    if (!client || !member) return;

    await onCreateTimeEntry({
      id: generateSafeId('tim'),
      ownerId,
      clientId: client.id,
      clientName: client.name,
      memberId: member.id,
      memberName: member.name,
      taskTitle: sanitizeText(
        timerTask || `Agency Sprint Session${labelSuffix ? ` (${labelSuffix})` : ''}`,
        BLUEPRINT_LIMITS.titleMax,
      ),
      date: '2026-12-12',
      hours: hoursToLog,
      billable: timerBillable,
      hourlyRate: member.billableRate,
      costRate: member.hourlyCostRate,
      notes: labelSuffix ? `Quick-logged ${labelSuffix} from studio timer.` : 'Logged via studio stopwatch.',
    });
  };

  const handleStopAndLog = async () => {
    setRunning(false);
    const hoursLogged = Math.max(0.25, Math.round((elapsedSeconds / 3600) * 4) / 4);
    await quickLogHours(hoursLogged);
    setElapsedSeconds(0);
    setTimerTask('');
  };

  const handleCreateEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = clients.find((c) => c.id === entryForm.clientId);
    const member = teamMembers.find((m) => m.id === entryForm.memberId);
    const hrs = Number(entryForm.hours);
    if (!client || !member) {
      setFormError('Select both a client and a team member.');
      return;
    }
    if (!entryForm.taskTitle.trim()) {
      setFormError('Describe the work performed.');
      return;
    }
    if (!Number.isFinite(hrs) || hrs <= 0 || hrs > 24) {
      setFormError('Hours must be between 0.25 and 24.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await onCreateTimeEntry({
        id: generateSafeId('tim'),
        ownerId,
        clientId: client.id,
        clientName: client.name,
        memberId: member.id,
        memberName: member.name,
        taskTitle: sanitizeText(entryForm.taskTitle, BLUEPRINT_LIMITS.titleMax),
        date: entryForm.date,
        hours: hrs,
        billable: entryForm.billable,
        hourlyRate: member.billableRate,
        costRate: member.hourlyCostRate,
        notes: sanitizeText(entryForm.notes, BLUEPRINT_LIMITS.notesMax),
      });
      setEntryModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberForm.name.trim() || !memberForm.role.trim()) {
      setFormError('Name and role are required.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await onCreateMember({
        id: generateSafeId('mem'),
        ownerId,
        name: sanitizeText(memberForm.name, BLUEPRINT_LIMITS.nameMax),
        role: sanitizeText(memberForm.role, BLUEPRINT_LIMITS.nameMax),
        department: memberForm.department,
        weeklyCapacityHours: Math.max(0, Number(memberForm.weeklyCapacityHours) || 40),
        hourlyCostRate: Math.max(0, Number(memberForm.hourlyCostRate) || 0),
        billableRate: Math.max(0, Number(memberForm.billableRate) || 0),
        targetUtilization: Math.max(0, Math.min(100, Number(memberForm.targetUtilization) || 75)),
        status: memberForm.status,
      });
      setMemberModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    const csv = toCsv(
      ['Date', 'Client', 'Team Member', 'Task', 'Hours', 'Billable', 'Rate', 'Value'],
      filteredEntries.map((e) => [
        e.date,
        e.clientName,
        e.memberName,
        e.taskTitle,
        e.hours,
        e.billable ? 'Yes' : 'No',
        e.hourlyRate,
        e.billable ? e.hours * e.hourlyRate : 0,
      ]),
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'meridian-timesheets.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Studio Header */}
      <div className="studio-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0D9488]">
            <Timer className="w-3.5 h-3.5" />
            <span>Studio Time &amp; Resource Capacity</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#14121E] mt-0.5">
            Timesheets &amp; Utilization
          </h1>
          <p className="text-xs sm:text-sm text-[#5B586B] mt-1 tabular-nums">
            {totalLoggedHours}h logged · {formatCurrency(totalBillableValue, currency)} billable value across{' '}
            {filteredEntries.length} entries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="studio-btn-outline px-3.5 py-2 text-xs"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setMemberModalOpen(true);
            }}
            className="studio-btn-outline px-3.5 py-2 text-xs"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add Member
          </button>
          <button
            type="button"
            onClick={() => {
              setEntryForm((f) => ({
                ...f,
                clientId: clients[0]?.id ?? '',
                memberId: teamMembers[0]?.id ?? '',
              }));
              setFormError(null);
              setEntryModalOpen(true);
            }}
            className="studio-btn-primary px-4 py-2 text-xs"
          >
            <Plus className="w-4 h-4" />
            Log Time
          </button>
        </div>
      </div>

      {/* Live Studio Stopwatch & Quick-Log Presets */}
      <div className="studio-card p-5 bg-[#14121E] text-white space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="rounded-xl border-2 border-[#D7FF40] bg-[#D7FF40]/15 px-4 py-2.5 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#D7FF40]">
                Studio Timer
              </div>
              <div className="font-mono text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
                {formatTimer(elapsedSeconds)}
              </div>
            </div>
            <div>
              <div className="font-display text-base font-extrabold text-white">
                Instant Retainer Burn Tracker
              </div>
              <p className="text-xs text-white/70 mt-0.5">
                Start the live timer or tap a 1-click preset to log billable work directly to your client retainer.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!running ? (
              <button
                type="button"
                onClick={() => setRunning(true)}
                className="studio-btn-pop px-4 py-2 text-xs"
              >
                <Play className="w-3.5 h-3.5" />
                Start Timer
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleStopAndLog()}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-white bg-[#FF5C35] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#e84a23] whitespace-nowrap"
              >
                <Square className="w-3.5 h-3.5" />
                Stop &amp; Save
              </button>
            )}

            <div className="inline-flex items-center gap-1.5 pl-1">
              {[
                { label: '+15m', hrs: 0.25 },
                { label: '+30m', hrs: 0.5 },
                { label: '+1h', hrs: 1 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => void quickLogHours(preset.hrs, preset.label)}
                  className="inline-flex items-center gap-1 rounded-xl border-2 border-white/25 bg-white/10 px-3 py-2 text-xs font-bold text-[#D7FF40] hover:bg-white/20 transition whitespace-nowrap"
                >
                  <Zap className="w-3 h-3" />
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-white/15">
          <select
            value={timerClientId}
            onChange={(e) => setTimerClientId(e.target.value)}
            aria-label="Timer client"
            className="rounded-xl border-2 border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-[#D7FF40]"
          >
            {clients.map((c) => (
              <option key={c.id} value={c.id} className="text-[#14121E]">
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={timerMemberId}
            onChange={(e) => setTimerMemberId(e.target.value)}
            aria-label="Timer team member"
            className="rounded-xl border-2 border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-[#D7FF40]"
          >
            {teamMembers.map((m) => (
              <option key={m.id} value={m.id} className="text-[#14121E]">
                {m.name} ({formatCurrency(m.billableRate, currency)}/h)
              </option>
            ))}
          </select>

          <input
            type="text"
            value={timerTask}
            onChange={(e) => setTimerTask(e.target.value)}
            placeholder="What are you working on?"
            className="rounded-xl border-2 border-white/25 bg-white/10 px-3 py-2 text-xs text-white placeholder:text-white/50 outline-none focus:border-[#D7FF40]"
          />

          <label className="inline-flex items-center gap-2 rounded-xl border-2 border-white/25 bg-white/10 px-3 py-2 text-xs font-bold text-white cursor-pointer">
            <input
              type="checkbox"
              checked={timerBillable}
              onChange={(e) => setTimerBillable(e.target.checked)}
              className="accent-[#D7FF40]"
            />
            Billable Client Hours
          </label>
        </div>
      </div>

      {/* Team Capacity & Utilization Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {utilization.map((u) => {
          const member = teamMembers.find((m) => m.id === u.memberId);
          const overTarget = u.utilizationPct >= u.targetUtilization;
          return (
            <div key={u.memberId} className="studio-card-sm p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-display text-base font-extrabold text-[#14121E]">
                    {u.memberName}
                  </div>
                  <div className="text-xs text-[#5B586B]">
                    {member?.role} · {u.department}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-xs font-mono font-extrabold px-2 py-0.5 rounded-md border border-[#14121E] ${
                      overTarget ? 'bg-[#D7FF40] text-[#14121E]' : 'bg-[#F5F2EB] text-[#14121E]'
                    }`}
                  >
                    {u.utilizationPct}%
                  </span>
                  <button
                    type="button"
                    onClick={() => void onDeleteMember(u.memberId)}
                    aria-label={`Remove ${u.memberName}`}
                    className="p-1 text-[#5B586B] hover:text-[#E11D48]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[11px] font-semibold text-[#5B586B] mb-1 tabular-nums">
                  <span>
                    {u.billableHours}h billable / {u.monthlyCapacityHours}h cap
                  </span>
                  <span>Target {u.targetUtilization}%</span>
                </div>
                <div className="relative w-full h-3 bg-[#F5F2EB] border-2 border-[#14121E] rounded-full overflow-hidden">
                  <div
                    className={`h-full ${overTarget ? 'bg-[#0D9488]' : 'bg-[#7C3AED]'}`}
                    style={{ width: `${Math.min(100, u.utilizationPct)}%` }}
                  />
                  <div
                    title={`Target utilization ${u.targetUtilization}%`}
                    className="absolute top-0 bottom-0 w-0.5 bg-[#14121E]"
                    style={{ left: `${Math.min(98, u.targetUtilization)}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-2 border-t border-[#14121E]/10 tabular-nums">
                <span className="text-[#5B586B]">
                  Billable:{' '}
                  <strong className="text-[#14121E]">
                    {formatCurrency(u.billableValue, currency)}
                  </strong>
                </span>
                <span className="text-[#5B586B]">
                  Cost:{' '}
                  <strong className="text-[#14121E]">
                    {formatCurrency(u.internalCost, currency)}
                  </strong>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Timesheet Ledger Filters & Table */}
      <div className="studio-card overflow-hidden">
        <div className="p-4 border-b-2 border-[#14121E] bg-[#F5F2EB] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#7C3AED]" />
            <h2 className="font-display text-base font-extrabold text-[#14121E]">
              Timesheet Ledger ({filteredEntries.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              aria-label="Filter time entries by client"
              className="studio-input w-auto px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="all">All Clients</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={memberFilter}
              onChange={(e) => setMemberFilter(e.target.value)}
              aria-label="Filter time entries by member"
              className="studio-input w-auto px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="all">All Team</option>
              {teamMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <select
              value={billableFilter}
              onChange={(e) =>
                setBillableFilter(e.target.value as 'all' | 'billable' | 'non_billable')
              }
              aria-label="Filter time entries by billable status"
              className="studio-input w-auto px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="all">All Types</option>
              <option value="billable">Billable Only</option>
              <option value="non_billable">Non-Billable Only</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b-2 border-[#14121E]/15 text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Client &amp; Task</th>
                <th className="py-3 px-4">Member</th>
                <th className="py-3 px-4 text-right">Hours</th>
                <th className="py-3 px-4 text-right">Billable Value</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-[#14121E]/10 text-sm">
              {filteredEntries.map((entry) => (
                <tr key={entry.id} className="hover:bg-[#FFFBF4] transition">
                  <td className="py-3 px-4 font-mono text-xs text-[#5B586B] whitespace-nowrap">
                    {entry.date}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-bold text-[#14121E]">{entry.taskTitle}</div>
                    <div className="text-xs text-[#5B586B]">{entry.clientName}</div>
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold text-[#14121E]">
                    {entry.memberName}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-[#14121E] tabular-nums">
                    {entry.hours}h
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    {entry.billable ? (
                      <span className="font-display font-bold text-[#0D9488]">
                        {formatCurrency(entry.hours * entry.hourlyRate, currency)}
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded border border-[#14121E] bg-[#F5F2EB] text-[#5B586B]">
                        Non-billable
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => void onDeleteTimeEntry(entry.id)}
                      aria-label={`Delete time entry ${entry.taskTitle}`}
                      className="p-1.5 text-[#5B586B] hover:text-[#E11D48]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {filteredEntries.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-[#5B586B]">
                    No timesheet entries match your current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Log Time Modal */}
      <Modal
        open={entryModalOpen}
        onClose={() => setEntryModalOpen(false)}
        title="Log Timesheet Entry"
      >
        <form onSubmit={handleCreateEntry} className="space-y-4">
          {formError && (
            <div className="p-3 text-xs font-semibold text-[#9F1239] bg-[#FFE4E6] border-2 border-[#14121E] rounded-xl">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Client *</label>
              <select
                value={entryForm.clientId}
                onChange={(e) => setEntryForm({ ...entryForm, clientId: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Team Member *</label>
              <select
                value={entryForm.memberId}
                onChange={(e) => setEntryForm({ ...entryForm, memberId: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {teamMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Task / Work Description *
              </label>
              <input
                type="text"
                required
                value={entryForm.taskTitle}
                onChange={(e) => setEntryForm({ ...entryForm, taskTitle: e.target.value })}
                placeholder="e.g. Q1 Paid Social Creative Audit"
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Date</label>
              <input
                type="date"
                value={entryForm.date}
                onChange={(e) => setEntryForm({ ...entryForm, date: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Hours (0.25–24)</label>
              <input
                type="number"
                min="0.25"
                max="24"
                step="0.25"
                value={entryForm.hours}
                onChange={(e) => setEntryForm({ ...entryForm, hours: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#14121E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={entryForm.billable}
                  onChange={(e) => setEntryForm({ ...entryForm, billable: e.target.checked })}
                  className="accent-[#7C3AED]"
                />
                Billable toward client retainer
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEntryModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="studio-btn-primary px-5 py-2 text-xs disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Log Time'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Team Member Modal */}
      <Modal
        open={memberModalOpen}
        onClose={() => setMemberModalOpen(false)}
        title="Add Agency Team Member"
      >
        <form onSubmit={handleCreateMember} className="space-y-4">
          {formError && (
            <div className="p-3 text-xs font-semibold text-[#9F1239] bg-[#FFE4E6] border-2 border-[#14121E] rounded-xl">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={memberForm.name}
                onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Role *</label>
              <input
                type="text"
                required
                value={memberForm.role}
                onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}
                placeholder="e.g. Motion Designer"
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Department</label>
              <select
                value={memberForm.department}
                onChange={(e) =>
                  setMemberForm({ ...memberForm, department: e.target.value as Department })
                }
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
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Weekly Capacity (h)
              </label>
              <input
                type="number"
                min="0"
                max="80"
                value={memberForm.weeklyCapacityHours}
                onChange={(e) =>
                  setMemberForm({ ...memberForm, weeklyCapacityHours: e.target.value })
                }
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
                value={memberForm.hourlyCostRate}
                onChange={(e) => setMemberForm({ ...memberForm, hourlyCostRate: e.target.value })}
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
                value={memberForm.billableRate}
                onChange={(e) => setMemberForm({ ...memberForm, billableRate: e.target.value })}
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
            <button
              type="submit"
              disabled={submitting}
              className="studio-btn-primary px-5 py-2 text-xs disabled:opacity-50"
            >
              {submitting ? 'Adding...' : 'Add Team Member'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
