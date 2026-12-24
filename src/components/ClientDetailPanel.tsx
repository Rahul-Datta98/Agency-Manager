import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  FolderKanban,
  Globe,
  LifeBuoy,
  Mail,
  MapPin,
  Megaphone,
  MessageSquare,
  Phone,
  Plus,
  Receipt,
  Save,
  SlidersHorizontal,
  Tag,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  BillingCycle,
  Campaign,
  ChatterLog,
  Client,
  ClientHealth,
  ClientStatus,
  CurrencyCode,
  Deal,
  DeliverableTask,
  HelpdeskTicket,
  Invoice,
  Quotation,
  TimeEntry,
} from '../types/erp';
import { BLUEPRINT_LIMITS } from '../types/erp';
import { formatCurrency, sanitizeText } from '../utils/erpCalculations';
import {
  computeClient360Metrics,
  computeRetainerAdjustmentPreview,
} from '../utils/odooFeatures';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import type { ChatterRecordContext } from './OdooChatterDrawer';
import { getEffectiveUniqueCode } from '../utils/uniqueIdLookup';
import { startActiveCallSession } from '../utils/callTimerUtils';

interface ClientDetailPanelProps {
  client: Client | null;
  currency: CurrencyCode;
  deals: Deal[];
  quotations: Quotation[];
  campaigns: Campaign[];
  tasks: DeliverableTask[];
  timeEntries: TimeEntry[];
  invoices: Invoice[];
  tickets: HelpdeskTicket[];
  chatterLogs: ChatterLog[];
  onClose: () => void;
  onUpdateClient: (id: string, patch: Partial<Client>) => Promise<void>;
  onDeleteClient: (id: string) => Promise<void>;
  onDeleteDeal?: (id: string) => Promise<void>;
  onDeleteQuotation?: (id: string) => void;
  onDeleteTask?: (id: string) => Promise<void>;
  onDeleteInvoice?: (id: string) => Promise<void>;
  onDeleteTicket?: (id: string) => void;
  onAddClientNote?: (client: Client, noteText: string) => void;
  onDeleteChatterLog?: (id: string) => void;
  onQuickCreateDeal?: (client: Client) => void;
  onQuickCreateInvoice?: (client: Client) => Promise<void>;
  onOpenPortal?: (clientId: string) => void;
  onOpenChatter?: (ctx: ChatterRecordContext) => void;
  onNotify?: (msg: string) => void;
}

type DetailTab = 'profile' | 'retainer' | 'records' | 'notes';

