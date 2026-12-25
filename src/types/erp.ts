export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD';

export type ClientStatus = 'active' | 'onboarding' | 'paused' | 'churned';
export type ClientHealth = 'healthy' | 'at_risk' | 'expansion';
export type BillingCycle = 'monthly' | 'quarterly' | 'project';

export type DealStage = 'lead' | 'discovery' | 'proposal' | 'negotiation' | 'won' | 'lost';

export type LeadContactStatus =
  | 'new'
  | 'contacted'
  | 'follow_up'
  | 'qualified'
  | 'converted'
  | 'not_interested';

export type LeadContactSource =
  | 'Referral / Partner'
  | 'Team Member'
  | 'Area Lead Search'
  | 'Instagram / DM'
  | 'WhatsApp'
  | 'Meta / Google Ads'
  | 'Cold Call'
  | 'Website Form'
  | 'Walk-in / Event'
  | 'Other';

export type QuotationStatus = 'draft' | 'sent' | 'confirmed' | 'invoiced' | 'cancelled';

export type CampaignChannel =
  | 'Meta Ads'
  | 'Google Ads'
  | 'TikTok Ads'
  | 'LinkedIn Ads'
  | 'SEO & Content'
  | 'Email & CRM'
  | 'Programmatic'
  | 'Brand & PR';

export type CampaignStatus = 'draft' | 'active' | 'paused' | 'completed';

export type AutomationChannel = 'Email' | 'Slack / Discuss' | 'CRM Pipeline' | 'Billing';
export type AutomationStatus = 'active' | 'paused' | 'draft';

export type DeliverableType =
  | 'Ad Creative'
  | 'Landing Page'
  | 'Strategy Deck'
  | 'Video Asset'
  | 'SEO Content'
  | 'Media Plan'
  | 'Social Calendar'
  | 'Analytics Report';

export type TaskStatus = 'briefing' | 'in_production' | 'client_review' | 'approved' | 'live';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type Department =
  | 'Strategy'
  | 'Creative'
  | 'Paid Media'
  | 'Account Mgmt'
  | 'Analytics'
  | 'Development';

export type TeamMemberStatus = 'active' | 'contractor' | 'away';

export type LeaveType =
  | 'Paid Time Off'
  | 'Sick Leave'
  | 'Remote Work'
  | 'Conference / Training';

export type LeaveStatus = 'pending' | 'approved' | 'refused';

export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'overdue' | 'void';

export type ExpenseCategory =
  | 'MarTech SaaS'
  | 'Freelancer'
  | 'Production'
  | 'Media Tooling'
  | 'Overhead';

export type ExpenseStatus = 'pending' | 'approved' | 'paid';
export type RecurringFrequency = 'monthly' | 'quarterly' | 'yearly';
export type RecurringExpenseStatus = 'active' | 'paused';

export type TicketCategory =
  | 'Creative Revision'
  | 'Tracking & Analytics'
  | 'Media Urgent'
  | 'Billing'
  | 'General Support';

export type TicketStage = 'new' | 'in_progress' | 'waiting_client' | 'solved';

export type KnowledgeCategory =
  | 'SOP'
  | 'Onboarding'
  | 'Media Buying'
  | 'Creative Brief'
  | 'Sales Playbook';

export type ChatterChannel =
  | 'general'
  | 'creative-reviews'
  | 'media-buying'
  | 'sales-wins'
  | 'record-note';

export type ChatterLogType = 'note' | 'message' | 'activity';

export type WorkspaceRoleType =
  | 'owner'
  | 'account_manager'
  | 'creative_media'
  | 'client_viewer';

export type WorkspaceInviteStatus = 'active' | 'invited' | 'revoked';

export type CreativeStatus = 'testing' | 'winner' | 'fatigued' | 'paused';

export type CreativeFormat = '9:16 Video' | '1:1 Static' | '4:5 Carousel' | 'Search RSA' | 'Landing Page';

export type CalendarEventCategory = 'event' | 'post' | 'work';
export type CalendarEventStatus = 'scheduled' | 'in_progress' | 'completed' | 'missed';

export type NavSection =
  | 'home'
  | 'copilot'
  | 'overview'
  | 'calendar'
  | 'discuss'
  | 'crm'
  | 'sales'
  | 'campaigns'
  | 'deliverables'
  | 'time'
  | 'finance'
  | 'hr'
  | 'helpdesk'
  | 'knowledge'
  | 'portal'
  | 'settings'
  | 'admin';

