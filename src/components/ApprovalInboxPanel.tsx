import React, { useMemo, useState } from 'react';
import {
  CalendarOff,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  FileBadge2,
  Inbox,
  MessageCircle,
  Receipt,
  Repeat,
  Search,
  X,
} from 'lucide-react';
import type {
  CurrencyCode,
  DeliverableTask,
  Expense,
  LeaveRequest,
  Quotation,
  RecurringExpense,
} from '../types/erp';
import {
  buildUnifiedApprovalInbox,
  getLocalReceiptImage,
  type ApprovalItemKind,
  type UnifiedApprovalItem,
} from '../utils/agencyOpsSuite';
import { formatCurrencyExact } from '../utils/erpCalculations';
import { getTodayIsoLocal } from '../utils/recurringExpenses';
import { buildApprovalNudgeMessage, buildWhatsAppNudgeUrl } from '../utils/whatsappNudge';
import { Modal } from './Modal';

interface ApprovalInboxPanelProps {
  currency: CurrencyCode;
  leaveRequests: LeaveRequest[];
  expenses: Expense[];
  quotations: Quotation[];
  recurringExpenses: RecurringExpense[];
  tasks: DeliverableTask[];
  onApproveLeave: (id: string) => Promise<void> | void;
  onRejectLeave: (id: string) => Promise<void> | void;
  onApproveExpense: (id: string) => Promise<void> | void;
  onRejectExpense: (id: string) => Promise<void> | void;
  onPostVendorBill: (bill: RecurringExpense) => Promise<void> | void;
  onApproveQuote?: (id: string) => Promise<void> | void;
  onDeclineQuote?: (id: string) => Promise<void> | void;
  onApproveScopeTask: (id: string) => Promise<void> | void;
  onSendBackScopeTask: (id: string) => Promise<void> | void;
}

const KIND_META: Record<
  ApprovalItemKind,
  { label: string; badgeClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  leave: { label: 'Leave', badgeClass: 'bg-[#E0E7FF] text-[#3730A3]', Icon: CalendarOff },
  expense: { label: 'Expense', badgeClass: 'bg-[#FEF3C7] text-[#92400E]', Icon: Receipt },
  quote_discount: { label: 'Discount', badgeClass: 'bg-[#FFE4E6] text-[#9F1239]', Icon: FileBadge2 },
  vendor_bill: { label: 'Vendor Bill', badgeClass: 'bg-[#F3E8FF] text-[#6B21A8]', Icon: Repeat },
  scope_review: { label: 'Scope / Review', badgeClass: 'bg-[#CCFBF1] text-[#0F766E]', Icon: ClipboardCheck },
};

