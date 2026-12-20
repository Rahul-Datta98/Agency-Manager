import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Eye,
  FilePlus2,
  FileSignature,
  GripVertical,
  Kanban,
  List,
  MessageCircle,
  MessageSquare,
  Package,
  Pencil,
  Plus,
  Printer,
  Receipt,
  Search,
  Send,
} from 'lucide-react';
import { Modal } from './Modal';
import { QuoteESignModal } from './QuoteESignModal';
import { parseQuoteESignFromNote } from '../utils/crmEnterpriseSuite';
import type { ChatterRecordContext } from './OdooChatterDrawer';
import type {
  Client,
  CurrencyCode,
  Quotation,
  QuotationStatus,
  ServiceCatalogItem,
} from '../types/erp';
import { QUOTATION_STATUSES } from '../types/erp';
import {
  computeQuotationTotal,
  formatCurrency,
  formatCurrencyExact,
  generateSafeId,
  sanitizeText,
} from '../utils/erpCalculations';
import { loadServiceCatalog, saveServiceCatalog } from '../utils/odooFeatures';
import { buildQuotationWhatsAppUrl } from '../utils/invoiceUtils';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';

interface SalesQuotationsViewProps {
  agencyName: string;
  upiId?: string;
  quotations: Quotation[];
  clients: Client[];
  currency: CurrencyCode;
  defaultTaxRate: number;
  onAddQuotation: (input: Omit<Quotation, 'id' | 'ownerId'>) => void;
  onUpdateQuotation: (id: string, patch: Partial<Omit<Quotation, 'id' | 'ownerId'>>) => void;
  onUpdateQuotationStatus: (id: string, status: QuotationStatus) => void;
  onDeleteQuotation: (id: string) => void;
  onCreateInvoiceFromQuotation: (quote: Quotation) => void;
  onOpenChatter: (ctx: ChatterRecordContext) => void;
}

const STATUS_STYLE: Record<QuotationStatus, string> = {
  draft: 'bg-white text-[#14121E]',
  sent: 'bg-[#FDE047] text-[#14121E]',
  confirmed: 'bg-[var(--studio-pop)] text-[#14121E]',
  invoiced: 'bg-[var(--studio-accent)] text-[var(--studio-accent-fg)]',
  cancelled: 'bg-rose-500 text-white',
};

