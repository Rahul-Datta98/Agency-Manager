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
  EmployeeLeadSubmission,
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
  Quotation,
  RecruitmentCandidate,
  RecurringExpense,
  SalesPerformanceRecord,
  TeamMember,
  TimeEntry,
  UserProfile,
  UtmLink,
  VaultFile,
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
  calendarEvents: CalendarEvent[];
  recurringExpenses: RecurringExpense[];
  leadContacts: LeadContact[];
  employeeProfiles: EmployeeProfile[];
  salesPerformance: SalesPerformanceRecord[];
  followUpReminders: FollowUpReminder[];
  ownerNotes: OwnerNote[];
  ownerPhoneTargets?: OwnerPhoneTarget[];
  vaultFiles?: VaultFile[];
  attendanceLogs?: AttendanceLog[];
  clientMessages?: ClientMessage[];
  recruitmentCandidates?: RecruitmentCandidate[];
  commsBroadcasts?: CommsBroadcast[];
  npsSurveys?: NpsSurveyResponse[];
  leadRoutingRules?: LeadRoutingRule[];
  employeeLeadSubmissions?: EmployeeLeadSubmission[];
}

export function createEmptyDataset(
  ownerId = 'local_workspace',
  profileOverrides: Partial<UserProfile> = {},
): ErpDataset {
  return {
    profile: {
      id: ownerId,
      displayName: 'Desi Muchads Owner',
      email: '',
      agencyName: 'Desi Muchads',
      currency: 'INR',
      defaultTaxRate: 18,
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
    calendarEvents: [],
    recurringExpenses: [],
    leadContacts: [],
    employeeProfiles: [],
    salesPerformance: [],
    followUpReminders: [],
    ownerNotes: [],
    ownerPhoneTargets: [],
    vaultFiles: [],
    attendanceLogs: [],
    clientMessages: [],
    recruitmentCandidates: [],
    commsBroadcasts: [],
    npsSurveys: [],
    leadRoutingRules: [],
    employeeLeadSubmissions: [],
  };
}
