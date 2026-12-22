import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightCircle,
  BellRing,
  BookmarkPlus,
  Building2,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardPaste,
  Columns3,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Flame,
  GitMerge,
  LayoutGrid,
  Lightbulb,
  Lock,
  Mail,
  MessageCircle,
  Mic,
  PhoneCall,
  Plus,
  Radar,
  RefreshCw,
  Route,
  Search,
  Sparkles,
  Table2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { findDuplicateLeadMatch } from '../utils/dealClientSnapshot';
import { ConfirmDeleteButton, useCanDelete } from './ConfirmDeleteButton';
import { SmartPasteLeadModal } from './SmartPasteLeadModal';
import { AreaLeadFinderModal } from './AreaLeadFinderModal';
import { VoiceCallNoteInput } from './VoiceCallNoteInput';
import { VoiceQuickLeadButton } from './VoiceQuickLeadButton';
import type { ParsedVoiceLead } from '../utils/voiceLeadParser';
import {
  DuplicateMergeModal,
  EmailAliasGatewayModal,
  LeadRoutingRulesModal,
} from './LeadHygieneModals';
import { expandSlashSnippet } from '../utils/smartAutomationSuite';
import {
  DEFAULT_ASSIGNMENT_RULES,
  encodeUtmTagNote,
  enrichLeadFromDomainOrEmail,
  findLeadDuplicateClusters,
  parseUtmFromUrlOrText,
  type AssignmentRule,
} from '../utils/crmEnterpriseSuite';
import {
  DEFAULT_LEAD_COLUMN_VISIBILITY,
  LEAD_SHEET_COLUMN_META,
  sanitizeLeadRoutingRule,
  upsertSavedLeadFilter,
  type LeadSheetColumnKey,
  type LeadSheetColumnVisibility,
  type SavedLeadFilterView,
} from '../utils/dailyFocusAndViews';
import {
  loadPersistedFilters,
  pruneSelectedIds,
  savePersistedFilters,
  toggleAllVisibleIds,
} from '../utils/studioDrilldown';
import type {
  CurrencyCode,
  Deal,
  LeadContact,
  LeadContactSource,
  LeadContactStatus,
  LeadRoutingRule,
  LeaveRequest,
  TeamMember,
} from '../types/erp';
import {
  LEAD_CONTACT_SOURCES,
  LEAD_CONTACT_STATUSES,
} from '../types/erp';
import {
  formatCurrency,
  generateSafeId,
  isSafeHttpUrl,
  sanitizeText,
} from '../utils/erpCalculations';
import { formatIsoDateLocal } from '../utils/calendarUtils';
import {
  buildDealFromLeadContact,
  buildLeadSheetCsv,
  buildSafeTelHref,
  computeLeadSheetStats,
  LEAD_SHEET_MAX_IMPORT_ROWS,
  normalizeLeadWhatsappDigits,
  parseEstimatedValue,
  parseSpreadsheetPasteOrCsv,
  sanitizeLeadContact,
} from '../utils/leadSheetUtils';
import { extractLeadsFromAnyFile } from '../utils/universalLeadParser';
import {
  applyRoundRobinAndDedupe,
  scoreLeadContact,
  type AutomationConfig,
} from '../utils/automationEngine';
import { Modal } from './Modal';
import { getClientAuthHeaders, reportApiDiagnosticError } from '../lib/apiClient';
import {
  assignUnassignedLeadsBalanced,
  buildWhatsappMessageUrl,
  countUnassignedLeads,
  mergeAiScoreIntoLeadUpdate,
  type LeadScoreItem,
} from '../utils/leadVelocity';
import {
  buildCallOutcomeLeadPatch,
  buildMergedLeadPatch,
  buildTemplatedWhatsAppUrl,
  CALL_OUTCOME_OPTIONS,
  findDuplicateLeadGroups,
  WHATSAPP_FOLLOW_UP_TEMPLATES,
  type CallOutcomeId,
  type LeadDuplicateGroup,
  type WhatsAppTemplateId,
} from '../utils/salesWorkflowUtils';
import { startActiveCallSession } from '../utils/callTimerUtils';

interface GeneratedCallScript {
  openingHook: string;
  discoveryQuestions: string[];
  valuePitch: string;
  objectionHandlers: Array<{ objection: string; response: string }>;
  whatsappMessage: string;
  callCta: string;
}

const CALL_SCRIPT_TONES = [
  'Hinglish',
  'Crisp English',
  'Warm Referral',
  'Post-Call Follow-Up',
] as const;

interface LeadContactSheetViewProps {
  ownerId: string;
  agencyName?: string;
  currency: CurrencyCode;
  currentUserName: string;
  leadContacts: LeadContact[];
  existingDeals: Deal[];
  automationConfig?: AutomationConfig;
  repPool?: string[];
  teamMembers?: TeamMember[];
  leaveRequests?: LeaveRequest[];
  leadRoutingRules?: LeadRoutingRule[];
  onCreateLeadRoutingRule?: (rule: LeadRoutingRule) => Promise<void>;
  onUpdateLeadRoutingRule?: (id: string, patch: Partial<LeadRoutingRule>) => Promise<void>;
  onDeleteLeadRoutingRule?: (id: string) => Promise<void>;
  onLogCallClick?: (lead: LeadContact) => void;
  onCreateLeadContact: (lead: LeadContact) => Promise<void>;
  onBulkCreateLeadContacts: (leads: LeadContact[]) => Promise<void>;
  onUpdateLeadContact: (id: string, patch: Partial<LeadContact>) => Promise<void>;
  onBulkUpdateLeadContacts?: (
    updates: Array<{ id: string; patch: Partial<LeadContact> }>,
  ) => Promise<void>;
  onDeleteLeadContact: (id: string) => Promise<void>;
  onCreateDeal: (deal: Deal) => Promise<void>;
  onConvertLeadToClientBundle?: (lead: LeadContact) => Promise<void>;
  onScheduleFollowUp?: (prefill: {
    leadId: string;
    businessName: string;
    contactName: string;
    phone: string;
    clientRemarks: string;
  }) => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  onNotify?: (msg: string) => void;
}

const ACTIVE_LEAD_SOURCES = LEAD_CONTACT_SOURCES.filter(
  (src) => src !== 'Area Lead Search',
);

const STATUS_STYLE: Record<LeadContactStatus, string> = {
  new: 'bg-white text-[#14121E]',
  contacted: 'bg-[#E0F2FE] text-[#0369A1]',
  follow_up: 'bg-[#FEF08A] text-[#854D0E]',
  qualified: 'bg-[#EDE9FE] text-[#6D28D9]',
  converted: 'bg-[#CCFBF1] text-[#0F766E]',
  not_interested: 'bg-slate-200 text-slate-600',
};

interface SheetCellInputProps {
  value: string;
  onCommit: (nextValue: string) => void;
  ariaLabel: string;
  placeholder?: string;
  type?: 'text' | 'email' | 'date' | 'number';
  required?: boolean;
  listId?: string;
  className?: string;
  maxLength?: number;
}

function SheetCellInput({
  value,
  onCommit,
  ariaLabel,
  placeholder = '',
  type = 'text',
  required = false,
  listId,
  className = '',
  maxLength,
}: SheetCellInputProps) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commit = () => {
    const cleaned = type === 'number' ? draft.trim() : draft.trim();
    if (required && !cleaned) {
      setDraft(value);
      return;
    }
    if (cleaned !== value) {
      onCommit(cleaned);
    }
  };

  return (
    <input
      type={type}
      value={draft}
      list={listId}
      maxLength={maxLength}
      aria-label={ariaLabel}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
      className={`w-full bg-transparent px-2 py-2 text-xs text-[#14121E] outline-none transition focus:bg-[#FEFCE8] focus:ring-2 focus:ring-inset focus:ring-[#7C3AED] ${className}`}
    />
  );
}

const MAX_INLINE_AI_BYTES = 7_200_000;

async function readFileAsBase64Payload(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read file payload.'));
    reader.readAsDataURL(file);
  });
}

function mergeLocalAndAiLeads(
  localLeads: LeadContact[],
  aiItems: Array<Record<string, unknown>>,
  ownerId: string,
  defaultSource: LeadContactSource,
  defaultGeneratedBy: string,
): LeadContact[] {
  const aiLeads = aiItems
    .slice(0, LEAD_SHEET_MAX_IMPORT_ROWS)
    .map((item) =>
      sanitizeLeadContact(
        {
          businessName: String(item.businessName ?? ''),
          contactPerson: String(item.contactPerson ?? ''),
          phone: String(item.phone ?? ''),
          email: String(item.email ?? ''),
          area: String(item.area ?? ''),
          category: String(item.category ?? ''),
          source: normalizeLeadSourceSafe(item.source, defaultSource),
          generatedBy: defaultGeneratedBy,
          status: 'new',
          estimatedValue: Number(item.estimatedValue) || 0,
          website: String(item.website ?? ''),
          companyAbout: String(item.companyAbout ?? ''),
          pitchAngle: String(item.pitchAngle ?? ''),
          notes: String(item.notes ?? ''),
        },
        ownerId,
      ),
    )
    .filter((l) => Boolean(l.businessName));

  if (localLeads.length === 0) return aiLeads;
  if (aiLeads.length === 0) return localLeads;

  const digitsOf = (p: string) => p.replace(/[^0-9]/g, '').slice(-10);
  const nameKey = (n: string) => n.trim().toLowerCase().replace(/[^a-z0-9]/g, '');

  const merged = localLeads.map((l) => ({ ...l }));
  for (const ai of aiLeads) {
    const aiDigits = digitsOf(ai.phone);
    const aiEmail = ai.email.trim().toLowerCase();
    const aiName = nameKey(ai.businessName);
    const idx = merged.findIndex((loc) => {
      const locDigits = digitsOf(loc.phone);
      if (aiDigits.length >= 8 && locDigits.length >= 8 && aiDigits === locDigits) return true;
      if (aiEmail && loc.email.trim().toLowerCase() === aiEmail) return true;
      return Boolean(aiName && nameKey(loc.businessName) === aiName);
    });
    if (idx >= 0) {
      const cur = merged[idx];
      merged[idx] = {
        ...cur,
        contactPerson: cur.contactPerson || ai.contactPerson,
        phone: cur.phone || ai.phone,
        email: cur.email || ai.email,
        area: cur.area || ai.area,
        category: cur.category || ai.category,
        website: cur.website || ai.website,
        companyAbout: ai.companyAbout || cur.companyAbout,
        pitchAngle: ai.pitchAngle || cur.pitchAngle,
        estimatedValue: cur.estimatedValue > 0 ? cur.estimatedValue : ai.estimatedValue,
        notes: cur.notes || ai.notes,
      };
    } else if (merged.length < LEAD_SHEET_MAX_IMPORT_ROWS) {
      merged.push(ai);
    }
  }
  return merged;
}

function normalizeLeadSourceSafe(raw: unknown, fallback: LeadContactSource): LeadContactSource {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!s) return fallback;
  const match = LEAD_CONTACT_SOURCES.find((src) => src.toLowerCase() === s);
  if (match && match !== 'Area Lead Search') return match;
  if (s.includes('whatsapp')) return 'WhatsApp';
  if (s.includes('instagram') || s.includes('dm')) return 'Instagram / DM';
  if (s.includes('google') || s.includes('meta') || s.includes('facebook') || s.includes('ads'))
    return 'Meta / Google Ads';
  if (s.includes('linkedin') || s.includes('cold')) return 'Cold Call';
  if (s.includes('refer') || s.includes('partner')) return 'Referral / Partner';
  if (s.includes('web')) return 'Website Form';
  return fallback;
}

