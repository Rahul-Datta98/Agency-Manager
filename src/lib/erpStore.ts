import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { createEmptyDataset, type ErpDataset } from '../data/demoSeed';
import type {
  AutomationFlow,
  CalendarEvent,
  Campaign,
  ChatterLog,
  Client,
  CreativeAsset,
  Deal,
  DeliverableTask,
  EmployeePdfDocument,
  EmployeeProfile,
  Expense,
  FollowUpReminder,
  HelpdeskTicket,
  Invoice,
  KnowledgeDoc,
  LeadContact,
  LeaveRequest,
  MediaPlanRow,
  OwnerNote,
  OwnerPhoneTarget,
  QuotaCounters,
  Quotation,
  RecurringExpense,
  SalesPerformanceRecord,
  StudioThemeId,
  TeamMember,
  TimeEntry,
  UserProfile,
  UtmLink,
  WorkspaceAccess,
  WorkspaceRole,
  WorkspaceSettings,
} from '../types/erp';
import { buildWorkspaceAccessId, isValidEmailAddress, normalizeEmail } from '../utils/erpCalculations';

const MAX_DOCS_PER_COLLECTION = 100;

export type CollectionKey =
  | 'clients'
  | 'deals'
  | 'quotations'
  | 'campaigns'
  | 'automations'
  | 'tasks'
  | 'teamMembers'
  | 'leaveRequests'
  | 'timeEntries'
  | 'invoices'
  | 'expenses'
  | 'tickets'
  | 'knowledgeDocs'
  | 'chatterLogs'
  | 'workspaceRoles'
  | 'utmLinks'
  | 'creativeAssets'
  | 'mediaPlans'
  | 'calendarEvents'
  | 'recurringExpenses'
  | 'leadContacts'
  | 'employeeProfiles'
  | 'salesPerformance'
  | 'followUpReminders'
  | 'ownerNotes'
  | 'ownerPhoneTargets';

export const ALL_COLLECTIONS: CollectionKey[] = [
  'clients',
  'deals',
  'quotations',
  'campaigns',
  'automations',
  'tasks',
  'teamMembers',
  'leaveRequests',
  'timeEntries',
  'invoices',
  'expenses',
  'tickets',
  'knowledgeDocs',
  'chatterLogs',
  'workspaceRoles',
  'utmLinks',
  'creativeAssets',
  'mediaPlans',
  'calendarEvents',
  'recurringExpenses',
  'leadContacts',
  'employeeProfiles',
  'salesPerformance',
  'followUpReminders',
  'ownerNotes',
  'ownerPhoneTargets',
];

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

export async function fetchAccessibleWorkspaces(
  email: string,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<WorkspaceAccess[]> {
  const emailLower = normalizeEmail(email);
  if (!isValidEmailAddress(emailLower)) return [];

  try {
    const q = query(
      collection(db, 'workspaceAccess'),
      where('memberEmail', '==', emailLower),
      limit(25),
    );
    const snap = await getDocs(q);
    onQuota({ reads: Math.max(1, snap.size) });
    return snap.docs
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
          agencyName: String(raw.agencyName ?? 'Desi Muchads'),
        };
      })
      .filter((m) => m.ownerId.length > 0);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'workspaceAccess');
  }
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
            agencyName: String(raw.agencyName ?? 'Desi Muchads'),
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
): Promise<LoadedWorkspaceResult> {
  const isOwnWorkspace = workspaceOwnerId === callerUid;
  const safeCallerEmail =
    callerEmail && callerEmail.trim().length >= 3 ? callerEmail.trim() : 'owner@agency.local';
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
        agencyName: String(d.agencyName ?? 'Desi Muchads'),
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
        agencyName: String(s.agencyName ?? profile.agencyName),
        currency: (s.currency ?? profile.currency) as UserProfile['currency'],
        defaultTaxRate: Number(s.defaultTaxRate ?? profile.defaultTaxRate),
        targetUtilization: Number(s.targetUtilization ?? profile.targetUtilization),
        mrrGoal: Number(s.mrrGoal ?? 0),
        studioTheme: coerceTheme(s.studioTheme),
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

  // 3. Load all ERP collections scoped to workspaceOwnerId
  const callerEmailLower = normalizeEmail(callerEmail);
  const fetchCollection = async <T extends { id: string }>(colName: CollectionKey): Promise<T[]> => {
    try {
      if ((colName === 'ownerNotes' || colName === 'ownerPhoneTargets') && !canReadAllEmployeeProfiles) {
        return [];
      }
      // Strict PII query compliance: non-admin employees query ONLY their own email on employeeProfiles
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
      if (colName === 'employeeProfiles' || colName === 'ownerNotes' || colName === 'ownerPhoneTargets') {
        // Non-fatal fallback if caller is not an admin/owner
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
    },
  };
}

export interface SnapshotSyncMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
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

/**
 * Subscribes to live Firestore updates for all workspace collections + workspaceSettings
 * so changes made on mobile immediately appear on desktop (and vice versa) without refresh.
 */
export function subscribeToWorkspaceRealtime(
  workspaceOwnerId: string,
  callbacks: RealtimeWorkspaceCallbacks,
  options?: { callerEmail?: string; canReadAllEmployeeProfiles?: boolean },
): () => void {
  const unsubscribers: Unsubscribe[] = [];
  const callerEmailLower = normalizeEmail(options?.callerEmail ?? '');
  const canReadAllEmp = options?.canReadAllEmployeeProfiles ?? true;

  for (const colName of ALL_COLLECTIONS) {
    if ((colName === 'ownerNotes' || colName === 'ownerPhoneTargets') && !canReadAllEmp) {
      continue;
    }
    if (colName === 'employeeProfiles' && !canReadAllEmp && !isValidEmailAddress(callerEmailLower)) {
      continue;
    }
    const q =
      colName === 'employeeProfiles' && !canReadAllEmp
        ? query(
            collection(db, colName),
            where('ownerId', '==', workspaceOwnerId),
            where('email', '==', callerEmailLower),
            limit(5),
          )
        : query(
            collection(db, colName),
            where('ownerId', '==', workspaceOwnerId),
            limit(MAX_DOCS_PER_COLLECTION),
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
        });
      },
      (error) => {
        callbacks.onError(colName, error);
      },
    );
    unsubscribers.push(unsub);
  }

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
          agencyName: String(s.agencyName ?? 'Desi Muchads'),
          currency: (s.currency ?? 'INR') as UserProfile['currency'],
          defaultTaxRate: Number(s.defaultTaxRate ?? 18),
          targetUtilization: Number(s.targetUtilization ?? 78),
          mrrGoal: Number(s.mrrGoal ?? 500000),
          studioTheme: coerceTheme(s.studioTheme),
        },
        {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
        },
      );
    },
    (error) => {
      callbacks.onError(`workspaceSettings/${workspaceOwnerId}`, error);
    },
  );
  unsubscribers.push(unsubSettings);

  return () => {
    for (const unsub of unsubscribers) {
      try {
        unsub();
      } catch {
        // ignore unsubscribe cleanup errors
      }
    }
  };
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
  }
  pushCol('utmLinks', scoped.utmLinks);
  pushCol('creativeAssets', scoped.creativeAssets);
  pushCol('mediaPlans', scoped.mediaPlans);
  pushCol('calendarEvents', scoped.calendarEvents);
  pushCol('recurringExpenses', scoped.recurringExpenses);
  pushCol('leadContacts', scoped.leadContacts);
  pushCol('followUpReminders', scoped.followUpReminders);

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

  // Also clear workspaceAccess invites owned by this workspace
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
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'workspaceAccess');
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

