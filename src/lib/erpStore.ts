import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, recordDiagnosticError } from './firebase';
import { createEmptyDataset, type ErpDataset } from '../data/demoSeed';
import type {
  AttendanceLog,
  AutomationFlow,
  CalendarEvent,
  Campaign,
  ChatterLog,
  Client,
  ClientMessage,
  CommsBroadcast,
  CreativeAsset,
  Deal,
  DeliverableTask,
  EmployeeActivationRecord,
  EmployeeLeadSubmission,
  EmployeePdfDocument,
  EmployeeProfile,
  Expense,
  FollowUpReminder,
  HelpdeskTicket,
  Invoice,
  KnowledgeDoc,
  LeadContact,
  LeadRoutingRule,
  LeaveRequest,
  MediaPlanRow,
  NpsSurveyResponse,
  OwnerNote,
  OwnerPhoneTarget,
  QuotaCounters,
  Quotation,
  RecruitmentCandidate,
  RecurringExpense,
  SalesPerformanceRecord,
  StudioThemeId,
  TeamMember,
  TimeEntry,
  UserProfile,
  UtmLink,
  VaultFile,
  WorkspaceAccess,
  WorkspaceRole,
  WorkspaceSettings,
} from '../types/erp';
import { buildWorkspaceAccessId, isValidEmailAddress, normalizeEmail } from '../utils/erpCalculations';
import { normalizeAgencyBrandName } from '../utils/workspaceTabs';
import {
  ALL_COLLECTIONS,
  DEFAULT_COLLECTION_LIMIT,
  isHighGrowthCollection,
  type CollectionKey,
} from '../utils/collectionRouting';
import { extractFirebaseErrorCode } from '../utils/diagnostics';

export { ALL_COLLECTIONS, type CollectionKey };
const MAX_DOCS_PER_COLLECTION = DEFAULT_COLLECTION_LIMIT;

export interface LoadedWorkspaceResult {
  dataset: ErpDataset;
  settings: WorkspaceSettings;
}

const VALID_THEMES: StudioThemeId[] = ['pop', 'acid', 'sunset'];

function coerceTheme(val: unknown): StudioThemeId {
  return VALID_THEMES.includes(val as StudioThemeId) ? (val as StudioThemeId) : 'pop';
}

function toMillis(val: unknown): number | null {
  if (!val) return null;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    const fn = (val as { toMillis?: unknown }).toMillis;
    if (typeof fn === 'function') {
      try {
        const ms = fn.call(val);
        return typeof ms === 'number' && Number.isFinite(ms) ? ms : null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function extractDocTimestampMs(raw: Record<string, unknown>, fallbackNow: number): number {
  const updatedMs = toMillis(raw.updatedAt);
  const createdMs = toMillis(raw.createdAt);
  if (updatedMs !== null && createdMs !== null) return Math.max(updatedMs, createdMs);
  if (updatedMs !== null) return updatedMs;
  if (createdMs !== null) return createdMs;
  return fallbackNow;
}

function stripClientMetaFields<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (key === 'updatedAtMs' || val === undefined) continue;
    cleaned[key] = val;
  }
  return cleaned;
}

function mapWorkspaceAccessDoc(id: string, raw: Record<string, unknown>): WorkspaceAccess {
  return {
    id,
    ownerId: String(raw.ownerId ?? ''),
    memberEmail: String(raw.memberEmail ?? ''),
    memberName: String(raw.memberName ?? ''),
    role: (raw.role ?? 'client_viewer') as WorkspaceAccess['role'],
    assignedClientIds: Array.isArray(raw.assignedClientIds)
      ? raw.assignedClientIds.map(String)
      : [],
    allowedSections: Array.isArray(raw.allowedSections)
      ? (raw.allowedSections.map(String) as WorkspaceAccess['allowedSections'])
      : undefined,
    status: (raw.status ?? 'invited') as WorkspaceAccess['status'],
    agencyName: normalizeAgencyBrandName(String(raw.agencyName ?? ''), 'Desi Muchads'),
  };
}

export async function fetchAccessibleWorkspaces(
  email: string,
  onQuota: (delta: Partial<QuotaCounters>) => void,
  hintWorkspaceIds: string[] = ['desi_muchads_hq'],
): Promise<WorkspaceAccess[]> {
  const emailLower = normalizeEmail(email);
  if (!isValidEmailAddress(emailLower)) return [];

  const foundById = new Map<string, WorkspaceAccess>();
  let listError: unknown = null;

  try {
    const q = query(
      collection(db, 'workspaceAccess'),
      where('memberEmail', '==', emailLower),
      limit(25),
    );
    const snap = await getDocs(q);
    onQuota({ reads: Math.max(1, snap.size) });
    for (const docSnap of snap.docs) {
      const mapped = mapWorkspaceAccessDoc(docSnap.id, docSnap.data());
      if (mapped.ownerId.length > 0) {
        foundById.set(mapped.id, mapped);
      }
    }
  } catch (error) {
    listError = error;
    recordDiagnosticError({
      source: 'firebase',
      code: extractFirebaseErrorCode(error),
      target: 'workspaceAccess/list',
      error,
    });
  }

  // Always check deterministic workspaceAccess/${hintOwnerId}__${emailLower} documents via direct
  // `allow get` for any hinted workspace not yet in results (resilient even if list queries fail).
  const uniqueHints = Array.from(
    new Set(
      ['desi_muchads_hq', ...hintWorkspaceIds]
        .map((id) => id.trim())
        .filter((id) => id.length > 0),
    ),
  );

  let directSucceeded = false;
  for (const hintOwnerId of uniqueHints) {
    const expectedId = buildWorkspaceAccessId(hintOwnerId, emailLower);
    if (foundById.has(expectedId)) {
      directSucceeded = true;
      continue;
    }
    try {
      const directSnap = await getDoc(doc(db, 'workspaceAccess', expectedId));
      onQuota({ reads: 1 });
      directSucceeded = true;
      if (directSnap.exists()) {
        const mapped = mapWorkspaceAccessDoc(directSnap.id, directSnap.data());
        if (mapped.ownerId.length > 0) {
          foundById.set(mapped.id, mapped);
        }
      }
    } catch (directErr) {
      recordDiagnosticError({
        source: 'firebase',
        code: extractFirebaseErrorCode(directErr),
        target: `workspaceAccess/${expectedId}`,
        error: directErr,
      });
    }
  }

  if (foundById.size === 0 && listError && !directSucceeded) {
    handleFirestoreError(listError, OperationType.LIST, 'workspaceAccess');
  }

  return Array.from(foundById.values());
}

export interface RealtimeUserAccessCallbacks {
  onAccessList: (memberships: WorkspaceAccess[], meta: SnapshotSyncMeta) => void;
  onQuota: (delta: Partial<QuotaCounters>) => void;
  onError: (error: unknown) => void;
}

/**
 * Subscribes in real time to the signed-in user's `workspaceAccess` documents so any
 * role promotion/demotion, section toggle, assigned-client change, or revocation made
 * by an owner/admin takes effect instantaneously on all open Mobile & PC sessions.
 */
export function subscribeToUserWorkspaceAccess(
  memberEmail: string,
  callbacks: RealtimeUserAccessCallbacks,
): () => void {
  const emailLower = normalizeEmail(memberEmail);
  if (!isValidEmailAddress(emailLower)) {
    return () => {};
  }

  const q = query(
    collection(db, 'workspaceAccess'),
    where('memberEmail', '==', emailLower),
    limit(25),
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      const memberships: WorkspaceAccess[] = snap.docs
        .map((docSnap) => {
          const raw = docSnap.data();
          return {
            id: docSnap.id,
            ownerId: String(raw.ownerId ?? ''),
            memberEmail: String(raw.memberEmail ?? ''),
            memberName: String(raw.memberName ?? ''),
            role: (raw.role ?? 'client_viewer') as WorkspaceAccess['role'],
            assignedClientIds: Array.isArray(raw.assignedClientIds)
              ? raw.assignedClientIds.map(String)
              : [],
            allowedSections: Array.isArray(raw.allowedSections)
              ? (raw.allowedSections.map(String) as WorkspaceAccess['allowedSections'])
              : undefined,
            status: (raw.status ?? 'invited') as WorkspaceAccess['status'],
            agencyName: normalizeAgencyBrandName(String(raw.agencyName ?? ''), 'Desi Muchads'),
          };
        })
        .filter((m) => m.ownerId.length > 0);

      if (!snap.metadata.fromCache) {
        const changed = snap.docChanges().length;
        if (changed > 0) {
          callbacks.onQuota({ reads: changed });
        }
      }

      callbacks.onAccessList(memberships, {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      });
    },
    (error) => {
      callbacks.onError(error);
    },
  );
}