export interface UserProfile {
  id: string;
  displayName: string;
  email: string;
  agencyName: string;
  currency: CurrencyCode;
  defaultTaxRate: number;
  targetUtilization: number;
  seededDemo: boolean;
}

export interface Client {
  id: string;
  ownerId: string;
  uniqueCode?: string;
  name: string;
  industry: string;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
  website?: string;
  gstin?: string;
  billingAddress?: string;
  tags?: string[];
  status: ClientStatus;
  health: ClientHealth;
  monthlyRetainer: number;
  retainerHours: number;
  billingCycle: BillingCycle;
  accountManager: string;
  renewalDate: string;
  notes: string;
}

export interface ServiceCatalogItem {
  id: string;
  sku: string;
  name: string;
  category: 'Retainer' | 'Creative & Video' | 'Paid Media' | 'SEO & Web' | 'Strategy';
  billingUnit: 'per month' | 'one-time' | 'per pack' | 'per sprint';
  unitPrice: number;
  taxRate: number;
  defaultHours: number;
  description: string;
}

export interface Deal {
  id: string;
  ownerId: string;
  uniqueCode?: string;
  title: string;
  companyName: string;
  contactName: string;
  contactEmail: string;
  stage: DealStage;
  value: number;
  probability: number;
  expectedCloseDate: string;
  serviceLines: string[];
  notes: string;
}

export interface LeadContact {
  id: string;
  ownerId: string;
  businessName: string;
  contactPerson: string;
  phone: string;
  email: string;
  area: string;
  category: string;
  source: LeadContactSource;
  generatedBy: string;
  status: LeadContactStatus;
  followUpDate: string; // '' or YYYY-MM-DD
  estimatedValue: number;
  website: string;
  companyAbout?: string;
  pitchAngle?: string;
  notes: string;
}

export interface Quotation {
  id: string;
  ownerId: string;
  quoteNumber: string;
  clientId: string;
  clientName: string;
  title: string;
  status: QuotationStatus;
  validUntil: string;
  retainerAmount: number;
  setupFee: number;
  discountPct: number;
  taxRate: number;
  totalAmount: number;
  lineItems: string[];
  notes: string;
}

export interface Campaign {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  name: string;
  channel: CampaignChannel;
  status: CampaignStatus;
  budget: number;
  spent: number;
  impressions: number;
  clicks: number;
  conversions: number;
  revenueAttributed: number;
  startDate: string;
  endDate: string;
}

export interface AutomationFlow {
  id: string;
  ownerId: string;
  name: string;
  trigger: string;
  actionSummary: string;
  channel: AutomationChannel;
  status: AutomationStatus;
  enrolledCount: number;
  conversionRate: number;
}

export interface DeliverableChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface DeliverableTask {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  campaignId: string;
  title: string;
  deliverableType: DeliverableType;
  status: TaskStatus;
  priority: TaskPriority;
  assignee: string;
  dueDate: string;
  estimatedHours: number;
  assetUrl: string;
  notes: string;
  /** Compact Firestore-synced subtask list ("1|Label" or "0|Label"). */
  checklistLogs?: string[];
  /** Optional latest feedback note submitted by Client Portal when requesting revision. */
  revisionNote?: string;
}

export interface TeamMember {
  id: string;
  ownerId: string;
  name: string;
  role: string;
  department: Department;
  weeklyCapacityHours: number;
  hourlyCostRate: number;
  billableRate: number;
  targetUtilization: number;
  status: TeamMemberStatus;
}

export interface LeaveRequest {
  id: string;
  ownerId: string;
  memberId: string;
  memberName: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  status: LeaveStatus;
  notes: string;
}

export interface TimeEntry {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  memberId: string;
  memberName: string;
  taskTitle: string;
  date: string;
  hours: number;
  billable: boolean;
  hourlyRate: number;
  costRate: number;
  notes: string;
}

export type GstTaxMode = 'cgst_sgst' | 'igst';

export interface InvoicePaymentEntry {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  method: string; // UPI / Bank Transfer / Cash / Cheque / Card
  reference: string;
  recordedBy: string;
}

