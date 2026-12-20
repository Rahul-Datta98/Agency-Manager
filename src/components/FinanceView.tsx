import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CalendarClock,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  Flame,
  LineChart as LineChartIcon,
  Lock,
  Mail,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Printer,
  Receipt,
  Repeat,
  Search,
  Send,
  Sparkles,
  TrendingUp,
  Upload,
  Zap,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  Client,
  CurrencyCode,
  Deal,
  EmployeeProfile,
  Expense,
  ExpenseCategory,
  ExpenseStatus,
  Invoice,
  InvoiceStatus,
  RecurringExpense,
  RecurringExpenseStatus,
  RecurringFrequency,
  TimeEntry,
} from '../types/erp';
import { BLUEPRINT_LIMITS, EXPENSE_CATEGORIES } from '../types/erp';
import {
  buildAgencyFinancialReportCsv,
  buildCashflowForecastCsv,
  buildClientProfitabilityCsv,
  buildExpensesCsv,
  buildGmailComposeUrl,
  buildTimeToInvoiceDraft,
  computeCashflowForecast,
  computeClientProfitability,
  computeInvoiceTotal,
  computeRetainerAlerts,
  formatCurrency,
  formatCurrencyCompact,
  formatCurrencyExact,
  generateSafeId,
  sanitizeText,
  toCsv,
  type RetainerAlert,
} from '../utils/erpCalculations';
import {
  buildRecurringExpensesCsv,
  computeInitialNextRunDate,
  computeMonthlyEquivalent,
  computeRecurringSummary,
  getTodayIsoLocal,
  isRecurringExpenseDue,
  validateRecurringExpenseInput,
} from '../utils/recurringExpenses';
import {
  buildClientProfitBreakdown,
  buildMonthlyCashflowPulse,
} from '../utils/financePulseUtils';
import {
  buildRetainerInvoiceForClient,
  computeSubscriptionBillingQueue,
} from '../utils/odooFeatures';
import {
  computeInvoiceBalance,
  DEFAULT_HSN_SAC,
  PAYMENT_METHODS,
  serializeInvoicePaymentLog,
} from '../utils/invoiceUtils';
import {
  loadPersistedFilters,
  savePersistedFilters,
} from '../utils/studioDrilldown';
import {
  buildEscalatingPaymentReminder,
  detectExpenseAnomalies,
} from '../utils/smartAutomationSuite';
import { InvoicePdfModal, type AgencyBillingMeta } from './InvoicePdfModal';
import { VoiceFieldFillButton } from './VoiceFieldFillButton';
import { parseVoiceExpenseTranscript } from '../utils/voiceQuickAdd';
import { Modal } from './Modal';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { ExpenseClaimModal } from './ExpenseClaimModal';
import { SmartCsvImporterModal } from './SmartCsvImporterModal';
import { getUpcomingRenewals } from '../utils/agencyOpsSuite';

interface FinanceViewProps {
  ownerId: string;
  agencyName: string;
  currency: CurrencyCode;
  defaultTaxRate: number;
  clients: Client[];
  deals: Deal[];
  invoices: Invoice[];
  expenses: Expense[];
  recurringExpenses: RecurringExpense[];
  employeeProfiles?: EmployeeProfile[];
  timeEntries: TimeEntry[];
  hideAgencyMargins?: boolean;
  onCreateInvoice: (inv: Invoice) => Promise<void>;
  onUpdateInvoice: (id: string, patch: Partial<Invoice>) => Promise<void>;
  onDeleteInvoice: (id: string) => Promise<void>;
  onCreateExpense: (exp: Expense) => Promise<void>;
  onUpdateExpense: (id: string, patch: Partial<Expense>) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
  onCreateRecurringExpense: (rec: RecurringExpense) => Promise<void>;
  onUpdateRecurringExpense: (id: string, patch: Partial<RecurringExpense>) => Promise<void>;
  onDeleteRecurringExpense: (id: string) => Promise<void>;
  onPostRecurringExpense: (rec: RecurringExpense) => Promise<void>;
  onCreateChangeOrderQuote?: (alert: RetainerAlert) => void;
  hasMoreInvoices?: boolean;
  onLoadMoreInvoices?: () => void;
  hasMoreExpenses?: boolean;
  onLoadMoreExpenses?: () => void;
  billingMeta?: AgencyBillingMeta;
  onSaveBillingMeta?: (meta: AgencyBillingMeta) => Promise<void>;
  actorName?: string;
  onNotify?: (msg: string) => void;
}

const INVOICE_BADGE: Record<InvoiceStatus, string> = {
  draft: 'bg-[#F5F2EB] text-[#5B586B] border-[#14121E]',
  sent: 'bg-[#E0E7FF] text-[#3730A3] border-[#14121E]',
  paid: 'bg-[#CCFBF1] text-[#0F766E] border-[#14121E]',
  overdue: 'bg-[#FFE4E6] text-[#9F1239] border-[#14121E] studio-overdue-pulse',
  void: 'bg-[#E5E7EB] text-[#6B7280] border-[#14121E] line-through',
};

const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  'MarTech SaaS': '#7C3AED',
  Freelancer: '#FF5C35',
  Production: '#0D9488',
  'Media Tooling': '#F59E0B',
  Overhead: '#14121E',
};