export async function loadWorkspaceFromFirestore(
  workspaceOwnerId: string,
  callerUid: string,
  callerEmail: string,
  callerDisplayName: string,
  onQuota: (delta: Partial<QuotaCounters>) => void,
  canReadAllEmployeeProfiles = true,
  canReadOwnerNotes = true,
  initialCollections: CollectionKey[] = [],
): Promise<LoadedWorkspaceResult> {
  const isOwnWorkspace = workspaceOwnerId === callerUid;
  const safeCallerEmail =
    callerEmail && callerEmail.trim().length >= 3
      ? callerEmail.trim().slice(0, 160)
      : 'owner@agency.local';
  const safeCallerName =
    callerDisplayName && callerDisplayName.trim().length >= 1
      ? callerDisplayName.trim().slice(0, 100)
      : 'Agency Owner';

  let profile: UserProfile = {
    id: workspaceOwnerId,
    displayName: safeCallerName,
    email: safeCallerEmail,
    agencyName: 'Desi Muchads',
    currency: 'INR',
    defaultTaxRate: 18,
    targetUtilization: 78,
    seededDemo: false,
  };

  // 1. Load private user profile for the caller's own UID (strict PII isolation)
  const userRef = doc(db, 'users', callerUid);
  try {
    const userSnap = await getDoc(userRef);
    onQuota({ reads: 1 });
    if (userSnap.exists()) {
      const d = userSnap.data();
      profile = {
        id: workspaceOwnerId,
        displayName: String(d.displayName ?? safeCallerName),
        email: String(d.email ?? safeCallerEmail),
        agencyName: normalizeAgencyBrandName(String(d.agencyName ?? ''), 'Desi Muchads'),
        currency: (d.currency ?? 'INR') as UserProfile['currency'],
        defaultTaxRate: Number(d.defaultTaxRate ?? 18),
        targetUtilization: Number(d.targetUtilization ?? 78),
        seededDemo: Boolean(d.seededDemo),
      };
    } else {
      await setDoc(userRef, {
        displayName: profile.displayName,
        email: profile.email,
        agencyName: profile.agencyName,
        currency: profile.currency,
        defaultTaxRate: profile.defaultTaxRate,
        targetUtilization: profile.targetUtilization,
        seededDemo: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onQuota({ writes: 1 });
    }
  } catch (error) {
    if (isOwnWorkspace) {
      handleFirestoreError(error, OperationType.GET, `users/${callerUid}`);
    }
  }

  // 2. Load shared non-PII workspaceSettings/{workspaceOwnerId}
  let settings: WorkspaceSettings = {
    ownerId: workspaceOwnerId,
    agencyName: profile.agencyName,
    currency: profile.currency,
    defaultTaxRate: profile.defaultTaxRate,
    targetUtilization: profile.targetUtilization,
    mrrGoal: 500000,
    studioTheme: 'pop',
  };

  const settingsRef = doc(db, 'workspaceSettings', workspaceOwnerId);
  try {
    const settingsSnap = await getDoc(settingsRef);
    onQuota({ reads: 1 });
    if (settingsSnap.exists()) {
      const s = settingsSnap.data();
      settings = {
        ownerId: workspaceOwnerId,
        agencyName: normalizeAgencyBrandName(String(s.agencyName ?? ''), profile.agencyName),
        currency: (s.currency ?? profile.currency) as UserProfile['currency'],
        defaultTaxRate: Number(s.defaultTaxRate ?? profile.defaultTaxRate),
        targetUtilization: Number(s.targetUtilization ?? profile.targetUtilization),
        mrrGoal: Number(s.mrrGoal ?? 0),
        studioTheme: coerceTheme(s.studioTheme),
        ...(typeof s.gstin === 'string' ? { gstin: s.gstin } : {}),
        ...(typeof s.upiId === 'string' ? { upiId: s.upiId } : {}),
        ...(typeof s.bankDetails === 'string' ? { bankDetails: s.bankDetails } : {}),
        ...(typeof s.agencyAddress === 'string' ? { agencyAddress: s.agencyAddress } : {}),
        ...(typeof s.agencyPhone === 'string' ? { agencyPhone: s.agencyPhone } : {}),
      };
      profile = {
        ...profile,
        agencyName: settings.agencyName,
        currency: settings.currency,
        defaultTaxRate: settings.defaultTaxRate,
        targetUtilization: settings.targetUtilization,
      };
    } else if (canReadAllEmployeeProfiles) {
      // Best-effort creation by owner/admin; non-admin accounts fall back to defaults gracefully
      await setDoc(settingsRef, {
        ownerId: workspaceOwnerId,
        agencyName: settings.agencyName,
        currency: settings.currency,
        defaultTaxRate: settings.defaultTaxRate,
        targetUtilization: settings.targetUtilization,
        mrrGoal: settings.mrrGoal,
        studioTheme: settings.studioTheme,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onQuota({ writes: 1 });
    }
  } catch (error) {
    if (isOwnWorkspace) {
      handleFirestoreError(error, OperationType.GET, `workspaceSettings/${workspaceOwnerId}`);
    }
  }

  // 3. Load only explicitly requested ERP collections at startup (by default none, letting
  // the lazy per-module realtime controller fetch ONLY active tabs so daily reads stay minimal).
  const initialSet = new Set<CollectionKey>(initialCollections);
  const callerEmailLower = normalizeEmail(callerEmail);
  const fetchCollection = async <T extends { id: string }>(colName: CollectionKey): Promise<T[]> => {
    if (!initialSet.has(colName)) {
      return [];
    }
    try {
      if (colName === 'ownerPhoneTargets' && !canReadAllEmployeeProfiles) {
        return [];
      }
      if (colName === 'ownerNotes' && !canReadOwnerNotes) {
        return [];
      }
      // Strict PII query compliance: non-admin employees query ONLY their own email on employeeProfiles & attendanceLogs
      const q =
        colName === 'employeeProfiles' && !canReadAllEmployeeProfiles
          ? isValidEmailAddress(callerEmailLower)
            ? query(
                collection(db, colName),
                where('ownerId', '==', workspaceOwnerId),
                where('email', '==', callerEmailLower),
                limit(5),
              )
            : null
          : colName === 'attendanceLogs' && !canReadAllEmployeeProfiles
            ? isValidEmailAddress(callerEmailLower)
              ? query(
                  collection(db, colName),
                  where('ownerId', '==', workspaceOwnerId),
                  where('userEmail', '==', callerEmailLower),
                  limit(DEFAULT_COLLECTION_LIMIT),
                )
              : null
            : query(
                collection(db, colName),
                where('ownerId', '==', workspaceOwnerId),
                limit(MAX_DOCS_PER_COLLECTION),
              );
      if (!q) return [];
      const snap = await getDocs(q);
      onQuota({ reads: Math.max(1, snap.size) });
      const nowFallback = Date.now();
      return snap.docs
        .map((docSnap) => {
          const raw = docSnap.data();
          const sortMs = extractDocTimestampMs(raw, nowFallback);
          const { createdAt: _c, updatedAt: _u, ...rest } = raw;
          const record =
            colName === 'chatterLogs' || colName === 'ownerNotes'
              ? { id: docSnap.id, ...rest, updatedAtMs: sortMs }
              : { id: docSnap.id, ...rest };
          return { record: record as unknown as T, sortMs };
        })
        .sort((a, b) => b.sortMs - a.sortMs)
        .map((entry) => entry.record);
    } catch (error) {
      if (
        colName === 'employeeProfiles' ||
        colName === 'ownerNotes' ||
        colName === 'ownerPhoneTargets' ||
        colName === 'attendanceLogs' ||
        colName === 'recruitmentCandidates' ||
        colName === 'commsBroadcasts' ||
        colName === 'npsSurveys' ||
        colName === 'leadRoutingRules' ||
        colName === 'employeeLeadSubmissions'
      ) {
        // Non-fatal fallback if caller is not an internal member/admin/owner
        return [];
      }
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  };

  const [
    clients,
    deals,
    quotations,
    campaigns,
    automations,
    tasks,
    teamMembers,
    leaveRequests,
    timeEntries,
    invoices,
    expenses,
    tickets,
    knowledgeDocs,
    chatterLogs,
    workspaceRoles,
    utmLinks,
    creativeAssets,
    mediaPlans,
    calendarEvents,
    recurringExpenses,
    leadContacts,
    employeeProfiles,
    salesPerformance,
    followUpReminders,
    ownerNotes,
    ownerPhoneTargets,
    vaultFiles,
    attendanceLogs,
    clientMessages,
    recruitmentCandidates,
    commsBroadcasts,
    npsSurveys,
    leadRoutingRules,
    employeeLeadSubmissions,
  ] = await Promise.all([
    fetchCollection<Client>('clients'),
    fetchCollection<Deal>('deals'),
    fetchCollection<Quotation>('quotations'),
    fetchCollection<Campaign>('campaigns'),
    fetchCollection<AutomationFlow>('automations'),
    fetchCollection<DeliverableTask>('tasks'),
    fetchCollection<TeamMember>('teamMembers'),
    fetchCollection<LeaveRequest>('leaveRequests'),
    fetchCollection<TimeEntry>('timeEntries'),
    fetchCollection<Invoice>('invoices'),
    fetchCollection<Expense>('expenses'),
    fetchCollection<HelpdeskTicket>('tickets'),
    fetchCollection<KnowledgeDoc>('knowledgeDocs'),
    fetchCollection<ChatterLog>('chatterLogs'),
    fetchCollection<WorkspaceRole>('workspaceRoles'),
    fetchCollection<UtmLink>('utmLinks'),
    fetchCollection<CreativeAsset>('creativeAssets'),
    fetchCollection<MediaPlanRow>('mediaPlans'),
    fetchCollection<CalendarEvent>('calendarEvents'),
    fetchCollection<RecurringExpense>('recurringExpenses'),
    fetchCollection<LeadContact>('leadContacts'),
    fetchCollection<EmployeeProfile>('employeeProfiles'),
    fetchCollection<SalesPerformanceRecord>('salesPerformance'),
    fetchCollection<FollowUpReminder>('followUpReminders'),
    fetchCollection<OwnerNote>('ownerNotes'),
    fetchCollection<OwnerPhoneTarget>('ownerPhoneTargets'),
    fetchCollection<VaultFile>('vaultFiles'),
    fetchCollection<AttendanceLog>('attendanceLogs'),
    fetchCollection<ClientMessage>('clientMessages'),
    fetchCollection<RecruitmentCandidate>('recruitmentCandidates'),
    fetchCollection<CommsBroadcast>('commsBroadcasts'),
    fetchCollection<NpsSurveyResponse>('npsSurveys'),
    fetchCollection<LeadRoutingRule>('leadRoutingRules'),
    fetchCollection<EmployeeLeadSubmission>('employeeLeadSubmissions'),
  ]);

  return {
    settings,
    dataset: {
      profile,
      clients,
      deals,
      quotations,
      campaigns,
      automations,
      tasks,
      teamMembers,
      leaveRequests,
      timeEntries,
      invoices,
      expenses,
      tickets,
      knowledgeDocs,
      chatterLogs,
      workspaceRoles,
      utmLinks,
      creativeAssets,
      mediaPlans,
      calendarEvents,
      recurringExpenses,
      leadContacts,
      employeeProfiles,
      salesPerformance,
      followUpReminders,
      ownerNotes,
      ownerPhoneTargets,
      vaultFiles,
      attendanceLogs,
      clientMessages,
      recruitmentCandidates,
      commsBroadcasts,
      npsSurveys,
      leadRoutingRules,
      employeeLeadSubmissions,
    },
  };
}

/**
 * Performs an explicit on-demand sweep across all workspace collections for Owner disaster-recovery
 * JSON exports so backups include every module even when lazy tab listeners are conserving reads.
 */
export async function exportAllWorkspaceCollectionsForBackup(
  workspaceOwnerId: string,
  profile: UserProfile,
  onQuota: (delta: Partial<QuotaCounters>) => void,
  canReadAdminCollections = true,
): Promise<ErpDataset> {
  const BACKUP_DOC_LIMIT = 1000;
  const fetchFullCollection = async <T extends { id: string }>(colName: CollectionKey): Promise<T[]> => {
    if (
      !canReadAdminCollections &&
      (colName === 'ownerPhoneTargets' || colName === 'employeeProfiles')
    ) {
      return [];
    }
    try {
      const q = query(
        collection(db, colName),
        where('ownerId', '==', workspaceOwnerId),
        limit(BACKUP_DOC_LIMIT),
      );
      const snap = await getDocs(q);
      onQuota({ reads: Math.max(1, snap.size) });
      const nowFallback = Date.now();
      return snap.docs
        .map((docSnap) => {
          const raw = docSnap.data();
          const sortMs = extractDocTimestampMs(raw, nowFallback);
          const { createdAt: _c, updatedAt: _u, ...rest } = raw;
          const record =
            colName === 'chatterLogs' || colName === 'ownerNotes'
              ? { id: docSnap.id, ...rest, updatedAtMs: sortMs }
              : { id: docSnap.id, ...rest };
          return { record: record as unknown as T, sortMs };
        })
        .sort((a, b) => b.sortMs - a.sortMs)
        .map((entry) => entry.record);
    } catch {
      return [];
    }
  };

  const [
    clients,
    deals,
    quotations,
    campaigns,
    automations,
    tasks,
    teamMembers,
    leaveRequests,
    timeEntries,
    invoices,
    expenses,
    tickets,
    knowledgeDocs,
    chatterLogs,
    workspaceRoles,
    utmLinks,
    creativeAssets,
    mediaPlans,
    calendarEvents,
    recurringExpenses,
    leadContacts,
    employeeProfiles,
    salesPerformance,
    followUpReminders,
    ownerNotes,
    ownerPhoneTargets,
    vaultFiles,
    attendanceLogs,
    clientMessages,
    recruitmentCandidates,
    commsBroadcasts,
    npsSurveys,
    leadRoutingRules,
    employeeLeadSubmissions,
  ] = await Promise.all([
    fetchFullCollection<Client>('clients'),
    fetchFullCollection<Deal>('deals'),
    fetchFullCollection<Quotation>('quotations'),
    fetchFullCollection<Campaign>('campaigns'),
    fetchFullCollection<AutomationFlow>('automations'),
    fetchFullCollection<DeliverableTask>('tasks'),
    fetchFullCollection<TeamMember>('teamMembers'),
    fetchFullCollection<LeaveRequest>('leaveRequests'),
    fetchFullCollection<TimeEntry>('timeEntries'),
    fetchFullCollection<Invoice>('invoices'),
    fetchFullCollection<Expense>('expenses'),
    fetchFullCollection<HelpdeskTicket>('tickets'),
    fetchFullCollection<KnowledgeDoc>('knowledgeDocs'),
    fetchFullCollection<ChatterLog>('chatterLogs'),
    fetchFullCollection<WorkspaceRole>('workspaceRoles'),
    fetchFullCollection<UtmLink>('utmLinks'),
    fetchFullCollection<CreativeAsset>('creativeAssets'),
    fetchFullCollection<MediaPlanRow>('mediaPlans'),
    fetchFullCollection<CalendarEvent>('calendarEvents'),
    fetchFullCollection<RecurringExpense>('recurringExpenses'),
    fetchFullCollection<LeadContact>('leadContacts'),
    fetchFullCollection<EmployeeProfile>('employeeProfiles'),
    fetchFullCollection<SalesPerformanceRecord>('salesPerformance'),
    fetchFullCollection<FollowUpReminder>('followUpReminders'),
    fetchFullCollection<OwnerNote>('ownerNotes'),
    fetchFullCollection<OwnerPhoneTarget>('ownerPhoneTargets'),
    fetchFullCollection<VaultFile>('vaultFiles'),
    fetchFullCollection<AttendanceLog>('attendanceLogs'),
    fetchFullCollection<ClientMessage>('clientMessages'),
    fetchFullCollection<RecruitmentCandidate>('recruitmentCandidates'),
    fetchFullCollection<CommsBroadcast>('commsBroadcasts'),
    fetchFullCollection<NpsSurveyResponse>('npsSurveys'),
    fetchFullCollection<LeadRoutingRule>('leadRoutingRules'),
    fetchFullCollection<EmployeeLeadSubmission>('employeeLeadSubmissions'),
  ]);

  return {
    profile,
    clients,
    deals,
    quotations,
    campaigns,
    automations,
    tasks,
    teamMembers,
    leaveRequests,
    timeEntries,
    invoices,
    expenses,
    tickets,
    knowledgeDocs,
    chatterLogs,
    workspaceRoles,
    utmLinks,
    creativeAssets,
    mediaPlans,
    calendarEvents,
    recurringExpenses,
    leadContacts,
    employeeProfiles,
    salesPerformance,
    followUpReminders,
    ownerNotes,
    ownerPhoneTargets,
    vaultFiles,
    attendanceLogs,
    clientMessages,
    recruitmentCandidates,
    commsBroadcasts,
    npsSurveys,
    leadRoutingRules,
    employeeLeadSubmissions,
  };
}

export interface SnapshotSyncMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
  hasMore?: boolean;
  limitApplied?: number;
}

export interface RealtimeWorkspaceCallbacks {
  onCollectionData: (
    colName: CollectionKey,
    items: Record<string, unknown>[],
    meta: SnapshotSyncMeta,
  ) => void;
  onSettingsData: (settings: WorkspaceSettings, meta: SnapshotSyncMeta) => void;
  onQuota: (delta: Partial<QuotaCounters>) => void;
  onError: (path: string, error: unknown) => void;
}

export interface WorkspaceRealtimeOptions {
  callerEmail?: string;
  canReadAllEmployeeProfiles?: boolean;
  canReadOwnerNotes?: boolean;
  isClientViewer?: boolean;
  assignedClientIds?: string[];
}

export interface WorkspaceRealtimeController {
  sync: (
    targetCollections: CollectionKey[],
    collectionLimits?: Partial<Record<CollectionKey, number>>,
  ) => void;
  destroy: () => void;
}

/**
 * Stateful diffed Firestore listener manager. Subscribes only to the active ERP module's
 * collections (plus `workspaceSettings`), cleanly unsubscribing removed collections when switching
 * tabs and applying `orderBy('updatedAt', 'desc'), limit(N)` on high-growth collections.
 */
export function createWorkspaceRealtimeController(
  workspaceOwnerId: string,
  callbacks: RealtimeWorkspaceCallbacks,
  options?: WorkspaceRealtimeOptions,
): WorkspaceRealtimeController {
  const callerEmailLower = normalizeEmail(options?.callerEmail ?? '');
  const canReadAllEmp = options?.canReadAllEmployeeProfiles ?? true;
  const canReadNotes = options?.canReadOwnerNotes ?? true;
  const isClientViewer = options?.isClientViewer ?? false;
  const assignedClientIds = (options?.assignedClientIds ?? [])
    .map((id) => id.trim())
    .filter((id) => id.length > 0)
    .slice(0, 10);
  const activeListeners = new Map<CollectionKey, { queryKey: string; unsub: Unsubscribe }>();
  let destroyed = false;
  let pausedForHiddenTab = false;
  let pauseTimerId: number | null = null;
  let resumeTimerId: number | null = null;
  let lastDesiredCollections: CollectionKey[] = [];
  let lastCollectionLimits: Partial<Record<CollectionKey, number>> = {};

  const detachAllCollectionListeners = () => {
    for (const entry of activeListeners.values()) {
      try {
        entry.unsub();
      } catch {
        // ignore unsubscribe cleanup error
      }
    }
    activeListeners.clear();
  };

  const applySync = (
    targetCollections: CollectionKey[],
    collectionLimits: Partial<Record<CollectionKey, number>> = {},
  ) => {
    if (destroyed || pausedForHiddenTab) return;
    const desired = new Set<CollectionKey>();
    for (const colName of targetCollections) {
      if (colName === 'ownerPhoneTargets' && !canReadAllEmp) continue;
      if (colName === 'ownerNotes' && !canReadNotes) continue;
      if (
        isClientViewer &&
        (colName === 'recruitmentCandidates' ||
          colName === 'commsBroadcasts' ||
          colName === 'npsSurveys' ||
          colName === 'leadRoutingRules' ||
          colName === 'employeeLeadSubmissions')
      ) {
        continue;
      }
      if (colName === 'employeeProfiles' && !canReadAllEmp && !isValidEmailAddress(callerEmailLower)) {
        continue;
      }
      if (colName === 'clientMessages' && isClientViewer && assignedClientIds.length === 0) {
        callbacks.onCollectionData('clientMessages', [], {
          fromCache: false,
          hasPendingWrites: false,
          hasMore: false,
        });
        continue;
      }
      desired.add(colName);
    }

    for (const [colName, entry] of activeListeners.entries()) {
      if (!desired.has(colName)) {
        try {
          entry.unsub();
        } catch {
          // ignore cleanup error
        }
        activeListeners.delete(colName);
      }
    }

    for (const colName of desired) {
      const colLimit = collectionLimits[colName] ?? MAX_DOCS_PER_COLLECTION;
      attachCollectionListener(colName, colLimit, true);
    }
  };

  const onVisibilityChange = () => {
    if (destroyed || typeof document === 'undefined') return;
    if (document.hidden) {
      if (resumeTimerId !== null) {
        window.clearTimeout(resumeTimerId);
        resumeTimerId = null;
      }
      if (pauseTimerId === null && !pausedForHiddenTab) {
        pauseTimerId = window.setTimeout(() => {
          pauseTimerId = null;
          if (!destroyed && document.hidden) {
            pausedForHiddenTab = true;
            detachAllCollectionListeners();
          }
        }, 45_000);
      }
    } else {
      if (pauseTimerId !== null) {
        window.clearTimeout(pauseTimerId);
        pauseTimerId = null;
      }
      if (pausedForHiddenTab && resumeTimerId === null) {
        // Bounded random jitter (150-650ms) prevents thundering-herd burst across 80 concurrent office tabs
        const jitterMs = Math.round(150 + Math.random() * 500);
        resumeTimerId = window.setTimeout(() => {
          resumeTimerId = null;
          if (!destroyed && !document.hidden) {
            pausedForHiddenTab = false;
            applySync(lastDesiredCollections, lastCollectionLimits);
          }
        }, jitterMs);
      }
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  const attachCollectionListener = (
    colName: CollectionKey,
    colLimit: number,
    preferOrderedQuery: boolean,
    preferCompositeEmployeeQuery = true,
  ) => {
    const isEmployeeSelfQuery = colName === 'employeeProfiles' && !canReadAllEmp;
    const isAttendanceSelfQuery = colName === 'attendanceLogs' && !canReadAllEmp;
    const isScopedVaultQuery = colName === 'vaultFiles' && !canReadAllEmp;
    const isClientMessagesScoped = colName === 'clientMessages' && isClientViewer;
    const useOrdered =
      !isEmployeeSelfQuery &&
      !isAttendanceSelfQuery &&
      !isScopedVaultQuery &&
      !isClientMessagesScoped &&
      preferOrderedQuery &&
      isHighGrowthCollection(colName);
    const queryKey = isEmployeeSelfQuery
      ? `${colName}:${colLimit}:${preferCompositeEmployeeQuery ? 'emp_comp' : 'emp_email'}`
      : isAttendanceSelfQuery
        ? `${colName}:${colLimit}:att_self`
        : isScopedVaultQuery
          ? `${colName}:${colLimit}:${isClientViewer ? 'vault_client' : 'vault_staff'}`
          : isClientMessagesScoped
            ? `${colName}:${colLimit}:cmsg_${assignedClientIds.join('|')}`
            : `${colName}:${colLimit}:${useOrdered ? 'ordered' : 'basic'}`;
    const existing = activeListeners.get(colName);
    if (existing && existing.queryKey === queryKey) {
      return;
    }
    if (existing) {
      try {
        existing.unsub();
      } catch {
        // ignore unsubscribe cleanup error
      }
      activeListeners.delete(colName);
    }

    const q = isEmployeeSelfQuery
      ? preferCompositeEmployeeQuery
        ? query(
            collection(db, colName),
            where('ownerId', '==', workspaceOwnerId),
            where('email', '==', callerEmailLower),
            limit(5),
          )
        : query(
            collection(db, colName),
            where('email', '==', callerEmailLower),
            limit(10),
          )
      : isAttendanceSelfQuery
        ? query(
            collection(db, colName),
            where('ownerId', '==', workspaceOwnerId),
            where('userEmail', '==', callerEmailLower),
            limit(colLimit),
          )
        : isScopedVaultQuery
          ? isClientViewer
            ? query(
                collection(db, colName),
                where('ownerId', '==', workspaceOwnerId),
                where('accessScope', '==', 'client_shared'),
                limit(colLimit),
              )
            : query(
                collection(db, colName),
                where('ownerId', '==', workspaceOwnerId),
                where('accessScope', 'in', ['team', 'client_shared']),
                limit(colLimit),
              )
          : isClientMessagesScoped
            ? query(
                collection(db, colName),
                where('ownerId', '==', workspaceOwnerId),
                where('clientId', 'in', assignedClientIds),
                limit(colLimit),
              )
            : useOrdered
              ? query(
                  collection(db, colName),
                  where('ownerId', '==', workspaceOwnerId),
                  orderBy('updatedAt', 'desc'),
                  limit(colLimit),
                )
              : query(
                  collection(db, colName),
                  where('ownerId', '==', workspaceOwnerId),
                  limit(colLimit),
                );

    const unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const nowFallback = Date.now();
        const items = snap.docs
          .map((docSnap) => {
            const raw = docSnap.data();
            const sortMs = extractDocTimestampMs(raw, nowFallback);
            const { createdAt: _c, updatedAt: _u, ...rest } = raw;
            const record: Record<string, unknown> =
              colName === 'chatterLogs' || colName === 'ownerNotes'
                ? { id: docSnap.id, ...rest, updatedAtMs: sortMs }
                : { id: docSnap.id, ...rest };
            return { record, sortMs };
          })
          .filter(({ record }) =>
            isEmployeeSelfQuery && !preferCompositeEmployeeQuery
              ? record.ownerId === workspaceOwnerId
              : true,
          )
          .sort((a, b) => b.sortMs - a.sortMs)
          .map((entry) => entry.record);

        if (!snap.metadata.fromCache) {
          const changedCount = snap.docChanges().length;
          if (changedCount > 0) {
            callbacks.onQuota({ reads: changedCount });
          }
        }

        callbacks.onCollectionData(colName, items, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
          hasMore: snap.docs.length >= colLimit,
          limitApplied: colLimit,
        });
      },
      (error) => {
        const code = extractFirebaseErrorCode(error);
        recordDiagnosticError({
          source: 'firebase',
          code,
          target: colName,
          error,
        });
        // If composite index is missing before `firebase deploy --only firestore:indexes`,
        // downgrade gracefully to unordered / single-field query so UI never breaks.
        if (useOrdered && code === 'failed-precondition' && !destroyed) {
          attachCollectionListener(colName, colLimit, false, preferCompositeEmployeeQuery);
          return;
        }
        if (
          isEmployeeSelfQuery &&
          preferCompositeEmployeeQuery &&
          code === 'failed-precondition' &&
          !destroyed
        ) {
          attachCollectionListener(colName, colLimit, preferOrderedQuery, false);
          return;
        }
        // Optional PII/role-restricted collections shouldn't trigger global sync error banners for employees
        if (
          (isEmployeeSelfQuery || isAttendanceSelfQuery || isScopedVaultQuery || isClientMessagesScoped || colName === 'ownerPhoneTargets') &&
          (code === 'permission-denied' || code === 'failed-precondition')
        ) {
          callbacks.onCollectionData(colName, [], {
            fromCache: false,
            hasPendingWrites: false,
            hasMore: false,
            limitApplied: colLimit,
          });
          return;
        }
        callbacks.onError(colName, error);
      },
    );

    activeListeners.set(colName, { queryKey, unsub });
  };

  const settingsRef = doc(db, 'workspaceSettings', workspaceOwnerId);
  const unsubSettings = onSnapshot(
    settingsRef,
    { includeMetadataChanges: true },
    (snap) => {
      if (!snap.exists()) return;
      const s = snap.data();
      callbacks.onSettingsData(
        {
          ownerId: workspaceOwnerId,
          agencyName: normalizeAgencyBrandName(String(s.agencyName ?? ''), 'Desi Muchads'),
          currency: (s.currency ?? 'INR') as UserProfile['currency'],
          defaultTaxRate: Number(s.defaultTaxRate ?? 18),
          targetUtilization: Number(s.targetUtilization ?? 78),
          mrrGoal: Number(s.mrrGoal ?? 500000),
          studioTheme: coerceTheme(s.studioTheme),
          ...(typeof s.gstin === 'string' ? { gstin: s.gstin } : {}),
          ...(typeof s.upiId === 'string' ? { upiId: s.upiId } : {}),
          ...(typeof s.bankDetails === 'string' ? { bankDetails: s.bankDetails } : {}),
          ...(typeof s.agencyAddress === 'string' ? { agencyAddress: s.agencyAddress } : {}),
          ...(typeof s.agencyPhone === 'string' ? { agencyPhone: s.agencyPhone } : {}),
        },
        {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
        },
      );
    },
    (error) => {
      recordDiagnosticError({
        source: 'firebase',
        code: extractFirebaseErrorCode(error),
        target: `workspaceSettings/${workspaceOwnerId}`,
        error,
      });
      callbacks.onError(`workspaceSettings/${workspaceOwnerId}`, error);
    },
  );

  return {
    sync(targetCollections, collectionLimits = {}) {
      if (destroyed) return;
      lastDesiredCollections = [...targetCollections];
      lastCollectionLimits = { ...collectionLimits };
      applySync(lastDesiredCollections, lastCollectionLimits);
    },
    destroy() {
      destroyed = true;
      if (pauseTimerId !== null) {
        window.clearTimeout(pauseTimerId);
        pauseTimerId = null;
      }
      if (resumeTimerId !== null) {
        window.clearTimeout(resumeTimerId);
        resumeTimerId = null;
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      detachAllCollectionListeners();
      try {
        unsubSettings();
      } catch {
        // ignore
      }
    },
  };
}

/**
 * Legacy helper delegating to `createWorkspaceRealtimeController` for callers wanting all collections.
 */
export function subscribeToWorkspaceRealtime(
  workspaceOwnerId: string,
  callbacks: RealtimeWorkspaceCallbacks,
  options?: WorkspaceRealtimeOptions,
): () => void {
  const controller = createWorkspaceRealtimeController(workspaceOwnerId, callbacks, options);
  controller.sync(ALL_COLLECTIONS);
  return () => controller.destroy();
}

export async function createFirestoreRecord<T extends { id: string }>(
  colName: CollectionKey,
  record: T,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<void> {
  const { id, ...fields } = record;
  try {
    await setDoc(doc(db, colName, id), {
      ...stripClientMetaFields(fields as Record<string, unknown>),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    onQuota({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colName}/${id}`);
  }
}

export async function createFirestoreRecordsBatch<T extends { id: string }>(
  colName: CollectionKey,
  records: T[],
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<void> {
  if (records.length === 0) return;
  const CHUNK_SIZE = 350;
  for (let i = 0; i < records.length; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const record of chunk) {
      const { id, ...fields } = record;
      batch.set(doc(db, colName, id), {
        ...stripClientMetaFields(fields as Record<string, unknown>),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      onQuota({ writes: chunk.length });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `${colName}/batch`);
    }
  }
}

export async function updateFirestoreRecord(
  colName: CollectionKey,
  id: string,
  patch: Record<string, unknown>,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<void> {
  try {
    await updateDoc(doc(db, colName, id), {
      ...stripClientMetaFields(patch),
      updatedAt: serverTimestamp(),
    });
    onQuota({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${colName}/${id}`);
  }
}

export async function batchUpdateFirestoreRecords(
  colName: CollectionKey,
  updates: Array<{ id: string; patch: Record<string, unknown> }>,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<void> {
  if (updates.length === 0) return;
  const CHUNK_SIZE = 350;
  for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
    const chunk = updates.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const item of chunk) {
      batch.update(doc(db, colName, item.id), {
        ...stripClientMetaFields(item.patch),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      onQuota({ writes: chunk.length });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `${colName}/batch`);
    }
  }
}

export async function deleteFirestoreRecord(
  colName: CollectionKey,
  id: string,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<void> {
  try {
    await deleteDoc(doc(db, colName, id));
    onQuota({ deletes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${colName}/${id}`);
  }
}

export async function updateUserProfileInFirestore(
  uid: string,
  patch: Partial<Omit<UserProfile, 'id' | 'email'>>,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
    onQuota({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function saveWorkspaceSettingsInFirestore(
  workspaceOwnerId: string,
  fullSettings: WorkspaceSettings,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<void> {
  const settingsRef = doc(db, 'workspaceSettings', workspaceOwnerId);
  try {
    const snap = await getDoc(settingsRef);
    onQuota({ reads: 1 });
    if (snap.exists()) {
      await updateDoc(settingsRef, {
        agencyName: fullSettings.agencyName.trim().slice(0, 120) || 'Desi Muchads',
        currency: fullSettings.currency,
        defaultTaxRate: Math.max(0, Math.min(50, Number(fullSettings.defaultTaxRate) || 0)),
        targetUtilization: Math.max(0, Math.min(100, Number(fullSettings.targetUtilization) || 78)),
        mrrGoal: Math.max(0, Math.min(100000000, Number(fullSettings.mrrGoal) || 0)),
        studioTheme: coerceTheme(fullSettings.studioTheme),
        ...(fullSettings.gstin !== undefined ? { gstin: String(fullSettings.gstin).trim().slice(0, 40) } : {}),
        ...(fullSettings.upiId !== undefined ? { upiId: String(fullSettings.upiId).trim().slice(0, 120) } : {}),
        ...(fullSettings.bankDetails !== undefined ? { bankDetails: String(fullSettings.bankDetails).trim().slice(0, 300) } : {}),
        ...(fullSettings.agencyAddress !== undefined ? { agencyAddress: String(fullSettings.agencyAddress).trim().slice(0, 300) } : {}),
        ...(fullSettings.agencyPhone !== undefined ? { agencyPhone: String(fullSettings.agencyPhone).trim().slice(0, 40) } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(settingsRef, {
        ownerId: workspaceOwnerId,
        agencyName: fullSettings.agencyName.trim().slice(0, 120) || 'Desi Muchads',
        currency: fullSettings.currency,
        defaultTaxRate: Math.max(0, Math.min(50, Number(fullSettings.defaultTaxRate) || 0)),
        targetUtilization: Math.max(0, Math.min(100, Number(fullSettings.targetUtilization) || 78)),
        mrrGoal: Math.max(0, Math.min(100000000, Number(fullSettings.mrrGoal) || 0)),
        studioTheme: coerceTheme(fullSettings.studioTheme),
        ...(fullSettings.gstin !== undefined ? { gstin: String(fullSettings.gstin).trim().slice(0, 40) } : {}),
        ...(fullSettings.upiId !== undefined ? { upiId: String(fullSettings.upiId).trim().slice(0, 120) } : {}),
        ...(fullSettings.bankDetails !== undefined ? { bankDetails: String(fullSettings.bankDetails).trim().slice(0, 300) } : {}),
        ...(fullSettings.agencyAddress !== undefined ? { agencyAddress: String(fullSettings.agencyAddress).trim().slice(0, 300) } : {}),
        ...(fullSettings.agencyPhone !== undefined ? { agencyPhone: String(fullSettings.agencyPhone).trim().slice(0, 40) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    onQuota({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaceSettings/${workspaceOwnerId}`);
  }
}

export async function createWorkspaceRoleWithAccess(
  workspaceOwnerId: string,
  agencyName: string,
  roleRecord: WorkspaceRole,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<void> {
  const emailLower = normalizeEmail(roleRecord.email);
  const accessId = buildWorkspaceAccessId(workspaceOwnerId, emailLower);
  const batch = writeBatch(db);

  const { id, allowedSections, ...roleFields } = roleRecord;
  const safeSections = Array.isArray(allowedSections) ? allowedSections.slice(0, 16) : undefined;
  batch.set(doc(db, 'workspaceRoles', id), {
    ...roleFields,
    ...(safeSections ? { allowedSections: safeSections } : {}),
    ownerId: workspaceOwnerId,
    email: emailLower,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (isValidEmailAddress(emailLower)) {
    const accessRef = doc(db, 'workspaceAccess', accessId);
    let accessExists = false;
    try {
      const snap = await getDoc(accessRef);
      onQuota({ reads: 1 });
      accessExists = snap.exists();
    } catch {
      accessExists = false;
    }

    if (accessExists) {
      batch.update(accessRef, {
        memberName: roleRecord.name.trim().slice(0, 120) || 'Team Member',
        role: roleRecord.role,
        assignedClientIds: roleRecord.assignedClientIds.slice(0, 25),
        ...(safeSections ? { allowedSections: safeSections } : {}),
        status: roleRecord.status,
        agencyName: agencyName.trim().slice(0, 120) || 'Desi Muchads',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(accessRef, {
        ownerId: workspaceOwnerId,
        memberEmail: emailLower,
        memberName: roleRecord.name.trim().slice(0, 120) || 'Team Member',
        role: roleRecord.role,
        assignedClientIds: roleRecord.assignedClientIds.slice(0, 25),
        ...(safeSections ? { allowedSections: safeSections } : {}),
        status: roleRecord.status,
        agencyName: agencyName.trim().slice(0, 120) || 'Desi Muchads',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
    onQuota({ writes: 2 });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `workspaceRoles/${id}`);
  }
}

export async function updateWorkspaceRoleWithAccess(
  workspaceOwnerId: string,
  agencyName: string,
  existingRole: WorkspaceRole,
  patch: Partial<WorkspaceRole>,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<void> {
  const nextEmail = normalizeEmail(patch.email ?? existingRole.email);
  const prevEmail = normalizeEmail(existingRole.email);
  const nextName = (patch.name ?? existingRole.name).trim().slice(0, 120) || 'Team Member';
  const nextRole = patch.role ?? existingRole.role;
  const nextAssigned = (patch.assignedClientIds ?? existingRole.assignedClientIds).slice(0, 25);
  const nextSections = (patch.allowedSections ?? existingRole.allowedSections)?.slice(0, 16);
  const nextStatus = patch.status ?? existingRole.status;

  const batch = writeBatch(db);
  batch.update(doc(db, 'workspaceRoles', existingRole.id), {
    ...patch,
    ...(patch.email !== undefined ? { email: nextEmail } : {}),
    ...(patch.allowedSections !== undefined ? { allowedSections: nextSections ?? [] } : {}),
    updatedAt: serverTimestamp(),
  });

  const nextAccessId = buildWorkspaceAccessId(workspaceOwnerId, nextEmail);
  const prevAccessId = buildWorkspaceAccessId(workspaceOwnerId, prevEmail);

  if (prevEmail !== nextEmail && isValidEmailAddress(prevEmail)) {
    batch.delete(doc(db, 'workspaceAccess', prevAccessId));
  }

  if (isValidEmailAddress(nextEmail)) {
    const accessRef = doc(db, 'workspaceAccess', nextAccessId);
    let accessExists = false;
    try {
      const existingAccess = await getDoc(accessRef);
      onQuota({ reads: 1 });
      accessExists = existingAccess.exists();
    } catch {
      accessExists = false;
    }
    if (accessExists) {
      batch.update(accessRef, {
        memberName: nextName,
        role: nextRole,
        assignedClientIds: nextAssigned,
        ...(nextSections !== undefined ? { allowedSections: nextSections } : {}),
        status: nextStatus,
        agencyName: agencyName.trim().slice(0, 120) || 'Desi Muchads',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(accessRef, {
        ownerId: workspaceOwnerId,
        memberEmail: nextEmail,
        memberName: nextName,
        role: nextRole,
        assignedClientIds: nextAssigned,
        ...(nextSections !== undefined ? { allowedSections: nextSections } : {}),
        status: nextStatus,
        agencyName: agencyName.trim().slice(0, 120) || 'Desi Muchads',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
    onQuota({ writes: 2 });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `workspaceRoles/${existingRole.id}`);
  }
}

export async function deleteWorkspaceRoleWithAccess(
  workspaceOwnerId: string,
  roleId: string,
  memberEmail: string,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<void> {
  const emailLower = normalizeEmail(memberEmail);
  const batch = writeBatch(db);
  batch.delete(doc(db, 'workspaceRoles', roleId));
  if (isValidEmailAddress(emailLower)) {
    batch.delete(doc(db, 'workspaceAccess', buildWorkspaceAccessId(workspaceOwnerId, emailLower)));
  }

  try {
    await batch.commit();
    onQuota({ deletes: 2 });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `workspaceRoles/${roleId}`);
  }
}

/**
 * Ensures every valid entry in `workspaceRoles` has a matching deterministic `workspaceAccess`
 * security gate document (`${workspaceOwnerId}__${emailLower}`), self-healing legacy or
 * imported team/owner records under hardened security rules.
 */
export async function reconcileWorkspaceAccessFromRoles(
  workspaceOwnerId: string,
  agencyName: string,
  roles: WorkspaceRole[],
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<number> {
  const validRoles = roles.filter((r) => isValidEmailAddress(normalizeEmail(r.email)));
  if (validRoles.length === 0) return 0;

  let syncedCount = 0;
  const safeAgencyName = agencyName.trim().slice(0, 120) || 'Desi Muchads';
  const batch = writeBatch(db);
  let pendingOps = 0;

  for (const roleRec of validRoles) {
    const emailLower = normalizeEmail(roleRec.email);
    const accessId = buildWorkspaceAccessId(workspaceOwnerId, emailLower);
    const accessRef = doc(db, 'workspaceAccess', accessId);
    try {
      const snap = await getDoc(accessRef);
      onQuota({ reads: 1 });
      const safeSections = Array.isArray(roleRec.allowedSections)
        ? roleRec.allowedSections.slice(0, 16)
        : undefined;

      if (!snap.exists()) {
        batch.set(accessRef, {
          ownerId: workspaceOwnerId,
          memberEmail: emailLower,
          memberName: roleRec.name.trim().slice(0, 120) || 'Team Member',
          role: roleRec.role,
          assignedClientIds: roleRec.assignedClientIds.slice(0, 25),
          ...(safeSections ? { allowedSections: safeSections } : {}),
          status: roleRec.status,
          agencyName: safeAgencyName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pendingOps += 1;
        syncedCount += 1;
      } else {
        const raw = snap.data();
        const rawSections = Array.isArray(raw.allowedSections)
          ? [...raw.allowedSections.map(String)].sort().join('|')
          : '';
        const targetSections = safeSections ? [...safeSections].sort().join('|') : '';
        const rawClients = Array.isArray(raw.assignedClientIds)
          ? [...raw.assignedClientIds.map(String)].sort().join('|')
          : '';
        const targetClients = [...roleRec.assignedClientIds.slice(0, 25)].sort().join('|');
        const needsSync =
          raw.role !== roleRec.role ||
          raw.status !== roleRec.status ||
          rawSections !== targetSections ||
          rawClients !== targetClients;
        if (needsSync) {
          batch.update(accessRef, {
            memberName: roleRec.name.trim().slice(0, 120) || 'Team Member',
            role: roleRec.role,
            assignedClientIds: roleRec.assignedClientIds.slice(0, 25),
            ...(safeSections ? { allowedSections: safeSections } : {}),
            status: roleRec.status,
            agencyName: safeAgencyName,
            updatedAt: serverTimestamp(),
          });
          pendingOps += 1;
          syncedCount += 1;
        }
      }
    } catch {
      // Non-fatal; continue checking remaining roles
    }
  }

  if (pendingOps > 0) {
    try {
      await batch.commit();
      onQuota({ writes: pendingOps });
    } catch (error) {
      recordDiagnosticError({
        source: 'firebase',
        code: extractFirebaseErrorCode(error),
        target: 'workspaceAccess/reconcile',
        error,
      });
      return 0;
    }
  }

  return syncedCount;
}

export async function syncLocalWorkspaceToFirestore(
  targetOwnerId: string,
  localData: ErpDataset,
  mrrGoal: number,
  studioTheme: StudioThemeId,
  onQuota: (delta: Partial<QuotaCounters>) => void,
  canWriteAdminCollections = true,
): Promise<ErpDataset> {
  // Re-scope all records to the target workspace ID (shared desi_muchads_hq or personal UID)
  const scoped: ErpDataset = {
    profile: { ...localData.profile, id: targetOwnerId, seededDemo: false },
    clients: localData.clients.map((r) => ({ ...r, ownerId: targetOwnerId })),
    deals: localData.deals.map((r) => ({ ...r, ownerId: targetOwnerId })),
    quotations: localData.quotations.map((r) => ({ ...r, ownerId: targetOwnerId })),
    campaigns: localData.campaigns.map((r) => ({ ...r, ownerId: targetOwnerId })),
    automations: localData.automations.map((r) => ({ ...r, ownerId: targetOwnerId })),
    tasks: localData.tasks.map((r) => ({ ...r, ownerId: targetOwnerId })),
    teamMembers: localData.teamMembers.map((r) => ({ ...r, ownerId: targetOwnerId })),
    leaveRequests: localData.leaveRequests.map((r) => ({ ...r, ownerId: targetOwnerId })),
    timeEntries: localData.timeEntries.map((r) => ({ ...r, ownerId: targetOwnerId })),
    invoices: localData.invoices.map((r) => ({ ...r, ownerId: targetOwnerId })),
    expenses: localData.expenses.map((r) => ({ ...r, ownerId: targetOwnerId })),
    tickets: localData.tickets.map((r) => ({ ...r, ownerId: targetOwnerId })),
    knowledgeDocs: localData.knowledgeDocs.map((r) => ({ ...r, ownerId: targetOwnerId })),
    chatterLogs: localData.chatterLogs.map((r) => ({ ...r, ownerId: targetOwnerId })),
    workspaceRoles: localData.workspaceRoles.map((r) => ({
      ...r,
      ownerId: targetOwnerId,
      email: normalizeEmail(r.email),
    })),
    utmLinks: localData.utmLinks.map((r) => ({ ...r, ownerId: targetOwnerId })),
    creativeAssets: localData.creativeAssets.map((r) => ({ ...r, ownerId: targetOwnerId })),
    mediaPlans: localData.mediaPlans.map((r) => ({ ...r, ownerId: targetOwnerId })),
    calendarEvents: (localData.calendarEvents ?? []).map((r) => ({ ...r, ownerId: targetOwnerId })),
    recurringExpenses: (localData.recurringExpenses ?? []).map((r) => ({ ...r, ownerId: targetOwnerId })),
    leadContacts: (localData.leadContacts ?? []).map((r) => ({ ...r, ownerId: targetOwnerId })),
    employeeProfiles: (localData.employeeProfiles ?? []).map((r) => ({
      ...r,
      ownerId: targetOwnerId,
      email: normalizeEmail(r.email),
    })),
    salesPerformance: (localData.salesPerformance ?? []).map((r) => ({
      ...r,
      ownerId: targetOwnerId,
    })),
    followUpReminders: (localData.followUpReminders ?? []).map((r) => ({
      ...r,
      ownerId: targetOwnerId,
    })),
    ownerNotes: (localData.ownerNotes ?? []).map((r) => ({
      ...r,
      ownerId: targetOwnerId,
    })),
    ownerPhoneTargets: (localData.ownerPhoneTargets ?? []).map((r) => ({
      ...r,
      ownerId: targetOwnerId,
    })),
    vaultFiles: (localData.vaultFiles ?? []).map((r) => ({
      ...r,
      ownerId: targetOwnerId,
      employeeEmail: normalizeEmail(r.employeeEmail || ''),
    })),
    attendanceLogs: (localData.attendanceLogs ?? []).map((r) => ({
      ...r,
      ownerId: targetOwnerId,
      userEmail: normalizeEmail(r.userEmail || ''),
    })),
    clientMessages: (localData.clientMessages ?? []).map((r) => ({
      ...r,
      ownerId: targetOwnerId,
      senderEmail: normalizeEmail(r.senderEmail || ''),
    })),
  };

  // Ordered so clients & teamMembers commit first (satisfying relational rules)
  const orderedOps: { col: string; id: string; data: Record<string, unknown> }[] = [];
  const pushCol = <T extends { id: string }>(col: CollectionKey, items: T[]) => {
    for (const item of items) {
      const { id, ...fields } = item;
      orderedOps.push({
        col,
        id,
        data: {
          ...stripClientMetaFields(fields as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }
  };

  pushCol('clients', scoped.clients);
  pushCol('teamMembers', scoped.teamMembers);
  pushCol('deals', scoped.deals);
  pushCol('quotations', scoped.quotations);
  pushCol('campaigns', scoped.campaigns);
  pushCol('automations', scoped.automations);
  pushCol('tasks', scoped.tasks);
  pushCol('leaveRequests', scoped.leaveRequests);
  pushCol('timeEntries', scoped.timeEntries);
  pushCol('invoices', scoped.invoices);
  pushCol('expenses', scoped.expenses);
  pushCol('tickets', scoped.tickets);
  pushCol('knowledgeDocs', scoped.knowledgeDocs);
  pushCol('chatterLogs', scoped.chatterLogs);
  if (canWriteAdminCollections) {
    pushCol('workspaceRoles', scoped.workspaceRoles);
    pushCol('employeeProfiles', scoped.employeeProfiles);
    pushCol('salesPerformance', scoped.salesPerformance);
    pushCol('ownerNotes', scoped.ownerNotes);
    pushCol('ownerPhoneTargets', scoped.ownerPhoneTargets ?? []);
    pushCol('vaultFiles', scoped.vaultFiles ?? []);
  }
  pushCol('utmLinks', scoped.utmLinks);
  pushCol('creativeAssets', scoped.creativeAssets);
  pushCol('mediaPlans', scoped.mediaPlans);
  pushCol('calendarEvents', scoped.calendarEvents);
  pushCol('recurringExpenses', scoped.recurringExpenses);
  pushCol('leadContacts', scoped.leadContacts);
  pushCol('followUpReminders', scoped.followUpReminders);
  pushCol('attendanceLogs', scoped.attendanceLogs ?? []);
  pushCol('clientMessages', scoped.clientMessages ?? []);

  const accessUpdates: { id: string; data: Record<string, unknown> }[] = [];
  if (canWriteAdminCollections) {
    for (const roleRec of scoped.workspaceRoles) {
      if (isValidEmailAddress(roleRec.email)) {
        const accessId = buildWorkspaceAccessId(targetOwnerId, roleRec.email);
        const accessRef = doc(db, 'workspaceAccess', accessId);
        let existsAlready = false;
        try {
          const existingSnap = await getDoc(accessRef);
          onQuota({ reads: 1 });
          existsAlready = existingSnap.exists();
        } catch {
          existsAlready = false;
        }
        const sharedFields = {
          memberName: roleRec.name.trim().slice(0, 120) || 'Team Member',
          role: roleRec.role,
          assignedClientIds: roleRec.assignedClientIds.slice(0, 25),
          ...(Array.isArray(roleRec.allowedSections) && roleRec.allowedSections.length > 0
            ? { allowedSections: roleRec.allowedSections.slice(0, 16) }
            : {}),
          status: roleRec.status,
          agencyName: scoped.profile.agencyName.trim().slice(0, 120) || 'Desi Muchads',
          updatedAt: serverTimestamp(),
        };
        if (existsAlready) {
          accessUpdates.push({ id: accessId, data: sharedFields });
        } else {
          orderedOps.push({
            col: 'workspaceAccess',
            id: accessId,
            data: {
              ownerId: targetOwnerId,
              memberEmail: roleRec.email,
              ...sharedFields,
              createdAt: serverTimestamp(),
            },
          });
        }
      }
    }
  }

  const CHUNK_SIZE = 350;
  for (let i = 0; i < orderedOps.length; i += CHUNK_SIZE) {
    const chunk = orderedOps.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      batch.set(doc(db, op.col, op.id), op.data);
    }
    try {
      await batch.commit();
      onQuota({ writes: chunk.length });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'batch_sync_local');
    }
  }

  if (accessUpdates.length > 0) {
    const batch = writeBatch(db);
    for (const upd of accessUpdates) {
      batch.update(doc(db, 'workspaceAccess', upd.id), upd.data);
    }
    try {
      await batch.commit();
      onQuota({ writes: accessUpdates.length });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'workspaceAccess/batch');
    }
  }

  if (canWriteAdminCollections) {
    try {
      await saveWorkspaceSettingsInFirestore(
        targetOwnerId,
        {
          ownerId: targetOwnerId,
          agencyName: scoped.profile.agencyName,
          currency: scoped.profile.currency,
          defaultTaxRate: scoped.profile.defaultTaxRate,
          targetUtilization: scoped.profile.targetUtilization,
          mrrGoal,
          studioTheme,
        },
        onQuota,
      );
    } catch {
      // Non-fatal if caller is not the workspace owner
    }
  }

  return scoped;
}

export async function clearWorkspaceInFirestore(
  workspaceOwnerId: string,
  profile: UserProfile,
  isOwnWorkspace: boolean,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<ErpDataset> {
  const docRefsToDelete: ReturnType<typeof doc>[] = [];
  let totalReads = 0;

  for (const colName of ALL_COLLECTIONS) {
    try {
      const q = query(collection(db, colName), where('ownerId', '==', workspaceOwnerId));
      const snap = await getDocs(q);
      totalReads += Math.max(1, snap.size);
      snap.forEach((docSnap) => {
        docRefsToDelete.push(docSnap.ref);
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  }

  // Also clear workspaceAccess invites owned by this workspace (best-effort)
  try {
    const accessQ = query(
      collection(db, 'workspaceAccess'),
      where('ownerId', '==', workspaceOwnerId),
    );
    const accessSnap = await getDocs(accessQ);
    totalReads += Math.max(1, accessSnap.size);
    accessSnap.forEach((docSnap) => {
      docRefsToDelete.push(docSnap.ref);
    });
  } catch {
    // Non-fatal if caller cannot list all workspaceAccess docs for another ownerId
  }

  onQuota({ reads: totalReads });

  const CHUNK_SIZE = 400;
  for (let i = 0; i < docRefsToDelete.length; i += CHUNK_SIZE) {
    const chunk = docRefsToDelete.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    try {
      await batch.commit();
      onQuota({ deletes: chunk.length });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'batch_clear');
    }
  }

  if (isOwnWorkspace) {
    try {
      await updateDoc(doc(db, 'users', workspaceOwnerId), {
        seededDemo: false,
        updatedAt: serverTimestamp(),
      });
      onQuota({ writes: 1 });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${workspaceOwnerId}`);
    }
  }

  return createEmptyDataset(workspaceOwnerId, {
    displayName: profile.displayName,
    email: profile.email,
    agencyName: profile.agencyName,
    currency: profile.currency,
    defaultTaxRate: profile.defaultTaxRate,
    targetUtilization: profile.targetUtilization,
    seededDemo: false,
  });
}

// --- On-Demand Employee PDF Document Storage (Strict PII Isolated) ---

export async function saveEmployeePdfDocument(
  pdfDoc: EmployeePdfDocument,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<void> {
  const ref = doc(db, 'employeeDocuments', pdfDoc.id);
  const { id: _id, ...fields } = pdfDoc;
  try {
    const existingSnap = await getDoc(ref);
    onQuota({ reads: 1 });
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        employeeEmail: normalizeEmail(fields.employeeEmail),
        fileName: fields.fileName,
        mimeType: 'application/pdf',
        sizeBytes: fields.sizeBytes,
        pdfDataUrl: fields.pdfDataUrl,
        uploadedAt: fields.uploadedAt,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...fields,
        employeeEmail: normalizeEmail(fields.employeeEmail),
        mimeType: 'application/pdf',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    onQuota({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `employeeDocuments/${pdfDoc.id}`);
  }
}

export async function fetchEmployeePdfDocument(
  empId: string,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<EmployeePdfDocument | null> {
  try {
    const snap = await getDoc(doc(db, 'employeeDocuments', empId));
    onQuota({ reads: 1 });
    if (!snap.exists()) return null;
    const raw = snap.data();
    return {
      id: snap.id,
      ownerId: String(raw.ownerId ?? ''),
      employeeEmail: String(raw.employeeEmail ?? ''),
      fileName: String(raw.fileName ?? 'employee.pdf'),
      mimeType: 'application/pdf',
      sizeBytes: Number(raw.sizeBytes ?? 0),
      pdfDataUrl: String(raw.pdfDataUrl ?? ''),
      uploadedAt: String(raw.uploadedAt ?? ''),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `employeeDocuments/${empId}`);
  }
}

export async function deleteEmployeePdfDocument(
  empId: string,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'employeeDocuments', empId));
    onQuota({ deletes: 1 });
  } catch {
    // Non-fatal if employee had no uploaded PDF
  }
}

function mapEmployeeActivationDoc(
  id: string,
  raw: Record<string, unknown>,
): EmployeeActivationRecord {
  const created = raw.createdAt as { toMillis?: () => number } | undefined;
  const updated = raw.updatedAt as { toMillis?: () => number } | undefined;
  return {
    uid: String(raw.uid ?? id),
    ownerId: String(raw.ownerId ?? 'desi_muchads_hq'),
    employeeCode: String(raw.employeeCode ?? ''),
    fullName: String(raw.fullName ?? ''),
    email: String(raw.email ?? ''),
    phone: String(raw.phone ?? ''),
    department: String(raw.department ?? 'Account Mgmt') as EmployeeActivationRecord['department'],
    authProvider: raw.authProvider === 'google' ? 'google' : 'password',
    passwordSet: Boolean(raw.passwordSet),
    emailVerified: Boolean(raw.emailVerified),
    onboardingCompleted: Boolean(raw.onboardingCompleted),
    status:
      raw.status === 'approved' || raw.status === 'rejected' ? raw.status : 'pending_approval',
    assignedRole:
      raw.assignedRole === 'owner' ||
      raw.assignedRole === 'account_manager' ||
      raw.assignedRole === 'creative_media' ||
      raw.assignedRole === 'client_viewer'
        ? raw.assignedRole
        : '',
    adminNote: String(raw.adminNote ?? ''),
    ...(typeof created?.toMillis === 'function' ? { createdAtMs: created.toMillis() } : {}),
    ...(typeof updated?.toMillis === 'function' ? { updatedAtMs: updated.toMillis() } : {}),
  };
}

/**
 * Registers or updates the signed-in user's own `/employeeActivations/{uid}` request.
 * Never writes passwords — only safe profile metadata and Firebase Auth status flags.
 */
export async function upsertSelfEmployeeActivation(
  record: Omit<EmployeeActivationRecord, 'createdAtMs' | 'updatedAtMs'>,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<EmployeeActivationRecord> {
  const ref = doc(db, 'employeeActivations', record.uid);
  try {
    const existingSnap = await getDoc(ref);
    onQuota({ reads: 1 });
    if (existingSnap.exists()) {
      const existing = mapEmployeeActivationDoc(existingSnap.id, existingSnap.data());
      if (existing.status === 'pending_approval') {
        await updateDoc(ref, {
          fullName: record.fullName.trim().slice(0, 120) || existing.fullName,
          phone: record.phone.trim().slice(0, 40) || existing.phone,
          department: record.department || existing.department,
          onboardingCompleted: record.onboardingCompleted || existing.onboardingCompleted,
          emailVerified: record.emailVerified,
          updatedAt: serverTimestamp(),
        });
        onQuota({ writes: 1 });
        return {
          ...existing,
          fullName: record.fullName.trim().slice(0, 120) || existing.fullName,
          phone: record.phone.trim().slice(0, 40) || existing.phone,
          department: record.department || existing.department,
          onboardingCompleted: record.onboardingCompleted || existing.onboardingCompleted,
          emailVerified: record.emailVerified,
        };
      }
      return existing;
    }

    await setDoc(ref, {
      ownerId: 'desi_muchads_hq',
      uid: record.uid,
      employeeCode: record.employeeCode.trim().toUpperCase().slice(0, 40),
      fullName: record.fullName.trim().slice(0, 120) || 'New Employee',
      email: normalizeEmail(record.email).slice(0, 160),
      phone: record.phone.trim().slice(0, 40),
      department: record.department,
      authProvider: record.authProvider,
      passwordSet: record.authProvider === 'password',
      emailVerified: Boolean(record.emailVerified),
      onboardingCompleted: Boolean(record.onboardingCompleted),
      status: 'pending_approval',
      assignedRole: '',
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    onQuota({ writes: 1 });
    return {
      ...record,
      ownerId: 'desi_muchads_hq',
      email: normalizeEmail(record.email).slice(0, 160),
      status: 'pending_approval',
      assignedRole: '',
      adminNote: '',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `employeeActivations/${record.uid}`);
  }
}

export async function fetchMyEmployeeActivation(
  uid: string,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<EmployeeActivationRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'employeeActivations', uid));
    onQuota({ reads: 1 });
    if (!snap.exists()) return null;
    return mapEmployeeActivationDoc(snap.id, snap.data());
  } catch (error) {
    recordDiagnosticError({
      source: 'firebase',
      code: 'read-failed',
      target: `employeeActivations/${uid}`,
      error,
    });
    return null;
  }
}

export function subscribeMyEmployeeActivation(
  uid: string,
  onUpdate: (record: EmployeeActivationRecord | null) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'employeeActivations', uid),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(mapEmployeeActivationDoc(snap.id, snap.data()));
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function updateMyEmployeeActivation(
  uid: string,
  patch: {
    fullName?: string;
    phone?: string;
    department?: EmployeeActivationRecord['department'];
    onboardingCompleted?: boolean;
    emailVerified?: boolean;
  },
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<void> {
  const ref = doc(db, 'employeeActivations', uid);
  try {
    const safePatch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (typeof patch.fullName === 'string' && patch.fullName.trim()) {
      safePatch.fullName = patch.fullName.trim().slice(0, 120);
    }
    if (typeof patch.phone === 'string') {
      safePatch.phone = patch.phone.trim().slice(0, 40);
    }
    if (patch.department) {
      safePatch.department = patch.department;
    }
    if (typeof patch.onboardingCompleted === 'boolean') {
      safePatch.onboardingCompleted = patch.onboardingCompleted;
    }
    if (typeof patch.emailVerified === 'boolean') {
      safePatch.emailVerified = patch.emailVerified;
    }
    await updateDoc(ref, safePatch);
    onQuota({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `employeeActivations/${uid}`);
  }
}

export function subscribeEmployeeActivations(
  workspaceOwnerId: string,
  onUpdate: (items: EmployeeActivationRecord[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'employeeActivations'),
    where('ownerId', '==', workspaceOwnerId),
    limit(150),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs
        .map((d) => mapEmployeeActivationDoc(d.id, d.data()))
        .sort((a, b) => {
          if (a.status === 'pending_approval' && b.status !== 'pending_approval') return -1;
          if (b.status === 'pending_approval' && a.status !== 'pending_approval') return 1;
          return (b.updatedAtMs ?? b.createdAtMs ?? 0) - (a.updatedAtMs ?? a.createdAtMs ?? 0);
        });
      onUpdate(rows);
    },
    (err) => {
      recordDiagnosticError({
        source: 'firebase',
        code: 'listener-error',
        target: 'employeeActivations/list',
        error: err,
      });
      onError?.(err);
    },
  );
}

export async function updateEmployeeActivationAsAdmin(
  uid: string,
  patch: Partial<
    Pick<
      EmployeeActivationRecord,
      'employeeCode' | 'fullName' | 'phone' | 'department' | 'status' | 'assignedRole' | 'adminNote' | 'onboardingCompleted' | 'emailVerified'
    >
  >,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<void> {
  const safePatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.employeeCode === 'string' && patch.employeeCode.trim().length >= 3) {
    safePatch.employeeCode = patch.employeeCode.trim().toUpperCase().slice(0, 40);
  }
  if (typeof patch.fullName === 'string' && patch.fullName.trim()) {
    safePatch.fullName = patch.fullName.trim().slice(0, 120);
  }
  if (typeof patch.phone === 'string') safePatch.phone = patch.phone.trim().slice(0, 40);
  if (patch.department) safePatch.department = patch.department;
  if (patch.status) safePatch.status = patch.status;
  if (typeof patch.assignedRole === 'string') safePatch.assignedRole = patch.assignedRole;
  if (typeof patch.adminNote === 'string') safePatch.adminNote = patch.adminNote.slice(0, 400);
  if (typeof patch.onboardingCompleted === 'boolean') {
    safePatch.onboardingCompleted = patch.onboardingCompleted;
  }
  if (typeof patch.emailVerified === 'boolean') {
    safePatch.emailVerified = patch.emailVerified;
  }
  try {
    await updateDoc(doc(db, 'employeeActivations', uid), safePatch);
    onQuota({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `employeeActivations/${uid}`);
  }
}

export async function deleteEmployeeActivation(
  uid: string,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'employeeActivations', uid));
    onQuota({ deletes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `employeeActivations/${uid}`);
  }
}


