import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  Flame,
  LineChart as LineChartIcon,
  Lock,
  Mail,
  Plus,
  Printer,
  Receipt,
  Search,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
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
  Expense,
  ExpenseCategory,
  ExpenseStatus,
  Invoice,
  InvoiceStatus,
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
  formatCurrencyExact,
  generateSafeId,
  sanitizeText,
  toCsv,
  type RetainerAlert,
} from '../utils/erpCalculations';
import { Modal } from './Modal';

interface FinanceViewProps {
  ownerId: string;
  agencyName: string;
  currency: CurrencyCode;
  defaultTaxRate: number;
  clients: Client[];
  deals: Deal[];
  invoices: Invoice[];
  expenses: Expense[];
  timeEntries: TimeEntry[];
  hideAgencyMargins?: boolean;
  onCreateInvoice: (inv: Invoice) => Promise<void>;
  onUpdateInvoice: (id: string, patch: Partial<Invoice>) => Promise<void>;
  onDeleteInvoice: (id: string) => Promise<void>;
  onCreateExpense: (exp: Expense) => Promise<void>;
  onUpdateExpense: (id: string, patch: Partial<Expense>) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
  onCreateChangeOrderQuote?: (alert: RetainerAlert) => void;
  onNotify?: (msg: string) => void;
}

