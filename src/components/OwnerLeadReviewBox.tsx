import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  CornerUpLeft,
  Flame,
  Inbox,
  KanbanSquare,
  MessageCircle,
  PhoneCall,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { CurrencyCode, EmployeeLeadSubmission } from '../types/erp';
import { formatCurrency } from '../utils/erpCalculations';
import {
  filterSubmissionsByOwnerTab,
  SUBMISSION_STATUS_META,
  summarizeEmployeeLeadSubmissions,
  type OwnerReviewBoxTab,
} from '../utils/employeeLeadSubmissions';
import { buildSafeTelHref, normalizeLeadWhatsappDigits } from '../utils/leadSheetUtils';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { Modal } from './Modal';

interface OwnerLeadReviewBoxProps {
  submissions: EmployeeLeadSubmission[];
  currency: CurrencyCode;
  ownerCandidates: string[];
  currentOwnerName: string;
  onSendToFollowUp: (
    submission: EmployeeLeadSubmission,
    opts: { followUpDate: string; followUpTime: string; assignedTo: string; ownerNote: string },
  ) => Promise<void>;
  onSendToPipeline: (
    submission: EmployeeLeadSubmission,
    opts: { expectedCloseDate: string; ownerNote: string },
  ) => Promise<void>;
  onSendToBoth: (
    submission: EmployeeLeadSubmission,
    opts: {
      followUpDate: string;
      followUpTime: string;
      assignedTo: string;
      expectedCloseDate: string;
      ownerNote: string;
    },
  ) => Promise<void>;
  onReturnToEmployee: (id: string, ownerNote: string) => Promise<void>;
  onArchiveSubmission: (id: string) => Promise<void>;
  onDeleteSubmission?: (id: string) => Promise<void>;
  onOpenFollowUps?: () => void;
  onOpenPipeline?: () => void;
}

type ActionModalMode = 'followup' | 'pipeline' | 'both' | 'return';