export interface Invoice {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  status: InvoiceStatus;
  retainerFee: number;
  projectFee: number;
  mediaPassThrough: number;
  taxRate: number;
  totalAmount: number;
  lineSummary: string[];
  notes: string;
  /** Compact Firestore-synced payment receipts ("date|amount|method|reference|recordedBy"). */
  paymentLogs?: string[];
  /** Optional HSN / SAC code printed on GST tax invoices (default 998314 for marketing services). */
  hsnSac?: string;
  /** CGST+SGST split vs IGST for interstate billing. */
  gstMode?: GstTaxMode;
}

export interface Expense {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  vendor: string;
  category: ExpenseCategory;
  amount: number;
  date: string;
  billableToClient: boolean;
  status: ExpenseStatus;
  notes: string;
}

export interface RecurringExpense {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  vendor: string;
  category: ExpenseCategory;
  amount: number;
  frequency: RecurringFrequency;
  dayOfMonth: number; // 1..28
  nextRunDate: string; // YYYY-MM-DD
  lastPostedDate: string; // '' or YYYY-MM-DD
  billableToClient: boolean;
  autoApprove: boolean;
  status: RecurringExpenseStatus;
  notes: string;
}

export interface HelpdeskTicket {
  id: string;
  ownerId: string;
  ticketNumber: string;
  clientId: string;
  clientName: string;
  subject: string;
  category: TicketCategory;
  priority: TaskPriority;
  stage: TicketStage;
  assignee: string;
  dueDate: string;
  notes: string;
}

export interface KnowledgeDoc {
  id: string;
  ownerId: string;
  title: string;
  category: KnowledgeCategory;
  author: string;
  summary: string;
  content: string;
  pinned: boolean;
}

export interface ChatterLog {
  id: string;
  ownerId: string;
  channel: ChatterChannel;
  recordType: string;
  recordId: string;
  recordTitle: string;
  author: string;
  message: string;
  logType: ChatterLogType;
  activityDueDate: string;
  done: boolean;
  /** Client-derived millisecond timestamp from Firestore updatedAt/createdAt (stripped before writes). */
  updatedAtMs?: number;
}

export interface CalendarEvent {
  id: string;
  ownerId: string;
  title: string;
  category: CalendarEventCategory;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  platform: string;
  clientId: string;
  clientName: string;
  assignee: string;
  priority: TaskPriority;
  status: CalendarEventStatus;
  location: string;
  notes: string;
}

export const CALENDAR_PLATFORMS: string[] = [
  'Instagram',
  'YouTube',
  'LinkedIn',
  'Facebook',
  'X / Twitter',
  'WhatsApp',
  'Website / Blog',
  'Studio / Shoot',
  'Google Meet / Zoom',
];

export interface QuotaCounters {
  reads: number;
  writes: number;
  deletes: number;
}

export const CAMPAIGN_CHANNELS: CampaignChannel[] = [
  'Meta Ads',
  'Google Ads',
  'TikTok Ads',
  'LinkedIn Ads',
  'SEO & Content',
  'Email & CRM',
  'Programmatic',
  'Brand & PR',
];

export const AUTOMATION_CHANNELS: AutomationChannel[] = [
  'Email',
  'Slack / Discuss',
  'CRM Pipeline',
  'Billing',
];

export const DELIVERABLE_TYPES: DeliverableType[] = [
  'Ad Creative',
  'Landing Page',
  'Strategy Deck',
  'Video Asset',
  'SEO Content',
  'Media Plan',
  'Social Calendar',
  'Analytics Report',
];

export const TASK_STATUSES: { value: TaskStatus; label: string }[] = [
  { value: 'briefing', label: 'Briefing' },
  { value: 'in_production', label: 'In Production' },
  { value: 'client_review', label: 'Client Review' },
  { value: 'approved', label: 'Approved' },
  { value: 'live', label: 'Live' },
];

export const DEAL_STAGES: { value: DealStage; label: string; defaultProb: number }[] = [
  { value: 'lead', label: 'New', defaultProb: 15 },
  { value: 'discovery', label: 'Qualified', defaultProb: 30 },
  { value: 'proposal', label: 'Proposition', defaultProb: 55 },
  { value: 'negotiation', label: 'Negotiation', defaultProb: 80 },
  { value: 'won', label: 'Won', defaultProb: 100 },
  { value: 'lost', label: 'Lost', defaultProb: 0 },
];