export function ClientDetailPanel({
  client,
  currency,
  deals,
  quotations,
  campaigns,
  tasks,
  timeEntries,
  invoices,
  tickets,
  chatterLogs,
  onClose,
  onUpdateClient,
  onDeleteClient,
  onDeleteDeal,
  onDeleteQuotation,
  onDeleteTask,
  onDeleteInvoice,
  onDeleteTicket,
  onAddClientNote,
  onDeleteChatterLog,
  onQuickCreateDeal,
  onQuickCreateInvoice,
  onOpenPortal,
  onOpenChatter,
  onNotify,
}: ClientDetailPanelProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('profile');
  const [saving, setSaving] = useState(false);

  // Profile fields
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [website, setWebsite] = useState('');
  const [gstin, setGstin] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [accountManager, setAccountManager] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [newTag, setNewTag] = useState('');
  const [notes, setNotes] = useState('');

  // Retainer & Contract adjustment fields
  const [monthlyRetainer, setMonthlyRetainer] = useState('0');
  const [retainerHours, setRetainerHours] = useState('0');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [renewalDate, setRenewalDate] = useState('');
  const [status, setStatus] = useState<ClientStatus>('active');
  const [health, setHealth] = useState<ClientHealth>('healthy');
  const [adjustmentReason, setAdjustmentReason] = useState('');

  // Quick note input
  const [quickNote, setQuickNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!client) return;
    setName(client.name);
    setIndustry(client.industry);
    setContactName(client.contactName);
    setContactEmail(client.contactEmail);
    setContactPhone(client.contactPhone ?? '');
    setWebsite(client.website ?? '');
    setGstin(client.gstin ?? '');
    setBillingAddress(client.billingAddress ?? '');
    setAccountManager(client.accountManager);
    setTags(Array.isArray(client.tags) ? client.tags : []);
    setNotes(client.notes);
    setMonthlyRetainer(String(client.monthlyRetainer));
    setRetainerHours(String(client.retainerHours));
    setBillingCycle(client.billingCycle);
    setRenewalDate(client.renewalDate);
    setStatus(client.status);
    setHealth(client.health);
    setAdjustmentReason('');
    setFormError(null);
  }, [client]);

  useEffect(() => {
    if (!client) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [client, onClose]);

  const metrics = useMemo(() => {
    if (!client) return null;
    return computeClient360Metrics(
      client,
      deals,
      quotations,
      campaigns,
      tasks,
      timeEntries,
      invoices,
      tickets,
    );
  }, [client, deals, quotations, campaigns, tasks, timeEntries, invoices, tickets]);

  const linked = useMemo(() => {
    if (!client) {
      return {
        deals: [] as Deal[],
        quotations: [] as Quotation[],
        campaigns: [] as Campaign[],
        tasks: [] as DeliverableTask[],
        invoices: [] as Invoice[],
        tickets: [] as HelpdeskTicket[],
        logs: [] as ChatterLog[],
      };
    }
    const nameLower = client.name.trim().toLowerCase();
    return {
      deals: deals.filter((d) => d.companyName.trim().toLowerCase() === nameLower),
      quotations: quotations.filter(
        (q) => q.clientId === client.id || q.clientName.trim().toLowerCase() === nameLower,
      ),
      campaigns: campaigns.filter((c) => c.clientId === client.id),
      tasks: tasks.filter((t) => t.clientId === client.id),
      invoices: invoices.filter(
        (inv) => inv.clientId === client.id || inv.clientName.trim().toLowerCase() === nameLower,
      ),
      tickets: tickets.filter((t) => t.clientId === client.id),
      logs: chatterLogs.filter(
        (l) =>
          (l.recordType === 'client' && l.recordId === client.id) ||
          l.recordTitle.toLowerCase().includes(nameLower),
      ),
    };
  }, [client, deals, quotations, campaigns, tasks, invoices, tickets, chatterLogs]);

  const retainerPreview = useMemo(() => {
    if (!client || !metrics) return null;
    return computeRetainerAdjustmentPreview(
      client.monthlyRetainer,
      client.retainerHours,
      Number(monthlyRetainer) || 0,
      Number(retainerHours) || 0,
      metrics.loggedHours,
    );
  }, [client, metrics, monthlyRetainer, retainerHours]);

  if (!client || !metrics || typeof document === 'undefined') return null;

  const initials = client.name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleAddTag = () => {
    const clean = sanitizeText(newTag, 24);
    if (!clean) return;
    if (tags.includes(clean) || tags.length >= 10) return;
    setTags((prev) => [...prev, clean]);
    setNewTag('');
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !industry.trim() || !contactName.trim()) {
      setFormError('Company name, industry, and primary contact name are required.');
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      await onUpdateClient(client.id, {
        name: sanitizeText(name, BLUEPRINT_LIMITS.nameMax),
        industry: sanitizeText(industry, 80),
        contactName: sanitizeText(contactName, 100),
        contactEmail: sanitizeText(contactEmail, BLUEPRINT_LIMITS.emailMax),
        contactPhone: sanitizeText(contactPhone, 40),
        website: sanitizeText(website, 240),
        gstin: sanitizeText(gstin.toUpperCase(), 40),
        billingAddress: sanitizeText(billingAddress, 300),
        tags: tags.slice(0, 10),
        accountManager: sanitizeText(accountManager, 100) || 'Unassigned',
        notes: sanitizeText(notes, BLUEPRINT_LIMITS.notesMax),
      });
      onNotify?.(`Updated full profile & billing details for ${name.trim()}.`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRetainerAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextRetainerNum = Number(monthlyRetainer);
    const nextHoursNum = Number(retainerHours);
    if (!Number.isFinite(nextRetainerNum) || nextRetainerNum < 0) {
      setFormError('Retainer amount must be a valid non-negative number.');
      return;
    }
    if (!Number.isFinite(nextHoursNum) || nextHoursNum < 0) {
      setFormError('Included hours must be a valid non-negative number.');
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      await onUpdateClient(client.id, {
        monthlyRetainer: nextRetainerNum,
        retainerHours: nextHoursNum,
        billingCycle,
        renewalDate: sanitizeText(renewalDate, 20),
        status,
        health,
      });
      if (adjustmentReason.trim() && onAddClientNote) {
        onAddClientNote(
          client,
          `Retainer adjusted to ${formatCurrency(nextRetainerNum, currency)}/mo (${nextHoursNum}h, ${status}) — ${adjustmentReason.trim()}`,
        );
        setAdjustmentReason('');
      }
      onNotify?.(`Retainer & contract adjustments saved for ${client.name}.`);
    } finally {
      setSaving(false);
    }
  };

  const applyPresetAdjustment = (pctDelta: number) => {
    const base = client.monthlyRetainer || 25000;
    const adjusted = Math.max(0, Math.round((base * (1 + pctDelta / 100)) / 500) * 500);
    setMonthlyRetainer(String(adjusted));
    if (pctDelta > 0) setHealth('expansion');
  };

  const handleAddQuickNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickNote.trim() || !onAddClientNote) return;
    onAddClientNote(client, quickNote.trim());
    setQuickNote('');
  };

  const cleanWebsiteHref =
    website.trim() && /^https?:\/\//i.test(website.trim())
      ? website.trim()
      : website.trim()
        ? `https://${website.trim()}`
        : '';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Client 360 Workspace — ${client.name}`}
      data-testid="client-360-panel"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[65] flex justify-end bg-[#14121E]/65 backdrop-blur-xs"
    >
      <div className="flex h-full w-full max-w-5xl flex-col border-l-2 border-[#14121E] bg-[#FFFDF8] shadow-[-10px_0_0_#14121E] overflow-hidden">
        {/* Top Partner Header (Odoo res.partner style) */}
        <div className="border-b-2 border-[#14121E] bg-white px-5 py-4 space-y-3.5 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <button
                type="button"
                onClick={onClose}
                aria-label="Back to CRM"
                className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-2.5 py-2 text-xs font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Back</span>
              </button>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-[#14121E] bg-[#7C3AED] font-display text-lg font-extrabold text-white shadow-[3px_3px_0_#D7FF40] shrink-0">
                {initials || 'CL'}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-[#14121E] bg-[#D7FF40] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#14121E]">
                    {getEffectiveUniqueCode('CL', client)}
                  </span>
                  <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#14121E] truncate">
                    {client.name}
                  </h2>
                  <span className="rounded-md border border-[#14121E] bg-[#F5F2EB] px-2 py-0.5 text-[11px] font-extrabold capitalize text-[#14121E]">
                    {client.status}
                  </span>
                  <span
                    className={`rounded-md border border-[#14121E] px-2 py-0.5 text-[11px] font-extrabold ${
                      client.health === 'at_risk'
                        ? 'bg-rose-500 text-white'
                        : client.health === 'expansion'
                          ? 'bg-[#7C3AED] text-white'
                          : 'bg-[#D7FF40] text-[#14121E]'
                    }`}
                  >
                    {client.health === 'at_risk'
                      ? 'At Risk'
                      : client.health === 'expansion'
                        ? 'Expansion'
                        : 'Healthy'}
                  </span>
                </div>
                <p className="text-xs font-medium text-[#5B586B] mt-0.5 truncate">
                  {client.industry} · Lead: {client.accountManager} · Retainer{' '}
                  <strong className="font-mono text-[#14121E]">
                    {formatCurrency(client.monthlyRetainer, currency)}/{client.billingCycle}
                  </strong>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Client 360 panel"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#14121E] bg-white text-[#14121E] hover:bg-[#D7FF40] transition shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Quick Actions Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t-2 border-dashed border-[#14121E]/15">
            <div className="flex flex-wrap items-center gap-1.5">
              {onQuickCreateDeal && (
                <button
                  type="button"
                  onClick={() => onQuickCreateDeal(client)}
                  className="studio-btn-outline px-2.5 py-1.5 text-[11px]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Deal
                </button>
              )}
              {onQuickCreateInvoice && (
                <button
                  type="button"
                  onClick={() => void onQuickCreateInvoice(client)}
                  className="studio-btn-pop px-2.5 py-1.5 text-[11px]"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  Generate Retainer Invoice
                </button>
              )}
              {onOpenChatter && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenChatter({
                      recordType: 'client',
                      recordId: client.id,
                      title: client.name,
                      subtitle: `${client.industry} · ${client.contactName}`,
                      statusLabel: client.status,
                      fields: [
                        { label: 'Contact', value: `${client.contactName} (${client.contactEmail || '—'})` },
                        { label: 'Phone', value: client.contactPhone || '—' },
                        { label: 'Monthly Retainer', value: formatCurrency(client.monthlyRetainer, currency) },
                        { label: 'Retainer Hours', value: `${client.retainerHours}h / mo` },
                        { label: 'GSTIN', value: client.gstin || '—' },
                        { label: 'Renewal', value: client.renewalDate || '—' },
                      ],
                      notes: client.notes,
                    })
                  }
                  className="studio-btn-outline px-2.5 py-1.5 text-[11px]"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Chatter
                </button>
              )}
              {onOpenPortal && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenPortal(client.id);
                    onClose();
                  }}
                  className="studio-btn-outline px-2.5 py-1.5 text-[11px]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Client Portal
                </button>
              )}
            </div>

            <ConfirmDeleteButton
              ariaLabel={`Delete client ${client.name}`}
              label="Delete Client"
              confirmLabel="Delete Account?"
              onConfirm={async () => {
                await onDeleteClient(client.id);
                onClose();
              }}
            />
          </div>

          {/* Odoo Smart Stat Buttons Row */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('records')}
              className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-2.5 py-2 text-left hover:bg-[#D7FF40]/40 transition"
            >
              <div className="flex items-center justify-between text-[10px] font-extrabold uppercase text-[#5B586B]">
                <span>Deals</span>
                <Briefcase className="w-3.5 h-3.5 text-[#7C3AED]" />
              </div>
              <div className="mt-0.5 font-mono text-sm font-extrabold text-[#14121E] tabular-nums">
                {metrics.dealsCount}
              </div>
              <div className="text-[10px] font-bold text-[#5B586B] truncate tabular-nums">
                {formatCurrency(metrics.openDealsValue, currency)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('records')}
              className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-2.5 py-2 text-left hover:bg-[#D7FF40]/40 transition"
            >
              <div className="flex items-center justify-between text-[10px] font-extrabold uppercase text-[#5B586B]">
                <span>Quotes</span>
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#0D9488]" />
              </div>
              <div className="mt-0.5 font-mono text-sm font-extrabold text-[#14121E] tabular-nums">
                {metrics.quotationsCount}
              </div>
              <div className="text-[10px] font-bold text-[#5B586B] truncate tabular-nums">
                {formatCurrency(metrics.confirmedQuotesTotal, currency)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('records')}
              className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-2.5 py-2 text-left hover:bg-[#D7FF40]/40 transition"
            >
              <div className="flex items-center justify-between text-[10px] font-extrabold uppercase text-[#5B586B]">
                <span>Campaigns</span>
                <Megaphone className="w-3.5 h-3.5 text-[#FF5C35]" />
              </div>
              <div className="mt-0.5 font-mono text-sm font-extrabold text-[#14121E] tabular-nums">
                {metrics.campaignsCount}
              </div>
              <div className="text-[10px] font-bold text-[#5B586B] truncate tabular-nums">
                Spend {formatCurrency(metrics.totalAdSpend, currency)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('records')}
              className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-2.5 py-2 text-left hover:bg-[#D7FF40]/40 transition"
            >
              <div className="flex items-center justify-between text-[10px] font-extrabold uppercase text-[#5B586B]">
                <span>Tasks</span>
                <FolderKanban className="w-3.5 h-3.5 text-[#2563EB]" />
              </div>
              <div className="mt-0.5 font-mono text-sm font-extrabold text-[#14121E] tabular-nums">
                {metrics.openTasksCount} / {metrics.tasksCount}
              </div>
              <div className="text-[10px] font-bold text-[#5B586B]">Open / Total</div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('retainer')}
              className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-2.5 py-2 text-left hover:bg-[#D7FF40]/40 transition"
            >
              <div className="flex items-center justify-between text-[10px] font-extrabold uppercase text-[#5B586B]">
                <span>Burn %</span>
                <Clock className="w-3.5 h-3.5 text-[#D97706]" />
              </div>
              <div
                className={`mt-0.5 font-mono text-sm font-extrabold tabular-nums ${
                  metrics.retainerBurnPct >= 85 ? 'text-[#E11D48]' : 'text-[#14121E]'
                }`}
              >
                {metrics.retainerBurnPct}%
              </div>
              <div className="text-[10px] font-bold text-[#5B586B] tabular-nums">
                {metrics.loggedHours}h / {client.retainerHours}h
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('records')}
              className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-2.5 py-2 text-left hover:bg-[#D7FF40]/40 transition"
            >
              <div className="flex items-center justify-between text-[10px] font-extrabold uppercase text-[#5B586B]">
                <span>Due / SLA</span>
                <Receipt className="w-3.5 h-3.5 text-[#059669]" />
              </div>
              <div className="mt-0.5 font-mono text-sm font-extrabold text-[#14121E] tabular-nums truncate">
                {formatCurrency(metrics.outstandingDue, currency)}
              </div>
              <div className="text-[10px] font-bold text-[#5B586B]">
                {metrics.openTicketsCount} open tickets
              </div>
            </button>
          </div>

          {/* Panel Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'profile', label: 'Profile & Billing Details', icon: Building2 },
                { id: 'retainer', label: 'Retainer & Contract Adjuster', icon: SlidersHorizontal },
                { id: 'records', label: 'Linked Records & Ledger', icon: Receipt },
                { id: 'notes', label: `Notes & Activity (${linked.logs.length})`, icon: MessageSquare },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition ${
                    activeTab === t.id
                      ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                      : 'border-transparent bg-[#F5F2EB] text-[#14121E] hover:border-[#14121E]/30'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Panel Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {formError && (
            <div
              role="alert"
              className="rounded-xl border-2 border-rose-500 bg-rose-50 p-3 text-xs font-bold text-rose-800"
            >
              {formError}
            </div>
          )}

          {/* TAB 1: Profile & Billing Details */}
          {activeTab === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#14121E] mb-1">
                    Brand / Company Name *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="studio-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14121E] mb-1">Industry *</label>
                  <input
                    type="text"
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    className="studio-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#14121E] mb-1">
                    Primary Contact *
                  </label>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="studio-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14121E] mb-1">
                    Contact Email
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="founder@brand.in"
                      className="studio-input"
                    />
                    {contactEmail && (
                      <a
                        href={`mailto:${contactEmail}`}
                        title="Send email"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] text-[#14121E] hover:bg-[#D7FF40] shrink-0"
                      >
                        <Mail className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14121E] mb-1">
                    Phone / WhatsApp
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="tel"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="studio-input"
                    />
                    {contactPhone && (
                      <a
                        href={`tel:${contactPhone.replace(/[^+\d]/g, '')}`}
                        title="Call client"
                        data-call-business={name}
                        data-call-contact={contactName}
                        data-call-client-id={client.id}
                        onClick={() =>
                          startActiveCallSession({
                            businessName: name || client.name,
                            contactName: contactName || client.contactName,
                            phone: contactPhone,
                            clientId: client.id,
                            source: 'client_detail',
                          })
                        }
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] text-[#14121E] hover:bg-[#D7FF40] shrink-0"
                      >
                        <Phone className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#14121E] mb-1">Website</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      placeholder="https://brand.in"
                      className="studio-input"
                    />
                    {cleanWebsiteHref && (
                      <a
                        href={cleanWebsiteHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Visit website"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] text-[#14121E] hover:bg-[#D7FF40] shrink-0"
                      >
                        <Globe className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14121E] mb-1">
                    GSTIN / Tax ID
                  </label>
                  <input
                    type="text"
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value)}
                    placeholder="27ABCDE1234F1Z5"
                    className="studio-input font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14121E] mb-1">
                    Account Manager
                  </label>
                  <input
                    type="text"
                    value={accountManager}
                    onChange={(e) => setAccountManager(e.target.value)}
                    placeholder="Account Lead Name"
                    className="studio-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#14121E] mb-1 inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#7C3AED]" />
                  Billing Address
                </label>
                <input
                  type="text"
                  value={billingAddress}
                  onChange={(e) => setBillingAddress(e.target.value)}
                  placeholder="Office / Registered GST billing address, City, State, PIN"
                  className="studio-input"
                />
              </div>

              {/* Client Tags */}
              <div>
                <label className="block text-xs font-bold text-[#14121E] mb-1.5 inline-flex items-center gap-1">
                  <Tag className="w-3.5 h-3.5 text-[#7C3AED]" />
                  Client Tags (max 10)
                </label>
                <div className="flex flex-wrap items-center gap-1.5 mb-2">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-0.5 text-xs font-extrabold text-[#14121E]"
                    >
                      {tag}
                      <button
                        type="button"
                        aria-label={`Remove tag ${tag}`}
                        onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                        className="hover:text-rose-700"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                  {tags.length === 0 && (
                    <span className="text-xs text-[#5B586B]">No tags yet — add tags like VIP, D2C, Reels, Performance.</span>
                  )}
                </div>
                <div className="flex items-center gap-2 max-w-sm">
                  <input
                    type="text"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTag();
                      }
                    }}
                    placeholder="Add tag (e.g. VIP, D2C)..."
                    className="studio-input !py-1.5 !text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddTag}
                    className="studio-btn-outline px-3 py-1.5 text-xs shrink-0"
                  >
                    + Tag
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#14121E] mb-1">
                  Account Strategy &amp; Onboarding Notes
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="studio-input"
                  placeholder="Brand guidelines, KPIs, preferred approval workflow..."
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="submit" disabled={saving} className="studio-btn-primary px-5 py-2.5 text-xs">
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save Client Profile'}
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: Retainer & Contract Adjuster */}
          {activeTab === 'retainer' && retainerPreview && (
            <form onSubmit={handleSaveRetainerAdjustment} className="space-y-5">
              {/* Quick Retainer Presets */}
              <div className="studio-card-sm p-4 bg-[#F5F2EB] space-y-2.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#5B586B]">
                  Quick Retainer Adjustment Presets
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => applyPresetAdjustment(-10)}
                    className="studio-btn-outline px-3 py-1.5 text-xs"
                  >
                    -10% Discount
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPresetAdjustment(10)}
                    className="studio-btn-pop px-3 py-1.5 text-xs"
                  >
                    +10% Renewal Hike
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPresetAdjustment(25)}
                    className="studio-btn-pop px-3 py-1.5 text-xs"
                  >
                    +25% Scope Expansion
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStatus('paused');
                      setHealth('at_risk');
                    }}
                    className="studio-btn-outline px-3 py-1.5 text-xs text-rose-700"
                  >
                    Mark Paused
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStatus('active');
                      setHealth('healthy');
                    }}
                    className="studio-btn-outline px-3 py-1.5 text-xs text-emerald-700"
                  >
                    Reactivate Healthy
                  </button>
                </div>
              </div>

              {/* Editable Contract Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#14121E] mb-1">
                    Monthly Retainer ({currency}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={monthlyRetainer}
                    onChange={(e) => setMonthlyRetainer(e.target.value)}
                    className="studio-input font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14121E] mb-1">
                    Monthly Hours Cap *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={retainerHours}
                    onChange={(e) => setRetainerHours(e.target.value)}
                    className="studio-input font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14121E] mb-1">Billing Cycle</label>
                  <select
                    value={billingCycle}
                    onChange={(e) => setBillingCycle(e.target.value as BillingCycle)}
                    className="studio-input"
                  >
                    <option value="monthly">Monthly Subscription</option>
                    <option value="quarterly">Quarterly Subscription</option>
                    <option value="project">One-Time Project</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#14121E] mb-1">
                    Account Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ClientStatus)}
                    className="studio-input"
                  >
                    <option value="active">Active</option>
                    <option value="onboarding">Onboarding</option>
                    <option value="paused">Paused</option>
                    <option value="churned">Churned</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14121E] mb-1">
                    Account Health
                  </label>
                  <select
                    value={health}
                    onChange={(e) => setHealth(e.target.value as ClientHealth)}
                    className="studio-input"
                  >
                    <option value="healthy">Healthy</option>
                    <option value="expansion">Expansion Ready</option>
                    <option value="at_risk">At Risk</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14121E] mb-1">
                    Contract Renewal Date
                  </label>
                  <input
                    type="date"
                    value={renewalDate}
                    onChange={(e) => setRenewalDate(e.target.value)}
                    className="studio-input font-mono"
                  />
                </div>
              </div>

              {/* Live Impact Calculator Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border-2 border-[#14121E] bg-white p-3">
                  <div className="text-[11px] font-bold uppercase text-[#5B586B]">Monthly Change</div>
                  <div
                    className={`mt-1 font-mono text-base font-extrabold tabular-nums ${
                      retainerPreview.retainerDelta > 0
                        ? 'text-emerald-700'
                        : retainerPreview.retainerDelta < 0
                          ? 'text-rose-600'
                          : 'text-[#14121E]'
                    }`}
                  >
                    {retainerPreview.retainerDelta >= 0 ? '+' : ''}
                    {formatCurrency(retainerPreview.retainerDelta, currency)}
                  </div>
                  <div className="text-[11px] font-bold text-[#5B586B]">
                    {retainerPreview.retainerDeltaPct >= 0 ? '+' : ''}
                    {retainerPreview.retainerDeltaPct}% vs current
                  </div>
                </div>

                <div className="rounded-xl border-2 border-[#14121E] bg-white p-3">
                  <div className="text-[11px] font-bold uppercase text-[#5B586B]">Annual Value (ACV)</div>
                  <div className="mt-1 font-mono text-base font-extrabold text-[#14121E] tabular-nums">
                    {formatCurrency(retainerPreview.annualContractValue, currency)}
                  </div>
                  <div className="text-[11px] font-bold text-[#5B586B]">12-month run rate</div>
                </div>

                <div className="rounded-xl border-2 border-[#14121E] bg-white p-3">
                  <div className="text-[11px] font-bold uppercase text-[#5B586B]">Effective Rate</div>
                  <div className="mt-1 font-mono text-base font-extrabold text-[#7C3AED] tabular-nums">
                    {formatCurrency(retainerPreview.effectiveHourlyRate, currency)}/hr
                  </div>
                  <div className="text-[11px] font-bold text-[#5B586B]">
                    Hours delta: {retainerPreview.hoursDelta >= 0 ? '+' : ''}
                    {retainerPreview.hoursDelta}h
                  </div>
                </div>

                <div className="rounded-xl border-2 border-[#14121E] bg-white p-3">
                  <div className="text-[11px] font-bold uppercase text-[#5B586B]">Projected Burn</div>
                  <div
                    className={`mt-1 font-mono text-base font-extrabold tabular-nums ${
                      retainerPreview.projectedBurnPct >= 85 ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {retainerPreview.projectedBurnPct}%
                  </div>
                  <div className="text-[11px] font-bold text-[#5B586B]">
                    Based on {metrics.loggedHours}h logged
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#14121E] mb-1">
                  Adjustment Reason (optional — logged to Chatter)
                </label>
                <input
                  type="text"
                  value={adjustmentReason}
                  onChange={(e) => setAdjustmentReason(e.target.value)}
                  placeholder="e.g., Added 8 monthly Reels + Meta Ads scaling"
                  className="studio-input"
                />
              </div>

              <div className="flex justify-end">
                <button type="submit" disabled={saving} className="studio-btn-primary px-5 py-2.5 text-xs">
                  <TrendingUp className="w-4 h-4" />
                  {saving ? 'Applying...' : 'Apply Retainer Adjustment'}
                </button>
              </div>
            </form>
          )}

          {/* TAB 3: Linked Records & Partner Ledger */}
          {activeTab === 'records' && (
            <div className="space-y-5">
              {/* Odoo Partner Ledger Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border-2 border-[#14121E] bg-white p-3.5">
                  <div className="text-[11px] font-extrabold uppercase text-[#5B586B]">
                    Total Invoiced
                  </div>
                  <div className="mt-1 font-mono text-lg font-extrabold text-[#14121E] tabular-nums">
                    {formatCurrency(metrics.totalInvoiced, currency)}
                  </div>
                </div>
                <div className="rounded-xl border-2 border-[#14121E] bg-[#ECFDF5] p-3.5">
                  <div className="text-[11px] font-extrabold uppercase text-[#065F46]">
                    Total Collected (Paid)
                  </div>
                  <div className="mt-1 font-mono text-lg font-extrabold text-[#065F46] tabular-nums">
                    {formatCurrency(metrics.totalPaid, currency)}
                  </div>
                </div>
                <div className="rounded-xl border-2 border-[#14121E] bg-[#FEF3C7] p-3.5">
                  <div className="text-[11px] font-extrabold uppercase text-[#92400E]">
                    Outstanding Balance
                  </div>
                  <div className="mt-1 font-mono text-lg font-extrabold text-[#92400E] tabular-nums">
                    {formatCurrency(metrics.outstandingDue, currency)}
                  </div>
                </div>
              </div>

              {/* Invoices */}
              <div className="studio-card-sm p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-extrabold text-[#14121E] inline-flex items-center gap-1.5">
                    <Receipt className="w-4 h-4 text-[#059669]" />
                    Invoices ({linked.invoices.length})
                  </h3>
                </div>
                {linked.invoices.length === 0 ? (
                  <p className="text-xs text-[#5B586B]">No invoices issued for this client yet.</p>
                ) : (
                  <div className="divide-y divide-[#14121E]/10">
                    {linked.invoices.map((inv) => (
                      <div key={inv.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-mono font-bold text-[#14121E]">{inv.invoiceNumber}</span>
                          <span className="ml-2 text-[#5B586B]">Due {inv.dueDate}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded border border-[#14121E] bg-[#F5F2EB] px-1.5 py-0.5 text-[10px] font-bold uppercase">
                            {inv.status}
                          </span>
                          <span className="font-mono font-extrabold tabular-nums">
                            {formatCurrency(inv.totalAmount, currency)}
                          </span>
                          {onDeleteInvoice && (
                            <ConfirmDeleteButton
                              size="xs"
                              ariaLabel={`Delete invoice ${inv.invoiceNumber}`}
                              onConfirm={() => onDeleteInvoice(inv.id)}
                            />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Deals & Quotations Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="studio-card-sm p-4 space-y-2">
                  <h3 className="font-display text-sm font-extrabold text-[#14121E] inline-flex items-center gap-1.5">
                    <Briefcase className="w-4 h-4 text-[#7C3AED]" />
                    CRM Deals ({linked.deals.length})
                  </h3>
                  {linked.deals.length === 0 ? (
                    <p className="text-xs text-[#5B586B]">No linked CRM opportunities.</p>
                  ) : (
                    <div className="divide-y divide-[#14121E]/10">
                      {linked.deals.map((d) => (
                        <div key={d.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-bold text-[#14121E] truncate">{d.title}</p>
                            <p className="text-[11px] text-[#5B586B] capitalize">
                              {d.stage} · {d.probability}%
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono font-bold tabular-nums">
                              {formatCurrency(d.value, currency)}
                            </span>
                            {onDeleteDeal && (
                              <ConfirmDeleteButton
                                size="xs"
                                ariaLabel={`Delete deal ${d.title}`}
                                onConfirm={() => onDeleteDeal(d.id)}
                              />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="studio-card-sm p-4 space-y-2">
                  <h3 className="font-display text-sm font-extrabold text-[#14121E] inline-flex items-center gap-1.5">
                    <FileSpreadsheet className="w-4 h-4 text-[#0D9488]" />
                    Sales Quotations ({linked.quotations.length})
                  </h3>
                  {linked.quotations.length === 0 ? (
                    <p className="text-xs text-[#5B586B]">No quotations sent to this client.</p>
                  ) : (
                    <div className="divide-y divide-[#14121E]/10">
                      {linked.quotations.map((q) => (
                        <div key={q.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-bold text-[#14121E] truncate">
                              {q.quoteNumber} · {q.title}
                            </p>
                            <p className="text-[11px] text-[#5B586B] capitalize">{q.status}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono font-bold tabular-nums">
                              {formatCurrency(q.totalAmount, currency)}
                            </span>
                            {onDeleteQuotation && (
                              <ConfirmDeleteButton
                                size="xs"
                                ariaLabel={`Delete quotation ${q.quoteNumber}`}
                                onConfirm={() => onDeleteQuotation(q.id)}
                              />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Deliverables & Helpdesk Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="studio-card-sm p-4 space-y-2">
                  <h3 className="font-display text-sm font-extrabold text-[#14121E] inline-flex items-center gap-1.5">
                    <FolderKanban className="w-4 h-4 text-[#2563EB]" />
                    Deliverables ({linked.tasks.length})
                  </h3>
                  {linked.tasks.length === 0 ? (
                    <p className="text-xs text-[#5B586B]">No deliverables assigned.</p>
                  ) : (
                    <div className="divide-y divide-[#14121E]/10">
                      {linked.tasks.map((t) => (
                        <div key={t.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-bold text-[#14121E] truncate">{t.title}</p>
                            <p className="text-[11px] text-[#5B586B] capitalize">
                              {t.status.replace('_', ' ')} · Due {t.dueDate}
                            </p>
                          </div>
                          {onDeleteTask && (
                            <ConfirmDeleteButton
                              size="xs"
                              ariaLabel={`Delete task ${t.title}`}
                              onConfirm={() => onDeleteTask(t.id)}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="studio-card-sm p-4 space-y-2">
                  <h3 className="font-display text-sm font-extrabold text-[#14121E] inline-flex items-center gap-1.5">
                    <LifeBuoy className="w-4 h-4 text-[#FF5C35]" />
                    Helpdesk Tickets ({linked.tickets.length})
                  </h3>
                  {linked.tickets.length === 0 ? (
                    <p className="text-xs text-[#5B586B]">No support tickets logged.</p>
                  ) : (
                    <div className="divide-y divide-[#14121E]/10">
                      {linked.tickets.map((tk) => (
                        <div key={tk.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-bold text-[#14121E] truncate">
                              {tk.ticketNumber} · {tk.subject}
                            </p>
                            <p className="text-[11px] text-[#5B586B] capitalize">
                              {tk.stage.replace('_', ' ')} · {tk.priority}
                            </p>
                          </div>
                          {onDeleteTicket && (
                            <ConfirmDeleteButton
                              size="xs"
                              ariaLabel={`Delete ticket ${tk.ticketNumber}`}
                              onConfirm={() => onDeleteTicket(tk.id)}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Client Chatter & Notes */}
          {activeTab === 'notes' && (
            <div className="space-y-4">
              {onAddClientNote && (
                <form onSubmit={handleAddQuickNote} className="studio-card-sm p-4 space-y-2.5 bg-white">
                  <label className="block text-xs font-extrabold text-[#14121E]">
                    Log Client Note / Call Summary (Synced Live)
                  </label>
                  <textarea
                    rows={2}
                    value={quickNote}
                    onChange={(e) => setQuickNote(e.target.value)}
                    placeholder="Write meeting notes, client preferences, or follow-up decisions..."
                    className="studio-input"
                  />
                  <div className="flex justify-end">
                    <button type="submit" className="studio-btn-primary px-4 py-1.5 text-xs">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Save Note to Chatter
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-2.5">
                {linked.logs.length === 0 ? (
                  <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-white p-6 text-center text-xs text-[#5B586B]">
                    No chatter logs for {client.name} yet.
                  </div>
                ) : (
                  linked.logs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-xl border-2 border-[#14121E] bg-white p-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-extrabold text-[#14121E]">{log.author}</span>
                          <span className="rounded border border-[#14121E] bg-[#F5F2EB] px-1.5 py-0.5 text-[10px] font-bold uppercase">
                            {log.logType}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#14121E] leading-relaxed">{log.message}</p>
                      </div>
                      {onDeleteChatterLog && (
                        <ConfirmDeleteButton
                          size="xs"
                          ariaLabel="Delete chatter log"
                          onConfirm={() => onDeleteChatterLog(log.id)}
                        />
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
