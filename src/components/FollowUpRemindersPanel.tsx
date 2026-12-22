import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Brain,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  Clock,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquareQuote,
  Mic,
  Navigation,
  Pencil,
  PhoneCall,
  Plus,
  RotateCcw,
  Search,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import type {
  Client,
  ClientVisitStatus,
  FollowUpPriority,
  FollowUpReminder,
  LeadContact,
} from '../types/erp';
import { CLIENT_VISIT_STATUSES, FOLLOW_UP_PRIORITIES } from '../types/erp';
import { formatIsoDateLocal, formatNowTimeLocal } from '../utils/calendarUtils';
import { generateSafeId, sanitizeText } from '../utils/erpCalculations';
import {
  computeSnoozedFollowUp,
  evaluateFollowUpReminders,
  formatDisplayTime12h,
  validateDueDateTime,
  type DueTimePresetMode,
  type ReminderUrgency,
} from '../utils/employeeAndReminders';
import {
  buildReminderEmailUrl,
  buildReminderWhatsAppUrl,
  computeEscalatedReminders,
  type AutomationConfig,
} from '../utils/automationEngine';
import { buildSafeTelHref } from '../utils/leadSheetUtils';
import {
  buildDailySalesTargetsSummary,
  buildTemplatedWhatsAppUrl,
  computeNextCallSchedule,
  WHATSAPP_FOLLOW_UP_TEMPLATES,
  type WhatsAppTemplateId,
} from '../utils/salesWorkflowUtils';
import {
  buildCallHistoryStudyDigest,
  getEffectiveCallHistory,
} from '../utils/callNotesUtils';
import {
  detectBestCallWindow,
  extractSmartCallTags,
} from '../utils/smartAutomationSuite';
import { CallHistoryStudyModal } from './CallHistoryStudyModal';
import { CallStatsStrip } from './CallStatsStrip';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { Modal } from './Modal';
import { PowerDialerModal } from './PowerDialerModal';
import { VoiceCallNoteInput } from './VoiceCallNoteInput';
import { VoiceFieldFillButton } from './VoiceFieldFillButton';
import { parseVoiceFollowUpTranscript } from '../utils/voiceQuickAdd';
import { startActiveCallSession } from '../utils/callTimerUtils';

export interface FollowUpReminderPrefill {
  leadId: string;
  businessName: string;
  contactName: string;
  phone: string;
  clientRemarks: string;
}

interface FollowUpRemindersPanelProps {
  ownerId: string;
  agencyName?: string;
  currentUserName: string;
  reminders: FollowUpReminder[];
  leadContacts: LeadContact[];
  clients: Client[];
  automationConfig?: AutomationConfig;
  onLogCallClick?: (targetName: string) => void;
  adminMode?: boolean;
  pendingPrefill?: FollowUpReminderPrefill | null;
  onConsumedPrefill?: () => void;
  onCreateReminder: (reminder: FollowUpReminder) => Promise<void>;
  onUpdateReminder: (id: string, patch: Partial<FollowUpReminder>) => Promise<void>;
  onDeleteReminder: (id: string) => Promise<void>;
  onCreateTaskFromCallTip?: (payload: {
    clientId: string;
    businessName: string;
    title: string;
    notes: string;
    dueDate: string;
  }) => Promise<void> | void;
  onNotify?: (msg: string) => void;
}

const URGENCY_BADGE: Record<ReminderUrgency, { label: string; cls: string }> = {
  overdue: { label: 'OVERDUE · CALL NOW', cls: 'bg-[#FFE4E6] text-[#9F1239] border-[#E11D48]' },
  due_now: { label: 'DUE SOON', cls: 'bg-[#FEF3C7] text-[#92400E] border-[#D97706]' },
  today_later: { label: 'TODAY', cls: 'bg-[#D7FF40] text-[#14121E] border-[#14121E]' },
  upcoming: { label: 'UPCOMING', cls: 'bg-[#E0E7FF] text-[#3730A3] border-[#14121E]' },
  completed: { label: 'COMPLETED', cls: 'bg-[#CCFBF1] text-[#0F766E] border-[#14121E]' },
};

const PRIORITY_BADGE: Record<FollowUpPriority, string> = {
  urgent: 'bg-[#FF5C35] text-white border-[#14121E]',
  normal: 'bg-white text-[#14121E] border-[#14121E]',
  low: 'bg-slate-100 text-slate-600 border-[#14121E]/40',
};

const VISIT_STATUS_BADGE: Record<Exclude<ClientVisitStatus, 'none'>, { label: string; cls: string }> = {
  going_to_visit: {
    label: 'GOING TO VISIT',
    cls: 'bg-[#DBEAFE] text-[#1D4ED8] border-[#1D4ED8]',
  },
  on_visit: {
    label: 'ON VISIT NOW',
    cls: 'bg-[#FEF08A] text-[#92400E] border-[#D97706]',
  },
  visited_client: {
    label: 'VISITED CLIENT',
    cls: 'bg-[#DCFCE7] text-[#166534] border-[#16A34A]',
  },
};