export const LEAD_CONTACT_STATUSES: { value: LeadContactStatus; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'follow_up', label: 'Follow-Up' },
  { value: 'qualified', label: 'Qualified' },
  { value: 'converted', label: 'Converted' },
  { value: 'not_interested', label: 'Not Interested' },
];

export const LEAD_CONTACT_SOURCES: LeadContactSource[] = [
  'Referral / Partner',
  'Team Member',
  'Area Lead Search',
  'Instagram / DM',
  'WhatsApp',
  'Meta / Google Ads',
  'Cold Call',
  'Website Form',
  'Walk-in / Event',
  'Other',
];

export const QUOTATION_STATUSES: { value: QuotationStatus; label: string }[] = [
  { value: 'draft', label: 'Quotation' },
  { value: 'sent', label: 'Quotation Sent' },
  { value: 'confirmed', label: 'Sales Order' },
  { value: 'invoiced', label: 'Invoiced' },
  { value: 'cancelled', label: 'Cancelled' },
];

export const TICKET_STAGES: { value: TicketStage; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'waiting_client', label: 'Waiting Client' },
  { value: 'solved', label: 'Solved' },
];

export const TICKET_CATEGORIES: TicketCategory[] = [
  'Creative Revision',
  'Tracking & Analytics',
  'Media Urgent',
  'Billing',
  'General Support',
];

export const LEAVE_TYPES: LeaveType[] = [
  'Paid Time Off',
  'Sick Leave',
  'Remote Work',
  'Conference / Training',
];

export const KNOWLEDGE_CATEGORIES: KnowledgeCategory[] = [
  'SOP',
  'Onboarding',
  'Media Buying',
  'Creative Brief',
  'Sales Playbook',
];

export const CHATTER_CHANNELS: { value: Exclude<ChatterChannel, 'record-note'>; label: string; desc: string }[] = [
  { value: 'general', label: '#general', desc: 'Agency-wide announcements & standups' },
  { value: 'creative-reviews', label: '#creative-reviews', desc: 'Video cuts, ad creative & copy approvals' },
  { value: 'media-buying', label: '#media-buying', desc: 'ROAS alerts, pacing shifts & bid strategies' },
  { value: 'sales-wins', label: '#sales-wins', desc: 'Closed retainers, proposals & expansion wins' },
];

export const DEPARTMENTS: Department[] = [
  'Strategy',
  'Creative',
  'Paid Media',
  'Account Mgmt',
  'Analytics',
  'Development',
];

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'MarTech SaaS',
  'Freelancer',
  'Production',
  'Media Tooling',
  'Overhead',
];

export const SERVICE_LINE_OPTIONS: string[] = [
  'Paid Social',
  'Paid Search',
  'SEO & Content',
  'Creative Studio',
  'CRO & Web',
  'Lifecycle & Email',
  'Brand Strategy',
  'Analytics & Attribution',
];

export interface WorkspaceRole {
  id: string;
  ownerId: string;
  name: string;
  email: string;
  role: WorkspaceRoleType;
  assignedClientIds: string[];
  allowedSections?: NavSection[];
  status: WorkspaceInviteStatus;
}

export type StudioThemeId = 'pop' | 'acid' | 'sunset';

export interface WorkspaceSettings {
  ownerId: string;
  agencyName: string;
  currency: CurrencyCode;
  defaultTaxRate: number;
  targetUtilization: number;
  mrrGoal: number;
  studioTheme: StudioThemeId;
  gstin?: string;
  upiId?: string;
  bankDetails?: string;
  agencyAddress?: string;
  agencyPhone?: string;
}

export interface WorkspaceAccess {
  id: string;
  ownerId: string;
  memberEmail: string;
  memberName: string;
  role: WorkspaceRoleType;
  assignedClientIds: string[];
  allowedSections?: NavSection[];
  status: WorkspaceInviteStatus;
  agencyName: string;
}