export const OwnerLeadReviewBox: React.FC<OwnerLeadReviewBoxProps> = ({
  submissions,
  currency,
  ownerCandidates,
  currentOwnerName,
  onSendToFollowUp,
  onSendToPipeline,
  onSendToBoth,
  onReturnToEmployee,
  onArchiveSubmission,
  onDeleteSubmission,
  onOpenFollowUps,
  onOpenPipeline,
}) => {
  const [activeTab, setActiveTab] = useState<OwnerReviewBoxTab>('pending');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [modalTarget, setModalTarget] = useState<EmployeeLeadSubmission | null>(null);
  const [modalMode, setModalMode] = useState<ActionModalMode>('followup');
  const [followUpDate, setFollowUpDate] = useState(() =>
    new Date(Date.now() + 86400000).toISOString().slice(0, 10),
  );
  const [followUpTime, setFollowUpTime] = useState('11:00');
  const [assignedTo, setAssignedTo] = useState(currentOwnerName || 'Owner');
  const [expectedCloseDate, setExpectedCloseDate] = useState(() =>
    new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
  );
  const [ownerNote, setOwnerNote] = useState('');

  const summary = useMemo(() => summarizeEmployeeLeadSubmissions(submissions), [submissions]);
  const rows = useMemo(
    () => filterSubmissionsByOwnerTab(submissions, activeTab, search),
    [submissions, activeTab, search],
  );

  const tabs: { id: OwnerReviewBoxTab; label: string; count: number; accent: string }[] = [
    { id: 'pending', label: 'Pending Review', count: summary.pending, accent: 'text-[#D7FF40]' },
    { id: 'followup', label: 'Follow-Up Queue', count: summary.followup, accent: 'text-[#93C5FD]' },
    { id: 'pipeline', label: 'Sales Pipeline', count: summary.pipeline, accent: 'text-[#C4B5FD]' },
    {
      id: 'returned',
      label: 'Returned / Archive',
      count: summary.returned + summary.archived,
      accent: 'text-white/75',
    },
  ];

  const openActionModal = (sub: EmployeeLeadSubmission, mode: ActionModalMode) => {
    setModalTarget(sub);
    setModalMode(mode);
    setFollowUpDate(new Date(Date.now() + 86400000).toISOString().slice(0, 10));
    setFollowUpTime('11:00');
    setAssignedTo(currentOwnerName || 'Owner');
    setExpectedCloseDate(new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10));
    setOwnerNote(sub.ownerNote || '');
  };

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalTarget) return;
    setBusyId(modalTarget.id);
    try {
      if (modalMode === 'followup') {
        await onSendToFollowUp(modalTarget, {
          followUpDate,
          followUpTime,
          assignedTo,
          ownerNote,
        });
      } else if (modalMode === 'pipeline') {
        await onSendToPipeline(modalTarget, { expectedCloseDate, ownerNote });
      } else if (modalMode === 'both') {
        await onSendToBoth(modalTarget, {
          followUpDate,
          followUpTime,
          assignedTo,
          expectedCloseDate,
          ownerNote,
        });
      } else {
        await onReturnToEmployee(modalTarget.id, ownerNote.trim() || 'Please add contact details and re-submit.');
      }
      setModalTarget(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      id="owner-lead-review-box"
      aria-label="Owner Lead Review Box"
      className="studio-card overflow-hidden scroll-mt-16"
    >
      {/* Header */}
      <div className="bg-[#14121E] text-white p-4 sm:p-5 border-b-2 border-[#14121E] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border-2 border-[#D7FF40] bg-[#7C3AED] text-white shadow-[3px_3px_0_#D7FF40] shrink-0">
            <Inbox className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-white">
                Owner Lead Review Box
              </h2>
              {summary.pending > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#D7FF40] px-2.5 py-0.5 text-[11px] font-extrabold text-[#14121E]">
                  <Sparkles className="h-3 w-3" />
                  {summary.pending} waiting
                </span>
              )}
              {summary.urgentPending > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FF5C35] px-2 py-0.5 text-[11px] font-extrabold text-white">
                  <Flame className="h-3 w-3" />
                  {summary.urgentPending} hot
                </span>
              )}
            </div>
            <p className="text-xs text-white/75 mt-0.5">
              Leads sent by employees land here first. Confirm each lead to route it into Follow-Ups
              (owner-managed, visible to employees) or the Lead Sales Pipeline.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {summary.totalPipelineValue > 0 && (
            <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-right">
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/65">
                Approved Pipeline
              </div>
              <div className="font-mono text-sm font-extrabold text-[#D7FF40] tabular-nums">
                {formatCurrency(summary.totalPipelineValue, currency)}
              </div>
            </div>
          )}
          {onOpenFollowUps && (
            <button
              type="button"
              onClick={onOpenFollowUps}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20 transition whitespace-nowrap"
            >
              <CalendarClock className="h-3.5 w-3.5 text-[#93C5FD]" />
              Manage Follow-Ups
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
          {onOpenPipeline && (
            <button
              type="button"
              onClick={onOpenPipeline}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20 transition whitespace-nowrap"
            >
              <KanbanSquare className="h-3.5 w-3.5 text-[#C4B5FD]" />
              Sales Pipeline
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="px-3.5 py-3 sm:px-5 bg-[#F5F2EB] border-b-2 border-[#14121E] flex flex-col gap-2.5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
          <div
            role="tablist"
            aria-label="Owner lead review box tabs"
            className="flex flex-wrap items-center gap-1 rounded-xl border-2 border-[#14121E] bg-white p-1"
          >
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition whitespace-nowrap inline-flex items-center gap-1.5 ${
                    active ? 'bg-[#14121E] text-[#D7FF40]' : 'text-[#14121E] hover:bg-[#F5F2EB]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-85">({tab.count})</span>
                </button>
              );
            })}
          </div>

        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#58546B]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search submitted leads..."
            aria-label="Search owner lead review box"
            className="studio-input !pl-8 !pr-8 !py-1.5 text-xs bg-white"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear lead review search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#58546B]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        </div>
      </div>

      {/* Submission Cards */}
      <div className="p-3.5 sm:p-5 bg-white">
        {rows.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-[#14121E]/25 bg-[#FBF9F4] p-8 text-center">
            <Inbox className="h-8 w-8 mx-auto text-[#7C3AED] opacity-60" />
            <div className="mt-2 font-display text-sm font-extrabold text-[#14121E]">
              {activeTab === 'pending'
                ? 'No employee leads waiting right now'
                : `No leads in ${tabs.find((t) => t.id === activeTab)?.label}`}
            </div>
            <p className="mt-1 text-xs text-[#58546B] max-w-md mx-auto">
              When employees click &ldquo;Send to Owner&rdquo; inside the Employee Panel, leads
              appear here live so you can confirm and move them to Follow-Ups or the Sales Pipeline.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {rows.map((sub) => {
              const statusMeta = SUBMISSION_STATUS_META[sub.status];
              const telHref = buildSafeTelHref(sub.phone);
              const waDigits = normalizeLeadWhatsappDigits(sub.phone);
              const waHref = waDigits
                ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
                    `Hi ${sub.contactPerson || sub.businessName}, reaching out from our leadership team regarding your inquiry.`,
                  )}`
                : null;
              const isPending = sub.status === 'pending_review';
              const accentBar =
                sub.urgency === 'urgent'
                  ? 'bg-[#FF5C35]'
                  : sub.status === 'sent_to_both'
                    ? 'bg-[#0D9488]'
                    : sub.status === 'sent_to_pipeline'
                      ? 'bg-[#7C3AED]'
                      : sub.status === 'sent_to_followup'
                        ? 'bg-[#2563EB]'
                        : 'bg-[#14121E]';

              return (
                <article
                  key={sub.id}
                  className="rounded-2xl border-2 border-[#14121E] bg-[#FBF9F4] overflow-hidden shadow-[3px_3px_0_#14121E] flex flex-col"
                >
                  <div className={`h-1.5 w-full ${accentBar}`} />
                  <div className="p-3.5 space-y-2.5 flex-1 flex flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-display text-sm font-extrabold text-[#14121E] truncate">
                            {sub.businessName}
                          </h3>
                          {sub.urgency === 'urgent' && (
                            <span className="inline-flex items-center gap-0.5 rounded-md bg-[#FF5C35] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                              <Flame className="h-2.5 w-2.5" />
                              HOT
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#58546B] mt-0.5">
                          {[sub.contactPerson, sub.area, sub.category].filter(Boolean).join(' · ') ||
                            'No contact details yet'}
                        </div>
                      </div>
                      <span
                        className={`rounded-lg border px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap shrink-0 ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.shortLabel}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-[#3C374E]">
                      <span className="rounded-md bg-white border border-[#14121E]/20 px-2 py-0.5">
                        From: {sub.submittedByName}
                      </span>
                      <span className="rounded-md bg-white border border-[#14121E]/20 px-2 py-0.5">
                        {sub.source}
                      </span>
                      {sub.estimatedValue > 0 && (
                        <span className="rounded-md bg-[#D7FF40] border border-[#14121E] px-2 py-0.5 font-mono text-[#14121E] tabular-nums">
                          {formatCurrency(sub.estimatedValue, currency)}
                        </span>
                      )}
                      {sub.submittedAtIso && (
                        <span className="text-[#58546B]">
                          {sub.submittedAtIso.slice(0, 10)}
                        </span>
                      )}
                    </div>

                    {sub.notes && (
                      <p className="rounded-xl bg-white border border-[#14121E]/15 px-2.5 py-2 text-xs text-[#2B2639] line-clamp-3">
                        {sub.notes}
                      </p>
                    )}

                    {sub.ownerNote && (
                      <div className="rounded-xl bg-[#EDE9FE] border border-[#7C3AED]/40 px-2.5 py-1.5 text-[11px] font-semibold text-[#4C1D95]">
                        Owner Note: {sub.ownerNote}
                      </div>
                    )}

                    <div className="mt-auto pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-[#14121E]/10">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {telHref && (
                          <a
                            href={telHref}
                            data-call-business={sub.businessName}
                            data-call-contact={sub.contactPerson}
                            className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#16A34A] px-2 py-1 text-[11px] font-extrabold text-white"
                          >
                            <PhoneCall className="h-3 w-3" />
                            Call
                          </a>
                        )}
                        {waHref && (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#DCFCE7] px-2 py-1 text-[11px] font-extrabold text-[#166534]"
                          >
                            <MessageCircle className="h-3 w-3" />
                            WA
                          </a>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {isPending && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === sub.id}
                              onClick={() => openActionModal(sub, 'followup')}
                              className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#DBEAFE] px-2.5 py-1 text-[11px] font-extrabold text-[#1D4ED8] hover:bg-[#BFDBFE]"
                            >
                              <CalendarClock className="h-3 w-3" />
                              To Follow-Up
                            </button>
                            <button
                              type="button"
                              disabled={busyId === sub.id}
                              onClick={() => openActionModal(sub, 'pipeline')}
                              className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#EDE9FE] px-2.5 py-1 text-[11px] font-extrabold text-[#6D28D9] hover:bg-[#DDD6FE]"
                            >
                              <KanbanSquare className="h-3 w-3" />
                              To Pipeline
                            </button>
                            <button
                              type="button"
                              disabled={busyId === sub.id}
                              onClick={() => openActionModal(sub, 'both')}
                              className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E]"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Both
                            </button>
                            <button
                              type="button"
                              disabled={busyId === sub.id}
                              onClick={() => openActionModal(sub, 'return')}
                              aria-label={`Return ${sub.businessName} to employee`}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#14121E]/30 bg-white px-2 py-1 text-[11px] font-bold text-[#9F1239] hover:bg-[#FFE4E6]"
                            >
                              <CornerUpLeft className="h-3 w-3" />
                              Return
                            </button>
                          </>
                        )}
                        {sub.status !== 'pending_review' && sub.status !== 'archived' && (
                          <button
                            type="button"
                            disabled={busyId === sub.id}
                            onClick={async () => {
                              setBusyId(sub.id);
                              try {
                                await onArchiveSubmission(sub.id);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            aria-label={`Archive ${sub.businessName}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#14121E]/25 bg-white px-2 py-1 text-[11px] font-bold text-[#58546B] hover:bg-slate-100"
                          >
                            <Archive className="h-3 w-3" />
                            Archive
                          </button>
                        )}
                        {onDeleteSubmission && (
                          <ConfirmDeleteButton
                            ariaLabel={`Delete ${sub.businessName}`}
                            onConfirm={() => onDeleteSubmission(sub.id)}
                            size="xs"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation / Routing Modal */}
      <Modal
        open={Boolean(modalTarget)}
        onClose={() => setModalTarget(null)}
        title={
          modalMode === 'followup'
            ? 'Confirm → Send to Follow-Up Queue'
            : modalMode === 'pipeline'
              ? 'Confirm → Send to Lead Sales Pipeline'
              : modalMode === 'both'
                ? 'Confirm → Send to Both Pipeline & Follow-Up'
                : 'Return Lead to Employee'
        }
      >
        {modalTarget && (
          <form onSubmit={handleConfirmAction} className="space-y-3.5">
            <div className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-3 py-2 text-xs">
              <div className="font-extrabold text-[#14121E]">{modalTarget.businessName}</div>
              <div className="text-[#58546B]">
                Sent by {modalTarget.submittedByName}
                {modalTarget.estimatedValue > 0
                  ? ` · ${formatCurrency(modalTarget.estimatedValue, currency)}`
                  : ''}
              </div>
            </div>

            {(modalMode === 'followup' || modalMode === 'both') && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="block">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
                    Follow-Up Date
                  </span>
                  <input
                    type="date"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    required
                    className="studio-input mt-1 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
                    Time
                  </span>
                  <input
                    type="time"
                    value={followUpTime}
                    onChange={(e) => setFollowUpTime(e.target.value)}
                    required
                    className="studio-input mt-1 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
                    Owner / Assignee
                  </span>
                  <select
                    value={assignedTo}
                    onChange={(e) => setAssignedTo(e.target.value)}
                    className="studio-input mt-1 text-xs bg-white"
                  >
                    {[...new Set([currentOwnerName, ...ownerCandidates, modalTarget.submittedByName].filter(Boolean))].map(
                      (name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              </div>
            )}

            {(modalMode === 'pipeline' || modalMode === 'both') && (
              <label className="block">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
                  Expected Close Date (Pipeline Deal)
                </span>
                <input
                  type="date"
                  value={expectedCloseDate}
                  onChange={(e) => setExpectedCloseDate(e.target.value)}
                  required
                  className="studio-input mt-1 text-xs"
                />
              </label>
            )}

            <label className="block">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
                {modalMode === 'return' ? 'What needs updating? *' : 'Owner Note (visible to employee)'}
              </span>
              <textarea
                rows={3}
                value={ownerNote}
                onChange={(e) => setOwnerNote(e.target.value)}
                required={modalMode === 'return'}
                maxLength={500}
                placeholder={
                  modalMode === 'return'
                    ? 'e.g., Missing decision maker phone number or budget range.'
                    : 'e.g., Approved! Call tomorrow with our Reels Starter deck.'
                }
                className="studio-input mt-1 text-xs"
              />
            </label>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalTarget(null)}
                className="rounded-xl border-2 border-[#14121E] bg-white px-3.5 py-2 text-xs font-extrabold text-[#14121E]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === modalTarget.id}
                className="rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-2 text-xs font-extrabold text-[#14121E] shadow-[3px_3px_0_#14121E] disabled:opacity-60"
              >
                {busyId === modalTarget.id
                  ? 'Saving...'
                  : modalMode === 'return'
                    ? 'Return to Employee'
                    : 'Confirm & Send'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </section>
  );
};
