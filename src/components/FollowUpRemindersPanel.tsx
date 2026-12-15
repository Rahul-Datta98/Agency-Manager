import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
  MessageSquareQuote,
  Pencil,
  PhoneCall,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import type {
  Client,
  FollowUpPriority,
  FollowUpReminder,
  LeadContact,
} from '../types/erp';
import { FOLLOW_UP_PRIORITIES } from '../types/erp';
import { formatIsoDateLocal, formatNowTimeLocal } from '../utils/calendarUtils';
import { generateSafeId, sanitizeText } from '../utils/erpCalculations';
import {
  computeSnoozedFollowUp,
  evaluateFollowUpReminders,
  type ReminderUrgency,
} from '../utils/employeeAndReminders';
import { buildSafeTelHref } from '../utils/leadSheetUtils';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { Modal } from './Modal';

export interface FollowUpReminderPrefill {
  leadId: string;
  businessName: string;
  contactName: string;
  phone: string;
  clientRemarks: string;
}

interface FollowUpRemindersPanelProps {
  ownerId: string;
  currentUserName: string;
  reminders: FollowUpReminder[];
  leadContacts: LeadContact[];
  clients: Client[];
  adminMode?: boolean;
  pendingPrefill?: FollowUpReminderPrefill | null;
  onConsumedPrefill?: () => void;
  onCreateReminder: (reminder: FollowUpReminder) => Promise<void>;
  onUpdateReminder: (id: string, patch: Partial<FollowUpReminder>) => Promise<void>;
  onDeleteReminder: (id: string) => Promise<void>;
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

export function FollowUpRemindersPanel({
  ownerId,
  currentUserName,
  reminders,
  leadContacts,
  clients,
  adminMode = false,
  pendingPrefill = null,
  onConsumedPrefill,
  onCreateReminder,
  onUpdateReminder,
  onDeleteReminder,
  onNotify,
}: FollowUpRemindersPanelProps) {
  const now = new Date();
  const todayIso = formatIsoDateLocal(now);
  const nowTime = formatNowTimeLocal(now);

  const [filter, setFilter] = useState<'active' | 'overdue' | 'today' | 'upcoming' | 'completed'>(
    'active',
  );
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FollowUpReminder | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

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

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return evaluated.items.filter(({ reminder, urgency }) => {
      if (filter === 'active' && urgency === 'completed') return false;
      if (filter === 'overdue' && urgency !== 'overdue' && urgency !== 'due_now') return false;
      if (filter === 'today' && reminder.followUpDate !== todayIso) return false;
      if (filter === 'upcoming' && urgency !== 'upcoming') return false;
      if (filter === 'completed' && urgency !== 'completed') return false;
      if (!q) return true;
      return (
        reminder.businessName.toLowerCase().includes(q) ||
        reminder.contactName.toLowerCase().includes(q) ||
        reminder.phone.toLowerCase().includes(q) ||
        reminder.clientRemarks.toLowerCase().includes(q) ||
        reminder.assignedTo.toLowerCase().includes(q)
      );
    });
  }, [evaluated.items, filter, search, todayIso]);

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
    if (!followUpDate) {
      setFormError('Select the next follow-up date.');
      return;
    }

    const payload = {
      leadId: sanitizeText(leadId, 128),
      clientId: sanitizeText(clientId, 128),
      businessName: cleanBiz,
      contactName: sanitizeText(contactName, 100),
      phone: sanitizeText(phone, 40),
      followUpDate: sanitizeText(followUpDate, 20),
      followUpTime: sanitizeText(followUpTime, 10) || '11:00',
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
        `Scheduled call reminder for ${cleanBiz} on ${payload.followUpDate} at ${payload.followUpTime} (Admin notified).`,
      );
    }
    setModalOpen(false);
  };

  const handleSnooze = async (rem: FollowUpReminder, mode: '1h' | 'tomorrow_11am') => {
    const next = computeSnoozedFollowUp(mode);
    await onUpdateReminder(rem.id, {
      followUpDate: next.followUpDate,
      followUpTime: next.followUpTime,
      status: 'snoozed',
    });
    onNotify?.(
      `Rescheduled ${rem.businessName} call to ${next.followUpDate} at ${next.followUpTime}.`,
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

        <button
          type="button"
          onClick={openCreateModal}
          className="studio-btn-primary px-4 py-2.5 text-xs shrink-0"
        >
          <Plus className="w-4 h-4" />
          Schedule Follow-Up Reminder
        </button>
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

                    {/* Exact Date & Time Badge */}
                    <div className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-2.5 py-1.5 text-right shrink-0">
                      <div className="font-mono text-xs font-extrabold text-[#14121E]">
                        {rem.followUpDate}
                      </div>
                      <div className="inline-flex items-center gap-1 font-mono text-[11px] font-extrabold text-[#6D28D9]">
                        <Clock className="w-3 h-3" />
                        {rem.followUpTime || '11:00'}
                      </div>
                    </div>
                  </div>

                  {/* What the Client Said Box */}
                  <div className="rounded-xl border-2 border-[#14121E]/20 bg-[#FFFDF7] p-3 space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#6D28D9]">
                      <MessageSquareQuote className="w-3.5 h-3.5" />
                      What the Client Said
                    </div>
                    <p className="text-xs font-medium text-[#14121E] leading-relaxed whitespace-pre-wrap">
                      {rem.clientRemarks || 'No client remarks logged yet.'}
                    </p>
                    {rem.nextAction && (
                      <div className="text-[11px] font-bold text-[#0F766E] pt-1">
                        Next Step: {rem.nextAction}
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Bar: 1-Click Call + Complete + Snooze + Edit + Delete */}
                <div className="pt-2 border-t border-[#14121E]/15 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {telHref && (
                      <a
                        href={telHref}
                        className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#22C55E] px-3 py-1.5 text-xs font-extrabold text-white shadow-[2px_2px_0_#14121E] hover:brightness-95 transition"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        Call Now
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
                    {!isCompleted && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleSnooze(rem, '1h')}
                          className="rounded-lg border border-[#14121E]/40 bg-white px-2 py-1 text-[11px] font-bold text-[#14121E] hover:bg-[#F5F2EB]"
                        >
                          +1h
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSnooze(rem, 'tomorrow_11am')}
                          className="rounded-lg border border-[#14121E]/40 bg-white px-2 py-1 text-[11px] font-bold text-[#14121E] hover:bg-[#F5F2EB]"
                        >
                          Tomorrow 11:00
                        </button>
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
                Follow-Up Time *
              </label>
              <input
                type="time"
                value={followUpTime}
                onChange={(e) => setFollowUpTime(e.target.value)}
                className="studio-input text-xs font-mono"
              />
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
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                What the Client Said (Call Notes &amp; Remarks) *
              </label>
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
    </div>
  );
}