export const ALL_ASSIGNABLE_SECTIONS: { id: Exclude<NavSection, 'home' | 'admin'>; label: string; group: string }[] = [
  { id: 'copilot', label: 'AI Copilot', group: 'Intelligence' },
  { id: 'overview', label: 'Dashboards & BI', group: 'Intelligence' },
  { id: 'calendar', label: 'Calendar & Schedule', group: 'Delivery' },
  { id: 'discuss', label: 'Discuss & Chatter', group: 'Collaboration' },
  { id: 'crm', label: 'CRM & Clients', group: 'Growth' },
  { id: 'sales', label: 'Sales & Quotes', group: 'Growth' },
  { id: 'campaigns', label: 'Marketing & Ads', group: 'Growth' },
  { id: 'deliverables', label: 'Projects & Tasks', group: 'Delivery' },
  { id: 'time', label: 'Timesheets & Timer', group: 'Delivery' },
  { id: 'finance', label: 'Accounting & P&L', group: 'Finance' },
  { id: 'hr', label: 'Employees & HR', group: 'Operations' },
  { id: 'helpdesk', label: 'Helpdesk & SLA', group: 'Operations' },
  { id: 'knowledge', label: 'Knowledge & SOPs', group: 'Operations' },
  { id: 'portal', label: 'Client Portal', group: 'Clients' },
  { id: 'settings', label: 'Settings & Sync', group: 'System' },
];

export interface UtmLink {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  label: string;
  baseUrl: string;
  source: string;
  medium: string;
  campaign: string;
  content: string;
  term: string;
  fullUrl: string;
}

export interface CreativeAsset {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  campaignName: string;
  title: string;
  channel: CampaignChannel;
  format: CreativeFormat;
  status: CreativeStatus;
  hookLine: string;
  ctr: number;
  roas: number;
  spend: number;
  assetUrl: string;
}

export interface MediaPlanRow {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  quarter: string;
  channel: CampaignChannel;
  month1Budget: number;
  month2Budget: number;
  month3Budget: number;
  actualSpend: number;
  targetRoas: number;
  notes: string;
}

export const WORKSPACE_ROLES: { value: WorkspaceRoleType; label: string; desc: string }[] = [
  {
    value: 'owner',
    label: 'Owner',
    desc: 'Full ERP visibility — sees every record, input, margin, attendance log, calendar, lead sheet & billing just like Admin.',
  },
  {
    value: 'creative_media',
    label: 'Employee',
    desc: 'Focused workspace: Lead Sheet, Discussions, Attendance (Time In / Time Out), Calendar & Important Notes.',
  },
  {
    value: 'client_viewer',
    label: 'Client',
    desc: 'Restricted Client Portal showing ONLY the sections and assigned brand account(s) managed by Admin.',
  },
];

export const CREATIVE_STATUSES: { value: CreativeStatus; label: string }[] = [
  { value: 'testing', label: 'Testing' },
  { value: 'winner', label: 'Winner' },
  { value: 'fatigued', label: 'Fatigued' },
  { value: 'paused', label: 'Paused' },
];

export const CREATIVE_FORMATS: CreativeFormat[] = [
  '9:16 Video',
  '1:1 Static',
  '4:5 Carousel',
  'Search RSA',
  'Landing Page',
];

export const BLUEPRINT_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  idMax: 128,
  nameMax: 120,
  titleMax: 160,
  emailMax: 160,
  notesMax: 1000,
  assetUrlMax: 300,
  serviceLinesMax: 8,
  lineSummaryMax: 10,
  employeePdfMaxBytes: 650 * 1024, // 650 KB raw PDF (~880 KB base64, safely under Firestore 1 MiB limit)
  employeePdfDataUrlMaxChars: 900000,
  vaultFileMaxBytes: 600 * 1024, // 600 KB compact file upload limit
  vaultFileDataUrlMaxChars: 900000,
} as const;

export type EmployeeProfileStatus = 'active' | 'probation' | 'on_leave' | 'inactive';

export interface EmployeeProfile {
  id: string;
  ownerId: string;
  employeeCode: string;
  fullName: string;
  email: string; // Lowercase login email used for strict self-only employee access
  phone: string;
  department: Department;
  designation: string;
  dateOfBirth: string;
  joinDate: string;
  address: string;
  emergencyContact: string;
  govtIdRef: string;
  monthlySalary: number;
  status: EmployeeProfileStatus;
  pdfFileName: string;
  pdfUploadedAt: string;
  pdfSizeBytes: number;
  pdfSummaryText: string;
  notes: string;
}

