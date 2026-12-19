import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BellRing,
  FileSpreadsheet,
  GripVertical,
  Kanban,
  KeyRound,
  List,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Table2,
  UserCheck,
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
  DealStage,
  DeliverableTask,
  FollowUpReminder,
  HelpdeskTicket,
  Invoice,
  LeadContact,
  LeadRoutingRule,
  Quotation,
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
import { computeCrmPivotMatrix, type CrmPivotGroupBy } from '../utils/odooFeatures';
import { Modal } from './Modal';
import type { ChatterRecordContext } from './OdooChatterDrawer';
import {
  FollowUpRemindersPanel,
  type FollowUpReminderPrefill,
} from './FollowUpRemindersPanel';
import { LeadContactSheetView } from './LeadContactSheetView';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { ClientDetailPanel } from './ClientDetailPanel';
import { OwnerUniqueIdLookupModal } from './OwnerUniqueIdLookupModal';
import type { AutomationConfig } from '../utils/automationEngine';
import {
  generateUniqueRecordCode,
  getEffectiveUniqueCode,
} from '../utils/uniqueIdLookup';
import {
  ACTIVITY_PLAN_PRESETS,
  buildPlanReminders,
  computeDealActivityBadges,
  encodeLostReasonNote,
  LOST_REASONS,
  predictDealProbability,
} from '../utils/crmEnterpriseSuite';
import { CrmInsightsTab } from './CrmInsightsTab';
import type { LeaveRequest, SalesPerformanceRecord, TeamMember } from '../types/erp';
import { CalendarPlus, Sparkles, Trophy } from 'lucide-react';

