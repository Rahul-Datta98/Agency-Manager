import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Database,
  LayoutGrid,
  LogIn,
  LogOut,
  MessageSquare,
  Palette,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  createFirestoreRecord,
  deleteFirestoreRecord,
  loadWorkspaceFromFirestore,
  seedStarterDatasetToFirestore,
  updateFirestoreRecord,
  updateUserProfileInFirestore,
} from './lib/erpStore';
import { createDemoDataset, type ErpDataset } from './data/demoSeed';
import type {
  AutomationFlow,
  AutomationStatus,
  Campaign,
  ChatterLog,
  Client,
  CreativeAsset,
  CreativeStatus,
  Deal,
  DeliverableTask,
  Expense,
  HelpdeskTicket,
  Invoice,
  KnowledgeDoc,
  LeaveRequest,
  LeaveStatus,
  MediaPlanRow,
  NavSection,
  QuotaCounters,
  Quotation,
  QuotationStatus,
  TeamMember,
  TicketStage,
  TimeEntry,
  UserProfile,
  UtmLink,
  WorkspaceRole,
  WorkspaceRoleType,
} from './types/erp';
import { WORKSPACE_ROLES } from './types/erp';
import {
  computeAgencyNotifications,
  computeAgencySummary,
  computeInvoiceTotal,
  computeQuotationTotal,
  generateSafeId,
  type RetainerAlert,
} from './utils/erpCalculations';
import { OdooHomeView, type StudioThemeId } from './components/OdooHomeView';
import { OdooChatterDrawer, type ChatterRecordContext } from './components/OdooChatterDrawer';
import { OverviewView } from './components/OverviewView';
import { DiscussChatterView } from './components/DiscussChatterView';
import { CrmPipelineView } from './components/CrmPipelineView';
import { SalesQuotationsView } from './components/SalesQuotationsView';
import { CampaignsView } from './components/CampaignsView';
import { DeliverablesView } from './components/DeliverablesView';
import { TimeCapacityView } from './components/TimeCapacityView';
import { FinanceView } from './components/FinanceView';
import { HrTimeOffView } from './components/HrTimeOffView';
import { HelpdeskView } from './components/HelpdeskView';
import { KnowledgeWikiView } from './components/KnowledgeWikiView';
import { ClientPortalView, SettingsView } from './components/PortalAndSettingsView';
import { AiCopilotView } from './components/AiCopilotView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';

const SANDBOX_STORAGE_KEY = 'meridian_erp_sandbox_v3';
const STUDIO_THEME_KEY = 'meridian_studio_theme_v1';
const MRR_GOAL_KEY = 'meridian_mrr_goal_v1';
const ACTIVE_ROLE_KEY = 'meridian_active_role_v1';

const APP_META: Record<NavSection, { label: string; peers: NavSection[] }> = {
  home: { label: 'Meridian Studio', peers: ['copilot', 'overview', 'crm', 'sales', 'finance'] },
  copilot: { label: 'AI Copilot', peers: ['crm', 'sales', 'campaigns', 'deliverables', 'knowledge'] },
  overview: { label: 'Dashboards', peers: ['copilot', 'crm', 'sales', 'campaigns', 'finance'] },
  discuss: { label: 'Discuss', peers: ['crm', 'sales', 'deliverables', 'helpdesk'] },
  crm: { label: 'CRM', peers: ['copilot', 'sales', 'campaigns', 'finance'] },
  sales: { label: 'Sales', peers: ['copilot', 'crm', 'finance', 'portal'] },
  campaigns: { label: 'Marketing', peers: ['copilot', 'crm', 'deliverables', 'overview'] },
  deliverables: { label: 'Projects', peers: ['time', 'helpdesk', 'knowledge', 'portal'] },
  time: { label: 'Timesheets', peers: ['deliverables', 'hr', 'finance'] },
  finance: { label: 'Accounting', peers: ['sales', 'crm', 'time', 'portal'] },
  hr: { label: 'Employees & HR', peers: ['time', 'deliverables', 'knowledge'] },
  helpdesk: { label: 'Helpdesk', peers: ['deliverables', 'crm', 'discuss', 'knowledge'] },
  knowledge: { label: 'Knowledge', peers: ['copilot', 'deliverables', 'hr', 'helpdesk'] },
  portal: { label: 'Client Portal', peers: ['overview', 'campaigns', 'deliverables', 'finance'] },
  settings: { label: 'Settings', peers: ['overview', 'hr', 'finance'] },
};

const THEME_OPTIONS: { id: StudioThemeId; label: string; swatch: string }[] = [
  { id: 'pop', label: 'Pop Studio', swatch: '#7C3AED' },
  { id: 'acid', label: 'Acid Mint', swatch: '#0D9488' },
  { id: 'sunset', label: 'Sunset Pop', swatch: '#FF5C35' },
];