export interface EmployeePdfDocument {
  id: string; // Same ID as EmployeeProfile.id
  ownerId: string;
  employeeEmail: string; // Lowercase email matching EmployeeProfile.email for strict PII rules
  fileName: string;
  mimeType: 'application/pdf';
  sizeBytes: number;
  pdfDataUrl: string; // data:application/pdf;base64,...
  uploadedAt: string;
}

export interface SalesPerformanceRecord {
  id: string;
  ownerId: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  department: Department;
  leadsCollected: number;
  leadsWorking: number;
  leadsCompleted: number;
  callsMade: number;
  followUpsDone: number;
  targetLeads: number;
  periodLabel: string;
  updatedNote: string;
}

export type FollowUpPriority = 'low' | 'normal' | 'urgent';
export type FollowUpStatus = 'upcoming' | 'completed' | 'snoozed';
export type ClientVisitStatus = 'none' | 'going_to_visit' | 'on_visit' | 'visited_client';

export type CallNoteOutcome =
  | 'connected'
  | 'interested'
  | 'callback'
  | 'proposal_sent'
  | 'objection'
  | 'no_answer'
  | 'won'
  | 'lost';

export type VoiceInputLanguage = 'auto' | 'hinglish' | 'hindi' | 'bengali' | 'english';

export interface CallNoteEntry {
  id: string;
  calledAt: string; // ISO timestamp
  loggedBy: string;
  outcome: CallNoteOutcome;
  spokenLanguage: VoiceInputLanguage;
  summaryText: string; // Plain-English chat-style text understandable by everyone
  clientObjection?: string;
  nextCallTalkTrack?: string;
}

export interface FollowUpReminder {
  id: string;
  ownerId: string;
  leadId: string;
  clientId: string;
  businessName: string;
  contactName: string;
  phone: string;
  followUpDate: string; // YYYY-MM-DD
  followUpTime: string; // HH:MM (24h)
  clientRemarks: string; // What the client said (latest summary)
  nextAction: string;
  priority: FollowUpPriority;
  status: FollowUpStatus;
  visitStatus?: ClientVisitStatus;
  visitUpdatedAt?: string;
  visitUpdatedBy?: string;
  assignedTo: string;
  createdBy: string;
  notifyAdmin: boolean;
  callUpdates?: CallNoteEntry[];
  lastCallStudyBrief?: string;
}

export const CLIENT_VISIT_STATUSES: {
  value: Exclude<ClientVisitStatus, 'none'>;
  label: string;
  shortLabel: string;
  hint: string;
}[] = [
  {
    value: 'going_to_visit',
    label: 'Going to Visit',
    shortLabel: 'Going to Visit',
    hint: 'Employee needs to go / scheduled for an in-person client visit',
  },
  {
    value: 'on_visit',
    label: 'On Visit',
    shortLabel: 'On Visit',
    hint: 'Employee is currently out on the client visit right now',
  },
  {
    value: 'visited_client',
    label: 'Visited Client',
    shortLabel: 'Visited Client',
    hint: 'Employee completed the in-person client visit after the call',
  },
];

export const EMPLOYEE_PROFILE_STATUSES: { value: EmployeeProfileStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'probation', label: 'Probation' },
  { value: 'on_leave', label: 'On Leave' },
  { value: 'inactive', label: 'Inactive' },
];

export const FOLLOW_UP_PRIORITIES: { value: FollowUpPriority; label: string }[] = [
  { value: 'urgent', label: 'Urgent Call' },
  { value: 'normal', label: 'Normal' },
  { value: 'low', label: 'Low Priority' },
];

export type OwnerNoteSeverity = 'urgent' | 'minor';
export type OwnerNoteStatus = 'open' | 'acknowledged' | 'resolved';
export type OwnerNotePriorityLevel = 'p1_critical' | 'p2_high' | 'p3_normal' | 'p4_low';
export type OwnerNoteDefaultCategory =
  | 'Urgent Work'
  | 'Business Update'
  | 'Client Escalation'
  | 'Financial'
  | 'Legal'
  | 'Media Buying'
  | 'HR'
  | 'Finance & Cashflow'
  | 'Team Decision'
  | 'Operations';
export type OwnerNoteCategory = string;

