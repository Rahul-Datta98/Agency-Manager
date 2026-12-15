import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Bot,
  Briefcase,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Flame,
  Mail,
  Megaphone,
  MessageCircle,
  Play,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Trophy,
  UserCheck,
  Zap,
} from 'lucide-react';
import type {
  Campaign,
  Client,
  CurrencyCode,
  Deal,
  DeliverableTask,
  FollowUpReminder,
  HelpdeskTicket,
  Invoice,
  LeadContact,
  LeaveRequest,
  RecurringExpense,
  SalesPerformanceRecord,
} from '../types/erp';
import {
  buildOwnerPerformanceDigest,
  buildWeeklyClientCampaignReports,
  computeEscalatedReminders,
  detectRevisionScopeCreep,
  evaluateBackupReminderStatus,
  evaluateCampaignGuardrails,
  findOverdueInvoicesForReminder,
  findRenewalAndHealthAlerts,
  findStaleDeals,
  findStuckOrOverdueDeliverables,
  findUntouchedLeadsForReassignment,
  scoreLeadContact,
  type AutomationConfig,
  type AutomationExecutionLog,
  type CampaignGuardrailAlert,
  type ClientRenewalHealthAlert,
  type ScopeCreepAlert,
  type StuckDeliverableAlert,
} from '../utils/automationEngine';
import { formatCurrency } from '../utils/erpCalculations';
import { computeSubscriptionBillingQueue } from '../utils/odooFeatures';
import { isRecurringExpenseDue } from '../utils/recurringExpenses';
import { formatIsoDateLocal, formatNowTimeLocal } from '../utils/calendarUtils';

interface AutomationsCenterPanelProps {
  config: AutomationConfig;
  onUpdateConfig: (patch: Partial<AutomationConfig>) => void;
  currency: CurrencyCode;
  agencyName: string;
  canEditAutomations: boolean;
  clients: Client[];
  deals: Deal[];
  invoices: Invoice[];
  recurringExpenses: RecurringExpense[];
  leadContacts: LeadContact[];
  followUpReminders: FollowUpReminder[];
  salesPerformance: SalesPerformanceRecord[];
  tasks: DeliverableTask[];
  campaigns: Campaign[];
  tickets: HelpdeskTicket[];
  leaveRequests: LeaveRequest[];
  repPool: string[];
  lastBackupIso: string | null;
  automationLogs: AutomationExecutionLog[];
  onRunMonthlyRetainers: () => Promise<number>;
  onRunOverdueInvoiceReminders: () => Promise<number>;
  onRunDueRecurringExpenses: () => Promise<number>;
  onRunAllDueAutomations: () => Promise<void>;
  onCreateReminderForDeal?: (deal: Deal) => Promise<void>;
  onCreateReminderForAlert?: (alert: ClientRenewalHealthAlert) => Promise<void>;
  onCreateScopeCreepQuote?: (alert: ScopeCreepAlert) => Promise<void>;
  onNudgeStuckDeliverable?: (alert: StuckDeliverableAlert) => Promise<void>;
  onCreateCampaignOptTask?: (alert: CampaignGuardrailAlert) => Promise<void>;
  onRunUntouchedLeadReassign?: () => Promise<number>;
  onExportBackupNow?: () => void;
  onNotify?: (msg: string) => void;
}

interface RuleToggleRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}

