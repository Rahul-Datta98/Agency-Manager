import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BellRing,
  Building2,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Globe,
  GripVertical,
  Kanban,
  KeyRound,
  List,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Pencil,
  PhoneCall,
  Plus,
  Search,
  SlidersHorizontal,
  Table2,
  UserCheck,
} from 'lucide-react';
import {
  composeStructuredDealNotes,
  parseStructuredDealNotes,
  resolveDealClientSnapshot,
  type DealClientSnapshot,
} from '../utils/dealClientSnapshot';
import { startActiveCallSession } from '../utils/callTimerUtils';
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
  const [pipelineQuickFilter, setPipelineQuickFilter] = useState<'all' | 'closing_soon' | 'overdue_close' | 'active_client' | 'has_phone'>('all');
  const [pipelineSortBy, setPipelineSortBy] = useState<'default' | 'value_desc' | 'weighted_desc' | 'close_asc' | 'prob_desc'>('default');
  const [showQuickDealBar, setShowQuickDealBar] = useState(false);
  const [qdTitle, setQdTitle] = useState('');
  const [qdCompany, setQdCompany] = useState('');
  const [qdContact, setQdContact] = useState('');
  const [qdPhone, setQdPhone] = useState('');
  const [qdStage, setQdStage] = useState<DealStage>('discovery');
  const [qdValue, setQdValue] = useState('45000');
  const [qdCloseDate, setQdCloseDate] = useState(() => {
    const dt = new Date();
    dt.setDate(dt.getDate() + 14);
    return dt.toISOString().slice(0, 10);
  });
  const [qdSaving, setQdSaving] = useState(false);
  const [qdError, setQdError] = useState<string | null>(null);
  const [dragDealId, setDragDealId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<DealStage | null>(null);

  // Deal & Client 360° Panel, Owner ID Lookup & Bulk multi-select state
  const [detailClientId, setDetailClientId] = useState<string | null>(null);
  const [detailDealId, setDetailDealId] = useState<string | null>(null);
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
  const [dPhone, setDPhone] = useState('');
  const [dArea, setDArea] = useState('');
  const [dCategory, setDCategory] = useState('');
  const [dWebsite, setDWebsite] = useState('');
  const [dSource, setDSource] = useState('');
  const [dGeneratedBy, setDGeneratedBy] = useState('');
  const [dPitchAngle, setDPitchAngle] = useState('');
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

  const detailDeal = useMemo(
    () => (detailDealId ? deals.find((d) => d.id === detailDealId) ?? null : null),
    [detailDealId, deals],
  );

  const dealSnapshotMap = useMemo(() => {
    const map = new Map<string, DealClientSnapshot>();
    for (const deal of deals) {
      map.set(
        deal.id,
        resolveDealClientSnapshot({
          deal,
          clients,
          leadContacts,
          invoices,
          tasks,
          campaigns,
          quotations,
          todayIso,
        }),
      );
    }
    return map;
  }, [deals, clients, leadContacts, invoices, tasks, campaigns, quotations, todayIso]);

  const detailDealSnapshot = detailDeal ? dealSnapshotMap.get(detailDeal.id) ?? null : null;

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
        (c.contactPhone || '').toLowerCase().includes(q) ||
        (c.gstin || '').toLowerCase().includes(q) ||
        c.accountManager.toLowerCase().includes(q)
      );
    });
  }, [clients, search, statusFilter]);

  const filteredDeals = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = deals.filter((d) => {
      if (stageFilter !== 'all' && d.stage !== stageFilter) return false;
      const snap = dealSnapshotMap.get(d.id);
      if (pipelineQuickFilter === 'closing_soon' && !snap?.isCloseSoon) return false;
      if (pipelineQuickFilter === 'overdue_close' && !snap?.isCloseOverdue) return false;
      if (pipelineQuickFilter === 'active_client' && !snap?.matchedClient) return false;
      if (pipelineQuickFilter === 'has_phone' && !snap?.phone) return false;
      if (!q) return true;
      const code = getEffectiveUniqueCode('PL', d).toLowerCase();
      return (
        code.includes(q) ||
        d.title.toLowerCase().includes(q) ||
        d.companyName.toLowerCase().includes(q) ||
        d.contactName.toLowerCase().includes(q) ||
        d.contactEmail.toLowerCase().includes(q) ||
        (snap?.phone || '').toLowerCase().includes(q) ||
        (snap?.area || '').toLowerCase().includes(q) ||
        (snap?.category || '').toLowerCase().includes(q) ||
        (snap?.source || '').toLowerCase().includes(q) ||
        (snap?.generatedBy || '').toLowerCase().includes(q) ||
        (snap?.gstin || '').toLowerCase().includes(q)
      );
    });

    if (pipelineSortBy === 'default') return list;
    const sorted = [...list];
    sorted.sort((a, b) => {
      if (pipelineSortBy === 'value_desc') return b.value - a.value;
      if (pipelineSortBy === 'weighted_desc') {
        return b.value * (b.probability / 100) - a.value * (a.probability / 100);
      }
      if (pipelineSortBy === 'prob_desc') return b.probability - a.probability;
      // close_asc
      const da = a.expectedCloseDate || '9999-12-31';
      const db = b.expectedCloseDate || '9999-12-31';
      return da.localeCompare(db);
    });
    return sorted;
  }, [deals, search, stageFilter, pipelineQuickFilter, pipelineSortBy, dealSnapshotMap]);

  const pipelineHealthCounts = useMemo(() => {
    let closingSoon = 0;
    let overdueClose = 0;
    let activeClient = 0;
    let hasPhone = 0;
    for (const d of deals) {
      const snap = dealSnapshotMap.get(d.id);
      if (snap?.isCloseSoon) closingSoon += 1;
      if (snap?.isCloseOverdue) overdueClose += 1;
      if (snap?.matchedClient) activeClient += 1;
      if (snap?.phone) hasPhone += 1;
    }
    return { closingSoon, overdueClose, activeClient, hasPhone };
  }, [deals, dealSnapshotMap]);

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

  const applyClientAutofillToDeal = (client: Client) => {
    setDTitle((prev) => prev.trim() || `${client.name} — Growth Expansion`);
    setDCompany(client.name);
    setDContact(client.contactName);
    setDEmail(client.contactEmail);
    setDPhone(client.contactPhone || '');
    setDCategory(client.industry || '');
    setDWebsite(client.website || '');
    setDGeneratedBy(client.accountManager || currentUserName || '');
    setDValue(String(client.monthlyRetainer || 45000));
    setDNotes(client.notes || '');
  };

  const applyLeadAutofillToDeal = (lead: LeadContact) => {
    setDTitle((prev) => prev.trim() || `${lead.businessName} — ${lead.category || 'Growth'} Retainer`);
    setDCompany(lead.businessName);
    setDContact(lead.contactPerson || 'Primary Contact');
    setDEmail(lead.email || '');
    setDPhone(lead.phone || '');
    setDArea(lead.area || '');
    setDCategory(lead.category || '');
    setDWebsite(lead.website || '');
    setDSource(lead.source || '');
    setDGeneratedBy(lead.generatedBy || currentUserName || '');
    setDPitchAngle(lead.pitchAngle || '');
    setDValue(String(lead.estimatedValue > 0 ? lead.estimatedValue : 45000));
    setDNotes(lead.notes || '');
  };

  const openNewDealModal = (prefillClient?: Client) => {
    setEditingDeal(null);
    setDealError(null);
    setDTitle(prefillClient ? `${prefillClient.name} — Growth Expansion` : '');
    setDCompany(prefillClient?.name ?? '');
    setDContact(prefillClient?.contactName ?? '');
    setDEmail(prefillClient?.contactEmail ?? '');
    setDPhone(prefillClient?.contactPhone ?? '');
    setDArea('');
    setDCategory(prefillClient?.industry ?? '');
    setDWebsite(prefillClient?.website ?? '');
    setDSource('');
    setDGeneratedBy(prefillClient?.accountManager || currentUserName || '');
    setDPitchAngle('');
    setDStage('discovery');
    setDValue(String(prefillClient?.monthlyRetainer || 45000));
    setDProb('30');
    setDCloseDate('2027-01-31');
    setDServices(['Paid Social', 'Paid Search']);
    setDNotes('');
    setDealModalOpen(true);
  };

  const openEditDealModal = (deal: Deal) => {
    const parsed = parseStructuredDealNotes(deal.notes);
    const snap = dealSnapshotMap.get(deal.id);
    setEditingDeal(deal);
    setDealError(null);
    setDTitle(deal.title);
    setDCompany(deal.companyName);
    setDContact(deal.contactName);
    setDEmail(deal.contactEmail || snap?.email || '');
    setDPhone(parsed.phone || snap?.phone || '');
    setDArea(parsed.area || snap?.area || '');
    setDCategory(parsed.category || snap?.category || '');
    setDWebsite(parsed.website || snap?.website || '');
    setDSource(parsed.source || snap?.source || '');
    setDGeneratedBy(parsed.generatedBy || snap?.generatedBy || '');
    setDPitchAngle(parsed.pitchAngle || snap?.pitchAngle || '');
    setDStage(deal.stage);
    setDValue(String(deal.value));
    setDProb(String(deal.probability));
    setDCloseDate(deal.expectedCloseDate);
    setDServices(deal.serviceLines);
    setDNotes(parsed.freeNotes || '');
    setDealModalOpen(true);
  };

  const handleQuickCreateDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    const company = qdCompany.trim();
    const title = qdTitle.trim() || (company ? `${company} — Growth Retainer` : '');
    if (!company || !title) {
      setQdError('Enter a prospect company name to log a deal.');
      return;
    }
    setQdSaving(true);
    setQdError(null);
    try {
      const matchClient = clients.find((c) => c.name.trim().toLowerCase() === company.toLowerCase());
      const matchLead = leadContacts.find((l) => l.businessName.trim().toLowerCase() === company.toLowerCase());
      const stageMeta = DEAL_STAGES.find((s) => s.value === qdStage);
      const existingDealCodes = deals.map((d) => getEffectiveUniqueCode('PL', d));
      const composed = composeStructuredDealNotes({
        phone: qdPhone.trim() || matchClient?.contactPhone || matchLead?.phone || '',
        area: matchLead?.area || '',
        category: matchClient?.industry || matchLead?.category || '',
        website: matchClient?.website || matchLead?.website || '',
        source: matchLead?.source || 'Direct Pipeline Entry',
        generatedBy: matchLead?.generatedBy || currentUserName || '',
        pitchAngle: matchLead?.pitchAngle || '',
        freeNotes: matchLead?.notes || '',
      });
      await onCreateDeal({
        id: generateSafeId('deal'),
        ownerId,
        uniqueCode: generateUniqueRecordCode('PL', existingDealCodes),
        title: sanitizeText(title, 140),
        companyName: sanitizeText(company, BLUEPRINT_LIMITS.nameMax),
        contactName: sanitizeText(
          qdContact.trim() || matchClient?.contactName || matchLead?.contactPerson || 'Primary Contact',
          100,
        ),
        contactEmail: sanitizeText(
          matchClient?.contactEmail || matchLead?.email || '',
          BLUEPRINT_LIMITS.emailMax,
        ),
        stage: qdStage,
        value: Math.max(0, Number(qdValue) || 0),
        probability: stageMeta ? stageMeta.defaultProb : 30,
        expectedCloseDate: qdCloseDate,
        serviceLines: ['Paid Social', 'Creative Studio'],
        notes: sanitizeText(composed, BLUEPRINT_LIMITS.notesMax),
      });
      setQdTitle('');
      setQdCompany('');
      setQdContact('');
      setQdPhone('');
      onNotify?.(`Added "${company}" to Sales Pipeline (${stageMeta?.label ?? qdStage}).`);
    } finally {
      setQdSaving(false);
    }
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
      const composedNotes = composeStructuredDealNotes({
        source: dSource,
        generatedBy: dGeneratedBy,
        phone: dPhone,
        area: dArea,
        category: dCategory,
        website: dWebsite,
        pitchAngle: dPitchAngle,
        freeNotes: dNotes,
      });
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
        notes: sanitizeText(composedNotes, BLUEPRINT_LIMITS.notesMax),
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

      {/* Sub-view 2: Drag-and-Drop Sales Pipeline with 360° Client Details */}
      {subTab === 'pipeline' && (
        <div className="space-y-4">
          <div className="studio-card-sm px-4 sm:px-5 py-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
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
              <div className="text-xs font-bold text-[#58546B] flex flex-wrap items-center gap-3">
                <span>
                  Open Value:{' '}
                  <strong className="font-mono tabular-nums text-[#14121E]">
                    {formatCurrency(pipelineStats.totalOpen, currency)}
                  </strong>
                </span>
                <span>
                  Weighted:{' '}
                  <strong className="font-mono tabular-nums text-[var(--studio-accent)]">
                    {formatCurrency(pipelineStats.weighted, currency)}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setShowQuickDealBar((v) => !v)}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border-2 border-[#14121E] px-2.5 py-1 text-[11px] font-extrabold transition ${
                    showQuickDealBar
                      ? 'bg-[#14121E] text-[#D7FF40]'
                      : 'bg-[#D7FF40] text-[#14121E] hover:brightness-95'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  {showQuickDealBar ? 'Hide Quick Add' : 'Fast Add Deal'}
                </button>
              </div>
            </div>

            {/* Health Filters + Sort */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-dashed border-[#14121E]/15">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all' as const, label: `All (${deals.length})` },
                  { id: 'closing_soon' as const, label: `Closing ≤7d (${pipelineHealthCounts.closingSoon})` },
                  { id: 'overdue_close' as const, label: `Overdue Close (${pipelineHealthCounts.overdueClose})` },
                  { id: 'active_client' as const, label: `Linked Clients (${pipelineHealthCounts.activeClient})` },
                  { id: 'has_phone' as const, label: `Callable (${pipelineHealthCounts.hasPhone})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPipelineQuickFilter(f.id)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                      pipelineQuickFilter === f.id
                        ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                        : 'border-[#14121E]/20 bg-[#F5F2EB] text-[#14121E] hover:border-[#14121E]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <select
                aria-label="Sort pipeline deals"
                value={pipelineSortBy}
                onChange={(e) => setPipelineSortBy(e.target.value as typeof pipelineSortBy)}
                className="rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#14121E]"
              >
                <option value="default">Sort: Default Order</option>
                <option value="value_desc">Sort: Highest Monthly Value</option>
                <option value="weighted_desc">Sort: Highest Weighted MRR</option>
                <option value="close_asc">Sort: Earliest Close Date</option>
                <option value="prob_desc">Sort: Highest Win %</option>
              </select>
            </div>
          </div>

          {/* Collapsible Fast Inline Deal Entry Bar */}
          {showQuickDealBar && (
            <form
              onSubmit={handleQuickCreateDeal}
              className="studio-card-sm p-3.5 bg-[#FFFDF7] space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#14121E]">
                  Fast Add Opportunity (auto-links matching Client / Lead details)
                </span>
                {qdError && <span className="text-xs font-bold text-rose-600">{qdError}</span>}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={qdCompany}
                  onChange={(e) => setQdCompany(e.target.value)}
                  list="pipeline-clients-leads-list"
                  placeholder="Company / Client Name *"
                  className="studio-input lg:col-span-2 !py-1.5 min-h-[38px] text-xs font-bold"
                />
                <input
                  type="text"
                  value={qdTitle}
                  onChange={(e) => setQdTitle(e.target.value)}
                  placeholder="Opportunity Title (optional)"
                  className="studio-input lg:col-span-2 !py-1.5 min-h-[38px] text-xs"
                />
                <input
                  type="text"
                  value={qdContact}
                  onChange={(e) => setQdContact(e.target.value)}
                  placeholder="Contact Person"
                  className="studio-input lg:col-span-2 !py-1.5 min-h-[38px] text-xs"
                />
                <input
                  type="tel"
                  value={qdPhone}
                  onChange={(e) => setQdPhone(e.target.value)}
                  placeholder="Phone / WhatsApp"
                  className="studio-input lg:col-span-2 !py-1.5 min-h-[38px] text-xs font-mono"
                />
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={qdValue}
                  onChange={(e) => setQdValue(e.target.value)}
                  placeholder={`MRR (${currency})`}
                  className="studio-input lg:col-span-1 !py-1.5 min-h-[38px] text-xs font-mono"
                />
                <select
                  value={qdStage}
                  onChange={(e) => setQdStage(e.target.value as DealStage)}
                  className="studio-input lg:col-span-1 !py-1.5 min-h-[38px] text-xs font-bold"
                >
                  {DEAL_STAGES.filter((s) => s.value !== 'lost').map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={qdCloseDate}
                  onChange={(e) => setQdCloseDate(e.target.value)}
                  className="studio-input lg:col-span-1 !py-1.5 min-h-[38px] text-xs font-mono"
                />
                <button
                  type="submit"
                  disabled={qdSaving}
                  className="studio-btn-primary lg:col-span-1 min-h-[38px] justify-center text-xs px-2 disabled:opacity-60"
                >
                  {qdSaving ? '...' : 'Add'}
                </button>
              </div>
              <datalist id="pipeline-clients-leads-list">
                {clients.map((c) => (
                  <option key={`c-${c.id}`} value={c.name} />
                ))}
                {leadContacts.map((l) => (
                  <option key={`l-${l.id}`} value={l.businessName} />
                ))}
              </datalist>
            </form>
          )}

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
                        {colDeals.map((deal) => {
                          const snap = dealSnapshotMap.get(deal.id);
                          const openStages = DEAL_STAGES.filter((s) => s.value !== 'lost');
                          const stageIdx = openStages.findIndex((s) => s.value === deal.stage);
                          const prevStage = stageIdx > 0 ? openStages[stageIdx - 1] : null;
                          const nextStage =
                            stageIdx >= 0 && stageIdx < openStages.length - 1
                              ? openStages[stageIdx + 1]
                              : null;

                          return (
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
                                <div className="flex flex-wrap items-center gap-1 mb-1">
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
                                    className="inline-flex items-center gap-1 rounded border border-[#14121E] bg-[#F5F2EB] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition"
                                  >
                                    <KeyRound className="w-2.5 h-2.5" />
                                    {getEffectiveUniqueCode('PL', deal)}
                                  </button>
                                  {snap?.matchedClient && (
                                    <span className="inline-flex items-center gap-0.5 rounded border border-[#0F766E]/40 bg-[#CCFBF1] px-1.5 py-0.5 text-[9px] font-extrabold text-[#0F766E]">
                                      <Building2 className="w-2.5 h-2.5" />
                                      Client
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setDetailDealId(deal.id)}
                                  className="text-left group"
                                  title="Open full 360° client & deal details"
                                >
                                  <h4 className="font-display text-sm font-extrabold text-[#14121E] leading-snug group-hover:text-[#6D28D9] transition">
                                    {deal.title}
                                  </h4>
                                </button>
                                <p className="text-xs font-bold text-[#58546B] mt-0.5 truncate">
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

                            {/* Full Client & Lead Detail Strip */}
                            <div className="rounded-lg border border-[#14121E]/15 bg-[#FAF8F2] p-2 space-y-1.5 text-[11px]">
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                {snap?.phone ? (
                                  <span className="font-mono font-bold text-[#14121E] truncate">
                                    {snap.phone}
                                  </span>
                                ) : (
                                  <span className="text-[#58546B] font-medium">No phone saved</span>
                                )}
                                <div className="inline-flex items-center gap-1 shrink-0">
                                  {snap?.telHref && (
                                    <a
                                      href={snap.telHref}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        startActiveCallSession({
                                          businessName: deal.companyName,
                                          contactName: deal.contactName,
                                          phone: snap.phone,
                                          leadId: snap.matchedLead?.id,
                                          clientId: snap.matchedClient?.id,
                                          source: 'pipeline',
                                        });
                                      }}
                                      aria-label={`Call ${deal.contactName}`}
                                      title={`Call ${snap.phone}`}
                                      className="rounded border border-[#14121E] bg-[#CCFBF1] p-1 text-[#0F766E] hover:brightness-95"
                                    >
                                      <PhoneCall className="w-3 h-3" />
                                    </a>
                                  )}
                                  {snap?.whatsappHref && (
                                    <a
                                      href={snap.whatsappHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      aria-label={`WhatsApp ${deal.contactName}`}
                                      title="Send WhatsApp follow-up"
                                      className="rounded border border-[#14121E] bg-[#D7FF40] p-1 text-[#14121E] hover:brightness-95"
                                    >
                                      <MessageCircle className="w-3 h-3" />
                                    </a>
                                  )}
                                  {snap?.email && (
                                    <a
                                      href={`mailto:${snap.email}`}
                                      onClick={(e) => e.stopPropagation()}
                                      aria-label={`Email ${deal.contactName}`}
                                      title={snap.email}
                                      className="rounded border border-[#14121E] bg-white p-1 text-[#14121E] hover:bg-[#EDE9FE]"
                                    >
                                      <Mail className="w-3 h-3" />
                                    </a>
                                  )}
                                  {snap?.safeWebsiteHref && (
                                    <a
                                      href={snap.safeWebsiteHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      aria-label={`Open website for ${deal.companyName}`}
                                      title={snap.website}
                                      className="rounded border border-[#14121E] bg-white p-1 text-[#14121E] hover:bg-[#EDE9FE]"
                                    >
                                      <Globe className="w-3 h-3" />
                                    </a>
                                  )}
                                </div>
                              </div>

                              {(snap?.area || snap?.category || snap?.source || snap?.generatedBy) && (
                                <div className="flex flex-wrap gap-1 text-[10px] font-bold text-[#58546B]">
                                  {snap.area && (
                                    <span className="inline-flex items-center gap-0.5 rounded bg-white border border-[#14121E]/15 px-1.5 py-0.5">
                                      <MapPin className="w-2.5 h-2.5" />
                                      {snap.area}
                                    </span>
                                  )}
                                  {snap.category && (
                                    <span className="rounded bg-white border border-[#14121E]/15 px-1.5 py-0.5">
                                      {snap.category}
                                    </span>
                                  )}
                                  {snap.source && (
                                    <span className="rounded bg-[#EDE9FE] px-1.5 py-0.5 text-[#6D28D9]">
                                      {snap.source}
                                    </span>
                                  )}
                                  {snap.generatedBy && (
                                    <span className="rounded bg-white border border-[#14121E]/15 px-1.5 py-0.5 text-[#14121E]">
                                      Rep: {snap.generatedBy}
                                    </span>
                                  )}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-bold">
                                <span
                                  className={`inline-flex items-center gap-1 ${
                                    snap?.isCloseOverdue
                                      ? 'text-[#9F1239] font-extrabold'
                                      : snap?.isCloseSoon
                                        ? 'text-[#92400E] font-extrabold'
                                        : 'text-[#58546B]'
                                  }`}
                                >
                                  <CalendarClock className="w-3 h-3" />
                                  Close: {deal.expectedCloseDate || 'TBD'}
                                </span>
                                {snap?.openInvoiceTotal ? (
                                  <span
                                    className={`rounded px-1.5 py-0.5 font-mono font-extrabold ${
                                      snap.overdueInvoiceCount > 0
                                        ? 'bg-[#FFE4E6] text-[#9F1239]'
                                        : 'bg-[#FEF3C7] text-[#92400E]'
                                    }`}
                                  >
                                    Dues {formatCurrency(snap.openInvoiceTotal, currency)}
                                  </span>
                                ) : snap?.followUpDate ? (
                                  <span className="rounded bg-[#CCFBF1] px-1.5 py-0.5 text-[#0F766E]">
                                    FU {snap.followUpDate}
                                  </span>
                                ) : null}
                              </div>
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

                            <div className="pt-2 border-t-2 border-dashed border-[#14121E]/15 space-y-2">
                              <div className="flex items-center gap-1">
                                {prevStage && (
                                  <button
                                    type="button"
                                    onClick={() => requestStageChange(deal, prevStage.value)}
                                    title={`Move back to ${prevStage.label}`}
                                    aria-label={`Move ${deal.title} back to ${prevStage.label}`}
                                    className="rounded-md border border-[#14121E] bg-white p-1 text-[#14121E] hover:bg-[#F5F2EB]"
                                  >
                                    <ChevronLeft className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <select
                                  aria-label={`Stage for ${deal.title}`}
                                  value={deal.stage}
                                  onChange={(e) => requestStageChange(deal, e.target.value as DealStage)}
                                  className="flex-1 min-w-0 text-[11px] font-bold border-2 border-[#14121E] rounded-md px-1.5 py-0.5 bg-[var(--studio-canvas)] text-[#14121E]"
                                >
                                  {DEAL_STAGES.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                                {nextStage && (
                                  <button
                                    type="button"
                                    onClick={() => requestStageChange(deal, nextStage.value)}
                                    title={`Advance to ${nextStage.label}`}
                                    aria-label={`Advance ${deal.title} to ${nextStage.label}`}
                                    className="rounded-md border border-[#14121E] bg-[#D7FF40] p-1 text-[#14121E] hover:brightness-95"
                                  >
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <button
                                  type="button"
                                  onClick={() => setDetailDealId(deal.id)}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-[#14121E] px-2 py-1 text-[10px] font-extrabold text-[#D7FF40] hover:brightness-110"
                                >
                                  <Eye className="w-3 h-3" />
                                  360° Details
                                </button>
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
                                            { label: 'Contact', value: `${deal.contactName} (${snap?.email || deal.contactEmail || '—'})` },
                                            { label: 'Phone / WhatsApp', value: snap?.phone || '—' },
                                            { label: 'Area / City', value: snap?.area || '—' },
                                            { label: 'Category', value: snap?.category || '—' },
                                            { label: 'Source / Rep', value: `${snap?.source || '—'} · ${snap?.generatedBy || '—'}` },
                                            { label: 'GSTIN', value: snap?.gstin || '—' },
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
                            </div>
                          </article>
                          );
                        })}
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
                          const snap = dealSnapshotMap.get(deal.id);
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
                                <div className="flex flex-wrap items-center gap-1 mb-1">
                                  <span className="inline-flex items-center gap-1 rounded border border-[#14121E] bg-[#F5F2EB] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#14121E]">
                                    {getEffectiveUniqueCode('PL', deal)}
                                  </span>
                                  {snap?.matchedClient && (
                                    <span className="rounded border border-[#0F766E]/40 bg-[#CCFBF1] px-1.5 py-0.5 text-[10px] font-extrabold text-[#0F766E]">
                                      Client
                                    </span>
                                  )}
                                  {snap?.source && (
                                    <span className="rounded bg-[#EDE9FE] px-1.5 py-0.5 text-[10px] font-bold text-[#6D28D9]">
                                      {snap.source}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setDetailDealId(deal.id)}
                                  className="text-left font-bold text-[#14121E] hover:text-[#6D28D9] transition"
                                >
                                  {deal.title}
                                </button>
                                <p className="text-xs text-[#58546B] mt-0.5">
                                  {deal.serviceLines.join(' · ') || 'General Retainer'} · Close{' '}
                                  <span className={snap?.isCloseOverdue ? 'text-[#9F1239] font-bold' : ''}>
                                    {deal.expectedCloseDate || 'TBD'}
                                  </span>
                                  {snap?.generatedBy ? ` · Rep: ${snap.generatedBy}` : ''}
                                </p>
                              </td>
                              <td className="py-3.5 px-4">
                                <p className="text-[#14121E] font-bold">{deal.companyName}</p>
                                <p className="text-xs text-[#58546B]">
                                  {deal.contactName}
                                  {snap?.area ? ` · ${snap.area}` : ''}
                                  {snap?.category ? ` · ${snap.category}` : ''}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                  {snap?.phone && (
                                    <span className="font-mono text-[11px] font-bold text-[#14121E]">
                                      {snap.phone}
                                    </span>
                                  )}
                                  {snap?.telHref && (
                                    <a
                                      href={snap.telHref}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        startActiveCallSession({
                                          businessName: deal.companyName,
                                          contactName: deal.contactName,
                                          phone: snap.phone,
                                          leadId: snap.matchedLead?.id,
                                          clientId: snap.matchedClient?.id,
                                          source: 'pipeline',
                                        });
                                      }}
                                      className="rounded border border-[#14121E] bg-[#CCFBF1] p-0.5 text-[#0F766E]"
                                      title="Call"
                                    >
                                      <PhoneCall className="w-3 h-3" />
                                    </a>
                                  )}
                                  {snap?.whatsappHref && (
                                    <a href={snap.whatsappHref} target="_blank" rel="noopener noreferrer" className="rounded border border-[#14121E] bg-[#D7FF40] p-0.5 text-[#14121E]" title="WhatsApp">
                                      <MessageCircle className="w-3 h-3" />
                                    </a>
                                  )}
                                  {snap?.email && (
                                    <a href={`mailto:${snap.email}`} className="rounded border border-[#14121E] bg-white p-0.5 text-[#14121E]" title={snap.email}>
                                      <Mail className="w-3 h-3" />
                                    </a>
                                  )}
                                </div>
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
                                {snap?.openInvoiceTotal ? (
                                  <span
                                    className={`mt-1 inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-extrabold ${
                                      snap.overdueInvoiceCount > 0
                                        ? 'bg-[#FFE4E6] text-[#9F1239]'
                                        : 'bg-[#FEF3C7] text-[#92400E]'
                                    }`}
                                  >
                                    Dues {formatCurrency(snap.openInvoiceTotal, currency)}
                                  </span>
                                ) : null}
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
                                    onClick={() => setDetailDealId(deal.id)}
                                    className="rounded-lg border-2 border-[#14121E] bg-[#14121E] px-2 py-1 text-[11px] font-extrabold text-[#D7FF40] hover:brightness-110 transition"
                                    title="Open 360° client details"
                                  >
                                    360°
                                  </button>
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

          {!editingDeal && (clients.length > 0 || leadContacts.length > 0) && (
            <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#F5F2EB] p-3">
              <label htmlFor="deal-autofill" className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-1">
                One-Tap Autofill from Existing Client or Lead
              </label>
              <select
                id="deal-autofill"
                defaultValue=""
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.startsWith('client:')) {
                    const c = clients.find((x) => x.id === val.slice(7));
                    if (c) applyClientAutofillToDeal(c);
                  } else if (val.startsWith('lead:')) {
                    const l = leadContacts.find((x) => x.id === val.slice(5));
                    if (l) applyLeadAutofillToDeal(l);
                  }
                }}
                className="studio-input !py-1.5 text-xs font-bold bg-white"
              >
                <option value="">Choose a Client or Lead to auto-fill all details...</option>
                {clients.length > 0 && (
                  <optgroup label="Active Clients">
                    {clients.map((c) => (
                      <option key={c.id} value={`client:${c.id}`}>
                        {c.name} — {c.contactName || c.industry}
                      </option>
                    ))}
                  </optgroup>
                )}
                {leadContacts.length > 0 && (
                  <optgroup label="Lead Datasheet">
                    {leadContacts.map((l) => (
                      <option key={l.id} value={`lead:${l.id}`}>
                        {l.businessName} — {l.phone || l.contactPerson}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="deal-phone" className="block text-xs font-bold text-[#14121E] mb-1">
                Phone / WhatsApp
              </label>
              <input
                id="deal-phone"
                type="tel"
                value={dPhone}
                onChange={(e) => setDPhone(e.target.value)}
                placeholder="+91 98..."
                className="studio-input font-mono"
              />
            </div>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="deal-area" className="block text-xs font-bold text-[#14121E] mb-1">
                Area / City
              </label>
              <input
                id="deal-area"
                type="text"
                value={dArea}
                onChange={(e) => setDArea(e.target.value)}
                placeholder="Bandra, Mumbai"
                className="studio-input text-xs"
              />
            </div>
            <div>
              <label htmlFor="deal-category" className="block text-xs font-bold text-[#14121E] mb-1">
                Industry / Niche
              </label>
              <input
                id="deal-category"
                type="text"
                value={dCategory}
                onChange={(e) => setDCategory(e.target.value)}
                placeholder="Cafe, D2C, Real Estate"
                className="studio-input text-xs"
              />
            </div>
            <div>
              <label htmlFor="deal-source" className="block text-xs font-bold text-[#14121E] mb-1">
                Lead Source
              </label>
              <input
                id="deal-source"
                type="text"
                value={dSource}
                onChange={(e) => setDSource(e.target.value)}
                placeholder="Referral, Instagram..."
                className="studio-input text-xs"
              />
            </div>
            <div>
              <label htmlFor="deal-rep" className="block text-xs font-bold text-[#14121E] mb-1">
                Generated By / Rep
              </label>
              <input
                id="deal-rep"
                type="text"
                value={dGeneratedBy}
                onChange={(e) => setDGeneratedBy(e.target.value)}
                placeholder="Rep name"
                className="studio-input text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="deal-website" className="block text-xs font-bold text-[#14121E] mb-1">
                Website / Instagram URL
              </label>
              <input
                id="deal-website"
                type="text"
                value={dWebsite}
                onChange={(e) => setDWebsite(e.target.value)}
                placeholder="brand.in"
                className="studio-input font-mono text-xs"
              />
            </div>
            <div>
              <label htmlFor="deal-pitch" className="block text-xs font-bold text-[#14121E] mb-1">
                Pitch Angle / Offer
              </label>
              <input
                id="deal-pitch"
                type="text"
                value={dPitchAngle}
                onChange={(e) => setDPitchAngle(e.target.value)}
                placeholder="e.g., 12 Reels + Meta Ads"
                className="studio-input text-xs"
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

      {/* Deal & Client 360° Full Detail Modal */}
      <Modal
        open={Boolean(detailDeal && detailDealSnapshot)}
        onClose={() => setDetailDealId(null)}
        title={detailDeal ? `${detailDeal.companyName} — Deal & Client 360°` : 'Deal Details'}
        subtitle={detailDeal ? `${getEffectiveUniqueCode('PL', detailDeal)} · ${detailDeal.title}` : undefined}
        maxWidthClass="max-w-3xl"
      >
        {detailDeal && detailDealSnapshot && (
          <div className="space-y-4">
            {/* KPI Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-3">
                <span className="text-[10px] font-extrabold uppercase text-[#58546B]">Monthly Value</span>
                <p className="font-mono text-base font-extrabold text-[#14121E] mt-0.5">
                  {formatCurrency(detailDeal.value, currency)}
                </p>
              </div>
              <div className="rounded-xl border-2 border-[#14121E] bg-[#EDE9FE] p-3">
                <span className="text-[10px] font-extrabold uppercase text-[#6D28D9]">Weighted / Win %</span>
                <p className="font-mono text-base font-extrabold text-[#14121E] mt-0.5">
                  {detailDeal.probability}%
                </p>
              </div>
              <div className="rounded-xl border-2 border-[#14121E] bg-[#CCFBF1] p-3">
                <span className="text-[10px] font-extrabold uppercase text-[#0F766E]">Open Invoices</span>
                <p className="font-mono text-base font-extrabold text-[#14121E] mt-0.5">
                  {detailDealSnapshot.openInvoiceCount}
                  {detailDealSnapshot.openInvoiceTotal > 0
                    ? ` · ${formatCurrency(detailDealSnapshot.openInvoiceTotal, currency)}`
                    : ''}
                </p>
              </div>
              <div className="rounded-xl border-2 border-[#14121E] bg-[#FEF3C7] p-3">
                <span className="text-[10px] font-extrabold uppercase text-[#92400E]">Active Work</span>
                <p className="font-mono text-base font-extrabold text-[#14121E] mt-0.5">
                  {detailDealSnapshot.activeTaskCount} Tasks · {detailDealSnapshot.activeCampaignCount} Ads
                </p>
              </div>
            </div>

            {/* One-tap Contact Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {detailDealSnapshot.telHref && (
                <a
                  href={detailDealSnapshot.telHref}
                  onClick={() =>
                    startActiveCallSession({
                      businessName: detailDealSnapshot.companyName,
                      contactName: detailDealSnapshot.contactName,
                      phone: detailDealSnapshot.phone,
                      leadId: detailDealSnapshot.matchedLead?.id,
                      clientId: detailDealSnapshot.matchedClient?.id,
                      source: 'pipeline',
                    })
                  }
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#CCFBF1] px-3 py-1.5 text-xs font-extrabold text-[#0F766E] hover:brightness-95"
                >
                  <PhoneCall className="w-4 h-4" />
                  Call {detailDealSnapshot.phone}
                </a>
              )}
              {detailDealSnapshot.whatsappHref && (
                <a
                  href={detailDealSnapshot.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:brightness-95"
                >
                  <MessageCircle className="w-4 h-4" />
                  WhatsApp Pitch
                </a>
              )}
              {detailDealSnapshot.email && (
                <a
                  href={`mailto:${detailDealSnapshot.email}`}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-white px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:bg-[#EDE9FE]"
                >
                  <Mail className="w-4 h-4" />
                  Email
                </a>
              )}
              {detailDealSnapshot.safeWebsiteHref && (
                <a
                  href={detailDealSnapshot.safeWebsiteHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-white px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:bg-[#F5F2EB]"
                >
                  <ExternalLink className="w-4 h-4" />
                  Website
                </a>
              )}
            </div>

            {/* Structured Client & Lead Dossier Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border-2 border-[#14121E]/20 bg-[#FAF8F2] p-3.5 space-y-1.5">
                <h4 className="font-display text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                  Contact &amp; Lead Attribution
                </h4>
                <p><strong>Contact:</strong> {detailDealSnapshot.contactName}</p>
                <p><strong>Phone / WhatsApp:</strong> <span className="font-mono">{detailDealSnapshot.phone || '—'}</span></p>
                <p><strong>Email:</strong> <span className="font-mono">{detailDealSnapshot.email || '—'}</span></p>
                <p><strong>Area / City:</strong> {detailDealSnapshot.area || '—'}</p>
                <p><strong>Industry / Category:</strong> {detailDealSnapshot.category || '—'}</p>
                <p><strong>Source:</strong> {detailDealSnapshot.source || '—'}</p>
                <p><strong>Generated By / Rep:</strong> {detailDealSnapshot.generatedBy || '—'}</p>
                <p><strong>Follow-Up Date:</strong> {detailDealSnapshot.followUpDate || '—'}</p>
              </div>
              <div className="rounded-xl border-2 border-[#14121E]/20 bg-[#FAF8F2] p-3.5 space-y-1.5">
                <h4 className="font-display text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                  Account, Billing &amp; Deal Terms
                </h4>
                <p><strong>Stage:</strong> {DEAL_STAGES.find((s) => s.value === detailDeal.stage)?.label ?? detailDeal.stage}</p>
                <p><strong>Expected Close:</strong> {detailDeal.expectedCloseDate || '—'}</p>
                <p><strong>Services:</strong> {detailDeal.serviceLines.join(', ') || '—'}</p>
                <p><strong>Linked Client Status:</strong> {detailDealSnapshot.matchedClient ? `${detailDealSnapshot.clientStatus} (${detailDealSnapshot.clientHealth})` : 'Prospect (Not Converted Yet)'}</p>
                <p><strong>GSTIN:</strong> <span className="font-mono">{detailDealSnapshot.gstin || '—'}</span></p>
                <p><strong>Billing Address:</strong> {detailDealSnapshot.billingAddress || '—'}</p>
                <p><strong>Account Manager:</strong> {detailDealSnapshot.accountManager || '—'}</p>
                <p><strong>Renewal Date:</strong> {detailDealSnapshot.renewalDate || '—'}</p>
              </div>
            </div>

            {(detailDealSnapshot.pitchAngle || detailDealSnapshot.companyAbout || detailDealSnapshot.freeNotes) && (
              <div className="rounded-xl border-2 border-[#14121E]/20 bg-white p-3.5 space-y-2 text-xs">
                {detailDealSnapshot.pitchAngle && (
                  <p><strong>Pitch Angle:</strong> {detailDealSnapshot.pitchAngle}</p>
                )}
                {detailDealSnapshot.companyAbout && (
                  <p><strong>About Brand:</strong> {detailDealSnapshot.companyAbout}</p>
                )}
                {detailDealSnapshot.freeNotes && (
                  <p className="whitespace-pre-wrap"><strong>Notes:</strong> {detailDealSnapshot.freeNotes}</p>
                )}
              </div>
            )}

            {/* Quick Workflow Actions */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#14121E]/15">
              {detailDealSnapshot.matchedClient && (
                <button
                  type="button"
                  onClick={() => {
                    const cid = detailDealSnapshot.matchedClient!.id;
                    setDetailDealId(null);
                    setDetailClientId(cid);
                  }}
                  className="studio-btn-outline px-3 py-2 text-xs"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  Open Full Client Profile
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const target = detailDeal;
                  setDetailDealId(null);
                  openEditDealModal(target);
                }}
                className="studio-btn-outline px-3 py-2 text-xs"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Deal
              </button>
              {onCreateQuotationFromDeal && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailDeal;
                    setDetailDealId(null);
                    onCreateQuotationFromDeal(target);
                  }}
                  className="studio-btn-primary px-3 py-2 text-xs"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Create Quote
                </button>
              )}
              {detailDeal.stage !== 'won' && detailDeal.stage !== 'lost' && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailDeal;
                    setDetailDealId(null);
                    handleConvertDeal(target);
                  }}
                  className="studio-btn-pop px-3 py-2 text-xs"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Convert to Client
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