export interface OwnerNote {
  id: string;
  ownerId: string;
  title: string;
  details: string;
  severity: OwnerNoteSeverity;
  priorityLevel?: OwnerNotePriorityLevel;
  category: OwnerNoteCategory;
  status: OwnerNoteStatus;
  pinned: boolean;
  targetOwner: string;
  handledBy: string;
  createdBy: string;
  resolvedBy: string;
  discussionLog: string[];
  pushNotifyOnCreate?: boolean;
  pushNotifyOnUpdate?: boolean;
  lastPushAt?: string;
  lastPushSummary?: string;
  updatedAtMs?: number;
}

export const OWNER_NOTE_CATEGORIES: OwnerNoteDefaultCategory[] = [
  'Urgent Work',
  'Business Update',
  'Client Escalation',
  'Financial',
  'Legal',
  'Media Buying',
  'HR',
  'Finance & Cashflow',
  'Team Decision',
  'Operations',
];

export const OWNER_NOTE_SEVERITIES: { value: OwnerNoteSeverity; label: string; hint: string }[] = [
  { value: 'urgent', label: 'Urgent', hint: 'Immediate owner action / critical business work' },
  { value: 'minor', label: 'Minor', hint: 'Important business note / routine update' },
];

export const OWNER_NOTE_PRIORITIES: {
  value: OwnerNotePriorityLevel;
  code: 'P1' | 'P2' | 'P3' | 'P4';
  label: string;
  shortLabel: string;
  hint: string;
}[] = [
  {
    value: 'p1_critical',
    code: 'P1',
    label: 'P1 · Critical',
    shortLabel: 'P1 Critical',
    hint: 'Top priority listing & instant push to all Owner phones',
  },
  {
    value: 'p2_high',
    code: 'P2',
    label: 'P2 · High Priority',
    shortLabel: 'P2 High',
    hint: 'Same-day priority action & phone push alert',
  },
  {
    value: 'p3_normal',
    code: 'P3',
    label: 'P3 · Normal',
    shortLabel: 'P3 Normal',
    hint: 'Standard business update & app notification',
  },
  {
    value: 'p4_low',
    code: 'P4',
    label: 'P4 · Low',
    shortLabel: 'P4 Low',
    hint: 'Logged in priority queue for review',
  },
];

export type OwnerPhoneChannel = 'sms_whatsapp' | 'sms' | 'whatsapp' | 'webhook';
export type OwnerPhoneMinPriority = 'all' | 'p1_p2_urgent';

export interface OwnerPhoneTarget {
  id: string;
  ownerId: string;
  ownerName: string;
  phoneNumber: string;
  channel: OwnerPhoneChannel;
  minPriority: OwnerPhoneMinPriority;
  enabled: boolean;
  notes?: string;
  updatedAtMs?: number;
}

export interface OwnerPushDispatchRecipient {
  ownerName: string;
  phoneNumber: string;
  channel: OwnerPhoneChannel;
  status: 'delivered' | 'queued' | 'skipped' | 'failed';
  provider: string;
  detail: string;
  waLink?: string;
}

export interface OwnerPushDispatchLog {
  id: string;
  noteId: string;
  noteTitle: string;
  trigger: 'created' | 'updated';
  priorityLevel: OwnerNotePriorityLevel;
  severity: OwnerNoteSeverity;
  appNotified: boolean;
  deliveredCount: number;
  queuedCount: number;
  mode: string;
  dispatchedAt: string;
  recipients: OwnerPushDispatchRecipient[];
}

export type VaultCategory =
  | 'Client Contract'
  | 'Creative Deliverable'
  | 'Expense Receipt'
  | 'Brand Guideline'
  | 'Employee KYC'
  | 'General';

export type VaultAccessScope = 'owner_admin' | 'team' | 'client_shared';
export type VaultStorageType = 'url' | 'inline';

export interface VaultFile {
  id: string;
  ownerId: string;
  title: string;
  category: VaultCategory;
  storageType: VaultStorageType;
  externalUrl: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  fileDataUrl: string;
  accessScope: VaultAccessScope;
  clientId: string;
  clientName: string;
  employeeId: string;
  employeeEmail: string;
  uploadedBy: string;
  uploadedAt: string;
  notes: string;
}

export const VAULT_CATEGORIES: VaultCategory[] = [
  'Client Contract',
  'Creative Deliverable',
  'Expense Receipt',
  'Brand Guideline',
  'Employee KYC',
  'General',
];

