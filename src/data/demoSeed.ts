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
  Quotation,
  TeamMember,
  TimeEntry,
  UserProfile,
  UtmLink,
  WorkspaceRole,
} from '../types/erp';

export interface ErpDataset {
  profile: UserProfile;
  clients: Client[];
  deals: Deal[];
  quotations: Quotation[];
  campaigns: Campaign[];
  automations: AutomationFlow[];
  tasks: DeliverableTask[];
  teamMembers: TeamMember[];
  leaveRequests: LeaveRequest[];
  timeEntries: TimeEntry[];
  invoices: Invoice[];
  expenses: Expense[];
  tickets: HelpdeskTicket[];
  knowledgeDocs: KnowledgeDoc[];
  chatterLogs: ChatterLog[];
  workspaceRoles: WorkspaceRole[];
  utmLinks: UtmLink[];
  creativeAssets: CreativeAsset[];
  mediaPlans: MediaPlanRow[];
}

export function createEmptyDataset(
  ownerId = 'local_workspace',
  profileOverrides: Partial<UserProfile> = {},
): ErpDataset {
  return {
    profile: {
      id: ownerId,
      displayName: 'Agency Owner',
      email: '',
      agencyName: 'My Marketing Agency',
      currency: 'USD',
      defaultTaxRate: 8.5,
      targetUtilization: 78,
      seededDemo: false,
      ...profileOverrides,
    },
    clients: [],
    deals: [],
    quotations: [],
    campaigns: [],
    automations: [],
    tasks: [],
    teamMembers: [],
    leaveRequests: [],
    timeEntries: [],
    invoices: [],
    expenses: [],
    tickets: [],
    knowledgeDocs: [],
    chatterLogs: [],
    workspaceRoles: [],
    utmLinks: [],
    creativeAssets: [],
    mediaPlans: [],
  };
}