export function FinanceView({
  ownerId,
  agencyName,
  currency,
  defaultTaxRate,
  clients,
  deals,
  invoices,
  expenses,
  recurringExpenses,
  employeeProfiles = [],
  timeEntries,
  hideAgencyMargins = false,
  onCreateInvoice,
  onUpdateInvoice,
  onDeleteInvoice,
  onCreateExpense,
  onUpdateExpense,
  onDeleteExpense,
  onCreateRecurringExpense,
  onUpdateRecurringExpense,
  onDeleteRecurringExpense,
  onPostRecurringExpense,
  onCreateChangeOrderQuote,
  hasMoreInvoices = false,
  onLoadMoreInvoices,
  hasMoreExpenses = false,
  onLoadMoreExpenses,
  billingMeta = {},
  onSaveBillingMeta,
  actorName = 'Agency Owner',
  onNotify,
}: FinanceViewProps) {
  const initialFinanceFilters = useMemo(
    () =>
      loadPersistedFilters('finance', {
        tab: 'invoices',
        invSearch: '',
        invClientFilter: 'all',
        recCategoryFilter: 'all',
      }),
    [],
  );
  const [tab, setTab] = useState<
    'invoices' | 'subscriptions' | 'expenses' | 'recurring' | 'profitability' | 'forecast'
  >(
    initialFinanceFilters.tab as
      | 'invoices'
      | 'subscriptions'
      | 'expenses'
      | 'recurring'
      | 'profitability'
      | 'forecast',
  );
  const [invSearch, setInvSearch] = useState(initialFinanceFilters.invSearch);
  const [invClientFilter, setInvClientFilter] = useState(initialFinanceFilters.invClientFilter);

  const [invModalOpen, setInvModalOpen] = useState(false);
  const [timeInvModalOpen, setTimeInvModalOpen] = useState(false);
  const [timeInvClientId, setTimeInvClientId] = useState(clients[0]?.id ?? '');
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [recModalOpen, setRecModalOpen] = useState(false);
  const [editingRec, setEditingRec] = useState<RecurringExpense | null>(null);
  const [recError, setRecError] = useState<string | null>(null);
  const [recCategoryFilter, setRecCategoryFilter] = useState<'all' | ExpenseCategory>(
    initialFinanceFilters.recCategoryFilter as 'all' | ExpenseCategory,
  );

  React.useEffect(() => {
    savePersistedFilters('finance', {
      tab,
      invSearch,
      invClientFilter,
      recCategoryFilter,
    });
  }, [tab, invSearch, invClientFilter, recCategoryFilter]);
  const [postingAllDue, setPostingAllDue] = useState(false);
  const [billingAllRetainers, setBillingAllRetainers] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [snapModalOpen, setSnapModalOpen] = useState(false);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [paymentModalInvoice, setPaymentModalInvoice] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(() => getTodayIsoLocal());
  const [payMethod, setPayMethod] = useState<string>('UPI');
  const [payRef, setPayRef] = useState('');
  const [billingSetupOpen, setBillingSetupOpen] = useState(false);
  const [gstinDraft, setGstinDraft] = useState(billingMeta.gstin ?? '');
  const [upiDraft, setUpiDraft] = useState(billingMeta.upiId ?? '');
  const [bankDraft, setBankDraft] = useState(billingMeta.bankDetails ?? '');
  const [addrDraft, setAddrDraft] = useState(billingMeta.agencyAddress ?? '');
  const [phoneDraft, setPhoneDraft] = useState(billingMeta.agencyPhone ?? '');
  const [submitting, setSubmitting] = useState(false);

  const openRecordPayment = (inv: Invoice) => {
    const bal = computeInvoiceBalance(inv);
    setPaymentModalInvoice(inv);
    setPayAmount(String(bal.balanceDue > 0 ? bal.balanceDue : inv.totalAmount));
    setPayDate(todayIso);
    setPayMethod('UPI');
    setPayRef('');
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalInvoice) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setSubmitting(true);
    try {
      const logEntry = serializeInvoicePaymentLog({
        date: payDate,
        amount: amt,
        method: payMethod,
        reference: payRef,
        recordedBy: actorName,
      });
      const existingLogs = Array.isArray(paymentModalInvoice.paymentLogs)
        ? paymentModalInvoice.paymentLogs
        : [];
      const nextLogs = [...existingLogs, logEntry].slice(-20);
      const nextBal = computeInvoiceBalance({ ...paymentModalInvoice, paymentLogs: nextLogs });
      const nextStatus: InvoiceStatus = nextBal.isFullySettled
        ? 'paid'
        : paymentModalInvoice.status === 'draft'
          ? 'sent'
          : paymentModalInvoice.status;
      await onUpdateInvoice(paymentModalInvoice.id, {
        paymentLogs: nextLogs,
        status: nextStatus,
      });
      if (previewInvoice?.id === paymentModalInvoice.id) {
        setPreviewInvoice({ ...paymentModalInvoice, paymentLogs: nextLogs, status: nextStatus });
      }
      onNotify?.(
        nextStatus === 'paid'
          ? `Recorded ${formatCurrencyExact(amt, currency)} — ${paymentModalInvoice.invoiceNumber} is now PAID!`
          : `Recorded partial payment of ${formatCurrencyExact(amt, currency)} on ${paymentModalInvoice.invoiceNumber}.`,
      );
      setPaymentModalInvoice(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveBillingSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveBillingMeta) {
      setBillingSetupOpen(false);
      return;
    }
    setSubmitting(true);
    try {
      await onSaveBillingMeta({
        gstin: gstinDraft.trim(),
        upiId: upiDraft.trim(),
        bankDetails: bankDraft.trim(),
        agencyAddress: addrDraft.trim(),
        agencyPhone: phoneDraft.trim(),
      });
      onNotify?.('Saved GSTIN, UPI QR & bank billing details.');
      setBillingSetupOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const todayIso = useMemo(() => getTodayIsoLocal(), []);

  const subscriptionQueue = useMemo(
    () => computeSubscriptionBillingQueue(clients, invoices, todayIso.slice(0, 7), defaultTaxRate),
    [clients, invoices, todayIso, defaultTaxRate],
  );
  const unbilledSubscriptions = useMemo(
    () => subscriptionQueue.filter((row) => !row.alreadyInvoicedThisMonth),
    [subscriptionQueue],
  );

  const handleGenerateRetainerInvoice = async (client: Client, offset = 0) => {
    const seq = 1046 + invoices.length + offset;
    const inv = buildRetainerInvoiceForClient(client, ownerId, defaultTaxRate, todayIso, seq);
    await onCreateInvoice(inv);
    onNotify?.(`Generated retainer invoice ${inv.invoiceNumber} for ${client.name}.`);
  };

  const handleBillAllUnbilledRetainers = async () => {
    if (unbilledSubscriptions.length === 0) return;
    setBillingAllRetainers(true);
    try {
      let idx = 0;
      for (const row of unbilledSubscriptions) {
        const inv = buildRetainerInvoiceForClient(
          row.client,
          ownerId,
          defaultTaxRate,
          todayIso,
          1046 + invoices.length + idx,
        );
        await onCreateInvoice(inv);
        idx += 1;
      }
      onNotify?.(`Generated ${idx} monthly GST retainer invoice(s) in Accounting.`);
      setTab('invoices');
    } finally {
      setBillingAllRetainers(false);
    }
  };

  const [invForm, setInvForm] = useState({
    clientId: clients[0]?.id ?? '',
    invoiceNumber: `INV-2026-${1046 + invoices.length}`,
    issueDate: todayIso,
    dueDate: todayIso,
    retainerFee: String(clients[0]?.monthlyRetainer ?? 10000),
    projectFee: '0',
    mediaPassThrough: '0',
    taxRate: String(defaultTaxRate),
    lineSummaryText: 'Monthly Marketing Retainer\nCampaign Optimization & Reporting',
    notes: 'Thank you for partnering with our studio.',
  });

  const [expForm, setExpForm] = useState({
    clientId: '',
    vendor: '',
    category: 'MarTech SaaS' as ExpenseCategory,
    amount: '2500',
    date: todayIso,
    billableToClient: false,
    status: 'approved' as ExpenseStatus,
    notes: '',
  });

  const [recForm, setRecForm] = useState({
    clientId: '',
    vendor: '',
    category: 'MarTech SaaS' as ExpenseCategory,
    amount: '4500',
    frequency: 'monthly' as RecurringFrequency,
    dayOfMonth: '5',
    nextRunDate: computeInitialNextRunDate(5, todayIso),
    billableToClient: false,
    autoApprove: true,
    status: 'active' as RecurringExpenseStatus,
    notes: '',
  });

  const filteredInvoices = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (invClientFilter !== 'all' && inv.clientId !== invClientFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.clientName.toLowerCase().includes(q) ||
        inv.status.toLowerCase().includes(q)
      );
    });
  }, [invoices, invSearch, invClientFilter]);

  const profitability = useMemo(
    () => computeClientProfitability(clients, timeEntries, expenses),
    [clients, timeEntries, expenses],
  );

  const pnlTotals = useMemo(() => {
    const retainerRevenue = profitability.reduce((s, p) => s + p.retainerRevenue, 0);
    const loggedHours = Math.round(profitability.reduce((s, p) => s + p.loggedHours, 0) * 10) / 10;
    const retainerHours = Math.round(profitability.reduce((s, p) => s + p.retainerHours, 0) * 10) / 10;
    const totalDeliveryCost = profitability.reduce((s, p) => s + p.totalDeliveryCost, 0);
    const grossProfit = retainerRevenue - totalDeliveryCost;
    const retainerBurnPct = retainerHours > 0 ? Math.round((loggedHours / retainerHours) * 1000) / 10 : 0;
    const grossMarginPct = retainerRevenue > 0 ? Math.round((grossProfit / retainerRevenue) * 1000) / 10 : 0;
    const effectiveHourlyRate = loggedHours > 0 ? Math.round((retainerRevenue / loggedHours) * 100) / 100 : 0;
    return {
      retainerRevenue,
      loggedHours,
      retainerHours,
      retainerBurnPct,
      totalDeliveryCost,
      grossProfit,
      grossMarginPct,
      effectiveHourlyRate,
    };
  }, [profitability]);

  const retainerAlerts = useMemo(
    () => computeRetainerAlerts(clients, timeEntries),
    [clients, timeEntries],
  );

  const forecastPoints = useMemo(
    () => computeCashflowForecast(clients, deals, timeEntries, expenses, 6),
    [clients, deals, timeEntries, expenses],
  );

  const clientProfitRows = useMemo(
    () => buildClientProfitBreakdown({ clients, invoices, expenses, timeEntries }),
    [clients, invoices, expenses, timeEntries],
  );

  const cashflowPulse = useMemo(
    () =>
      buildMonthlyCashflowPulse({
        clients,
        invoices,
        recurringExpenses,
        employeeProfiles,
      }),
    [clients, invoices, recurringExpenses, employeeProfiles],
  );

  const timeToInvoiceDraft = useMemo(() => {
    const target = clients.find((c) => c.id === timeInvClientId) ?? clients[0];
    if (!target) return null;
    return buildTimeToInvoiceDraft(target, timeEntries, expenses, defaultTaxRate, currency);
  }, [clients, timeInvClientId, timeEntries, expenses, defaultTaxRate, currency]);

  const expenseBreakdown = useMemo(() => {
    const total = expenses.reduce((s, e) => s + e.amount, 0);
    return EXPENSE_CATEGORIES.map((cat) => {
      const amt = expenses.filter((e) => e.category === cat).reduce((s, e) => s + e.amount, 0);
      return {
        category: cat,
        amount: amt,
        pct: total > 0 ? Math.round((amt / total) * 100) : 0,
      };
    }).filter((item) => item.amount > 0);
  }, [expenses]);

  const recurringSummary = useMemo(
    () => computeRecurringSummary(recurringExpenses, todayIso),
    [recurringExpenses, todayIso],
  );

  const dueRecurringItems = useMemo(
    () => recurringExpenses.filter((r) => isRecurringExpenseDue(r, todayIso)),
    [recurringExpenses, todayIso],
  );

  const filteredRecurring = useMemo(() => {
    const list =
      recCategoryFilter === 'all'
        ? recurringExpenses
        : recurringExpenses.filter((r) => r.category === recCategoryFilter);
    return [...list].sort((a, b) => {
      const aDue = isRecurringExpenseDue(a, todayIso) ? 1 : 0;
      const bDue = isRecurringExpenseDue(b, todayIso) ? 1 : 0;
      if (aDue !== bDue) return bDue - aDue;
      if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
      return a.nextRunDate.localeCompare(b.nextRunDate);
    });
  }, [recurringExpenses, recCategoryFilter, todayIso]);

  const computedTotal = computeInvoiceTotal(
    Number(invForm.retainerFee) || 0,
    Number(invForm.projectFee) || 0,
    Number(invForm.mediaPassThrough) || 0,
    Number(invForm.taxRate) || 0,
  );

  const openNewInvoice = () => {
    const first = clients[0];
    setInvForm({
      clientId: first?.id ?? '',
      invoiceNumber: `INV-2026-${1046 + invoices.length}`,
      issueDate: '2026-12-12',
      dueDate: '2026-12-27',
      retainerFee: String(first?.monthlyRetainer ?? 10000),
      projectFee: '0',
      mediaPassThrough: '0',
      taxRate: String(defaultTaxRate),
      lineSummaryText: 'Monthly Marketing Retainer\nCampaign Optimization & Reporting',
      notes: 'Thank you for partnering with our studio.',
    });
    setInvModalOpen(true);
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = clients.find((c) => c.id === invForm.clientId);
    if (!client) return;

    setSubmitting(true);
    try {
      const lines = invForm.lineSummaryText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, BLUEPRINT_LIMITS.lineSummaryMax);

      await onCreateInvoice({
        id: generateSafeId('inv'),
        ownerId,
        clientId: client.id,
        clientName: client.name,
        invoiceNumber: sanitizeText(invForm.invoiceNumber, 40),
        issueDate: invForm.issueDate,
        dueDate: invForm.dueDate,
        status: 'draft',
        retainerFee: Math.max(0, Number(invForm.retainerFee) || 0),
        projectFee: Math.max(0, Number(invForm.projectFee) || 0),
        mediaPassThrough: Math.max(0, Number(invForm.mediaPassThrough) || 0),
        taxRate: Math.max(0, Math.min(50, Number(invForm.taxRate) || 0)),
        totalAmount: computedTotal,
        lineSummary: lines.length > 0 ? lines : ['Agency Services'],
        notes: sanitizeText(invForm.notes, BLUEPRINT_LIMITS.notesMax),
      });
      setInvModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDuplicateNextMonth = async (inv: Invoice) => {
    const invNum = `INV-2027-${1050 + invoices.length}`;
    await onCreateInvoice({
      id: generateSafeId('inv'),
      ownerId,
      clientId: inv.clientId,
      clientName: inv.clientName,
      invoiceNumber: invNum,
      issueDate: '2027-01-01',
      dueDate: '2027-01-16',
      status: 'draft',
      retainerFee: inv.retainerFee,
      projectFee: inv.projectFee,
      mediaPassThrough: inv.mediaPassThrough,
      taxRate: inv.taxRate,
      totalAmount: inv.totalAmount,
      lineSummary: inv.lineSummary.slice(0, BLUEPRINT_LIMITS.lineSummaryMax),
      notes: `Recurring retainer copy of ${inv.invoiceNumber}.`,
    });
  };

  const handleConfirmTimeToInvoice = async () => {
    if (!timeToInvoiceDraft) return;
    setSubmitting(true);
    try {
      const invNum = `INV-2026-${1046 + invoices.length}`;
      await onCreateInvoice({
        id: generateSafeId('inv'),
        ownerId,
        clientId: timeToInvoiceDraft.clientId,
        clientName: timeToInvoiceDraft.clientName,
        invoiceNumber: invNum,
        issueDate: '2026-12-13',
        dueDate: '2026-12-28',
        status: 'draft',
        retainerFee: timeToInvoiceDraft.retainerFee,
        projectFee: timeToInvoiceDraft.projectFee,
        mediaPassThrough: timeToInvoiceDraft.passThroughExpenses,
        taxRate: timeToInvoiceDraft.taxRate,
        totalAmount: timeToInvoiceDraft.totalAmount,
        lineSummary: timeToInvoiceDraft.lineSummary,
        notes: `Auto-generated from ${timeToInvoiceDraft.billableHours}h billable timesheets & pass-through expenses.`,
      });
      setTimeInvModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const triggerCsvDownload = (filename: string, csvContent: string, toastMessage: string) => {
    const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify?.(toastMessage);
  };

  const handleExportInvoicesCsv = () => {
    const csv = toCsv(
      ['Invoice #', 'Client', 'Issue Date', 'Due Date', 'Status', 'Retainer', 'Project', 'Media Pass-Through', 'Total'],
      filteredInvoices.map((inv) => [
        inv.invoiceNumber,
        inv.clientName,
        inv.issueDate,
        inv.dueDate,
        inv.status,
        inv.retainerFee,
        inv.projectFee,
        inv.mediaPassThrough,
        inv.totalAmount,
      ]),
    );
    triggerCsvDownload('meridian-invoices.csv', csv, 'Exported invoices ledger to CSV.');
  };

  const handleExportExpensesCsv = () => {
    const csv = buildExpensesCsv(expenses, currency);
    triggerCsvDownload('meridian-expenses.csv', csv, 'Exported agency expenses ledger to CSV.');
  };

  const handleExportProfitabilityCsv = () => {
    if (hideAgencyMargins) return;
    const csv = buildClientProfitabilityCsv(profitability, currency);
    triggerCsvDownload('meridian-client-pnl.csv', csv, 'Exported Client P&L breakdown to CSV.');
  };

  const handleExportForecastCsv = () => {
    const csv = buildCashflowForecastCsv(forecastPoints, currency, !hideAgencyMargins);
    triggerCsvDownload(
      'meridian-cashflow-forecast.csv',
      csv,
      'Exported 6-month cashflow forecast to CSV.',
    );
  };

  const handleExportFullFinancialReportCsv = () => {
    if (hideAgencyMargins) return;
    const csv = buildAgencyFinancialReportCsv({
      agencyName,
      currency,
      clients,
      deals,
      invoices,
      expenses,
      timeEntries,
    });
    triggerCsvDownload(
      'meridian-agency-financial-report.csv',
      csv,
      'Exported complete Agency Financial & P&L Statement to CSV.',
    );
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expForm.vendor.trim()) return;
    const client = clients.find((c) => c.id === expForm.clientId);
    setSubmitting(true);
    try {
      await onCreateExpense({
        id: generateSafeId('exp'),
        ownerId,
        clientId: client?.id ?? '',
        clientName: client?.name ?? 'Agency Overhead',
        vendor: sanitizeText(expForm.vendor, BLUEPRINT_LIMITS.nameMax),
        category: expForm.category,
        amount: Math.max(0, Number(expForm.amount) || 0),
        date: expForm.date,
        billableToClient: expForm.billableToClient,
        status: expForm.status,
        notes: sanitizeText(expForm.notes, BLUEPRINT_LIMITS.notesMax),
      });
      setExpModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const openNewRecurringModal = (preset?: 'saas' | 'contractor') => {
    setEditingRec(null);
    setRecError(null);
    const defaultDay = preset === 'contractor' ? 1 : 5;
    setRecForm({
      clientId: '',
      vendor: '',
      category: preset === 'contractor' ? 'Freelancer' : 'MarTech SaaS',
      amount: preset === 'contractor' ? '25000' : '4500',
      frequency: 'monthly',
      dayOfMonth: String(defaultDay),
      nextRunDate: computeInitialNextRunDate(defaultDay, todayIso),
      billableToClient: false,
      autoApprove: preset !== 'contractor',
      status: 'active',
      notes:
        preset === 'contractor'
          ? 'Monthly retainer contractor payout'
          : preset === 'saas'
            ? 'Monthly agency software subscription'
            : '',
    });
    setRecModalOpen(true);
  };

  const openEditRecurringModal = (rec: RecurringExpense) => {
    setEditingRec(rec);
    setRecError(null);
    setRecForm({
      clientId: rec.clientId,
      vendor: rec.vendor,
      category: rec.category,
      amount: String(rec.amount),
      frequency: rec.frequency,
      dayOfMonth: String(rec.dayOfMonth),
      nextRunDate: rec.nextRunDate,
      billableToClient: rec.billableToClient,
      autoApprove: rec.autoApprove,
      status: rec.status,
      notes: rec.notes,
    });
    setRecModalOpen(true);
  };

  const handleSaveRecurringExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(recForm.amount);
    const dayNum = Math.round(Number(recForm.dayOfMonth));
    const validationErr = validateRecurringExpenseInput({
      vendor: recForm.vendor,
      category: recForm.category,
      amount: amountNum,
      frequency: recForm.frequency,
      dayOfMonth: dayNum,
      nextRunDate: recForm.nextRunDate,
    });
    if (validationErr) {
      setRecError(validationErr);
      return;
    }

    const client = clients.find((c) => c.id === recForm.clientId);
    setSubmitting(true);
    setRecError(null);
    try {
      const payload = {
        clientId: client?.id ?? '',
        clientName: client?.name ?? 'Agency Overhead',
        vendor: sanitizeText(recForm.vendor, BLUEPRINT_LIMITS.nameMax),
        category: recForm.category,
        amount: Math.round(amountNum * 100) / 100,
        frequency: recForm.frequency,
        dayOfMonth: dayNum,
        nextRunDate: recForm.nextRunDate,
        billableToClient: recForm.billableToClient,
        autoApprove: recForm.autoApprove,
        status: recForm.status,
        notes: sanitizeText(recForm.notes, BLUEPRINT_LIMITS.notesMax),
      };

      if (editingRec) {
        await onUpdateRecurringExpense(editingRec.id, payload);
      } else {
        await onCreateRecurringExpense({
          id: generateSafeId('rec'),
          ownerId,
          lastPostedDate: '',
          ...payload,
        });
      }
      setRecModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePostAllDue = async () => {
    if (dueRecurringItems.length === 0) return;
    setPostingAllDue(true);
    try {
      for (const item of dueRecurringItems) {
        await onPostRecurringExpense(item);
      }
      onNotify?.(`Posted ${dueRecurringItems.length} due recurring expense(s) to the Expenses ledger.`);
    } finally {
      setPostingAllDue(false);
    }
  };

  const handleExportRecurringCsv = () => {
    const csv = buildRecurringExpensesCsv(recurringExpenses, currency);
    triggerCsvDownload(
      'desimuchads-recurring-expenses.csv',
      csv,
      'Exported recurring SaaS & contractor schedules to CSV.',
    );
  };

  return (
    <div className="space-y-5">
      {/* Studio Header */}
      <div className="studio-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0D9488]">
            <Receipt className="w-3.5 h-3.5" />
            <span>Agency Ledger &amp; Client Margin</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#14121E] mt-0.5">
            Accounting &amp; Billing
          </h1>
          <p className="text-xs sm:text-sm text-[#5B586B] mt-1">
            Retainer invoicing, recurring billing duplicates, expenses, and per-client gross profit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-1">
            {[
              { id: 'invoices' as const, label: `Invoices (${invoices.length})` },
              {
                id: 'subscriptions' as const,
                label: `Subscriptions (${subscriptionQueue.length})`,
                dueCount: unbilledSubscriptions.length,
              },
              { id: 'expenses' as const, label: `Expenses (${expenses.length})` },
              {
                id: 'recurring' as const,
                label: `Recurring (${recurringExpenses.length})`,
                dueCount: recurringSummary.dueNowCount,
              },
              { id: 'profitability' as const, label: 'Client P&L' },
              { id: 'forecast' as const, label: 'Forecast (6-Mo)' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap ${
                  tab === t.id
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'text-[#5B586B] hover:text-[#14121E]'
                }`}
              >
                <span>{t.label}</span>
                {'dueCount' in t && (t.dueCount ?? 0) > 0 && (
                  <span className="rounded bg-[#FF5C35] px-1.5 py-0.2 text-[10px] font-mono font-extrabold text-white">
                    {t.dueCount}
                  </span>
                )}
              </button>
            ))}
          </div>

          {tab === 'subscriptions' && unbilledSubscriptions.length > 0 && (
            <button
              type="button"
              disabled={billingAllRetainers}
              onClick={() => void handleBillAllUnbilledRetainers()}
              className="studio-btn-primary px-4 py-2 text-xs disabled:opacity-60"
            >
              <Zap className="w-3.5 h-3.5" />
              {billingAllRetainers
                ? 'Generating...'
                : `Bill All Unbilled (${unbilledSubscriptions.length})`}
            </button>
          )}

          {tab === 'invoices' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setTimeInvClientId(clients[0]?.id ?? '');
                  setTimeInvModalOpen(true);
                }}
                className="studio-btn-pop px-3 py-2 text-xs"
              >
                <Clock className="w-3.5 h-3.5" />
                Time-to-Invoice
              </button>
              <button
                type="button"
                onClick={handleExportInvoicesCsv}
                className="studio-btn-outline px-3 py-2 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={openNewInvoice}
                className="studio-btn-primary px-4 py-2 text-xs"
              >
                <Plus className="w-4 h-4" />
                New Invoice
              </button>
            </>
          )}
          {tab === 'expenses' && (
            <>
              <button
                type="button"
                onClick={() => setCsvImportOpen(true)}
                className="studio-btn-outline px-3 py-2 text-xs"
              >
                <Upload className="w-3.5 h-3.5" />
                Smart CSV / Backup
              </button>
              <button
                type="button"
                onClick={() => setSnapModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3.5 py-2 text-xs font-extrabold text-[#14121E] shadow-[2px_2px_0_#14121E]"
              >
                <Camera className="w-4 h-4" />
                Snap Receipt
              </button>
              <button
                type="button"
                onClick={handleExportExpensesCsv}
                className="studio-btn-outline px-3 py-2 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                Export Expenses CSV
              </button>
              <button
                type="button"
                onClick={() => setExpModalOpen(true)}
                className="studio-btn-primary px-4 py-2 text-xs"
              >
                <Plus className="w-4 h-4" />
                Log Expense
              </button>
            </>
          )}
          {tab === 'recurring' && (
            <>
              {dueRecurringItems.length > 0 && (
                <button
                  type="button"
                  disabled={postingAllDue}
                  onClick={() => void handlePostAllDue()}
                  className="studio-btn-pop px-3.5 py-2 text-xs disabled:opacity-50"
                >
                  <Zap className="w-3.5 h-3.5" />
                  {postingAllDue
                    ? 'Posting...'
                    : `Post All Due (${dueRecurringItems.length})`}
                </button>
              )}
              <button
                type="button"
                onClick={handleExportRecurringCsv}
                className="studio-btn-outline px-3 py-2 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => openNewRecurringModal()}
                className="studio-btn-primary px-4 py-2 text-xs"
              >
                <Plus className="w-4 h-4" />
                Schedule Recurring
              </button>
            </>
          )}
          {tab === 'profitability' && !hideAgencyMargins && (
            <>
              <button
                type="button"
                onClick={handleExportProfitabilityCsv}
                className="studio-btn-outline px-3 py-2 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                Export P&amp;L CSV
              </button>
              <button
                type="button"
                onClick={handleExportFullFinancialReportCsv}
                className="studio-btn-pop px-3.5 py-2 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                Full Financial Report CSV
              </button>
            </>
          )}
          {tab === 'forecast' && (
            <>
              <button
                type="button"
                onClick={handleExportForecastCsv}
                className="studio-btn-outline px-3 py-2 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                Export Forecast CSV
              </button>
              {!hideAgencyMargins && (
                <button
                  type="button"
                  onClick={handleExportFullFinancialReportCsv}
                  className="studio-btn-pop px-3.5 py-2 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  Full Financial Report CSV
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Automated Retainer Overburn Alerts */}
      {retainerAlerts.length > 0 && (
        <div className="studio-card p-4 bg-[#FFF7ED] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#9F1239]">
              <Flame className="w-4 h-4 text-[#FF5C35]" />
              <span>Retainer Overburn Alerts ({retainerAlerts.length} accounts &ge; 85% cap)</span>
            </div>
            <span className="text-[11px] font-medium text-[#5B586B]">
              Convert overages into draft Change-Order Quotes in 1 click
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {retainerAlerts.map((alert) => (
              <div
                key={alert.clientId}
                className={`rounded-xl border-2 border-[#14121E] p-3.5 flex flex-col justify-between gap-3 ${
                  alert.severity === 'critical' ? 'bg-[#FFE4E6]' : 'bg-[#FEF3C7]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-display text-sm font-extrabold text-[#14121E]">
                      {alert.clientName}
                    </div>
                    <div className="font-mono text-xs font-bold text-[#5B586B] mt-0.5 tabular-nums">
                      {alert.loggedHours}h / {alert.retainerHours}h ({alert.burnPct}%)
                    </div>
                  </div>
                  <span
                    className={`rounded-md border border-[#14121E] px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                      alert.severity === 'critical'
                        ? 'bg-[#E11D48] text-white'
                        : 'bg-[#F59E0B] text-[#14121E]'
                    }`}
                  >
                    {alert.severity === 'critical' ? 'Over Cap' : 'Near Cap'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#14121E]/15">
                  <span className="text-[11px] font-mono font-bold text-[#14121E] tabular-nums">
                    Est. Change-Order: {formatCurrency(alert.suggestedOverageFee, currency)}
                  </span>
                  {onCreateChangeOrderQuote && (
                    <button
                      type="button"
                      onClick={() => onCreateChangeOrderQuote(alert)}
                      className="studio-btn-primary px-2.5 py-1 text-[11px]"
                    >
                      <Sparkles className="w-3 h-3" />
                      Change-Order Quote
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* INVOICES TAB */}
      {tab === 'invoices' && (
        <div className="space-y-4">
          {unbilledSubscriptions.length > 0 && (
            <div className="studio-card-sm p-3.5 bg-[#D7FF40] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#14121E]">
                <Repeat className="w-4 h-4 shrink-0" />
                <span>
                  {unbilledSubscriptions.length} active monthly retainer
                  {unbilledSubscriptions.length === 1 ? '' : 's'} not yet drafted for{' '}
                  {todayIso.slice(0, 7)}
                </span>
              </div>
              <button
                type="button"
                disabled={billingAllRetainers}
                onClick={() => void handleBillAllUnbilledRetainers()}
                className="studio-btn-primary px-3 py-1.5 text-xs disabled:opacity-60"
              >
                <Zap className="w-3.5 h-3.5" />
                {billingAllRetainers
                  ? 'Drafting...'
                  : `Draft ${unbilledSubscriptions.length} Retainer Invoice${unbilledSubscriptions.length === 1 ? '' : 's'}`}
              </button>
            </div>
          )}

          <div className="studio-card-sm p-3.5 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#5B586B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={invSearch}
                onChange={(e) => setInvSearch(e.target.value)}
                placeholder="Search invoice #, client, status..."
                className="studio-input w-full pl-9 pr-3 py-1.5 text-xs"
              />
            </div>
            <select
              value={invClientFilter}
              onChange={(e) => setInvClientFilter(e.target.value)}
              aria-label="Filter invoices by client"
              className="studio-input w-auto px-3 py-1.5 text-xs font-semibold"
            >
              <option value="all">All Clients</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setGstinDraft(billingMeta.gstin ?? '');
                setUpiDraft(billingMeta.upiId ?? '');
                setBankDraft(billingMeta.bankDetails ?? '');
                setAddrDraft(billingMeta.agencyAddress ?? '');
                setPhoneDraft(billingMeta.agencyPhone ?? '');
                setBillingSetupOpen(true);
              }}
              className="studio-btn-outline px-3 py-1.5 text-xs"
            >
              <Receipt className="w-3.5 h-3.5" />
              GST / UPI Setup
            </button>
          </div>

          <div className="studio-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-[#14121E] text-[11px] font-bold uppercase tracking-wider text-[#14121E] bg-[#F5F2EB]">
                    <th className="py-3 px-4">Invoice #</th>
                    <th className="py-3 px-4">Client</th>
                    <th className="py-3 px-4">Due Date</th>
                    <th className="py-3 px-4 text-right">Agency Fees</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-[#14121E]/10 text-sm">
                  {filteredInvoices.map((inv) => {
                    const isTerminal = inv.status === 'paid' || inv.status === 'void';
                    const bal = computeInvoiceBalance(inv);
                    return (
                      <tr key={inv.id} className="studio-invoice-row">
                        <td className="py-3.5 px-4 font-mono text-xs font-bold text-[#14121E] whitespace-nowrap">
                          {inv.invoiceNumber}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-display font-bold text-[#14121E]">
                            {inv.clientName}
                          </div>
                          <div className="text-xs text-[#5B586B] truncate max-w-[220px]">
                            {inv.lineSummary[0] ?? 'Agency Retainer'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-[#5B586B] whitespace-nowrap">
                          {inv.dueDate}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold text-[#14121E] tabular-nums">
                          {formatCurrency(inv.retainerFee + inv.projectFee, currency)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-display font-extrabold text-[#14121E] tabular-nums">
                          <div>{formatCurrencyExact(inv.totalAmount, currency)}</div>
                          {bal.isPartiallyPaid && (
                            <div className="text-[10px] font-mono font-bold text-[#0F766E]">
                              Due {formatCurrencyExact(bal.balanceDue, currency)} ({bal.payments.length} rcpt)
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-md border capitalize ${
                              bal.isPartiallyPaid
                                ? 'bg-[#FEF3C7] text-[#92400E] border-[#14121E]'
                                : INVOICE_BADGE[inv.status]
                            }`}
                          >
                            {bal.isPartiallyPaid ? 'partial' : inv.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewInvoice(inv)}
                              title="Preview GST Invoice & UPI QR PDF"
                              aria-label={`Preview ${inv.invoiceNumber}`}
                              className="studio-btn-outline p-1.5"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDuplicateNextMonth(inv)}
                              title="Duplicate for next billing month"
                              aria-label={`Duplicate ${inv.invoiceNumber}`}
                              className="studio-btn-outline p-1.5"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            {inv.status === 'draft' && (
                              <button
                                type="button"
                                onClick={() => void onUpdateInvoice(inv.id, { status: 'sent' })}
                                className="studio-btn-pop px-2.5 py-1 text-[11px]"
                              >
                                <Send className="w-3 h-3" />
                                Send
                              </button>
                            )}
                            {(inv.status === 'sent' || inv.status === 'overdue') && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openRecordPayment(inv)}
                                  className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:bg-[#c8f229] whitespace-nowrap"
                                >
                                  <Receipt className="w-3 h-3" />
                                  Pay / Receipt
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void onUpdateInvoice(inv.id, { status: 'paid' })}
                                  className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#0D9488] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0f766e] whitespace-nowrap"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  Mark Paid
                                </button>
                                {inv.status === 'sent' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void onUpdateInvoice(inv.id, { status: 'overdue' })
                                    }
                                    title="Flag Overdue"
                                    aria-label={`Mark ${inv.invoiceNumber} overdue`}
                                    className="p-1.5 text-[#D97706] hover:text-[#92400E]"
                                  >
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {(() => {
                                  const cli = clients.find((c) => c.id === inv.clientId);
                                  const plan = buildEscalatingPaymentReminder(
                                    inv,
                                    cli,
                                    agencyName,
                                    getTodayIsoLocal(),
                                    billingMeta?.upiId || '',
                                  );
                                  if (!plan) return null;
                                  return plan.whatsappUrl ? (
                                    <a
                                      href={plan.whatsappUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      title={`Send ${plan.tone} payment reminder (${plan.stageLabel})`}
                                      className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-[#CCFBF1] px-2 py-1 text-[10px] font-extrabold text-[#0F766E] whitespace-nowrap"
                                    >
                                      <Send className="w-3 h-3" />
                                      Remind
                                    </a>
                                  ) : (
                                    <button
                                      type="button"
                                      title={`Copy ${plan.tone} payment reminder (${plan.stageLabel})`}
                                      onClick={() => {
                                        void navigator.clipboard?.writeText(plan.message);
                                        onNotify?.(`Copied ${plan.tone} reminder (${plan.stageLabel}) for ${inv.invoiceNumber}.`);
                                      }}
                                      className="inline-flex items-center gap-1 rounded-lg border border-[#14121E]/40 bg-white px-2 py-1 text-[10px] font-extrabold text-[#14121E] whitespace-nowrap"
                                    >
                                      <Copy className="w-3 h-3" />
                                      Remind
                                    </button>
                                  );
                                })()}
                              </>
                            )}
                            {!isTerminal && (
                              <button
                                type="button"
                                onClick={() => void onUpdateInvoice(inv.id, { status: 'void' })}
                                title="Void Invoice"
                                aria-label={`Void ${inv.invoiceNumber}`}
                                className="p-1.5 text-[#5B586B] hover:text-[#14121E]"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <ConfirmDeleteButton
                              size="xs"
                              ariaLabel={`Delete invoice ${inv.invoiceNumber}`}
                              onConfirm={() => onDeleteInvoice(inv.id)}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {hasMoreInvoices && onLoadMoreInvoices && (
              <div className="border-t-2 border-[#14121E] bg-[#F5F2EB] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#5B586B]">
                  Loaded latest {invoices.length} invoices
                </span>
                <button
                  type="button"
                  onClick={onLoadMoreInvoices}
                  className="studio-btn-outline px-3 py-1 text-xs"
                >
                  Load More (+100)
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ODOO SUBSCRIPTIONS / MONTHLY RETAINER BILLING TAB */}
      {tab === 'subscriptions' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="studio-card-sm p-4">
              <div className="text-[11px] font-extrabold uppercase text-[#5B586B]">
                Active Subscriptions
              </div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-[#14121E] tabular-nums">
                {subscriptionQueue.length}
              </div>
              <div className="text-xs text-[#5B586B] mt-0.5">
                Recurring monthly &amp; quarterly retainers
              </div>
            </div>
            <div className="studio-card-sm p-4 bg-[#FEF3C7]">
              <div className="text-[11px] font-extrabold uppercase text-[#92400E]">
                Unbilled ({todayIso.slice(0, 7)})
              </div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-[#92400E] tabular-nums">
                {unbilledSubscriptions.length}
              </div>
              <div className="text-xs text-[#92400E]/80 mt-0.5">
                {formatCurrency(
                  unbilledSubscriptions.reduce((s, r) => s + r.totalWithTax, 0),
                  currency,
                )}{' '}
                ready to invoice incl. GST
              </div>
            </div>
            <div className="studio-card-sm p-4 bg-[#ECFDF5]">
              <div className="text-[11px] font-extrabold uppercase text-[#065F46]">
                Already Billed This Month
              </div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-[#065F46] tabular-nums">
                {subscriptionQueue.length - unbilledSubscriptions.length}
              </div>
              <div className="text-xs text-[#065F46]/80 mt-0.5">
                Tracked automatically against invoice ledger
              </div>
            </div>
          </div>

          <div className="studio-card overflow-hidden">
            {subscriptionQueue.length === 0 ? (
              <div className="p-10 text-center space-y-1.5">
                <p className="font-display text-base font-extrabold text-[#14121E]">
                  No active retainer subscriptions yet
                </p>
                <p className="text-xs text-[#5B586B]">
                  Add active monthly or quarterly clients in CRM to auto-generate GST retainer invoices here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b-2 border-[#14121E] bg-[#F5F2EB] text-[11px] font-extrabold uppercase tracking-wider text-[#14121E]">
                      <th className="py-3 px-4">Client Subscription</th>
                      <th className="py-3 px-4">Cycle</th>
                      <th className="py-3 px-4 text-right">Base Fee</th>
                      <th className="py-3 px-4 text-right">GST ({defaultTaxRate}%)</th>
                      <th className="py-3 px-4 text-right">Invoice Total</th>
                      <th className="py-3 px-4">{todayIso.slice(0, 7)} Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y-2 divide-[#14121E]/10">
                    {subscriptionQueue.map((row) => (
                      <tr key={row.client.id} className="hover:bg-[#FFFBF4]">
                        <td className="py-3.5 px-4">
                          <div className="font-display font-bold text-[#14121E]">
                            {row.client.name}
                          </div>
                          <div className="text-xs text-[#5B586B]">
                            {row.client.retainerHours}h/mo · Renews {row.client.renewalDate || 'TBD'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 capitalize text-xs font-bold">
                          <span className="rounded border border-[#14121E] bg-white px-2 py-0.5">
                            {row.client.billingCycle}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums">
                          {formatCurrency(row.cycleAmount, currency)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-[#5B586B] tabular-nums">
                          {formatCurrency(row.taxAmount, currency)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-extrabold text-[#14121E] tabular-nums">
                          {formatCurrency(row.totalWithTax, currency)}
                        </td>
                        <td className="py-3.5 px-4">
                          {row.alreadyInvoicedThisMonth ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-[#CCFBF1] px-2 py-0.5 text-[11px] font-extrabold text-[#065F46]">
                              <CheckCircle2 className="w-3 h-3" />
                              Billed ({row.existingInvoiceNumber})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-extrabold text-[#92400E]">
                              Pending Billing
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => void handleGenerateRetainerInvoice(row.client)}
                            className={`px-3 py-1.5 text-xs ${
                              row.alreadyInvoicedThisMonth
                                ? 'studio-btn-outline'
                                : 'studio-btn-primary'
                            }`}
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            {row.alreadyInvoicedThisMonth ? 'Bill Again' : 'Generate Invoice'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* EXPENSES TAB */}
      {tab === 'expenses' && (
        <div className="space-y-4">
          {(() => {
            const anomalies = detectExpenseAnomalies(expenses, recurringExpenses);
            if (anomalies.length === 0) return null;
            return (
              <div className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#9F1239]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{anomalies.length} Possible Duplicate / Spike Alert{anomalies.length === 1 ? '' : 's'}</span>
                </div>
                {anomalies.slice(0, 3).map((a) => (
                  <div key={a.id} className="text-[11px] font-semibold text-[#881337]">
                    • {a.title}: {a.detail}
                  </div>
                ))}
              </div>
            );
          })()}
          {dueRecurringItems.length > 0 && (
            <div className="studio-card-sm p-3.5 bg-[#FEF3C7] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#14121E]">
                <CalendarClock className="w-4 h-4 text-[#FF5C35] shrink-0" />
                <span>
                  {dueRecurringItems.length} scheduled recurring expense(s) due now (
                  {formatCurrency(recurringSummary.dueNowAmount, currency)} total)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTab('recurring')}
                  className="studio-btn-outline px-3 py-1 text-xs"
                >
                  Review Schedules
                </button>
                <button
                  type="button"
                  disabled={postingAllDue}
                  onClick={() => void handlePostAllDue()}
                  className="studio-btn-primary px-3 py-1 text-xs disabled:opacity-50"
                >
                  <Zap className="w-3 h-3" />
                  Post All Due
                </button>
              </div>
            </div>
          )}

          {expenseBreakdown.length > 0 && (
            <div className="studio-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-extrabold text-[#14121E]">
                  Expense Category Breakdown
                </span>
                <span className="font-mono text-xs font-bold text-[#5B586B] tabular-nums">
                  Total {formatCurrency(expenses.reduce((s, e) => s + e.amount, 0), currency)}
                </span>
              </div>
              <div className="h-4 w-full rounded-full border-2 border-[#14121E] overflow-hidden flex">
                {expenseBreakdown.map((item) => (
                  <div
                    key={item.category}
                    title={`${item.category}: ${formatCurrency(item.amount, currency)} (${item.pct}%)`}
                    style={{
                      width: `${Math.max(4, item.pct)}%`,
                      backgroundColor: CATEGORY_COLORS[item.category],
                    }}
                  />
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                {expenseBreakdown.map((item) => (
                  <div key={item.category} className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-[#14121E]"
                      style={{ backgroundColor: CATEGORY_COLORS[item.category] }}
                    />
                    <span className="font-bold text-[#14121E]">{item.category}</span>
                    <span className="font-mono text-[#5B586B]">
                      {formatCurrency(item.amount, currency)} ({item.pct}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="studio-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-[#14121E] text-[11px] font-bold uppercase tracking-wider text-[#14121E] bg-[#F5F2EB]">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Vendor</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Client / Overhead</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-[#14121E]/10 text-sm">
                  {expenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-[#FFFBF4] transition">
                      <td className="py-3.5 px-4 font-mono text-xs text-[#5B586B]">{exp.date}</td>
                      <td className="py-3.5 px-4 font-display font-bold text-[#14121E]">
                        {exp.vendor}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="text-xs font-bold px-2 py-0.5 rounded-md border border-[#14121E] bg-[#F5F2EB]">
                          {exp.category}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#5B586B]">
                        {exp.clientName}
                        {exp.billableToClient && (
                          <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#D7FF40] text-[#14121E] border border-[#14121E]">
                            Pass-through
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-display font-extrabold text-[#14121E] tabular-nums">
                        {formatCurrencyExact(exp.amount, currency)}
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          value={exp.status}
                          onChange={(e) =>
                            void onUpdateExpense(exp.id, {
                              status: e.target.value as ExpenseStatus,
                            })
                          }
                          aria-label={`Change status for ${exp.vendor}`}
                          className="studio-input text-xs font-semibold px-2 py-1"
                        >
                          <option value="pending">Pending</option>
                          <option value="approved">Approved</option>
                          <option value="paid">Paid</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <ConfirmDeleteButton
                          size="xs"
                          ariaLabel={`Delete expense ${exp.vendor}`}
                          onConfirm={() => onDeleteExpense(exp.id)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {hasMoreExpenses && onLoadMoreExpenses && (
              <div className="border-t-2 border-[#14121E] bg-[#F5F2EB] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#5B586B]">
                  Loaded latest {expenses.length} expenses
                </span>
                <button
                  type="button"
                  onClick={onLoadMoreExpenses}
                  className="studio-btn-outline px-3 py-1 text-xs"
                >
                  Load More (+100)
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* RECURRING EXPENSES SCHEDULER TAB */}
      {tab === 'recurring' && (
        <div className="space-y-4">
          {(() => {
            const upcomingAlerts = getUpcomingRenewals(recurringExpenses, todayIso, 14);
            if (upcomingAlerts.length === 0) return null;
            return (
              <div className="rounded-2xl border-2 border-[#14121E] bg-[#FEF3C7] p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-[#92400E]">
                  <AlertTriangle className="w-4 h-4" />
                  Renewal Radar — {upcomingAlerts.length} Due Within 14 Days
                </div>
                <div className="flex flex-wrap gap-2">
                  {upcomingAlerts.map((a) => (
                    <span
                      key={a.id}
                      className={`inline-flex items-center gap-1.5 rounded-lg border border-[#14121E] px-2.5 py-1 text-[11px] font-bold ${
                        a.urgency === 'overdue'
                          ? 'bg-[#FFE4E6] text-[#9F1239]'
                          : a.urgency === 'due_soon'
                            ? 'bg-[#FFEDD5] text-[#9A3412]'
                            : 'bg-white text-[#14121E]'
                      }`}
                    >
                      {a.vendor} · {formatCurrencyExact(a.amount, currency)} ·{' '}
                      {a.daysUntilDue < 0
                        ? `${Math.abs(a.daysUntilDue)}d overdue`
                        : a.daysUntilDue === 0
                          ? 'Due today'
                          : `in ${a.daysUntilDue}d`}
                    </span>
                  ))}
                </div>
              </div>
            );
          })()}
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="studio-card-sm p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
                Monthly Commitment
              </div>
              <div className="font-mono text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
                {formatCurrency(recurringSummary.monthlyCommitment, currency)}
              </div>
              <div className="text-xs text-[#5B586B] mt-0.5">
                {recurringSummary.activeCount} active · {recurringSummary.pausedCount} paused
              </div>
            </div>
            <div className="studio-card-sm p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
                Annualized Run Rate
              </div>
              <div className="font-mono text-2xl font-extrabold text-[#7C3AED] mt-1 tabular-nums">
                {formatCurrency(recurringSummary.annualRunRate, currency)}
              </div>
              <div className="text-xs text-[#5B586B] mt-0.5">
                Projected 12-month fixed overhead
              </div>
            </div>
            <div className="studio-card-sm p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
                SaaS &amp; Tooling / mo
              </div>
              <div className="font-mono text-2xl font-extrabold text-[#0D9488] mt-1 tabular-nums">
                {formatCurrency(recurringSummary.saasMonthly, currency)}
              </div>
              <div className="text-xs text-[#5B586B] mt-0.5">
                MarTech SaaS + Media Tooling
              </div>
            </div>
            <div
              className={`studio-card-sm p-4 ${
                recurringSummary.dueNowCount > 0 ? 'bg-[#D7FF40]' : ''
              }`}
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#14121E]">
                Contractor Retainers / mo
              </div>
              <div className="font-mono text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
                {formatCurrency(recurringSummary.contractorMonthly, currency)}
              </div>
              <div className="text-xs font-semibold text-[#14121E]/80 mt-0.5">
                {recurringSummary.dueNowCount > 0
                  ? `${recurringSummary.dueNowCount} due now (${formatCurrency(recurringSummary.dueNowAmount, currency)})`
                  : 'All schedules up to date'}
              </div>
            </div>
          </div>

          {/* Filter & Quick Preset Bar */}
          <div className="studio-card-sm p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', ...EXPENSE_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setRecCategoryFilter(cat)}
                  className={`px-3 py-1 text-xs font-bold rounded-lg border-2 transition whitespace-nowrap ${
                    recCategoryFilter === cat
                      ? 'border-[#14121E] bg-[#D7FF40] text-[#14121E]'
                      : 'border-transparent text-[#5B586B] hover:border-[#14121E]/30 hover:text-[#14121E]'
                  }`}
                >
                  {cat === 'all' ? 'All Schedules' : cat}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openNewRecurringModal('saas')}
                className="studio-btn-outline px-3 py-1.5 text-xs"
              >
                <Repeat className="w-3.5 h-3.5 text-[#7C3AED]" />
                + SaaS Subscription
              </button>
              <button
                type="button"
                onClick={() => openNewRecurringModal('contractor')}
                className="studio-btn-outline px-3 py-1.5 text-xs"
              >
                <CalendarClock className="w-3.5 h-3.5 text-[#FF5C35]" />
                + Contractor Retainer
              </button>
            </div>
          </div>

          {/* Recurring Schedule Ledger */}
          <div className="studio-card overflow-hidden">
            {filteredRecurring.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-[#14121E] bg-[#D7FF40] text-[#14121E] mx-auto">
                  <Repeat className="w-6 h-6" />
                </div>
                <h2 className="font-display text-base font-extrabold text-[#14121E]">
                  No recurring expenses scheduled yet
                </h2>
                <p className="text-xs text-[#5B586B] max-w-md mx-auto">
                  Schedule monthly software SaaS subscriptions (Figma, Adobe, Meta tools, Slack) and
                  retainer contractor payouts so you can track monthly burn and post to the Expenses
                  ledger in 1 click.
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openNewRecurringModal('saas')}
                    className="studio-btn-primary px-4 py-2 text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add SaaS Subscription
                  </button>
                  <button
                    type="button"
                    onClick={() => openNewRecurringModal('contractor')}
                    className="studio-btn-pop px-4 py-2 text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Contractor Retainer
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b-2 border-[#14121E] text-[11px] font-bold uppercase tracking-wider text-[#14121E] bg-[#F5F2EB]">
                      <th className="py-3 px-4">Vendor / Contractor</th>
                      <th className="py-3 px-4">Category &amp; Scope</th>
                      <th className="py-3 px-4">Cadence</th>
                      <th className="py-3 px-4">Next Run</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y-2 divide-[#14121E]/10 text-sm">
                    {filteredRecurring.map((rec) => {
                      const due = isRecurringExpenseDue(rec, todayIso);
                      const monthlyEq = computeMonthlyEquivalent(rec.amount, rec.frequency);
                      return (
                        <tr key={rec.id} className="hover:bg-[#FFFBF4] transition">
                          <td className="py-3.5 px-4">
                            <div className="font-display font-bold text-[#14121E]">
                              {rec.vendor}
                            </div>
                            <div className="text-xs text-[#5B586B] truncate max-w-[220px]">
                              {rec.notes || (rec.lastPostedDate ? `Last posted ${rec.lastPostedDate}` : 'Not posted yet')}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className="text-xs font-bold px-2 py-0.5 rounded-md border border-[#14121E] bg-[#F5F2EB]">
                              {rec.category}
                            </span>
                            <div className="text-[11px] text-[#5B586B] mt-1">
                              {rec.clientName}
                              {rec.billableToClient && (
                                <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#D7FF40] text-[#14121E] border border-[#14121E]">
                                  Pass-through
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="text-xs font-bold text-[#14121E] capitalize">
                              {rec.frequency}
                            </div>
                            <div className="font-mono text-[11px] text-[#5B586B]">
                              Day {rec.dayOfMonth}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="font-mono text-xs font-bold text-[#14121E]">
                              {rec.nextRunDate}
                            </div>
                            {due && (
                              <span className="inline-block mt-0.5 rounded border border-[#14121E] bg-[#FFE4E6] px-1.5 py-0.2 text-[10px] font-extrabold uppercase text-[#9F1239]">
                                Due Now
                              </span>
                            )}
                            {!due && rec.lastPostedDate && (
                              <div className="text-[10px] font-mono text-[#5B586B]">
                                Last: {rec.lastPostedDate}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right tabular-nums whitespace-nowrap">
                            <div className="font-display font-extrabold text-[#14121E]">
                              {formatCurrencyExact(rec.amount, currency)}
                            </div>
                            {rec.frequency !== 'monthly' && (
                              <div className="font-mono text-[10px] text-[#5B586B]">
                                {formatCurrency(monthlyEq, currency)}/mo eq
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-md border border-[#14121E] capitalize ${
                                rec.status === 'active'
                                  ? 'bg-[#CCFBF1] text-[#0F766E]'
                                  : 'bg-[#E5E7EB] text-[#5B586B]'
                              }`}
                            >
                              {rec.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void onPostRecurringExpense(rec)}
                                title="Post to Expenses Ledger Now & Advance Schedule"
                                className={`inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] px-2.5 py-1 text-[11px] font-extrabold transition whitespace-nowrap ${
                                  due
                                    ? 'bg-[#D7FF40] text-[#14121E] hover:brightness-95'
                                    : 'bg-white text-[#14121E] hover:bg-[#F5F2EB]'
                                }`}
                              >
                                <Zap className="w-3 h-3" />
                                Post Now
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void onUpdateRecurringExpense(rec.id, {
                                    status: rec.status === 'active' ? 'paused' : 'active',
                                  })
                                }
                                title={rec.status === 'active' ? 'Pause Schedule' : 'Resume Schedule'}
                                aria-label={
                                  rec.status === 'active'
                                    ? `Pause ${rec.vendor}`
                                    : `Resume ${rec.vendor}`
                                }
                                className="studio-btn-outline p-1.5"
                              >
                                {rec.status === 'active' ? (
                                  <PauseCircle className="w-3.5 h-3.5" />
                                ) : (
                                  <PlayCircle className="w-3.5 h-3.5 text-[#0D9488]" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditRecurringModal(rec)}
                                title="Edit Schedule"
                                aria-label={`Edit ${rec.vendor}`}
                                className="studio-btn-outline p-1.5"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <ConfirmDeleteButton
                                size="xs"
                                ariaLabel={`Delete recurring ${rec.vendor}`}
                                onConfirm={() => onDeleteRecurringExpense(rec.id)}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CLIENT PROFITABILITY TAB */}
      {tab === 'profitability' && (
        hideAgencyMargins ? (
          <div className="studio-card p-10 text-center space-y-3">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-[#14121E] bg-[#FEF3C7] text-[#92400E] mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="font-display text-lg font-extrabold text-[#14121E]">
              Client P&amp;L &amp; Margin Rates Restricted
            </h2>
            <p className="text-xs sm:text-sm text-[#5B586B] max-w-md mx-auto">
              You are previewing the Creative &amp; Media Specialist role. Internal labor costs,
              gross profit, and agency margin percentages are visible only to Owners and Account
              Managers.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Profit-per-Client Breakdown Cards (Revenue vs Direct Costs vs Labor Hours) */}
            {clientProfitRows.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {clientProfitRows.slice(0, 6).map((row) => (
                  <div
                    key={row.clientId}
                    className="studio-card-sm p-4 bg-white space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-extrabold text-[#14121E] truncate">
                        {row.clientName}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                          row.health === 'healthy'
                            ? 'bg-[#CCFBF1] text-[#0F766E] border-[#0F766E]'
                            : row.health === 'watch'
                              ? 'bg-[#FEF3C7] text-[#92400E] border-[#D97706]'
                              : 'bg-[#FFE4E6] text-[#9F1239] border-[#E11D48]'
                        }`}
                      >
                        {row.health === 'healthy'
                          ? 'Healthy'
                          : row.health === 'watch'
                            ? 'Watch'
                            : 'At Risk'}{' '}
                        · {row.marginPct}%
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                      <div>
                        <div className="text-[10px] font-sans font-bold uppercase text-[#5B586B]">
                          Collected / Due
                        </div>
                        <div className="font-extrabold text-[#0F766E]">
                          {formatCurrency(row.collectedRevenue, currency)}
                        </div>
                        {row.pendingInvoiceDue > 0 && (
                          <div className="text-[10px] text-[#9F1239]">
                            Due {formatCurrency(row.pendingInvoiceDue, currency)}
                          </div>
                        )}
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-sans font-bold uppercase text-[#5B586B]">
                          Net Profit
                        </div>
                        <div className="font-extrabold text-[#14121E]">
                          {formatCurrency(row.netProfit, currency)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-sans font-bold uppercase text-[#5B586B]">
                          Labor ({row.loggedHours}h)
                        </div>
                        <div className="font-bold text-[#14121E]">
                          {formatCurrency(row.laborCost, currency)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-sans font-bold uppercase text-[#5B586B]">
                          Direct Expenses
                        </div>
                        <div className="font-bold text-[#FF5C35]">
                          {formatCurrency(row.directExpenses, currency)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="studio-card overflow-hidden">
            <div className="p-4 border-b-2 border-[#14121E] bg-[#F5F2EB] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#7C3AED]" />
                <h2 className="font-display text-base font-extrabold text-[#14121E]">
                  Client Retainer Margin &amp; Effective Hourly Rate
                </h2>
              </div>
              <span className="text-[11px] font-mono font-bold text-[#5B586B]">
                {profitability.length} accounts · Agency Gross Margin {pnlTotals.grossMarginPct}%
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-[#14121E]/15 text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
                    <th className="py-3 px-4">Client</th>
                    <th className="py-3 px-4 text-right">Retainer</th>
                    <th className="py-3 px-4 text-right">Hours Burn</th>
                    <th className="py-3 px-4 text-right">Delivery Cost</th>
                    <th className="py-3 px-4 text-right">Gross Profit</th>
                    <th className="py-3 px-4 text-right">Margin %</th>
                    <th className="py-3 px-4 text-right">Eff. Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-[#14121E]/10 text-sm tabular-nums">
                  {profitability.map((p) => (
                    <tr key={p.clientId} className="hover:bg-[#FFFBF4] transition">
                      <td className="py-3.5 px-4 font-display font-bold text-[#14121E]">
                        {p.clientName}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-[#14121E]">
                        {formatCurrency(p.retainerRevenue, currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-[#5B586B]">
                        {p.loggedHours}h / {p.retainerHours}h ({p.retainerBurnPct}%)
                      </td>
                      <td className="py-3.5 px-4 text-right text-[#5B586B]">
                        {formatCurrency(p.totalDeliveryCost, currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-display font-extrabold text-[#14121E]">
                        {formatCurrency(p.grossProfit, currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <span
                          className={`text-xs font-mono font-extrabold px-2 py-0.5 rounded-md border border-[#14121E] ${
                            p.grossMarginPct >= 60
                              ? 'bg-[#CCFBF1] text-[#0F766E]'
                              : p.grossMarginPct >= 40
                                ? 'bg-[#FEF3C7] text-[#92400E]'
                                : 'bg-[#FFE4E6] text-[#9F1239]'
                          }`}
                        >
                          {p.grossMarginPct}%
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs font-bold text-[#7C3AED]">
                        {formatCurrency(p.effectiveHourlyRate, currency)}/h
                      </td>
                    </tr>
                  ))}
                </tbody>
                {profitability.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-[#14121E] bg-[#D7FF40] text-sm font-extrabold text-[#14121E] tabular-nums">
                      <td className="py-3.5 px-4 font-display">Agency P&amp;L Total</td>
                      <td className="py-3.5 px-4 text-right font-mono">
                        {formatCurrency(pnlTotals.retainerRevenue, currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs">
                        {pnlTotals.loggedHours}h / {pnlTotals.retainerHours}h ({pnlTotals.retainerBurnPct}%)
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono">
                        {formatCurrency(pnlTotals.totalDeliveryCost, currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-display">
                        {formatCurrency(pnlTotals.grossProfit, currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono">
                        {pnlTotals.grossMarginPct}%
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs">
                        {formatCurrency(pnlTotals.effectiveHourlyRate, currency)}/h
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
          </div>
        )
      )}

      {/* 6-MONTH CASHFLOW & MRR FORECAST TAB */}
      {tab === 'forecast' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="studio-card-sm p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
                6-Month Projected Revenue
              </div>
              <div className="font-mono text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
                {formatCurrency(
                  forecastPoints.reduce((s, p) => s + p.projectedRevenue, 0),
                  currency,
                )}
              </div>
              <div className="text-xs text-[#5B586B] mt-0.5">
                Active retainers + weighted CRM pipeline ramp
              </div>
            </div>
            <div className="studio-card-sm p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
                6-Month Projected Costs
              </div>
              <div className="font-mono text-2xl font-extrabold text-[#FF5C35] mt-1 tabular-nums">
                {hideAgencyMargins
                  ? 'Restricted'
                  : formatCurrency(
                      forecastPoints.reduce((s, p) => s + p.projectedCosts, 0),
                      currency,
                    )}
              </div>
              <div className="text-xs text-[#5B586B] mt-0.5">
                Baseline labor &amp; overhead + variable delivery
              </div>
            </div>
            <div className="studio-card-sm p-4 bg-[#D7FF40]">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#14121E]">
                6-Month Net Cashflow
              </div>
              <div className="font-mono text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
                {hideAgencyMargins
                  ? 'Restricted'
                  : formatCurrency(
                      forecastPoints.reduce((s, p) => s + p.netCashflow, 0),
                      currency,
                    )}
              </div>
              <div className="text-xs font-semibold text-[#14121E]/80 mt-0.5">
                Projected agency operating surplus
              </div>
            </div>
          </div>

          {/* Real Payroll + Bills + Pending Invoice Dues Cashflow Pulse */}
          {!hideAgencyMargins && (
            <div className="studio-card p-4 space-y-3 bg-[#FFFDF8]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-extrabold text-[#14121E]">
                  Next 3 Months Cashflow Pulse (Payroll, Bills &amp; Pending Dues)
                </h3>
                <span className="font-mono text-[11px] font-bold text-[#6D28D9]">
                  Payroll {formatCurrency(cashflowPulse.monthlyPayroll, currency)}/mo · Bills{' '}
                  {formatCurrency(cashflowPulse.monthlyRecurringBills, currency)}/mo
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {cashflowPulse.months.map((m, i) => (
                  <div
                    key={m.label}
                    className={`rounded-xl border-2 border-[#14121E] p-3 space-y-1.5 ${
                      i === 0 ? 'bg-[#D7FF40]/45' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-extrabold text-[#14121E]">
                      <span>{m.label}</span>
                      {i === 0 && cashflowPulse.pendingInvoiceDues > 0 && (
                        <span className="rounded bg-[#FFE4E6] px-1.5 py-0.5 text-[9px] font-bold text-[#9F1239]">
                          Includes Dues
                        </span>
                      )}
                    </div>
                    <div className="flex justify-between text-[11px] font-mono">
                      <span className="text-[#0F766E] font-bold">
                        In: {formatCurrency(m.expectedInflow, currency)}
                      </span>
                      <span className="text-[#9F1239] font-bold">
                        Out: {formatCurrency(m.expectedOutflow, currency)}
                      </span>
                    </div>
                    <div className="pt-1 border-t border-[#14121E]/15 flex justify-between items-center text-xs font-mono font-extrabold text-[#14121E]">
                      <span className="font-sans text-[10px] uppercase text-[#5B586B]">Net Cash</span>
                      <span className={m.netCash >= 0 ? 'text-[#0F766E]' : 'text-[#9F1239]'}>
                        {formatCurrency(m.netCash, currency)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="studio-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <LineChartIcon className="w-4 h-4 text-[#7C3AED]" />
                <h2 className="font-display text-base font-extrabold text-[#14121E]">
                  6-Month Cashflow &amp; MRR Runway
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-[#14121E]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs border border-[#14121E] bg-[#7C3AED]" />
                  Retainer MRR
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs border border-[#14121E] bg-[#D7FF40]" />
                  Weighted Pipeline
                </span>
                {!hideAgencyMargins && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-1 bg-[#0D9488] rounded-full" />
                    Net Cashflow
                  </span>
                )}
              </div>
            </div>

            <div className="h-72 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={260}>
                <ComposedChart data={forecastPoints} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--studio-border-soft)" vertical={false} />
                  <XAxis
                    dataKey="monthLabel"
                    tick={{ fontSize: 12, fill: 'var(--studio-ink)', fontWeight: 700 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'var(--studio-muted)', fontFamily: 'JetBrains Mono' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatCurrencyCompact(Number(v), currency)}
                  />
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val), currency)}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '2px solid var(--studio-chart-stroke)',
                      boxShadow: '3px 3px 0 rgba(20, 18, 30, 0.25)',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                  />
                  <Bar
                    dataKey="retainerMRR"
                    name="Retainer MRR"
                    stackId="rev"
                    fill="#7C3AED"
                    stroke="var(--studio-chart-stroke)"
                    strokeWidth={1.5}
                    maxBarSize={40}
                  />
                  <Bar
                    dataKey="weightedPipeline"
                    name="Weighted Pipeline"
                    stackId="rev"
                    fill="#D7FF40"
                    stroke="var(--studio-chart-stroke)"
                    strokeWidth={1.5}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={40}
                  />
                  {!hideAgencyMargins && (
                    <Line
                      type="monotone"
                      dataKey="netCashflow"
                      name="Net Cashflow"
                      stroke="#14B8A6"
                      strokeWidth={3}
                      dot={{ r: 4, fill: '#14B8A6', stroke: 'var(--studio-chart-stroke)', strokeWidth: 1.5 }}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="studio-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-[#14121E] bg-[#F5F2EB] text-[11px] font-bold uppercase tracking-wider text-[#14121E]">
                    <th className="py-3 px-4">Month</th>
                    <th className="py-3 px-4 text-right">Retainer MRR</th>
                    <th className="py-3 px-4 text-right">Weighted Pipeline</th>
                    <th className="py-3 px-4 text-right">Projected Revenue</th>
                    {!hideAgencyMargins && (
                      <>
                        <th className="py-3 px-4 text-right">Projected Costs</th>
                        <th className="py-3 px-4 text-right">Net Cashflow</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-[#14121E]/10 text-sm tabular-nums">
                  {forecastPoints.map((pt) => (
                    <tr key={pt.monthLabel} className="hover:bg-[#FFFBF4] transition">
                      <td className="py-3 px-4 font-display font-bold text-[#14121E]">
                        {pt.monthLabel}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-[#14121E]">
                        {formatCurrency(pt.retainerMRR, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-[#7C3AED] font-bold">
                        +{formatCurrency(pt.weightedPipeline, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-display font-extrabold text-[#14121E]">
                        {formatCurrency(pt.projectedRevenue, currency)}
                      </td>
                      {!hideAgencyMargins && (
                        <>
                          <td className="py-3 px-4 text-right font-mono text-xs text-[#5B586B]">
                            {formatCurrency(pt.projectedCosts, currency)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-extrabold text-[#0F766E]">
                            {formatCurrency(pt.netCashflow, currency)}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Create Invoice Modal */}
      <Modal
        open={invModalOpen}
        onClose={() => setInvModalOpen(false)}
        title="Create Agency Invoice"
      >
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Client *</label>
              <select
                value={invForm.clientId}
                onChange={(e) => {
                  const chosen = clients.find((c) => c.id === e.target.value);
                  setInvForm({
                    ...invForm,
                    clientId: e.target.value,
                    retainerFee: chosen ? String(chosen.monthlyRetainer) : invForm.retainerFee,
                  });
                }}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Invoice #</label>
              <input
                type="text"
                required
                value={invForm.invoiceNumber}
                onChange={(e) => setInvForm({ ...invForm, invoiceNumber: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Issue Date</label>
              <input
                type="date"
                value={invForm.issueDate}
                onChange={(e) => setInvForm({ ...invForm, issueDate: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Due Date</label>
              <input
                type="date"
                value={invForm.dueDate}
                onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Retainer Fee ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={invForm.retainerFee}
                onChange={(e) => setInvForm({ ...invForm, retainerFee: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Project / Creative Fee ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={invForm.projectFee}
                onChange={(e) => setInvForm({ ...invForm, projectFee: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Media Pass-Through ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={invForm.mediaPassThrough}
                onChange={(e) => setInvForm({ ...invForm, mediaPassThrough: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Tax Rate (%)</label>
              <input
                type="number"
                min="0"
                max="50"
                step="0.1"
                value={invForm.taxRate}
                onChange={(e) => setInvForm({ ...invForm, taxRate: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Line Items (one per line)
              </label>
              <textarea
                rows={3}
                value={invForm.lineSummaryText}
                onChange={(e) => setInvForm({ ...invForm, lineSummaryText: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-3 flex items-center justify-between">
            <span className="text-xs font-bold text-[#14121E]">
              Computed Invoice Total (tax on agency fees only)
            </span>
            <span className="font-display text-xl font-extrabold text-[#14121E] tabular-nums">
              {formatCurrencyExact(computedTotal, currency)}
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setInvModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="studio-btn-primary px-5 py-2 text-xs disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Create Draft Invoice'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Log Expense Modal */}
      <Modal
        open={expModalOpen}
        onClose={() => setExpModalOpen(false)}
        title="Log Agency Expense"
      >
        <form onSubmit={handleCreateExpense} className="space-y-4">
          <div className="rounded-xl border-2 border-dashed border-[#14121E]/20 bg-[#FAF8F2] p-2.5">
            <VoiceFieldFillButton
              label="Voice Fill Expense"
              hint='Try: "Figma Pro SaaS 3500 today for Roast Club"'
              compact
              onTranscript={(txt) => {
                const parsed = parseVoiceExpenseTranscript(
                  txt,
                  getTodayIsoLocal(),
                  clients.map((c) => c.name),
                );
                const matchedClient = parsed.clientName
                  ? clients.find((c) => c.name.toLowerCase() === parsed.clientName.toLowerCase())
                  : undefined;
                setExpForm((prev) => ({
                  ...prev,
                  vendor: parsed.vendor || prev.vendor,
                  category: parsed.category || prev.category,
                  amount: parsed.amount || prev.amount,
                  date: parsed.date || prev.date,
                  clientId: matchedClient ? matchedClient.id : prev.clientId,
                  notes: prev.notes.trim() ? `${prev.notes.trim()} ${parsed.notes}` : parsed.notes,
                }));
                return parsed.filledFields;
              }}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Vendor *</label>
              <input
                type="text"
                required
                value={expForm.vendor}
                onChange={(e) => setExpForm({ ...expForm, vendor: e.target.value })}
                placeholder="e.g. Figma Organization"
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Category</label>
              <select
                value={expForm.category}
                onChange={(e) =>
                  setExpForm({ ...expForm, category: e.target.value as ExpenseCategory })
                }
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Amount ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={expForm.amount}
                onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Date</label>
              <input
                type="date"
                value={expForm.date}
                onChange={(e) => setExpForm({ ...expForm, date: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Assign to Client (or Overhead)
              </label>
              <select
                value={expForm.clientId}
                onChange={(e) => setExpForm({ ...expForm, clientId: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                <option value="">Agency Overhead</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#14121E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={expForm.billableToClient}
                  onChange={(e) => setExpForm({ ...expForm, billableToClient: e.target.checked })}
                  className="accent-[#7C3AED]"
                />
                Billable pass-through to client
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setExpModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="studio-btn-primary px-5 py-2 text-xs disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Recurring Expense Modal */}
      <Modal
        open={recModalOpen}
        onClose={() => setRecModalOpen(false)}
        title={
          editingRec
            ? `Edit Recurring Schedule — ${editingRec.vendor}`
            : 'Schedule Recurring Expense'
        }
        subtitle="Automate tracking for monthly SaaS subscriptions, media tooling, and retainer contractor payouts."
      >
        <form onSubmit={handleSaveRecurringExpense} className="space-y-4">
          {recError && (
            <div
              role="alert"
              className="p-3 text-xs font-bold text-rose-800 bg-rose-50 border-2 border-rose-500 rounded-xl"
            >
              {recError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="rec-vendor" className="block text-xs font-bold text-[#14121E] mb-1">
                Vendor / Contractor Name *
              </label>
              <input
                id="rec-vendor"
                type="text"
                required
                value={recForm.vendor}
                onChange={(e) => setRecForm({ ...recForm, vendor: e.target.value })}
                placeholder="e.g. Figma Organization or Rohan (Video Editor)"
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="rec-category" className="block text-xs font-bold text-[#14121E] mb-1">
                Expense Category
              </label>
              <select
                id="rec-category"
                value={recForm.category}
                onChange={(e) =>
                  setRecForm({ ...recForm, category: e.target.value as ExpenseCategory })
                }
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rec-amount" className="block text-xs font-bold text-[#14121E] mb-1">
                Recurring Amount ({currency}) *
              </label>
              <input
                id="rec-amount"
                type="number"
                min="1"
                step="0.01"
                required
                value={recForm.amount}
                onChange={(e) => setRecForm({ ...recForm, amount: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="rec-frequency" className="block text-xs font-bold text-[#14121E] mb-1">
                Billing Frequency
              </label>
              <select
                id="rec-frequency"
                value={recForm.frequency}
                onChange={(e) =>
                  setRecForm({ ...recForm, frequency: e.target.value as RecurringFrequency })
                }
                className="studio-input w-full px-3 py-2 text-sm"
              >
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly (Every 3 months)</option>
                <option value="yearly">Yearly (Annual renewal)</option>
              </select>
            </div>
            <div>
              <label htmlFor="rec-day" className="block text-xs font-bold text-[#14121E] mb-1">
                Billing Day of Month (1–28)
              </label>
              <input
                id="rec-day"
                type="number"
                min="1"
                max="28"
                value={recForm.dayOfMonth}
                onChange={(e) => {
                  const nextDay = e.target.value;
                  const parsed = Math.max(1, Math.min(28, Number(nextDay) || 1));
                  setRecForm({
                    ...recForm,
                    dayOfMonth: nextDay,
                    nextRunDate: editingRec
                      ? recForm.nextRunDate
                      : computeInitialNextRunDate(parsed, todayIso),
                  });
                }}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="rec-next-date" className="block text-xs font-bold text-[#14121E] mb-1">
                Next Scheduled Run Date *
              </label>
              <input
                id="rec-next-date"
                type="date"
                required
                value={recForm.nextRunDate}
                onChange={(e) => setRecForm({ ...recForm, nextRunDate: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="rec-client" className="block text-xs font-bold text-[#14121E] mb-1">
                Assign to Client (or Agency Overhead)
              </label>
              <select
                id="rec-client"
                value={recForm.clientId}
                onChange={(e) => setRecForm({ ...recForm, clientId: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                <option value="">Agency Overhead</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="rec-notes" className="block text-xs font-bold text-[#14121E] mb-1">
                Payout / Subscription Notes
              </label>
              <input
                id="rec-notes"
                type="text"
                value={recForm.notes}
                onChange={(e) => setRecForm({ ...recForm, notes: e.target.value })}
                placeholder="e.g., 5 Pro seats, UPI/NEFT retainer payout, GST invoice required"
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-5 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#14121E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={recForm.autoApprove}
                  onChange={(e) => setRecForm({ ...recForm, autoApprove: e.target.checked })}
                  className="accent-[#7C3AED]"
                />
                Auto-approve when posted to Expenses
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#14121E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={recForm.billableToClient}
                  onChange={(e) =>
                    setRecForm({ ...recForm, billableToClient: e.target.checked })
                  }
                  className="accent-[#7C3AED]"
                />
                Billable pass-through to client
              </label>
            </div>
          </div>

          <div className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-4 py-2.5 flex items-center justify-between">
            <span className="text-xs font-bold text-[#5B586B]">Monthly Equivalent Impact</span>
            <span className="font-mono text-sm font-extrabold text-[#14121E] tabular-nums">
              {formatCurrencyExact(
                computeMonthlyEquivalent(Number(recForm.amount) || 0, recForm.frequency),
                currency,
              )}
              /mo
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setRecModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="studio-btn-primary px-5 py-2 text-xs disabled:opacity-50"
            >
              {submitting
                ? 'Saving...'
                : editingRec
                  ? 'Save Schedule Changes'
                  : 'Create Recurring Schedule'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Upgraded Printable GST Tax Invoice PDF + UPI QR + Receipts Modal */}
      <InvoicePdfModal
        invoice={previewInvoice}
        client={clients.find((c) => c.id === previewInvoice?.clientId)}
        agencyName={agencyName}
        billingMeta={billingMeta}
        currency={currency}
        onClose={() => setPreviewInvoice(null)}
        onRecordPaymentClick={(inv) => openRecordPayment(inv)}
        onMarkPaidAndReceipt={async (inv) => {
          const bal = computeInvoiceBalance(inv);
          const settleAmt = bal.balanceDue > 0 ? bal.balanceDue : inv.totalAmount;
          const entry = serializeInvoicePaymentLog({
            date: todayIso,
            amount: settleAmt,
            method: 'UPI',
            reference: 'Marked Paid',
            recordedBy: actorName,
          });
          const nextLogs = [...(inv.paymentLogs ?? []), entry].slice(-20);
          await onUpdateInvoice(inv.id, { status: 'paid', paymentLogs: nextLogs });
          setPreviewInvoice({ ...inv, status: 'paid', paymentLogs: nextLogs });
          onNotify?.(`Marked ${inv.invoiceNumber} Paid & generated receipt.`);
        }}
      />

      <ExpenseClaimModal
        open={snapModalOpen}
        onClose={() => setSnapModalOpen(false)}
        ownerId={ownerId}
        currency={currency}
        clients={clients}
        actorName={actorName}
        onSubmitExpense={async (exp, savedLocal) => {
          await onCreateExpense(exp);
          onNotify?.(
            savedLocal
              ? `Expense claim submitted with compressed receipt photo!`
              : `Expense claim submitted for Owner approval.`,
          );
        }}
      />

      <SmartCsvImporterModal
        open={csvImportOpen}
        onClose={() => setCsvImportOpen(false)}
        ownerId={ownerId}
        clients={clients}
        onImportExpenses={async (list) => {
          for (const exp of list) {
            await onCreateExpense(exp);
          }
          onNotify?.(`Imported ${list.length} expense(s) from CSV.`);
        }}
      />

      {/* Partial Payment / Receipt Logger Modal */}
      <Modal
        open={Boolean(paymentModalInvoice)}
        onClose={() => setPaymentModalInvoice(null)}
        title={`Record Payment — ${paymentModalInvoice?.invoiceNumber ?? ''}`}
        maxWidthClass="max-w-md"
      >
        {paymentModalInvoice && (
          <form onSubmit={(e) => void handleSubmitPayment(e)} className="space-y-4">
            <div className="rounded-xl border-2 border-[#14121E] bg-[#FFFBF4] p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-[#5B586B]">Invoice Total</span>
                <span className="font-mono font-bold">
                  {formatCurrencyExact(paymentModalInvoice.totalAmount, currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5B586B]">Already Received</span>
                <span className="font-mono font-bold text-[#0F766E]">
                  {formatCurrencyExact(computeInvoiceBalance(paymentModalInvoice).paidAmount, currency)}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#14121E]/15 pt-1 font-extrabold">
                <span>Balance Due</span>
                <span className="font-mono text-[#FF5C35]">
                  {formatCurrencyExact(computeInvoiceBalance(paymentModalInvoice).balanceDue, currency)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-[#5B586B] mb-1">
                  Amount Received
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="studio-input w-full px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-[#5B586B] mb-1">
                  Payment Date
                </label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="studio-input w-full px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-[#5B586B] mb-1">
                  Method
                </label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="studio-input w-full px-3 py-2 text-xs font-bold"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-[#5B586B] mb-1">
                  UTR / Reference #
                </label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Optional UTR"
                  className="studio-input w-full px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPaymentModalInvoice(null)}
                className="studio-btn-outline px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="studio-btn-primary px-5 py-2 text-xs disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save Payment Receipt'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* GST / UPI / Bank Details Setup Modal */}
      <Modal
        open={billingSetupOpen}
        onClose={() => setBillingSetupOpen(false)}
        title="Agency GST & UPI QR Setup"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleSaveBillingSetup(e)} className="space-y-3.5 text-xs">
          <p className="text-[#5B586B]">
            Shown automatically on every printable GST Tax Invoice PDF along with a scannable UPI QR code. Default SAC code: <span className="font-mono font-bold">{DEFAULT_HSN_SAC}</span>.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold uppercase text-[10px] text-[#5B586B] mb-1">
                Agency GSTIN
              </label>
              <input
                type="text"
                maxLength={40}
                value={gstinDraft}
                onChange={(e) => setGstinDraft(e.target.value)}
                placeholder="22AAAAA0000A1Z5"
                className="studio-input w-full px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-bold uppercase text-[10px] text-[#5B586B] mb-1">
                UPI ID (for QR Code)
              </label>
              <input
                type="text"
                maxLength={120}
                value={upiDraft}
                onChange={(e) => setUpiDraft(e.target.value)}
                placeholder="desimuchads@upi"
                className="studio-input w-full px-3 py-2 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-bold uppercase text-[10px] text-[#5B586B] mb-1">
              Business Phone
            </label>
            <input
              type="text"
              maxLength={40}
              value={phoneDraft}
              onChange={(e) => setPhoneDraft(e.target.value)}
              placeholder="+91 98XXXXXX10"
              className="studio-input w-full px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-bold uppercase text-[10px] text-[#5B586B] mb-1">
              Registered Studio Address
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={addrDraft}
              onChange={(e) => setAddrDraft(e.target.value)}
              placeholder="Street, City, State, PIN"
              className="studio-input w-full px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-bold uppercase text-[10px] text-[#5B586B] mb-1">
              Bank Transfer Details
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={bankDraft}
              onChange={(e) => setBankDraft(e.target.value)}
              placeholder="Bank Name · A/C No · IFSC Code"
              className="studio-input w-full px-3 py-2 font-mono"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setBillingSetupOpen(false)}
              className="studio-btn-outline px-4 py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="studio-btn-primary px-5 py-2 disabled:opacity-60"
            >
              {submitting ? 'Saving...' : 'Save Billing Details'}
            </button>
          </div>
        </form>
      </Modal>

      {/* 1-Click Time-to-Invoice Modal */}
      <Modal
        open={timeInvModalOpen}
        onClose={() => setTimeInvModalOpen(false)}
        title="1-Click Time-to-Invoice Generator"
      >
        <div className="space-y-4">
          <p className="text-xs text-[#5B586B]">
            Automatically calculates monthly retainer, billable hour overages from Timesheets,
            pass-through client expenses, and service tax into a draft invoice.
          </p>
          <div>
            <label className="block text-xs font-bold text-[#14121E] mb-1">Select Client</label>
            <select
              value={timeInvClientId}
              onChange={(e) => setTimeInvClientId(e.target.value)}
              className="studio-input w-full px-3 py-2 text-sm font-semibold"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({formatCurrency(c.monthlyRetainer, currency)}/mo · {c.retainerHours}h cap)
                </option>
              ))}
            </select>
          </div>

          {timeToInvoiceDraft && (
            <div className="rounded-xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-[#5B586B]">
                <span>Billable Hours Logged</span>
                <span className="font-mono text-[#14121E]">
                  {timeToInvoiceDraft.billableHours}h
                  {timeToInvoiceDraft.overageHours > 0
                    ? ` (+${timeToInvoiceDraft.overageHours}h overage)`
                    : ''}
                </span>
              </div>
              <div className="space-y-1.5 border-t border-[#14121E]/15 pt-2.5 text-xs">
                {timeToInvoiceDraft.lineSummary.map((line, i) => (
                  <div key={i} className="font-medium text-[#14121E]">
                    • {line}
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-3.5 py-2.5">
                <span className="text-xs font-extrabold text-[#14121E]">
                  Draft Total (incl. {timeToInvoiceDraft.taxRate}% tax on fees)
                </span>
                <span className="font-display text-lg font-extrabold text-[#14121E] tabular-nums">
                  {formatCurrencyExact(timeToInvoiceDraft.totalAmount, currency)}
                </span>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setTimeInvModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || !timeToInvoiceDraft}
              onClick={() => void handleConfirmTimeToInvoice()}
              className="studio-btn-primary px-5 py-2 text-xs disabled:opacity-50"
            >
              {submitting ? 'Generating...' : 'Create Draft Invoice'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
