import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Clock, PhoneCall, PhoneMissed, TrendingUp, Users } from 'lucide-react';
import type { FollowUpReminder } from '../types/erp';
import { computeCallStats, formatCompactTalkTime } from '../utils/callTimerUtils';

interface CallStatsStripProps {
  reminders: FollowUpReminder[];
  todayIso: string;
}

export function CallStatsStrip({ reminders, todayIso }: CallStatsStripProps) {
  const [showCallers, setShowCallers] = useState(false);
  const stats = useMemo(() => computeCallStats(reminders, todayIso), [reminders, todayIso]);

  if (stats.totalCalls === 0) return null;

  return (
    <div className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF7] p-3 shadow-[3px_3px_0_#14121E] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#14121E]">
          <PhoneCall className="w-3.5 h-3.5 text-[#0F766E]" />
          Call Timer &amp; Activity Tracker
        </div>
        {stats.byCaller.length > 0 && (
          <button
            type="button"
            onClick={() => setShowCallers((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#14121E]/25 bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition"
          >
            <Users className="w-3 h-3" />
            By Caller ({stats.byCaller.length})
            {showCallers ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        <div className="rounded-xl border border-[#14121E]/15 bg-white px-2.5 py-2">
          <div className="text-[10px] font-bold uppercase text-[#5B586B]">Today Calls</div>
          <div className="font-display text-lg font-black text-[#14121E] tabular-nums">
            {stats.todayCalls}
            <span className="ml-1 text-[10px] font-bold text-[#0F766E]">
              ({stats.todayConnected} done)
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[#14121E]/15 bg-white px-2.5 py-2">
          <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[#5B586B]">
            <PhoneMissed className="w-3 h-3 text-[#E11D48]" />
            No Answer Today
          </div>
          <div className="font-display text-lg font-black text-[#9F1239] tabular-nums">
            {stats.todayNoAnswer}
          </div>
        </div>

        <div className="rounded-xl border border-[#14121E]/15 bg-white px-2.5 py-2">
          <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[#5B586B]">
            <Clock className="w-3 h-3 text-[#7C3AED]" />
            Talk Time Today
          </div>
          <div className="font-display text-lg font-black text-[#14121E] tabular-nums">
            {formatCompactTalkTime(stats.todayTalkSeconds)}
          </div>
        </div>

        <div className="rounded-xl border border-[#14121E]/15 bg-white px-2.5 py-2">
          <div className="text-[10px] font-bold uppercase text-[#5B586B]">Avg Call Today</div>
          <div className="font-display text-lg font-black text-[#14121E] tabular-nums">
            {formatCompactTalkTime(stats.todayAvgSeconds)}
          </div>
        </div>

        <div className="rounded-xl border border-[#14121E]/15 bg-white px-2.5 py-2 col-span-2 sm:col-span-1">
          <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[#5B586B]">
            <TrendingUp className="w-3 h-3 text-[#0F766E]" />
            Connect Rate
          </div>
          <div className="font-display text-lg font-black text-[#0F766E] tabular-nums">
            {stats.completionRatePct}%
            <span className="ml-1 text-[10px] font-bold text-[#5B586B]">
              ({stats.totalCalls} all)
            </span>
          </div>
        </div>
      </div>

      {showCallers && (
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#14121E]/10">
          {stats.byCaller.map((c) => (
            <div
              key={c.caller}
              className="inline-flex items-center gap-2 rounded-lg border border-[#14121E]/20 bg-white px-2.5 py-1 text-[11px]"
            >
              <span className="font-extrabold text-[#14121E]">{c.caller}</span>
              <span className="font-mono font-bold text-[#0F766E]">{c.calls} calls</span>
              <span className="font-mono text-[#5B586B]">
                {formatCompactTalkTime(c.talkSeconds)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