export const SalesQuotationsView: React.FC<SalesQuotationsViewProps> = ({
  agencyName,
  upiId,
  quotations,
  clients,
  currency,
  defaultTaxRate,
  onAddQuotation,
  onUpdateQuotation,
  onUpdateQuotationStatus,
  onDeleteQuotation,
  onCreateInvoiceFromQuotation,
  onOpenChatter,
}) => {
  const [salesTab, setSalesTab] = useState<'quotations' | 'catalog'>('quotations');
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | QuotationStatus>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingQuote, setEditingQuote] = useState<Quotation | null>(null);
  const [previewQuote, setPreviewQuote] = useState<Quotation | null>(null);
  const [esignQuote, setEsignQuote] = useState<Quotation | null>(null);
  const [dragQuoteId, setDragQuoteId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<QuotationStatus | null>(null);

  // Odoo Products & Services Rate Card state
  const [catalog, setCatalog] = useState<ServiceCatalogItem[]>(() => loadServiceCatalog());
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);
  const [editingSvc, setEditingSvc] = useState<ServiceCatalogItem | null>(null);
  const [svcSku, setSvcSku] = useState('');
  const [svcName, setSvcName] = useState('');
  const [svcCat, setSvcCat] = useState<ServiceCatalogItem['category']>('Retainer');
  const [svcUnit, setSvcUnit] = useState<ServiceCatalogItem['billingUnit']>('per month');
  const [svcPrice, setSvcPrice] = useState('35000');
  const [svcTax, setSvcTax] = useState(String(defaultTaxRate));
  const [svcHours, setSvcHours] = useState('30');
  const [svcDesc, setSvcDesc] = useState('');

  // Modal state
  const [selectedClientId, setSelectedClientId] = useState('');
  const [prospectName, setProspectName] = useState('');
  const [title, setTitle] = useState('');
  const [validUntil, setValidUntil] = useState('2027-01-31');
  const [retainerAmount, setRetainerAmount] = useState('45000');
  const [setupFee, setSetupFee] = useState('10000');
  const [discountPct, setDiscountPct] = useState('0');
  const [taxRate, setTaxRate] = useState(String(defaultTaxRate));
  const [lineItemsText, setLineItemsText] = useState(
    'Monthly Growth Retainer\nOnboarding & Attribution Setup',
  );
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const persistCatalog = (next: ServiceCatalogItem[]) => {
    setCatalog(next);
    saveServiceCatalog(next);
  };

  const openNewCatalogItem = () => {
    setEditingSvc(null);
    setSvcSku(`DM-SVC-${String(catalog.length + 1).padStart(2, '0')}`);
    setSvcName('');
    setSvcCat('Retainer');
    setSvcUnit('per month');
    setSvcPrice('35000');
    setSvcTax(String(defaultTaxRate));
    setSvcHours('30');
    setSvcDesc('');
    setCatalogModalOpen(true);
  };

  const openEditCatalogItem = (item: ServiceCatalogItem) => {
    setEditingSvc(item);
    setSvcSku(item.sku);
    setSvcName(item.name);
    setSvcCat(item.category);
    setSvcUnit(item.billingUnit);
    setSvcPrice(String(item.unitPrice));
    setSvcTax(String(item.taxRate));
    setSvcHours(String(item.defaultHours));
    setSvcDesc(item.description);
    setCatalogModalOpen(true);
  };

  const handleSaveCatalogItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!svcName.trim()) return;
    const item: ServiceCatalogItem = {
      id: editingSvc?.id ?? generateSafeId('svc'),
      sku: sanitizeText(svcSku || 'DM-SVC', 24).toUpperCase(),
      name: sanitizeText(svcName, 120),
      category: svcCat,
      billingUnit: svcUnit,
      unitPrice: Math.max(0, Number(svcPrice) || 0),
      taxRate: Math.max(0, Math.min(50, Number(svcTax) || defaultTaxRate)),
      defaultHours: Math.max(0, Number(svcHours) || 0),
      description: sanitizeText(svcDesc, 300),
    };
    const next = editingSvc
      ? catalog.map((c) => (c.id === editingSvc.id ? item : c))
      : [item, ...catalog];
    persistCatalog(next);
    setCatalogModalOpen(false);
  };

  const handleDeleteCatalogItem = (id: string) => {
    persistCatalog(catalog.filter((c) => c.id !== id));
  };

  const openQuoteFromService = (item: ServiceCatalogItem) => {
    setEditingQuote(null);
    setSelectedClientId(clients[0]?.id ?? '');
    setProspectName('');
    setTitle(item.name);
    setValidUntil('2027-01-31');
    setRetainerAmount(item.billingUnit === 'per month' ? String(item.unitPrice) : '0');
    setSetupFee(item.billingUnit === 'per month' ? '0' : String(item.unitPrice));
    setDiscountPct('0');
    setTaxRate(String(item.taxRate));
    setLineItemsText(`${item.name} (${item.sku}) — ${item.description || item.billingUnit}`);
    setNotes(`Prepared from Desi Muchads Service Catalog (${item.sku}).`);
    setError('');
    setSalesTab('quotations');
    setShowModal(true);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotations.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.quoteNumber.toLowerCase().includes(q) ||
        item.clientName.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q)
      );
    });
  }, [quotations, search, statusFilter]);

  const metrics = useMemo(() => {
    const openQuotes = quotations.filter((q) => q.status === 'draft' || q.status === 'sent');
    const confirmedOrders = quotations.filter(
      (q) => q.status === 'confirmed' || q.status === 'invoiced',
    );
    return {
      openTotal: openQuotes.reduce((s, q) => s + q.totalAmount, 0),
      confirmedTotal: confirmedOrders.reduce((s, q) => s + q.totalAmount, 0),
      readyToInvoiceCount: quotations.filter((q) => q.status === 'confirmed').length,
      openCount: openQuotes.length,
    };
  }, [quotations]);

  const livePreview = computeQuotationTotal(
    Number(retainerAmount) || 0,
    Number(setupFee) || 0,
    Number(discountPct) || 0,
    Number(taxRate) || 0,
  );

  const openNewQuoteModal = () => {
    setEditingQuote(null);
    setSelectedClientId('');
    setProspectName('');
    setTitle('');
    setValidUntil('2027-01-31');
    setRetainerAmount('14000');
    setSetupFee('3500');
    setDiscountPct('0');
    setTaxRate(String(defaultTaxRate));
    setLineItemsText('Monthly Growth Retainer\nOnboarding & Attribution Setup');
    setNotes('');
    setError('');
    setShowModal(true);
  };

  const openEditQuoteModal = (q: Quotation) => {
    setEditingQuote(q);
    setSelectedClientId(q.clientId || '');
    setProspectName(q.clientId ? '' : q.clientName);
    setTitle(q.title);
    setValidUntil(q.validUntil || '2027-01-31');
    setRetainerAmount(String(q.retainerAmount));
    setSetupFee(String(q.setupFee));
    setDiscountPct(String(q.discountPct));
    setTaxRate(String(q.taxRate));
    setLineItemsText(q.lineItems.join('\n'));
    setNotes(q.notes);
    setError('');
    setShowModal(true);
  };

  const handleDuplicateQuote = (q: Quotation) => {
    const nextNum = `S${String(44 + quotations.length).padStart(5, '0')}`;
    onAddQuotation({
      quoteNumber: nextNum,
      clientId: q.clientId,
      clientName: q.clientName,
      title: `${q.title} (Copy)`.slice(0, 140),
      status: 'draft',
      validUntil: q.validUntil,
      retainerAmount: q.retainerAmount,
      setupFee: q.setupFee,
      discountPct: q.discountPct,
      taxRate: q.taxRate,
      totalAmount: q.totalAmount,
      lineItems: q.lineItems,
      notes: q.notes,
    });
  };

  const openQuoteChatter = (q: Quotation) => {
    onOpenChatter({
      recordType: 'quotation',
      recordId: q.id,
      title: `${q.quoteNumber} · ${q.title}`,
      subtitle: `${q.clientName} · Valid until ${q.validUntil || 'N/A'}`,
      statusLabel: q.status,
      stages: QUOTATION_STATUSES.filter((s) => s.value !== 'cancelled'),
      currentStage: q.status,
      onChangeStage: (next) => onUpdateQuotationStatus(q.id, next as QuotationStatus),
      fields: [
        { label: 'Customer', value: q.clientName },
        { label: 'Monthly Retainer', value: formatCurrencyExact(q.retainerAmount, currency) },
        { label: 'Setup / Project Fee', value: formatCurrencyExact(q.setupFee, currency) },
        { label: 'Discount / Tax', value: `${q.discountPct}% disc · ${q.taxRate}% tax` },
        { label: 'Total Amount', value: formatCurrencyExact(q.totalAmount, currency) },
        { label: 'Valid Until', value: q.validUntil || '—' },
      ],
      notes: q.notes || q.lineItems.join('\n'),
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const matchedClient = clients.find((c) => c.id === selectedClientId);
    const resolvedName = matchedClient ? matchedClient.name : sanitizeText(prospectName, 120);
    if (!resolvedName) {
      setError('Select an existing client or enter a prospect company name.');
      return;
    }
    if (!title.trim()) {
      setError('Proposal title is required.');
      return;
    }
    const lineItems = lineItemsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 10);

    const payload = {
      clientId: matchedClient ? matchedClient.id : '',
      clientName: resolvedName,
      title: sanitizeText(title, 140),
      validUntil,
      retainerAmount: Math.max(0, Number(retainerAmount) || 0),
      setupFee: Math.max(0, Number(setupFee) || 0),
      discountPct: Math.max(0, Math.min(100, Number(discountPct) || 0)),
      taxRate: Math.max(0, Math.min(50, Number(taxRate) || 0)),
      totalAmount: livePreview.grandTotal,
      lineItems: lineItems.length > 0 ? lineItems : [sanitizeText(title, 140)],
      notes: sanitizeText(notes, 1000),
    };

    if (editingQuote) {
      onUpdateQuotation(editingQuote.id, payload);
    } else {
      const nextNum = `S${String(44 + quotations.length).padStart(5, '0')}`;
      onAddQuotation({
        quoteNumber: nextNum,
        status: 'draft',
        ...payload,
      });
    }

    setShowModal(false);
    setEditingQuote(null);
    setError('');
  };

  const handleDropOnStatus = (nextStatus: QuotationStatus) => {
    if (!dragQuoteId) return;
    const found = quotations.find((q) => q.id === dragQuoteId);
    setDragQuoteId(null);
    setDragOverStatus(null);
    if (!found || found.status === nextStatus) return;
    onUpdateQuotationStatus(found.id, nextStatus);
  };

  return (
    <div className="space-y-5">
      {/* Control Panel */}
      <div className="studio-card-sm px-5 py-3.5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[var(--studio-canvas)] p-1">
            <button
              type="button"
              onClick={() => setSalesTab('quotations')}
              className={`px-3 py-1.5 text-xs font-extrabold rounded-lg transition whitespace-nowrap ${
                salesTab === 'quotations'
                  ? 'bg-[#14121E] text-[var(--studio-pop)]'
                  : 'text-[#14121E] hover:bg-white'
              }`}
            >
              Quotations ({quotations.length})
            </button>
            <button
              type="button"
              onClick={() => setSalesTab('catalog')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-extrabold rounded-lg transition whitespace-nowrap ${
                salesTab === 'catalog'
                  ? 'bg-[#14121E] text-[var(--studio-pop)]'
                  : 'text-[#14121E] hover:bg-white'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              Services &amp; Rate Card ({catalog.length})
            </button>
          </div>
          {salesTab === 'quotations' ? (
            <button
              type="button"
              onClick={openNewQuoteModal}
              className="studio-btn-primary px-4 py-2 text-xs"
            >
              <Plus className="h-4 w-4" />
              New Quotation
            </button>
          ) : (
            <button
              type="button"
              onClick={openNewCatalogItem}
              className="studio-btn-primary px-4 py-2 text-xs"
            >
              <Plus className="h-4 w-4" />
              Add Service Package
            </button>
          )}
        </div>

        {salesTab === 'quotations' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#58546B]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search S00041, client..."
                className="studio-input !pl-8 !py-1.5 !w-48 !text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | QuotationStatus)}
              className="studio-input !w-auto !py-1.5 !text-xs font-bold"
            >
              <option value="all">All Statuses</option>
              {QUOTATION_STATUSES.map((st) => (
                <option key={st.value} value={st.value}>
                  {st.label}
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-xl border-2 border-[#14121E] bg-[var(--studio-canvas)] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                  viewMode === 'list' ? 'bg-[#14121E] text-[var(--studio-pop)]' : 'text-[#14121E]'
                }`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                aria-label="Kanban view"
                className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                  viewMode === 'kanban' ? 'bg-[#14121E] text-[var(--studio-pop)]' : 'text-[#14121E]'
                }`}
              >
                <Kanban className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Odoo Products & Services Rate Card Tab */}
      {salesTab === 'catalog' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {catalog.map((svc) => (
            <div
              key={svc.id}
              className="studio-card p-5 flex flex-col justify-between gap-4 bg-white"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md border border-[#14121E] bg-[#F5F2EB] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#7C3AED]">
                    {svc.sku}
                  </span>
                  <span className="rounded-md border border-[#14121E] bg-[#D7FF40] px-2 py-0.5 text-[10px] font-extrabold text-[#14121E]">
                    {svc.category}
                  </span>
                </div>
                <h3 className="font-display text-base font-extrabold text-[#14121E]">
                  {svc.name}
                </h3>
                <p className="text-xs text-[#5B586B] leading-relaxed">{svc.description}</p>
              </div>

              <div className="space-y-3 pt-3 border-t-2 border-dashed border-[#14121E]/15">
                <div className="flex items-baseline justify-between">
                  <div>
                    <span className="font-mono text-lg font-extrabold text-[#14121E] tabular-nums">
                      {formatCurrency(svc.unitPrice, currency)}
                    </span>
                    <span className="ml-1 text-xs font-bold text-[#5B586B]">
                      {svc.billingUnit}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-[#5B586B]">
                    +{svc.taxRate}% GST · {svc.defaultHours}h
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openQuoteFromService(svc)}
                    className="studio-btn-primary px-3 py-1.5 text-xs flex-1 justify-center"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    Build Quote
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditCatalogItem(svc)}
                    aria-label={`Edit service ${svc.name}`}
                    className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E] hover:bg-[#D7FF40]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <ConfirmDeleteButton
                    ariaLabel={`Delete service ${svc.name}`}
                    onConfirm={() => handleDeleteCatalogItem(svc.id)}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {salesTab === 'quotations' && (
        <>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="studio-card-sm p-4">
          <div className="text-xs font-bold uppercase tracking-wider text-[#58546B]">
            Open Quotations
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#14121E]">
            {formatCurrency(metrics.openTotal, currency)}
          </div>
          <div className="mt-1 text-xs font-medium text-[#58546B]">
            {metrics.openCount} awaiting signature
          </div>
        </div>
        <div className="studio-card-sm p-4">
          <div className="text-xs font-bold uppercase tracking-wider text-[#58546B]">
            Confirmed Sales Orders
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[var(--studio-teal)]">
            {formatCurrency(metrics.confirmedTotal, currency)}
          </div>
          <div className="mt-1 text-xs font-medium text-[#58546B]">
            Signed retainers &amp; project scopes
          </div>
        </div>
        <div className="studio-card-sm p-4">
          <div className="text-xs font-bold uppercase tracking-wider text-[#58546B]">
            Ready To Invoice
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[var(--studio-accent)]">
            {metrics.readyToInvoiceCount}
          </div>
          <div className="mt-1 text-xs font-medium text-[#58546B]">
            1-click convert to Accounting draft
          </div>
        </div>
      </div>

      {viewMode === 'list' ? (
        <div className="studio-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y-2 divide-[#14121E]/10 text-left text-sm">
              <thead className="bg-[var(--studio-soft)] border-b-2 border-[#14121E] text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                <tr>
                  <th className="px-4 py-3">Number</th>
                  <th className="px-4 py-3">Customer &amp; Proposal</th>
                  <th className="px-4 py-3">Valid Until</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-[#14121E]/10">
                {filtered.map((q) => {
                  const statusObj = QUOTATION_STATUSES.find((s) => s.value === q.status);
                  return (
                    <tr key={q.id} className="hover:bg-[var(--studio-canvas)] transition-colors">
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs font-extrabold text-[var(--studio-accent)]">
                        {q.quoteNumber}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-bold text-[#14121E]">{q.clientName}</div>
                        <div className="text-xs font-medium text-[#58546B]">{q.title}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs font-semibold text-[#58546B]">
                        {q.validUntil || '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-sm font-extrabold tabular-nums text-[#14121E]">
                        {formatCurrencyExact(q.totalAmount, currency)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <div className="inline-flex flex-wrap items-center gap-1">
                          <span
                            className={`inline-flex rounded-md border border-[#14121E] px-2 py-0.5 text-xs font-extrabold ${STATUS_STYLE[q.status]}`}
                          >
                            {statusObj?.label ?? q.status}
                          </span>
                          {parseQuoteESignFromNote(q.notes) && (
                            <span className="inline-flex items-center gap-0.5 rounded-md bg-[#CCFBF1] px-1.5 py-0.5 text-[10px] font-bold text-[#0F766E] border border-[#0F766E]/40">
                              <FileSignature className="h-2.5 w-2.5" />
                              Signed
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEsignQuote(q)}
                            title="Interactive Quote & E-Sign"
                            aria-label={`E-Sign quote ${q.quoteNumber}`}
                            className="rounded-lg border-2 border-[#14121E] bg-[#EDE9FE] p-1.5 text-[#6D28D9] hover:bg-[#D7FF40] hover:text-[#14121E] transition"
                          >
                            <FileSignature className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewQuote(q)}
                            title="Preview & Print Proposal"
                            aria-label={`Preview proposal ${q.quoteNumber}`}
                            className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E] hover:bg-[var(--studio-soft)] transition"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <a
                            href={buildQuotationWhatsAppUrl(
                              clients.find((c) => c.id === q.clientId)?.contactPhone,
                              q,
                              agencyName,
                              currency,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Share proposal on WhatsApp (save PDF to attach)"
                            aria-label={`Share proposal ${q.quoteNumber} on WhatsApp (save PDF to attach)`}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border-2 border-[#14121E] bg-[#25D366] p-1.5 text-[#14121E] hover:brightness-95 transition"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </a>
                          {q.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => onUpdateQuotationStatus(q.id, 'sent')}
                              className="studio-btn-outline px-2 py-1 text-xs"
                            >
                              <Send className="h-3 w-3" />
                              Send
                            </button>
                          )}
                          {(q.status === 'draft' || q.status === 'sent') && (
                            <button
                              type="button"
                              onClick={() => onUpdateQuotationStatus(q.id, 'confirmed')}
                              className="studio-btn-pop px-2.5 py-1 text-xs"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Confirm
                            </button>
                          )}
                          {q.status === 'confirmed' && (
                            <button
                              type="button"
                              onClick={() => onCreateInvoiceFromQuotation(q)}
                              className="studio-btn-primary px-2.5 py-1 text-xs"
                            >
                              <Receipt className="h-3 w-3" />
                              Create Invoice
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditQuoteModal(q)}
                            title="Edit quotation"
                            aria-label={`Edit quotation ${q.quoteNumber}`}
                            className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E] hover:bg-[var(--studio-pop)] transition"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateQuote(q)}
                            title="Duplicate quotation"
                            aria-label={`Duplicate quotation ${q.quoteNumber}`}
                            className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E] hover:bg-[var(--studio-soft)] transition"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openQuoteChatter(q)}
                            title="Open Form & Chatter"
                            className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E] hover:bg-[var(--studio-soft)] transition"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                          </button>
                          <ConfirmDeleteButton
                            ariaLabel={`Delete quotation ${q.quoteNumber}`}
                            onConfirm={() => onDeleteQuotation(q.id)}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm font-medium text-[#58546B]">
                      No quotations match the current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {QUOTATION_STATUSES.filter((s) => s.value !== 'cancelled').map((stage) => {
            const colQuotes = filtered.filter((q) => q.status === stage.value);
            const colSum = colQuotes.reduce((s, q) => s + q.totalAmount, 0);
            const isOver = dragOverStatus === stage.value;
            return (
              <div
                key={stage.value}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverStatus(stage.value);
                }}
                onDragLeave={() => setDragOverStatus((prev) => (prev === stage.value ? null : prev))}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnStatus(stage.value);
                }}
                className={`flex flex-col rounded-2xl border-2 border-[#14121E] p-3 transition-colors ${
                  isOver ? 'bg-[var(--studio-soft)] ring-2 ring-[var(--studio-accent)]' : 'bg-white/75'
                }`}
              >
                <div className="mb-3 flex items-center justify-between pb-2 border-b-2 border-[#14121E]">
                  <span
                    className={`rounded-md border border-[#14121E] px-2 py-0.5 text-xs font-extrabold ${STATUS_STYLE[stage.value]}`}
                  >
                    {stage.label} · {colQuotes.length}
                  </span>
                  <span className="font-mono text-xs font-bold tabular-nums text-[#14121E]">
                    {formatCurrency(colSum, currency)}
                  </span>
                </div>
                <div className="space-y-3">
                  {colQuotes.map((q) => (
                    <div
                      key={q.id}
                      draggable
                      onDragStart={() => setDragQuoteId(q.id)}
                      onDragEnd={() => {
                        setDragQuoteId(null);
                        setDragOverStatus(null);
                      }}
                      className="rounded-xl border-2 border-[#14121E] bg-white p-3.5 shadow-[3px_3px_0_#14121E] cursor-grab active:cursor-grabbing"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-extrabold text-[var(--studio-accent)]">
                          {q.quoteNumber}
                        </span>
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-xs font-extrabold tabular-nums text-[#14121E]">
                            {formatCurrency(q.totalAmount, currency)}
                          </span>
                          <GripVertical className="h-3.5 w-3.5 text-[#58546B]" />
                        </div>
                      </div>
                      <div className="mt-1 font-display text-sm font-extrabold text-[#14121E]">
                        {q.clientName}
                      </div>
                      <div className="mt-0.5 text-xs font-medium text-[#58546B]">{q.title}</div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t-2 border-dashed border-[#14121E]/15 pt-2.5">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewQuote(q)}
                            className="text-xs font-bold text-[#14121E] hover:underline"
                          >
                            Preview
                          </button>
                          <span className="text-[#58546B]">·</span>
                          <button
                            type="button"
                            onClick={() => openQuoteChatter(q)}
                            className="text-xs font-bold text-[var(--studio-accent)] hover:underline"
                          >
                            Chatter
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {q.status === 'confirmed' ? (
                            <button
                              type="button"
                              onClick={() => onCreateInvoiceFromQuotation(q)}
                              className="studio-btn-primary px-2 py-0.5 text-[11px]"
                            >
                              Invoice
                            </button>
                          ) : q.status !== 'invoiced' ? (
                            <button
                              type="button"
                              onClick={() => onUpdateQuotationStatus(q.id, 'confirmed')}
                              className="studio-btn-pop px-2 py-0.5 text-[11px]"
                            >
                              Confirm
                            </button>
                          ) : null}
                          <ConfirmDeleteButton
                            size="xs"
                            ariaLabel={`Delete quotation ${q.quoteNumber}`}
                            onConfirm={() => onDeleteQuotation(q.id)}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                  {colQuotes.length === 0 && (
                    <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 py-6 text-center text-xs font-medium text-[#58546B]">
                      Drop quote here
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
        </>
      )}

      {/* Service Catalog Create / Edit Modal */}
      <Modal
        open={catalogModalOpen}
        title={editingSvc ? `Edit Service — ${editingSvc.sku}` : 'Add Agency Service Package'}
        subtitle="Reusable rate card item for 1-click Odoo Quotations & Sales Orders."
        onClose={() => setCatalogModalOpen(false)}
      >
        <form onSubmit={handleSaveCatalogItem} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">SKU Code</label>
              <input
                type="text"
                value={svcSku}
                onChange={(e) => setSvcSku(e.target.value)}
                className="studio-input font-mono uppercase"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">Service Name *</label>
              <input
                type="text"
                required
                value={svcName}
                onChange={(e) => setSvcName(e.target.value)}
                placeholder="e.g., Performance Reels + Meta Ads Pack"
                className="studio-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Category</label>
              <select
                value={svcCat}
                onChange={(e) => setSvcCat(e.target.value as ServiceCatalogItem['category'])}
                className="studio-input"
              >
                <option value="Retainer">Retainer</option>
                <option value="Creative & Video">Creative &amp; Video</option>
                <option value="Paid Media">Paid Media</option>
                <option value="SEO & Web">SEO &amp; Web</option>
                <option value="Strategy">Strategy</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Billing Unit</label>
              <select
                value={svcUnit}
                onChange={(e) => setSvcUnit(e.target.value as ServiceCatalogItem['billingUnit'])}
                className="studio-input"
              >
                <option value="per month">Per Month (Retainer)</option>
                <option value="one-time">One-Time Setup / Project</option>
                <option value="per pack">Per Creative Pack</option>
                <option value="per sprint">Per Sprint</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Unit Price ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="500"
                value={svcPrice}
                onChange={(e) => setSvcPrice(e.target.value)}
                className="studio-input font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">GST / Tax (%)</label>
              <input
                type="number"
                min="0"
                max="50"
                value={svcTax}
                onChange={(e) => setSvcTax(e.target.value)}
                className="studio-input font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Est. Hours</label>
              <input
                type="number"
                min="0"
                value={svcHours}
                onChange={(e) => setSvcHours(e.target.value)}
                className="studio-input font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#14121E] mb-1">Scope Description</label>
            <textarea
              rows={2}
              value={svcDesc}
              onChange={(e) => setSvcDesc(e.target.value)}
              placeholder="Deliverables included in this package..."
              className="studio-input"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCatalogModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" className="studio-btn-primary px-5 py-2 text-xs">
              {editingSvc ? 'Update Service' : 'Save to Catalog'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Quotation Modal */}
      <Modal
        open={showModal}
        title={editingQuote ? `Edit Quotation — ${editingQuote.quoteNumber}` : 'New Sales Quotation'}
        subtitle="Build a client proposal with live discount & tax computation."
        onClose={() => setShowModal(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-xl border-2 border-rose-500 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold text-[#14121E]">Existing Client</label>
              <select
                value={selectedClientId}
                onChange={(e) => setSelectedClientId(e.target.value)}
                className="studio-input mt-1"
              >
                <option value="">— Prospect / New Company —</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E]">Or Prospect Name</label>
              <input
                type="text"
                value={prospectName}
                onChange={(e) => setProspectName(e.target.value)}
                disabled={Boolean(selectedClientId)}
                placeholder="e.g. Solaris Mobility"
                className="studio-input mt-1 disabled:bg-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E]">Proposal Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Q1 Performance Media + Creative Retainer"
                className="studio-input mt-1"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E]">Valid Until</label>
              <input
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="studio-input mt-1 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-bold text-[#14121E]">Retainer Fee</label>
              <input
                type="number"
                min="0"
                step="100"
                value={retainerAmount}
                onChange={(e) => setRetainerAmount(e.target.value)}
                className="studio-input mt-1 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E]">Setup / Project</label>
              <input
                type="number"
                min="0"
                step="100"
                value={setupFee}
                onChange={(e) => setSetupFee(e.target.value)}
                className="studio-input mt-1 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E]">Discount (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={discountPct}
                onChange={(e) => setDiscountPct(e.target.value)}
                className="studio-input mt-1 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E]">Tax Rate (%)</label>
              <input
                type="number"
                min="0"
                max="50"
                step="0.1"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="studio-input mt-1 font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="rounded-xl border-2 border-[#14121E] bg-[var(--studio-soft)] px-4 py-3 text-xs">
            <div className="flex justify-between font-medium text-[#58546B]">
              <span>Subtotal</span>
              <span className="font-mono font-bold tabular-nums text-[#14121E]">
                {formatCurrencyExact(livePreview.subtotal, currency)}
              </span>
            </div>
            {livePreview.discountAmount > 0 && (
              <div className="mt-1 flex justify-between font-bold text-emerald-700">
                <span>Discount ({discountPct}%)</span>
                <span className="font-mono tabular-nums">
                  -{formatCurrencyExact(livePreview.discountAmount, currency)}
                </span>
              </div>
            )}
            <div className="mt-1 flex justify-between font-medium text-[#58546B]">
              <span>Estimated Tax ({taxRate}%)</span>
              <span className="font-mono font-bold tabular-nums text-[#14121E]">
                {formatCurrencyExact(livePreview.taxAmount, currency)}
              </span>
            </div>
            <div className="mt-2 flex justify-between border-t-2 border-[#14121E] pt-2 text-sm font-extrabold text-[#14121E]">
              <span>Quotation Total</span>
              <span className="font-mono tabular-nums text-[var(--studio-accent)]">
                {formatCurrencyExact(livePreview.grandTotal, currency)}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#14121E]">
              Scope Line Items (one per line)
            </label>
            <textarea
              rows={3}
              value={lineItemsText}
              onChange={(e) => setLineItemsText(e.target.value)}
              className="studio-input mt-1"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#14121E]">Terms &amp; Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Net-15 billing terms, 30-day cancellation notice..."
              className="studio-input mt-1"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" className="studio-btn-primary px-4 py-2 text-xs">
              <FilePlus2 className="h-3.5 w-3.5" />
              {editingQuote ? 'Save Changes' : 'Save Quotation'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable Editorial Proposal Preview Modal */}
      <Modal
        open={Boolean(previewQuote)}
        title={previewQuote ? `Proposal ${previewQuote.quoteNumber}` : 'Proposal Preview'}
        subtitle="Client-ready agency scope & pricing sheet"
        onClose={() => setPreviewQuote(null)}
        maxWidthClass="max-w-2xl"
      >
        {previewQuote && (() => {
          const calc = computeQuotationTotal(
            previewQuote.retainerAmount,
            previewQuote.setupFee,
            previewQuote.discountPct,
            previewQuote.taxRate,
          );
          return (
            <div className="space-y-6">
              <div className="rounded-2xl border-2 border-[#14121E] bg-[var(--studio-canvas)] p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#14121E] pb-4">
                  <div>
                    <span className="inline-block rounded-md border border-[#14121E] bg-[var(--studio-pop)] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#14121E]">
                      Agency Proposal
                    </span>
                    <h3 className="mt-2 font-display text-2xl font-extrabold text-[#14121E]">
                      {agencyName}
                    </h3>
                    <p className="text-xs font-medium text-[#58546B]">
                      Prepared for <strong className="text-[#14121E]">{previewQuote.clientName}</strong>
                    </p>
                  </div>
                  <div className="text-right font-mono text-xs">
                    <div className="text-base font-extrabold text-[var(--studio-accent)]">
                      {previewQuote.quoteNumber}
                    </div>
                    <div className="text-[#58546B] mt-1">Valid Until: {previewQuote.validUntil || 'TBD'}</div>
                    <div className="mt-1 inline-block rounded border border-[#14121E] bg-white px-2 py-0.5 font-bold uppercase text-[#14121E]">
                      {previewQuote.status}
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="font-display text-base font-extrabold text-[#14121E]">
                    {previewQuote.title}
                  </h4>
                  <ul className="mt-3 space-y-2">
                    {previewQuote.lineItems.map((line, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2.5 rounded-lg border border-[#14121E]/25 bg-white px-3 py-2 text-xs font-medium text-[#14121E]"
                      >
                        <span className="font-mono font-extrabold text-[var(--studio-accent)]">
                          0{i + 1}
                        </span>
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border-2 border-[#14121E] bg-white p-4 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="font-medium text-[#58546B]">Monthly Growth Retainer</span>
                    <span className="font-mono font-bold tabular-nums text-[#14121E]">
                      {formatCurrencyExact(previewQuote.retainerAmount, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-medium text-[#58546B]">Onboarding / Setup Fee</span>
                    <span className="font-mono font-bold tabular-nums text-[#14121E]">
                      {formatCurrencyExact(previewQuote.setupFee, currency)}
                    </span>
                  </div>
                  {calc.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700 font-bold">
                      <span>Discount ({previewQuote.discountPct}%)</span>
                      <span className="font-mono tabular-nums">
                        -{formatCurrencyExact(calc.discountAmount, currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="font-medium text-[#58546B]">Tax ({previewQuote.taxRate}%)</span>
                    <span className="font-mono font-bold tabular-nums text-[#14121E]">
                      {formatCurrencyExact(calc.taxAmount, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t-2 border-[#14121E] pt-2 text-base font-extrabold text-[#14121E]">
                    <span>Total Proposal Value</span>
                    <span className="font-mono tabular-nums text-[var(--studio-accent)]">
                      {formatCurrencyExact(previewQuote.totalAmount, currency)}
                    </span>
                  </div>
                </div>

                {previewQuote.notes && (
                  <p className="text-xs font-medium text-[#58546B] leading-relaxed">
                    <strong className="text-[#14121E]">Terms &amp; Notes:</strong> {previewQuote.notes}
                  </p>
                )}
              </div>

              <div className="no-print flex flex-wrap items-center gap-1.5 rounded-lg border border-[#0F766E]/30 bg-[#CCFBF1]/60 px-2.5 py-1.5 text-[11px] font-bold text-[#0F766E]">
                <Printer className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Tip: Save/Print PDF first, then attach it in WhatsApp along with the proposal message.
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 no-print">
                <button
                  type="button"
                  onClick={() => setPreviewQuote(null)}
                  className="studio-btn-outline min-h-[40px] px-4 py-2 text-xs"
                >
                  Close
                </button>
                <a
                  href={buildQuotationWhatsAppUrl(
                    clients.find((c) => c.id === previewQuote.clientId)?.contactPhone,
                    previewQuote,
                    agencyName,
                    currency,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Share proposal on WhatsApp (save PDF first to attach)"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#25D366] px-4 py-2 text-xs font-extrabold text-[#14121E] shadow-[2px_2px_0_#14121E] hover:brightness-95 transition"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Share on WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="studio-btn-pop min-h-[40px] px-4 py-2 text-xs"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print / Save PDF
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      <QuoteESignModal
        quotation={esignQuote}
        agencyName={agencyName}
        upiId={upiId}
        currency={currency}
        onClose={() => setEsignQuote(null)}
        onConfirmSigned={async (updated) => {
          onUpdateQuotation(updated.id, {
            status: updated.status,
            notes: updated.notes,
          });
          setEsignQuote(updated);
        }}
      />
    </div>
  );
};
