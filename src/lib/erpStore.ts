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
import { createDemoDataset, type ErpDataset } from '../data/demoSeed';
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
        email: email || 'owner@agency.co',
        agencyName: 'Meridian Growth Partners',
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

export async function seedStarterDatasetToFirestore(
  uid: string,
  onQuota: (delta: Partial<QuotaCounters>) => void,
): Promise<ErpDataset> {
  const seed = createDemoDataset(uid);
  const batch = writeBatch(db);
  let writeCount = 0;

  const prefix = uid.slice(0, 6).replace(/[^a-zA-Z0-9]/g, 'u');
  const mapId = (rawId: string) => `${prefix}_${rawId}`;

  const clientIdMap = new Map<string, string>();
  const memberIdMap = new Map<string, string>();
  const campaignIdMap = new Map<string, string>();

  const clients = seed.clients.map((c) => {
    const newId = mapId(c.id);
    clientIdMap.set(c.id, newId);
    const { id: _old, ...rest } = c;
    batch.set(doc(db, 'clients', newId), {
      ...rest,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...c, id: newId, ownerId: uid };
  });

  const teamMembers = seed.teamMembers.map((m) => {
    const newId = mapId(m.id);
    memberIdMap.set(m.id, newId);
    const { id: _old, ...rest } = m;
    batch.set(doc(db, 'teamMembers', newId), {
      ...rest,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...m, id: newId, ownerId: uid };
  });

  const deals = seed.deals.map((d) => {
    const newId = mapId(d.id);
    const { id: _old, ...rest } = d;
    batch.set(doc(db, 'deals', newId), {
      ...rest,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...d, id: newId, ownerId: uid };
  });

  const quotations = seed.quotations.map((q) => {
    const newId = mapId(q.id);
    const mappedClientId = q.clientId ? (clientIdMap.get(q.clientId) ?? '') : '';
    const { id: _old, ...rest } = q;
    batch.set(doc(db, 'quotations', newId), {
      ...rest,
      ownerId: uid,
      clientId: mappedClientId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...q, id: newId, ownerId: uid, clientId: mappedClientId };
  });

  const campaigns = seed.campaigns.map((cmp) => {
    const newId = mapId(cmp.id);
    campaignIdMap.set(cmp.id, newId);
    const mappedClientId = clientIdMap.get(cmp.clientId) ?? cmp.clientId;
    const { id: _old, ...rest } = cmp;
    batch.set(doc(db, 'campaigns', newId), {
      ...rest,
      ownerId: uid,
      clientId: mappedClientId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...cmp, id: newId, ownerId: uid, clientId: mappedClientId };
  });

  const automations = seed.automations.map((a) => {
    const newId = mapId(a.id);
    const { id: _old, ...rest } = a;
    batch.set(doc(db, 'automations', newId), {
      ...rest,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...a, id: newId, ownerId: uid };
  });

  const tasks = seed.tasks.map((t) => {
    const newId = mapId(t.id);
    const mappedClientId = clientIdMap.get(t.clientId) ?? t.clientId;
    const mappedCampaignId = t.campaignId ? (campaignIdMap.get(t.campaignId) ?? '') : '';
    const { id: _old, ...rest } = t;
    batch.set(doc(db, 'tasks', newId), {
      ...rest,
      ownerId: uid,
      clientId: mappedClientId,
      campaignId: mappedCampaignId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...t, id: newId, ownerId: uid, clientId: mappedClientId, campaignId: mappedCampaignId };
  });

  const leaveRequests = seed.leaveRequests.map((l) => {
    const newId = mapId(l.id);
    const mappedMemberId = memberIdMap.get(l.memberId) ?? l.memberId;
    const { id: _old, ...rest } = l;
    batch.set(doc(db, 'leaveRequests', newId), {
      ...rest,
      ownerId: uid,
      memberId: mappedMemberId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...l, id: newId, ownerId: uid, memberId: mappedMemberId };
  });

  const timeEntries = seed.timeEntries.map((te) => {
    const newId = mapId(te.id);
    const mappedClientId = clientIdMap.get(te.clientId) ?? te.clientId;
    const mappedMemberId = memberIdMap.get(te.memberId) ?? te.memberId;
    const { id: _old, ...rest } = te;
    batch.set(doc(db, 'timeEntries', newId), {
      ...rest,
      ownerId: uid,
      clientId: mappedClientId,
      memberId: mappedMemberId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...te, id: newId, ownerId: uid, clientId: mappedClientId, memberId: mappedMemberId };
  });

  const invoices = seed.invoices.map((inv) => {
    const newId = mapId(inv.id);
    const mappedClientId = clientIdMap.get(inv.clientId) ?? inv.clientId;
    const { id: _old, ...rest } = inv;
    batch.set(doc(db, 'invoices', newId), {
      ...rest,
      ownerId: uid,
      clientId: mappedClientId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...inv, id: newId, ownerId: uid, clientId: mappedClientId };
  });

  const expenses = seed.expenses.map((exp) => {
    const newId = mapId(exp.id);
    const mappedClientId = exp.clientId ? (clientIdMap.get(exp.clientId) ?? '') : '';
    const { id: _old, ...rest } = exp;
    batch.set(doc(db, 'expenses', newId), {
      ...rest,
      ownerId: uid,
      clientId: mappedClientId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...exp, id: newId, ownerId: uid, clientId: mappedClientId };
  });

  const tickets = seed.tickets.map((tkt) => {
    const newId = mapId(tkt.id);
    const mappedClientId = clientIdMap.get(tkt.clientId) ?? tkt.clientId;
    const { id: _old, ...rest } = tkt;
    batch.set(doc(db, 'tickets', newId), {
      ...rest,
      ownerId: uid,
      clientId: mappedClientId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...tkt, id: newId, ownerId: uid, clientId: mappedClientId };
  });

  const knowledgeDocs = seed.knowledgeDocs.map((docItem) => {
    const newId = mapId(docItem.id);
    const { id: _old, ...rest } = docItem;
    batch.set(doc(db, 'knowledgeDocs', newId), {
      ...rest,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...docItem, id: newId, ownerId: uid };
  });

  const chatterLogs = seed.chatterLogs.map((logItem) => {
    const newId = mapId(logItem.id);
    const { id: _old, ...rest } = logItem;
    batch.set(doc(db, 'chatterLogs', newId), {
      ...rest,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...logItem, id: newId, ownerId: uid };
  });

  const workspaceRoles = seed.workspaceRoles.map((roleItem) => {
    const newId = mapId(roleItem.id);
    const mappedAssigned = roleItem.assignedClientIds.map((cid) => clientIdMap.get(cid) ?? cid);
    const { id: _old, ...rest } = roleItem;
    batch.set(doc(db, 'workspaceRoles', newId), {
      ...rest,
      ownerId: uid,
      assignedClientIds: mappedAssigned,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...roleItem, id: newId, ownerId: uid, assignedClientIds: mappedAssigned };
  });

  const utmLinks = seed.utmLinks.map((utmItem) => {
    const newId = mapId(utmItem.id);
    const mappedClientId = utmItem.clientId ? (clientIdMap.get(utmItem.clientId) ?? '') : '';
    const { id: _old, ...rest } = utmItem;
    batch.set(doc(db, 'utmLinks', newId), {
      ...rest,
      ownerId: uid,
      clientId: mappedClientId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...utmItem, id: newId, ownerId: uid, clientId: mappedClientId };
  });

  const creativeAssets = seed.creativeAssets.map((assetItem) => {
    const newId = mapId(assetItem.id);
    const mappedClientId = clientIdMap.get(assetItem.clientId) ?? assetItem.clientId;
    const { id: _old, ...rest } = assetItem;
    batch.set(doc(db, 'creativeAssets', newId), {
      ...rest,
      ownerId: uid,
      clientId: mappedClientId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...assetItem, id: newId, ownerId: uid, clientId: mappedClientId };
  });

  const mediaPlans = seed.mediaPlans.map((planItem) => {
    const newId = mapId(planItem.id);
    const mappedClientId = clientIdMap.get(planItem.clientId) ?? planItem.clientId;
    const { id: _old, ...rest } = planItem;
    batch.set(doc(db, 'mediaPlans', newId), {
      ...rest,
      ownerId: uid,
      clientId: mappedClientId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    writeCount++;
    return { ...planItem, id: newId, ownerId: uid, clientId: mappedClientId };
  });

  batch.update(doc(db, 'users', uid), {
    seededDemo: true,
    updatedAt: serverTimestamp(),
  });
  writeCount++;

  try {
    await batch.commit();
    onQuota({ writes: writeCount });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_seed');
  }

  return {
    profile: { ...seed.profile, id: uid, seededDemo: true },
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
