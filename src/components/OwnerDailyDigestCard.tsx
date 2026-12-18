import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  MapPin,
  PhoneCall,
  Wallet,
} from 'lucide-react';
import type {
  AttendanceLog,
  CurrencyCode,
  FollowUpReminder,
  Invoice,
  LeadContact,
  NavSection,
  RecurringExpense,
} from '../types/erp';
import { formatIsoDateLocal } from '../utils/calendarUtils';
import { formatCurrency } from '../utils/erpCalculations';
import {
  computeOwnerDailyDigest,
  formatOwnerDailyDigestText,
} from '../utils/ownerDigestUtils';

interface OwnerDailyDigestCardProps {
  agencyName: string;
  currency: CurrencyCode;
  attendanceLogs: AttendanceLog[];
  reminders: FollowUpReminder[];
  leadContacts: LeadContact[];
  invoices: Invoice[];
  recurringExpenses: RecurringExpense[];
  onOpenApp: (section: NavSection) => void;
  onOpenCrmTab?: (subTab: 'pipeline' | 'clients' | 'sheet' | 'reminders') => void;
}

export function OwnerDailyDigestCard({
  agencyName,
  currency,
  attendanceLogs,
  reminders,
  leadContacts,
  invoices,
  recurringExpenses,
  onOpenApp,
  onOpenCrmTab,
}: OwnerDailyDigestCardProps) {
  const [copied, setCopied] = useState(false);
  const todayIso = useMemo(() => formatIsoDateLocal(new Date()), []);

  const digest = useMemo(
    () =>
      computeOwnerDailyDigest({
        todayIso,
        attendanceLogs,
        reminders,
        leadContacts,
        invoices,
        recurringExpenses,
      }),
    [todayIso, attendanceLogs, reminders, leadContacts, invoices, recurringExpenses],
  );

  const handleCopySummary = async () => {
    const text = formatOwnerDailyDigestText(digest, agencyName, currency);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      aria-label="Owner daily summary digest"
      className="studio-card overflow-hidden bg-white"
    >
      <div className="px-4 py-3 border-b-2 border-[#14121E] bg-[#FAF7F0] flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#10B981] border border-[#14121E] shrink-0" />
            <h2 className="font-display text-sm sm:text-base font-extrabold text-[#14121E]">
              Daily Owner Briefing · {todayIso}
            </h2>
          </div>
          <p className="text-[11px] font-medium text-[#58546B] mt-0.5">
            Live snapshot of attendance, calls, client visits &amp; due cash across your agency.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleCopySummary()}
          className="studio-btn-outline px-3 py-1.5 text-xs min-h-[36px] shrink-0"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#0F766E]" />
              Copied for WhatsApp
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              Copy Daily Summary
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y-2 sm:divide-y-0 sm:gap-px bg-[#14121E]/15">
        {/* Attendance */}
        <button
          type="button"
          onClick={() => onOpenApp('time')}
          className="group bg-white p-3.5 sm:p-4 text-left hover:bg-[#FAF7F0] transition flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
              <Clock className="w-3.5 h-3.5 text-[#0284C7]" />
              Attendance
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[#58546B] opacity-60 group-hover:opacity-100" />
          </div>
          <div>
            <div className="font-mono text-xl font-extrabold tabular-nums text-[#14121E]">
              {digest.clockedInCount}{' '}
              <span className="text-xs font-semibold text-[#58546B]">clocked in</span>
            </div>
            <div className="text-[11px] text-[#58546B] mt-0.5 truncate">
              {digest.clockedInNames.length > 0
                ? digest.clockedInNames.join(', ')
                : `${digest.totalHoursToday}h logged today`}
            </div>
          </div>
        </button>

        {/* Calls & Follow-Ups */}
        <button
          type="button"
          onClick={() => (onOpenCrmTab ? onOpenCrmTab('reminders') : onOpenApp('crm'))}
          className="group bg-white p-3.5 sm:p-4 text-left hover:bg-[#FAF7F0] transition flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
              <PhoneCall className="w-3.5 h-3.5 text-[#7C3AED]" />
              Calls &amp; Leads
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[#58546B] opacity-60 group-hover:opacity-100" />
          </div>
          <div>
            <div className="font-mono text-xl font-extrabold tabular-nums text-[#14121E]">
              {digest.callsCompletedToday}{' '}
              <span className="text-xs font-semibold text-[#58546B]">
                done · {digest.callsDueToday} due
              </span>
            </div>
            <div
              className={`text-[11px] mt-0.5 font-semibold truncate ${
                digest.callsOverdue > 0 ? 'text-[#DC2626]' : 'text-[#58546B]'
              }`}
            >
              {digest.callsOverdue > 0
                ? `${digest.callsOverdue} overdue · ${digest.hotLeadsCount} hot leads`
                : `${digest.hotLeadsCount} hot leads ready`}
            </div>
          </div>
        </button>

        {/* Client Visits */}
        <button
          type="button"
          onClick={() => (onOpenCrmTab ? onOpenCrmTab('reminders') : onOpenApp('crm'))}
          className="group bg-white p-3.5 sm:p-4 text-left hover:bg-[#FAF7F0] transition flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
              <MapPin className="w-3.5 h-3.5 text-[#FF5C35]" />
              Client Visits
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[#58546B] opacity-60 group-hover:opacity-100" />
          </div>
          <div>
            <div className="font-mono text-xl font-extrabold tabular-nums text-[#14121E]">
              {digest.onVisitCount + digest.goingToVisitCount}{' '}
              <span className="text-xs font-semibold text-[#58546B]">active</span>
            </div>
            <div className="text-[11px] text-[#58546B] mt-0.5 truncate">
              {digest.goingToVisitCount} going · {digest.onVisitCount} on visit · {digest.visitedCount} visited
            </div>
          </div>
        </button>

        {/* Due Cash */}
        <button
          type="button"
          onClick={() => onOpenApp('finance')}
          className="group bg-white p-3.5 sm:p-4 text-left hover:bg-[#FAF7F0] transition flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
              <Wallet className="w-3.5 h-3.5 text-[#0D9488]" />
              Cash Due
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[#58546B] opacity-60 group-hover:opacity-100" />
          </div>
          <div>
            <div
              className={`font-mono text-xl font-extrabold tabular-nums truncate ${
                digest.overdueCashAmount > 0 ? 'text-[#DC2626]' : 'text-[#14121E]'
              }`}
            >
              {formatCurrency(digest.overdueCashAmount, currency)}
            </div>
            <div className="text-[11px] text-[#58546B] mt-0.5 truncate">
              {digest.overdueInvoicesCount} overdue · {formatCurrency(digest.pendingCashAmount, currency)} pending
              {digest.dueRecurringCount > 0 ? ` · ${digest.dueRecurringCount} bills` : ''}
            </div>
          </div>
        </button>
      </div>
    </section>
  );
}