export function LeadContactSheetView({
  ownerId,
  agencyName = 'Desi Muchads',
  currency,
  currentUserName,
  leadContacts,
  existingDeals,
  automationConfig,
  repPool = [],
  teamMembers = [],
  leaveRequests = [],
  leadRoutingRules = [],
  onCreateLeadRoutingRule,
  onUpdateLeadRoutingRule,
  onDeleteLeadRoutingRule,
  onLogCallClick,
  onCreateLeadContact,
  onBulkCreateLeadContacts,
  onUpdateLeadContact,
  onBulkUpdateLeadContacts,
  onDeleteLeadContact,
  onCreateDeal,
  onConvertLeadToClientBundle,
  onScheduleFollowUp,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  onNotify,
}: LeadContactSheetViewProps) {
  const canDelete = useCanDelete();
  const todayIso = useMemo(() => formatIsoDateLocal(new Date()), []);
  const [viewMode, setViewMode] = useState<'sheet' | 'cards'>('sheet');
  const [rushHourOpen, setRushHourOpen] = useState(false);
  const [rushHourIndex, setRushHourIndex] = useState(0);
  const initialLeadFilters = useMemo(
    () =>
      loadPersistedFilters('lead_sheet', {
        search: '',
        statusFilter: 'all',
        sourceFilter: 'all',
        generatorFilter: 'all',
        clientFilter: 'all',
      }),
    [],
  );
  const [search, setSearch] = useState(initialLeadFilters.search);
  const [statusFilter, setStatusFilter] = useState<'all' | LeadContactStatus>(
    initialLeadFilters.statusFilter as 'all' | LeadContactStatus,
  );
  const [sourceFilter, setSourceFilter] = useState<'all' | LeadContactSource>(
    initialLeadFilters.sourceFilter as 'all' | LeadContactSource,
  );
  const [generatorFilter, setGeneratorFilter] = useState<string>(initialLeadFilters.generatorFilter);
  const [clientFilter, setClientFilter] = useState<string>(initialLeadFilters.clientFilter);

  useEffect(() => {
    savePersistedFilters('lead_sheet', {
      search,
      statusFilter,
      sourceFilter,
      generatorFilter,
      clientFilter,
    });
  }, [search, statusFilter, sourceFilter, generatorFilter, clientFilter]);
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [bulkLeadStatus, setBulkLeadStatus] = useState<LeadContactStatus>('contacted');
  const [bulkLeadOwner, setBulkLeadOwner] = useState<string>('');
  const [bulkFollowUpDate, setBulkFollowUpDate] = useState<string>('');
  const [bulkLeadWorking, setBulkLeadWorking] = useState(false);
  const [confirmBulkLeadDelete, setConfirmBulkLeadDelete] = useState(false);
  const [dedupeOpen, setDedupeOpen] = useState(false);
  const [sideBySideMergeOpen, setSideBySideMergeOpen] = useState(false);
  const [emailGatewayOpen, setEmailGatewayOpen] = useState(false);
  const [routingRulesOpen, setRoutingRulesOpen] = useState(false);
  const isRoutingCloudSynced = Boolean(onCreateLeadRoutingRule);
  const [localRoutingRules, setLocalRoutingRules] = useState<AssignmentRule[]>(() => {
    try {
      const saved = window.localStorage.getItem(`dm_routing_rules_v1_${ownerId}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed as AssignmentRule[];
      }
    } catch {
      // Ignore storage read errors
    }
    return [];
  });
  const routingRules: AssignmentRule[] = useMemo(() => {
    if (leadRoutingRules.length > 0) return leadRoutingRules;
    if (isRoutingCloudSynced) return DEFAULT_ASSIGNMENT_RULES;
    return localRoutingRules.length > 0 ? localRoutingRules : DEFAULT_ASSIGNMENT_RULES;
  }, [leadRoutingRules, isRoutingCloudSynced, localRoutingRules]);

  const handleSaveRoutingRules = (next: AssignmentRule[]) => {
    setLocalRoutingRules(next);
    try {
      window.localStorage.setItem(`dm_routing_rules_v1_${ownerId}`, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleMigrateLegacyRoutingRules = async () => {
    if (!onCreateLeadRoutingRule || localRoutingRules.length === 0) return;
    for (const r of localRoutingRules) {
      await onCreateLeadRoutingRule(
        sanitizeLeadRoutingRule(
          {
            label: r.label,
            matchField: r.matchField,
            matchValue: r.matchValue,
            assigneeName: r.assigneeName,
            active: r.active,
          },
          ownerId,
        ),
      );
    }
    try {
      window.localStorage.removeItem(`dm_routing_rules_v1_${ownerId}`);
    } catch {
      // ignore
    }
    setLocalRoutingRules([]);
    onNotify?.('Synced local lead routing rules live to Firestore for all sales reps!');
  };

  // Saved Custom Filter Views & Column Visibility Controls (per workspace & user)
  const savedFiltersKey = `dm_lead_saved_filters_v1_${ownerId}`;
  const colVisKey = `dm_lead_col_vis_v1_${ownerId}`;
  const [savedViews, setSavedViews] = useState<SavedLeadFilterView[]>(() => {
    try {
      const raw = window.localStorage.getItem(savedFiltersKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [newViewName, setNewViewName] = useState('');
  const [showSaveViewInput, setShowSaveViewInput] = useState(false);
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [colVis, setColVis] = useState<LeadSheetColumnVisibility>(() => {
    try {
      const raw = window.localStorage.getItem(colVisKey);
      if (raw) {
        return { ...DEFAULT_LEAD_COLUMN_VISIBILITY, ...JSON.parse(raw) };
      }
    } catch {
      // ignore
    }
    return DEFAULT_LEAD_COLUMN_VISIBILITY;
  });
  const toggleCol = (key: LeadSheetColumnKey) => {
    setColVis((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(colVisKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };
  const handleSaveCurrentFilterView = () => {
    const clean = newViewName.trim();
    if (!clean) return;
    const next = upsertSavedLeadFilter(savedViews, {
      name: clean,
      search,
      statusFilter,
      sourceFilter,
      generatorFilter,
      sortByScore,
    });
    setSavedViews(next);
    try {
      window.localStorage.setItem(savedFiltersKey, JSON.stringify(next));
    } catch {
      // ignore
    }
    setNewViewName('');
    setShowSaveViewInput(false);
    onNotify?.(`Saved filter view "${clean}".`);
  };
  const handleDeleteFilterView = (id: string) => {
    const next = savedViews.filter((v) => v.id !== id);
    setSavedViews(next);
    try {
      window.localStorage.setItem(savedFiltersKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };
  const [mergingGroupKey, setMergingGroupKey] = useState<string | null>(null);
  const [loggingOutcomeId, setLoggingOutcomeId] = useState<string | null>(null);

  const duplicateGroups = useMemo(
    () => findDuplicateLeadGroups(leadContacts),
    [leadContacts],
  );
  const enterpriseDupClusters = useMemo(
    () => findLeadDuplicateClusters(leadContacts),
    [leadContacts],
  );

  const handleLogCallOutcome = async (lead: LeadContact, outcomeId: CallOutcomeId) => {
    setLoggingOutcomeId(`${lead.id}_${outcomeId}`);
    try {
      const patch = buildCallOutcomeLeadPatch(lead, outcomeId, currentUserName);
      await onUpdateLeadContact(lead.id, patch);
      const opt = CALL_OUTCOME_OPTIONS.find((o) => o.id === outcomeId);
      onNotify?.(
        `Logged "${opt?.label ?? outcomeId}" for ${lead.businessName}${patch.followUpDate ? ` · next call ${patch.followUpDate}` : ''}.`,
      );
    } finally {
      setLoggingOutcomeId(null);
    }
  };

  const handleMergeDuplicateGroup = async (group: LeadDuplicateGroup) => {
    if (group.leads.length < 2) return;
    setMergingGroupKey(group.key);
    try {
      const [primary, ...duplicates] = group.leads;
      let mergedPatch: Partial<LeadContact> = {};
      let runningPrimary: LeadContact = { ...primary };
      for (const dup of duplicates) {
        const patch = buildMergedLeadPatch(runningPrimary, dup);
        mergedPatch = { ...mergedPatch, ...patch };
        runningPrimary = { ...runningPrimary, ...patch };
      }
      await onUpdateLeadContact(primary.id, mergedPatch);
      for (const dup of duplicates) {
        await onDeleteLeadContact(dup.id);
      }
      onNotify?.(
        `Merged ${duplicates.length} duplicate record(s) into "${primary.businessName}".`,
      );
    } finally {
      setMergingGroupKey(null);
    }
  };

  // Quick-add row bar state (rapid-fire studio entry)
  const [quickName, setQuickName] = useState('');
  const [quickContact, setQuickContact] = useState('');
  const [quickPhone, setQuickPhone] = useState('');
  const [quickArea, setQuickArea] = useState('');
  const [quickCategory, setQuickCategory] = useState('');
  const [quickEmail, setQuickEmail] = useState('');
  const [quickWebsite, setQuickWebsite] = useState('');
  const [quickGeneratedBy, setQuickGeneratedBy] = useState('');
  const [quickSource, setQuickSource] = useState<LeadContactSource>('Referral / Partner');
  const [quickValue, setQuickValue] = useState('');
  const [quickFollowUpDate, setQuickFollowUpDate] = useState('');
  const [quickPitchAngle, setQuickPitchAngle] = useState('');
  const [quickNotes, setQuickNotes] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);
  const [addingQuick, setAddingQuick] = useState(false);
  const [pinBatchDefaults, setPinBatchDefaults] = useState(true);
  const [showExtraQuickFields, setShowExtraQuickFields] = useState(false);
  const [showQuickVoice, setShowQuickVoice] = useState(false);

  const duplicateQuickLead = useMemo(
    () => findDuplicateLeadMatch(leadContacts, quickName, quickPhone),
    [leadContacts, quickName, quickPhone],
  );

  const quickEnrichment = useMemo(() => {
    const val = quickEmail.trim();
    if (!val || (!val.includes('@') && !val.includes('.'))) return null;
    return enrichLeadFromDomainOrEmail(val, quickName);
  }, [quickEmail, quickName]);

  const quickUtmPreview = useMemo(
    () => parseUtmFromUrlOrText(`${quickEmail} ${quickNotes}`),
    [quickEmail, quickNotes],
  );

  // Unified universal document upload & paste modal state
  const [importOpen, setImportOpen] = useState(false);
  const [smartPasteOpen, setSmartPasteOpen] = useState(false);
  const [areaFinderOpen, setAreaFinderOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importDefaultGenerator, setImportDefaultGenerator] = useState('');
  const [importDefaultSource, setImportDefaultSource] =
    useState<LeadContactSource>('Referral / Partner');
  const [importing, setImporting] = useState(false);
  const [docParsing, setDocParsing] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [docImportState, setDocImportState] = useState<{
    fileName: string;
    formatLabel: string;
    aiSummary?: string;
    aiUsed?: boolean;
    warning?: string;
    truncatedCount: number;
    leads: LeadContact[];
  } | null>(null);
  const universalUploadInputRef = useRef<HTMLInputElement | null>(null);

  // Category 2: Post-Call Summary Prompt state
  const [lastCalledLead, setLastCalledLead] = useState<LeadContact | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const quickNameInputRef = useRef<HTMLInputElement | null>(null);

  const stats = useMemo(
    () => computeLeadSheetStats(leadContacts, todayIso),
    [leadContacts, todayIso],
  );

  const existingDealCompanies = useMemo(
    () => new Set(existingDeals.map((d) => d.companyName.trim().toLowerCase())),
    [existingDeals],
  );

  const [sortByScore, setSortByScore] = useState(true);
  const scoringEnabled = automationConfig?.autoLeadScoringEnabled ?? true;

  // Section 5: Auto-assign, Gemini AI Lead Scoring & Call Script state
  const [autoAssigning, setAutoAssigning] = useState(false);
  const [aiScoreModalOpen, setAiScoreModalOpen] = useState(false);
  const [aiScoringLoading, setAiScoringLoading] = useState(false);
  const [aiScoreError, setAiScoreError] = useState<string | null>(null);
  const [aiScoreResults, setAiScoreResults] = useState<LeadScoreItem[]>([]);
  const [applyingAiScores, setApplyingAiScores] = useState(false);

  const [scriptLead, setScriptLead] = useState<LeadContact | null>(null);
  const [scriptTone, setScriptTone] = useState<string>('Hinglish');
  const [scriptLoading, setScriptLoading] = useState(false);
  const [scriptError, setScriptError] = useState<string | null>(null);
  const [generatedScript, setGeneratedScript] = useState<GeneratedCallScript | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);

  const unassignedCount = useMemo(
    () => countUnassignedLeads(leadContacts),
    [leadContacts],
  );

  const effectiveRepPool = useMemo(() => {
    const merged = [...repPool, ...stats.generators.map((g) => g.name), currentUserName];
    const seen = new Set<string>();
    const clean: string[] = [];
    for (const item of merged) {
      const trimmed = (item || '').trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        clean.push(trimmed);
      }
    }
    return clean;
  }, [repPool, stats.generators, currentUserName]);

  const applyLeadBatchUpdates = async (
    updates: Array<{ id: string; patch: Partial<LeadContact> }>,
  ) => {
    if (updates.length === 0) return;
    if (onBulkUpdateLeadContacts) {
      await onBulkUpdateLeadContacts(updates);
    } else {
      for (const item of updates) {
        await onUpdateLeadContact(item.id, item.patch);
      }
    }
  };

  const handleBalancedAutoAssign = async () => {
    if (unassignedCount === 0) {
      onNotify?.('All active leads are already assigned to team reps.');
      return;
    }
    if (effectiveRepPool.length === 0) {
      onNotify?.('Add team members in Employees & HR or configure Rep Pool first.');
      return;
    }
    setAutoAssigning(true);
    try {
      const res = assignUnassignedLeadsBalanced(leadContacts, effectiveRepPool);
      if (res.updates.length === 0) {
        onNotify?.('No eligible unassigned active leads found.');
        return;
      }
      await applyLeadBatchUpdates(
        res.updates.map((u) => ({
          id: u.lead.id,
          patch: { generatedBy: u.assignedTo },
        })),
      );
      const breakdown = Object.entries(res.countsByRep)
        .map(([rep, count]) => `${rep}: +${count}`)
        .join(', ');
      onNotify?.(`Balanced ${res.updates.length} unassigned lead(s): ${breakdown}`);
    } finally {
      setAutoAssigning(false);
    }
  };

  const handleRunAiLeadScoring = async () => {
    const activeCandidates = filteredLeads
      .filter((l) => l.status !== 'not_interested' && l.status !== 'converted')
      .slice(0, 15);
    const batch = activeCandidates.length > 0 ? activeCandidates : filteredLeads.slice(0, 15);
    if (batch.length === 0) {
      onNotify?.('Add or import leads before running AI Lead Scoring.');
      return;
    }

    setAiScoreModalOpen(true);
    setAiScoringLoading(true);
    setAiScoreError(null);
    setAiScoreResults([]);

    try {
      const headers = await getClientAuthHeaders();
      const resp = await fetch('/api/ai/lead-score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          agencyName,
          leads: batch.map((l) => ({
            id: l.id,
            businessName: l.businessName,
            contactPerson: l.contactPerson,
            area: l.area,
            category: l.category,
            status: l.status,
            estimatedValue: l.estimatedValue,
            website: l.website,
            notes: l.notes,
            companyAbout: l.companyAbout,
          })),
        }),
      });
      const payload = (await resp.json().catch(() => ({}))) as {
        scores?: LeadScoreItem[];
        error?: string;
      };
      if (!resp.ok) {
        const msg = payload.error || `AI Lead Scoring failed (HTTP ${resp.status}).`;
        reportApiDiagnosticError('/api/ai/lead-score', resp.status, msg);
        setAiScoreError(msg);
        return;
      }
      const scores = Array.isArray(payload.scores) ? payload.scores : [];
      scores.sort((a, b) => b.score - a.score);
      setAiScoreResults(scores);
    } catch (err) {
      setAiScoreError(err instanceof Error ? err.message : 'Network error calling AI Lead Scorer.');
    } finally {
      setAiScoringLoading(false);
    }
  };

  const handleApplyAiScores = async () => {
    if (aiScoreResults.length === 0) return;
    setApplyingAiScores(true);
    try {
      const updates: Array<{ id: string; patch: Partial<LeadContact> }> = [];
      for (const scoreItem of aiScoreResults) {
        const lead = leadContacts.find((l) => l.id === scoreItem.leadId);
        if (!lead) continue;
        const merged = mergeAiScoreIntoLeadUpdate(lead, scoreItem);
        updates.push({
          id: lead.id,
          patch: {
            pitchAngle: merged.pitchAngle,
            notes: merged.notes,
          },
        });
      }
      await applyLeadBatchUpdates(updates);
      onNotify?.(`Applied AI Lead Scores & Pitch Angles to ${updates.length} lead(s).`);
      setAiScoreModalOpen(false);
    } finally {
      setApplyingAiScores(false);
    }
  };

  const fetchCallScriptForLead = async (lead: LeadContact, tone: string) => {
    setScriptLoading(true);
    setScriptError(null);
    setCopiedScript(false);
    try {
      const headers = await getClientAuthHeaders();
      const resp = await fetch('/api/ai/call-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          agencyName,
          businessName: lead.businessName,
          contactPerson: lead.contactPerson,
          area: lead.area,
          category: lead.category,
          pitchAngle: lead.pitchAngle,
          companyAbout: lead.companyAbout,
          notes: lead.notes,
          estimatedValue: lead.estimatedValue,
          tone,
        }),
      });
      const payload = (await resp.json().catch(() => ({}))) as {
        script?: GeneratedCallScript;
        error?: string;
      };
      if (!resp.ok || !payload.script) {
        const msg = payload.error || `AI Call Script generation failed (HTTP ${resp.status}).`;
        reportApiDiagnosticError('/api/ai/call-script', resp.status, msg);
        setScriptError(msg);
        return;
      }
      setGeneratedScript(payload.script);
    } catch (err) {
      setScriptError(err instanceof Error ? err.message : 'Unable to reach /api/ai/call-script.');
    } finally {
      setScriptLoading(false);
    }
  };

  const handleOpenCallScriptModal = (lead: LeadContact) => {
    setScriptLead(lead);
    setGeneratedScript(null);
    setScriptError(null);
    void fetchCallScriptForLead(lead, scriptTone);
  };

  const clientFilterOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const lead of leadContacts) {
      const name = lead.businessName.trim();
      if (!name) continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [leadContacts]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    const digits = search.replace(/[^0-9]/g, '');
    const matched = leadContacts.filter((lead) => {
      if (statusFilter !== 'all' && lead.status !== statusFilter) return false;
      if (sourceFilter !== 'all' && lead.source !== sourceFilter) return false;
      if (clientFilter !== 'all' && lead.businessName.trim() !== clientFilter) return false;
      if (generatorFilter === '__unassigned__') {
        if (lead.generatedBy.trim()) return false;
      } else if (generatorFilter !== 'all') {
        if (lead.generatedBy.trim() !== generatorFilter) return false;
      }
      if (!q) return true;
      const phoneDigitsMatch = digits
        ? lead.phone.replace(/[^0-9]/g, '').includes(digits)
        : false;
      return (
        lead.businessName.toLowerCase().includes(q) ||
        lead.contactPerson.toLowerCase().includes(q) ||
        lead.phone.toLowerCase().includes(q) ||
        lead.email.toLowerCase().includes(q) ||
        lead.area.toLowerCase().includes(q) ||
        lead.category.toLowerCase().includes(q) ||
        lead.generatedBy.toLowerCase().includes(q) ||
        (lead.companyAbout ?? '').toLowerCase().includes(q) ||
        (lead.pitchAngle ?? '').toLowerCase().includes(q) ||
        lead.notes.toLowerCase().includes(q) ||
        phoneDigitsMatch
      );
    });
    if (scoringEnabled && sortByScore) {
      return [...matched].sort(
        (a, b) => scoreLeadContact(b).score - scoreLeadContact(a).score,
      );
    }
    return matched;
  }, [leadContacts, search, statusFilter, sourceFilter, clientFilter, generatorFilter, scoringEnabled, sortByScore]);

  useEffect(() => {
    if (filteredLeads.length === 0) {
      setRushHourIndex(0);
    } else if (rushHourIndex >= filteredLeads.length) {
      setRushHourIndex(filteredLeads.length - 1);
    }
  }, [filteredLeads.length, rushHourIndex]);

  const rushLead = filteredLeads[rushHourIndex] ?? null;

  const visibleLeadIds = useMemo(() => filteredLeads.map((l) => l.id), [filteredLeads]);
  const activeSelectedLeadIds = useMemo(
    () => pruneSelectedIds(visibleLeadIds, selectedLeadIds),
    [visibleLeadIds, selectedLeadIds],
  );
  const allVisibleLeadsSelected =
    visibleLeadIds.length > 0 && activeSelectedLeadIds.length === visibleLeadIds.length;

  const toggleLeadSelection = (leadId: string) => {
    setConfirmBulkLeadDelete(false);
    setSelectedLeadIds((prev) =>
      prev.includes(leadId) ? prev.filter((id) => id !== leadId) : [...prev, leadId],
    );
  };

  const applyBulkLeadPatch = async (patch: Partial<LeadContact>) => {
    if (activeSelectedLeadIds.length === 0) return;
    setBulkLeadWorking(true);
    try {
      await Promise.all(activeSelectedLeadIds.map((id) => onUpdateLeadContact(id, patch)));
      setSelectedLeadIds([]);
      setConfirmBulkLeadDelete(false);
    } finally {
      setBulkLeadWorking(false);
    }
  };

  const handleBulkDeleteLeads = async () => {
    if (!confirmBulkLeadDelete) {
      setConfirmBulkLeadDelete(true);
      return;
    }
    if (activeSelectedLeadIds.length === 0) return;
    setBulkLeadWorking(true);
    try {
      await Promise.all(activeSelectedLeadIds.map((id) => onDeleteLeadContact(id)));
      setSelectedLeadIds([]);
      setConfirmBulkLeadDelete(false);
    } finally {
      setBulkLeadWorking(false);
    }
  };

  const parsedImport = useMemo(() => {
    if (docImportState) {
      const leadsWithDefaults = docImportState.leads.map((lead) => ({
        ...lead,
        source: lead.source || importDefaultSource,
        generatedBy: lead.generatedBy || importDefaultGenerator.trim(),
      }));
      return {
        leads: leadsWithDefaults,
        delimiter: 'doc' as const,
        hasHeaderRow: true,
        truncatedCount: docImportState.truncatedCount,
        sourceLabel: `${docImportState.formatLabel} · ${docImportState.fileName}`,
        warning: docImportState.warning,
      };
    }
    if (!importText.trim()) return null;
    const parsed = parseSpreadsheetPasteOrCsv(importText, {
      ownerId,
      defaultSource: importDefaultSource,
      defaultGeneratedBy: importDefaultGenerator,
      maxRows: LEAD_SHEET_MAX_IMPORT_ROWS,
    });
    return {
      ...parsed,
      sourceLabel:
        parsed.delimiter === '\t'
          ? 'Google Sheets / Tab-Separated'
          : 'CSV (Comma-Separated)',
      warning: undefined,
    };
  }, [docImportState, importText, ownerId, importDefaultSource, importDefaultGenerator]);

  const automatedImportPreview = useMemo(() => {
    if (!parsedImport) return null;
    return applyRoundRobinAndDedupe(parsedImport.leads, leadContacts, repPool, {
      deduplicate: automationConfig?.deduplicateLeadImports ?? true,
      roundRobin: automationConfig?.roundRobinAssign ?? true,
    });
  }, [parsedImport, leadContacts, repPool, automationConfig]);

  const addQuickLeadRecord = async (sendToPipeline: boolean) => {
    if (!quickName.trim()) {
      setQuickError('Enter a business or lead name to add a row.');
      quickNameInputRef.current?.focus();
      return;
    }
    setAddingQuick(true);
    setQuickError(null);
    try {
      const detectedUtm = parseUtmFromUrlOrText(`${quickEmail} ${quickNotes}`);
      let enrichedNotes = quickNotes.trim();
      if (quickEnrichment?.isCorporate) {
        enrichedNotes = [enrichedNotes, quickEnrichment.enrichmentSummary]
          .filter(Boolean)
          .join('\n');
      }
      if (detectedUtm) {
        enrichedNotes = encodeUtmTagNote(enrichedNotes, detectedUtm);
      }
      const rawWebsiteInput = quickWebsite.trim() || quickEnrichment?.website || '';
      const record = sanitizeLeadContact(
        {
          businessName: quickName,
          contactPerson: quickContact,
          phone: quickPhone,
          email: quickEmail.includes('@') ? quickEmail.trim() : '',
          area: quickArea,
          category: quickCategory.trim() || quickEnrichment?.industryGuess || '',
          website: rawWebsiteInput,
          companyAbout: quickEnrichment?.enrichmentSummary || '',
          pitchAngle: quickPitchAngle.trim(),
          source: quickSource,
          generatedBy: quickGeneratedBy.trim() || currentUserName,
          status: sendToPipeline ? 'converted' : 'new',
          followUpDate: quickFollowUpDate,
          estimatedValue: parseEstimatedValue(quickValue),
          notes: enrichedNotes,
        },
        ownerId,
      );
      await onCreateLeadContact(record);
      if (sendToPipeline) {
        const defaultRetainer = currency === 'INR' ? 25000 : 1500;
        const deal = buildDealFromLeadContact(
          record,
          ownerId,
          generateSafeId('deal'),
          defaultRetainer,
        );
        await onCreateDeal(deal);
      }
      setQuickName('');
      setQuickContact('');
      setQuickPhone('');
      setQuickEmail('');
      setQuickWebsite('');
      setQuickPitchAngle('');
      setQuickFollowUpDate('');
      setQuickValue('');
      setQuickNotes('');
      if (!pinBatchDefaults) {
        setQuickArea('');
        setQuickCategory('');
      }
      onNotify?.(
        sendToPipeline
          ? `Added "${record.businessName}" & sent directly to Sales Pipeline!`
          : `Added "${record.businessName}"${quickEnrichment?.isCorporate ? ` · Enriched (${quickEnrichment.industryGuess})` : ''}${detectedUtm ? ` · UTM ${detectedUtm.source}` : ''}.`,
      );
      window.setTimeout(() => quickNameInputRef.current?.focus(), 0);
    } finally {
      setAddingQuick(false);
    }
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await addQuickLeadRecord(false);
  };

  const setQuickFollowUpOffset = (daysFromToday: number) => {
    const dt = new Date();
    dt.setDate(dt.getDate() + daysFromToday);
    setQuickFollowUpDate(formatIsoDateLocal(dt));
  };

  const handleVoiceAutoFill = (parsed: ParsedVoiceLead) => {
    if (parsed.businessName) setQuickName(parsed.businessName);
    if (parsed.contactPerson) setQuickContact(parsed.contactPerson);
    if (parsed.phone) setQuickPhone(parsed.phone);
    if (parsed.email) setQuickEmail(parsed.email);
    if (parsed.area) setQuickArea(parsed.area);
    if (parsed.category) setQuickCategory(parsed.category);
    if (parsed.website) setQuickWebsite(parsed.website);
    if (parsed.source) setQuickSource(parsed.source);
    if (parsed.estimatedValue) setQuickValue(parsed.estimatedValue);
    if (parsed.followUpDate) setQuickFollowUpDate(parsed.followUpDate);
    if (parsed.pitchAngle) setQuickPitchAngle(parsed.pitchAngle);
    if (parsed.notes) setQuickNotes(parsed.notes);
    setQuickError(null);

    if (
      parsed.email ||
      parsed.category ||
      parsed.website ||
      parsed.followUpDate ||
      parsed.pitchAngle
    ) {
      setShowExtraQuickFields(true);
    }
    window.setTimeout(() => quickNameInputRef.current?.focus(), 0);
  };

  const processUploadedDocument = async (file: File) => {
    setDocParsing(true);
    try {
      const result = await extractLeadsFromAnyFile(file, {
        ownerId,
        defaultSource: importDefaultSource,
        defaultGeneratedBy: importDefaultGenerator,
        maxRows: LEAD_SHEET_MAX_IMPORT_ROWS,
      });

      let finalLeads = result.leads;
      let finalLabel = result.formatLabel;
      let finalWarning = result.warning;
      let aiSummary: string | undefined;
      let aiUsed = false;

      const isPdfOrImage = result.formatKind === 'pdf' || result.formatKind === 'image';
      const missingPitchOrAbout =
        finalLeads.length === 0 ||
        finalLeads.some((l) => !l.companyAbout?.trim() || !l.pitchAngle?.trim() || !l.phone?.trim());

      if (isPdfOrImage || missingPitchOrAbout || Boolean(result.rawFullText)) {
        try {
          const canSendBinary = isPdfOrImage && file.size > 0 && file.size <= MAX_INLINE_AI_BYTES;
          const fileBase64 = canSendBinary ? await readFileAsBase64Payload(file) : undefined;
          const textContent = (result.rawFullText || result.rawPreviewText || '').trim();
          const lowerName = (file.name || '').toLowerCase();
          const effectiveMime =
            file.type ||
            (lowerName.endsWith('.pdf')
              ? 'application/pdf'
              : lowerName.endsWith('.png')
                ? 'image/png'
                : lowerName.endsWith('.webp')
                  ? 'image/webp'
                  : lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')
                    ? 'image/jpeg'
                    : 'text/plain');

          if (fileBase64 || textContent) {
            const authHeaders = await getClientAuthHeaders();
            const resp = await fetch('/api/leads/analyze', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...authHeaders },
              body: JSON.stringify({
                fileName: file.name,
                mimeType: effectiveMime,
                fileBase64,
                textContent,
                agencyName,
                defaultSource: importDefaultSource,
              }),
            });
            const payload = (await resp.json().catch(() => ({}))) as {
              leads?: Array<Record<string, unknown>>;
              documentSummary?: string;
              error?: string;
            };
            if (resp.ok && Array.isArray(payload.leads) && payload.leads.length > 0) {
              finalLeads = mergeLocalAndAiLeads(
                finalLeads,
                payload.leads,
                ownerId,
                importDefaultSource,
                importDefaultGenerator,
              );
              aiUsed = true;
              aiSummary = payload.documentSummary;
              finalLabel = `${result.formatLabel} · Deep AI Extracted`;
              finalWarning = undefined;
            } else if (!resp.ok) {
              if (payload.error) {
                reportApiDiagnosticError('/api/leads/analyze', resp.status, payload.error);
                if (finalLeads.length === 0) finalWarning = payload.error;
              }
            }
          }
        } catch {
          // Graceful fallback to local parser results
        }
      }

      setDocImportState({
        fileName: file.name,
        formatLabel: finalLabel,
        aiSummary,
        aiUsed,
        warning: finalWarning,
        truncatedCount: result.truncatedCount,
        leads: finalLeads,
      });
      setImportText(result.rawPreviewText);
      setImportOpen(true);
      if (finalLeads.length > 0) {
        onNotify?.(
          `Extracted ${finalLeads.length} lead${finalLeads.length === 1 ? '' : 's'} from "${file.name}" (${finalLabel}). Review and click Import.`,
        );
      } else {
        onNotify?.(
          finalWarning ||
            `Opened "${file.name}" — review or paste lead rows below to import.`,
        );
      }
    } catch {
      onNotify?.(
        `Could not read "${file.name}". Try exporting as .XLSX, .CSV, or selectable-text .PDF.`,
      );
    } finally {
      setDocParsing(false);
    }
  };

  const handleUniversalFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processUploadedDocument(file);
  };

  const handleDropDocument = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processUploadedDocument(file);
    }
  };

  const handleDialClick = (lead: LeadContact) => {
    if (lead.phone.trim()) {
      startActiveCallSession({
        businessName: lead.businessName,
        contactName: lead.contactPerson,
        phone: lead.phone,
        leadId: lead.id,
        source: 'lead_sheet',
      });
    }
    onLogCallClick?.(lead);
    if (automationConfig?.postCallSummaryPrompt !== false) {
      setLastCalledLead(lead);
    }
  };

  const handleConfirmImport = async () => {
    const leadsToImport = automatedImportPreview?.uniqueLeads ?? parsedImport?.leads ?? [];
    if (leadsToImport.length === 0) return;
    setImporting(true);
    try {
      await onBulkCreateLeadContacts(leadsToImport);
      const dupSkipped = automatedImportPreview?.duplicateCount ?? 0;
      setImportOpen(false);
      setImportText('');
      setDocImportState(null);
      onNotify?.(
        `Imported ${leadsToImport.length} lead${leadsToImport.length === 1 ? '' : 's'} into Lead Datasheet${
          dupSkipped > 0 ? ` (${dupSkipped} duplicate${dupSkipped === 1 ? '' : 's'} skipped)` : ''
        }.`,
      );
    } finally {
      setImporting(false);
    }
  };

  const handleExportCsv = () => {
    if (filteredLeads.length === 0) return;
    const csv = buildLeadSheetCsv(filteredLeads, currency);
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `desimuchads-lead-sheet-${todayIso}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify?.(`Exported ${filteredLeads.length} lead contact rows to CSV.`);
  };

  const handleCopyPhone = (lead: LeadContact) => {
    if (!lead.phone.trim()) return;
    void navigator.clipboard?.writeText(lead.phone);
    setCopiedId(lead.id);
    onNotify?.(`Copied phone: ${lead.phone}`);
    window.setTimeout(() => setCopiedId((prev) => (prev === lead.id ? null : prev)), 1800);
  };

  const handlePromoteToPipeline = async (lead: LeadContact) => {
    setPromotingId(lead.id);
    try {
      const defaultRetainer = currency === 'INR' ? 25000 : 1500;
      const deal = buildDealFromLeadContact(
        lead,
        ownerId,
        generateSafeId('deal'),
        defaultRetainer,
      );
      await onCreateDeal(deal);
      if (lead.status !== 'converted') {
        await onUpdateLeadContact(lead.id, { status: 'converted' });
      }
      onNotify?.(`Sent "${lead.businessName}" to your Sales Pipeline.`);
    } finally {
      setPromotingId(null);
    }
  };

  const [convertingClientId, setConvertingClientId] = useState<string | null>(null);
  const [waTemplate, setWaTemplate] = useState<WhatsAppTemplateId>('intro_pitch');

  const handleConvertToClient = async (lead: LeadContact) => {
    if (!onConvertLeadToClientBundle) {
      await handlePromoteToPipeline(lead);
      return;
    }
    setConvertingClientId(lead.id);
    try {
      await onConvertLeadToClientBundle(lead);
    } finally {
      setConvertingClientId(null);
    }
  };

  const commitField = (
    lead: LeadContact,
    field: keyof Omit<LeadContact, 'id' | 'ownerId'>,
    rawValue: string,
  ) => {
    if (field === 'estimatedValue') {
      const nextNum = parseEstimatedValue(rawValue);
      if (nextNum === lead.estimatedValue) return;
      void onUpdateLeadContact(lead.id, { estimatedValue: nextNum });
      return;
    }

    const maxMap: Record<string, number> = {
      businessName: 140,
      contactPerson: 100,
      phone: 40,
      email: 160,
      area: 140,
      category: 80,
      generatedBy: 100,
      followUpDate: 20,
      website: 300,
      companyAbout: 600,
      pitchAngle: 600,
      notes: 1000,
    };
    const nextStr = sanitizeText(rawValue, maxMap[field] ?? 140);
    if (field === 'businessName' && !nextStr) return;
    if (nextStr === (lead[field] ?? '')) return;
    void onUpdateLeadContact(lead.id, { [field]: nextStr } as Partial<LeadContact>);
  };

  const hasUnassignedGenerator = useMemo(
    () => leadContacts.some((l) => !l.generatedBy.trim()),
    [leadContacts],
  );

  return (
    <div className="space-y-4 min-w-0">
      {/* Compact KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="studio-card-sm p-3.5">
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
            <span>Sheet Rows</span>
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#0D9488]" />
          </div>
          <p className="mt-1 font-display text-2xl font-extrabold text-[#14121E] tabular-nums">
            {stats.total}
          </p>
          <p className="text-[11px] font-medium text-[#58546B]">
            {stats.generators.length} lead generator{stats.generators.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="studio-card-sm p-3.5">
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
            <span>With Phone</span>
            <PhoneCall className="w-3.5 h-3.5 text-[#22C55E]" />
          </div>
          <p className="mt-1 font-display text-2xl font-extrabold text-[#14121E] tabular-nums">
            {stats.withPhone}
          </p>
          <p className="text-[11px] font-medium text-[#58546B]">
            1-tap Call &amp; WhatsApp
          </p>
        </div>

        <div
          className={`studio-card-sm p-3.5 ${
            stats.followUpsDue > 0 ? '!bg-[#FEF9C3]' : ''
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
            <span>Follow-Ups Due</span>
            <CalendarClock
              className={`w-3.5 h-3.5 ${
                stats.followUpsDue > 0 ? 'text-[#FF5C35]' : 'text-[#58546B]'
              }`}
            />
          </div>
          <p className="mt-1 font-display text-2xl font-extrabold text-[#14121E] tabular-nums">
            {stats.followUpsDue}
          </p>
          <p className="text-[11px] font-medium text-[#58546B]">
            Due today or overdue
          </p>
        </div>

        <div className="studio-card-sm p-3.5">
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
            <span>Qualified / Won</span>
            <Users className="w-3.5 h-3.5 text-[#7C3AED]" />
          </div>
          <p className="mt-1 font-display text-2xl font-extrabold text-[#14121E] tabular-nums">
            {stats.qualifiedOrConverted}
          </p>
          <p className="text-[11px] font-medium text-[#58546B]">
            Ready or in pipeline
          </p>
        </div>

        <div className="studio-card-sm p-3.5 col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
            <span>Est. Potential</span>
            <span className="font-mono text-[10px] font-extrabold text-[#14121E]">
              {currency}
            </span>
          </div>
          <p className="mt-1 font-display text-xl sm:text-2xl font-extrabold text-[#14121E] tabular-nums truncate">
            {formatCurrency(stats.totalEstimatedValue, currency)}
          </p>
          <p className="text-[11px] font-medium text-[#58546B]">
            Active sheet value
          </p>
        </div>
      </div>

      {/* Spreadsheet Action & Filter Toolbar */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDropDocument}
        className={`studio-card-sm p-4 space-y-3 transition ${
          isDragOver ? 'ring-4 ring-[#7C3AED] bg-[#F5F3FF]' : ''
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-extrabold text-[#14121E] flex items-center gap-2">
              <Table2 className="w-5 h-5 text-[#0D9488] shrink-0" />
              <span>Lead Datasheet &amp; 1-Click Caller</span>
              <span className="rounded-md border border-[#14121E] bg-[#D7FF40] px-2 py-0.5 text-[11px] font-mono font-extrabold text-[#14121E]">
                Direct Dial
              </span>
            </h2>
            <p className="text-xs text-[#58546B] mt-0.5">
              Upload any lead document — CSV, Excel (.xlsx/.xls), PDF, Word (.docx), JSON, vCard, or text — from one button, or drag &amp; drop here.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={universalUploadInputRef}
              type="file"
              onChange={(e) => void handleUniversalFileChange(e)}
              className="hidden"
              aria-label="Upload lead datasheet document (CSV, PDF, Excel, Word, or any file)"
            />
            <div className="inline-flex rounded-xl border-2 border-[#14121E] bg-[var(--studio-canvas)] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('sheet')}
                aria-label="Spreadsheet Grid view"
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition ${
                  viewMode === 'sheet'
                    ? 'bg-[#14121E] text-[var(--studio-pop)]'
                    : 'text-[#14121E]'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>Sheet</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                aria-label="Mobile Cards view"
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition ${
                  viewMode === 'cards'
                    ? 'bg-[#14121E] text-[var(--studio-pop)]'
                    : 'text-[#14121E]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Cards</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setRushHourOpen((prev) => !prev)}
              aria-pressed={rushHourOpen}
              title="Open 1-lead-at-a-time high-speed Rush-Hour Dialer with Company Info & Pitch script"
              className={`inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] px-3.5 py-2 text-xs font-extrabold transition ${
                rushHourOpen
                  ? 'bg-[#D7FF40] text-[#14121E] shadow-[3px_3px_0_#14121E]'
                  : 'bg-[#14121E] text-[#D7FF40] hover:brightness-110'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              {rushHourOpen ? 'Close Rush Dialer' : 'Rush-Hour Dialer'}
            </button>

            <button
              type="button"
              disabled={docParsing}
              onClick={() => universalUploadInputRef.current?.click()}
              title="Upload PDF, CSV, XLSX, XLS, ODS, DOCX, DOC, JSON, VCF, Images, HTML, or any document — full AI + local extraction"
              className="studio-btn-primary px-4 py-2 text-xs disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              {docParsing ? 'Analyzing All Leads...' : 'Upload Leads'}
            </button>

            <button
              type="button"
              disabled={unassignedCount === 0 || autoAssigning}
              onClick={() => void handleBalancedAutoAssign()}
              title="Round-robin assign unassigned active leads evenly across sales reps"
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#EDE9FE] px-3 py-2 text-xs font-extrabold text-[#4C1D95] hover:brightness-95 transition disabled:opacity-50"
            >
              <Users className="w-3.5 h-3.5" />
              {autoAssigning ? 'Assigning...' : `Auto-Assign (${unassignedCount})`}
            </button>

            <button
              type="button"
              onClick={() => setRoutingRulesOpen(true)}
              title="Configure rule-based lead assignment by territory, industry, source, or deal value"
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#EDE9FE] px-3 py-2 text-xs font-extrabold text-[#4C1D95] hover:brightness-95 transition"
            >
              <Route className="w-3.5 h-3.5" />
              Routing Rules
            </button>

            <button
              type="button"
              onClick={() => setSideBySideMergeOpen(true)}
              title="Smart Deduplication & Side-by-Side Lead Merge (zero data loss)"
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] px-3 py-2 text-xs font-extrabold text-[#9F1239] hover:brightness-95 transition"
            >
              <GitMerge className="w-3.5 h-3.5" />
              Merge ({enterpriseDupClusters.length})
            </button>

            <button
              type="button"
              onClick={() => setEmailGatewayOpen(true)}
              title="Convert raw inbound emails sent to sales@desimuchads.com directly into enriched leads"
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#CCFBF1] px-3 py-2 text-xs font-extrabold text-[#0F766E] hover:brightness-95 transition"
            >
              <Mail className="w-3.5 h-3.5" />
              Email Gateway
            </button>

            <button
              type="button"
              disabled={filteredLeads.length === 0 || aiScoringLoading}
              onClick={() => void handleRunAiLeadScoring()}
              title="Use Gemini AI to score closing fit and generate pitch recommendations"
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#FEF08A] px-3 py-2 text-xs font-extrabold text-[#14121E] hover:brightness-95 transition disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#6D28D9]" />
              AI Score Leads
            </button>

            <button
              type="button"
              disabled={filteredLeads.length === 0}
              onClick={handleExportCsv}
              className="studio-btn-outline px-3.5 py-2 text-xs disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            {scoringEnabled && (
              <button
                type="button"
                onClick={() => setSortByScore((prev) => !prev)}
                title="Prioritize Hot leads with highest conversion score at the top"
                className={`inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] px-3 py-1.5 text-xs font-extrabold transition ${
                  sortByScore
                    ? 'bg-[#FEE2E2] text-[#B91C1C] shadow-[2px_2px_0_#14121E]'
                    : 'bg-white text-[#14121E] hover:bg-[#FAF7F0]'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                {sortByScore ? 'Hot Leads First' : 'Sort by Score'}
              </button>
            )}
          </div>
        </div>

        {/* Filter Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 pt-2 border-t-2 border-dashed border-[#14121E]/15">
          <div className="relative lg:col-span-3">
            <Search className="w-3.5 h-3.5 text-[#58546B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search business, contact, phone, area, notes..."
              aria-label="Search lead contact sheet"
              className="studio-input w-full !pl-8 !py-1.5 text-xs"
            />
          </div>

          <div className="lg:col-span-3">
            <select
              aria-label="Filter leads by client"
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              className="studio-input w-full !py-1.5 text-xs font-bold"
            >
              <option value="all">All Clients ({clientFilterOptions.length})</option>
              {clientFilterOptions.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="Filter by Generated By"
              value={generatorFilter}
              onChange={(e) => setGeneratorFilter(e.target.value)}
              className="studio-input w-full !py-1.5 text-xs font-bold"
            >
              <option value="all">By: Everyone ({leadContacts.length})</option>
              {stats.generators.map((g) => (
                <option key={g.name} value={g.name}>
                  By {g.name} ({g.count})
                </option>
              ))}
              {hasUnassignedGenerator && (
                <option value="__unassigned__">Unassigned Generator</option>
              )}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="Filter by Lead Source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as 'all' | LeadContactSource)}
              className="studio-input w-full !py-1.5 text-xs font-bold"
            >
              <option value="all">All Sources</option>
              {LEAD_CONTACT_SOURCES.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="Filter by Lead Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | LeadContactStatus)}
              className="studio-input w-full !py-1.5 text-xs font-bold"
            >
              <option value="all">All Statuses</option>
              {LEAD_CONTACT_STATUSES.map((st) => (
                <option key={st.value} value={st.value}>
                  {st.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Saved Custom Filter Views & Column Visibility Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#14121E]/10">
          <div className="flex flex-wrap items-center gap-1.5">
            {savedViews.map((sv) => (
              <span
                key={sv.id}
                className="inline-flex items-center gap-1 rounded-lg border border-[#14121E]/25 bg-[#F5F2EB] px-2 py-1 text-[11px] font-bold text-[#14121E]"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSearch(sv.search);
                    setStatusFilter(sv.statusFilter);
                    setSourceFilter(sv.sourceFilter);
                    setGeneratorFilter(sv.generatorFilter);
                    setClientFilter('all');
                    setSortByScore(sv.sortByScore);
                  }}
                  className="hover:text-[#6D28D9]"
                >
                  {sv.name}
                </button>
                <button
                  type="button"
                  aria-label={`Remove saved view ${sv.name}`}
                  onClick={() => handleDeleteFilterView(sv.id)}
                  className="text-[#5B586B] hover:text-[#9F1239]"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            {showSaveViewInput ? (
              <span className="inline-flex items-center gap-1">
                <input
                  type="text"
                  value={newViewName}
                  onChange={(e) => setNewViewName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveCurrentFilterView();
                  }}
                  placeholder="View name..."
                  className="studio-input py-1 px-2 text-[11px] w-32"
                />
                <button
                  type="button"
                  onClick={handleSaveCurrentFilterView}
                  className="studio-btn-pop px-2 py-1 text-[11px]"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setShowSaveViewInput(false)}
                  className="text-xs text-[#5B586B] px-1"
                >
                  Cancel
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setShowSaveViewInput(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[#14121E]/35 px-2.5 py-1 text-[11px] font-bold text-[#5B586B] hover:text-[#14121E] hover:bg-[#FAF7F0]"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                Save Filter View
              </button>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setColMenuOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#14121E]/25 bg-white px-2.5 py-1 text-[11px] font-bold text-[#14121E] hover:bg-[#FAF7F0]"
            >
              <Columns3 className="w-3.5 h-3.5" />
              Columns
            </button>
            {colMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-44 rounded-xl border-2 border-[#14121E] bg-white p-2 shadow-[4px_4px_0_#14121E] z-30 space-y-1">
                {LEAD_SHEET_COLUMN_META.map((col) => (
                  <label
                    key={col.key}
                    className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-[#F5F2EB] text-xs font-semibold text-[#14121E] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={colVis[col.key]}
                      onChange={() => toggleCol(col.key)}
                      className="accent-[#7C3AED]"
                    />
                    {col.label}
                  </label>
                ))}
                <button
                  type="button"
                  onClick={() => setColMenuOpen(false)}
                  className="w-full mt-1 rounded-lg bg-[#F5F2EB] py-1 text-[11px] font-bold text-[#14121E]"
                >
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Duplicate Lead Detection Banner */}
      {duplicateGroups.length > 0 && (
        <div className="rounded-2xl border-2 border-[#14121E] bg-[#FEF3C7] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#92400E]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {duplicateGroups.length} possible duplicate lead group
              {duplicateGroups.length === 1 ? '' : 's'} detected (matching phone, email, or business name).
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDedupeOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-white px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition"
          >
            <Users className="w-3.5 h-3.5" />
            Review &amp; Merge ({duplicateGroups.length})
          </button>
        </div>
      )}

      {/* ⚡ Rush-Hour Dialer Cockpit (High-Speed 1-Lead-at-a-Time Focus Card) */}
      {rushHourOpen && rushLead && (
        <section
          aria-label="Rush-Hour Dialer Focus Mode"
          className="rounded-2xl border-2 border-[#14121E] bg-[#14121E] text-white p-4 sm:p-5 shadow-[6px_6px_0_#D7FF40] space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E]">
                <Zap className="w-3.5 h-3.5" />
                RUSH-HOUR DIALER · LEAD {rushHourIndex + 1} / {filteredLeads.length}
              </span>
              {rushLead.area && (
                <span className="rounded-lg border border-white/25 bg-white/10 px-2.5 py-1 text-xs font-bold text-white">
                  Area: {rushLead.area}
                </span>
              )}
              {rushLead.category && (
                <span className="rounded-lg border border-white/25 bg-white/10 px-2.5 py-1 text-xs font-bold text-[#D7FF40]">
                  {rushLead.category}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={rushHourIndex <= 0}
                onClick={() => setRushHourIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-white/30 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-white/20 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={rushHourIndex >= filteredLeads.length - 1}
                onClick={() =>
                  setRushHourIndex((i) => Math.min(filteredLeads.length - 1, i + 1))
                }
                className="inline-flex items-center gap-1 rounded-xl border border-[#D7FF40] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:brightness-95 disabled:opacity-40"
              >
                Next Lead
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
            <div className="lg:col-span-5 space-y-2">
              <h3 className="font-display text-xl sm:text-2xl font-extrabold text-white leading-tight">
                {rushLead.businessName}
              </h3>
              <p className="text-xs text-white/75">
                {rushLead.contactPerson ? `Contact: ${rushLead.contactPerson}` : 'Primary Contact: Not listed'}
                {rushLead.email ? ` · ${rushLead.email}` : ''}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {buildSafeTelHref(rushLead.phone) ? (
                  <a
                    href={buildSafeTelHref(rushLead.phone)!}
                    onClick={() => handleDialClick(rushLead)}
                    className="inline-flex items-center gap-1.5 rounded-xl border-2 border-white bg-[#16A34A] px-4 py-2 text-xs font-extrabold text-white hover:brightness-110 transition"
                  >
                    <PhoneCall className="w-4 h-4" />
                    Call {rushLead.phone}
                  </a>
                ) : (
                  <span className="rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs text-white/60">
                    No phone saved
                  </span>
                )}
                {normalizeLeadWhatsappDigits(rushLead.phone) && (
                  <>
                    <select
                      aria-label="WhatsApp template"
                      value={waTemplate}
                      onChange={(e) => setWaTemplate(e.target.value as WhatsAppTemplateId)}
                      className="rounded-xl border border-white/30 bg-[#1E1A2D] px-2 py-2 text-[11px] font-bold text-white"
                    >
                      {WHATSAPP_FOLLOW_UP_TEMPLATES.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          WA: {tpl.shortLabel}
                        </option>
                      ))}
                    </select>
                    <a
                      href={
                        buildTemplatedWhatsAppUrl(rushLead.phone, waTemplate, {
                          contactName: rushLead.contactPerson,
                          businessName: rushLead.businessName,
                          agencyName: agencyName || 'Desi Muchads',
                          senderName: currentUserName || 'Team',
                          nextDate: rushLead.followUpDate || undefined,
                        }) ?? `https://wa.me/${normalizeLeadWhatsappDigits(rushLead.phone)}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-[#22C55E] px-3 py-2 text-xs font-extrabold text-white hover:brightness-95"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Send WA
                    </a>
                  </>
                )}
                {rushLead.email && (
                  <a
                    href={`mailto:${rushLead.email}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Email
                  </a>
                )}
                {rushLead.phone && (
                  <button
                    type="button"
                    onClick={() => handleCopyPhone(rushLead)}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/30 bg-white/10 px-2.5 py-2 text-xs font-bold text-white hover:bg-white/20"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleOpenCallScriptModal(rushLead)}
                  className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#D7FF40] bg-[#6D28D9] px-3 py-2 text-xs font-extrabold text-white hover:brightness-110 transition"
                >
                  <Wand2 className="w-3.5 h-3.5 text-[#D7FF40]" />
                  AI Script
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-white/20 bg-white/10 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#D7FF40]">
                  <Building2 className="w-3.5 h-3.5" />
                  About the Company / Brand
                </div>
                <p className="text-xs text-white/90 leading-relaxed">
                  {rushLead.companyAbout || rushLead.notes || 'No brand details added yet — click cell M in the sheet to add.'}
                </p>
              </div>
              <div className="rounded-xl border border-[#D7FF40]/60 bg-[#D7FF40]/15 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#D7FF40]">
                  <Lightbulb className="w-3.5 h-3.5" />
                  What to Pitch
                </div>
                <p className="text-xs font-semibold text-white leading-relaxed">
                  {rushLead.pitchAngle || 'Pitch custom Reels/UGC production, Meta/Google performance ads & local footfall growth.'}
                </p>
              </div>
            </div>
          </div>

          {/* 1-Tap Outcome Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/15">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-white/70 mr-1">1-Tap Outcome:</span>
              {(
                [
                  { id: 'contacted', label: 'Contacted' },
                  { id: 'follow_up', label: 'Needs Follow-Up' },
                  { id: 'qualified', label: 'Qualified Hot' },
                  { id: 'not_interested', label: 'Not Interested' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    void onUpdateLeadContact(rushLead.id, { status: st.id });
                    if (rushHourIndex < filteredLeads.length - 1) {
                      setRushHourIndex((i) => Math.min(filteredLeads.length - 1, i + 1));
                    }
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                    rushLead.status === st.id
                      ? 'border-[#D7FF40] bg-[#D7FF40] text-[#14121E]'
                      : 'border-white/30 bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/15 w-full">
              <span className="text-[10px] font-black uppercase tracking-wider text-[#D7FF40] mr-1">
                Call Outcome:
              </span>
              {CALL_OUTCOME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={loggingOutcomeId === `${rushLead.id}_${opt.id}`}
                  onClick={() => void handleLogCallOutcome(rushLead, opt.id)}
                  className="rounded-lg border border-white/25 bg-white/10 px-2 py-1 text-[10px] font-bold text-white hover:bg-[#D7FF40] hover:text-[#14121E] transition disabled:opacity-50"
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onScheduleFollowUp && (
                <button
                  type="button"
                  onClick={() =>
                    onScheduleFollowUp({
                      leadId: rushLead.id,
                      businessName: rushLead.businessName,
                      contactName: rushLead.contactPerson,
                      phone: rushLead.phone,
                      clientRemarks: rushLead.pitchAngle || rushLead.notes,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-[#FEF08A] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E]"
                >
                  <BellRing className="w-3 h-3" />
                  Schedule Reminder
                </button>
              )}
              {onConvertLeadToClientBundle && rushLead.status !== 'converted' && (
                <button
                  type="button"
                  disabled={convertingClientId === rushLead.id}
                  onClick={() => void handleConvertToClient(rushLead)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] disabled:opacity-50"
                >
                  <UserCheck className="w-3 h-3" />
                  {convertingClientId === rushLead.id ? 'Converting...' : 'Convert to Client'}
                </button>
              )}
              <button
                type="button"
                disabled={rushLead.status === 'converted' || promotingId === rushLead.id}
                onClick={() => void handlePromoteToPipeline(rushLead)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-[#0D9488] px-2.5 py-1 text-[11px] font-extrabold text-white disabled:opacity-50"
              >
                <ArrowRightCircle className="w-3 h-3" />
                {rushLead.status === 'converted' ? 'In Pipeline' : 'Send to Pipeline'}
              </button>
            </div>
          </div>
        </section>
      )}
      {rushHourOpen && !rushLead && (
        <section
          aria-label="Rush-Hour Dialer Empty State"
          className="rounded-2xl border-2 border-[#14121E] bg-[#14121E] text-white p-4 shadow-[5px_5px_0_#D7FF40] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#D7FF40] px-2 py-0.5 text-[11px] font-extrabold text-[#14121E]">
              <Zap className="w-3.5 h-3.5" />
              RUSH-HOUR DIALER READY
            </div>
            <p className="text-xs text-white/85 mt-1.5">
              Upload any PDF/CSV/Excel lead document or add a lead row below to start 1-tap calling with Brand Summary &amp; Pitch Angle side by side.
            </p>
          </div>
          <button
            type="button"
            onClick={() => universalUploadInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#D7FF40] bg-[#D7FF40] px-3.5 py-2 text-xs font-extrabold text-[#14121E] hover:brightness-95 shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Leads Now
          </button>
        </section>
      )}

      {/* Category 2 Automation: Post-Call Summary Prompt Banner */}
      {lastCalledLead && (
        <div
          role="region"
          aria-label="Post-call summary prompt"
          className="rounded-2xl border-2 border-[#14121E] bg-[#D7FF40] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[4px_4px_0_#14121E]"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <PhoneCall className="w-4 h-4 text-[#14121E] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-[#14121E]">
                Just called {lastCalledLead.businessName} ({lastCalledLead.phone || 'No phone'})?
              </div>
              <p className="text-[11px] font-semibold text-[#14121E]/80">
                Log what the client said and set a timed follow-up reminder so Admin &amp; Owners stay synced.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {onScheduleFollowUp && (
              <button
                type="button"
                onClick={() => {
                  onScheduleFollowUp({
                    leadId: lastCalledLead.id,
                    businessName: lastCalledLead.businessName,
                    contactName: lastCalledLead.contactPerson,
                    phone: lastCalledLead.phone,
                    clientRemarks: lastCalledLead.notes,
                  });
                  setLastCalledLead(null);
                }}
                className="rounded-xl border-2 border-[#14121E] bg-[#14121E] px-3 py-1.5 text-xs font-extrabold text-[#D7FF40] hover:brightness-110 transition"
              >
                Log Call &amp; Reminder
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void onUpdateLeadContact(lastCalledLead.id, { status: 'contacted' });
                setLastCalledLead(null);
              }}
              className="rounded-xl border-2 border-[#14121E] bg-white px-2.5 py-1.5 text-xs font-extrabold text-[#14121E] hover:bg-[#FAF8F2]"
            >
              Mark Contacted
            </button>
            <button
              type="button"
              onClick={() => setLastCalledLead(null)}
              aria-label="Dismiss post-call prompt"
              className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E] hover:bg-[#FFE4E6]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Rapid-Fire Lead Datasheet Entry Bar */}
      <form
        onSubmit={handleQuickAdd}
        className="studio-card-sm p-3.5 sm:p-4 bg-[#FFFDF7] space-y-3"
        noValidate
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#14121E]">
              <UserPlus className="w-3.5 h-3.5 text-[#7C3AED]" />
              Rapid Lead Entry
            </span>
            <button
              type="button"
              onClick={() => setPinBatchDefaults((v) => !v)}
              title="Keep Source, Generated By, Area, and Category locked for fast batch entry"
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-extrabold transition ${
                pinBatchDefaults
                  ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                  : 'border-[#14121E]/25 bg-white text-[#5B586B] hover:border-[#14121E]'
              }`}
            >
              <Lock className="w-2.5 h-2.5" />
              {pinBatchDefaults ? 'Batch Defaults Locked' : 'Clear After Add'}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {quickError && (
              <span role="alert" className="text-xs font-bold text-rose-600">
                {quickError}
              </span>
            )}
            <button
              type="button"
              onClick={() => setAreaFinderOpen(true)}
              title="Search free local leads from OpenStreetMap (up to 15 live searches/min)"
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border-2 border-[#14121E] bg-[#CCFBF1] px-2.5 py-1 text-[11px] font-extrabold text-[#0F766E] hover:bg-[#D7FF40] hover:text-[#14121E] transition"
            >
              <Radar className="w-3.5 h-3.5" />
              <span>Find Free Leads</span>
              <span className="rounded bg-[#0F766E] px-1 py-0.5 font-mono text-[9px] font-black text-white">
                15/min
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSmartPasteOpen(true)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95 transition"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              Smart Paste
            </button>
            <button
              type="button"
              onClick={() => setShowQuickVoice((v) => !v)}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border-2 border-[#14121E] px-2.5 py-1 text-[11px] font-extrabold transition ${
                showQuickVoice
                  ? 'bg-[#7C3AED] text-white'
                  : 'bg-[#EDE9FE] text-[#6D28D9] hover:bg-[#D7FF40] hover:text-[#14121E]'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              Voice Note
            </button>
            <button
              type="button"
              onClick={() => setShowExtraQuickFields((v) => !v)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:bg-[#F5F2EB] transition"
            >
              {showExtraQuickFields ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" /> Less
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" /> Full Details
                </>
              )}
            </button>
          </div>
        </div>

        {/* Instant Voice-to-Text Auto-Fill Bar */}
        <VoiceQuickLeadButton
          todayIso={todayIso}
          onAutoFill={handleVoiceAutoFill}
          onNotify={onNotify}
        />

        {/* Row 1: Core fast-entry cells with crisp micro-labels */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2">
          <div className="lg:col-span-3">
            <label htmlFor="quick-lead-name" className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-0.5">
              Business / Lead Name *
            </label>
            <input
              id="quick-lead-name"
              ref={quickNameInputRef}
              type="text"
              value={quickName}
              onChange={(e) => {
                setQuickName(e.target.value);
                if (quickError) setQuickError(null);
              }}
              placeholder="e.g., Roast Club Cafe"
              className="studio-input !py-1.5 min-h-[38px] text-xs font-bold"
            />
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="quick-lead-contact" className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-0.5">
              Contact Person
            </label>
            <input
              id="quick-lead-contact"
              type="text"
              value={quickContact}
              onChange={(e) => setQuickContact(e.target.value)}
              placeholder="Name"
              className="studio-input !py-1.5 min-h-[38px] text-xs"
            />
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="quick-lead-phone" className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-0.5">
              Phone / WhatsApp
            </label>
            <input
              id="quick-lead-phone"
              type="tel"
              value={quickPhone}
              onChange={(e) => setQuickPhone(e.target.value)}
              placeholder="+91 98..."
              className="studio-input !py-1.5 min-h-[38px] text-xs font-mono"
            />
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="quick-lead-area" className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-0.5">
              Area / City {pinBatchDefaults && quickArea ? '· Locked' : ''}
            </label>
            <input
              id="quick-lead-area"
              type="text"
              value={quickArea}
              onChange={(e) => setQuickArea(e.target.value)}
              placeholder="Bandra, Mumbai"
              className="studio-input !py-1.5 min-h-[38px] text-xs"
            />
          </div>
          <div className="lg:col-span-1">
            <label htmlFor="quick-lead-val" className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-0.5">
              Est. ({currency})
            </label>
            <input
              id="quick-lead-val"
              type="text"
              inputMode="numeric"
              value={quickValue}
              onChange={(e) => setQuickValue(e.target.value)}
              placeholder="35k"
              className="studio-input !py-1.5 min-h-[38px] text-xs font-mono"
            />
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="quick-lead-source" className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-0.5">
              Source {pinBatchDefaults ? '· Locked' : ''}
            </label>
            <select
              id="quick-lead-source"
              value={quickSource}
              onChange={(e) => setQuickSource(e.target.value as LeadContactSource)}
              className="studio-input !py-1.5 min-h-[38px] text-xs font-bold"
            >
              {ACTIVE_LEAD_SOURCES.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Live Duplicate Guard */}
        {duplicateQuickLead && (
          <div
            role="status"
            className="rounded-xl border-2 border-[#D97706] bg-[#FEF3C7] px-3 py-1.5 text-[11px] font-bold text-[#92400E] flex flex-wrap items-center justify-between gap-2"
          >
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Possible duplicate: <strong>{duplicateQuickLead.businessName}</strong>
              {duplicateQuickLead.phone ? ` (${duplicateQuickLead.phone})` : ''} · {duplicateQuickLead.status}
            </span>
            <button
              type="button"
              onClick={() => setSearch(duplicateQuickLead.businessName)}
              className="rounded-lg border border-[#92400E] bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#92400E] hover:bg-[#D7FF40] hover:text-[#14121E]"
            >
              Show Existing
            </button>
          </div>
        )}

        {/* Expandable Full Details Row (Email, Category, Website, Rep, Follow-Up, Pitch) */}
        {showExtraQuickFields && (
          <div className="rounded-xl border-2 border-dashed border-[#14121E]/20 bg-white/80 p-3 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2">
              <div className="lg:col-span-3">
                <label htmlFor="quick-lead-email" className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-0.5">
                  Email / Domain (auto-enrich)
                </label>
                <input
                  id="quick-lead-email"
                  type="text"
                  value={quickEmail}
                  onChange={(e) => setQuickEmail(e.target.value)}
                  placeholder="founder@brand.com"
                  className="studio-input !py-1.5 min-h-[38px] text-xs font-mono"
                />
              </div>
              <div className="lg:col-span-2">
                <label htmlFor="quick-lead-category" className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-0.5">
                  Category / Niche
                </label>
                <input
                  id="quick-lead-category"
                  type="text"
                  value={quickCategory}
                  onChange={(e) => setQuickCategory(e.target.value)}
                  placeholder="Cafe, D2C, Salon"
                  className="studio-input !py-1.5 min-h-[38px] text-xs"
                />
              </div>
              <div className="lg:col-span-2">
                <label htmlFor="quick-lead-website" className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-0.5">
                  Website / Instagram
                </label>
                <input
                  id="quick-lead-website"
                  type="text"
                  value={quickWebsite}
                  onChange={(e) => setQuickWebsite(e.target.value)}
                  placeholder="brand.in"
                  className="studio-input !py-1.5 min-h-[38px] text-xs font-mono"
                />
              </div>
              <div className="lg:col-span-2">
                <label htmlFor="quick-lead-genby" className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-0.5">
                  Generated By (Rep)
                </label>
                <input
                  id="quick-lead-genby"
                  type="text"
                  value={quickGeneratedBy}
                  list="lead-generators-datalist"
                  onChange={(e) => setQuickGeneratedBy(e.target.value)}
                  placeholder={currentUserName || 'Rep name'}
                  className="studio-input !py-1.5 min-h-[38px] text-xs"
                />
              </div>
              <div className="lg:col-span-3">
                <label htmlFor="quick-lead-followup" className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-0.5">
                  Next Follow-Up Date
                </label>
                <div className="flex items-center gap-1">
                  <input
                    id="quick-lead-followup"
                    type="date"
                    value={quickFollowUpDate}
                    onChange={(e) => setQuickFollowUpDate(e.target.value)}
                    className="studio-input !py-1.5 min-h-[38px] text-xs font-mono flex-1"
                  />
                  {[
                    { label: '0d', days: 0 },
                    { label: '+1d', days: 1 },
                    { label: '+3d', days: 3 },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setQuickFollowUpOffset(p.days)}
                      className="rounded-lg border border-[#14121E]/30 bg-[#F5F2EB] px-1.5 py-2 text-[10px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <label htmlFor="quick-lead-pitch" className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-0.5">
                Pitch Angle / Offer
              </label>
              <input
                id="quick-lead-pitch"
                type="text"
                value={quickPitchAngle}
                onChange={(e) => setQuickPitchAngle(e.target.value)}
                placeholder="e.g., 12 Reels + Meta Ads management for festive launch"
                className="studio-input !py-1.5 min-h-[38px] text-xs"
              />
            </div>
          </div>
        )}

        {/* Row 2: Notes + Action Split */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
          <div className="sm:col-span-7">
            <input
              type="text"
              value={quickNotes}
              onChange={(e) => setQuickNotes(expandSlashSnippet(e.target.value))}
              placeholder="Notes, UTM link, or /rate /upi /gst /portfolio /followup · Press Enter to save & keep typing"
              aria-label="New lead notes"
              className="studio-input !py-1.5 min-h-[40px] text-xs"
            />
          </div>
          <div className="sm:col-span-5 flex flex-wrap sm:flex-nowrap items-center gap-2">
            <button
              type="submit"
              disabled={addingQuick}
              className="flex-1 min-h-[40px] studio-btn-primary py-1.5 px-3 text-xs justify-center disabled:opacity-60 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {addingQuick ? 'Saving...' : 'Add & Next'}
            </button>
            <button
              type="button"
              disabled={addingQuick}
              onClick={() => void addQuickLeadRecord(true)}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E] shadow-[2px_2px_0_#14121E] hover:brightness-95 disabled:opacity-60 whitespace-nowrap"
              title="Save lead and immediately create a Sales Pipeline opportunity with all client details"
            >
              <ArrowRightCircle className="w-3.5 h-3.5" />
              Add → Pipeline
            </button>
          </div>
        </div>

        {(quickEnrichment?.isCorporate || quickUtmPreview) && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {quickEnrichment?.isCorporate && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[#14121E]/25 bg-[#EDE9FE] px-2 py-0.5 font-bold text-[#6D28D9]">
                <Sparkles className="w-3 h-3" />
                Enriched: {quickEnrichment.industryGuess} · {quickEnrichment.companySizeGuess}
              </span>
            )}
            {quickUtmPreview && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[#14121E]/25 bg-[#CCFBF1] px-2 py-0.5 font-mono font-bold text-[#0F766E]">
                UTM: {quickUtmPreview.source || '—'} / {quickUtmPreview.campaign || '—'}
              </span>
            )}
          </div>
        )}

        {showQuickVoice && (
          <VoiceCallNoteInput
            businessName={quickName.trim() || 'New Lead'}
            contactName={quickContact.trim()}
            currentText={quickNotes}
            compact
            onConverted={(res) => {
              setQuickNotes((prev) =>
                prev.trim() ? `${prev.trim()} ${res.summaryText}` : res.summaryText,
              );
              if (res.nextAction && !quickPitchAngle) {
                setQuickPitchAngle(res.nextAction);
              }
            }}
            onNotify={onNotify}
          />
        )}

        <SmartPasteLeadModal
          open={smartPasteOpen}
          ownerId={ownerId}
          currentUserName={currentUserName || 'Team'}
          todayIso={formatIsoDateLocal(new Date())}
          onClose={() => setSmartPasteOpen(false)}
          onCreateLead={onCreateLeadContact}
          onNotify={onNotify}
        />

        <AreaLeadFinderModal
          open={areaFinderOpen}
          ownerId={ownerId}
          currentUserName={currentUserName || 'Team'}
          todayIso={todayIso}
          existingLeads={leadContacts}
          onClose={() => setAreaFinderOpen(false)}
          onCreateLead={onCreateLeadContact}
          onBulkCreateLeads={onBulkCreateLeadContacts}
          onNotify={onNotify}
        />

        <datalist id="lead-generators-datalist">
          {stats.generators.map((g) => (
            <option key={g.name} value={g.name} />
          ))}
          {currentUserName && <option value={currentUserName} />}
        </datalist>
      </form>

      {/* Main Sheet Grid or Mobile Cards View */}
      {filteredLeads.length === 0 ? (
        <div className="studio-card p-10 text-center space-y-3">
          <div className="mx-auto w-12 h-12 rounded-2xl border-2 border-[#14121E] bg-[#CCFBF1] flex items-center justify-center">
            <FileSpreadsheet className="w-6 h-6 text-[#0F766E]" />
          </div>
          <div className="space-y-1">
            <p className="font-display text-base font-extrabold text-[#14121E]">
              {leadContacts.length === 0
                ? 'Your Lead Datasheet is ready'
                : 'No sheet rows match your current filters'}
            </p>
            <p className="text-xs text-[#58546B] max-w-md mx-auto">
              {leadContacts.length === 0
                ? 'Upload any document — CSV, Excel (.xlsx/.xls), PDF, Word (.docx), JSON, vCard, or text — or add a lead above for 1-click direct calling.'
                : 'Clear your search or filter selections to view all saved contacts.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              disabled={docParsing}
              onClick={() => universalUploadInputRef.current?.click()}
              className="studio-btn-primary px-5 py-2.5 text-xs disabled:opacity-60"
            >
              <Upload className="w-4 h-4" />
              {docParsing ? 'Reading Document...' : 'Upload Leads (CSV, PDF, XLSX & All Docs)'}
            </button>
            {leadContacts.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('all');
                  setSourceFilter('all');
                  setGeneratorFilter('all');
                  setClientFilter('all');
                }}
                className="studio-btn-outline px-4 py-2 text-xs"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>
      ) : viewMode === 'sheet' ? (
        <div className="space-y-2.5">
        {activeSelectedLeadIds.length > 0 && (
          <div
            role="region"
            aria-label="Bulk lead actions"
            className="rounded-2xl border-2 border-[#14121E] bg-[#14121E] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-[4px_4px_0_var(--studio-accent)]"
          >
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-[#D7FF40] px-2 py-0.5 font-mono text-xs font-extrabold text-[#14121E] tabular-nums">
                {activeSelectedLeadIds.length} selected
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedLeadIds([]);
                  setConfirmBulkLeadDelete(false);
                }}
                className="text-xs font-bold text-white/80 hover:text-white underline"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1">
                <select
                  aria-label="Bulk lead status"
                  value={bulkLeadStatus}
                  onChange={(e) => setBulkLeadStatus(e.target.value as LeadContactStatus)}
                  className="rounded-lg border border-white/25 bg-[#221E33] px-2 py-1 text-xs font-bold text-white outline-none"
                >
                  {LEAD_CONTACT_STATUSES.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={bulkLeadWorking}
                  onClick={() => void applyBulkLeadPatch({ status: bulkLeadStatus })}
                  className="rounded-lg border border-[#D7FF40] bg-[#D7FF40] px-2.5 py-1 text-xs font-extrabold text-[#14121E] hover:brightness-95 disabled:opacity-50"
                >
                  Status
                </button>
              </div>

              <div className="inline-flex items-center gap-1">
                <input
                  type="text"
                  list="lead-generators-datalist"
                  value={bulkLeadOwner}
                  onChange={(e) => setBulkLeadOwner(e.target.value)}
                  placeholder="Rep / Owner..."
                  aria-label="Bulk assign lead owner"
                  className="rounded-lg border border-white/25 bg-[#221E33] px-2 py-1 text-xs font-bold text-white placeholder:text-white/50 outline-none w-28"
                />
                <button
                  type="button"
                  disabled={bulkLeadWorking || !bulkLeadOwner.trim()}
                  onClick={() => void applyBulkLeadPatch({ generatedBy: bulkLeadOwner.trim() })}
                  className="rounded-lg border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-extrabold text-white hover:bg-white/20 disabled:opacity-50"
                >
                  Assign
                </button>
              </div>

              <div className="inline-flex items-center gap-1">
                <input
                  type="date"
                  value={bulkFollowUpDate}
                  onChange={(e) => setBulkFollowUpDate(e.target.value)}
                  aria-label="Bulk follow-up date"
                  className="rounded-lg border border-white/25 bg-[#221E33] px-2 py-1 text-xs font-bold text-white outline-none"
                />
                <button
                  type="button"
                  disabled={bulkLeadWorking || !bulkFollowUpDate}
                  onClick={() => void applyBulkLeadPatch({ followUpDate: bulkFollowUpDate })}
                  className="rounded-lg border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-extrabold text-white hover:bg-white/20 disabled:opacity-50"
                >
                  Follow-Up
                </button>
              </div>

              {canDelete && (
                <button
                  type="button"
                  disabled={bulkLeadWorking}
                  onClick={() => void handleBulkDeleteLeads()}
                  className="rounded-lg border border-[#FDA4AF]/60 bg-[#BE123C] px-2.5 py-1 text-xs font-extrabold text-white hover:bg-[#9F1239] disabled:opacity-50"
                >
                  {confirmBulkLeadDelete ? 'Confirm Delete?' : 'Delete'}
                </button>
              )}
            </div>
          </div>
        )}
        <div className="studio-card overflow-hidden">
          <div className="overflow-x-auto max-w-full">
            <table className="w-full min-w-[1780px] border-collapse text-left">
              <thead>
                {/* Spreadsheet Column Letter Row */}
                <tr className="bg-[#F5F2EB] border-b border-[#14121E]/20 text-[10px] font-mono font-bold text-[#58546B] text-center select-none">
                  <th className="w-12 min-w-[48px] max-w-[48px] py-1 border-r border-[#14121E]/20 bg-[#ECE7DC] sticky left-0 z-20">
                    #
                  </th>
                  <th className="py-1 border-r-2 border-[#14121E]/30 bg-[#F5F2EB] sticky left-12 z-20">
                    A
                  </th>
                  <th className="py-1 border-r border-[#14121E]/15">B</th>
                  <th className="py-1 border-r border-[#14121E]/15">C</th>
                  <th className="py-1 border-r border-[#14121E]/15">D</th>
                  <th className="py-1 border-r border-[#14121E]/15">E</th>
                  <th className="py-1 border-r border-[#14121E]/15">F</th>
                  <th className="py-1 border-r border-[#14121E]/15">G</th>
                  <th className="py-1 border-r border-[#14121E]/15">H</th>
                  <th className="py-1 border-r border-[#14121E]/15">I</th>
                  <th className="py-1 border-r border-[#14121E]/15">J</th>
                  <th className="py-1 border-r border-[#14121E]/15">K</th>
                  <th className="py-1 border-r border-[#14121E]/15">L</th>
                  <th className="py-1 border-r border-[#14121E]/15">M</th>
                  <th className="py-1 border-r border-[#14121E]/15">N</th>
                  <th className="py-1">Actions</th>
                </tr>
                {/* Column Header Titles */}
                <tr className="border-b-2 border-[#14121E] bg-[var(--studio-soft)] text-[11px] font-extrabold uppercase tracking-wider text-[#14121E]">
                  <th className="w-12 min-w-[48px] max-w-[48px] py-2 px-1 text-center border-r border-[#14121E]/25 bg-[#E6E0F8] sticky left-0 z-20">
                    <input
                      type="checkbox"
                      checked={allVisibleLeadsSelected}
                      onChange={() => {
                        setConfirmBulkLeadDelete(false);
                        setSelectedLeadIds((prev) => toggleAllVisibleIds(visibleLeadIds, prev));
                      }}
                      aria-label="Select all visible leads"
                      className="h-3.5 w-3.5 rounded border-[#14121E] accent-[#7C3AED] cursor-pointer"
                    />
                  </th>
                  <th className="py-2 px-2.5 border-r-2 border-[#14121E]/30 bg-[var(--studio-soft)] min-w-[235px] sticky left-12 z-20">
                    Business / Lead
                  </th>
                  {colVis.contact && (
                    <th className="py-2 px-2.5 border-r border-[#14121E]/20 min-w-[130px]">
                      Contact Person
                    </th>
                  )}
                  {colVis.phone && (
                    <th className="py-2 px-2.5 border-r border-[#14121E]/20 min-w-[235px]">
                      Phone &amp; 1-Click Call
                    </th>
                  )}
                  {colVis.generatedBy && (
                    <th className="py-2 px-2.5 border-r border-[#14121E]/20 min-w-[135px]">
                      Generated By
                    </th>
                  )}
                  {colVis.source && (
                    <th className="py-2 px-2.5 border-r border-[#14121E]/20 min-w-[145px]">
                      Source
                    </th>
                  )}
                  {colVis.status && (
                    <th className="py-2 px-2.5 border-r border-[#14121E]/20 min-w-[130px]">
                      Status
                    </th>
                  )}
                  {colVis.area && (
                    <th className="py-2 px-2.5 border-r border-[#14121E]/20 min-w-[125px]">
                      Area / City
                    </th>
                  )}
                  {colVis.followUp && (
                    <th className="py-2 px-2.5 border-r border-[#14121E]/20 min-w-[130px]">
                      Follow-Up
                    </th>
                  )}
                  {colVis.value && (
                    <th className="py-2 px-2.5 border-r border-[#14121E]/20 min-w-[105px] text-right">
                      Est. ({currency})
                    </th>
                  )}
                  <th className="py-2 px-2.5 border-r border-[#14121E]/20 min-w-[165px]">
                    Email
                  </th>
                  <th className="py-2 px-2.5 border-r border-[#14121E]/20 min-w-[140px]">
                    Website / Social
                  </th>
                  <th className="py-2 px-2.5 border-r border-[#14121E]/20 min-w-[220px]">
                    About Brand / Company
                  </th>
                  <th className="py-2 px-2.5 border-r border-[#14121E]/20 min-w-[220px]">
                    What to Pitch
                  </th>
                  {colVis.notes && (
                    <th className="py-2 px-2.5 border-r border-[#14121E]/20 min-w-[180px]">
                      Notes
                    </th>
                  )}
                  <th className="py-2 px-2.5 text-center min-w-[110px]">
                    Pipeline
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#14121E]/15 bg-white">
                {filteredLeads.map((lead, idx) => {
                  const waDigits = normalizeLeadWhatsappDigits(lead.phone);
                  const telHref = buildSafeTelHref(lead.phone);
                  const safeWeb = isSafeHttpUrl(lead.website) ? lead.website : '';
                  const isDue =
                    Boolean(lead.followUpDate) &&
                    lead.followUpDate <= todayIso &&
                    lead.status !== 'converted' &&
                    lead.status !== 'not_interested';
                  const alreadyInPipeline =
                    lead.status === 'converted' ||
                    existingDealCompanies.has(lead.businessName.trim().toLowerCase());
                  const leadScore = scoringEnabled ? scoreLeadContact(lead) : null;

                  return (
                    <tr
                      key={lead.id}
                      className={`group transition-colors ${
                        activeSelectedLeadIds.includes(lead.id)
                          ? 'bg-[#EDE9FE]/55'
                          : 'hover:bg-[#FAF8F2]'
                      }`}
                    >
                      {/* Row # + Select */}
                      <td className="w-12 min-w-[48px] max-w-[48px] border-r border-[#14121E]/20 bg-[#F5F2EB] text-center font-mono text-[10px] font-bold text-[#58546B] sticky left-0 z-10 py-1">
                        <div className="flex flex-col items-center justify-center gap-0.5">
                          <input
                            type="checkbox"
                            checked={activeSelectedLeadIds.includes(lead.id)}
                            onChange={() => toggleLeadSelection(lead.id)}
                            aria-label={`Select lead ${lead.businessName}`}
                            className="h-3.5 w-3.5 rounded border-[#14121E] accent-[#7C3AED] cursor-pointer"
                          />
                          <span>{idx + 1}</span>
                        </div>
                      </td>

                      {/* A: Business Name (Frozen Column) + Smart Score Badge */}
                      <td className="border-r-2 border-[#14121E]/30 bg-white group-hover:bg-[#FAF8F2] p-0 sticky left-12 z-10">
                        <div className="flex items-center gap-1 pr-1.5">
                          <SheetCellInput
                            value={lead.businessName}
                            required
                            maxLength={140}
                            ariaLabel={`Business name row ${idx + 1}`}
                            onCommit={(val) => commitField(lead, 'businessName', val)}
                            className="font-bold"
                          />
                          {leadScore && (
                            <span
                              title={`Lead Score: ${leadScore.score}/100 (${leadScore.reasons.join(', ') || 'Baseline'})`}
                              className={`shrink-0 rounded-md border border-[#14121E] px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                                leadScore.tier === 'hot'
                                  ? 'bg-[#FEE2E2] text-[#B91C1C]'
                                  : leadScore.tier === 'warm'
                                    ? 'bg-[#FEF3C7] text-[#92400E]'
                                    : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {leadScore.tier} {leadScore.score}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* B: Contact Person */}
                      {colVis.contact && (
                      <td className="border-r border-[#14121E]/15 p-0">
                        <SheetCellInput
                          value={lead.contactPerson}
                          maxLength={100}
                          placeholder="Add contact"
                          ariaLabel={`Contact person for ${lead.businessName}`}
                          onCommit={(val) => commitField(lead, 'contactPerson', val)}
                        />
                      </td>
                      )}

                      {/* C: Phone + Prominent 1-Click Call / WhatsApp / Copy */}
                      {colVis.phone && (
                      <td className="border-r border-[#14121E]/15 p-0">
                        <div className="flex items-center gap-1 pr-1.5">
                          <SheetCellInput
                            value={lead.phone}
                            maxLength={40}
                            placeholder="+91..."
                            ariaLabel={`Phone for ${lead.businessName}`}
                            onCommit={(val) => commitField(lead, 'phone', val)}
                            className="font-mono font-semibold"
                          />
                          {lead.phone.trim() && (
                            <div className="flex items-center gap-1 shrink-0">
                              {telHref && (
                                <a
                                  href={telHref}
                                  onClick={() => handleDialClick(lead)}
                                  title={`Call ${lead.businessName} now`}
                                  aria-label={`Call ${lead.businessName}`}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-[#16A34A] px-2 py-1 text-[10px] font-extrabold text-white hover:brightness-105 transition whitespace-nowrap"
                                >
                                  <PhoneCall className="w-3 h-3" />
                                  Call
                                </a>
                              )}
                              {waDigits && (
                                <a
                                  href={`https://wa.me/${waDigits}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={`WhatsApp ${lead.businessName}`}
                                  aria-label={`WhatsApp ${lead.businessName}`}
                                  className="rounded border border-[#14121E]/40 bg-[#22C55E] p-1 text-white hover:brightness-95 transition"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => handleCopyPhone(lead)}
                                title="Copy phone"
                                aria-label={`Copy phone for ${lead.businessName}`}
                                className="rounded border border-[#14121E]/40 bg-white p-1 text-[#14121E] hover:bg-[#F5F2EB] transition"
                              >
                                {copiedId === lead.id ? (
                                  <Check className="w-3 h-3 text-[#0F766E]" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                      )}

                      {/* D: Generated By */}
                      {colVis.generatedBy && (
                      <td className="border-r border-[#14121E]/15 p-0">
                        <SheetCellInput
                          value={lead.generatedBy}
                          maxLength={100}
                          listId="lead-generators-datalist"
                          placeholder="Referrer / Rep"
                          ariaLabel={`Generated by for ${lead.businessName}`}
                          onCommit={(val) => commitField(lead, 'generatedBy', val)}
                          className="font-semibold text-[#6D28D9]"
                        />
                      </td>
                      )}

                      {/* E: Source */}
                      {colVis.source && (
                      <td className="border-r border-[#14121E]/15 px-1.5 py-1">
                        <select
                          aria-label={`Source for ${lead.businessName}`}
                          value={lead.source}
                          onChange={(e) => {
                            const nextSrc = e.target.value as LeadContactSource;
                            if (nextSrc !== lead.source) {
                              void onUpdateLeadContact(lead.id, { source: nextSrc });
                            }
                          }}
                          className="w-full rounded border border-[#14121E]/25 bg-white px-1.5 py-1 text-[11px] font-bold text-[#14121E] focus:border-[#7C3AED] outline-none"
                        >
                          {LEAD_CONTACT_SOURCES.map((src) => (
                            <option key={src} value={src}>
                              {src}
                            </option>
                          ))}
                        </select>
                      </td>
                      )}

                      {/* F: Status */}
                      {colVis.status && (
                      <td className="border-r border-[#14121E]/15 px-1.5 py-1">
                        <select
                          aria-label={`Status for ${lead.businessName}`}
                          value={lead.status}
                          onChange={(e) => {
                            const nextSt = e.target.value as LeadContactStatus;
                            if (nextSt !== lead.status) {
                              void onUpdateLeadContact(lead.id, { status: nextSt });
                            }
                          }}
                          className={`w-full rounded border border-[#14121E] px-1.5 py-1 text-[11px] font-extrabold outline-none ${STATUS_STYLE[lead.status]}`}
                        >
                          {LEAD_CONTACT_STATUSES.map((st) => (
                            <option key={st.value} value={st.value}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      )}

                      {/* G: Area / City */}
                      {colVis.area && (
                      <td className="border-r border-[#14121E]/15 p-0">
                        <SheetCellInput
                          value={lead.area}
                          maxLength={140}
                          placeholder="City / Locality"
                          ariaLabel={`Area for ${lead.businessName}`}
                          onCommit={(val) => commitField(lead, 'area', val)}
                        />
                      </td>
                      )}

                      {/* H: Follow-Up Date */}
                      {colVis.followUp && (
                      <td
                        className={`border-r border-[#14121E]/15 p-0 ${
                          isDue ? 'bg-[#FEF3C7]' : ''
                        }`}
                      >
                        <SheetCellInput
                          type="date"
                          value={lead.followUpDate}
                          ariaLabel={`Follow-up date for ${lead.businessName}`}
                          onCommit={(val) => commitField(lead, 'followUpDate', val)}
                          className={`font-mono text-[11px] ${
                            isDue ? 'font-extrabold text-[#B45309]' : ''
                          }`}
                        />
                      </td>
                      )}

                      {/* I: Estimated Value */}
                      {colVis.value && (
                      <td className="border-r border-[#14121E]/15 p-0">
                        <SheetCellInput
                          type="number"
                          value={lead.estimatedValue > 0 ? String(lead.estimatedValue) : ''}
                          placeholder="0"
                          ariaLabel={`Estimated value for ${lead.businessName}`}
                          onCommit={(val) => commitField(lead, 'estimatedValue', val)}
                          className="text-right font-mono font-bold tabular-nums"
                        />
                      </td>
                      )}

                      {/* J: Email */}
                      <td className="border-r border-[#14121E]/15 p-0">
                        <div className="flex items-center pr-1">
                          <SheetCellInput
                            type="email"
                            value={lead.email}
                            maxLength={160}
                            placeholder="email@domain.com"
                            ariaLabel={`Email for ${lead.businessName}`}
                            onCommit={(val) => commitField(lead, 'email', val)}
                          />
                          {lead.email.trim() && (
                            <a
                              href={`mailto:${lead.email.trim()}`}
                              title={`Email ${lead.businessName}`}
                              aria-label={`Email ${lead.businessName}`}
                              className="rounded border border-[#14121E]/30 bg-white p-1 text-[#58546B] hover:text-[#14121E] shrink-0"
                            >
                              <Mail className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </td>

                      {/* K: Website / Social */}
                      <td className="border-r border-[#14121E]/15 p-0">
                        <div className="flex items-center pr-1">
                          <SheetCellInput
                            value={lead.website}
                            maxLength={300}
                            placeholder="https://..."
                            ariaLabel={`Website for ${lead.businessName}`}
                            onCommit={(val) => commitField(lead, 'website', val)}
                          />
                          {safeWeb && (
                            <a
                              href={safeWeb}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Open website for ${lead.businessName}`}
                              aria-label={`Open website for ${lead.businessName}`}
                              className="rounded border border-[#14121E]/30 bg-white p-1 text-[#7C3AED] hover:bg-[#EDE9FE] shrink-0"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </td>

                      {/* L: About Company / Brand */}
                      <td className="border-r border-[#14121E]/15 p-0">
                        <SheetCellInput
                          value={lead.companyAbout ?? ''}
                          maxLength={600}
                          placeholder="What the brand does..."
                          ariaLabel={`About brand for ${lead.businessName}`}
                          onCommit={(val) => commitField(lead, 'companyAbout', val)}
                        />
                      </td>

                      {/* M: What to Pitch */}
                      <td className="border-r border-[#14121E]/15 p-0 bg-[#FEFCE8]/40">
                        <SheetCellInput
                          value={lead.pitchAngle ?? ''}
                          maxLength={600}
                          placeholder="Pitch angle / offer..."
                          ariaLabel={`What to pitch ${lead.businessName}`}
                          onCommit={(val) => commitField(lead, 'pitchAngle', val)}
                          className="font-semibold text-[#6D28D9]"
                        />
                      </td>

                      {/* N: Notes */}
                      {colVis.notes && (
                      <td className="border-r border-[#14121E]/15 p-0">
                        <SheetCellInput
                          value={lead.notes}
                          maxLength={1000}
                          placeholder="Add notes..."
                          ariaLabel={`Notes for ${lead.businessName}`}
                          onCommit={(val) => commitField(lead, 'notes', val)}
                        />
                      </td>
                      )}

                      {/* Actions */}
                      <td className="px-2 py-1 text-center">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenCallScriptModal(lead)}
                            title={`Generate 1-click Hinglish/English call script & WhatsApp intro for ${lead.businessName}`}
                            aria-label={`AI call script for ${lead.businessName}`}
                            className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-[#EDE9FE] px-2 py-1 text-[11px] font-extrabold text-[#4C1D95] hover:brightness-95 transition"
                          >
                            <Wand2 className="w-3 h-3" />
                            <span>Script</span>
                          </button>
                          {onScheduleFollowUp && (
                            <button
                              type="button"
                              onClick={() =>
                                onScheduleFollowUp({
                                  leadId: lead.id,
                                  businessName: lead.businessName,
                                  contactName: lead.contactPerson,
                                  phone: lead.phone,
                                  clientRemarks: lead.notes,
                                })
                              }
                              title={`Schedule timed follow-up reminder for ${lead.businessName}`}
                              aria-label={`Schedule follow-up for ${lead.businessName}`}
                              className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-[#FEF08A] px-2 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95 transition"
                            >
                              <BellRing className="w-3 h-3" />
                              <span>Remind</span>
                            </button>
                          )}
                          <select
                            aria-label={`Log call outcome for ${lead.businessName}`}
                            value=""
                            onChange={(e) => {
                              const val = e.target.value as CallOutcomeId;
                              if (val) void handleLogCallOutcome(lead, val);
                            }}
                            className="rounded-md border border-[#14121E] bg-white px-1.5 py-1 text-[10px] font-bold text-[#14121E]"
                          >
                            <option value="">Outcome</option>
                            {CALL_OUTCOME_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.shortLabel}
                              </option>
                            ))}
                          </select>
                          {onConvertLeadToClientBundle && lead.status !== 'converted' && (
                            <button
                              type="button"
                              disabled={convertingClientId === lead.id}
                              onClick={() => void handleConvertToClient(lead)}
                              title={`Convert ${lead.businessName} into Client + Won Deal + 3 kickoff tasks`}
                              aria-label={`Convert ${lead.businessName} to client`}
                              className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-[#D7FF40] px-2 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95 transition disabled:opacity-50"
                            >
                              <UserCheck className="w-3 h-3" />
                              <span>{convertingClientId === lead.id ? '...' : 'Client'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={alreadyInPipeline || promotingId === lead.id}
                            onClick={() => void handlePromoteToPipeline(lead)}
                            title={
                              alreadyInPipeline
                                ? 'Already in Sales Pipeline'
                                : 'Send to Sales Pipeline'
                            }
                            aria-label={`Send ${lead.businessName} to pipeline`}
                            className={`inline-flex items-center gap-1 rounded-md border border-[#14121E] px-2 py-1 text-[11px] font-extrabold transition ${
                              alreadyInPipeline
                                ? 'bg-[#CCFBF1] text-[#0F766E] cursor-default'
                                : 'bg-[#14121E] text-[#D7FF40] hover:brightness-110'
                            }`}
                          >
                            {alreadyInPipeline ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <ArrowRightCircle className="w-3 h-3" />
                            )}
                            <span>{alreadyInPipeline ? 'Sent' : 'Deal'}</span>
                          </button>
                          <ConfirmDeleteButton
                            ariaLabel={`Delete lead ${lead.businessName}`}
                            onConfirm={() => onDeleteLeadContact(lead.id)}
                            size="xs"
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="border-t-2 border-[#14121E] bg-[#F5F2EB] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-[#58546B]">
            <span>
              Showing {filteredLeads.length} of {leadContacts.length} contact rows · Edits save automatically when you leave a cell
            </span>
            <span className="font-mono text-[#14121E]">
              Filtered Value:{' '}
              {formatCurrency(
                filteredLeads
                  .filter((l) => l.status !== 'not_interested')
                  .reduce((sum, l) => sum + (l.estimatedValue || 0), 0),
                currency,
              )}
            </span>
          </div>
        </div>
        </div>
      ) : (
        /* Mobile-First Cards View */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredLeads.map((lead, idx) => {
            const waDigits = normalizeLeadWhatsappDigits(lead.phone);
            const telHref = buildSafeTelHref(lead.phone);
            const alreadyInPipeline =
              lead.status === 'converted' ||
              existingDealCompanies.has(lead.businessName.trim().toLowerCase());
            const leadScore = scoringEnabled ? scoreLeadContact(lead) : null;
            return (
              <article
                key={lead.id}
                className="studio-card-sm p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-[#58546B]">
                          ROW #{idx + 1} · {lead.source}
                        </span>
                        {leadScore && (
                          <span
                            title={`Lead Score: ${leadScore.score}/100 (${leadScore.reasons.join(', ') || 'Baseline'})`}
                            className={`rounded-md border border-[#14121E] px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                              leadScore.tier === 'hot'
                                ? 'bg-[#FEE2E2] text-[#B91C1C]'
                                : leadScore.tier === 'warm'
                                  ? 'bg-[#FEF3C7] text-[#92400E]'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {leadScore.tier} {leadScore.score}
                          </span>
                        )}
                      </div>
                      <h3 className="font-display text-base font-extrabold text-[#14121E] break-words">
                        {lead.businessName}
                      </h3>
                      <p className="text-xs text-[#58546B]">
                        {[lead.contactPerson, lead.area].filter(Boolean).join(' · ') || 'No contact person yet'}
                      </p>
                    </div>
                    <select
                      aria-label={`Card status for ${lead.businessName}`}
                      value={lead.status}
                      onChange={(e) =>
                        void onUpdateLeadContact(lead.id, {
                          status: e.target.value as LeadContactStatus,
                        })
                      }
                      className={`rounded-lg border-2 border-[#14121E] px-2 py-1 text-[11px] font-extrabold shrink-0 ${STATUS_STYLE[lead.status]}`}
                    >
                      {LEAD_CONTACT_STATUSES.map((st) => (
                        <option key={st.value} value={st.value}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                    {lead.generatedBy && (
                      <span className="rounded border border-[#14121E] bg-[#EDE9FE] text-[#6D28D9] px-2 py-0.5">
                        By: {lead.generatedBy}
                      </span>
                    )}
                    {lead.estimatedValue > 0 && (
                      <span className="rounded border border-[#14121E] bg-[#D7FF40] text-[#14121E] font-mono px-2 py-0.5">
                        {formatCurrency(lead.estimatedValue, currency)}
                      </span>
                    )}
                    {lead.followUpDate && (
                      <span className="rounded border border-[#14121E] bg-[#FEF9C3] text-[#854D0E] font-mono px-2 py-0.5">
                        Follow-up: {lead.followUpDate}
                      </span>
                    )}
                  </div>

                  {lead.phone && (
                    <div className="rounded-xl border-2 border-[#14121E] bg-[#F0FDF4] px-3 py-2 flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-extrabold text-[#14121E] truncate">
                        {lead.phone}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {telHref && (
                          <a
                            href={telHref}
                            onClick={() => handleDialClick(lead)}
                            aria-label={`Call ${lead.businessName}`}
                            className="rounded-md border border-[#14121E] bg-[#16A34A] px-2.5 py-1 text-[11px] font-extrabold text-white inline-flex items-center gap-1"
                          >
                            <PhoneCall className="w-3 h-3" />
                            Call Now
                          </a>
                        )}
                        {waDigits && (
                          <a
                            href={
                              buildTemplatedWhatsAppUrl(lead.phone, waTemplate, {
                                contactName: lead.contactPerson,
                                businessName: lead.businessName,
                                agencyName: agencyName || 'Desi Muchads',
                                senderName: currentUserName || 'Team',
                                nextDate: lead.followUpDate || undefined,
                              }) ?? `https://wa.me/${waDigits}`
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`WhatsApp ${lead.businessName}`}
                            className="rounded-md border border-[#14121E] bg-[#22C55E] px-2 py-1 text-[11px] font-extrabold text-white inline-flex items-center gap-1"
                          >
                            <MessageCircle className="w-3 h-3" />
                            WA
                          </a>
                        )}
                      </div>
                    </div>
                  )}

                  {(lead.companyAbout || lead.pitchAngle || lead.notes) && (
                    <div className="space-y-1.5 text-xs">
                      {lead.companyAbout && (
                        <div className="rounded-lg border border-[#14121E]/15 bg-[#F5F2EB] px-2.5 py-1.5 text-[#14121E]">
                          <span className="font-extrabold uppercase text-[10px] text-[#58546B] block">
                            About Brand
                          </span>
                          {lead.companyAbout}
                        </div>
                      )}
                      {lead.pitchAngle && (
                        <div className="rounded-lg border border-[#7C3AED]/30 bg-[#EDE9FE]/60 px-2.5 py-1.5 text-[#14121E]">
                          <span className="font-extrabold uppercase text-[10px] text-[#6D28D9] block">
                            What to Pitch
                          </span>
                          {lead.pitchAngle}
                        </div>
                      )}
                      {lead.notes && (
                        <p className="text-[#58546B] leading-relaxed">{lead.notes}</p>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t-2 border-dashed border-[#14121E]/15">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleOpenCallScriptModal(lead)}
                      className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#EDE9FE] px-2.5 py-1.5 text-xs font-extrabold text-[#4C1D95]"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      AI Script
                    </button>
                    <select
                      aria-label={`Log call outcome for ${lead.businessName}`}
                      value=""
                      onChange={(e) => {
                        const val = e.target.value as CallOutcomeId;
                        if (val) void handleLogCallOutcome(lead, val);
                      }}
                      className="rounded-lg border-2 border-[#14121E] bg-white px-2 py-1.5 text-xs font-extrabold text-[#14121E]"
                    >
                      <option value="">Log Outcome…</option>
                      {CALL_OUTCOME_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {onScheduleFollowUp && (
                      <button
                        type="button"
                        onClick={() =>
                          onScheduleFollowUp({
                            leadId: lead.id,
                            businessName: lead.businessName,
                            contactName: lead.contactPerson,
                            phone: lead.phone,
                            clientRemarks: lead.notes,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#FEF08A] px-2.5 py-1.5 text-xs font-extrabold text-[#14121E]"
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        Remind
                      </button>
                    )}
                    {onConvertLeadToClientBundle && lead.status !== 'converted' && (
                      <button
                        type="button"
                        disabled={convertingClientId === lead.id}
                        onClick={() => void handleConvertToClient(lead)}
                        className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-1.5 text-xs font-extrabold text-[#14121E] disabled:opacity-50"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        {convertingClientId === lead.id ? 'Converting...' : 'To Client'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={alreadyInPipeline || promotingId === lead.id}
                      onClick={() => void handlePromoteToPipeline(lead)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border-2 border-[#14121E] px-3 py-1.5 text-xs font-extrabold transition ${
                        alreadyInPipeline
                          ? 'bg-[#CCFBF1] text-[#0F766E] cursor-default'
                          : 'bg-[#14121E] text-[#D7FF40]'
                      }`}
                    >
                      {alreadyInPipeline ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          In Pipeline
                        </>
                      ) : (
                        <>
                          <ArrowRightCircle className="w-3.5 h-3.5" />
                          Send to Pipeline
                        </>
                      )}
                    </button>
                  </div>
                  <ConfirmDeleteButton
                    ariaLabel={`Delete lead ${lead.businessName}`}
                    onConfirm={() => onDeleteLeadContact(lead.id)}
                    size="xs"
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}

      {hasMore && onLoadMore && (
        <div className="studio-card-sm px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-[#FFFDF8]">
          <span className="text-xs font-bold text-[#5B586B]">
            Showing up to {leadContacts.length} latest leads (quota-safe pagination active)
          </span>
          <button
            type="button"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="studio-btn-primary px-4 py-1.5 text-xs disabled:opacity-60"
          >
            {loadingMore ? 'Loading more...' : 'Load More (+100)'}
          </button>
        </div>
      )}

      {/* Universal Document Upload & Review Modal */}
      <Modal
        open={importOpen}
        title="Upload Lead Document or Paste Rows"
        subtitle="Supports CSV, Excel (.xlsx/.xls/.ods), PDF, Word (.docx/.doc), JSON, vCard (.vcf), HTML/XML, RTF, and text files. Duplicates are auto-detected and leads can be Round-Robin assigned."
        onClose={() => {
          setImportOpen(false);
          setDocImportState(null);
        }}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="import-default-generator"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E] mb-1"
              >
                Default Generated By (Leave Blank for Round-Robin)
              </label>
              <input
                id="import-default-generator"
                type="text"
                value={importDefaultGenerator}
                onChange={(e) => setImportDefaultGenerator(e.target.value)}
                placeholder="Blank = Round-Robin auto-assign"
                className="studio-input w-full !py-2 text-xs"
              />
            </div>
            <div>
              <label
                htmlFor="import-default-source"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E] mb-1"
              >
                Default Source (if not in sheet)
              </label>
              <select
                id="import-default-source"
                value={importDefaultSource}
                onChange={(e) => setImportDefaultSource(e.target.value as LeadContactSource)}
                className="studio-input w-full !py-2 text-xs font-bold"
              >
                {ACTIVE_LEAD_SOURCES.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="import-paste-area"
                className="text-[11px] font-extrabold uppercase tracking-wider text-[#14121E]"
              >
                {docImportState
                  ? `Extracted Content from ${docImportState.fileName}`
                  : 'Upload Any Lead File or Paste Rows'}
              </label>
              <button
                type="button"
                disabled={docParsing}
                onClick={() => universalUploadInputRef.current?.click()}
                className="studio-btn-primary px-3 py-1.5 text-[11px] disabled:opacity-60"
              >
                <Upload className="w-3 h-3" />
                {docParsing ? 'Reading...' : 'Choose Any File (CSV, PDF, XLSX, DOCX...)'}
              </button>
            </div>
            <textarea
              id="import-paste-area"
              rows={5}
              value={importText}
              onChange={(e) => {
                setDocImportState(null);
                setImportText(e.target.value);
              }}
              placeholder={
                'Business Name\tContact Person\tPhone\tArea\tGenerated By\tEst Value\nChai Tapri\tRohan\t9820112233\tBandra West\tAarav Partner\t35000'
              }
              className="studio-input w-full font-mono text-xs leading-relaxed"
            />
          </div>

          {parsedImport && (
            <div className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#14121E]">
                <span className="inline-flex items-center gap-1.5">
                  {docImportState?.aiUsed && (
                    <Sparkles className="w-3.5 h-3.5 text-[#7C3AED]" />
                  )}
                  Source:{' '}
                  <span className="font-mono text-[#0D9488]">{parsedImport.sourceLabel}</span>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded border border-[#14121E] bg-[#D7FF40] px-2 py-0.5 font-mono text-[11px] font-extrabold">
                    {automatedImportPreview?.uniqueLeads.length ?? parsedImport.leads.length} ready
                  </span>
                  {(automatedImportPreview?.duplicateCount ?? 0) > 0 && (
                    <span className="rounded border border-[#14121E] bg-[#FFE4E6] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#9F1239]">
                      {automatedImportPreview?.duplicateCount} duplicate
                      {automatedImportPreview?.duplicateCount === 1 ? '' : 's'} skipped
                    </span>
                  )}
                  {(automatedImportPreview?.assignedCount ?? 0) > 0 && (
                    <span className="rounded border border-[#14121E] bg-[#EDE9FE] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#6D28D9]">
                      {automatedImportPreview?.assignedCount} Round-Robin assigned
                    </span>
                  )}
                </div>
              </div>

              {docImportState?.aiSummary && (
                <p className="rounded-lg border border-[#7C3AED]/30 bg-[#EDE9FE]/70 px-2.5 py-1.5 text-[11px] font-bold text-[#4C1D95]">
                  Document Analysis: {docImportState.aiSummary}
                </p>
              )}

              {parsedImport.warning && (
                <p className="rounded-lg border border-[#D97706] bg-[#FEF3C7] px-2.5 py-1.5 text-[11px] font-bold text-[#92400E]">
                  {parsedImport.warning}
                </p>
              )}

              {(automatedImportPreview?.uniqueLeads.length ?? 0) > 0 && (
                <div className="overflow-x-auto rounded-lg border border-[#14121E]/25 bg-white">
                  <table className="w-full text-left text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-[var(--studio-soft)] border-b border-[#14121E]/20 font-extrabold text-[#14121E]">
                        <th className="py-1.5 px-2">Business</th>
                        <th className="py-1.5 px-2">Phone</th>
                        <th className="py-1.5 px-2">Email</th>
                        <th className="py-1.5 px-2">Area</th>
                        <th className="py-1.5 px-2">About &amp; Pitch</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#14121E]/10">
                      {(automatedImportPreview?.uniqueLeads ?? []).slice(0, 8).map((row) => (
                        <tr key={row.id}>
                          <td className="py-1.5 px-2 font-bold text-[#14121E]">
                            {row.businessName}
                            {row.contactPerson && (
                              <span className="block text-[10px] font-medium text-[#58546B]">
                                {row.contactPerson}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2 font-mono">{row.phone || '—'}</td>
                          <td className="py-1.5 px-2 font-mono">{row.email || '—'}</td>
                          <td className="py-1.5 px-2 text-[#58546B]">{row.area || '—'}</td>
                          <td className="py-1.5 px-2 text-[#58546B] max-w-[260px]">
                            {row.companyAbout && (
                              <span className="block truncate" title={row.companyAbout}>
                                {row.companyAbout}
                              </span>
                            )}
                            {row.pitchAngle && (
                              <span className="block truncate font-semibold text-[#6D28D9]" title={row.pitchAngle}>
                                Pitch: {row.pitchAngle}
                              </span>
                            )}
                            {!row.companyAbout && !row.pitchAngle && '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {(automatedImportPreview?.uniqueLeads.length ?? 0) > 8 && (
                    <p className="px-2 py-1 text-[10px] font-bold text-[#58546B] bg-[#FAF8F2]">
                      + {(automatedImportPreview?.uniqueLeads.length ?? 0) - 8} more unique rows ready to import
                    </p>
                  )}
                </div>
              )}

              {parsedImport.truncatedCount > 0 && (
                <p className="text-[11px] font-bold text-amber-800">
                  Only the first {LEAD_SHEET_MAX_IMPORT_ROWS} rows will be imported in one batch ({parsedImport.truncatedCount} extra rows skipped).
                </p>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setImportOpen(false);
                setDocImportState(null);
              }}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={(automatedImportPreview?.uniqueLeads.length ?? 0) === 0 || importing}
              onClick={() => void handleConfirmImport()}
              className="studio-btn-primary px-4 py-2 text-xs disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              {importing
                ? 'Importing...'
                : `Import ${automatedImportPreview?.uniqueLeads.length ?? 0} Leads to Sheet`}
            </button>
          </div>
        </div>
      </Modal>

      {/* Gemini AI Lead Scoring Review & Apply Modal */}
      <Modal
        open={aiScoreModalOpen}
        title="AI Lead Fit & Conversion Scoring"
        subtitle="Gemini evaluates budget fit, service needs, and urgency across your top 15 active leads."
        onClose={() => setAiScoreModalOpen(false)}
      >
        <div className="space-y-4">
          {aiScoringLoading && (
            <div className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-6 text-center space-y-2">
              <Sparkles className="w-6 h-6 text-[#6D28D9] mx-auto animate-pulse" />
              <div className="text-xs font-extrabold text-[#14121E]">
                Scoring leads &amp; generating tailored pitch angles...
              </div>
            </div>
          )}

          {aiScoreError && (
            <div
              role="alert"
              className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] p-3 text-xs font-bold text-[#9F1239] flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{aiScoreError}</span>
            </div>
          )}

          {!aiScoringLoading && aiScoreResults.length > 0 && (
            <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
              {aiScoreResults.map((item) => {
                const lead = leadContacts.find((l) => l.id === item.leadId);
                return (
                  <div
                    key={item.leadId}
                    className="rounded-xl border-2 border-[#14121E] bg-white p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-sm font-extrabold text-[#14121E]">
                        {lead?.businessName || item.leadId}
                      </span>
                      <span
                        className={`rounded-md border border-[#14121E] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                          item.tier === 'hot'
                            ? 'bg-[#FEE2E2] text-[#B91C1C]'
                            : item.tier === 'warm'
                              ? 'bg-[#FEF3C7] text-[#92400E]'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {item.tier} · {item.score}/100
                      </span>
                    </div>
                    <p className="text-xs text-[#58546B]">{item.urgencyReason}</p>
                    {item.recommendedPitch && (
                      <div className="rounded-lg border border-[#7C3AED]/30 bg-[#EDE9FE]/60 px-2.5 py-1.5 text-xs font-semibold text-[#4C1D95]">
                        Pitch: {item.recommendedPitch}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAiScoreModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Close
            </button>
            <button
              type="button"
              disabled={aiScoringLoading || applyingAiScores || aiScoreResults.length === 0}
              onClick={() => void handleApplyAiScores()}
              className="studio-btn-primary px-4 py-2 text-xs disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {applyingAiScores
                ? 'Applying to Sheet...'
                : `Apply AI Pitch Angles (${aiScoreResults.length})`}
            </button>
          </div>
        </div>
      </Modal>

      {/* 1-Click AI Call Script & WhatsApp Modal */}
      <Modal
        open={Boolean(scriptLead)}
        title={scriptLead ? `AI Call Script · ${scriptLead.businessName}` : 'AI Call Script'}
        subtitle={
          scriptLead
            ? `${scriptLead.contactPerson || 'Founder / Team'}${scriptLead.area ? ` · ${scriptLead.area}` : ''}`
            : ''
        }
        onClose={() => setScriptLead(null)}
      >
        {scriptLead && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {CALL_SCRIPT_TONES.map((toneOpt) => (
                  <button
                    key={toneOpt}
                    type="button"
                    disabled={scriptLoading}
                    onClick={() => {
                      setScriptTone(toneOpt);
                      void fetchCallScriptForLead(scriptLead, toneOpt);
                    }}
                    className={`rounded-lg border-2 border-[#14121E] px-2.5 py-1 text-xs font-extrabold transition ${
                      scriptTone === toneOpt
                        ? 'bg-[#14121E] text-[#D7FF40]'
                        : 'bg-white text-[#14121E] hover:bg-[#F5F2EB]'
                    }`}
                  >
                    {toneOpt}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={scriptLoading}
                onClick={() => void fetchCallScriptForLead(scriptLead, scriptTone)}
                className="studio-btn-outline px-3 py-1 text-xs disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scriptLoading ? 'animate-spin' : ''}`} />
                Regenerate
              </button>
            </div>

            {scriptLoading && (
              <div className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-6 text-center space-y-2">
                <Wand2 className="w-6 h-6 text-[#6D28D9] mx-auto animate-pulse" />
                <div className="text-xs font-extrabold text-[#14121E]">
                  Writing {scriptTone} call script &amp; WhatsApp intro...
                </div>
              </div>
            )}

            {scriptError && (
              <div
                role="alert"
                className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] p-3 text-xs font-bold text-[#9F1239] flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{scriptError}</span>
              </div>
            )}

            {!scriptLoading && generatedScript && (
              <div className="space-y-3 max-h-[56vh] overflow-y-auto pr-1">
                <div className="rounded-xl border-2 border-[#14121E] bg-[#D7FF40]/35 p-3">
                  <div className="text-[10px] font-extrabold uppercase text-[#14121E] mb-1">
                    Opening Hook (First 10 Seconds)
                  </div>
                  <p className="text-xs font-bold text-[#14121E] leading-relaxed">
                    {generatedScript.openingHook}
                  </p>
                </div>

                {generatedScript.discoveryQuestions.length > 0 && (
                  <div className="rounded-xl border-2 border-[#14121E]/20 bg-white p-3 space-y-1.5">
                    <div className="text-[10px] font-extrabold uppercase text-[#6D28D9]">
                      Discovery Questions
                    </div>
                    <ul className="list-disc pl-4 space-y-1 text-xs text-[#14121E]">
                      {generatedScript.discoveryQuestions.map((q, idx) => (
                        <li key={idx}>{q}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="rounded-xl border-2 border-[#14121E]/20 bg-[#EDE9FE]/55 p-3">
                  <div className="text-[10px] font-extrabold uppercase text-[#4C1D95] mb-1">
                    Value Pitch
                  </div>
                  <p className="text-xs font-semibold text-[#14121E] leading-relaxed">
                    {generatedScript.valuePitch}
                  </p>
                </div>

                {generatedScript.objectionHandlers.length > 0 && (
                  <div className="rounded-xl border-2 border-[#14121E]/20 bg-white p-3 space-y-2">
                    <div className="text-[10px] font-extrabold uppercase text-[#58546B]">
                      Objection Handlers
                    </div>
                    {generatedScript.objectionHandlers.map((oh, idx) => (
                      <div key={idx} className="text-xs border-l-2 border-[#6D28D9] pl-2.5">
                        <div className="font-extrabold text-[#14121E]">&ldquo;{oh.objection}&rdquo;</div>
                        <div className="text-[#58546B] mt-0.5">{oh.response}</div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-xl border-2 border-[#14121E] bg-[#CCFBF1]/45 p-3 space-y-1">
                  <div className="text-[10px] font-extrabold uppercase text-[#0F766E]">
                    Ready-to-Send WhatsApp Message
                  </div>
                  <p className="text-xs text-[#14121E] leading-relaxed whitespace-pre-line">
                    {generatedScript.whatsappMessage}
                  </p>
                  {generatedScript.callCta && (
                    <div className="text-[11px] font-extrabold text-[#0F766E] pt-1">
                      CTA: {generatedScript.callCta}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t-2 border-[#14121E]/10">
              <div className="flex flex-wrap items-center gap-2">
                {generatedScript && (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        const text = [
                          `OPENING: ${generatedScript.openingHook}`,
                          `DISCOVERY:\n- ${generatedScript.discoveryQuestions.join('\n- ')}`,
                          `PITCH: ${generatedScript.valuePitch}`,
                          `CTA: ${generatedScript.callCta}`,
                          `WHATSAPP:\n${generatedScript.whatsappMessage}`,
                        ].join('\n\n');
                        try {
                          await navigator.clipboard.writeText(text);
                        } catch {
                          // fallback ignore
                        }
                        setCopiedScript(true);
                      }}
                      className="studio-btn-outline px-3 py-1.5 text-xs"
                    >
                      {copiedScript ? <Check className="w-3.5 h-3.5 text-[#0F766E]" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedScript ? 'Copied Script' : 'Copy Script'}
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        await onUpdateLeadContact(scriptLead.id, {
                          pitchAngle: generatedScript.valuePitch.slice(0, 600),
                        });
                        onNotify?.(`Saved AI pitch to ${scriptLead.businessName}.`);
                      }}
                      className="studio-btn-outline px-3 py-1.5 text-xs"
                    >
                      <Lightbulb className="w-3.5 h-3.5 text-[#6D28D9]" />
                      Save Pitch to Lead
                    </button>

                    {buildWhatsappMessageUrl(scriptLead.phone, generatedScript.whatsappMessage) && (
                      <a
                        href={buildWhatsappMessageUrl(scriptLead.phone, generatedScript.whatsappMessage)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#22C55E] px-3 py-1.5 text-xs font-extrabold text-white hover:brightness-95"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Open WhatsApp
                      </a>
                    )}
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setScriptLead(null)}
                className="studio-btn-primary px-4 py-1.5 text-xs"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Duplicate Leads Review & One-Tap Merge Modal */}
      <Modal
        open={dedupeOpen}
        onClose={() => setDedupeOpen(false)}
        title={`Duplicate Leads (${duplicateGroups.length} groups)`}
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-3 text-xs">
          <p className="text-[#5B586B]">
            Merging keeps the first lead, combines missing contact details &amp; notes, picks the highest pipeline status &amp; value, and removes the extra duplicate copy.
          </p>
          {duplicateGroups.length === 0 ? (
            <div className="p-6 text-center font-bold text-[#0F766E] rounded-xl border-2 border-[#0D9488]/30 bg-[#F0FDFA]">
              No duplicate leads found! Your Lead Sheet is completely clean.
            </div>
          ) : (
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {duplicateGroups.map((group) => (
                <div
                  key={group.key}
                  className="rounded-xl border-2 border-[#14121E] bg-[#FFFDF8] p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded border border-[#14121E] bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-black uppercase text-[#92400E]">
                      {group.matchLabel}
                    </span>
                    {canDelete ? (
                      <button
                        type="button"
                        disabled={mergingGroupKey === group.key}
                        onClick={() => void handleMergeDuplicateGroup(group)}
                        className="rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1 text-[11px] font-extrabold text-[#14121E] hover:bg-[#c8f229] disabled:opacity-50"
                      >
                        {mergingGroupKey === group.key
                          ? 'Merging...'
                          : `Merge ${group.leads.length} → 1`}
                      </button>
                    ) : (
                      <span className="text-[10px] font-bold text-[#5B586B]">
                        Owner/Admin merge only
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {group.leads.map((l, idx) => (
                      <div
                        key={l.id}
                        className="rounded-lg border border-[#14121E]/15 bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <span className="font-display font-bold text-[#14121E]">
                            {idx === 0 ? '★ ' : ''}
                            {l.businessName}
                          </span>
                          <span className="ml-2 text-[#5B586B]">
                            {l.contactPerson || 'No contact'} · {l.phone || 'No phone'}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] uppercase font-bold text-[#6D28D9]">
                          {l.status.replace('_', ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setDedupeOpen(false)}
              className="studio-btn-outline px-4 py-1.5 text-xs"
            >
              Done
            </button>
          </div>
        </div>
      </Modal>

      {/* Enterprise CRM Hygiene Modals */}
      <DuplicateMergeModal
        open={sideBySideMergeOpen}
        onClose={() => setSideBySideMergeOpen(false)}
        leads={leadContacts}
        onMerge={async (mergedPrimary, secondaryToArchive) => {
          await onUpdateLeadContact(mergedPrimary.id, mergedPrimary);
          await onUpdateLeadContact(secondaryToArchive.id, {
            status: secondaryToArchive.status,
            notes: secondaryToArchive.notes,
          });
          onNotify?.(
            `Merged "${secondaryToArchive.businessName}" into "${mergedPrimary.businessName}" with full history preserved.`,
          );
        }}
      />

      <EmailAliasGatewayModal
        open={emailGatewayOpen}
        onClose={() => setEmailGatewayOpen(false)}
        ownerId={ownerId}
        generatedBy={currentUserName || 'Email Gateway'}
        onCreateLead={async (leadDraft, chatterSummary) => {
          const sanitized = sanitizeLeadContact(leadDraft, ownerId);
          await onCreateLeadContact(sanitized);
          onNotify?.(`Email converted to lead: "${sanitized.businessName}" · ${chatterSummary.slice(0, 70)}`);
        }}
      />

      <LeadRoutingRulesModal
        open={routingRulesOpen}
        onClose={() => setRoutingRulesOpen(false)}
        rules={routingRules}
        onSaveRules={handleSaveRoutingRules}
        isCloudSynced={isRoutingCloudSynced}
        canDelete={canDelete}
        legacyRulesCount={localRoutingRules.length}
        onMigrateLegacyRules={handleMigrateLegacyRoutingRules}
        onCreateRule={
          onCreateLeadRoutingRule
            ? async (rule) => {
                await onCreateLeadRoutingRule(sanitizeLeadRoutingRule(rule, ownerId));
                onNotify?.(`Added live routing rule "${rule.label}".`);
              }
            : undefined
        }
        onUpdateRule={
          onUpdateLeadRoutingRule
            ? async (id, patch) => {
                await onUpdateLeadRoutingRule(id, patch);
              }
            : undefined
        }
        onDeleteRule={
          onDeleteLeadRoutingRule
            ? async (id) => {
                await onDeleteLeadRoutingRule(id);
                onNotify?.('Removed routing rule.');
              }
            : undefined
        }
        leads={leadContacts}
        members={teamMembers}
        leaveRequests={leaveRequests}
        todayIso={todayIso}
        onBulkAssign={async (updates) => {
          const mapped = updates.map(({ lead, assignee }) => ({
            id: lead.id,
            patch: { generatedBy: assignee },
          }));
          if (onBulkUpdateLeadContacts) {
            await onBulkUpdateLeadContacts(mapped);
          } else {
            for (const item of mapped) {
              await onUpdateLeadContact(item.id, item.patch);
            }
          }
          onNotify?.(`Rule-based routing assigned ${mapped.length} lead(s) (skipped reps on approved leave).`);
        }}
      />
    </div>
  );
}