interface CrmPipelineViewProps {
  ownerId: string;
  agencyName?: string;
  currency: CurrencyCode;
  currentUserName?: string;
  isOwner?: boolean;
  onBack?: () => void;
  automationConfig?: AutomationConfig;
  repPool?: string[];
  onLogCallClick?: (targetName: string) => void;
  clients: Client[];
  deals: Deal[];
  leadContacts: LeadContact[];
  followUpReminders?: FollowUpReminder[];
  salesPerformance?: SalesPerformanceRecord[];
  teamMembers?: TeamMember[];
  leaveRequests?: LeaveRequest[];
  timeEntries: TimeEntry[];
  quotations?: Quotation[];
  campaigns?: Campaign[];
  tasks?: DeliverableTask[];
  invoices?: Invoice[];
  tickets?: HelpdeskTicket[];
  chatterLogs?: ChatterLog[];
  onCreateClient: (client: Client) => Promise<void>;
  onUpdateClient: (id: string, patch: Partial<Client>) => Promise<void>;
  onDeleteClient: (id: string) => Promise<void>;
  onCreateDeal: (deal: Deal) => Promise<void>;
  onConvertLeadToClientBundle?: (lead: LeadContact) => Promise<void>;
  onUpdateDeal: (id: string, patch: Partial<Deal>) => Promise<void>;
  onDeleteDeal: (id: string) => Promise<void>;
  onDeleteQuotation?: (id: string) => void;
  onDeleteTask?: (id: string) => Promise<void>;
  onDeleteInvoice?: (id: string) => Promise<void>;
  onDeleteTicket?: (id: string) => void;
  onDeleteChatterLog?: (id: string) => void;
  onAddClientNote?: (client: Client, noteText: string) => void;
  onQuickCreateInvoiceForClient?: (client: Client) => Promise<void>;
  onOpenPortal?: (clientId: string) => void;
  onCreateLeadContact: (lead: LeadContact) => Promise<void>;
  onBulkCreateLeadContacts: (leads: LeadContact[]) => Promise<void>;
  onUpdateLeadContact: (id: string, patch: Partial<LeadContact>) => Promise<void>;
  onBulkUpdateLeadContacts?: (
    updates: Array<{ id: string; patch: Partial<LeadContact> }>,
  ) => Promise<void>;
  onDeleteLeadContact: (id: string) => Promise<void>;
  leadRoutingRules?: LeadRoutingRule[];
  onCreateLeadRoutingRule?: (rule: LeadRoutingRule) => Promise<void>;
  onUpdateLeadRoutingRule?: (id: string, patch: Partial<LeadRoutingRule>) => Promise<void>;
  onDeleteLeadRoutingRule?: (id: string) => Promise<void>;
  onCreateFollowUpReminder: (reminder: FollowUpReminder) => Promise<void>;
  onUpdateFollowUpReminder: (id: string, patch: Partial<FollowUpReminder>) => Promise<void>;
  onDeleteFollowUpReminder: (id: string) => Promise<void>;
  onConvertDealToClient: (deal: Deal, newClient: Client) => Promise<void>;
  onCreateQuotationFromDeal?: (deal: Deal) => void;
  onOpenChatter?: (ctx: ChatterRecordContext) => void;
  onCreateTaskFromCallTip?: (payload: {
    clientId: string;
    businessName: string;
    title: string;
    notes: string;
    dueDate: string;
  }) => Promise<void> | void;
  onNotify?: (msg: string) => void;
  initialSubTab?: 'pipeline' | 'clients' | 'sheet' | 'reminders' | 'insights';
  onSubTabChange?: (tab: 'pipeline' | 'clients' | 'sheet' | 'reminders') => void;
  hasMoreLeads?: boolean;
  loadingMoreLeads?: boolean;
  onLoadMoreLeads?: () => void;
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
  agencyName = 'Desi Muchads',
  currency,
  currentUserName = '',
  isOwner = false,
  onBack,
  automationConfig,
  repPool = [],
  onLogCallClick,
  clients,
  deals,
  leadContacts,
  followUpReminders = [],
  salesPerformance = [],
  teamMembers = [],
  leaveRequests = [],
  timeEntries,
  quotations = [],
  campaigns = [],
  tasks = [],
  invoices = [],
  tickets = [],
  chatterLogs = [],
  onCreateClient,
  onUpdateClient,
  onDeleteClient,
  onCreateDeal,
  onConvertLeadToClientBundle,
  onUpdateDeal,
  onDeleteDeal,
  onDeleteQuotation,
  onDeleteTask,
  onDeleteInvoice,
  onDeleteTicket,
  onDeleteChatterLog,
  onAddClientNote,
  onQuickCreateInvoiceForClient,
  onOpenPortal,
  onCreateLeadContact,
  onBulkCreateLeadContacts,
  onUpdateLeadContact,
  onBulkUpdateLeadContacts,
  onDeleteLeadContact,
  leadRoutingRules = [],
  onCreateLeadRoutingRule,
  onUpdateLeadRoutingRule,
  onDeleteLeadRoutingRule,
  onCreateFollowUpReminder,
  onUpdateFollowUpReminder,
  onDeleteFollowUpReminder,
  onConvertDealToClient,
  onCreateQuotationFromDeal,
  onOpenChatter,
  onCreateTaskFromCallTip,
  onNotify,
  initialSubTab,
  onSubTabChange,
  hasMoreLeads = false,
  loadingMoreLeads = false,
  onLoadMoreLeads,
}: CrmPipelineViewProps) {
  const [subTab, setSubTab] = useState<'pipeline' | 'clients' | 'sheet' | 'reminders' | 'insights'>(
    initialSubTab ?? 'pipeline',
  );
  const [pendingReminderPrefill, setPendingReminderPrefill] =
    useState<FollowUpReminderPrefill | null>(null);
  const [lostDealTarget, setLostDealTarget] = useState<Deal | null>(null);
  const [lostReason, setLostReason] = useState<string>(LOST_REASONS[0]);
  const [lostCompetitor, setLostCompetitor] = useState('');
  const [lostDetail, setLostDetail] = useState('');
  const [planDealTarget, setPlanDealTarget] = useState<Deal | null>(null);
  const [planPresetId, setPlanPresetId] = useState<string>(ACTIVITY_PLAN_PRESETS[0].id);
  const [probReasons, setProbReasons] = useState<string[]>([]);
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const switchSubTab = (next: 'pipeline' | 'clients' | 'sheet' | 'reminders' | 'insights') => {
    setSubTab(next);
    if (next !== 'insights') {
      onSubTabChange?.(next);
    }
  };

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const activeRemindersCount = useMemo(
    () => followUpReminders.filter((r) => r.status !== 'completed').length,
    [followUpReminders],
  );
  const [pipelineView, setPipelineView] = useState<'kanban' | 'list' | 'pivot'>('kanban');
  const [pivotGroupBy, setPivotGroupBy] = useState<CrmPivotGroupBy>('stage');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ClientStatus>('all');
  const [stageFilter, setStageFilter] = useState<'all' | DealStage>('all');
  const [dragDealId, setDragDealId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<DealStage | null>(null);

  // Client 360° Panel, Owner ID Lookup & Bulk multi-select state
  const [detailClientId, setDetailClientId] = useState<string | null>(null);
  const [ownerLookupOpen, setOwnerLookupOpen] = useState(false);
  const [ownerLookupQuery, setOwnerLookupQuery] = useState('');
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [selectedDealIds, setSelectedDealIds] = useState<string[]>([]);
  const [bulkDealStage, setBulkDealStage] = useState<DealStage>('proposal');
  const [bulkClientStatus, setBulkClientStatus] = useState<ClientStatus>('active');

  // Client Modal state
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [cName, setCName] = useState('');
  const [cIndustry, setCIndustry] = useState('');
  const [cContact, setCContact] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cWebsite, setCWebsite] = useState('');
  const [cGstin, setCGstin] = useState('');
  const [cAddress, setCAddress] = useState('');
  const [cStatus, setCStatus] = useState<ClientStatus>('active');
  const [cHealth, setCHealth] = useState<ClientHealth>('healthy');
  const [cRetainer, setCRetainer] = useState('45000');
  const [cHours, setCHours] = useState('40');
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
  const [dValue, setDValue] = useState('45000');
  const [dProb, setDProb] = useState('30');
  const [dCloseDate, setDCloseDate] = useState('2027-01-31');
  const [dServices, setDServices] = useState<string[]>(['Paid Social', 'Paid Search']);
  const [dNotes, setDNotes] = useState('');

  const detailClient = useMemo(
    () => (detailClientId ? clients.find((c) => c.id === detailClientId) ?? null : null),
    [detailClientId, clients],
  );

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
      const code = getEffectiveUniqueCode('CL', c).toLowerCase();
      return (
        code.includes(q) ||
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
      const code = getEffectiveUniqueCode('PL', d).toLowerCase();
      return (
        code.includes(q) ||
        d.title.toLowerCase().includes(q) ||
        d.companyName.toLowerCase().includes(q) ||
        d.contactName.toLowerCase().includes(q)
      );
    });
  }, [deals, search, stageFilter]);

  const pipelineStats = useMemo(() => computeWeightedPipeline(deals), [deals]);
  const pivotMatrix = useMemo(
    () => computeCrmPivotMatrix(filteredDeals, pivotGroupBy),
    [filteredDeals, pivotGroupBy],
  );

  const openNewClientModal = () => {
    setEditingClient(null);
    setClientError(null);
    setCName('');
    setCIndustry('');
    setCContact('');
    setCEmail('');
    setCPhone('');
    setCWebsite('');
    setCGstin('');
    setCAddress('');
    setCStatus('active');
    setCHealth('healthy');
    setCRetainer('45000');
    setCHours('40');
    setCCycle('monthly');
    setCManager(currentUserName || '');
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
    setCPhone(client.contactPhone ?? '');
    setCWebsite(client.website ?? '');
    setCGstin(client.gstin ?? '');
    setCAddress(client.billingAddress ?? '');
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
      const commonFields = {
        name: sanitizeText(cName, BLUEPRINT_LIMITS.nameMax),
        industry: sanitizeText(cIndustry, 80),
        contactName: sanitizeText(cContact, 100),
        contactEmail: sanitizeText(cEmail, BLUEPRINT_LIMITS.emailMax),
        contactPhone: sanitizeText(cPhone, 40),
        website: sanitizeText(cWebsite, 240),
        gstin: sanitizeText(cGstin.toUpperCase(), 40),
        billingAddress: sanitizeText(cAddress, 300),
        status: cStatus,
        health: cHealth,
        monthlyRetainer: retainerNum,
        retainerHours: hoursNum,
        billingCycle: cCycle,
        accountManager: sanitizeText(cManager, 100) || 'Unassigned',
        renewalDate: sanitizeText(cRenewal, 20),
        notes: sanitizeText(cNotes, BLUEPRINT_LIMITS.notesMax),
      };
      if (editingClient) {
        await onUpdateClient(editingClient.id, {
          ...commonFields,
          uniqueCode: editingClient.uniqueCode || getEffectiveUniqueCode('CL', editingClient),
        });
      } else {
        const existingClientCodes = clients.map((c) => getEffectiveUniqueCode('CL', c));
        const record: Client = {
          id: generateSafeId('cli'),
          ownerId,
          uniqueCode: generateUniqueRecordCode('CL', existingClientCodes),
          ...commonFields,
        };
        await onCreateClient(record);
      }
      setClientModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const openNewDealModal = (prefillClient?: Client) => {
    setEditingDeal(null);
    setDealError(null);
    setDTitle(prefillClient ? `${prefillClient.name} — Growth Expansion` : '');
    setDCompany(prefillClient?.name ?? '');
    setDContact(prefillClient?.contactName ?? '');
    setDEmail(prefillClient?.contactEmail ?? '');
    setDStage('discovery');
    setDValue(String(prefillClient?.monthlyRetainer || 45000));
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
        await onUpdateDeal(editingDeal.id, {
          ...payload,
          uniqueCode: editingDeal.uniqueCode || getEffectiveUniqueCode('PL', editingDeal),
        });
      } else {
        const existingDealCodes = deals.map((d) => getEffectiveUniqueCode('PL', d));
        await onCreateDeal({
          id: generateSafeId('deal'),
          ownerId,
          uniqueCode: generateUniqueRecordCode('PL', existingDealCodes),
          ...payload,
        });
      }
      setDealModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const requestStageChange = (deal: Deal, targetStage: DealStage) => {
    if (targetStage === 'lost' && deal.stage !== 'lost') {
      setLostDealTarget(deal);
      setLostReason(LOST_REASONS[0]);
      setLostCompetitor('');
      setLostDetail('');
      return;
    }
    const stageMeta = DEAL_STAGES.find((s) => s.value === targetStage);
    void onUpdateDeal(deal.id, {
      stage: targetStage,
      probability: stageMeta ? stageMeta.defaultProb : deal.probability,
    });
  };

  const handleConfirmLostReason = async () => {
    if (!lostDealTarget) return;
    const nextNotes = encodeLostReasonNote(
      lostDealTarget.notes,
      lostReason,
      lostCompetitor,
      lostDetail,
    );
    await onUpdateDeal(lostDealTarget.id, {
      stage: 'lost',
      probability: 0,
      notes: nextNotes,
    });
    onNotify?.(`Archived ${lostDealTarget.title} as Lost (${lostReason})`);
    setLostDealTarget(null);
  };

  const handleApplyActivityPlan = async () => {
    if (!planDealTarget) return;
    const items = buildPlanReminders(
      planPresetId,
      planDealTarget,
      ownerId,
      currentUserName || repPool[0] || 'Unassigned',
      currentUserName || 'Owner',
      todayIso,
    );
    for (const item of items) {
      await onCreateFollowUpReminder({
        id: generateSafeId('rem'),
        ...item,
      });
    }
    onNotify?.(`Queued ${items.length} activity plan steps for ${planDealTarget.companyName}!`);
    setPlanDealTarget(null);
  };

  const handleDropOnStage = (targetStage: DealStage) => {
    if (!dragDealId) return;
    const found = deals.find((d) => d.id === dragDealId);
    setDragDealId(null);
    setDragOverStage(null);
    if (!found || found.stage === targetStage) return;
    requestStageChange(found, targetStage);
  };

  const handleConvertDeal = async (deal: Deal) => {
    const existingClientCodes = clients.map((c) => getEffectiveUniqueCode('CL', c));
    const newClient: Client = {
      id: generateSafeId('cli'),
      ownerId,
      uniqueCode: generateUniqueRecordCode('CL', existingClientCodes),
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
      notes: `Converted from deal (${getEffectiveUniqueCode('PL', deal)}): ${deal.title}. Services: ${deal.serviceLines.join(', ')}`.slice(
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
        <div className="flex flex-wrap items-center gap-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Go back from CRM"
              className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          )}
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[var(--studio-canvas)] border-2 border-[#14121E] rounded-xl max-w-full">
            <button
              type="button"
              onClick={() => switchSubTab('pipeline')}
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
              onClick={() => switchSubTab('clients')}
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
              onClick={() => switchSubTab('sheet')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-extrabold rounded-lg transition whitespace-nowrap ${
                subTab === 'sheet'
                  ? 'bg-[#14121E] text-[var(--studio-pop)]'
                  : 'text-[#14121E] hover:bg-white'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Lead Datasheet ({leadContacts.length})
            </button>
            <button
              type="button"
              onClick={() => switchSubTab('reminders')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-extrabold rounded-lg transition whitespace-nowrap ${
                subTab === 'reminders'
                  ? 'bg-[#14121E] text-[var(--studio-pop)]'
                  : 'text-[#14121E] hover:bg-white'
              }`}
            >
              <BellRing className="w-3.5 h-3.5" />
              Call Reminders ({activeRemindersCount})
            </button>
            <button
              type="button"
              onClick={() => switchSubTab('insights')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-extrabold rounded-lg transition whitespace-nowrap ${
                subTab === 'insights'
                  ? 'bg-[#14121E] text-[var(--studio-pop)]'
                  : 'text-[#14121E] hover:bg-white'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              Insights &amp; Funnel
            </button>
          </div>
          {isOwner && (
            <button
              type="button"
              onClick={() => {
                setOwnerLookupQuery('');
                setOwnerLookupOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#EDE9FE] px-3 py-1.5 text-xs font-extrabold text-[#4C1D95] hover:bg-[#D7FF40] hover:text-[#14121E] transition whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Owner ID Lookup
            </button>
          )}
          <span className="hidden 2xl:inline text-xs font-medium text-[#58546B]">
            {subTab === 'pipeline'
              ? 'Drag cards across columns to advance opportunities'
              : subTab === 'clients'
                ? 'Track retainer caps, health, and renewal dates'
                : subTab === 'sheet'
                  ? 'Upload CSV, Excel, PDF, Word & any lead doc — call any lead in 1 click'
                  : 'Timed calling reminders with what the client said — alerts Admins & Owners'}
          </span>
        </div>

        {subTab !== 'reminders' && subTab !== 'sheet' && (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-[#58546B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={subTab === 'clients' ? 'Search clients or DM-CL ID...' : 'Search deals or DM-PL ID...'}
                aria-label="Search CRM records"
                className="studio-input !pl-9 !py-1.5 !w-56 !text-xs"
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
                    title="Kanban Board"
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
                    title="List & Bulk Actions"
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                      pipelineView === 'list'
                        ? 'bg-[#14121E] text-[var(--studio-pop)]'
                        : 'text-[#14121E]'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPipelineView('pivot')}
                    aria-label="Pipeline Pivot Matrix view"
                    title="Odoo Pivot Revenue Analysis"
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                      pipelineView === 'pivot'
                        ? 'bg-[#14121E] text-[var(--studio-pop)]'
                        : 'text-[#14121E]'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => openNewDealModal()}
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

      {/* Sub-view 0: Lead Datasheet & 1-Click Caller */}
      {subTab === 'sheet' && (
        <LeadContactSheetView
          ownerId={ownerId}
          agencyName={agencyName}
          currency={currency}
          currentUserName={currentUserName}
          leadContacts={leadContacts}
          existingDeals={deals}
          automationConfig={automationConfig}
          repPool={repPool}
          teamMembers={teamMembers}
          leaveRequests={leaveRequests}
          leadRoutingRules={leadRoutingRules}
          onCreateLeadRoutingRule={onCreateLeadRoutingRule}
          onUpdateLeadRoutingRule={onUpdateLeadRoutingRule}
          onDeleteLeadRoutingRule={onDeleteLeadRoutingRule}
          onLogCallClick={(lead) => onLogCallClick?.(lead.businessName)}
          onCreateLeadContact={onCreateLeadContact}
          onBulkCreateLeadContacts={onBulkCreateLeadContacts}
          onUpdateLeadContact={onUpdateLeadContact}
          onBulkUpdateLeadContacts={onBulkUpdateLeadContacts}
          onDeleteLeadContact={onDeleteLeadContact}
          onCreateDeal={onCreateDeal}
          onConvertLeadToClientBundle={onConvertLeadToClientBundle}
          onScheduleFollowUp={(prefill) => {
            setPendingReminderPrefill(prefill);
            setSubTab('reminders');
          }}
          hasMore={hasMoreLeads}
          loadingMore={loadingMoreLeads}
          onLoadMore={onLoadMoreLeads}
          onNotify={onNotify}
        />
      )}

      {/* Sub-view 1: Timed Follow-Up & Calling Reminders */}
      {subTab === 'reminders' && (
        <FollowUpRemindersPanel
          ownerId={ownerId}
          agencyName={agencyName}
          currentUserName={currentUserName}
          reminders={followUpReminders}
          leadContacts={leadContacts}
          clients={clients}
          automationConfig={automationConfig}
          onLogCallClick={onLogCallClick}
          pendingPrefill={pendingReminderPrefill}
          onConsumedPrefill={() => setPendingReminderPrefill(null)}
          onCreateReminder={onCreateFollowUpReminder}
          onUpdateReminder={onUpdateFollowUpReminder}
          onDeleteReminder={onDeleteFollowUpReminder}
          onCreateTaskFromCallTip={onCreateTaskFromCallTip}
          onNotify={onNotify}
        />
      )}

      {/* Sub-view: Cohort Funnel, Lost Reasons, Unattended Leads & Sales Gamification */}
      {subTab === 'insights' && (
        <CrmInsightsTab
          currency={currency}
          leads={leadContacts}
          deals={deals}
          reminders={followUpReminders}
          salesPerformance={salesPerformance}
          todayIso={todayIso}
          onQuickFollowUpLead={(lead) => {
            setPendingReminderPrefill({
              leadId: lead.id,
              businessName: lead.businessName,
              contactName: lead.contactPerson,
              phone: lead.phone,
              clientRemarks: lead.notes || 'Initial discovery call',
            });
            setSubTab('reminders');
          }}
          onOpenDeal={(deal) => openEditDealModal(deal)}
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

          {/* Bulk Action Bar for Selected Clients */}
          {selectedClientIds.length > 0 && (
            <div className="studio-card-sm bg-[#14121E] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-extrabold text-[#D7FF40]">
                {selectedClientIds.length} client{selectedClientIds.length > 1 ? 's' : ''} selected
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={bulkClientStatus}
                  onChange={(e) => setBulkClientStatus(e.target.value as ClientStatus)}
                  aria-label="Bulk status for selected clients"
                  className="rounded-lg border-2 border-[#D7FF40] bg-[#1F1C2E] px-2 py-1 text-xs font-bold text-white"
                >
                  <option value="active">Set Active</option>
                  <option value="onboarding">Set Onboarding</option>
                  <option value="paused">Set Paused</option>
                  <option value="churned">Set Churned</option>
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    for (const cid of selectedClientIds) {
                      await onUpdateClient(cid, { status: bulkClientStatus });
                    }
                    onNotify?.(`Updated status to ${bulkClientStatus} for ${selectedClientIds.length} client(s).`);
                    setSelectedClientIds([]);
                  }}
                  className="rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1 text-xs font-extrabold text-[#14121E]"
                >
                  Apply Status
                </button>
                <ConfirmDeleteButton
                  ariaLabel={`Delete ${selectedClientIds.length} selected clients`}
                  label={`Delete (${selectedClientIds.length})`}
                  confirmLabel="Delete Selected?"
                  onConfirm={async () => {
                    const ids = [...selectedClientIds];
                    for (const cid of ids) {
                      await onDeleteClient(cid);
                    }
                    setSelectedClientIds([]);
                  }}
                />
                <button
                  type="button"
                  onClick={() => setSelectedClientIds([])}
                  className="text-xs font-bold text-white/75 hover:text-white px-2"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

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
                      <th className="py-3 px-3 w-10">
                        <input
                          type="checkbox"
                          aria-label="Select all clients"
                          checked={
                            filteredClients.length > 0 &&
                            filteredClients.every((c) => selectedClientIds.includes(c.id))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedClientIds(filteredClients.map((c) => c.id));
                            } else {
                              setSelectedClientIds([]);
                            }
                          }}
                          className="h-4 w-4 accent-[#7C3AED]"
                        />
                      </th>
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
                      const isChecked = selectedClientIds.includes(client.id);
                      return (
                        <tr
                          key={client.id}
                          className={`transition-colors ${
                            isChecked ? 'bg-[#D7FF40]/20' : 'hover:bg-[var(--studio-canvas)]'
                          }`}
                        >
                          <td className="py-3.5 px-3">
                            <input
                              type="checkbox"
                              aria-label={`Select client ${client.name}`}
                              checked={isChecked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedClientIds((prev) => [...prev, client.id]);
                                } else {
                                  setSelectedClientIds((prev) => prev.filter((id) => id !== client.id));
                                }
                              }}
                              className="h-4 w-4 accent-[#7C3AED]"
                            />
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex flex-col items-start gap-1">
                              <span
                                className="inline-flex items-center gap-1 rounded border border-[#14121E] bg-[#F5F2EB] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#14121E]"
                              >
                                {getEffectiveUniqueCode('CL', client)}
                              </span>
                              <button
                                type="button"
                                onClick={() => setDetailClientId(client.id)}
                                className="text-left group"
                              >
                                <p className="font-bold text-[#14121E] group-hover:text-[#7C3AED] group-hover:underline">
                                  {client.name}
                                </p>
                                <p className="text-xs text-[#58546B] mt-0.5">
                                  {client.industry} · Renews {client.renewalDate || 'TBD'}
                                </p>
                              </button>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-medium text-[#14121E]">{client.contactName}</p>
                            <p className="text-xs text-[#58546B]">
                              {client.contactPhone || client.contactEmail || '—'}
                            </p>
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
                                      ? 'bg-[var(--studio-accent)] text-[var(--studio-accent-fg)]'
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
                                onClick={() => setDetailClientId(client.id)}
                                title="Open Client 360° Details & Retainer Adjuster"
                                className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95 transition whitespace-nowrap"
                              >
                                <SlidersHorizontal className="w-3 h-3" />
                                <span>360°</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditClientModal(client)}
                                aria-label={`Edit client ${client.name}`}
                                className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E] hover:bg-[var(--studio-pop)] transition"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <ConfirmDeleteButton
                                ariaLabel={`Delete client ${client.name}`}
                                onConfirm={() => onDeleteClient(client.id)}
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
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const code = getEffectiveUniqueCode('PL', deal);
                                    if (isOwner) {
                                      setOwnerLookupQuery(code);
                                      setOwnerLookupOpen(true);
                                    } else {
                                      void navigator.clipboard?.writeText(code);
                                      onNotify?.(`Copied Pipeline ID: ${code}`);
                                    }
                                  }}
                                  title={isOwner ? 'Inspect full Owner dossier by Unique ID' : 'Copy Unique Pipeline ID'}
                                  className="mb-1 inline-flex items-center gap-1 rounded border border-[#14121E] bg-[#F5F2EB] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition"
                                >
                                  <KeyRound className="w-2.5 h-2.5" />
                                  {getEffectiveUniqueCode('PL', deal)}
                                </button>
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

                            {(() => {
                              const act = computeDealActivityBadges(deal, followUpReminders, chatterLogs, todayIso);
                              if (act.totalOpen === 0) return null;
                              return (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {act.overdueCount > 0 && (
                                    <span className="rounded bg-[#FFE4E6] px-1.5 py-0.5 text-[10px] font-extrabold text-[#9F1239]">
                                      {act.overdueCount} Overdue
                                    </span>
                                  )}
                                  {act.todayCount > 0 && (
                                    <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-extrabold text-[#92400E]">
                                      {act.todayCount} Today
                                    </span>
                                  )}
                                  {act.upcomingCount > 0 && (
                                    <span className="rounded bg-[#CCFBF1] px-1.5 py-0.5 text-[10px] font-extrabold text-[#0F766E]">
                                      {act.upcomingCount} Upcoming
                                    </span>
                                  )}
                                </div>
                              );
                            })()}

                            <div className="pt-2 border-t-2 border-dashed border-[#14121E]/15 flex flex-wrap items-center justify-between gap-1.5">
                              <select
                                aria-label={`Stage for ${deal.title}`}
                                value={deal.stage}
                                onChange={(e) => requestStageChange(deal, e.target.value as DealStage)}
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
                                  onClick={() => {
                                    setPlanDealTarget(deal);
                                    const matchPreset = ACTIVITY_PLAN_PRESETS.find((p) => p.recommendedStage === deal.stage);
                                    setPlanPresetId(matchPreset?.id || ACTIVITY_PLAN_PRESETS[0].id);
                                  }}
                                  title="Launch Multi-Step Activity Plan"
                                  aria-label={`Launch activity plan for ${deal.title}`}
                                  className="p-1 text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#D7FF40] hover:text-[#14121E] border border-[#14121E] rounded-md transition"
                                >
                                  <CalendarPlus className="w-3.5 h-3.5" />
                                </button>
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
                                <ConfirmDeleteButton
                                  size="xs"
                                  ariaLabel={`Delete deal ${deal.title}`}
                                  onConfirm={() => onDeleteDeal(deal.id)}
                                />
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
          ) : pipelineView === 'list' ? (
            <div className="space-y-3">
              {selectedDealIds.length > 0 && (
                <div className="studio-card-sm bg-[#14121E] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-extrabold text-[#D7FF40]">
                    {selectedDealIds.length} deal{selectedDealIds.length > 1 ? 's' : ''} selected
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={bulkDealStage}
                      onChange={(e) => setBulkDealStage(e.target.value as DealStage)}
                      aria-label="Bulk move stage"
                      className="rounded-lg border-2 border-[#D7FF40] bg-[#1F1C2E] px-2 py-1 text-xs font-bold text-white"
                    >
                      {DEAL_STAGES.map((st) => (
                        <option key={st.value} value={st.value}>
                          Move to {st.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={async () => {
                        const meta = DEAL_STAGES.find((s) => s.value === bulkDealStage);
                        for (const did of selectedDealIds) {
                          await onUpdateDeal(did, {
                            stage: bulkDealStage,
                            probability: meta ? meta.defaultProb : 50,
                          });
                        }
                        onNotify?.(`Moved ${selectedDealIds.length} deal(s) to ${meta?.label ?? bulkDealStage}.`);
                        setSelectedDealIds([]);
                      }}
                      className="rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1 text-xs font-extrabold text-[#14121E]"
                    >
                      Move Stage
                    </button>
                    <ConfirmDeleteButton
                      ariaLabel={`Delete ${selectedDealIds.length} selected deals`}
                      label={`Delete (${selectedDealIds.length})`}
                      confirmLabel="Delete Deals?"
                      onConfirm={async () => {
                        const ids = [...selectedDealIds];
                        for (const did of ids) {
                          await onDeleteDeal(did);
                        }
                        setSelectedDealIds([]);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedDealIds([])}
                      className="text-xs font-bold text-white/75 hover:text-white px-2"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}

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
                          <th className="py-3 px-3 w-10">
                            <input
                              type="checkbox"
                              aria-label="Select all deals"
                              checked={
                                filteredDeals.length > 0 &&
                                filteredDeals.every((d) => selectedDealIds.includes(d.id))
                              }
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedDealIds(filteredDeals.map((d) => d.id));
                                } else {
                                  setSelectedDealIds([]);
                                }
                              }}
                              className="h-4 w-4 accent-[#7C3AED]"
                            />
                          </th>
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
                          const isChecked = selectedDealIds.includes(deal.id);
                          return (
                            <tr
                              key={deal.id}
                              className={`transition-colors ${
                                isChecked ? 'bg-[#D7FF40]/20' : 'hover:bg-[var(--studio-canvas)]'
                              }`}
                            >
                              <td className="py-3.5 px-3">
                                <input
                                  type="checkbox"
                                  aria-label={`Select deal ${deal.title}`}
                                  checked={isChecked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedDealIds((prev) => [...prev, deal.id]);
                                    } else {
                                      setSelectedDealIds((prev) => prev.filter((id) => id !== deal.id));
                                    }
                                  }}
                                  className="h-4 w-4 accent-[#7C3AED]"
                                />
                              </td>
                              <td className="py-3.5 px-4">
                                <span className="inline-flex items-center gap-1 rounded border border-[#14121E] bg-[#F5F2EB] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#14121E] mb-1">
                                  {getEffectiveUniqueCode('PL', deal)}
                                </span>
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
                                  <ConfirmDeleteButton
                                    ariaLabel={`Delete deal ${deal.title}`}
                                    onConfirm={() => onDeleteDeal(deal.id)}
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
          ) : (
            /* Odoo Pivot Revenue Analysis Matrix */
            <div className="studio-card overflow-hidden">
              <div className="border-b-2 border-[#14121E] bg-[#F5F2EB] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-extrabold text-[#14121E]">
                    Odoo CRM Pivot Analysis
                  </h3>
                  <p className="text-xs text-[#5B586B]">
                    Slice pipeline MRR, weighted forecast, and deal velocity across dimensions.
                  </p>
                </div>
                <div className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-white p-1">
                  {(
                    [
                      { id: 'stage', label: 'Group by Stage' },
                      { id: 'service', label: 'Group by Service' },
                      { id: 'probability', label: 'Group by Confidence' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPivotGroupBy(opt.id)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-extrabold transition ${
                        pivotGroupBy === opt.id
                          ? 'bg-[#14121E] text-[#D7FF40]'
                          : 'text-[#14121E] hover:bg-[#F5F2EB]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {pivotMatrix.rows.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#5B586B]">
                  Add deals to populate the Odoo CRM Pivot table.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b-2 border-[#14121E] bg-white text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                        <th className="py-3 px-4">Dimension</th>
                        <th className="py-3 px-4 text-right">Deals</th>
                        <th className="py-3 px-4 text-right">Total Pipeline</th>
                        <th className="py-3 px-4 text-right">Weighted Forecast</th>
                        <th className="py-3 px-4 text-right">Avg Deal Size</th>
                        <th className="py-3 px-4">Pipeline Share</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y-2 divide-[#14121E]/10">
                      {pivotMatrix.rows.map((row) => (
                        <tr key={row.key} className="hover:bg-[#FFFBF4]">
                          <td className="py-3 px-4 font-bold text-[#14121E]">{row.label}</td>
                          <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">
                            {row.dealCount}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-extrabold tabular-nums">
                            {formatCurrency(row.totalValue, currency)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-extrabold text-[#7C3AED] tabular-nums">
                            {formatCurrency(row.weightedValue, currency)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#5B586B]">
                            {formatCurrency(row.avgDealValue, currency)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <div className="h-2.5 w-24 rounded-full border border-[#14121E] bg-[#F5F2EB] overflow-hidden">
                                <div
                                  className="h-full bg-[#7C3AED]"
                                  style={{ width: `${Math.min(100, row.sharePct)}%` }}
                                />
                              </div>
                              <span className="font-mono text-xs font-bold tabular-nums">
                                {row.sharePct}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))}
                      <tr className="border-t-2 border-[#14121E] bg-[#D7FF40]/35 font-extrabold">
                        <td className="py-3 px-4 text-[#14121E]">Total</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {pivotMatrix.grandDealCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {formatCurrency(pivotMatrix.grandTotalValue, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[#7C3AED] tabular-nums">
                          {formatCurrency(pivotMatrix.grandWeightedValue, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {formatCurrency(
                            pivotMatrix.grandDealCount > 0
                              ? Math.round(pivotMatrix.grandTotalValue / pivotMatrix.grandDealCount)
                              : 0,
                            currency,
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs">100%</td>
                      </tr>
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
                placeholder="founder@brand.in"
                className="studio-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="cli-phone" className="block text-xs font-bold text-[#14121E] mb-1">
                Phone / WhatsApp
              </label>
              <input
                id="cli-phone"
                type="tel"
                value={cPhone}
                onChange={(e) => setCPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="studio-input"
              />
            </div>
            <div>
              <label htmlFor="cli-gstin" className="block text-xs font-bold text-[#14121E] mb-1">
                GSTIN / Tax ID
              </label>
              <input
                id="cli-gstin"
                type="text"
                value={cGstin}
                onChange={(e) => setCGstin(e.target.value)}
                placeholder="27ABCDE1234F1Z5"
                className="studio-input font-mono uppercase"
              />
            </div>
            <div>
              <label htmlFor="cli-website" className="block text-xs font-bold text-[#14121E] mb-1">
                Website
              </label>
              <input
                id="cli-website"
                type="text"
                value={cWebsite}
                onChange={(e) => setCWebsite(e.target.value)}
                placeholder="https://brand.in"
                className="studio-input"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cli-address" className="block text-xs font-bold text-[#14121E] mb-1">
              Billing Address
            </label>
            <input
              id="cli-address"
              type="text"
              value={cAddress}
              onChange={(e) => setCAddress(e.target.value)}
              placeholder="Office / Registered billing address"
              className="studio-input"
            />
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
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="deal-prob" className="block text-xs font-bold text-[#14121E]">
                  Win Probability (%)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const tempDeal: Deal = {
                      id: editingDeal?.id || 'tmp',
                      ownerId,
                      title: dTitle,
                      companyName: dCompany,
                      contactName: dContact,
                      contactEmail: dEmail,
                      stage: dStage,
                      value: Number(dValue) || 0,
                      probability: Number(dProb) || 0,
                      expectedCloseDate: dCloseDate,
                      serviceLines: dServices,
                      notes: dNotes,
                    };
                    const pred = predictDealProbability(tempDeal, followUpReminders, chatterLogs, todayIso);
                    setDProb(String(pred.probability));
                    setProbReasons(pred.reasons);
                  }}
                  className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#6D28D9] hover:underline"
                >
                  <Sparkles className="w-3 h-3" />
                  AI Predict
                </button>
              </div>
              <input
                id="deal-prob"
                type="number"
                min="0"
                max="100"
                value={dProb}
                onChange={(e) => setDProb(e.target.value)}
                className="studio-input font-mono tabular-nums"
              />
              {probReasons.length > 0 && (
                <div className="mt-1 text-[10px] text-[#5B586B]">
                  {probReasons.join(' · ')}
                </div>
              )}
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

      {/* Odoo Client 360° Workspace Panel */}
      <ClientDetailPanel
        client={detailClient}
        currency={currency}
        deals={deals}
        quotations={quotations}
        campaigns={campaigns}
        tasks={tasks}
        timeEntries={timeEntries}
        invoices={invoices}
        tickets={tickets}
        chatterLogs={chatterLogs}
        onClose={() => setDetailClientId(null)}
        onUpdateClient={onUpdateClient}
        onDeleteClient={onDeleteClient}
        onDeleteDeal={onDeleteDeal}
        onDeleteQuotation={onDeleteQuotation}
        onDeleteTask={onDeleteTask}
        onDeleteInvoice={onDeleteInvoice}
        onDeleteTicket={onDeleteTicket}
        onAddClientNote={onAddClientNote}
        onDeleteChatterLog={onDeleteChatterLog}
        onQuickCreateDeal={(c) => {
          setDetailClientId(null);
          openNewDealModal(c);
        }}
        onQuickCreateInvoice={onQuickCreateInvoiceForClient}
        onOpenPortal={onOpenPortal}
        onOpenChatter={onOpenChatter}
        onNotify={onNotify}
      />

      {/* Owner Unique ID Full Dossier Lookup Modal */}
      {isOwner && (
        <OwnerUniqueIdLookupModal
          open={ownerLookupOpen}
          onClose={() => setOwnerLookupOpen(false)}
          initialQuery={ownerLookupQuery}
          currency={currency}
          clients={clients}
          deals={deals}
          quotations={quotations}
          campaigns={campaigns}
          tasks={tasks}
          timeEntries={timeEntries}
          invoices={invoices}
          tickets={tickets}
          chatterLogs={chatterLogs}
          leadContacts={leadContacts}
          followUpReminders={followUpReminders}
          onOpenClient360={(clientId) => setDetailClientId(clientId)}
          onNotify={onNotify}
        />
      )}
      {/* Structured Lost Reason Modal */}
      <Modal
        open={Boolean(lostDealTarget)}
        onClose={() => setLostDealTarget(null)}
        title="Archive Deal — Select Lost Reason"
        subtitle={lostDealTarget ? `${lostDealTarget.title} · ${lostDealTarget.companyName}` : ''}
      >
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#14121E]">Standardized Lost Reason *</span>
            <select
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value)}
              className="studio-input text-xs font-bold"
            >
              {LOST_REASONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </label>
          <input
            type="text"
            value={lostCompetitor}
            onChange={(e) => setLostCompetitor(e.target.value)}
            placeholder="Competitor name (optional, e.g., AgencyX)"
            className="studio-input text-xs"
          />
          <textarea
            rows={2}
            value={lostDetail}
            onChange={(e) => setLostDetail(e.target.value)}
            placeholder="Short debrief note (what to improve next time)..."
            className="studio-input text-xs"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setLostDealTarget(null)} className="studio-btn-outline px-4 py-2 text-xs">
              Cancel
            </button>
            <button type="button" onClick={() => void handleConfirmLostReason()} className="studio-btn-primary px-4 py-2 text-xs">
              Save Lost Reason
            </button>
          </div>
        </div>
      </Modal>

      {/* Multi-Step Activity Plan Modal */}
      <Modal
        open={Boolean(planDealTarget)}
        onClose={() => setPlanDealTarget(null)}
        title="Launch Multi-Step Activity Plan"
        subtitle={planDealTarget ? `Auto-queues timed follow-ups for ${planDealTarget.companyName}` : ''}
      >
        <div className="space-y-3">
          <div className="space-y-2">
            {ACTIVITY_PLAN_PRESETS.map((preset) => (
              <label
                key={preset.id}
                className={`block cursor-pointer rounded-xl border-2 p-3 transition ${
                  planPresetId === preset.id
                    ? 'border-[#14121E] bg-[#D7FF40]/35'
                    : 'border-[#14121E]/20 bg-[#F5F2EB]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="activity-plan"
                    checked={planPresetId === preset.id}
                    onChange={() => setPlanPresetId(preset.id)}
                    className="accent-[#7C3AED]"
                  />
                  <span className="font-display text-sm font-extrabold text-[#14121E]">
                    {preset.name}
                  </span>
                </div>
                <p className="text-xs text-[#5B586B] mt-1 pl-5">{preset.summary}</p>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPlanDealTarget(null)} className="studio-btn-outline px-4 py-2 text-xs">
              Cancel
            </button>
            <button type="button" onClick={() => void handleApplyActivityPlan()} className="studio-btn-pop px-4 py-2 text-xs">
              <CalendarPlus className="w-3.5 h-3.5" />
              Queue Sequence
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
