import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { createEmptyDataset, type ErpDataset } from '../data/demoSeed';
import type {
  AutomationFlow,
  Campaign,
  ChatterLog,
  Client,
  CreativeAsset,
  Deal,
  DeliverableTask,
  Expense,
  HelpdeskTicket,
  Invoice,
  KnowledgeDoc,
  LeaveRequest,
  MediaPlanRow,
  QuotaCounters,
  Quotation,
  TeamMember,
  TimeEntry,
  UserProfile,
  UtmLink,
  WorkspaceRole,
} from '../types/erp';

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
  | 'mediaPlans';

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
];

export async function loadWorkspaceFromFirestore(
  uid: string,
  email: string,
  displayName: string,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<ErpDataset> {
  const userRef = doc(db, 'users', uid);
  let profile: UserProfile;

  try {
    const userSnap = await getDoc(userRef);
    onQuota({ reads: 1 });
    if (userSnap.exists()) {
      const d = userSnap.data();
      profile = {
        id: uid,
        displayName: String(d.displayName ?? displayName),
        email: String(d.email ?? email),
        agencyName: String(d.agencyName ?? 'My Marketing Agency'),
        currency: (d.currency ?? 'USD') as UserProfile['currency'],
        defaultTaxRate: Number(d.defaultTaxRate ?? 8.5),
        targetUtilization: Number(d.targetUtilization ?? 78),
        seededDemo: Boolean(d.seededDemo),
      };
    } else {
      profile = {
        id: uid,
        displayName: displayName || 'Agency Owner',
        email: email || '',
        agencyName: 'My Marketing Agency',
        currency: 'USD',
        defaultTaxRate: 8.5,
        targetUtilization: 78,
        seededDemo: false,
      };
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
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  const fetchCollection = async <T extends { id: string }>(colName: CollectionKey): Promise<T[]> => {
    try {
      const q = query(
        collection(db, colName),
        where('ownerId', '==', uid),
        limit(MAX_DOCS_PER_COLLECTION),
      );
      const snap = await getDocs(q);
      onQuota({ reads: Math.max(1, snap.size) });
      return snap.docs.map((docSnap) => {
        const raw = docSnap.data();
        const { createdAt: _c, updatedAt: _u, ...rest } = raw;
        return { id: docSnap.id, ...rest } as T;
      });
    } catch (error) {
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
      ...fields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    onQuota({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colName}/${id}`);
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
      ...patch,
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

export async function clearWorkspaceInFirestore(
  uid: string,
  profile: UserProfile,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<ErpDataset> {
  const docRefsToDelete: ReturnType<typeof doc>[] = [];
  let totalReads = 0;

  for (const colName of ALL_COLLECTIONS) {
    try {
      const q = query(collection(db, colName), where('ownerId', '==', uid));
      const snap = await getDocs(q);
      totalReads += Math.max(1, snap.size);
      snap.forEach((docSnap) => {
        docRefsToDelete.push(docSnap.ref);
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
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

  try {
    await updateDoc(doc(db, 'users', uid), {
      seededDemo: false,
      updatedAt: serverTimestamp(),
    });
    onQuota({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }

  return createEmptyDataset(uid, {
    displayName: profile.displayName,
    email: profile.email,
    agencyName: profile.agencyName,
    currency: profile.currency,
    defaultTaxRate: profile.defaultTaxRate,
    targetUtilization: profile.targetUtilization,
    seededDemo: false,
  });
}
