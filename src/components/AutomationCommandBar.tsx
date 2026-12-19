import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  DatabaseBackup,
  ShieldAlert,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type {
  AttendanceLog,
  Client,
  DeliverableTask,
  Expense,
  FollowUpReminder,
  Invoice,
  RecurringExpense,
  TimeEntry,
} from '../types/erp';
import { computeInvoiceBalance } from '../utils/invoiceUtils';
import {
  buildEndOfDaySummaryText,
  buildEscalatingPaymentReminder,
  buildMorningBriefSpeechText,
  computeClientHealthScores,
  detectAttendanceFlags,
  detectClientScopeCreep,
  detectExpenseAnomalies,
} from '../utils/smartAutomationSuite';

interface AutomationCommandBarProps {
  agencyName: string;
  todayIso: string;
  isOwner: boolean;
  clients: Client[];
  invoices: Invoice[];
  expenses: Expense[];
  recurringExpenses: RecurringExpense[];
  timeEntries: TimeEntry[];
  tasks: DeliverableTask[];
  reminders: FollowUpReminder[];
  attendanceLogs: AttendanceLog[];
  upiId?: string;
  lastBackupIso?: string | null;
  onExportBackup?: () => void;
  onOpenReminders?: () => void;
  onOpenFinance?: () => void;
  onNotify?: (msg: string) => void;
}

