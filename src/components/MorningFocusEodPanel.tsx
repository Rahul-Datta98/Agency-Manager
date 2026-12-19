import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarOff,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MessageCircle,
  PhoneCall,
  Send,
  Sun,
} from 'lucide-react';
import type {
  AttendanceLog,
  CurrencyCode,
  DeliverableTask,
  FollowUpReminder,
  HelpdeskTicket,
  Invoice,
  LeadContact,
  LeaveRequest,
} from '../types/erp';
import { formatIsoDateLocal } from '../utils/calendarUtils';
import {
  computeEodSummary,
  computeMorningFocus,
  formatEodWhatsAppText,
} from '../utils/dailyFocusAndViews';

interface MorningFocusEodPanelProps {
  agencyName: string;
  currency: CurrencyCode;
  currentUserName: string;
  reminders: FollowUpReminder[];
  leadContacts: LeadContact[];
  tasks: DeliverableTask[];
  invoices: Invoice[];
  tickets: HelpdeskTicket[];
  leaveRequests: LeaveRequest[];
  attendanceLogs: AttendanceLog[];
  onPostEodToDiscuss?: (message: string) => void;
  onOpenCrmReminders?: () => void;
  onOpenDeliverables?: () => void;
  onOpenHelpdesk?: () => void;
}