function RuleToggleRow({
  id,
  label,
  description,
  checked,
  disabled,
  onChange,
}: RuleToggleRowProps) {
  return (
    <label
      htmlFor={id}
      className={`flex items-start justify-between gap-3 rounded-xl border-2 px-3 py-2.5 transition ${
        checked
          ? 'border-[#14121E] bg-[#FFFDF8]'
          : 'border-[#14121E]/20 bg-white/70 opacity-80'
      } ${disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:border-[#14121E]'}`}
    >
      <div className="min-w-0">
        <div className="text-xs font-extrabold text-[#14121E]">{label}</div>
        <div className="text-[11px] text-[#5B586B] mt-0.5 leading-snug">{description}</div>
      </div>
      <div className="pt-0.5 shrink-0">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 rounded border-2 border-[#14121E] accent-[#14121E] cursor-pointer disabled:cursor-not-allowed"
        />
      </div>
    </label>
  );
}

const CATEGORY_BADGE_META: Record<
  AutomationExecutionLog['category'],
  { label: string; className: string }
> = {
  1: { label: '1 · Leads', className: 'bg-[#FEF3C7] text-[#92400E]' },
  2: { label: '2 · Reminders', className: 'bg-[#FFE4E6] text-[#9F1239]' },
  3: { label: '3 · Sales', className: 'bg-[#EDE9FE] text-[#6D28D9]' },
  4: { label: '4 · Finance', className: 'bg-[#CCFBF1] text-[#0F766E]' },
  5: { label: '5 · HR & Perf', className: 'bg-[#D7FF40] text-[#14121E]' },
  6: { label: '6 · Delivery', className: 'bg-[#DBEAFE] text-[#1D4ED8]' },
  7: { label: '7 · Ads & ROAS', className: 'bg-[#FCE7F3] text-[#BE185D]' },
  10: { label: '10 · Scoring & Ops', className: 'bg-[#FFEDD5] text-[#C2410C]' },
};

export function AutomationsCenterPanel({
  config,
  onUpdateConfig,
  currency,
  agencyName,
  canEditAutomations,
  clients,
  deals,
  invoices,
  recurringExpenses,
  leadContacts,
  followUpReminders,
  salesPerformance,
  tasks,
  campaigns,
  tickets,
  leaveRequests,
  repPool,
  lastBackupIso,
  automationLogs,
  onRunMonthlyRetainers,
  onRunOverdueInvoiceReminders,
  onRunDueRecurringExpenses,
  onRunAllDueAutomations,
  onCreateReminderForDeal,
  onCreateReminderForAlert,
  onCreateScopeCreepQuote,
  onNudgeStuckDeliverable,
  onCreateCampaignOptTask,
  onRunUntouchedLeadReassign,
  onExportBackupNow,
  onNotify,
}: AutomationsCenterPanelProps) {
  const [runningBatch, setRunningBatch] = useState<string | null>(null);
  const [copiedDigest, setCopiedDigest] = useState(false);
  const [copiedReportClientId, setCopiedReportClientId] = useState<string | null>(null);

  const now = useMemo(() => new Date(), []);
  const todayIso = formatIsoDateLocal(now);
  const nowTime = formatNowTimeLocal(now);

  const activeRuleCount = useMemo(() => {
    const flags = [
      config.roundRobinAssign,
      config.autoFollowUpOnStatus,
      config.autoPromoteQualifiedLead,
      config.deduplicateLeadImports,
      config.adminEscalationEnabled,
      config.whatsappEmailTemplatesEnabled,
      config.postCallSummaryPrompt,
      config.dealWonAutoOnboard,
      config.quoteConfirmedAutoInvoice,
      config.staleDealNudgeEnabled,
      config.monthlyRetainerAutoInvoice,
      config.overdueInvoiceReminders,
      config.recurringExpenseAutoPost,
      config.salesCompetitionAutoSync,
      config.ownerPerformanceDigestEnabled,
      config.retainerRenewalHealthAlerts,
      // Category 6
      config.deliverableCalendarAutoSync,
      config.clientApprovalAutoAdvance,
      config.revisionScopeCreepGuard,
      config.stuckReviewBottleneckAlerts,
      // Category 7
      config.campaignBudgetPacingAlerts,
      config.lowRoasWatchdogEnabled,
      config.weeklyClientCampaignReportEnabled,
      // Category 10
      config.autoLeadScoringEnabled,
      config.untouchedLeadAutoReassign,
      config.leaveCoverageAutoHandover,
      config.scheduledBackupReminderEnabled,
    ];
    return flags.filter(Boolean).length;
  }, [config]);

  const escalatedReminders = useMemo(
    () =>
      computeEscalatedReminders(
        followUpReminders,
        todayIso,
        nowTime,
        config.escalationThresholdMinutes,
      ),
    [followUpReminders, todayIso, nowTime, config.escalationThresholdMinutes],
  );

  const retainerQueue = useMemo(
    () => computeSubscriptionBillingQueue(clients, invoices, todayIso.slice(0, 7), 18),
    [clients, invoices, todayIso],
  );
  const dueRetainersCount = useMemo(
    () => retainerQueue.filter((item) => !item.alreadyInvoicedThisMonth).length,
    [retainerQueue],
  );

  const overdueInvoiceItems = useMemo(
    () =>
      findOverdueInvoicesForReminder(invoices, followUpReminders, todayIso).filter(
        (c) => !c.alreadyReminded,
      ),
    [invoices, followUpReminders, todayIso],
  );

  const dueRecurringExpenseItems = useMemo(
    () => recurringExpenses.filter((r) => isRecurringExpenseDue(r, todayIso)),
    [recurringExpenses, todayIso],
  );

  const staleDeals = useMemo(
    () => findStaleDeals(deals, todayIso, config.staleDealDays),
    [deals, todayIso, config.staleDealDays],
  );

  const renewalAlerts = useMemo(
    () => findRenewalAndHealthAlerts(clients, todayIso, config.renewalAlertDays),
    [clients, todayIso, config.renewalAlertDays],
  );

  // Category 6 computed alerts
  const scopeCreepAlerts = useMemo(
    () =>
      config.revisionScopeCreepGuard
        ? detectRevisionScopeCreep(tasks, tickets, clients, config.revisionLimitThreshold)
        : [],
    [config.revisionScopeCreepGuard, config.revisionLimitThreshold, tasks, tickets, clients],
  );

  const stuckDeliverables = useMemo(
    () =>
      config.stuckReviewBottleneckAlerts
        ? findStuckOrOverdueDeliverables(tasks, todayIso)
        : [],
    [config.stuckReviewBottleneckAlerts, tasks, todayIso],
  );

  // Category 7 computed alerts & reports
  const campaignGuardrails = useMemo(
    () =>
      evaluateCampaignGuardrails(campaigns, {
        budgetAlertEnabled: config.campaignBudgetPacingAlerts,
        budgetThresholdPct: config.budgetAlertThresholdPct,
        lowRoasEnabled: config.lowRoasWatchdogEnabled,
        minRoasThreshold: config.minRoasThreshold,
      }),
    [
      campaigns,
      config.campaignBudgetPacingAlerts,
      config.budgetAlertThresholdPct,
      config.lowRoasWatchdogEnabled,
      config.minRoasThreshold,
    ],
  );

  const weeklyCampaignReports = useMemo(
    () =>
      config.weeklyClientCampaignReportEnabled
        ? buildWeeklyClientCampaignReports({
            campaigns,
            clients,
            agencyName,
            currency,
            todayIso,
          })
        : [],
    [config.weeklyClientCampaignReportEnabled, campaigns, clients, agencyName, currency, todayIso],
  );

  // Category 10 computed metrics
  const hotLeadsCount = useMemo(
    () => leadContacts.filter((l) => scoreLeadContact(l).tier === 'hot').length,
    [leadContacts],
  );

  const untouchedLeads = useMemo(
    () =>
      config.untouchedLeadAutoReassign
        ? findUntouchedLeadsForReassignment(leadContacts, followUpReminders, repPool, todayIso)
        : [],
    [config.untouchedLeadAutoReassign, leadContacts, followUpReminders, repPool, todayIso],
  );

  const approvedLeavesCount = useMemo(
    () => leaveRequests.filter((l) => l.status === 'approved').length,
    [leaveRequests],
  );

  const backupStatus = useMemo(
    () =>
      evaluateBackupReminderStatus(
        lastBackupIso,
        todayIso,
        config.backupReminderIntervalDays,
      ),
    [lastBackupIso, todayIso, config.backupReminderIntervalDays],
  );

  const ownerDigest = useMemo(
    () =>
      buildOwnerPerformanceDigest({
        agencyName,
        currency,
        leadContacts,
        followUpReminders,
        deals,
        invoices,
        clients,
        recurringExpenses,
        salesPerformance,
        todayIso,
        nowTimeHHMM: nowTime,
        escalationThresholdMinutes: config.escalationThresholdMinutes,
        renewalWindowDays: config.renewalAlertDays,
      }),
    [
      agencyName,
      currency,
      leadContacts,
      followUpReminders,
      deals,
      invoices,
      clients,
      recurringExpenses,
      salesPerformance,
      todayIso,
      nowTime,
      config.escalationThresholdMinutes,
      config.renewalAlertDays,
    ],
  );

  const digestWhatsappUrl = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(ownerDigest.shareableText)}`,
    [ownerDigest.shareableText],
  );

  const runAction = async (key: string, fn: () => Promise<unknown>) => {
    setRunningBatch(key);
    try {
      await fn();
    } finally {
      setRunningBatch(null);
    }
  };

  const handleCopyDigest = async () => {
    try {
      await navigator.clipboard.writeText(ownerDigest.shareableText);
      setCopiedDigest(true);
      onNotify?.('Owner Performance Digest copied to clipboard.');
      window.setTimeout(() => setCopiedDigest(false), 2200);
    } catch {
      onNotify?.('Clipboard unavailable — use the WhatsApp button to share.');
    }
  };

  const handleCopyCampaignReport = async (clientId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReportClientId(clientId);
      onNotify?.('Weekly client campaign report copied to clipboard.');
      window.setTimeout(() => setCopiedReportClientId(null), 2200);
    } catch {
      onNotify?.('Clipboard unavailable — use the WhatsApp or Email button.');
    }
  };

  const totalDueBatchItems =
    dueRetainersCount +
    overdueInvoiceItems.length +
    dueRecurringExpenseItems.length +
    untouchedLeads.length;

  return (
    <div className="space-y-6">
      {/* Masthead */}
      <div className="studio-card p-5 bg-[#FFFDF8] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#6D28D9]">
              <Zap className="w-3.5 h-3.5" />
              8-Category Live Agency Automation Engine (1–5 + 6, 7, 10)
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#14121E]">
              Automations Command Center
            </h2>
            <p className="text-xs text-[#5B586B] mt-0.5">
              Zero-touch triggers for Leads &amp; Smart Scoring, Escalations, Deal Onboarding, Billing, Creative Delivery &amp; Approvals, Ad Spend/ROAS Guardrails, and Leave Coverage.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canEditAutomations || runningBatch !== null}
              onClick={() => void runAction('all', onRunAllDueAutomations)}
              className="studio-btn-primary px-4 py-2.5 text-xs disabled:opacity-50"
            >
              {runningBatch === 'all' ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              {runningBatch === 'all'
                ? 'Running Automations...'
                : `Run All Due Automations (${totalDueBatchItems})`}
            </button>
          </div>
        </div>

        {/* Live Automation Pulse KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-2">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#14121E]/75">
              Active Rules
            </div>
            <div className="font-display text-lg font-extrabold text-[#14121E]">
              {activeRuleCount} / 27
            </div>
          </div>

          <div className="rounded-xl border-2 border-[#14121E] bg-white px-3 py-2">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
              Escalated Calls
            </div>
            <div
              className={`font-display text-lg font-extrabold ${
                escalatedReminders.length > 0 ? 'text-[#E11D48]' : 'text-[#0F766E]'
              }`}
            >
              {escalatedReminders.length}
            </div>
          </div>

          <div className="rounded-xl border-2 border-[#14121E] bg-white px-3 py-2">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
              Due Retainers
            </div>
            <div className="font-display text-lg font-extrabold text-[#14121E]">
              {dueRetainersCount}
            </div>
          </div>

          <div className="rounded-xl border-2 border-[#14121E] bg-white px-3 py-2">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
              Overdue Invoices
            </div>
            <div
              className={`font-display text-lg font-extrabold ${
                overdueInvoiceItems.length > 0 ? 'text-[#E11D48]' : 'text-[#14121E]'
              }`}
            >
              {overdueInvoiceItems.length}
            </div>
          </div>

          <div className="rounded-xl border-2 border-[#14121E] bg-white px-3 py-2">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
              Stale Deals
            </div>
            <div className="font-display text-lg font-extrabold text-[#92400E]">
              {staleDeals.length}
            </div>
          </div>

          <div className="rounded-xl border-2 border-[#14121E] bg-white px-3 py-2">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
              Renewal / Risk
            </div>
            <div className="font-display text-lg font-extrabold text-[#6D28D9]">
              {renewalAlerts.length}
            </div>
          </div>
        </div>
      </div>

      {/* 5 Automation Categories Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Category 1: Lead Datasheet & Calling */}
        <div className="studio-card p-5 space-y-3 bg-white">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg border-2 border-[#14121E] bg-[#FEF3C7] flex items-center justify-center">
              <FileSpreadsheet className="w-4 h-4 text-[#92400E]" />
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#92400E]">
                Category 1
              </div>
              <h3 className="font-display text-base font-extrabold text-[#14121E]">
                Lead Datasheet &amp; Calling Automations
              </h3>
            </div>
          </div>

          <div className="space-y-2">
            <RuleToggleRow
              id="auto-round-robin"
              label="Round-Robin Auto-Assign on Upload"
              description="Automatically distributes CSV & PDF uploaded leads evenly across active reps when no assignee is specified."
              checked={config.roundRobinAssign}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ roundRobinAssign: v })}
            />
            <RuleToggleRow
              id="auto-lead-followup"
              label="Auto-Create Follow-Up Reminder on Status Change"
              description="When a lead changes to Follow-Up or Contacted, automatically schedules a reminder for the Owner & rep."
              checked={config.autoFollowUpOnStatus}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ autoFollowUpOnStatus: v })}
            />
            <RuleToggleRow
              id="auto-lead-promote"
              label="Lead-to-Pipeline Auto-Promotion"
              description="Automatically creates a Sales Pipeline Deal when a lead is marked Qualified or Converted."
              checked={config.autoPromoteQualifiedLead}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ autoPromoteQualifiedLead: v })}
            />
            <RuleToggleRow
              id="auto-lead-dedupe"
              label="Duplicate Lead Detection & Skipping"
              description="Flags and skips matching phone numbers or emails during CSV & PDF Lead Datasheet imports."
              checked={config.deduplicateLeadImports}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ deduplicateLeadImports: v })}
            />
          </div>
        </div>

        {/* Category 2: Follow-Up Reminder & Escalation */}
        <div className="studio-card p-5 space-y-3 bg-white">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg border-2 border-[#14121E] bg-[#FFE4E6] flex items-center justify-center">
              <BellRing className="w-4 h-4 text-[#9F1239]" />
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#9F1239]">
                Category 2
              </div>
              <h3 className="font-display text-base font-extrabold text-[#14121E]">
                Follow-Up Reminder &amp; Escalation
              </h3>
            </div>
          </div>

          <div className="space-y-2">
            <RuleToggleRow
              id="auto-escalation"
              label="Admin & Owner Escalation Alerts"
              description="Flags reminders overdue past the threshold below with an ESCALATED alert badge in Admin & Header Bell."
              checked={config.adminEscalationEnabled}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ adminEscalationEnabled: v })}
            />
            <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#14121E]/20 bg-[#FAF7F0] px-3 py-2">
              <label
                htmlFor="auto-escalation-mins"
                className="text-xs font-bold text-[#14121E] flex items-center gap-1.5"
              >
                <Clock className="w-3.5 h-3.5 text-[#9F1239]" />
                Escalate overdue reminders after (minutes)
              </label>
              <input
                id="auto-escalation-mins"
                type="number"
                min={5}
                max={1440}
                disabled={!canEditAutomations}
                value={config.escalationThresholdMinutes}
                onChange={(e) =>
                  onUpdateConfig({
                    escalationThresholdMinutes: Math.max(5, Number(e.target.value) || 30),
                  })
                }
                className="studio-input !w-20 !py-1 text-xs font-mono font-bold text-center"
              />
            </div>
            <RuleToggleRow
              id="auto-wa-email-templates"
              label="1-Click WhatsApp & Email Follow-Up Templates"
              description="Adds pre-filled WhatsApp & Email follow-up buttons using the client’s name and last call remarks."
              checked={config.whatsappEmailTemplatesEnabled}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ whatsappEmailTemplatesEnabled: v })}
            />
            <RuleToggleRow
              id="auto-post-call-prompt"
              label="Post-Call Summary Prompt"
              description="Displays a quick log prompt immediately after clicking Call on any Lead Datasheet row or Reminder."
              checked={config.postCallSummaryPrompt}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ postCallSummaryPrompt: v })}
            />
          </div>
        </div>

        {/* Category 3: Sales Pipeline, Proposals & Onboarding */}
        <div className="studio-card p-5 space-y-3 bg-white">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg border-2 border-[#14121E] bg-[#EDE9FE] flex items-center justify-center">
              <TrendingUp className="w-4 h-4 text-[#6D28D9]" />
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#6D28D9]">
                Category 3
              </div>
              <h3 className="font-display text-base font-extrabold text-[#14121E]">
                Sales Pipeline, Proposals &amp; Onboarding
              </h3>
            </div>
          </div>

          <div className="space-y-2">
            <RuleToggleRow
              id="auto-deal-won"
              label="Deal Won → Auto-Onboarding Pack"
              description="Creates Client Account (if new), starter GST Retainer Invoice, Kickoff Calendar Event, and 3 Onboarding Deliverables."
              checked={config.dealWonAutoOnboard}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ dealWonAutoOnboard: v })}
            />
            <RuleToggleRow
              id="auto-quote-invoice"
              label="Confirmed Quotation → Auto-Invoice Draft"
              description="Automatically generates a matching GST Invoice draft the moment a Sales Quotation is Confirmed."
              checked={config.quoteConfirmedAutoInvoice}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ quoteConfirmedAutoInvoice: v })}
            />
            <RuleToggleRow
              id="auto-stale-deals"
              label="Stale Deal Follow-Up Nudges"
              description="Surfaces open deals past their expected close date or stalled beyond the threshold below."
              checked={config.staleDealNudgeEnabled}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ staleDealNudgeEnabled: v })}
            />
            <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#14121E]/20 bg-[#FAF7F0] px-3 py-2">
              <label
                htmlFor="auto-stale-days"
                className="text-xs font-bold text-[#14121E] flex items-center gap-1.5"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-[#92400E]" />
                Flag open deals overdue by (days)
              </label>
              <input
                id="auto-stale-days"
                type="number"
                min={1}
                max={90}
                disabled={!canEditAutomations}
                value={config.staleDealDays}
                onChange={(e) =>
                  onUpdateConfig({
                    staleDealDays: Math.max(1, Number(e.target.value) || 7),
                  })
                }
                className="studio-input !w-20 !py-1 text-xs font-mono font-bold text-center"
              />
            </div>
          </div>
        </div>

        {/* Category 4: Finance, Billing & Recurring Ops */}
        <div className="studio-card p-5 space-y-3 bg-white">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg border-2 border-[#14121E] bg-[#CCFBF1] flex items-center justify-center">
              <Receipt className="w-4 h-4 text-[#0F766E]" />
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0F766E]">
                Category 4
              </div>
              <h3 className="font-display text-base font-extrabold text-[#14121E]">
                Finance, Billing &amp; Recurring Ops
              </h3>
            </div>
          </div>

          <div className="space-y-2">
            <RuleToggleRow
              id="auto-retainers"
              label="Monthly Retainer Auto-Invoicing"
              description="Queues & generates monthly GST retainer invoices for every active client not yet billed this cycle."
              checked={config.monthlyRetainerAutoInvoice}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ monthlyRetainerAutoInvoice: v })}
            />
            <RuleToggleRow
              id="auto-overdue-invoices"
              label="Overdue Invoice Payment Reminders (3d / 7d / 15d+)"
              description="Creates prioritized payment follow-up reminders with escalation tiers for unpaid overdue invoices."
              checked={config.overdueInvoiceReminders}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ overdueInvoiceReminders: v })}
            />
            <RuleToggleRow
              id="auto-recurring-expenses"
              label="Due Recurring Expense Auto-Posting"
              description="Posts due agency SaaS subscriptions, rent, and payroll retainers into Expenses and advances their next due date."
              checked={config.recurringExpenseAutoPost}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ recurringExpenseAutoPost: v })}
            />

            <div className="pt-1 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!canEditAutomations || runningBatch !== null || dueRetainersCount === 0}
                onClick={() => void runAction('retainers', onRunMonthlyRetainers)}
                className="studio-btn-outline px-3 py-1.5 text-xs disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#0F766E]" />
                Generate Retainer Invoices ({dueRetainersCount})
              </button>
              <button
                type="button"
                disabled={!canEditAutomations || runningBatch !== null || overdueInvoiceItems.length === 0}
                onClick={() => void runAction('overdue_inv', onRunOverdueInvoiceReminders)}
                className="studio-btn-outline px-3 py-1.5 text-xs disabled:opacity-50"
              >
                <BellRing className="w-3.5 h-3.5 text-[#E11D48]" />
                Queue Overdue Reminders ({overdueInvoiceItems.length})
              </button>
              <button
                type="button"
                disabled={
                  !canEditAutomations || runningBatch !== null || dueRecurringExpenseItems.length === 0
                }
                onClick={() => void runAction('expenses', onRunDueRecurringExpenses)}
                className="studio-btn-outline px-3 py-1.5 text-xs disabled:opacity-50"
              >
                <Receipt className="w-3.5 h-3.5 text-[#6D28D9]" />
                Post Due Expenses ({dueRecurringExpenseItems.length})
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Category 5 + Live Owner Performance Digest */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 studio-card p-5 space-y-3 bg-white">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] flex items-center justify-center">
              <Trophy className="w-4 h-4 text-[#14121E]" />
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#14121E]">
                Category 5
              </div>
              <h3 className="font-display text-base font-extrabold text-[#14121E]">
                Employee Performance &amp; HR Automations
              </h3>
            </div>
          </div>

          <div className="space-y-2">
            <RuleToggleRow
              id="auto-sales-perf"
              label="Real-Time Sales Competition Auto-Sync"
              description="Automatically updates each employee’s Collected, Working, Calls, Follow-Ups & Completed scores on the leaderboard when they act."
              checked={config.salesCompetitionAutoSync}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ salesCompetitionAutoSync: v })}
            />
            <RuleToggleRow
              id="auto-owner-digest"
              label="Owner Daily & Weekly Performance Digest"
              description="Compiles live calls, completed leads, revenue pipeline, top rep, and escalations into a 1-click shareable WhatsApp/clipboard summary."
              checked={config.ownerPerformanceDigestEnabled}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ ownerPerformanceDigestEnabled: v })}
            />
            <RuleToggleRow
              id="auto-renewal-health"
              label="Retainer Renewal (30d) & At-Risk Client Alerts"
              description="Monitors client renewal dates and at-risk statuses so Owners & Managers can trigger retention calls early."
              checked={config.retainerRenewalHealthAlerts}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ retainerRenewalHealthAlerts: v })}
            />
            <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#14121E]/20 bg-[#FAF7F0] px-3 py-2">
              <label
                htmlFor="auto-renewal-days"
                className="text-xs font-bold text-[#14121E] flex items-center gap-1.5"
              >
                <Briefcase className="w-3.5 h-3.5 text-[#6D28D9]" />
                Alert before retainer renewal (days)
              </label>
              <input
                id="auto-renewal-days"
                type="number"
                min={5}
                max={120}
                disabled={!canEditAutomations}
                value={config.renewalAlertDays}
                onChange={(e) =>
                  onUpdateConfig({
                    renewalAlertDays: Math.max(5, Number(e.target.value) || 30),
                  })
                }
                className="studio-input !w-20 !py-1 text-xs font-mono font-bold text-center"
              />
            </div>
          </div>
        </div>

        {/* Live Owner Performance Digest Card */}
        <div className="lg:col-span-6 studio-card p-5 bg-[#14121E] text-white space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#D7FF40] inline-flex items-center gap-1.5">
                <Bot className="w-3.5 h-3.5" />
                Live Owner Performance Digest
              </div>
              <h3 className="font-display text-base font-extrabold text-white">
                {agencyName} Daily Brief ({todayIso})
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopyDigest()}
                className="inline-flex items-center gap-1 rounded-xl border-2 border-[#D7FF40] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:brightness-95 transition"
              >
                {copiedDigest ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedDigest ? 'Copied' : 'Copy Digest'}
              </button>
              <a
                href={digestWhatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-xl border-2 border-white/25 bg-white/10 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-[#0D9488] hover:border-[#0D9488] transition"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </a>
            </div>
          </div>

          <pre className="rounded-xl border border-white/15 bg-white/5 p-3.5 text-[11px] leading-relaxed font-mono text-white/90 whitespace-pre-wrap overflow-x-auto max-h-60">
            {ownerDigest.shareableText}
          </pre>
        </div>
      </div>

      {/* NEW CATEGORIES 6, 7 & 10 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* CATEGORY 6: Creative Delivery, Content Calendar & Client Approvals */}
        <div className="studio-card p-5 space-y-3.5 bg-white">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl border-2 border-[#14121E] bg-[#DBEAFE] flex items-center justify-center shrink-0">
                <CalendarClock className="w-4 h-4 text-[#1D4ED8]" />
              </div>
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1D4ED8]">
                  Category 6
                </div>
                <h3 className="font-display text-base font-extrabold text-[#14121E]">
                  Creative Delivery, Calendar &amp; Approvals
                </h3>
              </div>
            </div>
            <span className="rounded-lg border border-[#14121E]/25 bg-[#DBEAFE]/50 px-2 py-0.5 text-[10px] font-extrabold text-[#1D4ED8]">
              {stuckDeliverables.length} Stuck · {scopeCreepAlerts.length} Scope
            </span>
          </div>

          <div className="space-y-2">
            <RuleToggleRow
              id="auto-deliv-cal"
              label="Deliverable-to-Calendar Auto-Sync"
              description="Creating or rescheduling a deliverable with a due date automatically creates or updates its slot on the Agency Calendar."
              checked={config.deliverableCalendarAutoSync}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ deliverableCalendarAutoSync: v })}
            />
            <RuleToggleRow
              id="auto-client-approval"
              label="Client Approval Auto-Advance & Notify"
              description="Approving a deliverable in Client Portal auto-completes its calendar slot, logs to #creative-reviews, and notifies the team."
              checked={config.clientApprovalAutoAdvance}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ clientApprovalAutoAdvance: v })}
            />
            <RuleToggleRow
              id="auto-scope-creep"
              label="Revision Limit & Scope-Creep Guard"
              description="Flags clients crossing the revision threshold below and offers a 1-click paid Add-On Quotation."
              checked={config.revisionScopeCreepGuard}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ revisionScopeCreepGuard: v })}
            />
            <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#14121E]/20 bg-[#FAF7F0] px-3 py-2">
              <label
                htmlFor="auto-rev-limit"
                className="text-xs font-extrabold text-[#14121E] flex items-center gap-1.5"
              >
                <ShieldAlert className="w-3.5 h-3.5 text-[#1D4ED8]" />
                Revision Limit Threshold (rounds)
              </label>
              <input
                id="auto-rev-limit"
                type="number"
                min={1}
                max={10}
                disabled={!canEditAutomations}
                value={config.revisionLimitThreshold}
                onChange={(e) =>
                  onUpdateConfig({
                    revisionLimitThreshold: Math.max(1, Math.min(10, Number(e.target.value) || 3)),
                  })
                }
                className="studio-input !w-20 !py-1 text-xs font-mono font-bold text-center"
              />
            </div>
            <RuleToggleRow
              id="auto-stuck-review"
              label="Stuck-in-Review & Overdue Deliverable Alerts"
              description="Flags deliverables overdue or waiting in review so Managers & Owners can unblock client approvals."
              checked={config.stuckReviewBottleneckAlerts}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ stuckReviewBottleneckAlerts: v })}
            />
          </div>
        </div>

        {/* CATEGORY 7: Marketing Campaigns, Ad Spend & ROAS Guardrails */}
        <div className="studio-card p-5 space-y-3.5 bg-white">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl border-2 border-[#14121E] bg-[#FCE7F3] flex items-center justify-center shrink-0">
                <Megaphone className="w-4 h-4 text-[#BE185D]" />
              </div>
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#BE185D]">
                  Category 7
                </div>
                <h3 className="font-display text-base font-extrabold text-[#14121E]">
                  Ad Spend Pacing &amp; ROAS Guardrails
                </h3>
              </div>
            </div>
            <span className="rounded-lg border border-[#14121E]/25 bg-[#FCE7F3]/60 px-2 py-0.5 text-[10px] font-extrabold text-[#BE185D]">
              {campaignGuardrails.length} Alert{campaignGuardrails.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="space-y-2">
            <RuleToggleRow
              id="auto-budget-pacing"
              label="Budget Pacing & Overspend Alerts"
              description="Warns when any Meta, Google, or YouTube campaign crosses the spend % threshold or exceeds 100% cap."
              checked={config.campaignBudgetPacingAlerts}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ campaignBudgetPacingAlerts: v })}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-[#14121E]/20 bg-[#FAF7F0] px-3 py-2">
                <label htmlFor="auto-budget-pct" className="text-[11px] font-extrabold text-[#14121E]">
                  Spend Alert (%)
                </label>
                <input
                  id="auto-budget-pct"
                  type="number"
                  min={50}
                  max={100}
                  disabled={!canEditAutomations}
                  value={config.budgetAlertThresholdPct}
                  onChange={(e) =>
                    onUpdateConfig({
                      budgetAlertThresholdPct: Math.max(50, Math.min(100, Number(e.target.value) || 80)),
                    })
                  }
                  className="studio-input !w-16 !py-1 text-xs font-mono font-bold text-center"
                />
              </div>
              <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-[#14121E]/20 bg-[#FAF7F0] px-3 py-2">
                <label htmlFor="auto-min-roas" className="text-[11px] font-extrabold text-[#14121E]">
                  Min ROAS (x)
                </label>
                <input
                  id="auto-min-roas"
                  type="number"
                  step="0.5"
                  min={0.5}
                  max={20}
                  disabled={!canEditAutomations}
                  value={config.minRoasThreshold}
                  onChange={(e) =>
                    onUpdateConfig({
                      minRoasThreshold: Math.max(0.5, Math.min(20, Number(e.target.value) || 2.5)),
                    })
                  }
                  className="studio-input !w-16 !py-1 text-xs font-mono font-bold text-center"
                />
              </div>
            </div>
            <RuleToggleRow
              id="auto-low-roas"
              label="Low-ROAS Watchdog + 1-Click Fix Task"
              description="Flags live campaigns dropping below target ROAS and lets you generate an urgent optimization task in 1 click."
              checked={config.lowRoasWatchdogEnabled}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ lowRoasWatchdogEnabled: v })}
            />
            <RuleToggleRow
              id="auto-weekly-camp-report"
              label="1-Click Weekly Client Campaign Reports"
              description="Auto-compiles live spend, ROAS, conversions & CPL per client ready for instant WhatsApp or Email sharing."
              checked={config.weeklyClientCampaignReportEnabled}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ weeklyClientCampaignReportEnabled: v })}
            />
          </div>
        </div>
      </div>

      {/* CATEGORY 10: Smart Lead Scoring, Untouched-Lead Reassignment, Leave Handover & Backup */}
      <div className="studio-card p-5 space-y-4 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl border-2 border-[#14121E] bg-[#FFEDD5] flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4 text-[#C2410C]" />
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#C2410C]">
                Category 10
              </div>
              <h3 className="font-display text-base font-extrabold text-[#14121E]">
                Smart Lead Scoring, Untouched Reassignment, Leave Coverage &amp; Backup
              </h3>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg border-2 border-[#14121E] bg-[#FEE2E2] px-2.5 py-1 text-[11px] font-extrabold text-[#B91C1C]">
              {hotLeadsCount} Hot Lead{hotLeadsCount === 1 ? '' : 's'}
            </span>
            {onRunUntouchedLeadReassign && (
              <button
                type="button"
                disabled={!canEditAutomations || runningBatch !== null || untouchedLeads.length === 0}
                onClick={() => void runAction('reassign_untouched', onRunUntouchedLeadReassign)}
                className="studio-btn-outline px-3 py-1.5 text-xs disabled:opacity-50"
              >
                <UserCheck className="w-3.5 h-3.5" />
                {runningBatch === 'reassign_untouched'
                  ? 'Reassigning...'
                  : `Reassign Untouched (${untouchedLeads.length})`}
              </button>
            )}
            {onExportBackupNow && (
              <button
                type="button"
                onClick={onExportBackupNow}
                className={`inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] px-3 py-1.5 text-xs font-extrabold transition ${
                  backupStatus.isDue
                    ? 'bg-[#D7FF40] text-[#14121E] shadow-[2px_2px_0_#14121E]'
                    : 'bg-white text-[#14121E] hover:bg-[#FAF7F0]'
                }`}
              >
                <Download className="w-3.5 h-3.5" />
                Export Agency Backup (.JSON)
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <RuleToggleRow
            id="auto-lead-scoring"
            label="Auto Lead Scoring (Hot / Warm / Cold)"
            description="Automatically scores every Lead Datasheet row (0–100) by deal value, phone/email reachability, source & momentum so reps dial Hot leads first."
            checked={config.autoLeadScoringEnabled}
            disabled={!canEditAutomations}
            onChange={(v) => onUpdateConfig({ autoLeadScoringEnabled: v })}
          />
          <RuleToggleRow
            id="auto-untouched-reassign"
            label="Untouched-Lead Round-Robin Reassignment"
            description={`Detects New leads untouched past ${config.untouchedLeadHours}h (or missed follow-up) and rotates them to the next active rep in Round-Robin.`}
            checked={config.untouchedLeadAutoReassign}
            disabled={!canEditAutomations}
            onChange={(v) => onUpdateConfig({ untouchedLeadAutoReassign: v })}
          />
          <RuleToggleRow
            id="auto-leave-handover"
            label="Leave Approval → Task & Reminder Auto-Handover"
            description={`When an employee's leave is approved in HR (${approvedLeavesCount} approved), automatically reassigns their due Follow-Up Reminders & deliverables during those dates to an active backup teammate.`}
            checked={config.leaveCoverageAutoHandover}
            disabled={!canEditAutomations}
            onChange={(v) => onUpdateConfig({ leaveCoverageAutoHandover: v })}
          />
          <div className="space-y-2">
            <RuleToggleRow
              id="auto-backup-reminder"
              label="Scheduled Owner Backup Reminder"
              description={
                backupStatus.lastBackupIso
                  ? `Last exported ${backupStatus.lastBackupIso} (${backupStatus.daysSinceBackup}d ago) · ${backupStatus.isDue ? 'Backup Due Now!' : 'Up to date'}`
                  : 'No backup exported yet — click "Export Agency Backup (.JSON)" above to save a snapshot.'
              }
              checked={config.scheduledBackupReminderEnabled}
              disabled={!canEditAutomations}
              onChange={(v) => onUpdateConfig({ scheduledBackupReminderEnabled: v })}
            />
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-[#14121E]/20 bg-[#FAF7F0] px-3 py-1.5">
                <label htmlFor="auto-untouched-hrs" className="text-[11px] font-extrabold text-[#14121E]">
                  Untouched SLA (hrs)
                </label>
                <input
                  id="auto-untouched-hrs"
                  type="number"
                  min={1}
                  max={72}
                  disabled={!canEditAutomations}
                  value={config.untouchedLeadHours}
                  onChange={(e) =>
                    onUpdateConfig({
                      untouchedLeadHours: Math.max(1, Math.min(72, Number(e.target.value) || 4)),
                    })
                  }
                  className="studio-input !w-16 !py-1 text-xs font-mono font-bold text-center"
                />
              </div>
              <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-[#14121E]/20 bg-[#FAF7F0] px-3 py-1.5">
                <label htmlFor="auto-backup-days" className="text-[11px] font-extrabold text-[#14121E]">
                  Backup Every (days)
                </label>
                <input
                  id="auto-backup-days"
                  type="number"
                  min={1}
                  max={30}
                  disabled={!canEditAutomations}
                  value={config.backupReminderIntervalDays}
                  onChange={(e) =>
                    onUpdateConfig({
                      backupReminderIntervalDays: Math.max(1, Math.min(30, Number(e.target.value) || 7)),
                    })
                  }
                  className="studio-input !w-16 !py-1 text-xs font-mono font-bold text-center"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Live Action Queues: Scope-Creep, Stuck Deliverables & Campaign Guardrails */}
      {(scopeCreepAlerts.length > 0 ||
        stuckDeliverables.length > 0 ||
        campaignGuardrails.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {(scopeCreepAlerts.length > 0 || stuckDeliverables.length > 0) && (
            <div className="studio-card p-4 space-y-3 bg-white">
              <h3 className="font-display text-sm font-extrabold text-[#14121E] flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4 text-[#1D4ED8]" />
                Category 6 — Scope-Creep &amp; Delivery Bottlenecks ({scopeCreepAlerts.length + stuckDeliverables.length})
              </h3>
              <div className="space-y-2">
                {scopeCreepAlerts.slice(0, 4).map((alert) => (
                  <div
                    key={`sc-${alert.clientId || alert.clientName}`}
                    className="rounded-xl border-2 border-[#1D4ED8]/40 bg-[#EFF6FF] px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[#14121E] truncate">
                        Scope-Creep: {alert.clientName} ({alert.revisionCount} revisions)
                      </div>
                      <div className="text-[11px] font-bold text-[#1D4ED8]">
                        Exceeded {alert.threshold}-round cap · Suggested add-on {formatCurrency(alert.suggestedFee, currency)}
                      </div>
                    </div>
                    {onCreateScopeCreepQuote && (
                      <button
                        type="button"
                        onClick={() => void onCreateScopeCreepQuote(alert)}
                        className="studio-btn-outline px-2.5 py-1 text-[11px] shrink-0 bg-white"
                      >
                        Create Add-On Quote
                      </button>
                    )}
                  </div>
                ))}

                {stuckDeliverables.slice(0, 5).map((item) => (
                  <div
                    key={item.task.id}
                    className="rounded-xl border-2 border-[#14121E]/20 bg-[#FFFDF8] px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[#14121E] truncate">
                        {item.task.title} · {item.task.clientName || 'Agency'}
                      </div>
                      <div className="text-[11px] font-bold text-[#B45309]">
                        {item.reason === 'overdue'
                          ? `${item.daysOverdue}d overdue (due ${item.task.dueDate})`
                          : `Waiting in ${item.task.status.replace('_', ' ')}`}{' '}
                        · {item.task.assignee || 'Unassigned'}
                      </div>
                    </div>
                    {onNudgeStuckDeliverable && (
                      <button
                        type="button"
                        onClick={() => void onNudgeStuckDeliverable(item)}
                        className="studio-btn-outline px-2.5 py-1 text-[11px] shrink-0"
                      >
                        Nudge Review
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {campaignGuardrails.length > 0 && (
            <div className="studio-card p-4 space-y-3 bg-white">
              <h3 className="font-display text-sm font-extrabold text-[#14121E] flex items-center gap-1.5">
                <Megaphone className="w-4 h-4 text-[#BE185D]" />
                Category 7 — Live Campaign Budget &amp; ROAS Alerts ({campaignGuardrails.length})
              </h3>
              <div className="space-y-2">
                {campaignGuardrails.slice(0, 6).map((alert) => (
                  <div
                    key={`${alert.campaign.id}-${alert.type}`}
                    className="rounded-xl border-2 border-[#BE185D]/35 bg-[#FDF2F8] px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[#14121E] truncate">
                        {alert.campaign.name} ({alert.campaign.clientName})
                      </div>
                      <div className="text-[11px] font-bold text-[#BE185D]">{alert.summary}</div>
                    </div>
                    {onCreateCampaignOptTask && (
                      <button
                        type="button"
                        onClick={() => void onCreateCampaignOptTask(alert)}
                        className="studio-btn-outline px-2.5 py-1 text-[11px] shrink-0 bg-white"
                      >
                        Create Fix Task
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Category 7: 1-Click Weekly Client Campaign Reports */}
      {config.weeklyClientCampaignReportEnabled && weeklyCampaignReports.length > 0 && (
        <div className="studio-card p-4 sm:p-5 space-y-3 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-extrabold text-[#14121E] flex items-center gap-1.5">
              <Megaphone className="w-4 h-4 text-[#BE185D]" />
              Category 7 — Weekly Client Campaign Reports ({weeklyCampaignReports.length})
            </h3>
            <span className="text-[11px] font-bold text-[#5B586B]">
              1-click Copy, WhatsApp, or Email live spend, ROAS &amp; conversions
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {weeklyCampaignReports.slice(0, 6).map((rep) => (
              <div
                key={rep.clientId}
                className="rounded-xl border-2 border-[#14121E] bg-[#FAF7F0] p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[#14121E] truncate">
                      {rep.clientName}
                    </div>
                    <div className="text-[11px] font-bold text-[#5B586B]">
                      {rep.campaignCount} campaign{rep.campaignCount === 1 ? '' : 's'} · Spend{' '}
                      {formatCurrency(rep.totalSpent, currency)} · Blended ROAS{' '}
                      <span className="text-[#0F766E]">{rep.blendedRoas.toFixed(2)}x</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyCampaignReport(rep.clientId, rep.shareableText)}
                      className="rounded-lg border border-[#14121E] bg-white px-2 py-1 text-[10px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition inline-flex items-center gap-1"
                    >
                      {copiedReportClientId === rep.clientId ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {copiedReportClientId === rep.clientId ? 'Copied' : 'Copy'}
                    </button>
                    <a
                      href={rep.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg border border-[#14121E] bg-[#DCFCE7] px-2 py-1 text-[10px] font-extrabold text-[#166534] hover:brightness-95 transition inline-flex items-center gap-1"
                    >
                      <MessageCircle className="w-3 h-3" />
                      WhatsApp
                    </a>
                    <a
                      href={rep.emailUrl}
                      className="rounded-lg border border-[#14121E] bg-white px-2 py-1 text-[10px] font-extrabold text-[#14121E] hover:bg-[#EDE9FE] transition inline-flex items-center gap-1"
                    >
                      <Mail className="w-3 h-3" />
                      Email
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Action Queues: Stale Deals + Renewal / At-Risk Alerts */}
      {(staleDeals.length > 0 || renewalAlerts.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {staleDeals.length > 0 && (
            <div className="studio-card p-4 space-y-3 bg-white">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-extrabold text-[#14121E] flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-[#92400E]" />
                  Stale Deals Needing Follow-Up ({staleDeals.length})
                </h3>
              </div>
              <div className="space-y-2">
                {staleDeals.slice(0, 6).map((item) => (
                  <div
                    key={item.deal.id}
                    className="rounded-xl border-2 border-[#14121E]/20 bg-[#FFFDF8] px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[#14121E] truncate">
                        {item.deal.title} · {item.deal.companyName}
                      </div>
                      <div className="text-[11px] text-[#92400E] font-bold">
                        {formatCurrency(item.deal.value, currency)} · {item.daysOverdue}d overdue ({item.deal.stage})
                      </div>
                    </div>
                    {onCreateReminderForDeal && (
                      <button
                        type="button"
                        onClick={() => void onCreateReminderForDeal(item.deal)}
                        className="studio-btn-outline px-2.5 py-1 text-[11px] shrink-0"
                      >
                        Schedule Call
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {renewalAlerts.length > 0 && (
            <div className="studio-card p-4 space-y-3 bg-white">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-extrabold text-[#14121E] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#6D28D9]" />
                  Retainer Renewal &amp; Client Health Alerts ({renewalAlerts.length})
                </h3>
              </div>
              <div className="space-y-2">
                {renewalAlerts.slice(0, 6).map((alert) => {
                  const summary =
                    alert.reason === 'at_risk'
                      ? `Client health marked At Risk${
                          alert.daysUntilRenewal !== null
                            ? ` · Renewal in ${alert.daysUntilRenewal}d`
                            : ''
                        }`
                      : `Retainer renewal due in ${alert.daysUntilRenewal ?? 0} day(s) (${alert.client.renewalDate})`;
                  return (
                    <div
                      key={`${alert.client.id}-${alert.reason}`}
                      className="rounded-xl border-2 border-[#14121E]/20 bg-[#FAF7F0] px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-[#14121E] truncate">
                          {alert.client.name}
                        </div>
                        <div className="text-[11px] font-bold text-[#6D28D9]">{summary}</div>
                      </div>
                      {onCreateReminderForAlert && (
                        <button
                          type="button"
                          onClick={() => void onCreateReminderForAlert(alert)}
                          className="studio-btn-outline px-2.5 py-1 text-[11px] shrink-0"
                        >
                          Schedule Call
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Automation Execution Log */}
      <div className="studio-card p-4 sm:p-5 space-y-3 bg-white">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-extrabold text-[#14121E] flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[#0F766E]" />
            Recent Automation Runs ({automationLogs.length})
          </h3>
          <span className="text-[11px] font-bold text-[#5B586B]">
            Live triggers fire automatically as your team works
          </span>
        </div>

        {automationLogs.length === 0 ? (
          <div className="rounded-xl border-2 border-dashed border-[#14121E]/20 bg-[#FAF7F0] p-4 text-center text-xs text-[#5B586B]">
            No automation runs logged in this session yet. Upload a CSV/PDF lead sheet, update a lead status, mark a deal Won, or click &ldquo;Run All Due Automations&rdquo; above.
          </div>
        ) : (
          <div className="divide-y divide-[#14121E]/10 rounded-xl border-2 border-[#14121E] overflow-hidden">
            {automationLogs.slice(0, 20).map((log) => {
              const badge = CATEGORY_BADGE_META[log.category];
              return (
                <div
                  key={log.id}
                  className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs bg-white"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`rounded-md border border-[#14121E] px-2 py-0.5 text-[10px] font-extrabold ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <span className="font-extrabold text-[#14121E]">{log.ruleName}</span>
                    <span className="text-[#5B586B]">{log.summary}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[#5B586B] shrink-0">
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
