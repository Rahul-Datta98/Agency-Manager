import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ListChecks,
  PhoneCall,
  PhoneMissed,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { FollowUpReminder } from '../types/erp';
import { getOutcomeMeta } from '../utils/callNotesUtils';
import {
  buildCallLogCsv,
  buildCallLogRows,
  computeCallStats,
  formatCallDuration,
  formatCompactTalkTime,
} from '../utils/callTimerUtils';

interface CallStatsStripProps {
  reminders: FollowUpReminder[];
  todayIso: string;
}

export function CallStatsStrip({ reminders, todayIso }: CallStatsStripProps) {
  const [showCallers, setShowCallers] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const stats = useMemo(() => computeCallStats(reminders, todayIso), [reminders, todayIso]);
  const logRows = useMemo(() => buildCallLogRows(reminders), [reminders]);

  if (stats.totalCalls === 0) return null;

  const handleExportCsv = () => {
    const csv = buildCallLogCsv(logRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `desi-muchads-call-log-${todayIso}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF7] p-3 shadow-[3px_3px_0_#14121E] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#14121E]">
          <PhoneCall className="w-3.5 h-3.5 text-[#0F766E]" />
          Call Timer &amp; Activity Tracker
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {logRows.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setShowLog((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#14121E]/25 bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition"
              >
                <ListChecks className="w-3 h-3" />
                Call Log ({logRows.length})
                {showLog ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                title="Export all call logs with date, start time, end time, and duration as CSV"
                className="inline-flex items-center gap-1 rounded-lg border border-[#14121E]/25 bg-[#CCFBF1] px-2 py-0.5 text-[10px] font-extrabold text-[#0F766E] hover:bg-[#D7FF40] hover:text-[#14121E] transition"
              >
                <Download className="w-3 h-3" />
                Export CSV
              </button>
            </>
          )}
          {stats.byCaller.length > 0 && (
            <button
              type="button"
              onClick={() => setShowCallers((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#14121E]/25 bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition"
            >
              <Users className="w-3 h-3" />
              By Caller ({stats.byCaller.length})
              {showCallers ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          )}
        </div>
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
            {stats.todayTimedCalls > 0 && (
              <span className="ml-1 text-[10px] font-bold text-[#5B586B]">
                ({stats.todayTimedCalls} timed)
              </span>
            )}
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

      {showLog && (
        <div className="pt-2 border-t border-[#14121E]/15 space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
            <span>Recent Call Log (Newest {Math.min(40, logRows.length)} of {logRows.length})</span>
            {stats.totalTimedCalls > 0 && (
              <span className="text-[#0F766E]">
                Total Timed Talk: {formatCompactTalkTime(stats.totalTalkSeconds)}
              </span>
            )}
          </div>
          <div className="overflow-x-auto rounded-xl border-2 border-[#14121E] bg-white">
            <table className="w-full min-w-[680px] text-left text-[11px]">
              <thead className="bg-[#F5F2EB] border-b border-[#14121E]/15 text-[10px] font-black uppercase tracking-wider text-[#5B586B]">
                <tr>
                  <th className="px-2.5 py-1.5">Date · Start → End</th>
                  <th className="px-2.5 py-1.5">Duration</th>
                  <th className="px-2.5 py-1.5">Business / Client</th>
                  <th className="px-2.5 py-1.5">Caller</th>
                  <th className="px-2.5 py-1.5">Outcome</th>
                  <th className="px-2.5 py-1.5">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#14121E]/10">
                {logRows.slice(0, 40).map((row) => {
                  const meta = getOutcomeMeta(row.outcome);
                  return (
                    <tr key={`${row.reminderId}_${row.id}`} className="hover:bg-[#FFFDF7]">
                      <td className="px-2.5 py-1.5 font-mono text-[10px] font-bold text-[#14121E] whitespace-nowrap">
                        {row.timeRangeLabel}
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        {row.durationSeconds > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded border border-[#14121E]/25 bg-[#CCFBF1] px-1.5 py-0.5 font-mono text-[10px] font-black text-[#0F766E]">
                            {formatCallDuration(row.durationSeconds)}
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-[#5B586B]">—</span>
                        )}
                      </td>
                      <td className="px-2.5 py-1.5">
                        <div className="font-extrabold text-[#14121E] leading-tight">
                          {row.businessName}
                        </div>
                        {(row.contactName || row.phone) && (
                          <div className="text-[10px] text-[#5B586B] font-mono">
                            {[row.contactName, row.phone].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-1.5 font-bold text-[#14121E] whitespace-nowrap">
                        {row.caller}
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-extrabold ${meta.badgeClass}`}
                        >
                          {meta.shortLabel}
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5 text-[#3B384A] max-w-[240px] truncate">
                        {row.summaryClean || 'Call logged'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