const INVOICE_BADGE: Record<InvoiceStatus, string> = {
  draft: 'bg-[#F5F2EB] text-[#5B586B] border-[#14121E]',
  sent: 'bg-[#E0E7FF] text-[#3730A3] border-[#14121E]',
  paid: 'bg-[#CCFBF1] text-[#0F766E] border-[#14121E]',
  overdue: 'bg-[#FFE4E6] text-[#9F1239] border-[#14121E]',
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
  timeEntries,
  hideAgencyMargins = false,
  onCreateInvoice,
  onUpdateInvoice,
  onDeleteInvoice,
  onCreateExpense,
  onUpdateExpense,
  onDeleteExpense,
  onCreateChangeOrderQuote,
  onNotify,
}: FinanceViewProps) {
  const [tab, setTab] = useState<'invoices' | 'expenses' | 'profitability' | 'forecast'>('invoices');
  const [invSearch, setInvSearch] = useState('');
  const [invClientFilter, setInvClientFilter] = useState('all');

  const [invModalOpen, setInvModalOpen] = useState(false);
  const [timeInvModalOpen, setTimeInvModalOpen] = useState(false);
  const [timeInvClientId, setTimeInvClientId] = useState(clients[0]?.id ?? '');
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [invForm, setInvForm] = useState({
    clientId: clients[0]?.id ?? '',
    invoiceNumber: `INV-2026-${1046 + invoices.length}`,
    issueDate: '2026-12-12',
    dueDate: '2026-12-27',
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
    amount: '250',
    date: '2026-12-12',
    billableToClient: false,
    status: 'approved' as ExpenseStatus,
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

  const timeToInvoiceDraft = useMemo(() => {
    const target = clients.find((c) => c.id === timeInvClientId) ?? clients[0];
    if (!target) return null;
    return buildTimeToInvoiceDraft(target, timeEntries, expenses, defaultTaxRate);
  }, [clients, timeInvClientId, timeEntries, expenses, defaultTaxRate]);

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
              { id: 'expenses' as const, label: `Expenses (${expenses.length})` },
              { id: 'profitability' as const, label: 'Client P&L' },
              { id: 'forecast' as const, label: 'Forecast (6-Mo)' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap ${
                  tab === t.id
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'text-[#5B586B] hover:text-[#14121E]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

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
                    return (
                      <tr key={inv.id} className="hover:bg-[#FFFBF4] transition">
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
                          {formatCurrencyExact(inv.totalAmount, currency)}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-md border capitalize ${INVOICE_BADGE[inv.status]}`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewInvoice(inv)}
                              title="Preview & Print PDF"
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
                            {inv.status === 'draft' && (
                              <button
                                type="button"
                                onClick={() => void onDeleteInvoice(inv.id)}
                                aria-label={`Delete draft ${inv.invoiceNumber}`}
                                className="p-1.5 text-[#5B586B] hover:text-[#E11D48]"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* EXPENSES TAB */}
      {tab === 'expenses' && (
        <div className="space-y-4">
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
                        <button
                          type="button"
                          onClick={() => void onDeleteExpense(exp.id)}
                          aria-label={`Delete expense ${exp.vendor}`}
                          className="p-1.5 text-[#5B586B] hover:text-[#E11D48]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={forecastPoints} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#14121E20" vertical={false} />
                  <XAxis
                    dataKey="monthLabel"
                    tick={{ fontSize: 12, fill: '#14121E', fontWeight: 700 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#5B586B', fontFamily: 'JetBrains Mono' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `$${Math.round(Number(v) / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val), currency)}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '2px solid #14121E',
                      boxShadow: '3px 3px 0 #14121E',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                  />
                  <Bar
                    dataKey="retainerMRR"
                    name="Retainer MRR"
                    stackId="rev"
                    fill="#7C3AED"
                    stroke="#14121E"
                    strokeWidth={1.5}
                    maxBarSize={40}
                  />
                  <Bar
                    dataKey="weightedPipeline"
                    name="Weighted Pipeline"
                    stackId="rev"
                    fill="#D7FF40"
                    stroke="#14121E"
                    strokeWidth={1.5}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={40}
                  />
                  {!hideAgencyMargins && (
                    <Line
                      type="monotone"
                      dataKey="netCashflow"
                      name="Net Cashflow"
                      stroke="#0D9488"
                      strokeWidth={3}
                      dot={{ r: 4, fill: '#0D9488', stroke: '#14121E', strokeWidth: 1.5 }}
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

      {/* Editorial Printable Invoice Modal */}
      <Modal
        open={Boolean(previewInvoice)}
        onClose={() => setPreviewInvoice(null)}
        title={`Invoice ${previewInvoice?.invoiceNumber ?? ''}`}
        maxWidthClass="max-w-2xl"
      >
        {previewInvoice && (
          <div className="space-y-5">
            <div className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#14121E] pb-4">
                <div>
                  <div className="inline-block bg-[#D7FF40] border-2 border-[#14121E] px-2.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider text-[#14121E]">
                    Studio Tax Invoice
                  </div>
                  <h2 className="font-display text-2xl font-extrabold text-[#14121E] mt-2">
                    {agencyName}
                  </h2>
                </div>
                <div className="text-right font-mono text-xs space-y-0.5">
                  <div className="text-base font-extrabold text-[#14121E]">
                    {previewInvoice.invoiceNumber}
                  </div>
                  <div className="text-[#5B586B]">Issued: {previewInvoice.issueDate}</div>
                  <div className="font-bold text-[#FF5C35]">Due: {previewInvoice.dueDate}</div>
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#5B586B]">
                  Billed To
                </div>
                <div className="font-display text-lg font-extrabold text-[#14121E]">
                  {previewInvoice.clientName}
                </div>
              </div>

              <div className="rounded-xl border-2 border-[#14121E] overflow-hidden">
                <div className="bg-[#14121E] text-white px-4 py-2 text-[11px] font-bold uppercase tracking-wider">
                  Scope &amp; Deliverables Included
                </div>
                <ul className="divide-y divide-[#14121E]/10 bg-white">
                  {previewInvoice.lineSummary.map((line, i) => (
                    <li key={i} className="px-4 py-2.5 text-sm font-medium text-[#14121E]">
                      {line}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2 text-sm tabular-nums pt-2 border-t-2 border-[#14121E]/15">
                <div className="flex justify-between">
                  <span className="text-[#5B586B]">Monthly Retainer Fee</span>
                  <span className="font-bold text-[#14121E]">
                    {formatCurrencyExact(previewInvoice.retainerFee, currency)}
                  </span>
                </div>
                {previewInvoice.projectFee > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#5B586B]">Project / Creative Fee</span>
                    <span className="font-bold text-[#14121E]">
                      {formatCurrencyExact(previewInvoice.projectFee, currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[#5B586B]">
                    Service Tax ({previewInvoice.taxRate}% on agency fees)
                  </span>
                  <span className="font-bold text-[#14121E]">
                    {formatCurrencyExact(
                      ((previewInvoice.retainerFee + previewInvoice.projectFee) *
                        previewInvoice.taxRate) /
                        100,
                      currency,
                    )}
                  </span>
                </div>
                {previewInvoice.mediaPassThrough > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#5B586B]">Media Spend Pass-Through (0% tax)</span>
                    <span className="font-bold text-[#14121E]">
                      {formatCurrencyExact(previewInvoice.mediaPassThrough, currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-3 border-t-2 border-[#14121E]">
                  <span className="font-display text-base font-extrabold text-[#14121E]">
                    Total Amount Due
                  </span>
                  <span className="font-display text-2xl font-extrabold text-[#7C3AED]">
                    {formatCurrencyExact(previewInvoice.totalAmount, currency)}
                  </span>
                </div>
              </div>

              {previewInvoice.notes && (
                <p className="text-xs text-[#5B586B] italic">{previewInvoice.notes}</p>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="studio-btn-outline px-4 py-2 text-xs"
              >
                Close
              </button>
              <a
                href={buildGmailComposeUrl(
                  clients.find((c) => c.id === previewInvoice.clientId)?.contactEmail ?? '',
                  `Invoice ${previewInvoice.invoiceNumber} — ${agencyName}`,
                  `Hi ${clients.find((c) => c.id === previewInvoice.clientId)?.contactName ?? previewInvoice.clientName},\n\nPlease find attached Invoice ${previewInvoice.invoiceNumber} for ${previewInvoice.clientName}.\n\nAmount Due: ${formatCurrencyExact(previewInvoice.totalAmount, currency)}\nDue Date: ${previewInvoice.dueDate}\n\nIncluded Scope:\n${previewInvoice.lineSummary.map((l) => `- ${l}`).join('\n')}\n\nThank you,\n${agencyName}`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="studio-btn-pop px-4 py-2 text-xs"
              >
                <Mail className="w-4 h-4" />
                Email Invoice (Gmail)
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="studio-btn-primary px-5 py-2 text-xs"
              >
                <Printer className="w-4 h-4" />
                Print / Save PDF
              </button>
            </div>
          </div>
        )}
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