export function MorningFocusEodPanel({
  agencyName,
  currency,
  currentUserName,
  reminders,
  leadContacts,
  tasks,
  invoices,
  tickets,
  leaveRequests,
  attendanceLogs,
  onPostEodToDiscuss,
  onOpenCrmReminders,
  onOpenDeliverables,
  onOpenHelpdesk,
}: MorningFocusEodPanelProps) {
  const [mode, setMode] = useState<'morning' | 'eod'>('morning');
  const [copied, setCopied] = useState(false);
  const [posted, setPosted] = useState(false);
  const todayIso = useMemo(() => formatIsoDateLocal(new Date()), []);

  const focus = useMemo(
    () =>
      computeMorningFocus({
        todayIso,
        reminders,
        tasks,
        tickets,
        leaveRequests,
        attendanceLogs,
      }),
    [todayIso, reminders, tasks, tickets, leaveRequests, attendanceLogs],
  );

  const eod = useMemo(
    () =>
      computeEodSummary({
        todayIso,
        reminders,
        leadContacts,
        tasks,
        invoices,
        tickets,
        attendanceLogs,
      }),
    [todayIso, reminders, leadContacts, tasks, invoices, tickets, attendanceLogs],
  );

  const eodText = useMemo(
    () => formatEodWhatsAppText(eod, agencyName, currency, currentUserName),
    [eod, agencyName, currency, currentUserName],
  );

  const handleCopyEod = async () => {
    try {
      await navigator.clipboard.writeText(eodText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handlePostEod = () => {
    if (!onPostEodToDiscuss) return;
    onPostEodToDiscuss(eodText.replace(/\*/g, ''));
    setPosted(true);
    window.setTimeout(() => setPosted(false), 2200);
  };

  return (
    <section
      aria-label="Morning Focus and One-Tap EOD Summary"
      className="studio-card overflow-hidden"
    >
      <div className="px-4 py-3 border-b-2 border-[#14121E] bg-[#FAF7F0] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sun className="w-4 h-4 text-[#7C3AED] shrink-0" />
          <h2 className="font-display text-sm sm:text-base font-extrabold text-[#14121E]">
            {mode === 'morning' ? 'Morning Focus Cockpit' : 'One-Tap EOD Standup'} · {todayIso}
          </h2>
        </div>

        <div className="inline-flex rounded-xl border-2 border-[#14121E] bg-white p-0.5">
          <button
            type="button"
            onClick={() => setMode('morning')}
            className={`px-3 py-1 rounded-lg text-xs font-extrabold transition ${
              mode === 'morning'
                ? 'bg-[#D7FF40] text-[#14121E]'
                : 'text-[#5B586B] hover:text-[#14121E]'
            }`}
          >
            Morning Focus
          </button>
          <button
            type="button"
            onClick={() => setMode('eod')}
            className={`px-3 py-1 rounded-lg text-xs font-extrabold transition ${
              mode === 'eod'
                ? 'bg-[#D7FF40] text-[#14121E]'
                : 'text-[#5B586B] hover:text-[#14121E]'
            }`}
          >
            EOD Summary
          </button>
        </div>
      </div>

      {mode === 'morning' ? (
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={onOpenCrmReminders}
            className="text-left rounded-xl border border-[#14121E]/20 bg-[#FFF7ED] p-3 hover:brightness-95 transition space-y-1"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#9A3412] uppercase">
              <PhoneCall className="w-3.5 h-3.5" /> Calls Due Today
            </div>
            <div className="font-mono text-2xl font-extrabold text-[#14121E]">
              {focus.todayReminders.length}
              {focus.overdueReminders.length > 0 && (
                <span className="ml-2 text-xs font-bold text-[#9F1239]">
                  +{focus.overdueReminders.length} overdue
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#5B586B] truncate">
              {focus.overdueReminders[0]?.businessName ||
                focus.todayReminders[0]?.businessName ||
                'All calls caught up'}
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenDeliverables}
            className="text-left rounded-xl border border-[#14121E]/20 bg-[#EDE9FE] p-3 hover:brightness-95 transition space-y-1"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#6D28D9] uppercase">
              <CheckCircle2 className="w-3.5 h-3.5" /> Deliverables Due
            </div>
            <div className="font-mono text-2xl font-extrabold text-[#14121E]">
              {focus.dueTasksToday.length}
              {focus.overdueTasks.length > 0 && (
                <span className="ml-2 text-xs font-bold text-[#9F1239]">
                  +{focus.overdueTasks.length} late
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#5B586B] truncate">
              {focus.overdueTasks[0]?.title ||
                focus.dueTasksToday[0]?.title ||
                'No urgent deadlines today'}
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenHelpdesk}
            className="text-left rounded-xl border border-[#14121E]/20 bg-[#FFE4E6] p-3 hover:brightness-95 transition space-y-1"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#9F1239] uppercase">
              <AlertTriangle className="w-3.5 h-3.5" /> Open Tickets
            </div>
            <div className="font-mono text-2xl font-extrabold text-[#14121E]">
              {focus.openTickets.length}
            </div>
            <div className="text-[11px] text-[#5B586B] truncate">
              {focus.openTickets[0]?.subject || 'Zero open support tickets'}
            </div>
          </button>

          <div className="rounded-xl border border-[#14121E]/20 bg-[#CCFBF1] p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#0F766E] uppercase">
              <Clock className="w-3.5 h-3.5" /> Team Pulse
            </div>
            <div className="font-mono text-2xl font-extrabold text-[#14121E]">
              {focus.clockedInCount} <span className="text-xs font-semibold text-[#0F766E]">in</span>
            </div>
            <div className="text-[11px] text-[#0F766E] truncate flex items-center gap-1">
              {focus.onLeaveTodayNames.length > 0 ? (
                <>
                  <CalendarOff className="w-3 h-3 shrink-0" />
                  Leave: {focus.onLeaveTodayNames.join(', ')}
                </>
              ) : (
                'Full team available today'
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="p-4 space-y-3">
          <pre className="whitespace-pre-wrap rounded-xl border border-[#14121E]/20 bg-[#F5F2EB] p-3 text-xs font-mono text-[#14121E] leading-relaxed">
            {eodText}
          </pre>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyEod()}
              className="studio-btn-pop px-3.5 py-2 text-xs"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied!' : 'Copy EOD Text'}
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(eodText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="studio-btn-outline px-3.5 py-2 text-xs"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#0F766E]" />
              Share on WhatsApp
            </a>
            {onPostEodToDiscuss && (
              <button
                type="button"
                onClick={handlePostEod}
                className="studio-btn-primary px-3.5 py-2 text-xs"
              >
                <Send className="w-3.5 h-3.5" />
                {posted ? 'Posted to Discussions!' : 'Post to Team Chat'}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
