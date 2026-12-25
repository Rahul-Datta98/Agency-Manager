import type { NavSection } from '../types/erp';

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
  | 'ownerPhoneTargets'
  | 'vaultFiles'
  | 'attendanceLogs'
  | 'clientMessages'
  | 'recruitmentCandidates'
  | 'commsBroadcasts'
  | 'npsSurveys'
  | 'leadRoutingRules'
  | 'employeeLeadSubmissions';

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
  'vaultFiles',
  'attendanceLogs',
  'clientMessages',
  'recruitmentCandidates',
  'commsBroadcasts',
  'npsSurveys',
  'leadRoutingRules',
  'employeeLeadSubmissions',
];

export const HIGH_GROWTH_COLLECTIONS: readonly CollectionKey[] = [
  'leadContacts',
  'chatterLogs',
  'timeEntries',
  'invoices',
  'expenses',
  'attendanceLogs',
] as const;

export const DEFAULT_COLLECTION_LIMIT = 100;
export const COLLECTION_LIMIT_STEP = 100;

export function isHighGrowthCollection(colName: CollectionKey): boolean {
  return (HIGH_GROWTH_COLLECTIONS as readonly string[]).includes(colName);
}

export interface CollectionRoutingOptions {
  dashboardTab?: 'personal_owner' | 'employee';
  canManageTeam: boolean;
  canViewOwnerNotes: boolean;
}

const BASE_HOME_COLLECTIONS: CollectionKey[] = [
  'clients',
  'tasks',
  'followUpReminders',
  'chatterLogs',
  'workspaceRoles',
  'employeeLeadSubmissions',
];

const NAV_COLLECTION_MAP: Record<NavSection, CollectionKey[]> = {
  home: BASE_HOME_COLLECTIONS,
  overview: [
    'clients',
    'deals',
    'leadContacts',
    'campaigns',
    'tasks',
    'teamMembers',
    'timeEntries',
    'invoices',
    'expenses',
    'chatterLogs',
    'followUpReminders',
    'workspaceRoles',
    'ownerNotes',
    'ownerPhoneTargets',
    'attendanceLogs',
  ],
  crm: [
    'clients',
    'deals',
    'leadContacts',
    'followUpReminders',
    'chatterLogs',
    'timeEntries',
    'quotations',
    'campaigns',
    'tasks',
    'invoices',
    'tickets',
    'employeeProfiles',
    'teamMembers',
    'salesPerformance',
    'workspaceRoles',
    'vaultFiles',
    'leadRoutingRules',
    'employeeLeadSubmissions',
  ],
  sales: ['clients', 'deals', 'quotations', 'invoices', 'chatterLogs'],
  campaigns: [
    'clients',
    'campaigns',
    'automations',
    'utmLinks',
    'creativeAssets',
    'mediaPlans',
    'leadContacts',
    'commsBroadcasts',
    'npsSurveys',
  ],
  deliverables: ['clients', 'campaigns', 'teamMembers', 'tasks', 'leaveRequests', 'chatterLogs', 'vaultFiles'],
  time: ['clients', 'teamMembers', 'timeEntries', 'attendanceLogs'],
  finance: [
    'clients',
    'deals',
    'invoices',
    'expenses',
    'recurringExpenses',
    'timeEntries',
    'quotations',
  ],
  hr: [
    'teamMembers',
    'leaveRequests',
    'clients',
    'workspaceRoles',
    'employeeProfiles',
    'salesPerformance',
    'leadContacts',
    'timeEntries',
    'vaultFiles',
    'attendanceLogs',
    'recruitmentCandidates',
  ],
  helpdesk: ['tickets', 'clients', 'teamMembers', 'chatterLogs'],
  knowledge: ['knowledgeDocs', 'vaultFiles'],
  discuss: ['chatterLogs', 'clients', 'deals', 'tasks', 'tickets'],
  calendar: ['calendarEvents', 'clients', 'teamMembers', 'tasks', 'leaveRequests'],
  copilot: [
    'clients',
    'deals',
    'campaigns',
    'tasks',
    'timeEntries',
    'quotations',
    'knowledgeDocs',
  ],
  portal: ['clients', 'campaigns', 'tasks', 'timeEntries', 'invoices', 'vaultFiles', 'clientMessages'],
  admin: [
    'workspaceRoles',
    'clients',
    'deals',
    'invoices',
    'recurringExpenses',
    'tasks',
    'campaigns',
    'tickets',
    'leaveRequests',
    'leadContacts',
    'employeeProfiles',
    'salesPerformance',
    'followUpReminders',
    'teamMembers',
    'chatterLogs',
    'quotations',
    'ownerNotes',
    'ownerPhoneTargets',
    'vaultFiles',
    'attendanceLogs',
    'clientMessages',
    'recruitmentCandidates',
    'commsBroadcasts',
    'npsSurveys',
    'leadRoutingRules',
    'employeeLeadSubmissions',
  ],
  settings: [
    'clients',
    'deals',
    'campaigns',
    'tasks',
    'leaveRequests',
    'timeEntries',
    'invoices',
    'expenses',
    'workspaceRoles',
  ],
};

/**
 * Computes the minimal set of Firestore collections that should have live `onSnapshot`
 * listeners for the currently open ERP module, drastically reducing Spark free-tier reads.
 */
export function getCollectionsForNav(
  activeNav: NavSection,
  opts: CollectionRoutingOptions,
): CollectionKey[] {
  const set = new Set<CollectionKey>(NAV_COLLECTION_MAP[activeNav] ?? BASE_HOME_COLLECTIONS);

  if (activeNav === 'home') {
    set.add('attendanceLogs');
    if (opts.dashboardTab === 'employee') {
      set.add('leadContacts');
      set.add('calendarEvents');
      set.add('timeEntries');
      set.add('employeeProfiles');
    } else {
      set.add('deals');
      set.add('invoices');
      set.add('expenses');
    }
  }

  if (opts.canViewOwnerNotes && (activeNav === 'home' || activeNav === 'overview' || activeNav === 'admin')) {
    set.add('ownerNotes');
  } else {
    set.delete('ownerNotes');
  }

  if (opts.canManageTeam && (activeNav === 'home' || activeNav === 'overview' || activeNav === 'admin')) {
    set.add('ownerPhoneTargets');
  } else {
    set.delete('ownerPhoneTargets');
  }

  return Array.from(set);
}