export function AutomationCommandBar({
  agencyName,
  todayIso,
  isOwner,
  clients,
  invoices,
  expenses,
  recurringExpenses,
  timeEntries,
  tasks,
  reminders,
  attendanceLogs,
  upiId = '',
  lastBackupIso = null,
  onExportBackup,
  onOpenReminders,
  onOpenFinance,
  onNotify,
}: AutomationCommandBarProps) {
  const [speaking, setSpeaking] = useState(false);
  const [copiedEod, setCopiedEod] = useState(false);
  const [openDrawer, setOpenDrawer] = useState<'none' | 'health' | 'dues' | 'anomalies'>('none');

  const overdueCalls = useMemo(
    () => reminders.filter((r) => r.status !== 'completed' && r.followUpDate < todayIso).length,
    [reminders, todayIso],
  );
  const todayCalls = useMemo(
    () => reminders.filter((r) => r.status !== 'completed' && r.followUpDate === todayIso).length,
    [reminders, todayIso],
  );
  const dueTasks = useMemo(
    () =>
      tasks.filter((t) => t.status !== 'approved' && t.status !== 'live' && t.dueDate === todayIso)
        .length,
    [tasks, todayIso],
  );
  const pendingDues = useMemo(
    () =>
      Math.round(
        invoices.reduce((sum, inv) => {
          if (inv.status === 'paid' || inv.status === 'void') return sum;
          return sum + computeInvoiceBalance(inv).balanceDue;
        }, 0),
      ),
    [invoices],
  );

  const scopeAlerts = useMemo(
    () => detectClientScopeCreep(clients, timeEntries),
    [clients, timeEntries],
  );
  const healthScores = useMemo(
    () =>
      computeClientHealthScores({ clients, invoices, tasks, timeEntries, todayIso }).filter(
        (h) => h.status !== 'healthy',
      ),
    [clients, invoices, tasks, timeEntries, todayIso],
  );
  const expenseAnomalies = useMemo(
    () => detectExpenseAnomalies(expenses, recurringExpenses),
    [expenses, recurringExpenses],
  );
  const attendanceFlags = useMemo(
    () => detectAttendanceFlags(attendanceLogs, todayIso),
    [attendanceLogs, todayIso],
  );
  const paymentPlans = useMemo(() => {
    const clientById = new Map(clients.map((c) => [c.id, c]));
    return invoices
      .map((inv) =>
        buildEscalatingPaymentReminder(inv, clientById.get(inv.clientId), agencyName, todayIso, upiId),
      )
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.daysFromDue - a.daysFromDue);
  }, [invoices, clients, agencyName, todayIso, upiId]);

  const backupDaysAgo = useMemo(() => {
    if (!lastBackupIso) return null;
    const ms = Date.now() - new Date(lastBackupIso).getTime();
    return Number.isFinite(ms) && ms >= 0 ? Math.floor(ms / 86_400_000) : null;
  }, [lastBackupIso]);

  const handleListenBrief = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onNotify?.('Voice read-aloud is not supported on this browser.');
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const text = buildMorningBriefSpeechText({
      agencyName,
      overdueCalls,
      todayCalls,
      dueTasks,
      pendingDues,
      scopeAlerts: scopeAlerts.length,
      missingPunches: attendanceFlags.filter((f) => f.kind === 'missing_timeout').length,
    });
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.0;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const handleCopyEod = async () => {
    const text = buildEndOfDaySummaryText({
      agencyName,
      todayIso,
      reminders,
      tasks,
      invoices,
      attendanceLogs,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedEod(true);
      onNotify?.('Copied WhatsApp-ready End-of-Day summary!');
      window.setTimeout(() => setCopiedEod(false), 2000);
    } catch {
      onNotify?.('Copy blocked by browser.');
    }
  };

  return (
    <div className="rounded-2xl border-2 border-[#14121E] bg-white p-3.5 shadow-[3px_3px_0_#14121E] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <span className="h-7 w-7 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] flex items-center justify-center shrink-0">
            <Zap className="w-4 h-4 text-[#14121E]" />
          </span>
          <div>
            <div className="text-xs font-extrabold text-[#14121E] leading-tight">
              Today&apos;s Smart Command Strip
            </div>
            <div className="text-[11px] font-semibold text-[#5B586B]">
              Zero-cost live checks · Keys: <span className="font-mono">L</span> Leads ·{' '}
              <span className="font-mono">F</span> Calls · <span className="font-mono">T</span> Tasks ·{' '}
              <span className="font-mono">D</span> Discuss
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleListenBrief}
            className="inline-flex items-center gap-1.5 rounded-lg border-2 border-[#14121E] bg-[#EDE9FE] px-2.5 py-1.5 text-[11px] font-extrabold text-[#4C1D95] hover:bg-[#D7FF40] hover:text-[#14121E] transition"
          >
            {speaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            {speaking ? 'Stop Brief' : 'Listen Brief'}
          </button>

          <button
            type="button"
            onClick={() => void handleCopyEod()}
            className="inline-flex items-center gap-1.5 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-1.5 text-[11px] font-extrabold text-[#14121E] hover:brightness-95 transition"
          >
            {copiedEod ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedEod ? 'Copied EOD!' : 'Copy EOD Wrap'}
          </button>

          {isOwner && onExportBackup && (backupDaysAgo === null || backupDaysAgo >= 7) && (
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-[#FAF7F0] px-2.5 py-1.5 text-[11px] font-extrabold text-[#14121E] hover:bg-[#FFE4E6]"
              title="Weekly local backup reminder"
            >
              <DatabaseBackup className="w-3.5 h-3.5 text-[#E11D48]" />
              {backupDaysAgo === null ? 'Backup Now' : `Backup (${backupDaysAgo}d)`}
            </button>
          )}
        </div>
      </div>

      {/* Quick Action Alert Chips */}
      <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold">
        <button
          type="button"
          onClick={onOpenReminders}
          className={`rounded-lg border px-2.5 py-1 ${
            overdueCalls > 0
              ? 'border-[#E11D48] bg-[#FFE4E6] text-[#9F1239]'
              : 'border-[#14121E]/20 bg-[#F5F2EB] text-[#14121E]'
          }`}
        >
          {overdueCalls} Overdue Calls · {todayCalls} Today
        </button>

        <span className="rounded-lg border border-[#14121E]/20 bg-[#F5F2EB] px-2.5 py-1 text-[#14121E]">
          {dueTasks} Tasks Due Today
        </span>

        {isOwner && (
          <>
            <button
              type="button"
              onClick={() => setOpenDrawer((d) => (d === 'dues' ? 'none' : 'dues'))}
              className={`rounded-lg border px-2.5 py-1 ${
                paymentPlans.length > 0
                  ? 'border-[#D97706] bg-[#FEF3C7] text-[#92400E]'
                  : 'border-[#14121E]/20 bg-[#CCFBF1] text-[#0F766E]'
              }`}
            >
              ₹{pendingDues.toLocaleString('en-IN')} Dues ({paymentPlans.length})
            </button>

            <button
              type="button"
              onClick={() => setOpenDrawer((d) => (d === 'health' ? 'none' : 'health'))}
              className={`rounded-lg border px-2.5 py-1 ${
                scopeAlerts.length + healthScores.length > 0
                  ? 'border-[#7C3AED] bg-[#EDE9FE] text-[#4C1D95]'
                  : 'border-[#14121E]/20 bg-[#F5F2EB] text-[#5B586B]'
              }`}
            >
              {scopeAlerts.length} Scope / {healthScores.length} Risk Alerts
            </button>

            {expenseAnomalies.length > 0 && (
              <button
                type="button"
                onClick={() => setOpenDrawer((d) => (d === 'anomalies' ? 'none' : 'anomalies'))}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E11D48] bg-[#FFE4E6] px-2.5 py-1 text-[#9F1239]"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                {expenseAnomalies.length} Bill Anomal{expenseAnomalies.length === 1 ? 'y' : 'ies'}
              </button>
            )}
          </>
        )}

        {attendanceFlags.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-lg border border-[#D97706] bg-[#FEF3C7] px-2.5 py-1 text-[#92400E]">
            <AlertTriangle className="w-3.5 h-3.5" />
            {attendanceFlags.length} Attendance Flag{attendanceFlags.length === 1 ? '' : 's'}
          </span>
        )}
      </div>

      {/* Expandable Drawers */}
      {openDrawer === 'dues' && (
        <div className="rounded-xl border border-[#14121E]/20 bg-[#FFFDF7] p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-[#14121E]">
            <span>Auto-Escalating Payment Reminders (T-3 / Due / +3 / +7d)</span>
            {onOpenFinance && (
              <button type="button" onClick={onOpenFinance} className="underline text-[#6D28D9]">
                Open Billing
              </button>
            )}
          </div>
          {paymentPlans.length === 0 ? (
            <p className="text-xs text-[#5B586B]">All invoices are settled!</p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {paymentPlans.slice(0, 6).map((plan) => (
                <div
                  key={plan.invoiceId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#14121E]/15 bg-white px-2.5 py-2 text-xs"
                >
                  <div>
                    <span className="font-extrabold text-[#14121E]">{plan.clientName}</span>{' '}
                    <span className="font-mono text-[11px] text-[#5B586B]">
                      {plan.invoiceNumber} · ₹{plan.balanceDue.toLocaleString('en-IN')}
                    </span>{' '}
                    <span
                      className={`ml-1 rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                        plan.tone === 'urgent'
                          ? 'bg-[#FFE4E6] text-[#9F1239]'
                          : plan.tone === 'firm'
                            ? 'bg-[#FEF3C7] text-[#92400E]'
                            : 'bg-[#E0E7FF] text-[#3730A3]'
                      }`}
                    >
                      {plan.stageLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {plan.whatsappUrl && (
                      <a
                        href={plan.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-md border border-[#14121E] bg-[#22C55E] px-2 py-0.5 text-[10px] font-extrabold text-white"
                      >
                        WhatsApp
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(plan.message);
                        onNotify?.(`Copied ${plan.tone} payment reminder for ${plan.invoiceNumber}.`);
                      }}
                      className="rounded-md border border-[#14121E]/30 bg-[#FAF7F0] px-2 py-0.5 text-[10px] font-extrabold text-[#14121E]"
                    >
                      Copy
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {openDrawer === 'health' && (
        <div className="rounded-xl border border-[#14121E]/20 bg-[#FAF5FF] p-3 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
          {scopeAlerts.map((a) => (
            <div key={a.clientId} className="rounded-lg border border-[#7C3AED]/30 bg-white p-2">
              <div className="font-extrabold text-[#14121E] flex justify-between">
                <span>{a.clientName}</span>
                <span className={a.severity === 'over_cap' ? 'text-[#E11D48]' : 'text-[#D97706]'}>
                  {a.pctUsed}% Cap
                </span>
              </div>
              <div className="text-[11px] text-[#5B586B]">
                {a.loggedHours}h / {a.retainerHours}h logged
                {a.overageHours > 0 ? ` (+${a.overageHours}h overage)` : ''}
              </div>
            </div>
          ))}
          {healthScores.map((h) => (
            <div key={h.clientId} className="rounded-lg border border-[#14121E]/15 bg-white p-2">
              <div className="font-extrabold text-[#14121E] flex justify-between">
                <span>{h.clientName}</span>
                <span className={h.status === 'at_risk' ? 'text-[#E11D48]' : 'text-[#D97706]'}>
                  Health {h.score}/100
                </span>
              </div>
              <div className="text-[11px] text-[#5B586B]">{h.flags.join(' · ')}</div>
            </div>
          ))}
          {scopeAlerts.length === 0 && healthScores.length === 0 && (
            <div className="text-[#5B586B]">All client accounts are healthy and within retainer caps!</div>
          )}
        </div>
      )}

      {openDrawer === 'anomalies' && (
        <div className="rounded-xl border border-[#E11D48]/30 bg-[#FFF8F9] p-3 space-y-1.5 text-xs">
          {expenseAnomalies.map((item) => (
            <div key={item.id} className="rounded-lg border border-[#E11D48]/20 bg-white px-2.5 py-1.5">
              <div className="font-extrabold text-[#9F1239]">{item.title}</div>
              <div className="text-[11px] text-[#5B586B]">{item.detail}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
