import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  ExternalLink,
  History,
  Info,
  MessageSquare,
  Pencil,
  Phone,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Smartphone,
  Tags,
  UserCheck,
  X,
} from 'lucide-react';
import {
  OWNER_NOTE_CATEGORIES,
  OWNER_NOTE_PRIORITIES,
  OWNER_NOTE_SEVERITIES,
  type OwnerNote,
  type OwnerNoteCategory,
  type OwnerNotePriorityLevel,
  type OwnerNoteSeverity,
  type OwnerPhoneChannel,
  type OwnerPhoneMinPriority,
  type OwnerPhoneTarget,
  type OwnerPushDispatchLog,
} from '../types/erp';
import { VoiceCallNoteInput } from './VoiceCallNoteInput';
import {
  collectOwnerNoteCategories,
  filterOwnerNotes,
  getOwnerPriorityMeta,
  parseOwnerDiscussionEntry,
  resolveOwnerNotePriority,
  sanitizeOwnerNoteCategory,
  sanitizeOwnerNoteInput,
  sanitizeOwnerPhoneTargetInput,
  summarizeOwnerNoteCategories,
  summarizeOwnerNotePriorities,
  summarizeOwnerNotes,
  type OwnerNoteFilterTab,
} from '../utils/ownerNotes';
import type {
  AppNotificationPermissionState,
  DispatchPushStatusInfo,
} from '../utils/ownerPushNotifications';
import { formatRelativeActivityTime } from '../utils/liveActivity';
import type { CloudSyncState } from '../utils/workspaceSync';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';

interface OwnerUrgentNotesPanelProps {
  ownerId: string;
  notes: OwnerNote[];
  phoneTargets?: OwnerPhoneTarget[];
  pushLogs?: OwnerPushDispatchLog[];
  appPushPermission?: AppNotificationPermissionState;
  providerStatus?: DispatchPushStatusInfo;
  currentOwnerName: string;
  ownerCandidates: string[];
  syncState?: CloudSyncState;
  compact?: boolean;
  canManageNotes?: boolean;
  onCreateNote?: (note: OwnerNote) => Promise<void> | void;
  onUpdateNote?: (id: string, patch: Partial<OwnerNote>) => Promise<void> | void;
  onReplyNote?: (id: string, message: string) => Promise<void> | void;
  onDeleteNote?: (id: string) => Promise<void> | void;
  onCreatePhoneTarget?: (target: OwnerPhoneTarget) => Promise<void> | void;
  onUpdatePhoneTarget?: (id: string, patch: Partial<OwnerPhoneTarget>) => Promise<void> | void;
  onDeletePhoneTarget?: (id: string) => Promise<void> | void;
  onEnableAppPush?: () => Promise<void> | void;
  onSendTestPush?: () => Promise<void> | void;
}

const PRIORITY_BADGE_CLASS: Record<OwnerNotePriorityLevel, string> = {
  p1_critical: 'bg-[#DC2626] text-white',
  p2_high: 'bg-[#FF5C35] text-white',
  p3_normal: 'bg-[#FDE68A] text-[#14121E]',
  p4_low: 'bg-[#E2E8F0] text-[#334155]',
};

const CHANNEL_LABELS: Record<OwnerPhoneChannel, string> = {
  sms_whatsapp: 'SMS + WhatsApp',
  whatsapp: 'WhatsApp',
  sms: 'SMS',
  webhook: 'Webhook',
};

const CUSTOM_CATEGORIES_STORAGE_KEY_PREFIX = 'meridian_owner_custom_categories_v1';
const HIGHLIGHT_DEPARTMENT_DEFAULTS = new Set([
  'financial',
  'legal',
  'media buying',
  'hr',
  'urgent work',
]);

