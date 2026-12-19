import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Clock,
  Flame,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  UserPlus,
} from 'lucide-react';
import type {
  CurrencyCode,
  Deal,
  FollowUpReminder,
  LeadContact,
  SalesPerformanceRecord,
} from '../types/erp';
import { formatCurrencyCompact } from '../utils/erpCalculations';
import {
  computeFunnelReport,
  computeLostReasonBreakdown,
  computeSalesGamification,
} from '../utils/crmEnterpriseSuite';

interface CrmInsightsTabProps {
  currency: CurrencyCode;
  leads: LeadContact[];
  deals: Deal[];
  reminders: FollowUpReminder[];
  salesPerformance: SalesPerformanceRecord[];
  todayIso: string;
  onQuickFollowUpLead: (lead: LeadContact) => void;
  onOpenDeal: (deal: Deal) => void;
}

export function CrmInsightsTab({
  currency,
  leads,
  deals,
  reminders,
  salesPerformance,
  todayIso,
  onQuickFollowUpLead,
  onOpenDeal,
}: CrmInsightsTabProps) {
  const [monthlyTarget, setMonthlyTarget] = useState(25);

  const funnel = useMemo(
    () => computeFunnelReport(leads, deals, reminders, todayIso),
    [leads, deals, reminders, todayIso],
  );
  const lostBreakdown = useMemo(() => computeLostReasonBreakdown(deals), [deals]);
  const leaderboard = useMemo(
    () => computeSalesGamification(leads, reminders, salesPerformance, monthlyTarget),
    [leads, reminders, salesPerformance, monthlyTarget],
  );

  const maxStageCount = Math.max(1, ...funnel.stages.map((s) => s.count));

  return (
    <div className="space-y-5 studio-list-perf">
      {/* Top Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="studio-card-sm p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
            Open Pipeline
          </div>
          <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
            {formatCurrencyCompact(funnel.totalPipelineValue, currency)}
          </div>
        </div>
        <div className="studio-card-sm p-4 bg-[#D7FF40]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#14121E]">
            Weighted Forecast
          </div>
          <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
            {formatCurrencyCompact(funnel.weightedPipelineValue, currency)}
          </div>
        </div>
        <div className="studio-card-sm p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
            Win Rate
          </div>
          <div className="font-display text-2xl font-extrabold text-[#0F766E] mt-1 tabular-nums">
            {funnel.winRatePct}%
          </div>
        </div>
        <div className="studio-card-sm p-4 bg-[#FFE4E6]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#9F1239]">
            Unattended Leads
          </div>
          <div className="font-display text-2xl font-extrabold text-[#9F1239] mt-1 tabular-nums">
            {funnel.unattendedLeads.length}
          </div>
        </div>
      </div>

      {/* Funnel Drop-off & Lost Reasons */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="studio-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-extrabold text-[#14121E] flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#7C3AED]" />
                Stage Funnel &amp; Weighted Forecast
              </h2>
              <p className="text-xs text-[#5B586B] mt-0.5">
                Deal velocity snapshot and probability-weighted revenue by stage.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {funnel.stages.map((s) => {
              const barPct = Math.max(4, Math.round((s.count / maxStageCount) * 100));
              return (
                <div key={s.stage} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-[#14121E]">
                      {s.label}{' '}
                      <span className="text-[#5B586B] font-medium">({s.count} deals · {s.conversionPct}%)</span>
                    </span>
                    <span className="font-mono text-[#6D28D9] tabular-nums">
                      {formatCurrencyCompact(s.weightedValue, currency)}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#F5F2EB] overflow-hidden border border-[#14121E]/15">
                    <div
                      className={`h-full rounded-full transition-all ${
                        s.stage === 'won' ? 'bg-[#0D9488]' : 'bg-[#7C3AED]'
                      }`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="studio-card p-5 space-y-4">
          <div>
            <h2 className="font-display text-base font-extrabold text-[#14121E] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#E11D48]" />
              Structured Lost Reasons
            </h2>
            <p className="text-xs text-[#5B586B] mt-0.5">
              Win/loss insight from every deal archived with a standardized reason.
            </p>
          </div>

          {lostBreakdown.length === 0 ? (
            <div className="rounded-xl bg-[#F5F2EB] border border-[#14121E]/15 p-5 text-center text-xs text-[#5B586B]">
              No lost deals recorded yet. Moving any deal to <strong>Lost</strong> prompts a structured reason for reporting.
            </div>
          ) : (
            <div className="space-y-2.5">
              {lostBreakdown.map((item) => (
                <div key={item.reason} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-[#14121E] truncate pr-2">{item.reason}</span>
                    <span className="font-mono text-[#9F1239] tabular-nums shrink-0">
                      {item.count} ({item.pct}%) · {formatCurrencyCompact(item.lostValue, currency)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#F5F2EB] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#E11D48]"
                      style={{ width: `${Math.max(6, item.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {funnel.utmStats.length > 0 && (
            <div className="pt-3 border-t border-[#14121E]/15 space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#5B586B] flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-[#0F766E]" />
                Top UTM Attribution Campaigns
              </div>
              <div className="space-y-1.5">
                {funnel.utmStats.slice(0, 4).map((u) => (
                  <div
                    key={u.campaign}
                    className="flex items-center justify-between text-xs rounded-lg bg-[#F5F2EB] px-2.5 py-1.5"
                  >
                    <span className="font-semibold text-[#14121E] truncate">{u.campaign}</span>
                    <span className="font-mono font-bold text-[#0F766E] tabular-nums shrink-0 ml-2">
                      {u.count} leads · {formatCurrencyCompact(u.estValue, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Unattended Leads & Stale Deals Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="studio-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-extrabold text-[#14121E] flex items-center gap-2">
              <Flame className="w-4 h-4 text-[#FF5C35]" />
              Unattended Leads Queue ({funnel.unattendedLeads.length})
            </h2>
          </div>
          {funnel.unattendedLeads.length === 0 ? (
            <div className="rounded-xl bg-[#CCFBF1] border border-[#0F766E]/30 p-4 text-xs font-bold text-[#0F766E]">
              Zero unattended leads! Every active lead has a follow-up scheduled.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {funnel.unattendedLeads.slice(0, 20).map((lead) => (
                <div
                  key={lead.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-[#F5F2EB] border border-[#14121E]/15 p-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-[#14121E] truncate">
                      {lead.businessName}
                    </div>
                    <div className="text-xs text-[#5B586B] truncate">
                      {lead.contactPerson || 'No contact'} · {lead.phone || lead.email || 'No phone'} · {lead.generatedBy || 'Unassigned'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onQuickFollowUpLead(lead)}
                    className="studio-btn-pop px-2.5 py-1.5 text-[11px] shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Schedule
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="studio-card p-5 space-y-3">
          <h2 className="font-display text-base font-extrabold text-[#14121E] flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#92400E]" />
            Stale Deals Past Close Date ({funnel.staleDeals.length})
          </h2>
          {funnel.staleDeals.length === 0 ? (
            <div className="rounded-xl bg-[#CCFBF1] border border-[#0F766E]/30 p-4 text-xs font-bold text-[#0F766E]">
              All open deals are on schedule!
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {funnel.staleDeals.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-[#FEF3C7] border border-[#D97706]/30 p-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-[#14121E] truncate">{d.title}</div>
                    <div className="text-xs text-[#92400E] truncate">
                      {d.companyName} · Close was {d.expectedCloseDate} · {formatCurrencyCompact(d.value, currency)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenDeal(d)}
                    className="studio-btn-outline px-2.5 py-1.5 text-[11px] shrink-0"
                  >
                    Review
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Sales Gamification Leaderboard & Badges */}
      <section className="studio-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-extrabold text-[#14121E] flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#D97706]" />
              Sales Gamification Leaderboard &amp; Badges
            </h2>
            <p className="text-xs text-[#5B586B] mt-0.5">
              Live points: Leads (+5), Logged Calls (+3), Follow-Ups Done (+4), Won Deals (+25).
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-bold text-[#5B586B]">
            <Target className="w-3.5 h-3.5 text-[#7C3AED]" />
            Monthly Lead Target
            <input
              type="number"
              min={5}
              max={500}
              value={monthlyTarget}
              onChange={(e) => setMonthlyTarget(Math.max(5, Number(e.target.value) || 25))}
              className="studio-input w-20 py-1 px-2 text-xs font-mono"
            />
          </label>
        </div>

        {leaderboard.length === 0 ? (
          <div className="rounded-xl bg-[#F5F2EB] p-4 text-xs text-[#5B586B] text-center">
            Log leads, calls, or follow-ups to populate your live team leaderboard.
          </div>
        ) : (
          <div className="space-y-2.5">
            {leaderboard.slice(0, 10).map((rep, idx) => (
              <div
                key={rep.name}
                className="rounded-xl border border-[#14121E]/15 bg-[#F5F2EB] p-3.5 flex flex-col sm:flex-row sm:items-center gap-3 justify-between"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`h-9 w-9 rounded-xl font-display text-sm font-extrabold flex items-center justify-center shrink-0 border border-[#14121E]/20 ${
                      idx === 0
                        ? 'bg-[#D7FF40] text-[#14121E]'
                        : idx === 1
                          ? 'bg-[#EDE9FE] text-[#6D28D9]'
                          : 'bg-white text-[#14121E]'
                    }`}
                  >
                    #{idx + 1}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-display text-sm font-extrabold text-[#14121E] truncate">
                        {rep.name}
                      </span>
                      {rep.badges.map((b) => (
                        <span
                          key={b}
                          className="inline-flex items-center gap-1 rounded-md bg-[#EDE9FE] text-[#6D28D9] px-1.5 py-0.5 text-[10px] font-bold"
                        >
                          {b === 'Rainmaker' || b === 'Closer' ? (
                            <Award className="w-2.5 h-2.5" />
                          ) : (
                            <Sparkles className="w-2.5 h-2.5" />
                          )}
                          {b}
                        </span>
                      ))}
                    </div>
                    <div className="text-[11px] text-[#5B586B] mt-0.5">
                      {rep.leadsCount} leads · {rep.callsLogged} calls · {rep.followUpsDone} follow-ups · {rep.wonDeals} won
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="w-32 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-bold text-[#5B586B]">
                      <span>Target</span>
                      <span className="font-mono text-[#14121E]">{rep.targetPct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-white overflow-hidden border border-[#14121E]/15">
                      <div
                        className="h-full bg-[#0D9488]"
                        style={{ width: `${rep.targetPct}%` }}
                      />
                    </div>
                  </div>
                  <div className="text-right min-w-[68px]">
                    <div className="font-mono text-base font-extrabold text-[#6D28D9] tabular-nums">
                      {rep.points}
                    </div>
                    <div className="text-[10px] font-bold uppercase text-[#5B586B]">PTS</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