export function ApprovalInboxPanel({
  currency,
  leaveRequests,
  expenses,
  quotations,
  recurringExpenses,
  tasks,
  onApproveLeave,
  onRejectLeave,
  onApproveExpense,
  onRejectExpense,
  onPostVendorBill,
  onApproveQuote,
  onDeclineQuote,
  onApproveScopeTask,
  onSendBackScopeTask,
}: ApprovalInboxPanelProps) {
  const [filterKind, setFilterKind] = useState<'all' | ApprovalItemKind>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'priority' | 'date' | 'amount'>('priority');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmApproveAll, setConfirmApproveAll] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewImg, setPreviewImg] = useState<{ title: string; url: string } | null>(null);
  const todayIso = useMemo(() => getTodayIsoLocal(), []);

  const allItems = useMemo(
    () =>
      buildUnifiedApprovalInbox({
        leaveRequests,
        expenses,
        quotations,
        recurringExpenses,
        tasks,
        todayIso,
        discountApprovalThresholdPct: 10,
      }),
    [leaveRequests, expenses, quotations, recurringExpenses, tasks, todayIso],
  );

  const totalPendingAmount = useMemo(
    () => Math.round(allItems.reduce((sum, i) => sum + (Number(i.amount) || 0), 0)),
    [allItems],
  );
  const highPriorityCount = useMemo(
    () => allItems.filter((i) => i.priority === 'high').length,
    [allItems],
  );

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = allItems.filter((i) => {
      if (filterKind !== 'all' && i.kind !== filterKind) return false;
      if (!q) return true;
      return (
        i.title.toLowerCase().includes(q) ||
        i.subtitle.toLowerCase().includes(q) ||
        (i.meta ?? '').toLowerCase().includes(q)
      );
    });
    return [...filtered].sort((a, b) => {
      if (sortBy === 'amount') return (Number(b.amount) || 0) - (Number(a.amount) || 0);
      if (sortBy === 'date') return (a.dateLabel || '').localeCompare(b.dateLabel || '');
      const pa = a.priority === 'high' ? 0 : 1;
      const pb = b.priority === 'high' ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return (Number(b.amount) || 0) - (Number(a.amount) || 0);
    });
  }, [allItems, filterKind, searchQuery, sortBy]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: allItems.length };
    for (const item of allItems) {
      map[item.kind] = (map[item.kind] || 0) + 1;
    }
    return map;
  }, [allItems]);

  const handleApprove = async (item: UnifiedApprovalItem) => {
    setBusyId(item.id);
    try {
      if (item.kind === 'leave') await onApproveLeave(item.sourceId);
      else if (item.kind === 'expense') await onApproveExpense(item.sourceId);
      else if (item.kind === 'quote_discount' && onApproveQuote) await onApproveQuote(item.sourceId);
      else if (item.kind === 'vendor_bill') {
        const bill = recurringExpenses.find((r) => r.id === item.sourceId);
        if (bill) await onPostVendorBill(bill);
      } else if (item.kind === 'scope_review') await onApproveScopeTask(item.sourceId);
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (item: UnifiedApprovalItem) => {
    setBusyId(item.id);
    try {
      if (item.kind === 'leave') await onRejectLeave(item.sourceId);
      else if (item.kind === 'expense') await onRejectExpense(item.sourceId);
      else if (item.kind === 'quote_discount' && onDeclineQuote) await onDeclineQuote(item.sourceId);
      else if (item.kind === 'scope_review') await onSendBackScopeTask(item.sourceId);
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveAllVisible = async () => {
    if (visibleItems.length === 0) return;
    if (!confirmApproveAll) {
      setConfirmApproveAll(true);
      return;
    }
    setBulkBusy(true);
    try {
      for (const item of visibleItems) {
        await handleApprove(item);
      }
      setConfirmApproveAll(false);
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="studio-card p-4 bg-white space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] text-[#14121E] flex items-center justify-center shrink-0">
              <Inbox className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-extrabold text-[#14121E]">
                Owner Action Center · Approval Inbox
              </h3>
              <p className="text-xs text-[#5B586B]">
                One tap queue for leave requests, snapped expenses, quote discounts, due vendor bills, and deliverable sign-offs.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {visibleItems.length > 1 && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleApproveAllVisible()}
                className="studio-btn-pop px-3 py-1.5 text-xs min-h-[38px]"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                {confirmApproveAll
                  ? `Confirm Approve ${visibleItems.length}?`
                  : `Approve All (${visibleItems.length})`}
              </button>
            )}
            <span className="rounded-lg border-2 border-[#14121E] bg-[#14121E] px-2.5 py-1 text-xs font-extrabold text-[#D7FF40]">
              {allItems.length} Pending
            </span>
          </div>
        </div>

        {/* Summary Metrics Strip */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-[#14121E]/15 bg-[#FAF7F0] px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#58546B]">
              Total Pending
            </div>
            <div className="font-mono text-sm sm:text-base font-extrabold text-[#14121E] tabular-nums">
              {allItems.length}
            </div>
          </div>
          <div className="rounded-xl border border-[#14121E]/15 bg-[#FFE4E6]/60 px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#9F1239]">
              High Priority
            </div>
            <div className="font-mono text-sm sm:text-base font-extrabold text-[#9F1239] tabular-nums">
              {highPriorityCount}
            </div>
          </div>
          <div className="rounded-xl border border-[#14121E]/15 bg-[#ECFDF5] px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#065F46]">
              Value Queued
            </div>
            <div className="font-mono text-sm sm:text-base font-extrabold text-[#065F46] tabular-nums truncate">
              {formatCurrencyExact(totalPendingAmount, currency)}
            </div>
          </div>
        </div>

        {/* Search & Sort Controls */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#58546B]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setConfirmApproveAll(false);
              }}
              placeholder="Search leaves, bills, expenses, quotes..."
              aria-label="Search approval items"
              className="studio-input !pl-8 !py-2 text-xs min-h-[40px]"
            />
          </div>
          <select
            aria-label="Sort approval items"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'priority' | 'date' | 'amount')}
            className="studio-input sm:!w-auto !py-2 text-xs font-bold min-h-[40px]"
          >
            <option value="priority">Sort: Priority First</option>
            <option value="amount">Sort: Highest Amount</option>
            <option value="date">Sort: Date</option>
          </select>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'leave', label: 'Leaves' },
              { id: 'expense', label: 'Expenses' },
              { id: 'quote_discount', label: 'Discounts' },
              { id: 'vendor_bill', label: 'Vendor Bills' },
              { id: 'scope_review', label: 'Scope' },
            ] as const
          ).map((f) => {
            const active = filterKind === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setFilterKind(f.id);
                  setConfirmApproveAll(false);
                }}
                className={`rounded-xl border-2 border-[#14121E] px-3 py-1.5 text-xs font-extrabold transition min-h-[38px] ${
                  active
                    ? 'bg-[var(--studio-accent)] text-[var(--studio-accent-fg)] shadow-[2px_2px_0_#14121E]'
                    : 'bg-white text-[#14121E] hover:bg-[#FFFBF4]'
                }`}
              >
                {f.label} ({counts[f.id] || 0})
              </button>
            );
          })}
        </div>
      </div>

      {visibleItems.length === 0 ? (
        <div className="studio-card bg-white p-8 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 mx-auto text-[#0F766E]" />
          <div className="font-display text-sm font-extrabold text-[#14121E]">
            Inbox zero — everything is cleared!
          </div>
          <p className="text-xs text-[#5B586B]">
            New leave requests, receipt claims, high-discount quotes, due bills, and client reviews will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visibleItems.map((item) => {
            const meta = KIND_META[item.kind];
            const Icon = meta.Icon;
            const receiptUrl = item.kind === 'expense' ? getLocalReceiptImage(item.sourceId) : null;
            const isBusy = busyId === item.id;
            return (
              <div
                key={item.id}
                className="studio-card bg-white p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border border-[#14121E] px-2 py-0.5 text-[10px] font-black uppercase ${meta.badgeClass}`}
                    >
                      <Icon className="w-3 h-3" />
                      {meta.label}
                    </span>
                    <span className="text-[11px] font-mono font-bold text-[#5B586B]">
                      {item.dateLabel}
                      {item.priority === 'high' ? ' · PRIORITY' : ''}
                    </span>
                  </div>
                  <div className="font-display text-sm font-extrabold text-[#14121E]">
                    {item.title}
                  </div>
                  <div className="text-xs text-[#5B586B]">{item.subtitle}</div>
                  {item.amount !== undefined && (
                    <div className="font-mono text-sm font-black text-[#14121E]">
                      {formatCurrencyExact(item.amount, currency)}
                    </div>
                  )}
                  {item.meta && (
                    <p className="text-[11px] text-[#5B586B] bg-[#FFFBF4] rounded-lg border border-[#14121E]/15 px-2.5 py-1.5">
                      {item.meta}
                    </p>
                  )}
                  {receiptUrl && (
                    <button
                      type="button"
                      onClick={() => setPreviewImg({ title: item.title, url: receiptUrl })}
                      className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#6D28D9] underline"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View Receipt Photo
                    </button>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-[#14121E]/10">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleApprove(item)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-2 min-h-[40px] text-xs font-extrabold text-[#14121E] shadow-[2px_2px_0_#14121E] hover:brightness-95 transition disabled:opacity-60"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {item.kind === 'vendor_bill' ? 'Post Bill' : 'Approve'}
                    </button>
                    {item.kind !== 'vendor_bill' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReject(item)}
                        className="inline-flex items-center justify-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] px-3 py-2 min-h-[40px] text-xs font-extrabold text-[#9F1239] hover:bg-[#FDA4AF] transition disabled:opacity-60"
                      >
                        <X className="w-3.5 h-3.5" />
                        {item.kind === 'scope_review' ? 'Revise' : 'Reject'}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={buildWhatsAppNudgeUrl(buildApprovalNudgeMessage(item, currency))}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-[#16A34A] bg-[#DCFCE7] px-2.5 py-1.5 min-h-[34px] text-[11px] font-extrabold text-[#166534] hover:brightness-95 transition"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp Nudge
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        const msg = buildApprovalNudgeMessage(item, currency);
                        void navigator.clipboard?.writeText(msg);
                        setCopiedId(item.id);
                        window.setTimeout(() => setCopiedId((p) => (p === item.id ? null : p)), 1600);
                      }}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#14121E]/25 bg-[#FAF7F0] px-2.5 py-1.5 min-h-[34px] text-[11px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {copiedId === item.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(previewImg)}
        onClose={() => setPreviewImg(null)}
        title={`Receipt — ${previewImg?.title ?? ''}`}
        maxWidthClass="max-w-lg"
      >
        {previewImg && (
          <img
            src={previewImg.url}
            alt={previewImg.title}
            className="w-full max-h-[65vh] object-contain rounded-xl border-2 border-[#14121E] bg-white"
          />
        )}
      </Modal>
    </div>
  );
}