export const VAULT_ACCESS_SCOPES: { value: VaultAccessScope; label: string; hint: string }[] = [
  { value: 'team', label: 'Team Internal', hint: 'Visible to Owners & Employees' },
  { value: 'owner_admin', label: 'Owner / Employee Self', hint: 'Private to Owners & tagged Employee email' },
  { value: 'client_shared', label: 'Client Portal Shared', hint: 'Shared with agency team & assigned Client Portal' },
];

export type AttendanceStatus = 'clocked_in' | 'clocked_out';

export interface AttendanceLog {
  id: string;
  ownerId: string;
  userEmail: string;
  userName: string;
  date: string; // YYYY-MM-DD
  timeIn: string; // HH:MM (24h)
  timeOut: string; // HH:MM (24h) or '' while clocked in
  totalHours: number; // Decimal hours (0 while clocked in)
  status: AttendanceStatus;
  notes: string;
}

export type ClientMessageSenderRole = 'agency' | 'client';

export interface ClientMessage {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  senderEmail: string;
  senderName: string;
  senderRole: ClientMessageSenderRole;
  message: string;
  sentAtIso: string;
}

export type ApplicantStage =
  | 'applied'
  | 'screening'
  | 'interview'
  | 'offer'
  | 'hired'
  | 'rejected';

export interface RecruitmentCandidate {
  id: string;
  ownerId: string;
  fullName: string;
  roleTitle: string;
  department: Department;
  email: string;
  phone: string;
  source: string;
  expectedMonthlySalary: number;
  resumeUrl: string;
  stage: ApplicantStage;
  interviewNotes: string;
  createdAtIso: string;
}

export type CommsChannel = 'Email' | 'SMS' | 'WhatsApp';
export type CommsAudience = 'All Leads' | 'Active Clients' | 'Follow-Up Due';
export type CommsDeliveryStatus = 'draft' | 'queued' | 'sent';

export interface CommsBroadcast {
  id: string;
  ownerId: string;
  channel: CommsChannel;
  audience: CommsAudience;
  subject: string;
  body: string;
  recipientCount: number;
  status: CommsDeliveryStatus;
  sentBy: string;
  sentAtIso: string;
}

export interface NpsSurveyResponse {
  id: string;
  ownerId: string;
  clientName: string;
  score: number;
  feedback: string;
  submittedBy: string;
  submittedAtIso: string;
}

export type LeadRoutingMatchField = 'area' | 'category' | 'source' | 'minValue';

export interface LeadRoutingRule {
  id: string;
  ownerId: string;
  label: string;
  matchField: LeadRoutingMatchField;
  matchValue: string;
  assigneeName: string;
  active: boolean;
}

export type EmployeeActivationStatus = 'pending_approval' | 'approved' | 'rejected';
export type EmployeeAuthProvider = 'password' | 'google';

export interface EmployeeActivationRecord {
  uid: string;
  ownerId: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string;
  department: Department;
  authProvider: EmployeeAuthProvider;
  passwordSet: boolean;
  emailVerified: boolean;
  onboardingCompleted: boolean;
  status: EmployeeActivationStatus;
  assignedRole: WorkspaceRoleType | '';
  adminNote: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export type EmployeeLeadSubmissionUrgency = 'low' | 'normal' | 'urgent';

export type EmployeeLeadSubmissionStatus =
  | 'pending_review'
  | 'sent_to_followup'
  | 'sent_to_pipeline'
  | 'sent_to_both'
  | 'returned'
  | 'archived';

export interface EmployeeLeadSubmission {
  id: string;
  ownerId: string;
  businessName: string;
  contactPerson: string;
  phone: string;
  email: string;
  area: string;
  category: string;
  source: LeadContactSource;
  estimatedValue: number;
  website: string;
  notes: string;
  urgency: EmployeeLeadSubmissionUrgency;
  status: EmployeeLeadSubmissionStatus;
  submittedByName: string;
  submittedByEmail: string;
  submittedAtIso: string;
  sourceLeadId: string;
  ownerNote: string;
  reviewedBy: string;
  reviewedAtIso: string;
  linkedReminderId: string;
  linkedDealId: string;
  linkedLeadId: string;
}