export function FollowUpRemindersPanel({
  ownerId,
  agencyName = 'Desi Muchads',
  currentUserName,
  reminders,
  leadContacts,
  clients,
  automationConfig,
  onLogCallClick,
  adminMode = false,
  pendingPrefill = null,
  onConsumedPrefill,
  onCreateReminder,
  onUpdateReminder,
  onDeleteReminder,
  onCreateTaskFromCallTip,
  onNotify,
}: FollowUpRemindersPanelProps) {
  const now = new Date();
  const todayIso = formatIsoDateLocal(now);
  const nowTime = formatNowTimeLocal(now);
  const [lastCalledReminder, setLastCalledReminder] = useState<FollowUpReminder | null>(null);

  const [filter, setFilter] = useState<'active' | 'overdue' | 'today' | 'upcoming' | 'completed'>(
    'active',
  );
  const [visitFilter, setVisitFilter] = useState<'all' | Exclude<ClientVisitStatus, 'none'>>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FollowUpReminder | null>(null);
  const [studyReminderId, setStudyReminderId] = useState<string | null>(null);
  const [dialerOpen, setDialerOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [waTemplate, setWaTemplate] = useState<WhatsAppTemplateId>('post_call_recap');
  const [showLeaderboard, setShowLeaderboard] = useState(adminMode);
  const [dailyTargets, setDailyTargets] = useState<{ callTarget: number; visitTarget: number }>(() => {
    try {
      const saved = window.localStorage.getItem('desimuchads_daily_sales_targets_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as { callTarget?: number; visitTarget?: number };
        return {
          callTarget: Math.max(1, Math.min(200, Number(parsed.callTarget) || 20)),
          visitTarget: Math.max(1, Math.min(50, Number(parsed.visitTarget) || 3)),
        };
      }
    } catch {
      // ignore storage read error
    }
    return { callTarget: 20, visitTarget: 3 };
  });

  const updateDailyTargets = (patch: Partial<{ callTarget: number; visitTarget: number }>) => {
    setDailyTargets((prev) => {
      const next = {
        callTarget: Math.max(1, Math.min(200, Number(patch.callTarget ?? prev.callTarget) || 20)),
        visitTarget: Math.max(1, Math.min(50, Number(patch.visitTarget ?? prev.visitTarget) || 3)),
      };
      try {
        window.localStorage.setItem('desimuchads_daily_sales_targets_v1', JSON.stringify(next));
      } catch {
        // ignore storage write error
      }
      return next;
    });
  };

  // Inline Due Date & Time Editor state (per reminder card)
  const [editingDueId, setEditingDueId] = useState<string | null>(null);
  const [dueDateDraft, setDueDateDraft] = useState(todayIso);
  const [dueTimeDraft, setDueTimeDraft] = useState('11:00');
  const [dueTimeError, setDueTimeError] = useState<string | null>(null);
  const [savingDueTime, setSavingDueTime] = useState(false);

  const DUE_TIME_PRESETS: { mode: DueTimePresetMode; label: string }[] = [
    { mode: '15m', label: '+15m' },
    { mode: '30m', label: '+30m' },
    { mode: '1h', label: '+1h' },
    { mode: '2h', label: '+2h' },
    { mode: 'today_4pm', label: 'Today 4 PM' },
    { mode: 'tomorrow_11am', label: 'Tomorrow 11 AM' },
  ];

  // Modal Form State
  const [leadId, setLeadId] = useState('');
  const [clientId, setClientId] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [followUpDate, setFollowUpDate] = useState(todayIso);
  const [followUpTime, setFollowUpTime] = useState('11:00');
  const [clientRemarks, setClientRemarks] = useState('');
  const [nextAction, setNextAction] = useState('Follow-up call');
  const [priority, setPriority] = useState<FollowUpPriority>('normal');
  const [assignedTo, setAssignedTo] = useState(currentUserName || 'Team Member');
  const [notifyAdmin, setNotifyAdmin] = useState(true);

  useEffect(() => {
    if (!pendingPrefill) return;
    setEditing(null);
    setLeadId(pendingPrefill.leadId);
    setClientId('');
    setBusinessName(pendingPrefill.businessName);
    setContactName(pendingPrefill.contactName);
    setPhone(pendingPrefill.phone);
    setFollowUpDate(todayIso);
    setFollowUpTime('11:00');
    setClientRemarks(pendingPrefill.clientRemarks);
    setNextAction('Follow-up call');
    setPriority('normal');
    setAssignedTo(currentUserName || 'Team Member');
    setNotifyAdmin(true);
    setFormError(null);
    setModalOpen(true);
    onConsumedPrefill?.();
  }, [pendingPrefill, todayIso, currentUserName, onConsumedPrefill]);

  const evaluated = useMemo(
    () => evaluateFollowUpReminders(reminders, todayIso, nowTime),
    [reminders, todayIso, nowTime],
  );

  const studyReminder = useMemo(
    () => (studyReminderId ? reminders.find((r) => r.id === studyReminderId) ?? null : null),
    [reminders, studyReminderId],
  );

  const escalatedById = useMemo(() => {
    const map = new Map<string, number>();
    if (automationConfig?.adminEscalationEnabled === false) return map;
    const escalated = computeEscalatedReminders(
      reminders,
      todayIso,
      nowTime,
      automationConfig?.escalationThresholdMinutes ?? 30,
    );
    for (const item of escalated) {
      map.set(item.reminder.id, item.overdueMinutes);
    }
    return map;
  }, [reminders, todayIso, nowTime, automationConfig]);

  const targetLeaderboard = useMemo(
    () =>
      buildDailySalesTargetsSummary({
        reminders,
        leadContacts,
        todayIso,
        callTarget: dailyTargets.callTarget,
        visitTarget: dailyTargets.visitTarget,
      }),
    [reminders, leadContacts, todayIso, dailyTargets],
  );

  const emailByReminderKey = useMemo(() => {
    const leadEmailById = new Map<string, string>();
    const clientEmailById = new Map<string, string>();
    for (const l of leadContacts) {
      if (l.email.trim()) leadEmailById.set(l.id, l.email.trim());
    }
    for (const c of clients) {
      if (c.contactEmail.trim()) clientEmailById.set(c.id, c.contactEmail.trim());
    }
    return { leadEmailById, clientEmailById };
  }, [leadContacts, clients]);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return evaluated.items.filter(({ reminder, urgency }) => {
      if (filter === 'active' && urgency === 'completed') return false;
      if (filter === 'overdue' && urgency !== 'overdue' && urgency !== 'due_now') return false;
      if (filter === 'today' && reminder.followUpDate !== todayIso) return false;
      if (filter === 'upcoming' && urgency !== 'upcoming') return false;
      if (filter === 'completed' && urgency !== 'completed') return false;
      if (visitFilter !== 'all' && (reminder.visitStatus ?? 'none') !== visitFilter) return false;
      if (!q) return true;
      return (
        reminder.businessName.toLowerCase().includes(q) ||
        reminder.contactName.toLowerCase().includes(q) ||
        reminder.phone.toLowerCase().includes(q) ||
        reminder.clientRemarks.toLowerCase().includes(q) ||
        (reminder.lastCallStudyBrief || '').toLowerCase().includes(q) ||
        (reminder.callUpdates || []).some(
          (cu) =>
            cu.summaryText.toLowerCase().includes(q) ||
            (cu.clientObjection || '').toLowerCase().includes(q),
        ) ||
        reminder.assignedTo.toLowerCase().includes(q)
      );
    });
  }, [evaluated.items, filter, visitFilter, search, todayIso]);

  const openCreateModal = () => {
    setEditing(null);
    setLeadId('');
    setClientId('');
    setBusinessName('');
    setContactName('');
    setPhone('');
    setFollowUpDate(todayIso);
    setFollowUpTime('11:00');
    setClientRemarks('');
    setNextAction('Follow-up call');
    setPriority('normal');
    setAssignedTo(currentUserName || 'Team Member');
    setNotifyAdmin(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (rem: FollowUpReminder) => {
    setEditing(rem);
    setLeadId(rem.leadId);
    setClientId(rem.clientId);
    setBusinessName(rem.businessName);
    setContactName(rem.contactName);
    setPhone(rem.phone);
    setFollowUpDate(rem.followUpDate);
    setFollowUpTime(rem.followUpTime || '11:00');
    setClientRemarks(rem.clientRemarks);
    setNextAction(rem.nextAction);
    setPriority(rem.priority);
    setAssignedTo(rem.assignedTo);
    setNotifyAdmin(rem.notifyAdmin);
    setFormError(null);
    setModalOpen(true);
  };

  const handlePickLead = (selectedLeadId: string) => {
    setLeadId(selectedLeadId);
    const lead = leadContacts.find((l) => l.id === selectedLeadId);
    if (lead) {
      setClientId('');
      setBusinessName(lead.businessName);
      setContactName(lead.contactPerson);
      setPhone(lead.phone);
      if (!clientRemarks && lead.notes) setClientRemarks(lead.notes);
    }
  };

  const handlePickClient = (selectedClientId: string) => {
    setClientId(selectedClientId);
    const cli = clients.find((c) => c.id === selectedClientId);
    if (cli) {
      setLeadId('');
      setBusinessName(cli.name);
      setContactName(cli.contactName);
      if (!clientRemarks && cli.notes) setClientRemarks(cli.notes);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanBiz = sanitizeText(businessName, 140);
    if (!cleanBiz) {
      setFormError('Enter the client or lead business name.');
      return;
    }
    const dueCheck = validateDueDateTime(followUpDate, followUpTime || '11:00');
    if (!dueCheck.valid) {
      setFormError(dueCheck.error ?? 'Select a valid follow-up date and time.');
      return;
    }

    const payload = {
      leadId: sanitizeText(leadId, 128),
      clientId: sanitizeText(clientId, 128),
      businessName: cleanBiz,
      contactName: sanitizeText(contactName, 100),
      phone: sanitizeText(phone, 40),
      followUpDate: dueCheck.normalizedDate ?? sanitizeText(followUpDate, 20),
      followUpTime: dueCheck.normalizedTime ?? (sanitizeText(followUpTime, 10) || '11:00'),
      clientRemarks: sanitizeText(clientRemarks, 1000),
      nextAction: sanitizeText(nextAction, 200) || 'Follow-up call',
      priority,
      status: editing?.status === 'completed' ? ('upcoming' as const) : (editing?.status ?? ('upcoming' as const)),
      assignedTo: sanitizeText(assignedTo, 100) || currentUserName || 'Team Member',
      createdBy: editing?.createdBy ?? (sanitizeText(currentUserName, 100) || 'Team Member'),
      notifyAdmin,
    };

    if (editing) {
      await onUpdateReminder(editing.id, payload);
      onNotify?.(`Updated follow-up reminder for ${cleanBiz}.`);
    } else {
      await onCreateReminder({
        id: generateSafeId('fup'),
        ownerId,
        ...payload,
      });
      onNotify?.(
        `Scheduled call reminder for ${cleanBiz} on ${payload.followUpDate} at ${formatDisplayTime12h(payload.followUpTime)} (Admin notified).`,
      );
    }
    setModalOpen(false);
  };

  const openInlineDueEditor = (rem: FollowUpReminder) => {
    if (editingDueId === rem.id) {
      setEditingDueId(null);
      setDueTimeError(null);
      return;
    }
    setEditingDueId(rem.id);
    setDueDateDraft(rem.followUpDate || todayIso);
    setDueTimeDraft(rem.followUpTime || '11:00');
    setDueTimeError(null);
  };

  const handleApplyInlinePreset = (mode: DueTimePresetMode) => {
    const next = computeSnoozedFollowUp(mode);
    setDueDateDraft(next.followUpDate);
    setDueTimeDraft(next.followUpTime);
    setDueTimeError(null);
  };

  const handleSaveInlineDueTime = async (rem: FollowUpReminder) => {
    setDueTimeError(null);
    const check = validateDueDateTime(dueDateDraft, dueTimeDraft);
    if (!check.valid || !check.normalizedDate || !check.normalizedTime) {
      setDueTimeError(check.error ?? 'Enter a valid due date and time.');
      return;
    }
    setSavingDueTime(true);
    try {
      await onUpdateReminder(rem.id, {
        followUpDate: check.normalizedDate,
        followUpTime: check.normalizedTime,
        status: rem.status === 'completed' ? 'upcoming' : rem.status,
      });
      setEditingDueId(null);
      onNotify?.(
        `Updated due time for ${rem.businessName} to ${check.normalizedDate} at ${formatDisplayTime12h(check.normalizedTime)}.`,
      );
    } finally {
      setSavingDueTime(false);
    }
  };

  const handleSnooze = async (rem: FollowUpReminder, mode: DueTimePresetMode) => {
    const next = computeSnoozedFollowUp(mode);
    await onUpdateReminder(rem.id, {
      followUpDate: next.followUpDate,
      followUpTime: next.followUpTime,
      status: 'snoozed',
    });
    if (editingDueId === rem.id) {
      setEditingDueId(null);
    }
    onNotify?.(
      `Rescheduled ${rem.businessName} call to ${next.followUpDate} at ${formatDisplayTime12h(next.followUpTime)}.`,
    );
  };

  const handleSetVisitStatus = async (
    rem: FollowUpReminder,
    chosen: Exclude<ClientVisitStatus, 'none'>,
  ) => {
    const currentStatus = rem.visitStatus ?? 'none';
    const nextStatus: ClientVisitStatus = currentStatus === chosen ? 'none' : chosen;
    const actor = sanitizeText(currentUserName, 100) || 'Team Member';
    const nowIso = new Date().toISOString();
    await onUpdateReminder(rem.id, {
      visitStatus: nextStatus,
      visitUpdatedAt: nowIso,
      visitUpdatedBy: actor,
    });
    const labelMap: Record<ClientVisitStatus, string> = {
      none: 'Cleared client visit status',
      going_to_visit: 'Marked Going to Visit',
      on_visit: 'Marked On Visit right now',
      visited_client: 'Marked Visited Client',
    };
    onNotify?.(`${labelMap[nextStatus]} for ${rem.businessName}.`);
  };

  const handleScheduleNextCallDays = async (rem: FollowUpReminder, daysAhead: number) => {
    const next = computeNextCallSchedule(daysAhead, rem.followUpTime || '11:00');
    await onUpdateReminder(rem.id, {
      followUpDate: next.followUpDate,
      followUpTime: next.followUpTime,
      status: 'upcoming',
    });
    if (editingDueId === rem.id) setEditingDueId(null);
    onNotify?.(
      `Next call for ${rem.businessName} auto-scheduled in +${daysAhead}d (${next.followUpDate} at ${formatDisplayTime12h(next.followUpTime)}).`,
    );
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="studio-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#FF5C35]">
            <BellRing className="w-3.5 h-3.5" />
            {adminMode
              ? 'Owner & Admin Live Follow-Up Alert Center'
              : 'Follow-Up & Lead Calling Reminder System'}
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#14121E] mt-0.5">
            {adminMode
              ? 'Client Call Reminders & What Clients Said'
              : 'Scheduled Client Callbacks & Follow-Up Alerts'}
          </h2>
          <p className="text-xs text-[#5B586B] mt-0.5">
            Track exact date &amp; time for every lead follow-up, record what the client said, dial in 1 click, and alert Owners &amp; Admins automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDialerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3.5 py-2.5 text-xs font-extrabold text-[#14121E] shadow-[3px_3px_0_#14121E] hover:brightness-95 transition"
          >
            <Zap className="w-4 h-4" />
            Power Dialer
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="studio-btn-primary px-4 py-2.5 text-xs shrink-0"
          >
            <Plus className="w-4 h-4" />
            Schedule Follow-Up Reminder
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div
          className={`studio-card-sm p-3.5 ${
            evaluated.overdueCount > 0 ? '!bg-[#FFE4E6] !border-[#E11D48]' : ''
          }`}
        >
          <div className="text-[10px] font-extrabold uppercase text-[#9F1239]">
            Overdue Calls
          </div>
          <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
            {evaluated.overdueCount}
          </div>
          <div className="text-[11px] text-[#5B586B]">Immediate callback needed</div>
        </div>
        <div
          className={`studio-card-sm p-3.5 ${
            evaluated.dueNowCount > 0 ? '!bg-[#FEF3C7]' : ''
          }`}
        >
          <div className="text-[10px] font-extrabold uppercase text-[#92400E]">
            Due Within 30m
          </div>
          <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
            {evaluated.dueNowCount}
          </div>
          <div className="text-[11px] text-[#5B586B]">Coming up next</div>
        </div>
        <div className="studio-card-sm p-3.5 bg-[#D7FF40]">
          <div className="text-[10px] font-extrabold uppercase text-[#14121E]">
            Scheduled Today
          </div>
          <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
            {evaluated.todayCount}
          </div>
          <div className="text-[11px] font-bold text-[#14121E]/80">{todayIso}</div>
        </div>
        <div className="studio-card-sm p-3.5">
          <div className="text-[10px] font-extrabold uppercase text-[#5B586B]">
            Admin Alerts Active
          </div>
          <div className="font-display text-2xl font-extrabold text-[#6D28D9] mt-1 tabular-nums">
            {evaluated.adminAlertCount}
          </div>
          <div className="text-[11px] text-[#5B586B]">Notifying Owners &amp; Admins</div>
        </div>
      </div>

      {/* Free Call Timer & Activity Stats Strip */}
      <CallStatsStrip reminders={reminders} todayIso={todayIso} />

      {/* Daily Call & Visit Targets + Owner Leaderboard */}
      <div className="studio-card-sm overflow-hidden bg-white">
        <div className="px-4 py-2.5 bg-[#FAF7F0] border-b border-[#14121E]/15 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowLeaderboard((v) => !v)}
            className="inline-flex items-center gap-2 text-xs font-extrabold text-[#14121E]"
          >
            <Trophy className="w-4 h-4 text-[#7C3AED]" />
            <span>
              Daily Call &amp; Visit Targets ({dailyTargets.callTarget} calls / {dailyTargets.visitTarget} visits)
            </span>
            <span className="rounded bg-[#EDE9FE] px-1.5 py-0.5 text-[10px] font-bold text-[#6D28D9]">
              {showLeaderboard ? 'Hide' : `Leaderboard (${targetLeaderboard.length})`}
            </span>
          </button>

          {adminMode && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-[#5B586B]">
              <label className="inline-flex items-center gap-1">
                Calls/day
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={dailyTargets.callTarget}
                  onChange={(e) => updateDailyTargets({ callTarget: Number(e.target.value) })}
                  className="w-14 rounded-lg border border-[#14121E]/40 bg-white px-2 py-0.5 font-mono text-xs font-bold text-[#14121E]"
                />
              </label>
              <label className="inline-flex items-center gap-1">
                Visits/day
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={dailyTargets.visitTarget}
                  onChange={(e) => updateDailyTargets({ visitTarget: Number(e.target.value) })}
                  className="w-12 rounded-lg border border-[#14121E]/40 bg-white px-2 py-0.5 font-mono text-xs font-bold text-[#14121E]"
                />
              </label>
            </div>
          )}
        </div>

        {showLeaderboard && (
          <div className="p-3.5">
            {targetLeaderboard.length === 0 ? (
              <p className="text-xs text-[#5B586B]">
                No daily call or visit activity logged yet today.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {targetLeaderboard.slice(0, 6).map((row, idx) => (
                  <div
                    key={row.repName}
                    className="rounded-xl border-2 border-[#14121E]/20 bg-[#FFFDF7] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded border border-[#14121E] bg-[#D7FF40] font-mono text-[10px] font-extrabold text-[#14121E] shrink-0">
                          {idx + 1}
                        </span>
                        <span className="text-xs font-extrabold text-[#14121E] truncate">
                          {row.repName}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] font-bold text-[#6D28D9]">
                        {row.overallScore} pts
                      </span>
                    </div>
                    <div className="space-y-1.5 text-[10px] font-bold text-[#5B586B]">
                      <div>
                        <div className="flex justify-between">
                          <span>Calls Done Today</span>
                          <span className="font-mono text-[#14121E]">
                            {row.callsToday}/{row.callTarget} ({row.callPct}%)
                          </span>
                        </div>
                        <div className="mt-0.5 h-1.5 w-full rounded-full bg-[#14121E]/10 overflow-hidden">
                          <div
                            className="h-full bg-[#7C3AED]"
                            style={{ width: `${row.callPct}%` }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between">
                          <span>Visits Completed ({row.visitsActive} active)</span>
                          <span className="font-mono text-[#14121E]">
                            {row.visitsCompleted}/{row.visitTarget} ({row.visitPct}%)
                          </span>
                        </div>
                        <div className="mt-0.5 h-1.5 w-full rounded-full bg-[#14121E]/10 overflow-hidden">
                          <div
                            className="h-full bg-[#0D9488]"
                            style={{ width: `${row.visitPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'active', label: 'All Active' },
              { id: 'overdue', label: `Overdue / Due (${evaluated.overdueCount + evaluated.dueNowCount})` },
              { id: 'today', label: `Today (${evaluated.todayCount})` },
              { id: 'upcoming', label: 'Upcoming' },
              { id: 'completed', label: 'Completed' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-xl border-2 border-[#14121E] px-3 py-1.5 text-xs font-extrabold transition ${
                filter === f.id
                  ? 'bg-[#14121E] text-[#D7FF40]'
                  : 'bg-white text-[#14121E] hover:bg-[#F5F2EB]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[#5B586B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client, phone, remarks..."
            aria-label="Search follow-up reminders"
            className="studio-input !pl-8 !py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Client Visit Stage Filter Strip */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border-2 border-[#14121E]/20 bg-[#FAF8F2] px-3 py-2">
        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mr-1">
          <MapPin className="w-3 h-3 text-[#1D4ED8]" />
          Visit Stage:
        </span>
        {(
          [
            { id: 'all', label: 'All Visits' },
            ...CLIENT_VISIT_STATUSES.map((s) => ({ id: s.value, label: s.label })),
          ] as const
        ).map((vf) => (
          <button
            key={vf.id}
            type="button"
            onClick={() => setVisitFilter(vf.id)}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
              visitFilter === vf.id
                ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                : 'border-[#14121E]/25 bg-white text-[#14121E] hover:bg-[#D7FF40]/40'
            }`}
          >
            {vf.label}
          </button>
        ))}

        <div className="w-full sm:w-auto sm:ml-auto flex items-center gap-1.5 pt-1 sm:pt-0">
          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#0F766E]">
            <MessageCircle className="w-3 h-3" />
            WA Template:
          </span>
          <select
            aria-label="Select WhatsApp follow-up template"
            value={waTemplate}
            onChange={(e) => setWaTemplate(e.target.value as WhatsAppTemplateId)}
            className="rounded-lg border border-[#14121E]/40 bg-white px-2 py-1 text-[11px] font-extrabold text-[#14121E]"
          >
            {WHATSAPP_FOLLOW_UP_TEMPLATES.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Category 2: Post-Call Quick Log Prompt */}
      {lastCalledReminder && (
        <div
          role="region"
          aria-label="Post-call reminder summary prompt"
          className="rounded-2xl border-2 border-[#14121E] bg-[#D7FF40] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[4px_4px_0_#14121E]"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <PhoneCall className="w-4 h-4 text-[#14121E] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-[#14121E]">
                Just called {lastCalledReminder.businessName}?
              </div>
              <p className="text-[11px] font-semibold text-[#14121E]/80">
                Update what the client said, set the next due time, or mark this callback done.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setStudyReminderId(lastCalledReminder.id);
                setLastCalledReminder(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#14121E] px-3 py-1.5 text-xs font-extrabold text-[#D7FF40]"
            >
              <Mic className="w-3.5 h-3.5" />
              Log Call Update (Voice)
            </button>
            <button
              type="button"
              onClick={() => {
                openEditModal(lastCalledReminder);
                setLastCalledReminder(null);
              }}
              className="rounded-xl border-2 border-[#14121E] bg-white px-2.5 py-1.5 text-xs font-extrabold text-[#14121E]"
            >
              Edit Reminder
            </button>
            <button
              type="button"
              onClick={() => {
                void onUpdateReminder(lastCalledReminder.id, { status: 'completed' });
                setLastCalledReminder(null);
              }}
              className="rounded-xl border-2 border-[#14121E] bg-white px-2.5 py-1.5 text-xs font-extrabold text-[#14121E]"
            >
              Mark Done
            </button>
            <button
              type="button"
              onClick={() => setLastCalledReminder(null)}
              aria-label="Dismiss reminder post-call prompt"
              className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Reminder Cards */}
      {visibleItems.length === 0 ? (
        <div className="studio-card p-10 text-center space-y-3">
          <div className="mx-auto h-12 w-12 rounded-2xl border-2 border-[#14121E] bg-[#FEF3C7] flex items-center justify-center">
            <CalendarClock className="w-6 h-6 text-[#D97706]" />
          </div>
          <p className="font-display text-base font-extrabold text-[#14121E]">
            {reminders.length === 0
              ? 'No follow-up call reminders scheduled yet'
              : 'No reminders match this filter'}
          </p>
          <p className="text-xs text-[#5B586B] max-w-md mx-auto">
            Click &ldquo;Schedule Follow-Up Reminder&rdquo; above (or tap the reminder bell on any row in the Lead Datasheet) to log what the client said and set an alert for Admin &amp; Owners.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visibleItems.map(({ reminder: rem, urgency }) => {
            const telHref = buildSafeTelHref(rem.phone);
            const badge = URGENCY_BADGE[urgency];
            const isCompleted = rem.status === 'completed';
            const escalatedMinutes = escalatedById.get(rem.id);
            const showTemplates = automationConfig?.whatsappEmailTemplatesEnabled !== false;
            const waTemplateUrl = showTemplates
              ? (buildTemplatedWhatsAppUrl(rem.phone, waTemplate, {
                  contactName: rem.contactName,
                  businessName: rem.businessName,
                  agencyName,
                  senderName: currentUserName || 'Team',
                  nextDate: rem.followUpDate,
                  nextTime: rem.followUpTime ? formatDisplayTime12h(rem.followUpTime) : undefined,
                }) ?? buildReminderWhatsAppUrl(rem, agencyName))
              : null;
            const contactEmail =
              (rem.leadId && emailByReminderKey.leadEmailById.get(rem.leadId)) ||
              (rem.clientId && emailByReminderKey.clientEmailById.get(rem.clientId)) ||
              '';
            const emailTemplateUrl = showTemplates
              ? buildReminderEmailUrl(rem, agencyName, contactEmail)
              : null;
            const callHistory = getEffectiveCallHistory(rem);
            const callDigest = buildCallHistoryStudyDigest(rem);

            return (
              <div
                key={rem.id}
                className={`studio-card p-4 bg-white flex flex-col justify-between gap-3 ${
                  urgency === 'overdue' ? '!border-[#E11D48] bg-[#FFF8F9]' : ''
                }`}
              >
                <div className="space-y-3">
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        {escalatedMinutes !== undefined && (
                          <span className="rounded-md border border-[#14121E] bg-[#E11D48] px-2 py-0.5 text-[10px] font-extrabold uppercase text-white">
                            ESCALATED · {escalatedMinutes >= 60 ? `${Math.floor(escalatedMinutes / 60)}h` : `${escalatedMinutes}m`} OVERDUE
                          </span>
                        )}
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase ${PRIORITY_BADGE[rem.priority]}`}
                        >
                          {rem.priority}
                        </span>
                        {rem.notifyAdmin && (
                          <span className="rounded-md border border-[#14121E]/30 bg-[#EDE9FE] px-1.5 py-0.5 text-[10px] font-bold text-[#6D28D9]">
                            Admin Alert ON
                          </span>
                        )}
                        {rem.visitStatus && rem.visitStatus !== 'none' && (
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase ${VISIT_STATUS_BADGE[rem.visitStatus].cls}`}
                          >
                            {VISIT_STATUS_BADGE[rem.visitStatus].label}
                          </span>
                        )}
                      </div>
                      <h3 className="font-display text-base font-extrabold text-[#14121E] mt-1.5 truncate">
                        {rem.businessName}
                      </h3>
                      <div className="text-xs text-[#5B586B] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {rem.contactName && <span className="font-bold text-[#14121E]">{rem.contactName}</span>}
                        {rem.phone && <span className="font-mono font-bold">{rem.phone}</span>}
                        {rem.assignedTo && <span>· Rep: {rem.assignedTo}</span>}
                      </div>
                    </div>

                    {/* Clickable Exact Date & Time Badge -> Opens Inline Due Time Editor */}
                    <button
                      type="button"
                      onClick={() => openInlineDueEditor(rem)}
                      aria-label={`Edit due time for ${rem.businessName}`}
                      aria-expanded={editingDueId === rem.id}
                      title="Click to edit due date & time"
                      className={`rounded-xl border-2 border-[#14121E] px-2.5 py-1.5 text-right shrink-0 transition cursor-pointer ${
                        editingDueId === rem.id
                          ? 'bg-[#D7FF40] shadow-[2px_2px_0_#14121E]'
                          : 'bg-[#F5F2EB] hover:bg-[#D7FF40]'
                      }`}
                    >
                      <div className="font-mono text-xs font-extrabold text-[#14121E]">
                        {rem.followUpDate}
                      </div>
                      <div className="inline-flex items-center gap-1 font-mono text-[11px] font-extrabold text-[#6D28D9]">
                        <Clock className="w-3 h-3" />
                        <span>{formatDisplayTime12h(rem.followUpTime || '11:00')}</span>
                        <Pencil className="w-2.5 h-2.5 text-[#14121E]/70 ml-0.5" />
                      </div>
                    </button>
                  </div>

                  {/* Inline Due Date & Time Editor */}
                  {editingDueId === rem.id && (
                    <div
                      role="region"
                      aria-label={`Due time editor for ${rem.businessName}`}
                      className="rounded-xl border-2 border-[#14121E] bg-[#FAF6EC] p-3 space-y-2.5 shadow-[2px_2px_0_#14121E]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#14121E]">
                          <Clock className="w-3.5 h-3.5 text-[#6D28D9]" />
                          Edit Due Date &amp; Time
                        </span>
                        <span className="rounded-md border border-[#14121E]/30 bg-white px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#6D28D9]">
                          {dueDateDraft || '—'} · {formatDisplayTime12h(dueTimeDraft)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-extrabold uppercase text-[#5B586B] mb-1">
                            Due Date
                          </label>
                          <input
                            type="date"
                            aria-label={`Due date for ${rem.businessName}`}
                            value={dueDateDraft}
                            onChange={(e) => {
                              setDueDateDraft(e.target.value);
                              setDueTimeError(null);
                            }}
                            className="studio-input !py-1.5 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-extrabold uppercase text-[#5B586B] mb-1">
                            Due Time
                          </label>
                          <input
                            type="time"
                            aria-label={`Due time for ${rem.businessName}`}
                            value={dueTimeDraft}
                            onChange={(e) => {
                              setDueTimeDraft(e.target.value);
                              setDueTimeError(null);
                            }}
                            className="studio-input !py-1.5 text-xs font-mono"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-extrabold uppercase text-[#5B586B] mr-0.5">
                          Quick Set:
                        </span>
                        {DUE_TIME_PRESETS.map((preset) => (
                          <button
                            key={preset.mode}
                            type="button"
                            onClick={() => handleApplyInlinePreset(preset.mode)}
                            className="rounded-lg border border-[#14121E] bg-white px-2 py-0.5 text-[11px] font-bold text-[#14121E] hover:bg-[#D7FF40] transition"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      {dueTimeError && (
                        <div
                          role="alert"
                          className="rounded-lg border border-[#E11D48] bg-[#FFE4E6] px-2.5 py-1.5 text-[11px] font-bold text-[#9F1239]"
                        >
                          {dueTimeError}
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDueId(null);
                            setDueTimeError(null);
                          }}
                          className="studio-btn-outline px-3 py-1 text-[11px]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingDueTime}
                          onClick={() => void handleSaveInlineDueTime(rem)}
                          className="studio-btn-primary px-3.5 py-1 text-[11px] disabled:opacity-60"
                        >
                          {savingDueTime ? 'Saving...' : 'Save Due Time'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* What the Client Said Box + Call History Study Preview */}
                  <div className="rounded-xl border-2 border-[#14121E]/20 bg-[#FFFDF7] p-3 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#6D28D9]">
                        <MessageSquareQuote className="w-3.5 h-3.5" />
                        What the Client Said
                      </div>
                      <button
                        type="button"
                        onClick={() => setStudyReminderId(rem.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#14121E]/30 bg-[#EDE9FE] px-2 py-0.5 text-[10px] font-extrabold text-[#6D28D9] hover:bg-[#D7FF40] hover:text-[#14121E] transition"
                      >
                        <Brain className="w-3 h-3" />
                        {callHistory.length} Call{callHistory.length === 1 ? '' : 's'} · Study
                      </button>
                    </div>
                    <p className="text-xs font-medium text-[#14121E] leading-relaxed whitespace-pre-wrap">
                      {callDigest.latestSummary || rem.clientRemarks || 'No client remarks logged yet.'}
                    </p>
                    {rem.lastCallStudyBrief && (
                      <div className="rounded-lg border border-[#7C3AED]/25 bg-[#FAF5FF] px-2 py-1 text-[11px] font-semibold text-[#4C1D95] leading-snug line-clamp-2">
                        <span className="font-extrabold">Study Tip:</span> {rem.lastCallStudyBrief}
                      </div>
                    )}
                    {rem.nextAction && (
                      <div className="text-[11px] font-bold text-[#0F766E] pt-0.5">
                        Next Step: {rem.nextAction}
                      </div>
                    )}
                    {(() => {
                      const bestWindow = detectBestCallWindow(rem);
                      const tags = extractSmartCallTags(
                        `${rem.clientRemarks} ${rem.lastCallStudyBrief || ''} ${rem.nextAction}`,
                      );
                      if (!bestWindow && tags.length === 0) return null;
                      return (
                        <div className="flex flex-wrap items-center gap-1 pt-1">
                          {bestWindow && (
                            <span className="rounded bg-[#CCFBF1] px-1.5 py-0.5 text-[10px] font-bold text-[#0F766E]">
                              Best: {bestWindow}
                            </span>
                          )}
                          {tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded bg-[#EDE9FE] px-1.5 py-0.5 text-[10px] font-bold text-[#6D28D9]"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Client Visit Status Section (Going to Visit / On Visit / Visited Client) */}
                  <div
                    role="group"
                    aria-label={`Client visit status for ${rem.businessName}`}
                    className="rounded-xl border-2 border-[#14121E]/25 bg-[#F8FAFC] p-2.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#14121E]">
                        <MapPin className="w-3.5 h-3.5 text-[#1D4ED8]" />
                        Client Visit Status (After Call)
                      </span>
                      {rem.visitStatus && rem.visitStatus !== 'none' && (
                        <span className="text-[10px] font-bold text-[#5B586B]">
                          {rem.visitUpdatedBy ? `By ${rem.visitUpdatedBy}` : 'Updated'}
                          {rem.visitUpdatedAt
                            ? ` · ${new Date(rem.visitUpdatedAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}`
                            : ''}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        aria-pressed={rem.visitStatus === 'going_to_visit'}
                        onClick={() => void handleSetVisitStatus(rem, 'going_to_visit')}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border-2 px-2.5 py-1.5 text-xs font-extrabold transition ${
                          rem.visitStatus === 'going_to_visit'
                            ? 'border-[#14121E] bg-[#DBEAFE] text-[#1D4ED8] shadow-[2px_2px_0_#14121E]'
                            : 'border-[#14121E]/30 bg-white text-[#14121E] hover:border-[#14121E] hover:bg-[#EFF6FF]'
                        }`}
                      >
                        <Navigation className="w-3.5 h-3.5 shrink-0" />
                        <span>Going to Visit</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={rem.visitStatus === 'on_visit'}
                        onClick={() => void handleSetVisitStatus(rem, 'on_visit')}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border-2 px-2.5 py-1.5 text-xs font-extrabold transition ${
                          rem.visitStatus === 'on_visit'
                            ? 'border-[#14121E] bg-[#FEF08A] text-[#92400E] shadow-[2px_2px_0_#14121E]'
                            : 'border-[#14121E]/30 bg-white text-[#14121E] hover:border-[#14121E] hover:bg-[#FEFCE8]'
                        }`}
                      >
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>On Visit</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={rem.visitStatus === 'visited_client'}
                        onClick={() => void handleSetVisitStatus(rem, 'visited_client')}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border-2 px-2.5 py-1.5 text-xs font-extrabold transition ${
                          rem.visitStatus === 'visited_client'
                            ? 'border-[#14121E] bg-[#DCFCE7] text-[#166534] shadow-[2px_2px_0_#14121E]'
                            : 'border-[#14121E]/30 bg-white text-[#14121E] hover:border-[#14121E] hover:bg-[#F0FDF4]'
                        }`}
                      >
                        <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>Visited Client</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Action Bar: 1-Click Call + Complete + Edit Due Time + Snooze + Edit + Delete */}
                <div className="pt-2 border-t border-[#14121E]/15 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {telHref && (
                      <a
                        href={telHref}
                        onClick={() => {
                          startActiveCallSession({
                            businessName: rem.businessName,
                            contactName: rem.contactName,
                            phone: rem.phone,
                            reminderId: rem.id,
                            leadId: rem.leadId || undefined,
                            clientId: rem.clientId || undefined,
                            source: 'follow_ups',
                          });
                          onLogCallClick?.(rem.businessName);
                          if (automationConfig?.postCallSummaryPrompt !== false) {
                            setLastCalledReminder(rem);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#22C55E] px-3 py-1.5 text-xs font-extrabold text-white shadow-[2px_2px_0_#14121E] hover:brightness-95 transition"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        Call Now
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setStudyReminderId(rem.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#7C3AED] px-2.5 py-1.5 text-xs font-extrabold text-white shadow-[2px_2px_0_#14121E] hover:brightness-105 transition"
                      title="Log a call update with Voice Input (Hinglish, Bengali, Hindi, English) and study all past calls"
                    >
                      <Mic className="w-3.5 h-3.5" />
                      Call Notes &amp; Voice
                    </button>
                    {waTemplateUrl && (
                      <a
                        href={waTemplateUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Send pre-filled WhatsApp follow-up to ${rem.businessName}`}
                        aria-label={`WhatsApp follow-up ${rem.businessName}`}
                        className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#CCFBF1] px-2.5 py-1.5 text-xs font-extrabold text-[#0F766E] hover:brightness-95 transition"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                    )}
                    {emailTemplateUrl && (
                      <a
                        href={emailTemplateUrl}
                        title={`Send pre-filled Email follow-up to ${rem.businessName}`}
                        aria-label={`Email follow-up ${rem.businessName}`}
                        className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-white px-2.5 py-1.5 text-xs font-extrabold text-[#14121E] hover:bg-[#F5F2EB] transition"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Email
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateReminder(rem.id, {
                          status: isCompleted ? 'upcoming' : 'completed',
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] px-2.5 py-1.5 text-xs font-extrabold transition ${
                        isCompleted
                          ? 'bg-white text-[#14121E] hover:bg-[#F5F2EB]'
                          : 'bg-[#D7FF40] text-[#14121E] hover:brightness-95'
                      }`}
                    >
                      {isCompleted ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reopen
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Mark Done
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openInlineDueEditor(rem)}
                      aria-label={`Change due time for ${rem.businessName}`}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-extrabold transition ${
                        editingDueId === rem.id
                          ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                          : 'border-[#14121E] bg-[#EDE9FE] text-[#4C1D95] hover:bg-[#D7FF40] hover:text-[#14121E]'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      Due Time
                    </button>
                    {!isCompleted && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleSnooze(rem, '1h')}
                          className="rounded-lg border border-[#14121E]/40 bg-white px-2 py-1 text-[11px] font-bold text-[#14121E] hover:bg-[#F5F2EB]"
                        >
                          +1h
                        </button>
                        {([1, 3, 7] as const).map((days) => (
                          <button
                            key={days}
                            type="button"
                            title={`Auto-schedule next call in +${days} day${days === 1 ? '' : 's'}`}
                            onClick={() => void handleScheduleNextCallDays(rem, days)}
                            className="rounded-lg border border-[#14121E]/40 bg-[#FAF7F0] px-2 py-1 text-[11px] font-bold text-[#14121E] hover:bg-[#D7FF40]"
                          >
                            +{days}d
                          </button>
                        ))}
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(rem)}
                      aria-label={`Edit reminder for ${rem.businessName}`}
                      title="Update client remarks or reschedule"
                      className="rounded-lg border-2 border-[#14121E] bg-[#F5F2EB] p-1.5 text-[#14121E] hover:bg-[#D7FF40]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <ConfirmDeleteButton
                      ariaLabel={`Delete reminder for ${rem.businessName}`}
                      onConfirm={() => onDeleteReminder(rem.id)}
                      size="xs"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Follow-Up Reminder Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? `Update Follow-Up · ${editing.businessName}`
            : 'Schedule Follow-Up & Calling Reminder'
        }
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4" noValidate>
          {formError && (
            <div
              role="alert"
              className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] p-3 text-xs font-bold text-[#9F1239] flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {formError}
            </div>
          )}

          {!editing && (leadContacts.length > 0 || clients.length > 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-[#14121E]/20 bg-[#FAF8F2] p-3">
              <div>
                <label className="block text-[11px] font-bold text-[#5B586B] mb-1">
                  Pick from Lead Datasheet (Optional)
                </label>
                <select
                  value={leadId}
                  onChange={(e) => handlePickLead(e.target.value)}
                  className="studio-input text-xs"
                >
                  <option value="">-- Choose a lead --</option>
                  {leadContacts.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.businessName} {l.phone ? `(${l.phone})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#5B586B] mb-1">
                  Or Pick Existing Client
                </label>
                <select
                  value={clientId}
                  onChange={(e) => handlePickClient(e.target.value)}
                  className="studio-input text-xs"
                >
                  <option value="">-- Choose a client --</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="rounded-xl border-2 border-dashed border-[#14121E]/20 bg-[#FAF8F2] p-2.5">
            <VoiceFieldFillButton
              label="Voice Fill Follow-Up"
              hint='Try: "Follow up Roast Club contact Riya phone 9876543210 tomorrow regarding Reels deck"'
              compact
              onTranscript={(txt) => {
                const parsed = parseVoiceFollowUpTranscript(txt, todayIso);
                if (parsed.businessName) setBusinessName(parsed.businessName);
                if (parsed.contactName) setContactName(parsed.contactName);
                if (parsed.phone) setPhone(parsed.phone);
                if (parsed.followUpDate) setFollowUpDate(parsed.followUpDate);
                if (parsed.clientRemarks) {
                  setClientRemarks((prev) =>
                    prev.trim() ? `${prev.trim()} ${parsed.clientRemarks}` : parsed.clientRemarks,
                  );
                }
                return parsed.filledFields;
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Client / Business Name *
              </label>
              <input
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g., Chai Craft Cafe"
                className="studio-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Contact Person
              </label>
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="e.g., Ritu Verma"
                className="studio-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Phone Number (for 1-Click Call)
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="studio-input text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Assigned Caller / Rep
              </label>
              <input
                type="text"
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                placeholder="Rep name"
                className="studio-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Next Follow-Up Date *
              </label>
              <input
                type="date"
                value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)}
                className="studio-input text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Follow-Up Due Time *{' '}
                <span className="font-mono font-extrabold text-[#6D28D9]">
                  ({formatDisplayTime12h(followUpTime)})
                </span>
              </label>
              <input
                type="time"
                value={followUpTime}
                onChange={(e) => setFollowUpTime(e.target.value)}
                className="studio-input text-xs font-mono"
              />
            </div>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-extrabold uppercase text-[#5B586B] mr-0.5">
                Quick Due Time:
              </span>
              {DUE_TIME_PRESETS.map((preset) => (
                <button
                  key={preset.mode}
                  type="button"
                  onClick={() => {
                    const next = computeSnoozedFollowUp(preset.mode);
                    setFollowUpDate(next.followUpDate);
                    setFollowUpTime(next.followUpTime);
                  }}
                  className="rounded-lg border border-[#14121E] bg-[#FAF8F2] px-2.5 py-1 text-[11px] font-bold text-[#14121E] hover:bg-[#D7FF40] transition"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as FollowUpPriority)}
                className="studio-input text-xs"
              >
                {FOLLOW_UP_PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Next Action</label>
              <input
                type="text"
                value={nextAction}
                onChange={(e) => setNextAction(e.target.value)}
                placeholder="e.g., Send revised reels quotation"
                className="studio-input text-xs"
              />
            </div>
            <div className="sm:col-span-2 space-y-2">
              <label className="block text-xs font-bold text-[#14121E]">
                What the Client Said (Call Notes &amp; Remarks) *
              </label>
              <VoiceCallNoteInput
                businessName={businessName || 'Client'}
                contactName={contactName}
                currentText={clientRemarks}
                compact
                onNotify={onNotify}
                onConverted={(res) => {
                  setClientRemarks((prev) =>
                    prev.trim() ? `${prev.trim()} ${res.summaryText}` : res.summaryText,
                  );
                  if (res.nextAction && (!nextAction.trim() || nextAction === 'Follow-up call')) {
                    setNextAction(res.nextAction);
                  }
                  if (res.suggestedOutcome === 'objection' || res.suggestedOutcome === 'interested') {
                    setPriority('urgent');
                  }
                }}
              />
              <textarea
                rows={3}
                value={clientRemarks}
                onChange={(e) => setClientRemarks(e.target.value)}
                placeholder="e.g., Client asked for 30K/month Meta Ads + 12 Reels package and requested a callback at 4:30 PM after discussing with co-founder..."
                className="studio-input text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#14121E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyAdmin}
                  onChange={(e) => setNotifyAdmin(e.target.checked)}
                  className="h-4 w-4 rounded border-[#14121E]"
                />
                Send live notification alert to Admin Panel &amp; Owners when due
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" className="studio-btn-primary px-5 py-2 text-xs">
              {editing ? 'Save Reminder' : 'Save & Alert Admin'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Full Call History Timeline, Voice Input & AI Study Modal */}
      <CallHistoryStudyModal
        reminder={studyReminder}
        agencyName={agencyName}
        currentUserName={currentUserName}
        onClose={() => setStudyReminderId(null)}
        onUpdateReminder={onUpdateReminder}
        onCreateTaskFromCallTip={onCreateTaskFromCallTip}
        onNotify={onNotify}
      />

      {/* Focused Power Dialer Queue Mode */}
      <PowerDialerModal
        open={dialerOpen}
        reminders={reminders}
        agencyName={agencyName}
        currentUserName={currentUserName}
        todayIso={todayIso}
        onClose={() => setDialerOpen(false)}
        onUpdateReminder={onUpdateReminder}
        onLogCallClick={onLogCallClick}
        onNotify={onNotify}
      />
    </div>
  );
}