function loadLocalSandbox(): ErpDataset {
  const defaults = createDemoDataset('demo_workspace');
  try {
    const raw = window.localStorage.getItem(SANDBOX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ErpDataset>;
      if (parsed && parsed.profile && Array.isArray(parsed.clients)) {
        return {
          ...defaults,
          ...parsed,
          quotations: Array.isArray(parsed.quotations) ? parsed.quotations : defaults.quotations,
          automations: Array.isArray(parsed.automations) ? parsed.automations : defaults.automations,
          leaveRequests: Array.isArray(parsed.leaveRequests)
            ? parsed.leaveRequests
            : defaults.leaveRequests,
          tickets: Array.isArray(parsed.tickets) ? parsed.tickets : defaults.tickets,
          knowledgeDocs: Array.isArray(parsed.knowledgeDocs)
            ? parsed.knowledgeDocs
            : defaults.knowledgeDocs,
          chatterLogs: Array.isArray(parsed.chatterLogs) ? parsed.chatterLogs : defaults.chatterLogs,
          workspaceRoles: Array.isArray(parsed.workspaceRoles)
            ? parsed.workspaceRoles
            : defaults.workspaceRoles,
          utmLinks: Array.isArray(parsed.utmLinks) ? parsed.utmLinks : defaults.utmLinks,
          creativeAssets: Array.isArray(parsed.creativeAssets)
            ? parsed.creativeAssets
            : defaults.creativeAssets,
          mediaPlans: Array.isArray(parsed.mediaPlans) ? parsed.mediaPlans : defaults.mediaPlans,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return defaults;
}

function loadStudioTheme(): StudioThemeId {
  try {
    const raw = window.localStorage.getItem(STUDIO_THEME_KEY);
    if (raw === 'pop' || raw === 'acid' || raw === 'sunset') return raw;
  } catch {
    // ignore
  }
  return 'pop';
}

function loadMrrGoal(): number {
  try {
    const raw = Number(window.localStorage.getItem(MRR_GOAL_KEY));
    if (Number.isFinite(raw) && raw >= 1000) return raw;
  } catch {
    // ignore
  }
  return 60000;
}

function parseInitialPortalParams(): { portalClientId: string | null; forceClientView: boolean } {
  try {
    const params = new URLSearchParams(window.location.search);
    const portalClientId = params.get('portal');
    const view = params.get('view');
    return {
      portalClientId: portalClientId ? portalClientId.trim() : null,
      forceClientView: view === 'client' && Boolean(portalClientId),
    };
  } catch {
    return { portalClientId: null, forceClientView: false };
  }
}

function loadActiveRole(forceClientView: boolean): WorkspaceRoleType {
  if (forceClientView) return 'client_viewer';
  try {
    const raw = window.localStorage.getItem(ACTIVE_ROLE_KEY);
    if (
      raw === 'owner' ||
      raw === 'account_manager' ||
      raw === 'creative_media' ||
      raw === 'client_viewer'
    ) {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'owner';
}

export default function App() {
  const initialPortal = useMemo(() => parseInitialPortalParams(), []);
  const [activeNav, setActiveNav] = useState<NavSection>(
    initialPortal.portalClientId ? 'portal' : 'home',
  );
  const [lastApp, setLastApp] = useState<NavSection>('overview');
  const [studioTheme, setStudioTheme] = useState<StudioThemeId>(() => loadStudioTheme());
  const [mrrGoal, setMrrGoal] = useState<number>(() => loadMrrGoal());
  const [activeRole, setActiveRole] = useState<WorkspaceRoleType>(() =>
    loadActiveRole(initialPortal.forceClientView),
  );
  const [portalClientId, setPortalClientId] = useState<string | null>(initialPortal.portalClientId);
  const [notifOpen, setNotifOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [chatterCtx, setChatterCtx] = useState<ChatterRecordContext | null>(null);
  const [toast, setToast] = useState<{ text: string; actionLabel?: string; actionNav?: NavSection } | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [seedingCloud, setSeedingCloud] = useState(false);

  const [data, setData] = useState<ErpDataset>(() => loadLocalSandbox());
  const [quota, setQuota] = useState<QuotaCounters>({ reads: 0, writes: 0, deletes: 0 });

  const handleChangeTheme = useCallback((next: StudioThemeId) => {
    setStudioTheme(next);
    try {
      window.localStorage.setItem(STUDIO_THEME_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const handleChangeMrrGoal = useCallback((nextGoal: number) => {
    const safe = Math.max(1000, Math.round(nextGoal));
    setMrrGoal(safe);
    try {
      window.localStorage.setItem(MRR_GOAL_KEY, String(safe));
    } catch {
      // ignore
    }
  }, []);

  const handleChangeActiveRole = useCallback((nextRole: WorkspaceRoleType) => {
    setActiveRole(nextRole);
    try {
      window.localStorage.setItem(ACTIVE_ROLE_KEY, nextRole);
    } catch {
      // ignore
    }
    if (nextRole === 'client_viewer') {
      setActiveNav('portal');
    } else if (nextRole === 'owner') {
      setPortalClientId(null);
    }
  }, []);

  const showToast = useCallback(
    (text: string, actionLabel?: string, actionNav?: NavSection) => {
      setToast({ text, actionLabel, actionNav });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Ctrl+K / Cmd+K Studio Command Palette shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setCommandOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigateTo = useCallback((section: NavSection) => {
    if (section !== 'home') {
      setLastApp(section);
    }
    setActiveNav(section);
    setCommandOpen(false);
    setNotifOpen(false);
    setCommandQuery('');
  }, []);

  const toggleAppSwitcher = () => {
    if (activeNav === 'home') {
      setActiveNav(lastApp);
    } else {
      setActiveNav('home');
    }
  };

  const bumpQuota = useCallback((delta: Partial<QuotaCounters>) => {
    setQuota((prev) => ({
      reads: prev.reads + (delta.reads ?? 0),
      writes: prev.writes + (delta.writes ?? 0),
      deletes: prev.deletes + (delta.deletes ?? 0),
    }));
  }, []);

  // Persist local sandbox whenever signed out
  useEffect(() => {
    if (!authReady || user) return;
    try {
      window.localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(data));
    } catch {
      // ignore storage quota errors
    }
  }, [data, authReady, user]);

  const refreshCloudWorkspace = useCallback(
    async (firebaseUser: User) => {
      setLoadingCloud(true);
      setAuthError(null);
      try {
        const cloudData = await loadWorkspaceFromFirestore(
          firebaseUser.uid,
          firebaseUser.email ?? '',
          firebaseUser.displayName ?? 'Agency Owner',
          bumpQuota,
        );
        setData(cloudData);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to sync with Firestore.';
        if (msg.includes('Quota exceeded')) {
          setAuthError(
            'Firestore daily free-tier quota exceeded. Quota resets at midnight Pacific time.',
          );
        } else {
          setAuthError('Could not load cloud records. Please verify Firebase rules and retry.');
        }
      } finally {
        setLoadingCloud(false);
      }
    },
    [bumpQuota],
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void refreshCloudWorkspace(nextUser);
      } else {
        setData(loadLocalSandbox());
      }
    });
    return unsubscribe;
  }, [refreshCloudWorkspace]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Google sign-in failed. Allow popups for this workspace and try again.');
      }
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setData(loadLocalSandbox());
  };

  const handleSeedCloudDemo = async () => {
    if (!user) return;
    setSeedingCloud(true);
    setAuthError(null);
    try {
      const seeded = await seedStarterDatasetToFirestore(user.uid, bumpQuota);
      setData((prev) => ({
        ...seeded,
        profile: { ...prev.profile, seededDemo: true },
      }));
      showToast('Starter agency dataset loaded into Firebase.');
    } catch {
      setAuthError('Failed to seed starter agency records into Firestore.');
    } finally {
      setSeedingCloud(false);
    }
  };

  const handleResetLocalDemo = () => {
    const fresh = createDemoDataset('demo_workspace');
    setData(fresh);
    try {
      window.localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // ignore
    }
    showToast('Local sandbox reset to starter dataset.');
  };

  const ownerId = user?.uid ?? 'demo_workspace';

  // --- CRUD Handlers (Unified Cloud Firestore + Local Sandbox) ---

  const handleCreateClient = async (client: Client) => {
    if (user) await createFirestoreRecord('clients', client, bumpQuota);
    setData((prev) => ({ ...prev, clients: [client, ...prev.clients] }));
  };

  const handleUpdateClient = async (id: string, patch: Partial<Client>) => {
    if (user) await updateFirestoreRecord('clients', id, patch as Record<string, unknown>, bumpQuota);
    setData((prev) => ({
      ...prev,
      clients: prev.clients.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const handleDeleteClient = async (id: string) => {
    if (user) await deleteFirestoreRecord('clients', id, bumpQuota);
    setData((prev) => ({ ...prev, clients: prev.clients.filter((c) => c.id !== id) }));
  };

  const handleCreateDeal = async (deal: Deal) => {
    if (user) await createFirestoreRecord('deals', deal, bumpQuota);
    setData((prev) => ({ ...prev, deals: [deal, ...prev.deals] }));
  };

  const handleUpdateDeal = async (id: string, patch: Partial<Deal>) => {
    if (user) await updateFirestoreRecord('deals', id, patch as Record<string, unknown>, bumpQuota);
    setData((prev) => ({
      ...prev,
      deals: prev.deals.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
    setChatterCtx((prev) =>
      prev && prev.recordId === id && patch.stage ? { ...prev, currentStage: patch.stage } : prev,
    );
  };

  const handleDeleteDeal = async (id: string) => {
    if (user) await deleteFirestoreRecord('deals', id, bumpQuota);
    setData((prev) => ({ ...prev, deals: prev.deals.filter((d) => d.id !== id) }));
  };

  const handleConvertDealToClient = async (deal: Deal, newClient: Client) => {
    if (user) {
      await createFirestoreRecord('clients', newClient, bumpQuota);
      await updateFirestoreRecord('deals', deal.id, { stage: 'won', probability: 100 }, bumpQuota);
    }
    setData((prev) => ({
      ...prev,
      clients: [newClient, ...prev.clients],
      deals: prev.deals.map((d) =>
        d.id === deal.id ? { ...d, stage: 'won', probability: 100 } : d,
      ),
    }));
    showToast(`Converted ${deal.companyName} into an onboarding client.`);
  };

  // Quotations (Sales)
  const handleAddQuotation = (input: Omit<Quotation, 'id' | 'ownerId'>) => {
    const rec: Quotation = { ...input, id: generateSafeId('quo'), ownerId };
    if (user) void createFirestoreRecord('quotations', rec, bumpQuota);
    setData((prev) => ({ ...prev, quotations: [rec, ...prev.quotations] }));
    showToast(`Quotation ${rec.quoteNumber} created.`);
  };

  const handleUpdateQuotation = (
    id: string,
    patch: Partial<Omit<Quotation, 'id' | 'ownerId'>>,
  ) => {
    if (user) void updateFirestoreRecord('quotations', id, patch as Record<string, unknown>, bumpQuota);
    setData((prev) => ({
      ...prev,
      quotations: prev.quotations.map((q) => (q.id === id ? { ...q, ...patch } : q)),
    }));
    showToast('Quotation updated.');
  };

  const handleUpdateQuotationStatus = (id: string, status: QuotationStatus) => {
    if (user) void updateFirestoreRecord('quotations', id, { status }, bumpQuota);
    setData((prev) => ({
      ...prev,
      quotations: prev.quotations.map((q) => (q.id === id ? { ...q, status } : q)),
    }));
    setChatterCtx((prev) => (prev && prev.recordId === id ? { ...prev, currentStage: status } : prev));
  };

  const handleDeleteQuotation = (id: string) => {
    if (user) void deleteFirestoreRecord('quotations', id, bumpQuota);
    setData((prev) => ({ ...prev, quotations: prev.quotations.filter((q) => q.id !== id) }));
  };

  const handleCreateQuotationFromDeal = (deal: Deal) => {
    const matchedClient = data.clients.find(
      (c) => c.name.toLowerCase() === deal.companyName.toLowerCase(),
    );
    const totals = computeQuotationTotal(deal.value, 0, 0, data.profile.defaultTaxRate);
    const quoteNumber = `S${String(44 + data.quotations.length).padStart(5, '0')}`;
    const rec: Quotation = {
      id: generateSafeId('quo'),
      ownerId,
      quoteNumber,
      clientId: matchedClient?.id ?? '',
      clientName: deal.companyName,
      title: deal.title,
      status: 'draft',
      validUntil: deal.expectedCloseDate || '2027-01-31',
      retainerAmount: deal.value,
      setupFee: 0,
      discountPct: 0,
      taxRate: data.profile.defaultTaxRate,
      totalAmount: totals.grandTotal,
      lineItems:
        deal.serviceLines.length > 0
          ? deal.serviceLines.map((s) => `${s} Retainer Scope`)
          : [deal.title],
      notes: deal.notes || `Generated from CRM opportunity for ${deal.contactName}.`,
    };
    if (user) void createFirestoreRecord('quotations', rec, bumpQuota);
    setData((prev) => ({ ...prev, quotations: [rec, ...prev.quotations] }));
    navigateTo('sales');
    showToast(`Draft quotation ${quoteNumber} created from CRM deal.`);
  };

  // Discuss & Chatter
  const handleAddChatterLog = (input: Omit<ChatterLog, 'id' | 'ownerId'>) => {
    const rec: ChatterLog = { ...input, id: generateSafeId('cht'), ownerId };
    if (user) void createFirestoreRecord('chatterLogs', rec, bumpQuota);
    setData((prev) => ({ ...prev, chatterLogs: [rec, ...prev.chatterLogs] }));
  };

  const handleToggleChatterDone = (id: string, done: boolean) => {
    if (user) void updateFirestoreRecord('chatterLogs', id, { done }, bumpQuota);
    setData((prev) => ({
      ...prev,
      chatterLogs: prev.chatterLogs.map((l) => (l.id === id ? { ...l, done } : l)),
    }));
  };

  const handleDeleteChatterLog = (id: string) => {
    if (user) void deleteFirestoreRecord('chatterLogs', id, bumpQuota);
    setData((prev) => ({ ...prev, chatterLogs: prev.chatterLogs.filter((l) => l.id !== id) }));
  };

  // Accounting (Invoices & Expenses)
  const handleCreateInvoice = async (inv: Invoice) => {
    if (user) await createFirestoreRecord('invoices', inv, bumpQuota);
    setData((prev) => ({ ...prev, invoices: [inv, ...prev.invoices] }));
  };

  const handleUpdateInvoice = async (id: string, patch: Partial<Invoice>) => {
    if (user) await updateFirestoreRecord('invoices', id, patch as Record<string, unknown>, bumpQuota);
    setData((prev) => ({
      ...prev,
      invoices: prev.invoices.map((i) => (i.id === id ? { ...i, ...patch } : i)),
    }));
  };

  const handleDeleteInvoice = async (id: string) => {
    if (user) await deleteFirestoreRecord('invoices', id, bumpQuota);
    setData((prev) => ({ ...prev, invoices: prev.invoices.filter((i) => i.id !== id) }));
  };

  const handleCreateExpense = async (exp: Expense) => {
    if (user) await createFirestoreRecord('expenses', exp, bumpQuota);
    setData((prev) => ({ ...prev, expenses: [exp, ...prev.expenses] }));
  };

  const handleUpdateExpense = async (id: string, patch: Partial<Expense>) => {
    if (user) await updateFirestoreRecord('expenses', id, patch as Record<string, unknown>, bumpQuota);
    setData((prev) => ({
      ...prev,
      expenses: prev.expenses.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
  };

  const handleDeleteExpense = async (id: string) => {
    if (user) await deleteFirestoreRecord('expenses', id, bumpQuota);
    setData((prev) => ({ ...prev, expenses: prev.expenses.filter((e) => e.id !== id) }));
  };

  const handleCreateInvoiceFromQuotation = async (quote: Quotation) => {
    let targetClientId = quote.clientId;
    let targetClientName = quote.clientName;

    if (!targetClientId) {
      const existing = data.clients.find(
        (c) => c.name.toLowerCase() === quote.clientName.toLowerCase(),
      );
      if (existing) {
        targetClientId = existing.id;
        targetClientName = existing.name;
      } else {
        const createdClient: Client = {
          id: generateSafeId('cli'),
          ownerId,
          name: quote.clientName,
          industry: 'Growth Account',
          contactName: 'Primary Stakeholder',
          contactEmail: '',
          status: 'onboarding',
          health: 'healthy',
          monthlyRetainer: quote.retainerAmount,
          retainerHours: Math.max(20, Math.round(quote.retainerAmount / 200)),
          billingCycle: 'monthly',
          accountManager: data.profile.displayName || 'Agency Owner',
          renewalDate: '2027-12-31',
          notes: `Auto-created from confirmed Sales Order ${quote.quoteNumber}.`,
        };
        await handleCreateClient(createdClient);
        targetClientId = createdClient.id;
        targetClientName = createdClient.name;
      }
    }

    const discountedRetainer =
      Math.round(quote.retainerAmount * (1 - quote.discountPct / 100) * 100) / 100;
    const discountedSetup = Math.round(quote.setupFee * (1 - quote.discountPct / 100) * 100) / 100;
    const total = computeInvoiceTotal(discountedRetainer, discountedSetup, 0, quote.taxRate);
    const invNum = `INV-2026-${1046 + data.invoices.length}`;

    const newInvoice: Invoice = {
      id: generateSafeId('inv'),
      ownerId,
      clientId: targetClientId,
      clientName: targetClientName,
      invoiceNumber: invNum,
      issueDate: '2026-12-12',
      dueDate: '2026-12-27',
      status: 'draft',
      retainerFee: discountedRetainer,
      projectFee: discountedSetup,
      mediaPassThrough: 0,
      taxRate: quote.taxRate,
      totalAmount: total,
      lineSummary: quote.lineItems.slice(0, 10),
      notes: `Generated from Sales Order ${quote.quoteNumber} (${quote.title}).`,
    };

    await handleCreateInvoice(newInvoice);
    handleUpdateQuotationStatus(quote.id, 'invoiced');
    handleAddChatterLog({
      channel: 'sales-wins',
      recordType: 'quotation',
      recordId: quote.id,
      recordTitle: `${quote.quoteNumber} · ${quote.clientName}`,
      author: data.profile.displayName || 'Agency Owner',
      message: `Converted Sales Order ${quote.quoteNumber} into Draft Invoice ${invNum}.`,
      logType: 'note',
      activityDueDate: '',
      done: false,
    });
    showToast(`Draft invoice ${invNum} created from ${quote.quoteNumber}.`, 'Open Accounting', 'finance');
  };

  // Campaigns & Automations
  const handleCreateCampaign = async (campaign: Campaign) => {
    if (user) await createFirestoreRecord('campaigns', campaign, bumpQuota);
    setData((prev) => ({ ...prev, campaigns: [campaign, ...prev.campaigns] }));
  };

  const handleUpdateCampaign = async (id: string, patch: Partial<Campaign>) => {
    if (user)
      await updateFirestoreRecord('campaigns', id, patch as Record<string, unknown>, bumpQuota);
    setData((prev) => ({
      ...prev,
      campaigns: prev.campaigns.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const handleDeleteCampaign = async (id: string) => {
    if (user) await deleteFirestoreRecord('campaigns', id, bumpQuota);
    setData((prev) => ({ ...prev, campaigns: prev.campaigns.filter((c) => c.id !== id) }));
  };

  const handleCreateAutomation = (input: Omit<AutomationFlow, 'id' | 'ownerId'>) => {
    const rec: AutomationFlow = { ...input, id: generateSafeId('aut'), ownerId };
    if (user) void createFirestoreRecord('automations', rec, bumpQuota);
    setData((prev) => ({ ...prev, automations: [rec, ...prev.automations] }));
  };

  const handleUpdateAutomationStatus = (id: string, status: AutomationStatus) => {
    if (user) void updateFirestoreRecord('automations', id, { status }, bumpQuota);
    setData((prev) => ({
      ...prev,
      automations: prev.automations.map((a) => (a.id === id ? { ...a, status } : a)),
    }));
  };

  const handleRunAutomation = (flow: AutomationFlow) => {
    const nextCount = flow.enrolledCount + 1;
    if (user) void updateFirestoreRecord('automations', flow.id, { enrolledCount: nextCount }, bumpQuota);
    setData((prev) => ({
      ...prev,
      automations: prev.automations.map((a) =>
        a.id === flow.id ? { ...a, enrolledCount: nextCount } : a,
      ),
    }));
    handleAddChatterLog({
      channel: 'media-buying',
      recordType: 'automation',
      recordId: flow.id,
      recordTitle: flow.name,
      author: data.profile.displayName || 'Agency Owner',
      message: `Triggered automation "${flow.name}" (${flow.channel}) — ${nextCount} total runs.`,
      logType: 'note',
      activityDueDate: '',
      done: false,
    });
    showToast(`Triggered "${flow.name}" (${nextCount} enrolled).`, 'View Discuss', 'discuss');
  };

  const handleDeleteAutomation = (id: string) => {
    if (user) void deleteFirestoreRecord('automations', id, bumpQuota);
    setData((prev) => ({ ...prev, automations: prev.automations.filter((a) => a.id !== id) }));
  };

  // Deliverables
  const handleCreateTask = async (task: DeliverableTask) => {
    if (user) await createFirestoreRecord('tasks', task, bumpQuota);
    setData((prev) => ({ ...prev, tasks: [task, ...prev.tasks] }));
  };

  const handleUpdateTask = async (id: string, patch: Partial<DeliverableTask>) => {
    if (user) await updateFirestoreRecord('tasks', id, patch as Record<string, unknown>, bumpQuota);
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
    setChatterCtx((prev) =>
      prev && prev.recordId === id && patch.status ? { ...prev, currentStage: patch.status } : prev,
    );
  };

  const handleDeleteTask = async (id: string) => {
    if (user) await deleteFirestoreRecord('tasks', id, bumpQuota);
    setData((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }));
  };

  // HR & Time Off
  const handleCreateMember = async (member: TeamMember) => {
    if (user) await createFirestoreRecord('teamMembers', member, bumpQuota);
    setData((prev) => ({ ...prev, teamMembers: [member, ...prev.teamMembers] }));
  };

  const handleAddMemberFromHr = (input: Omit<TeamMember, 'id' | 'ownerId'>) => {
    const rec: TeamMember = { ...input, id: generateSafeId('mem'), ownerId };
    void handleCreateMember(rec);
  };

  const handleUpdateMember = (
    id: string,
    patch: Partial<Omit<TeamMember, 'id' | 'ownerId'>>,
  ) => {
    if (user) void updateFirestoreRecord('teamMembers', id, patch as Record<string, unknown>, bumpQuota);
    setData((prev) => ({
      ...prev,
      teamMembers: prev.teamMembers.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
    showToast('Employee rate card updated.');
  };

  const handleDeleteMember = async (id: string) => {
    if (user) await deleteFirestoreRecord('teamMembers', id, bumpQuota);
    setData((prev) => ({ ...prev, teamMembers: prev.teamMembers.filter((m) => m.id !== id) }));
  };

  const handleAddLeaveRequest = (input: Omit<LeaveRequest, 'id' | 'ownerId'>) => {
    const rec: LeaveRequest = { ...input, id: generateSafeId('lvr'), ownerId };
    if (user) void createFirestoreRecord('leaveRequests', rec, bumpQuota);
    setData((prev) => ({ ...prev, leaveRequests: [rec, ...prev.leaveRequests] }));
  };

  const handleUpdateLeaveStatus = (id: string, status: LeaveStatus) => {
    if (user) void updateFirestoreRecord('leaveRequests', id, { status }, bumpQuota);
    setData((prev) => ({
      ...prev,
      leaveRequests: prev.leaveRequests.map((l) => (l.id === id ? { ...l, status } : l)),
    }));
  };

  const handleDeleteLeaveRequest = (id: string) => {
    if (user) void deleteFirestoreRecord('leaveRequests', id, bumpQuota);
    setData((prev) => ({ ...prev, leaveRequests: prev.leaveRequests.filter((l) => l.id !== id) }));
  };

  // Timesheets
  const handleCreateTimeEntry = async (entry: TimeEntry) => {
    if (user) await createFirestoreRecord('timeEntries', entry, bumpQuota);
    setData((prev) => ({ ...prev, timeEntries: [entry, ...prev.timeEntries] }));
    showToast(`Logged ${entry.hours}h for ${entry.clientName}.`);
  };

  const handleDeleteTimeEntry = async (id: string) => {
    if (user) await deleteFirestoreRecord('timeEntries', id, bumpQuota);
    setData((prev) => ({ ...prev, timeEntries: prev.timeEntries.filter((t) => t.id !== id) }));
  };

  // Helpdesk Tickets
  const handleAddTicket = (input: Omit<HelpdeskTicket, 'id' | 'ownerId'>) => {
    const rec: HelpdeskTicket = { ...input, id: generateSafeId('tkt'), ownerId };
    if (user) void createFirestoreRecord('tickets', rec, bumpQuota);
    setData((prev) => ({ ...prev, tickets: [rec, ...prev.tickets] }));
  };

  const handleUpdateTicket = (
    id: string,
    patch: Partial<Omit<HelpdeskTicket, 'id' | 'ownerId'>>,
  ) => {
    if (user) void updateFirestoreRecord('tickets', id, patch as Record<string, unknown>, bumpQuota);
    setData((prev) => ({
      ...prev,
      tickets: prev.tickets.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
    showToast('Helpdesk ticket updated.');
  };

  const handleUpdateTicketStage = (id: string, stage: TicketStage) => {
    if (user) void updateFirestoreRecord('tickets', id, { stage }, bumpQuota);
    setData((prev) => ({
      ...prev,
      tickets: prev.tickets.map((t) => (t.id === id ? { ...t, stage } : t)),
    }));
    setChatterCtx((prev) => (prev && prev.recordId === id ? { ...prev, currentStage: stage } : prev));
  };

  const handleDeleteTicket = (id: string) => {
    if (user) void deleteFirestoreRecord('tickets', id, bumpQuota);
    setData((prev) => ({ ...prev, tickets: prev.tickets.filter((t) => t.id !== id) }));
  };

  // Client Portal -> Revision Request creates a real Helpdesk ticket
  const handleRequestRevisionFromPortal = (client: Client, task: DeliverableTask) => {
    const tktNum = `HD-${String(105 + data.tickets.length).padStart(4, '0')}`;
    handleAddTicket({
      ticketNumber: tktNum,
      clientId: client.id,
      clientName: client.name,
      subject: `Revision requested: ${task.title}`,
      category: 'Creative Revision',
      priority: 'high',
      stage: 'new',
      assignee: task.assignee || client.accountManager,
      dueDate: task.dueDate || '2026-12-20',
      notes: `Requested via Client Portal for deliverable "${task.title}" (${task.deliverableType}).`,
    });
    showToast(`Revision ticket ${tktNum} opened in Helpdesk.`, 'Open Helpdesk', 'helpdesk');
  };

  // Knowledge Wiki
  const handleAddKnowledgeDoc = (input: Omit<KnowledgeDoc, 'id' | 'ownerId'>) => {
    const rec: KnowledgeDoc = { ...input, id: generateSafeId('knw'), ownerId };
    if (user) void createFirestoreRecord('knowledgeDocs', rec, bumpQuota);
    setData((prev) => ({ ...prev, knowledgeDocs: [rec, ...prev.knowledgeDocs] }));
  };

  const handleUpdateKnowledgeDoc = (
    id: string,
    patch: Partial<Omit<KnowledgeDoc, 'id' | 'ownerId'>>,
  ) => {
    if (user) void updateFirestoreRecord('knowledgeDocs', id, patch as Record<string, unknown>, bumpQuota);
    setData((prev) => ({
      ...prev,
      knowledgeDocs: prev.knowledgeDocs.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
  };

  const handleDeleteKnowledgeDoc = (id: string) => {
    if (user) void deleteFirestoreRecord('knowledgeDocs', id, bumpQuota);
    setData((prev) => ({ ...prev, knowledgeDocs: prev.knowledgeDocs.filter((d) => d.id !== id) }));
  };

  // Workspace Roles (Team RBAC)
  const handleCreateWorkspaceRole = (input: Omit<WorkspaceRole, 'id' | 'ownerId'>) => {
    const rec: WorkspaceRole = { ...input, id: generateSafeId('rol'), ownerId };
    if (user) void createFirestoreRecord('workspaceRoles', rec, bumpQuota);
    setData((prev) => ({ ...prev, workspaceRoles: [rec, ...prev.workspaceRoles] }));
    showToast(`Invited ${rec.name} (${rec.role.replace('_', ' ')}).`);
  };

  const handleUpdateWorkspaceRole = (id: string, patch: Partial<WorkspaceRole>) => {
    if (user) void updateFirestoreRecord('workspaceRoles', id, patch as Record<string, unknown>, bumpQuota);
    setData((prev) => ({
      ...prev,
      workspaceRoles: prev.workspaceRoles.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  const handleDeleteWorkspaceRole = (id: string) => {
    if (user) void deleteFirestoreRecord('workspaceRoles', id, bumpQuota);
    setData((prev) => ({
      ...prev,
      workspaceRoles: prev.workspaceRoles.filter((r) => r.id !== id),
    }));
  };

  // Marketing Attribution: UTM Links, Creative Library, Media Plans
  const handleCreateUtmLink = (input: Omit<UtmLink, 'id' | 'ownerId'>) => {
    const rec: UtmLink = { ...input, id: generateSafeId('utm'), ownerId };
    if (user) void createFirestoreRecord('utmLinks', rec, bumpQuota);
    setData((prev) => ({ ...prev, utmLinks: [rec, ...prev.utmLinks] }));
    showToast(`Saved UTM tracking link "${rec.label}".`);
  };

  const handleDeleteUtmLink = (id: string) => {
    if (user) void deleteFirestoreRecord('utmLinks', id, bumpQuota);
    setData((prev) => ({ ...prev, utmLinks: prev.utmLinks.filter((u) => u.id !== id) }));
  };

  const handleCreateCreativeAsset = (input: Omit<CreativeAsset, 'id' | 'ownerId'>) => {
    const rec: CreativeAsset = { ...input, id: generateSafeId('cre'), ownerId };
    if (user) void createFirestoreRecord('creativeAssets', rec, bumpQuota);
    setData((prev) => ({ ...prev, creativeAssets: [rec, ...prev.creativeAssets] }));
    showToast(`Added creative asset "${rec.title}".`);
  };

  const handleUpdateCreativeStatus = (id: string, status: CreativeStatus) => {
    if (user) void updateFirestoreRecord('creativeAssets', id, { status }, bumpQuota);
    setData((prev) => ({
      ...prev,
      creativeAssets: prev.creativeAssets.map((c) => (c.id === id ? { ...c, status } : c)),
    }));
  };

  const handleDeleteCreativeAsset = (id: string) => {
    if (user) void deleteFirestoreRecord('creativeAssets', id, bumpQuota);
    setData((prev) => ({
      ...prev,
      creativeAssets: prev.creativeAssets.filter((c) => c.id !== id),
    }));
  };

  const handleCreateMediaPlan = (input: Omit<MediaPlanRow, 'id' | 'ownerId'>) => {
    const rec: MediaPlanRow = { ...input, id: generateSafeId('mpl'), ownerId };
    if (user) void createFirestoreRecord('mediaPlans', rec, bumpQuota);
    setData((prev) => ({ ...prev, mediaPlans: [rec, ...prev.mediaPlans] }));
    showToast(`Added media plan allocation for ${rec.clientName}.`);
  };

  const handleDeleteMediaPlan = (id: string) => {
    if (user) void deleteFirestoreRecord('mediaPlans', id, bumpQuota);
    setData((prev) => ({ ...prev, mediaPlans: prev.mediaPlans.filter((m) => m.id !== id) }));
  };

  // Retainer Overburn -> 1-Click Change-Order Quote
  const handleCreateChangeOrderFromAlert = (alert: RetainerAlert) => {
    const totals = computeQuotationTotal(0, alert.suggestedOverageFee, 0, data.profile.defaultTaxRate);
    const quoteNumber = `S${String(44 + data.quotations.length).padStart(5, '0')}`;
    const rec: Quotation = {
      id: generateSafeId('quo'),
      ownerId,
      quoteNumber,
      clientId: alert.clientId,
      clientName: alert.clientName,
      title: `Retainer Overage Change-Order (${alert.burnPct}% burn)`,
      status: 'draft',
      validUntil: '2027-01-15',
      retainerAmount: 0,
      setupFee: alert.suggestedOverageFee,
      discountPct: 0,
      taxRate: data.profile.defaultTaxRate,
      totalAmount: totals.grandTotal,
      lineItems: [
        `Supplemental Studio Capacity (${alert.loggedHours}h logged vs ${alert.retainerHours}h cap)`,
        alert.overageHours > 0
          ? `Approved Overage Coverage (+${alert.overageHours}h)`
          : 'Buffer Hours Top-Up (15% retainer expansion)',
      ],
      notes: `Auto-generated from Retainer Overburn Alert (${alert.burnPct}% utilization).`,
    };
    if (user) void createFirestoreRecord('quotations', rec, bumpQuota);
    setData((prev) => ({ ...prev, quotations: [rec, ...prev.quotations] }));
    navigateTo('sales');
    showToast(`Change-Order Quote ${quoteNumber} created for ${alert.clientName}.`);
  };

  // AI Copilot Save Callbacks
  const handleSaveAiQuotation = async (draft: Omit<Quotation, 'id' | 'ownerId'>) => {
    const rec: Quotation = { ...draft, id: generateSafeId('quo'), ownerId };
    if (user) await createFirestoreRecord('quotations', rec, bumpQuota);
    setData((prev) => ({ ...prev, quotations: [rec, ...prev.quotations] }));
    showToast(`AI Proposal saved as Quotation ${rec.quoteNumber}.`, 'Open Sales', 'sales');
  };

  const handleSaveAiTask = async (draft: Omit<DeliverableTask, 'id' | 'ownerId'>) => {
    const rec: DeliverableTask = { ...draft, id: generateSafeId('tsk'), ownerId };
    if (user) await createFirestoreRecord('tasks', rec, bumpQuota);
    setData((prev) => ({ ...prev, tasks: [rec, ...prev.tasks] }));
    showToast(`Saved "${rec.title}" to Projects.`, 'Open Projects', 'deliverables');
  };

  const handleSaveAiKnowledgeDoc = async (draft: Omit<KnowledgeDoc, 'id' | 'ownerId'>) => {
    const rec: KnowledgeDoc = { ...draft, id: generateSafeId('knw'), ownerId };
    if (user) await createFirestoreRecord('knowledgeDocs', rec, bumpQuota);
    setData((prev) => ({ ...prev, knowledgeDocs: [rec, ...prev.knowledgeDocs] }));
    showToast(`Saved "${rec.title}" to Knowledge Base.`, 'Open Wiki', 'knowledge');
  };

  const handleSaveProfile = async (patch: Partial<Omit<UserProfile, 'id' | 'email'>>) => {
    if (user) await updateUserProfileInFirestore(user.uid, patch, bumpQuota);
    setData((prev) => ({ ...prev, profile: { ...prev.profile, ...patch } }));
  };

  const handleJumpToRecord = (recordType: string) => {
    const map: Record<string, NavSection> = {
      deal: 'crm',
      client: 'crm',
      quotation: 'sales',
      deliverable: 'deliverables',
      ticket: 'helpdesk',
      automation: 'campaigns',
    };
    navigateTo(map[recordType] ?? 'overview');
  };

  // Summary metrics & live badge counts
  const summary = useMemo(
    () =>
      computeAgencySummary(
        data.clients,
        data.deals,
        data.campaigns,
        data.teamMembers,
        data.timeEntries,
        data.invoices,
        data.expenses,
      ),
    [data],
  );

  const badgeCounts = useMemo(
    () => ({
      openActivities: data.chatterLogs.filter((l) => l.logType === 'activity' && !l.done).length,
      openDeals: data.deals.filter((d) => d.stage !== 'won' && d.stage !== 'lost').length,
      draftQuotes: data.quotations.filter((q) => q.status === 'draft' || q.status === 'sent').length,
      activeCampaigns: data.campaigns.filter((c) => c.status === 'active').length,
      pendingReviews: data.tasks.filter((t) => t.status === 'client_review').length,
      overdueInvoices: data.invoices.filter((i) => i.status === 'overdue').length,
      pendingLeaves: data.leaveRequests.filter((l) => l.status === 'pending').length,
      openTickets: data.tickets.filter((t) => t.stage !== 'solved').length,
      knowledgeDocs: data.knowledgeDocs.length,
    }),
    [data],
  );

  const notifications = useMemo(
    () =>
      computeAgencyNotifications({
        clients: data.clients,
        invoices: data.invoices,
        quotations: data.quotations,
        tickets: data.tickets,
        leaveRequests: data.leaveRequests,
        timeEntries: data.timeEntries,
      }),
    [
      data.clients,
      data.invoices,
      data.quotations,
      data.tickets,
      data.leaveRequests,
      data.timeEntries,
    ],
  );

  // Upgraded Universal Command Palette (Apps + Clients + Deals + Sales + Deliverables + Tickets + Playbooks)
  const commandResults = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    const appEntries = (Object.keys(APP_META) as NavSection[])
      .filter((id) => id !== 'home')
      .map((id) => ({
        kind: 'App',
        label: APP_META[id].label,
        sub: `Open ${APP_META[id].label} workspace`,
        nav: id,
      }));
    const clientEntries = data.clients.map((c) => ({
      kind: 'Client',
      label: c.name,
      sub: `${c.industry} · ${c.accountManager}`,
      nav: 'crm' as NavSection,
    }));
    const dealEntries = data.deals.map((d) => ({
      kind: 'Deal',
      label: d.title,
      sub: `${d.companyName} · ${d.stage}`,
      nav: 'crm' as NavSection,
    }));
    const quoteEntries = data.quotations.map((qt) => ({
      kind: 'Sales',
      label: `${qt.quoteNumber} · ${qt.clientName}`,
      sub: qt.title,
      nav: 'sales' as NavSection,
    }));
    const taskEntries = data.tasks.map((t) => ({
      kind: 'Project',
      label: t.title,
      sub: `${t.clientName} · ${t.deliverableType}`,
      nav: 'deliverables' as NavSection,
    }));
    const ticketEntries = data.tickets.map((tk) => ({
      kind: 'Ticket',
      label: `${tk.ticketNumber} · ${tk.subject}`,
      sub: tk.clientName,
      nav: 'helpdesk' as NavSection,
    }));
    const docEntries = data.knowledgeDocs.map((doc) => ({
      kind: 'Playbook',
      label: doc.title,
      sub: `${doc.category} · ${doc.author}`,
      nav: 'knowledge' as NavSection,
    }));

    const combined = [
      ...appEntries,
      ...clientEntries,
      ...dealEntries,
      ...quoteEntries,
      ...taskEntries,
      ...ticketEntries,
      ...docEntries,
    ];
    if (!q) return appEntries.slice(0, 8);
    return combined
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.sub.toLowerCase().includes(q) ||
          item.kind.toLowerCase().includes(q),
      )
      .slice(0, 12);
  }, [
    commandQuery,
    data.clients,
    data.deals,
    data.quotations,
    data.tasks,
    data.tickets,
    data.knowledgeDocs,
  ]);

  const currentMeta = APP_META[activeNav];

  return (
    <div
      data-studio-theme={studioTheme}
      className="min-h-screen studio-grid-bg flex flex-col text-[#14121E]"
    >
      {/* Neo-Pop Deep Studio Ink Top Application Ribbon */}
      <header className="h-14 bg-[var(--studio-ribbon)] text-white px-3 sm:px-5 flex items-center justify-between gap-3 sticky top-0 z-40 border-b-2 border-[#14121E] no-print">
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
          {/* Acid-Pop 9-Dot App Switcher */}
          <button
            type="button"
            onClick={toggleAppSwitcher}
            aria-label={activeNav === 'home' ? 'Return to last app' : 'Open Apps Home'}
            title="Studio Apps Switcher"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#14121E] bg-[var(--studio-pop)] text-[#14121E] hover:brightness-95 transition shrink-0 shadow-[2px_2px_0_rgba(255,255,255,0.22)]"
          >
            <LayoutGrid className="w-4 h-4 stroke-[2.5]" />
          </button>

          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="font-display font-extrabold text-sm sm:text-base tracking-tight text-white whitespace-nowrap hover:text-[var(--studio-pop)] transition"
          >
            {currentMeta.label}
          </button>

          {/* Contextual Module Links */}
          <nav
            aria-label="Quick module navigation"
            className="hidden md:flex items-center gap-1 ml-1 border-l border-white/20 pl-3"
          >
            {currentMeta.peers.map((peerId) => (
              <button
                key={peerId}
                type="button"
                onClick={() => navigateTo(peerId)}
                className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-white/85 hover:bg-white/15 hover:text-white transition whitespace-nowrap"
              >
                {APP_META[peerId].label}
              </button>
            ))}
          </nav>
        </div>

        {/* Right Systray: Theme Swatches, Command Palette, Activities, Firebase Sync */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Compact Theme Palette Switcher */}
          <div
            className="hidden xl:flex items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-2 py-1"
            title="Switch Studio Color Theme"
          >
            <Palette className="w-3.5 h-3.5 text-white/75 mr-0.5" />
            {THEME_OPTIONS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => handleChangeTheme(t.id)}
                aria-label={`Switch to ${t.label} theme`}
                title={t.label}
                className={`h-4 w-4 rounded-full border-2 transition ${
                  studioTheme === t.id
                    ? 'border-[var(--studio-pop)] scale-110'
                    : 'border-white/50 opacity-75 hover:opacity-100'
                }`}
                style={{ backgroundColor: t.swatch }}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            aria-label="Open Command Palette"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-white/20 transition whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Jump</span>
            <kbd className="hidden lg:inline rounded bg-black/30 px-1.5 py-0.5 text-[10px] font-mono text-[var(--studio-pop)]">
              Ctrl+K
            </kbd>
          </button>

          {/* Compact Role Preview Switcher */}
          <div className="hidden lg:flex items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-2 py-1">
            <Shield className="w-3.5 h-3.5 text-[var(--studio-pop)] shrink-0" />
            <select
              aria-label="Active workspace role preview"
              value={activeRole}
              onChange={(e) => handleChangeActiveRole(e.target.value as WorkspaceRoleType)}
              className="bg-transparent text-xs font-bold text-white outline-none cursor-pointer"
            >
              {WORKSPACE_ROLES.map((r) => (
                <option key={r.value} value={r.value} className="text-[#14121E]">
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          {/* Agency Notification Center & SLA Radar */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label="Open Agency SLA Radar & Notifications"
              title="Agency Notification Center & SLA Radar"
              className="relative inline-flex h-9 items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-2.5 text-xs text-white hover:bg-white/20 transition"
            >
              <Bell className="w-4 h-4" />
              {notifications.length > 0 && (
                <span className="rounded-md bg-[#FF5C35] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-white">
                  {notifications.length}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border-2 border-[#14121E] bg-white text-[#14121E] shadow-[6px_6px_0_#14121E] z-50 overflow-hidden">
                <div className="px-4 py-3 bg-[#14121E] text-white flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-[#D7FF40]" />
                    <span className="font-display text-xs font-extrabold uppercase tracking-wider">
                      SLA Radar &amp; Alerts ({notifications.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    aria-label="Close notifications"
                    className="text-white/70 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-[#14121E]/10">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#5B586B]">
                      All retainers, invoices, SLAs, and approvals are clear.
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => navigateTo(n.targetSection)}
                        className="w-full px-4 py-3 text-left hover:bg-[#FFFBF4] transition flex items-start gap-2.5"
                      >
                        <span
                          className={`mt-0.5 shrink-0 rounded border border-[#14121E] px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                            n.severity === 'critical'
                              ? 'bg-[#FFE4E6] text-[#9F1239]'
                              : n.severity === 'warning'
                                ? 'bg-[#FEF3C7] text-[#92400E]'
                                : 'bg-[#E0E7FF] text-[#3730A3]'
                          }`}
                        >
                          {n.category}
                        </span>
                        <div className="min-w-0">
                          <div className="font-display text-xs font-extrabold text-[#14121E] leading-snug">
                            {n.title}
                          </div>
                          <div className="text-[11px] text-[#5B586B] mt-0.5 leading-snug">
                            {n.detail}
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => navigateTo('discuss')}
            aria-label="Open Discuss & Activities"
            title="Discuss & Scheduled Activities"
            className="relative hidden sm:inline-flex h-9 items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-2.5 text-xs text-white hover:bg-white/20 transition"
          >
            <MessageSquare className="w-4 h-4" />
            {badgeCounts.openActivities > 0 && (
              <span className="rounded-md bg-[var(--studio-pop)] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#14121E]">
                {badgeCounts.openActivities}
              </span>
            )}
          </button>

          <div className="hidden md:block">
            <PWAInstallButton compact />
          </div>

          {user ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void refreshCloudWorkspace(user)}
                disabled={loadingCloud}
                title="Refresh Firebase Cloud"
                className="inline-flex items-center gap-1 rounded-xl border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-white/20 transition whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingCloud ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{loadingCloud ? 'Syncing' : 'Cloud'}</span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                title={`Sign out (${user.email ?? 'Account'})`}
                aria-label="Sign out"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[var(--studio-accent)] px-3 py-1.5 text-xs font-extrabold text-white hover:brightness-110 transition whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Sync</span>
              <span className="hidden sm:inline">Connect Firebase</span>
            </button>
          )}
        </div>
      </header>

      {/* Role Preview Banner (when non-owner role is active) */}
      {activeRole !== 'owner' && (
        <div className="bg-[#D7FF40] border-b-2 border-[#14121E] px-4 py-2 text-xs font-bold text-[#14121E] flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 shrink-0" />
            <span>
              Viewing workspace as{' '}
              <strong className="underline">
                {WORKSPACE_ROLES.find((r) => r.value === activeRole)?.label ?? activeRole}
              </strong>
              {activeRole === 'creative_media'
                ? ' — Agency internal costs & margin rates are masked.'
                : activeRole === 'client_viewer'
                  ? ' — Scoped to Client Portal & Revision approvals.'
                  : ' — Client account operations mode.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleChangeActiveRole('owner')}
            className="rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-0.5 text-[11px] font-extrabold hover:bg-[#14121E] hover:text-white transition"
          >
            Return to Owner View
          </button>
        </div>
      )}

      {/* Main Content Area */}
      {activeNav === 'home' ? (
        <OdooHomeView
          agencyName={data.profile.agencyName}
          currency={data.profile.currency}
          summary={summary}
          counts={badgeCounts}
          studioTheme={studioTheme}
          onChangeTheme={handleChangeTheme}
          mrrGoal={mrrGoal}
          onChangeMrrGoal={handleChangeMrrGoal}
          activeRole={activeRole}
          onOpenApp={navigateTo}
        />
      ) : (
        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1440px] w-full mx-auto space-y-5">
          {authError && (
            <div
              role="alert"
              className="p-3.5 text-xs font-bold text-[#9F1239] bg-[#FFE4E6] border-2 border-[#14121E] rounded-2xl flex items-center justify-between gap-4"
            >
              <span>{authError}</span>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                className="underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* First-time Cloud Empty State Prompt */}
          {user && !loadingCloud && data.clients.length === 0 && !data.profile.seededDemo && (
            <div className="studio-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-extrabold text-[#14121E]">
                  Your private Firebase agency workspace is ready
                </h2>
                <p className="text-xs text-[#5B586B] mt-1">
                  Load the complete 19-collection agency starter dataset in one atomic free-tier batch.
                </p>
              </div>
              <button
                type="button"
                disabled={seedingCloud}
                onClick={handleSeedCloudDemo}
                className="studio-btn-primary px-4 py-2 text-xs disabled:opacity-50"
              >
                <Database className="w-4 h-4" />
                {seedingCloud ? 'Populating Firestore...' : 'Load Starter Agency Data'}
              </button>
            </div>
          )}

          {loadingCloud ? (
            <div className="space-y-4 animate-pulse" aria-label="Loading workspace data">
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="h-24 studio-card-sm" />
                ))}
              </div>
            </div>
          ) : (
            <>
              {activeNav === 'copilot' && (
                <AiCopilotView
                  agencyName={data.profile.agencyName}
                  authorName={data.profile.displayName}
                  currency={data.profile.currency}
                  defaultTaxRate={data.profile.defaultTaxRate}
                  clients={data.clients}
                  deals={data.deals}
                  campaigns={data.campaigns}
                  tasks={data.tasks}
                  timeEntries={data.timeEntries}
                  onSaveQuotation={handleSaveAiQuotation}
                  onSaveTask={handleSaveAiTask}
                  onSaveKnowledgeDoc={handleSaveAiKnowledgeDoc}
                  onNotify={(msg) => showToast(msg)}
                />
              )}

              {activeNav === 'overview' && (
                <OverviewView
                  currency={data.profile.currency}
                  clients={data.clients}
                  deals={data.deals}
                  campaigns={data.campaigns}
                  tasks={data.tasks}
                  teamMembers={data.teamMembers}
                  timeEntries={data.timeEntries}
                  invoices={data.invoices}
                  expenses={data.expenses}
                  activeRole={activeRole}
                  onNavigate={navigateTo}
                  onQuickApproveTask={(taskId) => {
                    void handleUpdateTask(taskId, { status: 'approved' });
                    showToast('Deliverable approved from Dashboard.');
                  }}
                  onQuickMarkInvoicePaid={(invoiceId) => {
                    void handleUpdateInvoice(invoiceId, { status: 'paid' });
                    showToast('Invoice marked paid.');
                  }}
                />
              )}

              {activeNav === 'discuss' && (
                <DiscussChatterView
                  logs={data.chatterLogs}
                  authorName={data.profile.displayName}
                  onAddLog={handleAddChatterLog}
                  onToggleDone={handleToggleChatterDone}
                  onDeleteLog={handleDeleteChatterLog}
                  onJumpToRecord={handleJumpToRecord}
                />
              )}

              {activeNav === 'crm' && (
                <CrmPipelineView
                  ownerId={ownerId}
                  currency={data.profile.currency}
                  clients={data.clients}
                  deals={data.deals}
                  timeEntries={data.timeEntries}
                  onCreateClient={handleCreateClient}
                  onUpdateClient={handleUpdateClient}
                  onDeleteClient={handleDeleteClient}
                  onCreateDeal={handleCreateDeal}
                  onUpdateDeal={handleUpdateDeal}
                  onDeleteDeal={handleDeleteDeal}
                  onConvertDealToClient={handleConvertDealToClient}
                  onCreateQuotationFromDeal={handleCreateQuotationFromDeal}
                  onOpenChatter={setChatterCtx}
                />
              )}

              {activeNav === 'sales' && (
                <SalesQuotationsView
                  agencyName={data.profile.agencyName}
                  quotations={data.quotations}
                  clients={data.clients}
                  currency={data.profile.currency}
                  defaultTaxRate={data.profile.defaultTaxRate}
                  onAddQuotation={handleAddQuotation}
                  onUpdateQuotation={handleUpdateQuotation}
                  onUpdateQuotationStatus={handleUpdateQuotationStatus}
                  onDeleteQuotation={handleDeleteQuotation}
                  onCreateInvoiceFromQuotation={(q) => void handleCreateInvoiceFromQuotation(q)}
                  onOpenChatter={setChatterCtx}
                />
              )}

              {activeNav === 'campaigns' && (
                <CampaignsView
                  ownerId={ownerId}
                  currency={data.profile.currency}
                  clients={data.clients}
                  campaigns={data.campaigns}
                  automations={data.automations}
                  utmLinks={data.utmLinks}
                  creativeAssets={data.creativeAssets}
                  mediaPlans={data.mediaPlans}
                  onCreateCampaign={handleCreateCampaign}
                  onUpdateCampaign={handleUpdateCampaign}
                  onDeleteCampaign={handleDeleteCampaign}
                  onCreateAutomation={handleCreateAutomation}
                  onUpdateAutomationStatus={handleUpdateAutomationStatus}
                  onRunAutomation={handleRunAutomation}
                  onDeleteAutomation={handleDeleteAutomation}
                  onCreateUtmLink={handleCreateUtmLink}
                  onDeleteUtmLink={handleDeleteUtmLink}
                  onCreateCreativeAsset={handleCreateCreativeAsset}
                  onUpdateCreativeStatus={handleUpdateCreativeStatus}
                  onDeleteCreativeAsset={handleDeleteCreativeAsset}
                  onCreateMediaPlan={handleCreateMediaPlan}
                  onDeleteMediaPlan={handleDeleteMediaPlan}
                />
              )}

              {activeNav === 'deliverables' && (
                <DeliverablesView
                  ownerId={ownerId}
                  agencyName={data.profile.agencyName}
                  clients={data.clients}
                  campaigns={data.campaigns}
                  teamMembers={data.teamMembers}
                  tasks={data.tasks}
                  leaveRequests={data.leaveRequests}
                  onCreateTask={handleCreateTask}
                  onUpdateTask={handleUpdateTask}
                  onDeleteTask={handleDeleteTask}
                  onOpenChatter={setChatterCtx}
                />
              )}

              {activeNav === 'time' && (
                <TimeCapacityView
                  ownerId={ownerId}
                  currency={data.profile.currency}
                  clients={data.clients}
                  teamMembers={data.teamMembers}
                  timeEntries={data.timeEntries}
                  onCreateTimeEntry={handleCreateTimeEntry}
                  onDeleteTimeEntry={handleDeleteTimeEntry}
                  onCreateMember={handleCreateMember}
                  onDeleteMember={handleDeleteMember}
                />
              )}

              {activeNav === 'finance' && (
                <FinanceView
                  ownerId={ownerId}
                  agencyName={data.profile.agencyName}
                  currency={data.profile.currency}
                  defaultTaxRate={data.profile.defaultTaxRate}
                  clients={data.clients}
                  deals={data.deals}
                  invoices={data.invoices}
                  expenses={data.expenses}
                  timeEntries={data.timeEntries}
                  hideAgencyMargins={activeRole === 'creative_media'}
                  onCreateInvoice={handleCreateInvoice}
                  onUpdateInvoice={handleUpdateInvoice}
                  onDeleteInvoice={handleDeleteInvoice}
                  onCreateExpense={handleCreateExpense}
                  onUpdateExpense={handleUpdateExpense}
                  onDeleteExpense={handleDeleteExpense}
                  onCreateChangeOrderQuote={handleCreateChangeOrderFromAlert}
                  onNotify={(msg) => showToast(msg)}
                />
              )}

              {activeNav === 'hr' && (
                <HrTimeOffView
                  teamMembers={data.teamMembers}
                  leaveRequests={data.leaveRequests}
                  clients={data.clients}
                  workspaceRoles={data.workspaceRoles}
                  activeRole={activeRole}
                  currency={data.profile.currency}
                  onChangeActiveRole={handleChangeActiveRole}
                  onAddTeamMember={handleAddMemberFromHr}
                  onUpdateTeamMember={handleUpdateMember}
                  onAddLeaveRequest={handleAddLeaveRequest}
                  onUpdateLeaveStatus={handleUpdateLeaveStatus}
                  onDeleteLeaveRequest={handleDeleteLeaveRequest}
                  onCreateWorkspaceRole={handleCreateWorkspaceRole}
                  onUpdateWorkspaceRole={handleUpdateWorkspaceRole}
                  onDeleteWorkspaceRole={handleDeleteWorkspaceRole}
                />
              )}

              {activeNav === 'helpdesk' && (
                <HelpdeskView
                  tickets={data.tickets}
                  clients={data.clients}
                  teamMembers={data.teamMembers}
                  onAddTicket={handleAddTicket}
                  onUpdateTicket={handleUpdateTicket}
                  onUpdateTicketStage={handleUpdateTicketStage}
                  onDeleteTicket={handleDeleteTicket}
                  onOpenChatter={setChatterCtx}
                />
              )}

              {activeNav === 'knowledge' && (
                <KnowledgeWikiView
                  docs={data.knowledgeDocs}
                  authorName={data.profile.displayName}
                  onAddDoc={handleAddKnowledgeDoc}
                  onUpdateDoc={handleUpdateKnowledgeDoc}
                  onDeleteDoc={handleDeleteKnowledgeDoc}
                />
              )}

              {activeNav === 'portal' && (
                <ClientPortalView
                  agencyName={data.profile.agencyName}
                  currency={data.profile.currency}
                  clients={data.clients}
                  campaigns={data.campaigns}
                  tasks={data.tasks}
                  timeEntries={data.timeEntries}
                  invoices={data.invoices}
                  initialClientId={portalClientId}
                  lockedClientView={activeRole === 'client_viewer' && Boolean(portalClientId)}
                  onApproveDeliverable={async (taskId) => {
                    await handleUpdateTask(taskId, { status: 'approved' });
                    showToast('Asset approved in Client Portal.');
                  }}
                  onRequestRevision={handleRequestRevisionFromPortal}
                />
              )}

              {activeNav === 'settings' && (
                <SettingsView
                  isAuthenticated={Boolean(user)}
                  userEmail={user?.email ?? null}
                  profile={data.profile}
                  quota={quota}
                  clients={data.clients}
                  deals={data.deals}
                  campaigns={data.campaigns}
                  tasks={data.tasks}
                  leaveRequests={data.leaveRequests}
                  timeEntries={data.timeEntries}
                  invoices={data.invoices}
                  expenses={data.expenses}
                  activeRole={activeRole}
                  onChangeActiveRole={handleChangeActiveRole}
                  onSignIn={handleSignIn}
                  onSignOut={handleSignOut}
                  onSaveProfile={handleSaveProfile}
                  onSeedCloudDemo={handleSeedCloudDemo}
                  onResetLocalDemo={handleResetLocalDemo}
                />
              )}
            </>
          )}
        </main>
      )}

      {/* Global Form + Chatter Drawer */}
      <OdooChatterDrawer
        record={chatterCtx}
        logs={data.chatterLogs}
        authorName={data.profile.displayName}
        onClose={() => setChatterCtx(null)}
        onAddLog={handleAddChatterLog}
        onToggleDone={handleToggleChatterDone}
      />

      {/* Global Studio Command Palette (Ctrl+K) */}
      {commandOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#14121E]/55 px-4 pt-20 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCommandOpen(false);
          }}
        >
          <div className="w-full max-w-xl overflow-hidden rounded-2xl border-2 border-[#14121E] bg-white shadow-[8px_8px_0_#14121E]">
            <div className="flex items-center gap-2.5 border-b-2 border-[#14121E] bg-[#F5F2EB] px-4 py-3">
              <Sparkles className="h-4 w-4 text-[#7C3AED]" />
              <input
                type="text"
                autoFocus
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                placeholder="Jump to app, client, deal, quote, deliverable, ticket, or playbook..."
                className="flex-1 bg-transparent text-sm font-medium text-[#14121E] outline-none placeholder:text-[#5B586B]"
              />
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                aria-label="Close Command Palette"
                className="rounded-lg border border-[#14121E] bg-white p-1 text-[#14121E] hover:bg-[#D7FF40]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-96 divide-y divide-[#14121E]/10 overflow-y-auto">
              {commandResults.map((res, i) => (
                <button
                  key={`${res.kind}-${res.label}-${i}`}
                  type="button"
                  onClick={() => navigateTo(res.nav)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-[#FFFBF4] transition"
                >
                  <div className="min-w-0">
                    <div className="truncate font-display text-sm font-bold text-[#14121E]">
                      {res.label}
                    </div>
                    <div className="truncate text-xs text-[#5B586B]">{res.sub}</div>
                  </div>
                  <span className="rounded-md border border-[#14121E] bg-[#D7FF40] px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#14121E] shrink-0">
                    {res.kind}
                  </span>
                </button>
              ))}
              {commandResults.length === 0 && (
                <div className="px-4 py-8 text-center text-xs font-medium text-[#5B586B]">
                  No matching studio apps or records found.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Neo-Pop Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-2xl border-2 border-[#14121E] bg-[#14121E] px-4 py-3 text-xs font-bold text-white shadow-[5px_5px_0_#D7FF40] no-print"
        >
          <CheckCircle2 className="h-4 w-4 text-[#D7FF40] shrink-0" />
          <span>{toast.text}</span>
          {toast.actionLabel && toast.actionNav && (
            <button
              type="button"
              onClick={() => {
                navigateTo(toast.actionNav!);
                setToast(null);
              }}
              className="rounded-lg bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95 whitespace-nowrap"
            >
              {toast.actionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-white/60 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Offline PWA Banner */}
      <OfflineIndicator />
    </div>
  );
}