function readCustomCategories(ownerId: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${CUSTOM_CATEGORIES_STORAGE_KEY_PREFIX}:${ownerId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => sanitizeOwnerNoteCategory(String(item ?? ''), ''))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function writeCustomCategories(ownerId: string, tags: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${CUSTOM_CATEGORIES_STORAGE_KEY_PREFIX}:${ownerId}`,
      JSON.stringify(tags),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export const OwnerUrgentNotesPanel: React.FC<OwnerUrgentNotesPanelProps> = ({
  ownerId,
  notes,
  phoneTargets = [],
  pushLogs = [],
  appPushPermission = 'default',
  providerStatus = { smsConfigured: false, whatsappConfigured: false, webhookConfigured: false },
  currentOwnerName,
  ownerCandidates,
  syncState = 'local_only',
  compact = false,
  canManageNotes = true,
  onCreateNote,
  onUpdateNote,
  onReplyNote,
  onDeleteNote,
  onCreatePhoneTarget,
  onUpdatePhoneTarget,
  onDeletePhoneTarget,
  onEnableAppPush,
  onSendTestPush,
}) => {
  const [composerOpen, setComposerOpen] = useState(false);
  const [phonesDrawerOpen, setPhonesDrawerOpen] = useState(false);
  const [tagsDrawerOpen, setTagsDrawerOpen] = useState(false);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);

  // Custom Department Categories state
  const [customCategories, setCustomCategories] = useState<string[]>(() =>
    readCustomCategories(ownerId),
  );
  const [newTagDraft, setNewTagDraft] = useState('');
  const [tagFormError, setTagFormError] = useState<string | null>(null);
  const [composerCustomTagOpen, setComposerCustomTagOpen] = useState(false);
  const [composerCustomTagDraft, setComposerCustomTagDraft] = useState('');

  useEffect(() => {
    setCustomCategories(readCustomCategories(ownerId));
  }, [ownerId]);

  const [severityDraft, setSeverityDraft] = useState<OwnerNoteSeverity>('urgent');
  const [priorityDraft, setPriorityDraft] = useState<OwnerNotePriorityLevel>('p1_critical');
  const [categoryDraft, setCategoryDraft] = useState<OwnerNoteCategory>('Urgent Work');
  const [targetOwnerDraft, setTargetOwnerDraft] = useState<string>('All Owners');
  const [titleDraft, setTitleDraft] = useState('');
  const [detailsDraft, setDetailsDraft] = useState('');
  const [pinnedDraft, setPinnedDraft] = useState(true);
  const [pushCreateDraft, setPushCreateDraft] = useState(true);
  const [pushUpdateDraft, setPushUpdateDraft] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Edit Note state
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editTitleDraft, setEditTitleDraft] = useState('');
  const [editDetailsDraft, setEditDetailsDraft] = useState('');
  const [editPriorityDraft, setEditPriorityDraft] = useState<OwnerNotePriorityLevel>('p1_critical');
  const [editSeverityDraft, setEditSeverityDraft] = useState<OwnerNoteSeverity>('urgent');
  const [editCategoryDraft, setEditCategoryDraft] = useState<OwnerNoteCategory>('Urgent Work');

  // Add Owner Phone Number state
  const [phoneOwnerName, setPhoneOwnerName] = useState('');
  const [phoneNumberDraft, setPhoneNumberDraft] = useState('');
  const [phoneChannelDraft, setPhoneChannelDraft] = useState<OwnerPhoneChannel>('sms_whatsapp');
  const [phoneMinPriorityDraft, setPhoneMinPriorityDraft] = useState<OwnerPhoneMinPriority>('all');
  const [phoneNotesDraft, setPhoneNotesDraft] = useState('');
  const [phoneFormError, setPhoneFormError] = useState<string | null>(null);
  const [savingPhone, setSavingPhone] = useState(false);
  const [testingPush, setTestingPush] = useState(false);

  const [filterTab, setFilterTab] = useState<OwnerNoteFilterTab>('all');
  const [priorityFilter, setPriorityFilter] = useState<OwnerNotePriorityLevel | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<OwnerNoteCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedThreadId, setExpandedThreadId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const summary = useMemo(() => summarizeOwnerNotes(notes), [notes]);
  const prioritySummary = useMemo(() => summarizeOwnerNotePriorities(notes), [notes]);
  const activePhoneTargets = useMemo(
    () => phoneTargets.filter((t) => t.enabled),
    [phoneTargets],
  );

  const allCategories = useMemo(
    () => collectOwnerNoteCategories(notes, customCategories, OWNER_NOTE_CATEGORIES),
    [notes, customCategories],
  );

  const defaultCategoryLowerSet = useMemo(
    () => new Set(OWNER_NOTE_CATEGORIES.map((c) => c.toLowerCase())),
    [],
  );

  const customTagCount = useMemo(
    () => allCategories.filter((c) => !defaultCategoryLowerSet.has(c.toLowerCase())).length,
    [allCategories, defaultCategoryLowerSet],
  );

  const notesForDepartmentCount = useMemo(
    () =>
      filterOwnerNotes(notes, {
        tab: filterTab,
        priority: priorityFilter,
        category: 'all',
        query: searchQuery,
      }),
    [notes, filterTab, priorityFilter, searchQuery],
  );

  const departmentCounts = useMemo(
    () =>
      summarizeOwnerNoteCategories(
        notesForDepartmentCount,
        allCategories,
        filterTab === 'all' || filterTab === 'resolved',
      ),
    [notesForDepartmentCount, allCategories, filterTab],
  );

  const quickFilterCategories = useMemo(() => {
    const customLowerSet = new Set(customCategories.map((c) => c.toLowerCase()));
    return departmentCounts.filter(
      (entry) =>
        entry.count > 0 ||
        HIGHLIGHT_DEPARTMENT_DEFAULTS.has(entry.category.toLowerCase()) ||
        customLowerSet.has(entry.category.toLowerCase()),
    );
  }, [departmentCounts, customCategories]);

  const filteredNotes = useMemo(
    () =>
      filterOwnerNotes(notes, {
        tab: filterTab,
        priority: priorityFilter,
        category: categoryFilter,
        query: searchQuery,
      }),
    [notes, filterTab, priorityFilter, categoryFilter, searchQuery],
  );

  // Assign deterministic 1-based Priority Queue rank to open items
  const priorityRankById = useMemo(() => {
    const map = new Map<string, number>();
    let rank = 1;
    for (const n of filterOwnerNotes(notes, { tab: 'open' })) {
      map.set(n.id, rank);
      rank += 1;
    }
    return map;
  }, [notes]);

  const uniqueOwnerOptions = useMemo(() => {
    const set = new Set<string>(['All Owners']);
    if (currentOwnerName.trim()) set.add(currentOwnerName.trim());
    for (const candidate of ownerCandidates) {
      const clean = candidate.trim();
      if (clean) set.add(clean);
    }
    return Array.from(set);
  }, [currentOwnerName, ownerCandidates]);

  const addCustomCategoryTag = (raw: string): { ok: true; tag: string } | { ok: false; error: string } => {
    const clean = sanitizeOwnerNoteCategory(raw, '');
    if (!clean) {
      return { ok: false, error: 'Enter a department or tag name (e.g., PR & Events).' };
    }
    const existingMatch = allCategories.find((c) => c.toLowerCase() === clean.toLowerCase());
    if (existingMatch) {
      return { ok: true, tag: existingMatch };
    }
    const nextCustom = [...customCategories, clean];
    setCustomCategories(nextCustom);
    writeCustomCategories(ownerId, nextCustom);
    return { ok: true, tag: clean };
  };

  const handleCreateCustomTag = (e: React.FormEvent) => {
    e.preventDefault();
    setTagFormError(null);
    const clean = sanitizeOwnerNoteCategory(newTagDraft, '');
    if (!clean) {
      setTagFormError('Enter a department or custom tag name.');
      return;
    }
    const dup = allCategories.find((c) => c.toLowerCase() === clean.toLowerCase());
    if (dup) {
      setTagFormError(`"${dup}" already exists.`);
      setCategoryFilter(dup);
      return;
    }
    const res = addCustomCategoryTag(clean);
    if (!res.ok) {
      setTagFormError(res.error);
      return;
    }
    setNewTagDraft('');
    setCategoryDraft(res.tag);
  };

  const handleRemoveCustomTag = (tagToRemove: string) => {
    const next = customCategories.filter((c) => c.toLowerCase() !== tagToRemove.toLowerCase());
    setCustomCategories(next);
    writeCustomCategories(ownerId, next);
    if (
      typeof categoryFilter === 'string' &&
      categoryFilter !== 'all' &&
      categoryFilter.toLowerCase() === tagToRemove.toLowerCase()
    ) {
      setCategoryFilter('all');
    }
  };

  const openComposerWithSeverity = (nextSeverity: OwnerNoteSeverity) => {
    setSeverityDraft(nextSeverity);
    setPriorityDraft(nextSeverity === 'urgent' ? 'p1_critical' : 'p3_normal');
    setCategoryDraft(
      categoryFilter !== 'all'
        ? categoryFilter
        : nextSeverity === 'urgent'
          ? 'Urgent Work'
          : 'Business Update',
    );
    setComposerCustomTagOpen(false);
    setComposerCustomTagDraft('');
    setPinnedDraft(nextSeverity === 'urgent');
    setPushCreateDraft(true);
    setPushUpdateDraft(true);
    setFormError(null);
    setComposerOpen(true);
  };

  const handleSubmitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = titleDraft.trim();
    if (!cleanTitle) {
      setFormError('Enter a headline for the urgent work or important note.');
      return;
    }

    let resolvedCategory = categoryDraft;
    if (composerCustomTagOpen && composerCustomTagDraft.trim()) {
      const added = addCustomCategoryTag(composerCustomTagDraft);
      if (added.ok) {
        resolvedCategory = added.tag;
      }
    }

    if (!onCreateNote) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const note = sanitizeOwnerNoteInput({
        id: `own_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        ownerId,
        title: cleanTitle,
        details: detailsDraft,
        severity: severityDraft,
        priorityLevel: priorityDraft,
        category: resolvedCategory,
        status: 'open',
        pinned: pinnedDraft,
        targetOwner: targetOwnerDraft,
        handledBy: '',
        createdBy: currentOwnerName || 'Agency Owner',
        resolvedBy: '',
        discussionLog: [],
        pushNotifyOnCreate: pushCreateDraft,
        pushNotifyOnUpdate: pushUpdateDraft,
        updatedAtMs: Date.now(),
      });
      await onCreateNote(note);
      setTitleDraft('');
      setDetailsDraft('');
      setComposerCustomTagOpen(false);
      setComposerCustomTagDraft('');
      setComposerOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const startEditingNote = (note: OwnerNote) => {
    setEditingNoteId(note.id);
    setEditTitleDraft(note.title);
    setEditDetailsDraft(note.details);
    setEditSeverityDraft(note.severity);
    setEditPriorityDraft(resolveOwnerNotePriority(note));
    setEditCategoryDraft(note.category || 'Urgent Work');
  };

  const handleSaveNoteEdit = async (noteId: string) => {
    if (!onUpdateNote) return;
    const cleanTitle = editTitleDraft.trim();
    if (!cleanTitle) return;
    await onUpdateNote(noteId, {
      title: cleanTitle,
      details: editDetailsDraft.trim(),
      severity: editSeverityDraft,
      priorityLevel: editPriorityDraft,
      category: sanitizeOwnerNoteCategory(editCategoryDraft, 'Urgent Work'),
    });
    setEditingNoteId(null);
  };

  const handleAddPhoneTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreatePhoneTarget) return;
    setPhoneFormError(null);
    const parsed = sanitizeOwnerPhoneTargetInput({
      id: `opt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ownerId,
      ownerName: phoneOwnerName || currentOwnerName || 'Co-Owner',
      phoneNumber: phoneNumberDraft,
      channel: phoneChannelDraft,
      minPriority: phoneMinPriorityDraft,
      enabled: true,
      notes: phoneNotesDraft,
      updatedAtMs: Date.now(),
    });
    if (parsed.ok === false) {
      setPhoneFormError(parsed.error);
      return;
    }

    setSavingPhone(true);
    try {
      await onCreatePhoneTarget(parsed.target);
      setPhoneOwnerName('');
      setPhoneNumberDraft('');
      setPhoneNotesDraft('');
    } finally {
      setSavingPhone(false);
    }
  };

  const handleSendReply = async (noteId: string) => {
    if (!onReplyNote) return;
    const text = (replyDrafts[noteId] ?? '').trim();
    if (!text) return;
    setReplyDrafts((prev) => ({ ...prev, [noteId]: '' }));
    await onReplyNote(noteId, text);
  };

  const filterTabs: { id: OwnerNoteFilterTab; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: summary.totalCount },
    { id: 'urgent', label: 'Urgent', count: summary.urgentOpenCount },
    { id: 'minor', label: 'Minor', count: summary.minorOpenCount },
    { id: 'open', label: 'Open', count: summary.openCount },
    { id: 'resolved', label: 'Resolved', count: summary.resolvedCount },
  ];

  const syncStatusText =
    syncState === 'live'
      ? 'Live across all members'
      : syncState === 'saving'
        ? 'Syncing live...'
        : 'Local preview mode';

  const hasExternalCarrier =
    providerStatus.smsConfigured ||
    providerStatus.whatsappConfigured ||
    providerStatus.webhookConfigured;

  return (
    <section
      aria-label="Important Notes and Owner Urgent Discussion"
      className="studio-card overflow-hidden bg-white"
    >
      {/* Top Studio Ink Header */}
      <div className="bg-[#14121E] px-4 py-3.5 sm:px-5 text-white space-y-3 border-b-2 border-[#14121E]">
        {/* Row 1: Identity + Primary Compose CTAs */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#D7FF40] bg-[#221E33] text-[#D7FF40] shrink-0">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h2 className="font-display text-base sm:text-lg font-extrabold tracking-tight text-white">
                  Important Notes &amp; Priority Push Board
                </h2>
                <span className="text-[11px] font-mono font-bold text-[#D7FF40]">
                  · {syncStatusText}
                </span>
              </div>
              <p className="text-xs text-white/75 mt-0.5">
                {canManageNotes
                  ? 'Ordered P1–P4 priority listings visible to all members & employees. Creating or updating notes auto-pushes alerts to Owner phones and app notifications.'
                  : 'Live P1–P4 Urgent & Minor updates from Agency Owners — visible to all team members & employees.'}
              </p>
            </div>
          </div>

          {canManageNotes && onCreateNote && (
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openComposerWithSeverity('urgent')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#DC2626] px-3.5 py-2 sm:py-1.5 min-h-[42px] sm:min-h-0 text-xs font-extrabold text-white shadow-[2px_2px_0_#D7FF40] hover:brightness-110 transition whitespace-nowrap shrink-0"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Post Urgent
              </button>

              <button
                type="button"
                onClick={() => openComposerWithSeverity('minor')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3.5 py-2 sm:py-1.5 min-h-[42px] sm:min-h-0 text-xs font-extrabold text-[#14121E] hover:brightness-95 transition whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                Post Minor Note
              </button>
            </div>
          )}
        </div>

        {/* Row 2: Priority Telemetry + Push/Department Settings Toolbar */}
        <div className="pt-2.5 border-t border-white/15 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          <div className="inline-flex items-center justify-center sm:justify-start gap-2.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 font-mono text-xs tabular-nums w-full sm:w-fit">
            <span className="text-[#FCA5A5] font-bold">
              P1:{prioritySummary.p1}
            </span>
            <span className="text-[#FDBA74] font-bold">
              P2:{prioritySummary.p2}
            </span>
            <span className="text-[#FDE68A] font-bold">
              P3:{prioritySummary.p3}
            </span>
            <span className="text-white/30" aria-hidden="true">|</span>
            <span className="text-[#6EE7B7] font-bold">
              {summary.resolvedCount} Done
            </span>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            {onEnableAppPush && (
              <button
                type="button"
                onClick={() => void onEnableAppPush()}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#14121E] px-2.5 py-1.5 min-h-[38px] sm:min-h-0 text-xs font-extrabold transition whitespace-nowrap shrink-0 ${
                  appPushPermission === 'granted'
                    ? 'bg-[#10B981] text-[#14121E]'
                    : appPushPermission === 'denied'
                      ? 'bg-[#FEE2E2] text-[#991B1B]'
                      : 'bg-white text-[#14121E] hover:bg-[#D7FF40]'
                }`}
              >
                {appPushPermission === 'granted' ? (
                  <BellRing className="h-3.5 w-3.5 shrink-0" />
                ) : appPushPermission === 'denied' ? (
                  <BellOff className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Bell className="h-3.5 w-3.5 shrink-0" />
                )}
                {appPushPermission === 'granted'
                  ? 'App Push Active'
                  : appPushPermission === 'denied'
                    ? 'App Push Blocked'
                    : 'Enable App Push'}
              </button>
            )}

            {canManageNotes && onCreatePhoneTarget && (
              <button
                type="button"
                onClick={() => {
                  setPhonesDrawerOpen((prev) => !prev);
                  setTagsDrawerOpen(false);
                  setHistoryDrawerOpen(false);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#14121E] px-2.5 py-1.5 min-h-[38px] sm:min-h-0 text-xs font-extrabold transition whitespace-nowrap shrink-0 ${
                  phonesDrawerOpen
                    ? 'bg-[#D7FF40] text-[#14121E]'
                    : 'bg-[#221E33] text-white border-white/25 hover:bg-[#2E2945]'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5 text-[#D7FF40] shrink-0" />
                Owner Phones ({activePhoneTargets.length})
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setTagsDrawerOpen((prev) => !prev);
                setPhonesDrawerOpen(false);
                setHistoryDrawerOpen(false);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#14121E] px-2.5 py-1.5 min-h-[38px] sm:min-h-0 text-xs font-extrabold transition whitespace-nowrap shrink-0 ${
                tagsDrawerOpen
                  ? 'bg-[#D7FF40] text-[#14121E]'
                  : 'bg-[#221E33] text-white border-white/25 hover:bg-[#2E2945]'
              }`}
            >
              <Tags className="h-3.5 w-3.5 text-[#D7FF40] shrink-0" />
              Dept Tags ({allCategories.length})
            </button>

            {canManageNotes && (
              <button
                type="button"
                onClick={() => {
                  setHistoryDrawerOpen((prev) => !prev);
                  setPhonesDrawerOpen(false);
                  setTagsDrawerOpen(false);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#14121E] px-2.5 py-1.5 min-h-[38px] sm:min-h-0 text-xs font-extrabold transition whitespace-nowrap shrink-0 ${
                  historyDrawerOpen
                    ? 'bg-[#D7FF40] text-[#14121E]'
                    : 'bg-[#221E33] text-white border-white/25 hover:bg-[#2E2945]'
                }`}
              >
                <History className="h-3.5 w-3.5 shrink-0" />
                Push Log ({pushLogs.length})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Owner Phone Numbers & Push Routing Drawer */}
      {canManageNotes && phonesDrawerOpen && onCreatePhoneTarget && (
        <div className="border-b-2 border-[#14121E] bg-[#FFFBF4] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-extrabold text-[#14121E] flex items-center gap-2">
                <Phone className="h-4 w-4 text-[#7C3AED]" />
                Owner Phone Numbers for Auto Push Notifications
              </h3>
              <p className="text-xs text-[#58546B] mt-0.5">
                Whenever any Important Note is <strong>created</strong> or <strong>updated</strong>, the system dispatches an alert to every matching Owner phone and App notification.{' '}
                <span className="font-semibold text-[#14121E]">
                  {hasExternalCarrier
                    ? 'External SMS / WhatsApp / Webhook carrier active.'
                    : 'App Push & live dispatch receipts active (set TWILIO_* or OWNER_PUSH_WEBHOOK_URL on server for automated SMS/WhatsApp, or use 1-tap WhatsApp links in Push Log).'}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onSendTestPush && (
                <button
                  type="button"
                  disabled={testingPush}
                  onClick={async () => {
                    setTestingPush(true);
                    try {
                      await onSendTestPush();
                    } finally {
                      setTestingPush(false);
                    }
                  }}
                  className="studio-btn-pop px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  {testingPush ? 'Sending Test...' : 'Send Test Push'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setPhonesDrawerOpen(false)}
                aria-label="Close Owner phone push settings"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border-2 border-[#14121E] bg-white text-[#14121E] hover:bg-[#F5F2EB]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Add Owner Phone Form */}
          <form
            onSubmit={handleAddPhoneTarget}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 rounded-xl border-2 border-[#14121E] bg-white p-3.5"
          >
            <div className="lg:col-span-3">
              <label
                htmlFor="owner-phone-name"
                className="block text-[10px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
              >
                Owner Name
              </label>
              <input
                id="owner-phone-name"
                type="text"
                maxLength={100}
                value={phoneOwnerName}
                onChange={(e) => setPhoneOwnerName(e.target.value)}
                placeholder={currentOwnerName || 'e.g., Devbrat'}
                className="studio-input !py-1.5 text-xs font-bold"
              />
            </div>

            <div className="lg:col-span-3">
              <label
                htmlFor="owner-phone-number"
                className="block text-[10px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
              >
                Owner Mobile / WhatsApp
              </label>
              <input
                id="owner-phone-number"
                type="tel"
                maxLength={20}
                value={phoneNumberDraft}
                onChange={(e) => setPhoneNumberDraft(e.target.value)}
                placeholder="+91 98201 11223"
                className="studio-input !py-1.5 text-xs font-mono font-bold"
              />
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor="owner-phone-channel"
                className="block text-[10px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
              >
                Channel
              </label>
              <select
                id="owner-phone-channel"
                value={phoneChannelDraft}
                onChange={(e) => setPhoneChannelDraft(e.target.value as OwnerPhoneChannel)}
                className="studio-input !py-1.5 text-xs font-bold"
              >
                <option value="sms_whatsapp">SMS + WhatsApp</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="sms">SMS Only</option>
                <option value="webhook">Webhook</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor="owner-phone-priority"
                className="block text-[10px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
              >
                Push Rule
              </label>
              <select
                id="owner-phone-priority"
                value={phoneMinPriorityDraft}
                onChange={(e) => setPhoneMinPriorityDraft(e.target.value as OwnerPhoneMinPriority)}
                className="studio-input !py-1.5 text-xs font-bold"
              >
                <option value="all">All Created &amp; Updated</option>
                <option value="p1_p2_urgent">Urgent / P1–P2 Only</option>
              </select>
            </div>

            <div className="lg:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={savingPhone}
                className="studio-btn-primary w-full justify-center py-1.5 text-xs whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5 text-[#D7FF40]" />
                {savingPhone ? 'Saving...' : 'Add Owner Phone'}
              </button>
            </div>

            {phoneFormError && (
              <p role="alert" className="lg:col-span-12 text-xs font-bold text-[#DC2626]">
                {phoneFormError}
              </p>
            )}
          </form>

          {/* Registered Owner Phones List */}
          {phoneTargets.length === 0 ? (
            <div className="rounded-xl border-2 border-dashed border-[#14121E]/30 bg-white p-4 text-center text-xs font-medium text-[#58546B]">
              No Owner phone numbers added yet. Add each Co-Owner&apos;s phone number above so creates and updates push immediately.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {phoneTargets.map((target) => (
                <div
                  key={target.id}
                  className={`rounded-xl border-2 border-[#14121E] px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                    target.enabled ? 'bg-white' : 'bg-[#F1F5F9] opacity-75'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-display text-xs font-extrabold text-[#14121E] truncate">
                        {target.ownerName}
                      </span>
                      <span className="rounded border border-[#14121E] bg-[#EDE9FE] px-1.5 py-0.5 text-[10px] font-extrabold text-[#4C1D95]">
                        {CHANNEL_LABELS[target.channel]}
                      </span>
                      <span className="rounded border border-[#14121E]/30 bg-[#FFFBF4] px-1.5 py-0.5 text-[10px] font-bold text-[#58546B]">
                        {target.minPriority === 'p1_p2_urgent' ? 'P1–P2 / Urgent' : 'All Notes'}
                      </span>
                    </div>
                    <div className="font-mono text-xs font-bold text-[#14121E] tabular-nums mt-0.5">
                      {target.phoneNumber}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {onUpdatePhoneTarget && (
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdatePhoneTarget(target.id, { enabled: !target.enabled })
                        }
                        className={`rounded-lg border-2 border-[#14121E] px-2 py-1 text-[10px] font-extrabold whitespace-nowrap shrink-0 ${
                          target.enabled
                            ? 'bg-[#D7FF40] text-[#14121E]'
                            : 'bg-white text-[#58546B]'
                        }`}
                      >
                        {target.enabled ? 'Active' : 'Paused'}
                      </button>
                    )}
                    {onDeletePhoneTarget && (
                      <ConfirmDeleteButton
                        ariaLabel={`Remove Owner phone ${target.ownerName}`}
                        label="Remove"
                        confirmLabel="Confirm"
                        onConfirm={() => onDeletePhoneTarget(target.id)}
                        size="xs"
                        className="px-2 py-1 !text-[10px]"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Custom Department Tags Manager Drawer */}
      {tagsDrawerOpen && (
        <div className="border-b-2 border-[#14121E] bg-[#FFFBF4] p-4 sm:p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-extrabold text-[#14121E] flex items-center gap-2">
                <Tags className="h-4 w-4 text-[#7C3AED]" />
                Department &amp; Custom Category Tags ({customTagCount} custom)
              </h3>
              <p className="text-xs text-[#58546B] mt-0.5">
                Use Financial, Legal, Media Buying, HR, or add your own custom agency department tags to organize and filter urgent updates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTagsDrawerOpen(false)}
              aria-label="Close department tags manager"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border-2 border-[#14121E] bg-white text-[#14121E] hover:bg-[#F5F2EB] shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {canManageNotes && (
            <form
              onSubmit={handleCreateCustomTag}
              className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5 rounded-xl border-2 border-[#14121E] bg-white p-3.5"
            >
              <div className="flex-1">
                <label
                  htmlFor="owner-custom-dept-tag"
                  className="block text-[10px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
                >
                  New Department / Category Tag
                </label>
                <input
                  id="owner-custom-dept-tag"
                  type="text"
                  maxLength={48}
                  value={newTagDraft}
                  onChange={(e) => {
                    setNewTagDraft(e.target.value);
                    setTagFormError(null);
                  }}
                  placeholder="e.g., PR & Events, Compliance, Production, Founder Sync"
                  className="studio-input !py-1.5 text-xs font-bold"
                />
              </div>
              <button
                type="submit"
                className="studio-btn-primary px-4 py-1.5 text-xs justify-center whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5 text-[#D7FF40]" />
                Add Category Tag
              </button>
            </form>
          )}

          {canManageNotes && tagFormError && (
            <p role="alert" className="text-xs font-bold text-[#DC2626]">
              {tagFormError}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {allCategories.map((cat) => {
              const isCustom = !defaultCategoryLowerSet.has(cat.toLowerCase());
              const isSavedCustom = customCategories.some(
                (c) => c.toLowerCase() === cat.toLowerCase(),
              );
              const isSelected =
                categoryFilter !== 'all' &&
                categoryFilter.toLowerCase() === cat.toLowerCase();
              const stats = departmentCounts.find(
                (d) => d.category.toLowerCase() === cat.toLowerCase(),
              );
              return (
                <div
                  key={cat}
                  className={`inline-flex items-center rounded-xl border-2 border-[#14121E] text-xs font-extrabold transition ${
                    isSelected
                      ? 'bg-[#14121E] text-[#D7FF40]'
                      : 'bg-white text-[#14121E]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCategoryFilter((prev) =>
                        prev !== 'all' && prev.toLowerCase() === cat.toLowerCase() ? 'all' : cat,
                      )
                    }
                    className="px-2.5 py-1 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span>{cat}</span>
                    {isCustom && (
                      <span
                        className={`text-[10px] font-mono ${
                          isSelected ? 'text-[#D7FF40]/85' : 'text-[#7C3AED]'
                        }`}
                      >
                        Custom
                      </span>
                    )}
                    <span className="font-mono text-[10px] tabular-nums opacity-80">
                      ({stats?.count ?? 0})
                    </span>
                  </button>
                  {canManageNotes && isSavedCustom && (
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomTag(cat)}
                      aria-label={`Remove custom tag ${cat}`}
                      className={`pr-2 pl-1 py-1 hover:text-[#DC2626] transition ${
                        isSelected ? 'text-white/80' : 'text-[#58546B]'
                      }`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Push Notification Delivery History Drawer */}
      {canManageNotes && historyDrawerOpen && (
        <div className="border-b-2 border-[#14121E] bg-[#F8FAFC] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-extrabold text-[#14121E] flex items-center gap-2">
                <History className="h-4 w-4 text-[#0D9488]" />
                Push Notification Dispatch Log (Create &amp; Update Triggers)
              </h3>
              <p className="text-xs text-[#58546B] mt-0.5">
                Live record of App Notifications and Owner Phone Push dispatches triggered on Important Note creations and updates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setHistoryDrawerOpen(false)}
              aria-label="Close push delivery log"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border-2 border-[#14121E] bg-white text-[#14121E] hover:bg-[#F5F2EB]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {pushLogs.length === 0 ? (
            <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-white p-4 text-center text-xs font-medium text-[#58546B]">
              No push notifications dispatched in this session yet. Create or update any Important Note to trigger an automatic push.
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {pushLogs.map((log) => {
                const pMeta = getOwnerPriorityMeta(log.priorityLevel);
                return (
                  <div
                    key={log.id}
                    className="rounded-xl border-2 border-[#14121E] bg-white p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
                        <span
                          className={`rounded border border-[#14121E] px-1.5 py-0.5 ${PRIORITY_BADGE_CLASS[log.priorityLevel]}`}
                        >
                          {pMeta.code}
                        </span>
                        <span className="rounded border border-[#14121E] bg-[#14121E] px-1.5 py-0.5 text-[#D7FF40] uppercase">
                          {log.trigger}
                        </span>
                        <span className="text-xs text-[#14121E]">{log.noteTitle}</span>
                      </div>
                      <span className="font-mono text-[10px] text-[#58546B] tabular-nums">
                        {new Date(log.dispatchedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}{' '}
                        · {log.appNotified ? 'App Notified' : 'In-App Radar'}
                      </span>
                    </div>

                    {log.recipients.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {log.recipients.map((rec, idx) => (
                          <div
                            key={`${log.id}_r_${idx}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#14121E]/30 bg-[#FFFBF4] px-2 py-1 text-[11px]"
                          >
                            <span className="font-bold text-[#14121E]">{rec.ownerName}</span>
                            <span className="font-mono text-[#58546B]">{rec.phoneNumber}</span>
                            <span
                              className={`rounded px-1 py-0.2 text-[9px] font-extrabold uppercase ${
                                rec.status === 'delivered'
                                  ? 'bg-[#D1FAE5] text-[#065F46]'
                                  : rec.status === 'queued'
                                    ? 'bg-[#FEF3C7] text-[#92400E]'
                                    : 'bg-[#E2E8F0] text-[#475569]'
                              }`}
                            >
                              {rec.status}
                            </span>
                            {rec.waLink && rec.status !== 'skipped' && (
                              <a
                                href={rec.waLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 font-extrabold text-[#0D9488] hover:underline"
                              >
                                WA
                                <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] font-medium text-[#58546B]">
                        Dispatched to App Notification &amp; SLA Radar (add Owner phone numbers to push to mobile numbers).
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Live Composer Drawer */}
      {canManageNotes && composerOpen && (
        <form
          onSubmit={handleSubmitNote}
          className="border-b-2 border-[#14121E] bg-[#FFFBF4] p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-extrabold text-[#14121E]">
              Live Post to Priority Board &amp; Owner Phones
            </h3>
            <button
              type="button"
              onClick={() => {
                setComposerOpen(false);
                setFormError(null);
              }}
              aria-label="Close important note composer"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border-2 border-[#14121E] bg-white text-[#14121E] hover:bg-[#F5F2EB] shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Type, Priority & Selections Row */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4">
              <span className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1.5">
                Alert Type Selection
              </span>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Select alert severity">
                {OWNER_NOTE_SEVERITIES.map((opt) => {
                  const selected = severityDraft === opt.value;
                  const isUrgent = opt.value === 'urgent';
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        setSeverityDraft(opt.value);
                        if (opt.value === 'urgent' && (priorityDraft === 'p3_normal' || priorityDraft === 'p4_low')) {
                          setPriorityDraft('p1_critical');
                        } else if (opt.value === 'minor' && priorityDraft === 'p1_critical') {
                          setPriorityDraft('p3_normal');
                        }
                      }}
                      className={`rounded-xl border-2 border-[#14121E] px-3 py-2 text-left transition ${
                        selected
                          ? isUrgent
                            ? 'bg-[#DC2626] text-white shadow-[2px_2px_0_#14121E]'
                            : 'bg-[#FDE68A] text-[#14121E] shadow-[2px_2px_0_#14121E]'
                          : 'bg-white text-[#14121E] hover:bg-[#F5F2EB]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-extrabold">
                        {isUrgent ? (
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <Info className="h-3.5 w-3.5 shrink-0" />
                        )}
                        {opt.label}
                      </div>
                      <div
                        className={`text-[10px] mt-0.5 leading-tight ${
                          selected && isUrgent ? 'text-white/85' : 'text-[#58546B]'
                        }`}
                      >
                        {opt.hint}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="owner-note-priority"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1.5"
              >
                Priority Listing Tier
              </label>
              <select
                id="owner-note-priority"
                value={priorityDraft}
                onChange={(e) => setPriorityDraft(e.target.value as OwnerNotePriorityLevel)}
                className="studio-input !py-2 text-xs font-bold"
              >
                {OWNER_NOTE_PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="owner-note-category"
                  className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]"
                >
                  Department / Tag
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setComposerCustomTagOpen((prev) => !prev);
                    setComposerCustomTagDraft('');
                  }}
                  className="text-[10px] font-extrabold text-[#7C3AED] hover:underline whitespace-nowrap shrink-0"
                >
                  {composerCustomTagOpen ? 'Pick Existing' : '+ Custom Tag'}
                </button>
              </div>
              {composerCustomTagOpen ? (
                <div className="flex items-center gap-1.5">
                  <input
                    id="owner-note-category"
                    type="text"
                    maxLength={48}
                    value={composerCustomTagDraft}
                    onChange={(e) => setComposerCustomTagDraft(e.target.value)}
                    placeholder="e.g., PR & Events"
                    aria-label="Custom department category tag"
                    className="studio-input !py-2 text-xs font-bold flex-1 min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const res = addCustomCategoryTag(composerCustomTagDraft);
                      if (res.ok) {
                        setCategoryDraft(res.tag);
                        setComposerCustomTagOpen(false);
                        setComposerCustomTagDraft('');
                      }
                    }}
                    className="rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-2 text-[11px] font-extrabold text-[#14121E] whitespace-nowrap shrink-0"
                  >
                    Use
                  </button>
                </div>
              ) : (
                <select
                  id="owner-note-category"
                  value={categoryDraft}
                  onChange={(e) => setCategoryDraft(e.target.value as OwnerNoteCategory)}
                  className="studio-input !py-2 text-xs font-bold"
                >
                  {allCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="owner-note-target"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1.5"
              >
                Attention Of
              </label>
              <select
                id="owner-note-target"
                value={targetOwnerDraft}
                onChange={(e) => setTargetOwnerDraft(e.target.value)}
                className="studio-input !py-2 text-xs font-bold"
              >
                {uniqueOwnerOptions.map((ownerName) => (
                  <option key={ownerName} value={ownerName}>
                    {ownerName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label
                htmlFor="owner-note-title"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
              >
                Important Note / Urgent Work Headline
              </label>
              <input
                id="owner-note-title"
                type="text"
                maxLength={160}
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                placeholder="e.g., Approve client ad budget increase before 6 PM shoot"
                className="studio-input !py-2 text-sm font-bold"
              />
            </div>

            <div>
              <label
                htmlFor="owner-note-details"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
              >
                Business Context &amp; Action Needed
              </label>
              <div className="mb-2">
                <VoiceCallNoteInput
                  businessName={titleDraft || 'Owner Urgent Note'}
                  currentText={detailsDraft}
                  compact
                  onConverted={(res) => {
                    setDetailsDraft((prev) =>
                      prev.trim() ? `${prev.trim()} ${res.summaryText}` : res.summaryText,
                    );
                    if (!titleDraft.trim() && res.nextAction) {
                      setTitleDraft(res.nextAction);
                    }
                  }}
                />
              </div>
              <textarea
                id="owner-note-details"
                rows={2}
                maxLength={1200}
                value={detailsDraft}
                onChange={(e) => setDetailsDraft(e.target.value)}
                placeholder="Share numbers, client expectations, blockers, or decisions needed from co-owners..."
                className="studio-input !py-2 text-xs font-medium resize-y"
              />
            </div>
          </div>

          {formError && (
            <p role="alert" className="text-xs font-bold text-[#DC2626]">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#14121E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={pinnedDraft}
                  onChange={(e) => setPinnedDraft(e.target.checked)}
                  className="h-4 w-4 rounded border-2 border-[#14121E] accent-[#14121E]"
                />
                Pin at top
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#14121E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={pushCreateDraft}
                  onChange={(e) => setPushCreateDraft(e.target.checked)}
                  className="h-4 w-4 rounded border-2 border-[#14121E] accent-[#14121E]"
                />
                Push on Create
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#14121E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={pushUpdateDraft}
                  onChange={(e) => setPushUpdateDraft(e.target.checked)}
                  className="h-4 w-4 rounded border-2 border-[#14121E] accent-[#14121E]"
                />
                Push on Update
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="studio-btn-outline px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="studio-btn-primary px-4 py-1.5 text-xs whitespace-nowrap shrink-0"
              >
                <Send className="h-3.5 w-3.5 text-[#D7FF40]" />
                {submitting ? 'Posting & Pushing...' : 'Post Live & Push'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filter Tabs, Priority Filter, Department Selection & Search */}
      <div className="px-3.5 py-3 sm:px-5 bg-[#F5F2EB] border-b-2 border-[#14121E] space-y-2.5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
          <div
            role="tablist"
            aria-label="Filter owner important notes"
            className="flex flex-nowrap items-center justify-between sm:justify-start gap-0.5 sm:gap-1 rounded-xl border-2 border-[#14121E] bg-white p-1 w-full xl:w-auto overflow-x-auto no-scrollbar"
          >
            {filterTabs.map((tab) => {
              const active = filterTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilterTab(tab.id)}
                  className={`rounded-lg px-1.5 sm:px-2.5 py-1.5 sm:py-1 text-[10px] sm:text-xs font-extrabold transition whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-0.5 sm:gap-1 min-h-[34px] sm:min-h-0 ${
                    active
                      ? 'bg-[#14121E] text-[#D7FF40]'
                      : 'text-[#14121E] hover:bg-[#F5F2EB]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono text-[9.5px] sm:text-[11px] tabular-nums opacity-85">
                    ({tab.count})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-nowrap items-center gap-2 w-full xl:w-auto">
            <select
              aria-label="Filter important notes by priority level"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as OwnerNotePriorityLevel | 'all')}
              className="studio-input !w-full sm:!w-44 !py-2 sm:!py-1.5 text-xs font-bold bg-white min-h-[40px] sm:min-h-0"
            >
              <option value="all">All Priorities (P1–P4)</option>
              {OWNER_NOTE_PRIORITIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter important notes by department"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as OwnerNoteCategory | 'all')}
              className="studio-input !w-full sm:!w-44 !py-2 sm:!py-1.5 text-xs font-bold bg-white min-h-[40px] sm:min-h-0"
            >
              <option value="all">All Departments ({notesForDepartmentCount.length})</option>
              {departmentCounts.map((entry) => (
                <option key={entry.category} value={entry.category}>
                  {entry.category}
                  {entry.count > 0 ? ` (${entry.count})` : ''}
                </option>
              ))}
            </select>

            <div className="relative col-span-2 sm:w-52">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#58546B]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes & replies..."
                aria-label="Search owner important notes"
                className="studio-input !pl-8 !pr-8 !py-2 sm:!py-1.5 text-xs bg-white min-h-[40px] sm:min-h-0"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear note search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded text-[#58546B] hover:text-[#14121E]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Quick Department Filter Buttons */}
        <div
          role="group"
          aria-label="Quick filter important notes by department"
          className="flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            aria-pressed={categoryFilter === 'all'}
            className={`rounded-lg border border-[#14121E] px-2.5 py-1 text-[11px] font-extrabold transition whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
              categoryFilter === 'all'
                ? 'bg-[#14121E] text-[#D7FF40]'
                : 'bg-white text-[#14121E] hover:bg-[#FFFBF4]'
            }`}
          >
            All Departments
          </button>
          {quickFilterCategories.map((entry) => {
            const isSelected =
              categoryFilter !== 'all' &&
              categoryFilter.toLowerCase() === entry.category.toLowerCase();
            return (
              <button
                key={entry.category}
                type="button"
                onClick={() =>
                  setCategoryFilter((prev) =>
                    prev !== 'all' && prev.toLowerCase() === entry.category.toLowerCase()
                      ? 'all'
                      : entry.category,
                  )
                }
                aria-pressed={isSelected}
                className={`rounded-lg border border-[#14121E] px-2.5 py-1 text-[11px] font-extrabold transition whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                  isSelected
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'bg-white text-[#14121E] hover:bg-[#FFFBF4]'
                }`}
              >
                <span>{entry.category}</span>
                {entry.count > 0 && (
                  <span className="font-mono text-[10px] tabular-nums opacity-80">
                    ({entry.count})
                  </span>
                )}
              </button>
            );
          })}
          {canManageNotes && (
            <button
              type="button"
              onClick={() => {
                setTagsDrawerOpen(true);
                setPhonesDrawerOpen(false);
                setHistoryDrawerOpen(false);
              }}
              className="rounded-lg border border-dashed border-[#14121E]/50 bg-transparent px-2.5 py-1 text-[11px] font-extrabold text-[#58546B] hover:border-[#14121E] hover:text-[#14121E] transition whitespace-nowrap shrink-0 inline-flex items-center gap-1"
            >
              <Plus className="h-3 w-3" />
              Custom Tag
            </button>
          )}
        </div>
      </div>

      {/* Priority Listings & Live Discussion Stream */}
      <div className={`divide-y-2 divide-[#14121E]/15 ${compact ? 'max-h-[480px] overflow-y-auto' : ''}`}>
        {filteredNotes.length === 0 ? (
          <div className="p-6 sm:p-8 text-center space-y-3">
            <p className="font-display text-sm font-extrabold text-[#14121E]">
              {notes.length === 0
                ? 'No Important Notes or Urgent Alerts yet'
                : 'No important notes match the current filter'}
            </p>
            <p className="text-xs text-[#58546B] max-w-lg mx-auto">
              {notes.length === 0
                ? canManageNotes
                  ? 'Post urgent business tasks, client escalations, or minor updates with P1–P4 priorities. Every create and update triggers live App & Owner Phone push alerts.'
                  : 'Urgent alerts and minor company updates posted by Agency Owners will appear here live for the entire team.'
                : 'Switch filter tabs or clear the search text to view other Important Notes.'}
            </p>
            {notes.length === 0 ? (
              canManageNotes && onCreateNote ? (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openComposerWithSeverity('urgent')}
                    className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#DC2626] px-3.5 py-2 text-xs font-extrabold text-white shadow-[2px_2px_0_#14121E] hover:brightness-110 transition whitespace-nowrap"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Post First P1 Urgent Work
                  </button>
                  <button
                    type="button"
                    onClick={() => openComposerWithSeverity('minor')}
                    className="studio-btn-pop px-3.5 py-2 text-xs whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Post Minor Update
                  </button>
                </div>
              ) : null
            ) : (
              <button
                type="button"
                onClick={() => {
                  setFilterTab('all');
                  setPriorityFilter('all');
                  setCategoryFilter('all');
                  setSearchQuery('');
                }}
                className="studio-btn-outline px-3 py-1.5 text-xs"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          filteredNotes.map((note) => {
            const isResolved = note.status === 'resolved';
            const isUrgent = note.severity === 'urgent';
            const priorityLevel = resolveOwnerNotePriority(note);
            const priorityMeta = getOwnerPriorityMeta(priorityLevel);
            const queueRank = priorityRankById.get(note.id);
            const replies = Array.isArray(note.discussionLog) ? note.discussionLog : [];
            const isThreadOpen =
              expandedThreadId === note.id || (isUrgent && !isResolved && replies.length > 0);
            const isEditing = editingNoteId === note.id;
            const replyText = replyDrafts[note.id] ?? '';

            return (
              <article
                key={note.id}
                className={`p-3.5 sm:p-5 space-y-3 transition ${
                  isResolved
                    ? 'bg-[#F8FAFC]'
                    : priorityLevel === 'p1_critical' || isUrgent
                      ? 'bg-[#FFF5F5]'
                      : priorityLevel === 'p2_high'
                        ? 'bg-[#FFFBF2]'
                        : 'bg-white'
                }`}
              >
                {/* Top Metadata Header Row */}
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[11px] font-extrabold">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {!isResolved && queueRank !== undefined && (
                      <span className="inline-flex items-center rounded-md border border-[#14121E] bg-[#14121E] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#D7FF40] tabular-nums">
                        #{queueRank}
                      </span>
                    )}

                    <span
                      className={`inline-flex items-center rounded-md border border-[#14121E] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${
                        isResolved
                          ? 'bg-[#E2E8F0] text-[#475569]'
                          : PRIORITY_BADGE_CLASS[priorityLevel]
                      }`}
                    >
                      {priorityMeta.shortLabel}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 rounded-md border border-[#14121E] px-2 py-0.5 uppercase tracking-wider ${
                        isResolved
                          ? 'bg-[#ECFDF5] text-[#065F46]'
                          : isUrgent
                            ? 'bg-[#DC2626] text-white'
                            : 'bg-[#FEF3C7] text-[#92400E]'
                      }`}
                    >
                      {isResolved ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : isUrgent ? (
                        <AlertTriangle className="h-3 w-3" />
                      ) : (
                        <Info className="h-3 w-3" />
                      )}
                      {isResolved ? 'Resolved' : isUrgent ? 'Urgent' : 'Minor'}
                    </span>

                    {note.pinned && !isResolved && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#7C3AED]">
                        <Pin className="h-3 w-3" />
                        Pinned
                      </span>
                    )}

                    <span className="text-[#14121E] font-bold">{note.category}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold text-[#58546B]">
                    <span className="text-[#14121E] font-bold">By {note.createdBy}</span>
                    {note.targetOwner && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>For {note.targetOwner}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatRelativeActivityTime(note.updatedAtMs)}
                    </span>
                  </div>
                </div>

                {/* Main Full-Width Content */}
                <div className="min-w-0 space-y-1.5">
                  {isEditing ? (
                    <div className="space-y-2.5 rounded-xl border-2 border-[#14121E] bg-white p-3.5">
                      <input
                        type="text"
                        maxLength={160}
                        value={editTitleDraft}
                        onChange={(e) => setEditTitleDraft(e.target.value)}
                        aria-label="Edit important note title"
                        className="studio-input !py-2 text-sm font-bold"
                      />
                      <textarea
                        rows={2}
                        maxLength={1200}
                        value={editDetailsDraft}
                        onChange={(e) => setEditDetailsDraft(e.target.value)}
                        aria-label="Edit important note details"
                        className="studio-input !py-2 text-xs font-medium"
                      />
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
                          <select
                            aria-label="Edit priority level"
                            value={editPriorityDraft}
                            onChange={(e) =>
                              setEditPriorityDraft(e.target.value as OwnerNotePriorityLevel)
                            }
                            className="studio-input !w-full sm:!w-auto !py-1.5 text-xs font-bold min-h-[38px] sm:min-h-0"
                          >
                            {OWNER_NOTE_PRIORITIES.map((p) => (
                              <option key={p.value} value={p.value}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label="Edit alert type"
                            value={editSeverityDraft}
                            onChange={(e) =>
                              setEditSeverityDraft(e.target.value as OwnerNoteSeverity)
                            }
                            className="studio-input !w-full sm:!w-auto !py-1.5 text-xs font-bold min-h-[38px] sm:min-h-0"
                          >
                            <option value="urgent">Urgent</option>
                            <option value="minor">Minor</option>
                          </select>
                          <select
                            aria-label="Edit department tag"
                            value={editCategoryDraft}
                            onChange={(e) =>
                              setEditCategoryDraft(e.target.value as OwnerNoteCategory)
                            }
                            className="studio-input !w-full sm:!w-auto !py-1.5 text-xs font-bold min-h-[38px] sm:min-h-0"
                          >
                            {collectOwnerNoteCategories(
                              [{ category: editCategoryDraft }],
                              allCategories,
                              OWNER_NOTE_CATEGORIES,
                            ).map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setEditingNoteId(null)}
                            className="studio-btn-outline px-3 py-1.5 text-xs justify-center min-h-[38px] sm:min-h-0"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveNoteEdit(note.id)}
                            className="studio-btn-primary px-3.5 py-1.5 text-xs justify-center min-h-[38px] sm:min-h-0"
                          >
                            Save &amp; Push Update
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <h3
                        className={`font-display text-sm sm:text-base font-extrabold leading-snug ${
                          isResolved ? 'text-[#58546B] line-through' : 'text-[#14121E]'
                        }`}
                      >
                        {note.title}
                      </h3>

                      {note.details && (
                        <p className="text-xs sm:text-sm text-[#322E44] leading-relaxed whitespace-pre-line max-w-4xl">
                          {note.details}
                        </p>
                      )}
                    </>
                  )}

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-[#58546B] pt-0.5">
                    <span>
                      Handler:{' '}
                      <strong className="text-[#14121E]">
                        {note.handledBy || 'Unclaimed (Any Owner)'}
                      </strong>
                    </span>
                    {note.resolvedBy && isResolved && (
                      <span>
                        · Resolved by <strong className="text-[#065F46]">{note.resolvedBy}</strong>
                      </span>
                    )}
                    {note.lastPushSummary && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#0D9488]">
                        <BellRing className="h-3 w-3 shrink-0" />
                        {note.lastPushSummary}
                      </span>
                    )}
                  </div>
                </div>

                {/* Bottom Aligned Action Toolbar */}
                <div className="pt-2.5 border-t border-[#14121E]/10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
                  {/* Primary Workflow Actions */}
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5">
                    {canManageNotes && onUpdateNote && !isResolved && (
                      <select
                        aria-label={`Set priority for "${note.title}"`}
                        value={priorityLevel}
                        onChange={(e) =>
                          void onUpdateNote(note.id, {
                            priorityLevel: e.target.value as OwnerNotePriorityLevel,
                          })
                        }
                        className="rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 text-[11px] font-extrabold text-[#14121E] w-full sm:w-auto"
                      >
                        {OWNER_NOTE_PRIORITIES.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.code}
                          </option>
                        ))}
                      </select>
                    )}

                    {canManageNotes && onUpdateNote && !isResolved && (
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateNote(note.id, {
                            status: 'acknowledged',
                            handledBy: currentOwnerName || 'Owner',
                          })
                        }
                        aria-label={`Handle "${note.title}"`}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 text-[11px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition whitespace-nowrap shrink-0"
                      >
                        <UserCheck className="h-3 w-3 shrink-0" />
                        {note.handledBy === currentOwnerName ? 'Handling' : 'Claim / Handle'}
                      </button>
                    )}

                    {canManageNotes &&
                      onUpdateNote &&
                      (isResolved ? (
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateNote(note.id, {
                              status: 'open',
                              resolvedBy: '',
                            })
                          }
                          aria-label={`Reopen "${note.title}"`}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 text-[11px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition whitespace-nowrap shrink-0"
                        >
                          <RotateCcw className="h-3 w-3 shrink-0" />
                          Reopen
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateNote(note.id, {
                              status: 'resolved',
                              handledBy: note.handledBy || currentOwnerName || 'Owner',
                              resolvedBy: currentOwnerName || 'Owner',
                            })
                          }
                          aria-label={`Mark "${note.title}" resolved`}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#10B981] px-2.5 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 text-[11px] font-extrabold text-[#14121E] hover:brightness-105 transition whitespace-nowrap shrink-0"
                        >
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          Resolve
                        </button>
                      ))}

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedThreadId((prev) => (prev === note.id ? null : note.id))
                      }
                      aria-expanded={isThreadOpen}
                      aria-label={`Discuss "${note.title}"`}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 text-[11px] font-extrabold text-[#14121E] hover:bg-[#F5F2EB] transition whitespace-nowrap shrink-0"
                    >
                      <MessageSquare className="h-3 w-3 shrink-0" />
                      Discuss ({replies.length})
                    </button>
                  </div>

                  {/* Secondary Management Actions (Owners Only) */}
                  {canManageNotes && onUpdateNote && onDeleteNote && (
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEditingNote(note)}
                        aria-label={`Edit "${note.title}"`}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 text-[11px] font-extrabold text-[#14121E] hover:bg-[#F5F2EB] transition whitespace-nowrap shrink-0"
                      >
                        <Pencil className="h-3 w-3 shrink-0" />
                        Edit
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateNote(note.id, {
                            severity: isUrgent ? 'minor' : 'urgent',
                          })
                        }
                        aria-label={`Switch "${note.title}" to ${isUrgent ? 'Minor' : 'Urgent'}`}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 text-[11px] font-extrabold text-[#14121E] hover:bg-[#F5F2EB] transition whitespace-nowrap shrink-0"
                      >
                        {isUrgent ? 'Make Minor' : 'Make Urgent'}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateNote(note.id, {
                            pinned: !note.pinned,
                          })
                        }
                        aria-label={`${note.pinned ? 'Unpin' : 'Pin'} "${note.title}"`}
                        className={`inline-flex items-center justify-center gap-1 rounded-lg border-2 border-[#14121E] px-2.5 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 text-[11px] font-extrabold transition whitespace-nowrap shrink-0 ${
                          note.pinned
                            ? 'bg-[#EDE9FE] text-[#4C1D95]'
                            : 'bg-white text-[#14121E] hover:bg-[#F5F2EB]'
                        }`}
                      >
                        <Pin className="h-3 w-3 shrink-0" />
                        {note.pinned ? 'Pinned' : 'Pin'}
                      </button>

                      <ConfirmDeleteButton
                        ariaLabel={`Delete "${note.title}"`}
                        label="Delete"
                        confirmLabel="Confirm"
                        onConfirm={() => onDeleteNote(note.id)}
                        size="xs"
                        className="px-2.5 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 !text-[11px] justify-center"
                      />
                    </div>
                  )}
                </div>

                {/* Inline Team & Owner Discussion Thread */}
                {isThreadOpen && (
                  <div className="mt-2 pt-3 border-t border-[#14121E]/15 space-y-2.5">
                    {replies.length > 0 && (
                      <div className="space-y-1.5">
                        {replies.map((entry, idx) => {
                          const parsed = parseOwnerDiscussionEntry(entry);
                          return (
                            <div
                              key={`${note.id}_rep_${idx}`}
                              className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-lg border border-[#14121E]/15 bg-white px-3 py-1.5 text-xs"
                            >
                              <span className="font-extrabold text-[#14121E]">
                                {parsed.author}
                              </span>
                              {parsed.timeLabel && (
                                <span className="font-mono text-[11px] tabular-nums text-[#58546B]">
                                  {parsed.timeLabel}
                                </span>
                              )}
                              <span className="text-[#322E44] break-words">
                                {parsed.text}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {onReplyNote && (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <input
                          type="text"
                          maxLength={170}
                          value={replyText}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [note.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSendReply(note.id);
                            }
                          }}
                          placeholder={
                            canManageNotes
                              ? 'Reply to thread (auto-pushes to Owners)...'
                              : 'Reply with a team update...'
                          }
                          aria-label={`Reply to "${note.title}"`}
                          className="studio-input !py-2 sm:!py-1.5 text-xs bg-white flex-1 min-h-[40px] sm:min-h-0"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSendReply(note.id)}
                          disabled={!replyText.trim()}
                          className="studio-btn-primary px-3.5 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs justify-center whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          <Send className="h-3 w-3 text-[#D7FF40]" />
                          Send Update
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
};
