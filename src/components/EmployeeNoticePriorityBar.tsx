import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Pin,
  Send,
  ShieldAlert,
} from 'lucide-react';
import type { OwnerNote, OwnerNotePriorityLevel } from '../types/erp';
import { sortActiveNoticesForPriorityBar } from '../utils/employeeLeadSubmissions';
import { getOwnerPriorityMeta, resolveOwnerNotePriority } from '../utils/ownerNotes';

interface EmployeeNoticePriorityBarProps {
  ownerNotes: OwnerNote[];
  onReplyOwnerNote?: (id: string, message: string) => Promise<void> | void;
  onJumpToAllNotices?: () => void;
}

const BAR_TONE: Record<
  OwnerNotePriorityLevel,
  { wrap: string; badge: string; accentText: string }
> = {
  p1_critical: {
    wrap: 'bg-[#FEF2F2] border-[#DC2626]',
    badge: 'bg-[#DC2626] text-white',
    accentText: 'text-[#991B1B]',
  },
  p2_high: {
    wrap: 'bg-[#FFF7ED] border-[#EA580C]',
    badge: 'bg-[#FF5C35] text-white',
    accentText: 'text-[#9A3412]',
  },
  p3_normal: {
    wrap: 'bg-[#FEFCE8] border-[#CA8A04]',
    badge: 'bg-[#FDE047] text-[#14121E]',
    accentText: 'text-[#854D0E]',
  },
  p4_low: {
    wrap: 'bg-[#F8FAFC] border-[#64748B]',
    badge: 'bg-[#E2E8F0] text-[#334155]',
    accentText: 'text-[#334155]',
  },
};

export const EmployeeNoticePriorityBar: React.FC<EmployeeNoticePriorityBarProps> = ({
  ownerNotes,
  onReplyOwnerNote,
  onJumpToAllNotices,
}) => {
  const activeNotices = useMemo(() => sortActiveNoticesForPriorityBar(ownerNotes), [ownerNotes]);
  const [idx, setIdx] = useState(0);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyDraft, setReplyDraft] = useState('');
  const [sending, setSending] = useState(false);

  const safeIdx = activeNotices.length > 0 ? idx % activeNotices.length : 0;
  const current = activeNotices[safeIdx] ?? null;

  const counts = useMemo(() => {
    let p1 = 0;
    let p2 = 0;
    for (const n of activeNotices) {
      const p = resolveOwnerNotePriority(n);
      if (p === 'p1_critical') p1 += 1;
      else if (p === 'p2_high') p2 += 1;
    }
    return { p1, p2, total: activeNotices.length };
  }, [activeNotices]);

  if (!current) {
    return (
      <div className="px-3.5 py-2 sm:px-5 bg-[#FBF9F4] border-b-2 border-[#14121E] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-[#58546B] font-bold">
          <Bell className="h-3.5 w-3.5 text-[#0F766E]" />
          <span>All clear — no urgent owner notices or priority alerts right now.</span>
        </div>
        {onJumpToAllNotices && (
          <button
            type="button"
            onClick={onJumpToAllNotices}
            className="text-[11px] font-extrabold text-[#14121E] underline underline-offset-2 hover:text-[#7C3AED]"
          >
            Notice Board
          </button>
        )}
      </div>
    );
  }

  const priority = resolveOwnerNotePriority(current);
  const meta = getOwnerPriorityMeta(priority);
  const tone = BAR_TONE[priority];

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onReplyOwnerNote || !replyDraft.trim()) return;
    setSending(true);
    try {
      await onReplyOwnerNote(current.id, replyDraft.trim());
      setReplyDraft('');
      setReplyOpen(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Synced Important Notice and Priority Bar"
      className={`border-b-2 border-[#14121E] px-3.5 py-2.5 sm:px-5 space-y-2 ${tone.wrap}`}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span
            className={`inline-flex items-center gap-1 rounded-lg border border-[#14121E] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider shrink-0 mt-0.5 ${tone.badge}`}
          >
            {priority === 'p1_critical' ? (
              <ShieldAlert className="h-3 w-3" />
            ) : (
              <AlertTriangle className="h-3 w-3" />
            )}
            {meta.code} {current.pinned ? '· PINNED' : meta.shortLabel}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className={`font-display text-xs sm:text-sm font-extrabold ${tone.accentText}`}>
                {current.title}
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#58546B]">
                · {current.category}
              </span>
              {current.targetOwner && (
                <span className="text-[10px] font-bold text-[#58546B]">
                  · For: {current.targetOwner}
                </span>
              )}
              {current.pinned && <Pin className="h-3 w-3 text-[#14121E]" />}
            </div>
            {current.details && (
              <p className="text-xs text-[#2B2639] line-clamp-2 mt-0.5">{current.details}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {counts.p1 > 0 && (
            <span className="rounded-md bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
              {counts.p1} P1
            </span>
          )}
          {counts.p2 > 0 && (
            <span className="rounded-md bg-[#FF5C35] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
              {counts.p2} P2
            </span>
          )}

          {activeNotices.length > 1 && (
            <div className="inline-flex items-center rounded-lg border border-[#14121E]/30 bg-white overflow-hidden">
              <button
                type="button"
                aria-label="Previous notice"
                onClick={() =>
                  setIdx((prev) => (prev - 1 + activeNotices.length) % activeNotices.length)
                }
                className="p-1 hover:bg-[#F5F2EB]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-1.5 font-mono text-[10px] font-extrabold text-[#14121E] tabular-nums">
                {safeIdx + 1}/{activeNotices.length}
              </span>
              <button
                type="button"
                aria-label="Next notice"
                onClick={() => setIdx((prev) => (prev + 1) % activeNotices.length)}
                className="p-1 hover:bg-[#F5F2EB]"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {onReplyOwnerNote && (
            <button
              type="button"
              onClick={() => setReplyOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-white px-2 py-1 text-[11px] font-extrabold text-[#14121E] hover:bg-[#F5F2EB]"
            >
              <MessageSquare className="h-3 w-3" />
              Reply ({current.discussionLog?.length || 0})
            </button>
          )}

          {onJumpToAllNotices && (
            <button
              type="button"
              onClick={onJumpToAllNotices}
              className="rounded-lg border border-[#14121E] bg-[#14121E] px-2.5 py-1 text-[11px] font-extrabold text-[#D7FF40] whitespace-nowrap"
            >
              All Notices ({counts.total})
            </button>
          )}
        </div>
      </div>

      {replyOpen && onReplyOwnerNote && (
        <form onSubmit={handleSendReply} className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={replyDraft}
            onChange={(e) => setReplyDraft(e.target.value)}
            maxLength={220}
            placeholder="Write a quick update/acknowledgement synced to owners..."
            aria-label="Quick reply to owner notice"
            className="studio-input !py-1.5 text-xs bg-white flex-1"
          />
          <button
            type="submit"
            disabled={sending || !replyDraft.trim()}
            className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E] disabled:opacity-60"
          >
            <Send className="h-3 w-3" />
            Send
          </button>
        </form>
      )}
    </div>
  );
};
