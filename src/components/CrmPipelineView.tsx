import React, { useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  GripVertical,
  Kanban,
  List,
  MapPin,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Table2,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type {
  BillingCycle,
  Client,
  ClientHealth,
  ClientStatus,
  CurrencyCode,
  Deal,
  DealStage,
  LeadContact,
  TimeEntry,
} from '../types/erp';
import {
  BLUEPRINT_LIMITS,
  DEAL_STAGES,
  SERVICE_LINE_OPTIONS,
} from '../types/erp';
import {
  computeWeightedPipeline,
  formatCurrency,
  generateSafeId,
  sanitizeText,
  validateClientInput,
} from '../utils/erpCalculations';
import { Modal } from './Modal';
import type { ChatterRecordContext } from './OdooChatterDrawer';
import { AreaLeadSearchView } from './AreaLeadSearchView';
import { LeadContactSheetView } from './LeadContactSheetView';

interface CrmPipelineViewProps {
  ownerId: string;
  currency: CurrencyCode;
  currentUserName?: string;
  clients: Client[];
  deals: Deal[];
  leadContacts: LeadContact[];
  timeEntries: TimeEntry[];
  onCreateClient: (client: Client) => Promise<void>;
  onUpdateClient: (id: string, patch: Partial<Client>) => Promise<void>;
  onDeleteClient: (id: string) => Promise<void>;
  onCreateDeal: (deal: Deal) => Promise<void>;
  onUpdateDeal: (id: string, patch: Partial<Deal>) => Promise<void>;
  onDeleteDeal: (id: string) => Promise<void>;
  onCreateLeadContact: (lead: LeadContact) => Promise<void>;
  onBulkCreateLeadContacts: (leads: LeadContact[]) => Promise<void>;
  onUpdateLeadContact: (id: string, patch: Partial<LeadContact>) => Promise<void>;
  onDeleteLeadContact: (id: string) => Promise<void>;
  onConvertDealToClient: (deal: Deal, newClient: Client) => Promise<void>;
  onCreateQuotationFromDeal?: (deal: Deal) => void;
  onOpenChatter?: (ctx: ChatterRecordContext) => void;
  onNotify?: (msg: string) => void;
  initialSubTab?: 'pipeline' | 'clients' | 'sheet' | 'leads';
}

const STAGE_ACCENT: Record<DealStage, string> = {
  lead: 'bg-white text-[#14121E]',
  discovery: 'bg-[#FDE047] text-[#14121E]',
  proposal: 'bg-[var(--studio-soft)] text-[#14121E]',
  negotiation: 'bg-[#FF5C35] text-white',
  won: 'bg-[var(--studio-pop)] text-[#14121E]',
  lost: 'bg-slate-200 text-slate-700',
};

export function CrmPipelineView({
  ownerId,
  currency,
  currentUserName = '',
  clients,
  deals,
  leadContacts,
  timeEntries,
  onCreateClient,
  onUpdateClient,
  onDeleteClient,
  onCreateDeal,
  onUpdateDeal,
  onDeleteDeal,
  onCreateLeadContact,
  onBulkCreateLeadContacts,
  onUpdateLeadContact,
  onDeleteLeadContact,
  onConvertDealToClient,
  onCreateQuotationFromDeal,
  onOpenChatter,
  onNotify,
  initialSubTab,
}: CrmPipelineViewProps) {
  const [subTab, setSubTab] = useState<'pipeline' | 'clients' | 'sheet' | 'leads'>(
    initialSubTab ?? 'pipeline',
  );

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);
  const [pipelineView, setPipelineView] = useState<'kanban' | 'list'>('kanban');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ClientStatus>('all');
  const [stageFilter, setStageFilter] = useState<'all' | DealStage>('all');
  const [dragDealId, setDragDealId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<DealStage | null>(null);

  // Client Modal state
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [cName, setCName] = useState('');
  const [cIndustry, setCIndustry] = useState('');
  const [cContact, setCContact] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cStatus, setCStatus] = useState<ClientStatus>('active');
  const [cHealth, setCHealth] = useState<ClientHealth>('healthy');
  const [cRetainer, setCRetainer] = useState('10000');
  const [cHours, setCHours] = useState('50');
  const [cCycle, setCCycle] = useState<BillingCycle>('monthly');
  const [cManager, setCManager] = useState('');
  const [cRenewal, setCRenewal] = useState('2027-06-30');
  const [cNotes, setCNotes] = useState('');

  // Deal Modal state (Create & Edit)
  const [dealModalOpen, setDealModalOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<Deal | null>(null);
  const [dealError, setDealError] = useState<string | null>(null);
  const [dTitle, setDTitle] = useState('');
  const [dCompany, setDCompany] = useState('');
  const [dContact, setDContact] = useState('');
  const [dEmail, setDEmail] = useState('');
  const [dStage, setDStage] = useState<DealStage>('discovery');
  const [dValue, setDValue] = useState('14000');
  const [dProb, setDProb] = useState('30');
  const [dCloseDate, setDCloseDate] = useState('2027-01-31');
  const [dServices, setDServices] = useState<string[]>(['Paid Social', 'Paid Search']);
  const [dNotes, setDNotes] = useState('');

  const loggedHoursByClient = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of timeEntries) {
      map.set(t.clientId, (map.get(t.clientId) ?? 0) + t.hours);
    }
    return map;
  }, [timeEntries]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.industry.toLowerCase().includes(q) ||
        c.contactName.toLowerCase().includes(q) ||
        c.accountManager.toLowerCase().includes(q)
      );
    });
  }, [clients, search, statusFilter]);

  const filteredDeals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deals.filter((d) => {
      if (stageFilter !== 'all' && d.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.companyName.toLowerCase().includes(q) ||
        d.contactName.toLowerCase().includes(q)
      );
    });
  }, [deals, search, stageFilter]);

  const pipelineStats = useMemo(() => computeWeightedPipeline(deals), [deals]);

  const openNewClientModal = () => {
    setEditingClient(null);
    setClientError(null);
    setCName('');
    setCIndustry('');
    setCContact('');
    setCEmail('');
    setCStatus('active');
    setCHealth('healthy');
    setCRetainer('12000');
    setCHours('60');
    setCCycle('monthly');
    setCManager('');
    setCRenewal('2027-06-30');
    setCNotes('');
    setClientModalOpen(true);
  };

  const openEditClientModal = (client: Client) => {
    setEditingClient(client);
    setClientError(null);
    setCName(client.name);
    setCIndustry(client.industry);
    setCContact(client.contactName);
    setCEmail(client.contactEmail);
    setCStatus(client.status);
    setCHealth(client.health);
    setCRetainer(String(client.monthlyRetainer));
    setCHours(String(client.retainerHours));
    setCCycle(client.billingCycle);
    setCManager(client.accountManager);
    setCRenewal(client.renewalDate);
    setCNotes(client.notes);
    setClientModalOpen(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    const retainerNum = Number(cRetainer);
    const hoursNum = Number(cHours);
    const validationError = validateClientInput({
      name: cName,
      industry: cIndustry,
      contactName: cContact,
      contactEmail: cEmail,
      monthlyRetainer: retainerNum,
      retainerHours: hoursNum,
      accountManager: cManager,
    });
    if (validationError) {
      setClientError(validationError);
      return;
    }

    setSaving(true);
    setClientError(null);
    try {
      if (editingClient) {
        await onUpdateClient(editingClient.id, {
          name: sanitizeText(cName, BLUEPRINT_LIMITS.nameMax),
          industry: sanitizeText(cIndustry, 80),
          contactName: sanitizeText(cContact, 100),
          contactEmail: sanitizeText(cEmail, BLUEPRINT_LIMITS.emailMax),
          status: cStatus,
          health: cHealth,
          monthlyRetainer: retainerNum,
          retainerHours: hoursNum,
          billingCycle: cCycle,
          accountManager: sanitizeText(cManager, 100) || 'Unassigned',
          renewalDate: sanitizeText(cRenewal, 20),
          notes: sanitizeText(cNotes, BLUEPRINT_LIMITS.notesMax),
        });
      } else {
        const record: Client = {
          id: generateSafeId('cli'),
          ownerId,
          name: sanitizeText(cName, BLUEPRINT_LIMITS.nameMax),
          industry: sanitizeText(cIndustry, 80),
          contactName: sanitizeText(cContact, 100),
          contactEmail: sanitizeText(cEmail, BLUEPRINT_LIMITS.emailMax),
          status: cStatus,
          health: cHealth,
          monthlyRetainer: retainerNum,
          retainerHours: hoursNum,
          billingCycle: cCycle,
          accountManager: sanitizeText(cManager, 100) || 'Unassigned',
          renewalDate: sanitizeText(cRenewal, 20),
          notes: sanitizeText(cNotes, BLUEPRINT_LIMITS.notesMax),
        };
        await onCreateClient(record);
      }
      setClientModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const openNewDealModal = () => {
    setEditingDeal(null);
    setDealError(null);
    setDTitle('');
    setDCompany('');
    setDContact('');
    setDEmail('');
    setDStage('discovery');
    setDValue('15000');
    setDProb('30');
    setDCloseDate('2027-01-31');
    setDServices(['Paid Social', 'Paid Search']);
    setDNotes('');
    setDealModalOpen(true);
  };

  const openEditDealModal = (deal: Deal) => {
    setEditingDeal(deal);
    setDealError(null);
    setDTitle(deal.title);
    setDCompany(deal.companyName);
    setDContact(deal.contactName);
    setDEmail(deal.contactEmail);
    setDStage(deal.stage);
    setDValue(String(deal.value));
    setDProb(String(deal.probability));
    setDCloseDate(deal.expectedCloseDate);
    setDServices(deal.serviceLines);
    setDNotes(deal.notes);
    setDealModalOpen(true);
  };

  const handleSaveDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    const valNum = Number(dValue);
    const probNum = Number(dProb);
    if (!dTitle.trim()) {
      setDealError('Opportunity title is required.');
      return;
    }
    if (!dCompany.trim()) {
      setDealError('Prospect company name is required.');
      return;
    }
    if (!dContact.trim()) {
      setDealError('Primary contact name is required.');
      return;
    }
    if (!Number.isFinite(valNum) || valNum < 0) {
      setDealError('Monthly deal value must be a non-negative number.');
      return;
    }
    if (!Number.isFinite(probNum) || probNum < 0 || probNum > 100) {
      setDealError('Probability must be between 0 and 100.');
      return;
    }

    setSaving(true);
    setDealError(null);
    try {
      const payload = {
        title: sanitizeText(dTitle, 140),
        companyName: sanitizeText(dCompany, BLUEPRINT_LIMITS.nameMax),
        contactName: sanitizeText(dContact, 100),
        contactEmail: sanitizeText(dEmail, BLUEPRINT_LIMITS.emailMax),
        stage: dStage,
        value: valNum,
        probability: probNum,
        expectedCloseDate: sanitizeText(dCloseDate, 20),
        serviceLines: dServices.slice(0, BLUEPRINT_LIMITS.serviceLinesMax),
        notes: sanitizeText(dNotes, BLUEPRINT_LIMITS.notesMax),
      };
      if (editingDeal) {
        await onUpdateDeal(editingDeal.id, payload);
      } else {
        await onCreateDeal({
          id: generateSafeId('deal'),
          ownerId,
          ...payload,
        });
      }
      setDealModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDropOnStage = (targetStage: DealStage) => {
    if (!dragDealId) return;
    const found = deals.find((d) => d.id === dragDealId);
    setDragDealId(null);
    setDragOverStage(null);
    if (!found || found.stage === targetStage) return;
    const stageMeta = DEAL_STAGES.find((s) => s.value === targetStage);
    void onUpdateDeal(found.id, {
      stage: targetStage,
      probability: stageMeta ? stageMeta.defaultProb : found.probability,
    });
  };

  const handleConvertDeal = async (deal: Deal) => {
    const newClient: Client = {
      id: generateSafeId('cli'),
      ownerId,
      name: sanitizeText(deal.companyName, BLUEPRINT_LIMITS.nameMax),
      industry: 'Growth Account',
      contactName: sanitizeText(deal.contactName, 100),
      contactEmail: sanitizeText(deal.contactEmail, BLUEPRINT_LIMITS.emailMax),
      status: 'onboarding',
      health: 'healthy',
      monthlyRetainer: deal.value,
      retainerHours: Math.max(20, Math.round(deal.value / 200)),
      billingCycle: 'monthly',
      accountManager: 'Unassigned',
      renewalDate: '2027-12-31',
      notes: `Converted from deal: ${deal.title}. Services: ${deal.serviceLines.join(', ')}`.slice(
        0,
        BLUEPRINT_LIMITS.notesMax,
      ),
    };
    await onConvertDealToClient(deal, newClient);
    setSubTab('clients');
  };

  const toggleServiceLine = (service: string) => {
    setDServices((prev) =>
      prev.includes(service)
        ? prev.filter((s) => s !== service)
        : prev.length < BLUEPRINT_LIMITS.serviceLinesMax
          ? [...prev, service]
          : prev,
    );
  };

  const totalActiveMrr = clients
    .filter((c) => c.status === 'active' || c.status === 'onboarding')
    .reduce((sum, c) => sum + c.monthlyRetainer, 0);

  return (
    <div className="space-y-6">
      {/* Studio Control Toolbar */}
      <div className="studio-card-sm px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[var(--studio-canvas)] border-2 border-[#14121E] rounded-xl max-w-full">
            <button
              type="button"
              onClick={() => setSubTab('pipeline')}
              className={`px-3.5 py-1.5 text-xs font-extrabold rounded-lg transition whitespace-nowrap ${
                subTab === 'pipeline'
                  ? 'bg-[#14121E] text-[var(--studio-pop)]'
                  : 'text-[#14121E] hover:bg-white'
              }`}
            >
              Sales Pipeline ({deals.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('clients')}
              className={`px-3.5 py-1.5 text-xs font-extrabold rounded-lg transition whitespace-nowrap ${
                subTab === 'clients'
                  ? 'bg-[#14121E] text-[var(--studio-pop)]'
                  : 'text-[#14121E] hover:bg-white'
              }`}
            >
              Client Accounts ({clients.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('sheet')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-extrabold rounded-lg transition whitespace-nowrap ${
                subTab === 'sheet'
                  ? 'bg-[#14121E] text-[var(--studio-pop)]'
                  : 'text-[#14121E] hover:bg-white'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Lead Sheet ({leadContacts.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('leads')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-extrabold rounded-lg transition whitespace-nowrap ${
                subTab === 'leads'
                  ? 'bg-[#14121E] text-[var(--studio-pop)]'
                  : 'text-[#14121E] hover:bg-white'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              Free Area Leads
            </button>
          </div>
          <span className="hidden xl:inline text-xs font-medium text-[#58546B]">
            {subTab === 'pipeline'
              ? 'Drag cards across columns to advance opportunities'
              : subTab === 'clients'
                ? 'Track retainer caps, health, and renewal dates'
                : subTab === 'sheet'
                  ? 'Google-Sheets-style contact tracker for referrals, partners, and team leads'
                  : 'Search local cafes, shops, or any business by GPS & phone — 100% free'}
          </span>
        </div>

        {subTab !== 'leads' && subTab !== 'sheet' && (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-[#58546B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={subTab === 'clients' ? 'Search clients...' : 'Search deals...'}
                aria-label="Search CRM records"
                className="studio-input !pl-9 !py-1.5 !w-52 !text-xs"
              />
            </div>

            {subTab === 'clients' ? (
              <button
                type="button"
                onClick={openNewClientModal}
                className="studio-btn-primary px-4 py-2 text-xs"
              >
                <Plus className="w-4 h-4" />
                Add Client
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-xl border-2 border-[#14121E] bg-[var(--studio-canvas)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setPipelineView('kanban')}
                    aria-label="Pipeline Kanban view"
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                      pipelineView === 'kanban'
                        ? 'bg-[#14121E] text-[var(--studio-pop)]'
                        : 'text-[#14121E]'
                    }`}
                  >
                    <Kanban className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPipelineView('list')}
                    aria-label="Pipeline List view"
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                      pipelineView === 'list'
                        ? 'bg-[#14121E] text-[var(--studio-pop)]'
                        : 'text-[#14121E]'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={openNewDealModal}
                  className="studio-btn-primary px-4 py-2 text-xs"
                >
                  <Plus className="w-4 h-4" />
                  New Opportunity
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sub-view 0: Google-Sheets-Style Lead Contact Sheet */}
      {subTab === 'sheet' && (
        <LeadContactSheetView
          ownerId={ownerId}
          currency={currency}
          currentUserName={currentUserName}
          leadContacts={leadContacts}
          existingDeals={deals}
          onCreateLeadContact={onCreateLeadContact}
          onBulkCreateLeadContacts={onBulkCreateLeadContacts}
          onUpdateLeadContact={onUpdateLeadContact}
          onDeleteLeadContact={onDeleteLeadContact}
          onCreateDeal={onCreateDeal}
          onNotify={onNotify}
        />
      )}

      {/* Sub-view 1: Free Area Lead Finder (OpenStreetMap GPS + Phone Search) */}
      {subTab === 'leads' && (
        <AreaLeadSearchView
          ownerId={ownerId}
          currency={currency}
          currentUserName={currentUserName}
          existingDeals={deals}
          existingLeadContacts={leadContacts}
          onCreateDeal={onCreateDeal}
          onSaveToLeadSheet={onCreateLeadContact}
          onNotify={onNotify}
        />
      )}

      {/* Sub-view 1: Client Accounts */}
      {subTab === 'clients' && (
        <div className="space-y-4">
          <div className="studio-card-sm px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'active', 'onboarding', 'paused', 'churned'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 text-xs font-bold rounded-lg border-2 transition whitespace-nowrap ${
                    statusFilter === st
                      ? 'border-[#14121E] bg-[var(--studio-pop)] text-[#14121E]'
                      : 'border-transparent text-[#58546B] hover:border-[#14121E]/30 hover:text-[#14121E]'
                  }`}
                >
                  {st === 'all' ? 'All Accounts' : st.charAt(0).toUpperCase() + st.slice(1)}
                </button>
              ))}
            </div>
            <div className="text-xs font-bold text-[#58546B]">
              Active Retainer MRR:{' '}
              <span className="font-mono text-sm font-extrabold text-[#14121E] tabular-nums">
                {formatCurrency(totalActiveMrr, currency)}
              </span>
            </div>
          </div>

          <div className="studio-card overflow-hidden">
            {filteredClients.length === 0 ? (
              <div className="p-10 text-center">
                <p className="font-display text-base font-extrabold text-[#14121E]">
                  No matching client accounts
                </p>
                <p className="text-xs text-[#58546B] mt-1">
                  Adjust your filters or onboard a new retainer client.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b-2 border-[#14121E] bg-[var(--studio-soft)] text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                      <th className="py-3 px-4">Client &amp; Industry</th>
                      <th className="py-3 px-4">Primary Contact</th>
                      <th className="py-3 px-4">Status &amp; Health</th>
                      <th className="py-3 px-4 text-right">Monthly Retainer</th>
                      <th className="py-3 px-4 text-right">Hours Burn</th>
                      <th className="py-3 px-4">Account Lead</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y-2 divide-[#14121E]/10 text-sm">
                    {filteredClients.map((client) => {
                      const logged = loggedHoursByClient.get(client.id) ?? 0;
                      const burnPct =
                        client.retainerHours > 0
                          ? Math.round((logged / client.retainerHours) * 100)
                          : 0;
                      return (
                        <tr key={client.id} className="hover:bg-[var(--studio-canvas)] transition-colors">
                          <td className="py-3.5 px-4">
                            <p className="font-bold text-[#14121E]">{client.name}</p>
                            <p className="text-xs text-[#58546B] mt-0.5">
                              {client.industry} · Renews {client.renewalDate || 'TBD'}
                            </p>
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-medium text-[#14121E]">{client.contactName}</p>
                            <p className="text-xs text-[#58546B]">{client.contactEmail || '—'}</p>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="text-xs flex items-center gap-1.5">
                              <span className="rounded border border-[#14121E] bg-white px-2 py-0.5 font-bold capitalize text-[#14121E]">
                                {client.status}
                              </span>
                              <span
                                className={`rounded border border-[#14121E] px-2 py-0.5 font-bold ${
                                  client.health === 'at_risk'
                                    ? 'bg-rose-500 text-white'
                                    : client.health === 'expansion'
                                      ? 'bg-[var(--studio-accent)] text-white'
                                      : 'bg-[var(--studio-pop)] text-[#14121E]'
                                }`}
                              >
                                {client.health === 'at_risk'
                                  ? 'At Risk'
                                  : client.health === 'expansion'
                                    ? 'Expansion'
                                    : 'Healthy'}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-[#14121E]">
                            {formatCurrency(client.monthlyRetainer, currency)}
                            <span className="block text-[11px] font-sans font-medium text-[#58546B] capitalize">
                              {client.billingCycle}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs">
                            <span className={burnPct >= 85 ? 'text-rose-600 font-bold' : 'text-[#14121E] font-bold'}>
                              {logged}h / {client.retainerHours}h
                            </span>
                            <div className="mt-1 ml-auto w-24 h-2 rounded-full border border-[#14121E] bg-white overflow-hidden">
                              <div
                                className={`h-full ${burnPct >= 85 ? 'bg-rose-500' : 'bg-[var(--studio-teal)]'}`}
                                style={{ width: `${Math.min(100, burnPct)}%` }}
                              />
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-[#14121E] font-medium text-xs">
                            {client.accountManager}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditClientModal(client)}
                                aria-label={`Edit client ${client.name}`}
                                className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E] hover:bg-[var(--studio-pop)] transition"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteClient(client.id)}
                                aria-label={`Delete client ${client.name}`}
                                className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E] hover:bg-rose-500 hover:text-white transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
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

      {/* Sub-view 2: Drag-and-Drop Sales Pipeline */}
      {subTab === 'pipeline' && (
        <div className="space-y-4">
          <div className="studio-card-sm px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStageFilter('all')}
                className={`px-3 py-1 text-xs font-bold rounded-lg border-2 transition whitespace-nowrap ${
                  stageFilter === 'all'
                    ? 'border-[#14121E] bg-[var(--studio-pop)] text-[#14121E]'
                    : 'border-transparent text-[#58546B] hover:border-[#14121E]/30 hover:text-[#14121E]'
                }`}
              >
                All Stages
              </button>
              {DEAL_STAGES.map((st) => (
                <button
                  key={st.value}
                  type="button"
                  onClick={() => setStageFilter(st.value)}
                  className={`px-3 py-1 text-xs font-bold rounded-lg border-2 transition whitespace-nowrap ${
                    stageFilter === st.value
                      ? 'border-[#14121E] bg-[var(--studio-pop)] text-[#14121E]'
                      : 'border-transparent text-[#58546B] hover:border-[#14121E]/30 hover:text-[#14121E]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <div className="text-xs font-bold text-[#58546B] flex flex-wrap items-center gap-4">
              <span>
                Open Value:{' '}
                <strong className="font-mono tabular-nums text-[#14121E]">
                  {formatCurrency(pipelineStats.totalOpen, currency)}
                </strong>
              </span>
              <span>
                Weighted Forecast:{' '}
                <strong className="font-mono tabular-nums text-[var(--studio-accent)]">
                  {formatCurrency(pipelineStats.weighted, currency)}
                </strong>
              </span>
            </div>
          </div>

          {pipelineView === 'kanban' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-start">
              {DEAL_STAGES.filter((st) => st.value !== 'lost').map((st) => {
                const colDeals = filteredDeals.filter((d) => d.stage === st.value);
                const colTotal = colDeals.reduce((s, d) => s + d.value, 0);
                const isDropTarget = dragOverStage === st.value;
                return (
                  <div
                    key={st.value}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverStage(st.value);
                    }}
                    onDragLeave={() => setDragOverStage((prev) => (prev === st.value ? null : prev))}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropOnStage(st.value);
                    }}
                    className={`rounded-2xl border-2 border-[#14121E] p-3 space-y-3 transition-colors ${
                      isDropTarget
                        ? 'bg-[var(--studio-soft)] ring-2 ring-[var(--studio-accent)]'
                        : 'bg-white/75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b-2 border-[#14121E]">
                      <span
                        className={`rounded-md border border-[#14121E] px-2 py-0.5 text-xs font-extrabold ${STAGE_ACCENT[st.value]}`}
                      >
                        {st.label} · {colDeals.length}
                      </span>
                      <span className="text-xs font-mono font-bold tabular-nums text-[#14121E]">
                        {formatCurrency(colTotal, currency)}
                      </span>
                    </div>

                    {colDeals.length === 0 ? (
                      <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 py-6 text-center text-xs font-medium text-[#58546B]">
                        Drop deal here
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {colDeals.map((deal) => (
                          <article
                            key={deal.id}
                            draggable
                            onDragStart={() => setDragDealId(deal.id)}
                            onDragEnd={() => {
                              setDragDealId(null);
                              setDragOverStage(null);
                            }}
                            className={`rounded-xl border-2 border-[#14121E] bg-white p-3.5 space-y-2.5 shadow-[3px_3px_0_#14121E] transition hover:-translate-y-0.5 cursor-grab active:cursor-grabbing ${
                              dragDealId === deal.id ? 'opacity-50' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="min-w-0">
                                <h4 className="font-display text-sm font-extrabold text-[#14121E] leading-snug">
                                  {deal.title}
                                </h4>
                                <p className="text-xs font-medium text-[#58546B] mt-0.5 truncate">
                                  {deal.companyName} · {deal.contactName}
                                </p>
                              </div>
                              <GripVertical className="h-4 w-4 text-[#58546B] shrink-0 mt-0.5" />
                            </div>

                            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                              <span className="font-extrabold text-[#14121E]">
                                {formatCurrency(deal.value, currency)}/mo
                              </span>
                              <span className="rounded border border-[#14121E] bg-[var(--studio-soft)] px-1.5 py-0.5 font-bold text-[#14121E]">
                                {deal.probability}%
                              </span>
                            </div>

                            <p className="text-[11px] font-medium text-[#58546B] truncate">
                              {deal.serviceLines.slice(0, 3).join(' · ') || 'Agency Retainer'}
                            </p>

                            <div className="pt-2 border-t-2 border-dashed border-[#14121E]/15 flex flex-wrap items-center justify-between gap-1.5">
                              <select
                                aria-label={`Stage for ${deal.title}`}
                                value={deal.stage}
                                onChange={(e) => {
                                  const nextStage = e.target.value as DealStage;
                                  const match = DEAL_STAGES.find((s) => s.value === nextStage);
                                  void onUpdateDeal(deal.id, {
                                    stage: nextStage,
                                    probability: match ? match.defaultProb : deal.probability,
                                  });
                                }}
                                className="text-[11px] font-bold border-2 border-[#14121E] rounded-md px-1.5 py-0.5 bg-[var(--studio-canvas)] text-[#14121E]"
                              >
                                {DEAL_STAGES.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditDealModal(deal)}
                                  title="Edit Opportunity"
                                  aria-label={`Edit opportunity ${deal.title}`}
                                  className="p-1 text-[#14121E] hover:bg-[var(--studio-pop)] border border-[#14121E] rounded-md transition"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {onOpenChatter && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenChatter({
                                        recordType: 'deal',
                                        recordId: deal.id,
                                        title: deal.title,
                                        subtitle: `${deal.companyName} · ${deal.contactName}`,
                                        statusLabel: deal.stage,
                                        stages: DEAL_STAGES,
                                        currentStage: deal.stage,
                                        onChangeStage: (next) => {
                                          const m = DEAL_STAGES.find((x) => x.value === next);
                                          void onUpdateDeal(deal.id, {
                                            stage: next as DealStage,
                                            probability: m ? m.defaultProb : deal.probability,
                                          });
                                        },
                                        fields: [
                                          { label: 'Company', value: deal.companyName },
                                          { label: 'Contact', value: `${deal.contactName} (${deal.contactEmail || '—'})` },
                                          { label: 'Est. Monthly Value', value: formatCurrency(deal.value, currency) },
                                          { label: 'Probability', value: `${deal.probability}%` },
                                          { label: 'Expected Close', value: deal.expectedCloseDate || '—' },
                                          { label: 'Services', value: deal.serviceLines.join(', ') || '—' },
                                        ],
                                        notes: deal.notes,
                                      })
                                    }
                                    title="Open Form & Chatter"
                                    className="p-1 text-[#14121E] hover:bg-[var(--studio-soft)] border border-[#14121E] rounded-md transition"
                                  >
                                    <MessageSquare className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {onCreateQuotationFromDeal && (
                                  <button
                                    type="button"
                                    onClick={() => onCreateQuotationFromDeal(deal)}
                                    title="Create Quotation in Sales"
                                    className="p-1 text-white bg-[var(--studio-teal)] hover:opacity-90 border border-[#14121E] rounded-md transition"
                                  >
                                    <FileSpreadsheet className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {deal.stage !== 'won' && deal.stage !== 'lost' && (
                                  <button
                                    type="button"
                                    onClick={() => handleConvertDeal(deal)}
                                    title="Convert to Active Client"
                                    className="p-1 text-[#14121E] bg-[var(--studio-pop)] hover:bg-[var(--studio-pop-hover)] border border-[#14121E] rounded-md transition"
                                  >
                                    <UserCheck className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="studio-card overflow-hidden">
              {filteredDeals.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="font-display text-base font-extrabold text-[#14121E]">
                    No deals in this pipeline view
                  </p>
                  <p className="text-xs text-[#58546B] mt-1">
                    Log a new agency pitch or inbound lead to track forecasted MRR.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b-2 border-[#14121E] bg-[var(--studio-soft)] text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                        <th className="py-3 px-4">Opportunity &amp; Scope</th>
                        <th className="py-3 px-4">Prospect</th>
                        <th className="py-3 px-4">Stage</th>
                        <th className="py-3 px-4 text-right">Est. Monthly Value</th>
                        <th className="py-3 px-4 text-right">Weighted</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y-2 divide-[#14121E]/10 text-sm">
                      {filteredDeals.map((deal) => {
                        const weighted = deal.value * (deal.probability / 100);
                        return (
                          <tr key={deal.id} className="hover:bg-[var(--studio-canvas)] transition-colors">
                            <td className="py-3.5 px-4">
                              <p className="font-bold text-[#14121E]">{deal.title}</p>
                              <p className="text-xs text-[#58546B] mt-0.5">
                                {deal.serviceLines.join(' · ') || 'General Retainer'} · Close{' '}
                                {deal.expectedCloseDate || 'TBD'}
                              </p>
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="text-[#14121E] font-bold">{deal.companyName}</p>
                              <p className="text-xs text-[#58546B]">{deal.contactName}</p>
                            </td>
                            <td className="py-3.5 px-4">
                              <select
                                aria-label={`Stage for ${deal.title}`}
                                value={deal.stage}
                                onChange={(e) => {
                                  const nextStage = e.target.value as DealStage;
                                  const match = DEAL_STAGES.find((s) => s.value === nextStage);
                                  void onUpdateDeal(deal.id, {
                                    stage: nextStage,
                                    probability: match ? match.defaultProb : deal.probability,
                                  });
                                }}
                                className="text-xs font-bold border-2 border-[#14121E] rounded-lg px-2 py-1 bg-white text-[#14121E]"
                              >
                                {DEAL_STAGES.map((st) => (
                                  <option key={st.value} value={st.value}>
                                    {st.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-[#14121E]">
                              {formatCurrency(deal.value, currency)}
                              <span className="block text-[11px] text-[#58546B]">
                                {deal.probability}% prob
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums font-extrabold text-[var(--studio-accent)]">
                              {formatCurrency(weighted, currency)}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditDealModal(deal)}
                                  className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E] hover:bg-[var(--studio-pop)] transition"
                                  title="Edit deal"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {onCreateQuotationFromDeal && (
                                  <button
                                    type="button"
                                    onClick={() => onCreateQuotationFromDeal(deal)}
                                    className="studio-btn-outline px-2.5 py-1 text-xs"
                                  >
                                    <FileSpreadsheet className="w-3.5 h-3.5" />
                                    Quote
                                  </button>
                                )}
                                {deal.stage !== 'won' && deal.stage !== 'lost' && (
                                  <button
                                    type="button"
                                    onClick={() => handleConvertDeal(deal)}
                                    className="studio-btn-pop px-2.5 py-1 text-xs"
                                  >
                                    <UserCheck className="w-3.5 h-3.5" />
                                    Convert
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onDeleteDeal(deal.id)}
                                  aria-label={`Delete deal ${deal.title}`}
                                  className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E] hover:bg-rose-500 hover:text-white transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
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
          )}
        </div>
      )}

      {/* Client Create/Edit Modal */}
      <Modal
        open={clientModalOpen}
        title={editingClient ? `Edit Client — ${editingClient.name}` : 'Onboard New Client'}
        subtitle="Configure retainer fees, monthly hour caps, and account ownership."
        onClose={() => setClientModalOpen(false)}
      >
        <form onSubmit={handleSaveClient} className="space-y-4" noValidate>
          {clientError && (
            <div
              role="alert"
              className="p-3 text-xs font-bold text-rose-800 bg-rose-50 border-2 border-rose-500 rounded-xl"
            >
              {clientError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cli-name" className="block text-xs font-bold text-[#14121E] mb-1">
                Company Name *
              </label>
              <input
                id="cli-name"
                type="text"
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                placeholder="e.g., Acme Digital"
                className="studio-input"
              />
            </div>
            <div>
              <label htmlFor="cli-industry" className="block text-xs font-bold text-[#14121E] mb-1">
                Industry *
              </label>
              <input
                id="cli-industry"
                type="text"
                value={cIndustry}
                onChange={(e) => setCIndustry(e.target.value)}
                placeholder="e.g., Consumer Electronics"
                className="studio-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cli-contact" className="block text-xs font-bold text-[#14121E] mb-1">
                Primary Contact *
              </label>
              <input
                id="cli-contact"
                type="text"
                value={cContact}
                onChange={(e) => setCContact(e.target.value)}
                placeholder="e.g., Rachel Kim"
                className="studio-input"
              />
            </div>
            <div>
              <label htmlFor="cli-email" className="block text-xs font-bold text-[#14121E] mb-1">
                Contact Email
              </label>
              <input
                id="cli-email"
                type="email"
                value={cEmail}
                onChange={(e) => setCEmail(e.target.value)}
                placeholder="rachel@solstice.co"
                className="studio-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="cli-retainer" className="block text-xs font-bold text-[#14121E] mb-1">
                Monthly Retainer ({currency}) *
              </label>
              <input
                id="cli-retainer"
                type="number"
                min="0"
                step="100"
                value={cRetainer}
                onChange={(e) => setCRetainer(e.target.value)}
                className="studio-input font-mono tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="cli-hours" className="block text-xs font-bold text-[#14121E] mb-1">
                Included Hours / Mo *
              </label>
              <input
                id="cli-hours"
                type="number"
                min="0"
                step="1"
                value={cHours}
                onChange={(e) => setCHours(e.target.value)}
                className="studio-input font-mono tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="cli-cycle" className="block text-xs font-bold text-[#14121E] mb-1">
                Billing Cycle
              </label>
              <select
                id="cli-cycle"
                value={cCycle}
                onChange={(e) => setCCycle(e.target.value as BillingCycle)}
                className="studio-input"
              >
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="project">Project</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="cli-status" className="block text-xs font-bold text-[#14121E] mb-1">
                Account Status
              </label>
              <select
                id="cli-status"
                value={cStatus}
                onChange={(e) => setCStatus(e.target.value as ClientStatus)}
                className="studio-input"
              >
                <option value="active">Active</option>
                <option value="onboarding">Onboarding</option>
                <option value="paused">Paused</option>
                <option value="churned">Churned</option>
              </select>
            </div>
            <div>
              <label htmlFor="cli-health" className="block text-xs font-bold text-[#14121E] mb-1">
                Account Health
              </label>
              <select
                id="cli-health"
                value={cHealth}
                onChange={(e) => setCHealth(e.target.value as ClientHealth)}
                className="studio-input"
              >
                <option value="healthy">Healthy</option>
                <option value="expansion">Expansion Ready</option>
                <option value="at_risk">At Risk</option>
              </select>
            </div>
            <div>
              <label htmlFor="cli-renewal" className="block text-xs font-bold text-[#14121E] mb-1">
                Renewal Date
              </label>
              <input
                id="cli-renewal"
                type="date"
                value={cRenewal}
                onChange={(e) => setCRenewal(e.target.value)}
                className="studio-input font-mono"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cli-manager" className="block text-xs font-bold text-[#14121E] mb-1">
              Account Manager *
            </label>
            <input
              id="cli-manager"
              type="text"
              value={cManager}
              onChange={(e) => setCManager(e.target.value)}
              className="studio-input"
            />
          </div>

          <div>
            <label htmlFor="cli-notes" className="block text-xs font-bold text-[#14121E] mb-1">
              Scope &amp; SLA Notes
            </label>
            <textarea
              id="cli-notes"
              rows={2}
              value={cNotes}
              onChange={(e) => setCNotes(e.target.value)}
              className="studio-input"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t-2 border-[#14121E]/10">
            <button
              type="button"
              onClick={() => setClientModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="studio-btn-primary px-5 py-2 text-xs disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingClient ? 'Save Changes' : 'Create Client'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Deal Modal */}
      <Modal
        open={dealModalOpen}
        title={editingDeal ? `Edit Opportunity — ${editingDeal.title}` : 'New Sales Opportunity'}
        subtitle="Track prospective retainers, service mix, and weighted pipeline revenue."
        onClose={() => setDealModalOpen(false)}
      >
        <form onSubmit={handleSaveDeal} className="space-y-4" noValidate>
          {dealError && (
            <div
              role="alert"
              className="p-3 text-xs font-bold text-rose-800 bg-rose-50 border-2 border-rose-500 rounded-xl"
            >
              {dealError}
            </div>
          )}

          <div>
            <label htmlFor="deal-title" className="block text-xs font-bold text-[#14121E] mb-1">
              Opportunity Title *
            </label>
            <input
              id="deal-title"
              type="text"
              value={dTitle}
              onChange={(e) => setDTitle(e.target.value)}
              placeholder="e.g., Q1 Full-Funnel Paid Media & Creative"
              className="studio-input"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="deal-company" className="block text-xs font-bold text-[#14121E] mb-1">
                Prospect Company *
              </label>
              <input
                id="deal-company"
                type="text"
                value={dCompany}
                onChange={(e) => setDCompany(e.target.value)}
                placeholder="e.g., Atlas Robotics"
                className="studio-input"
              />
            </div>
            <div>
              <label htmlFor="deal-contact" className="block text-xs font-bold text-[#14121E] mb-1">
                Primary Contact *
              </label>
              <input
                id="deal-contact"
                type="text"
                value={dContact}
                onChange={(e) => setDContact(e.target.value)}
                placeholder="e.g., Maya Patel"
                className="studio-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="deal-stage" className="block text-xs font-bold text-[#14121E] mb-1">
                Pipeline Stage
              </label>
              <select
                id="deal-stage"
                value={dStage}
                onChange={(e) => {
                  const next = e.target.value as DealStage;
                  setDStage(next);
                  const match = DEAL_STAGES.find((s) => s.value === next);
                  if (match) setDProb(String(match.defaultProb));
                }}
                className="studio-input"
              >
                {DEAL_STAGES.map((st) => (
                  <option key={st.value} value={st.value}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="deal-val" className="block text-xs font-bold text-[#14121E] mb-1">
                Est. Monthly Value ({currency})
              </label>
              <input
                id="deal-val"
                type="number"
                min="0"
                step="500"
                value={dValue}
                onChange={(e) => setDValue(e.target.value)}
                className="studio-input font-mono tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="deal-prob" className="block text-xs font-bold text-[#14121E] mb-1">
                Win Probability (%)
              </label>
              <input
                id="deal-prob"
                type="number"
                min="0"
                max="100"
                value={dProb}
                onChange={(e) => setDProb(e.target.value)}
                className="studio-input font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="deal-email" className="block text-xs font-bold text-[#14121E] mb-1">
                Contact Email
              </label>
              <input
                id="deal-email"
                type="email"
                value={dEmail}
                onChange={(e) => setDEmail(e.target.value)}
                className="studio-input"
              />
            </div>
            <div>
              <label htmlFor="deal-close" className="block text-xs font-bold text-[#14121E] mb-1">
                Expected Close Date
              </label>
              <input
                id="deal-close"
                type="date"
                value={dCloseDate}
                onChange={(e) => setDCloseDate(e.target.value)}
                className="studio-input font-mono"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-bold text-[#14121E] mb-2">Proposed Service Lines</span>
            <div className="flex flex-wrap gap-1.5">
              {SERVICE_LINE_OPTIONS.map((svc) => {
                const selected = dServices.includes(svc);
                return (
                  <button
                    key={svc}
                    type="button"
                    onClick={() => toggleServiceLine(svc)}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg border-2 border-[#14121E] transition ${
                      selected
                        ? 'bg-[var(--studio-pop)] text-[#14121E] shadow-[2px_2px_0_#14121E]'
                        : 'bg-white text-[#58546B] hover:bg-[var(--studio-soft)]'
                    }`}
                  >
                    {svc}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="deal-notes" className="block text-xs font-bold text-[#14121E] mb-1">
              Discovery &amp; Pitch Notes
            </label>
            <textarea
              id="deal-notes"
              rows={2}
              value={dNotes}
              onChange={(e) => setDNotes(e.target.value)}
              className="studio-input"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t-2 border-[#14121E]/10">
            <button
              type="button"
              onClick={() => setDealModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="studio-btn-primary px-5 py-2 text-xs disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingDeal ? 'Save Opportunity' : 'Create Opportunity'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
