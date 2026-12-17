import type {
  CalendarEvent,
  DeliverableTask,
  EmployeeProfile,
  FollowUpReminder,
  LeadContact,
  TimeEntry,
  WorkspaceAccess,
  WorkspaceRoleType,
} from '../types/erp';
import { DESI_MUCHADS_SHARED_WORKSPACE_ID } from './workspaceSync';

export type DashboardTabMode = 'personal_owner' | 'employee';

export interface DashboardTabOption {
  id: DashboardTabMode;
  label: string;
  mobileLabel: string;
}

export interface WorkspaceSwitcherOption {
  id: string;
  label: string;
  kind: 'shared_hq' | 'personal_owner' | 'external';
}

export interface ImportantNotesAccess {
  canView: boolean;
  canReply: boolean;
  canManage: boolean;
  canViewOwnerPhones: boolean;
}

const LEGACY_AGENCY_NAMES = new Set([
  'meridian growth partners',
  'meridian studio',
  'meridian studio erp',
  'meridian erp',
  'my marketing agency',
]);

export function isLegacyMeridianWorkspaceName(raw: string | undefined | null): boolean {
  const clean = String(raw ?? '').trim().toLowerCase();
  if (!clean) return false;
  return LEGACY_AGENCY_NAMES.has(clean) || clean.startsWith('meridian growth');
}

export function normalizeAgencyBrandName(
  raw: string | undefined | null,
  fallback = 'Desi Muchads',
): string {
  const clean = String(raw ?? '').trim();
  if (!clean || isLegacyMeridianWorkspaceName(clean)) {
    return fallback;
  }
  return clean;
}

export function buildWorkspaceSwitcherOptions(input: {
  userUid: string | null;
  sharedWorkspaces: WorkspaceAccess[];
}): WorkspaceSwitcherOption[] {
  const options: WorkspaceSwitcherOption[] = [
    {
      id: DESI_MUCHADS_SHARED_WORKSPACE_ID,
      label: 'Desi Muchads HQ (Shared)',
      kind: 'shared_hq',
    },
  ];

  if (input.userUid) {
    options.push({
      id: input.userUid,
      label: 'Personal Owner',
      kind: 'personal_owner',
    });
  }

  for (const ws of input.sharedWorkspaces) {
    if (
      ws.status === 'revoked' ||
      ws.ownerId === DESI_MUCHADS_SHARED_WORKSPACE_ID ||
      ws.ownerId === input.userUid ||
      isLegacyMeridianWorkspaceName(ws.agencyName)
    ) {
      continue;
    }
    options.push({
      id: ws.ownerId,
      label: `${normalizeAgencyBrandName(ws.agencyName)} (${ws.role.replace('_', ' ')})`,
      kind: 'external',
    });
  }

  return options;
}

export function resolveDashboardTabFromRole(
  activeRole: WorkspaceRoleType,
  canManageTeam: boolean,
): DashboardTabMode {
  if (canManageTeam && activeRole === 'owner') {
    return 'personal_owner';
  }
  return 'employee';
}

export function resolveAvailableDashboardTabs(input: {
  canManageTeam: boolean;
  activeRole: WorkspaceRoleType;
}): DashboardTabOption[] {
  if (input.activeRole === 'client_viewer') {
    return [];
  }
  if (input.canManageTeam) {
    return [
      { id: 'personal_owner', label: 'Personal Owner', mobileLabel: 'Personal Owner' },
      { id: 'employee', label: 'Employee', mobileLabel: 'Employee' },
    ];
  }
  return [{ id: 'employee', label: 'Employee', mobileLabel: 'Employee' }];
}

export function resolveImportantNotesAccess(input: {
  activeRole: WorkspaceRoleType;
  canManageTeam: boolean;
  canEditOperations: boolean;
}): ImportantNotesAccess {
  const isInternalMember = input.activeRole !== 'client_viewer';
  const isOwnerManaging = input.canManageTeam && input.activeRole === 'owner';
  return {
    canView: isInternalMember,
    canReply: isInternalMember && input.canEditOperations,
    canManage: isOwnerManaging,
    canViewOwnerPhones: isOwnerManaging,
  };
}

export const EMPLOYEE_REQUIRED_LEAD_FIELDS = [
  'Business Name',
  'Contact Person',
  'Phone',
  'Email',
  'Area',
  'Category',
  'Pitch Angle',
  'Follow-Up Date',
  'Status',
] as const;

export const EMPLOYEE_REQUIRED_TASK_FIELDS = [
  'Title',
  'Client',
  'Deliverable Type',
  'Priority',
  'Due Date',
  'Status',
] as const;

export interface EmployeeWorkingFilterInput {
  leadContacts: LeadContact[];
  followUpReminders: FollowUpReminder[];
  tasks: DeliverableTask[];
  calendarEvents: CalendarEvent[];
  timeEntries: TimeEntry[];
  employeeProfiles: EmployeeProfile[];
  viewerName: string;
  viewerEmail?: string | null;
  onlyMine?: boolean;
  query?: string;
}

export interface EmployeeWorkingDataset {
  matchedProfile: EmployeeProfile | null;
  leads: LeadContact[];
  reminders: FollowUpReminder[];
  tasks: DeliverableTask[];
  schedule: CalendarEvent[];
  myHoursTotal: number;
  allActiveLeadsCount: number;
  dueRemindersCount: number;
  openTasksCount: number;
  upcomingScheduleCount: number;
}

function matchesActor(candidate: string | undefined | null, actorTokens: string[]): boolean {
  const clean = String(candidate ?? '').trim().toLowerCase();
  if (!clean) return false;
  return actorTokens.some((tok) => tok.length >= 2 && clean.includes(tok));
}

export function buildEmployeeWorkingDataset(
  input: EmployeeWorkingFilterInput,
): EmployeeWorkingDataset {
  const normalizedEmail = (input.viewerEmail ?? '').trim().toLowerCase();
  const matchedProfile = normalizedEmail
    ? input.employeeProfiles.find(
        (p) => p.email.trim().toLowerCase() === normalizedEmail,
      ) ?? null
    : null;

  const actorTokens = Array.from(
    new Set(
      [input.viewerName, matchedProfile?.fullName, matchedProfile?.employeeCode]
        .map((v) => String(v ?? '').trim().toLowerCase())
        .filter((v) => v.length >= 2),
    ),
  );

  const q = (input.query ?? '').trim().toLowerCase();
  const onlyMine = Boolean(input.onlyMine);

  const leadPriorityOrder: Record<LeadContact['status'], number> = {
    follow_up: 0,
    new: 1,
    contacted: 2,
    qualified: 3,
    converted: 4,
    not_interested: 5,
  };

  const activeLeads = input.leadContacts.filter((l) => l.status !== 'not_interested');
  const leads = activeLeads
    .filter((l) => {
      if (onlyMine && actorTokens.length > 0 && !matchesActor(l.generatedBy, actorTokens)) {
        return false;
      }
      if (!q) return true;
      return (
        l.businessName.toLowerCase().includes(q) ||
        l.contactPerson.toLowerCase().includes(q) ||
        l.phone.toLowerCase().includes(q) ||
        l.email.toLowerCase().includes(q) ||
        l.area.toLowerCase().includes(q) ||
        l.category.toLowerCase().includes(q) ||
        (l.pitchAngle ?? '').toLowerCase().includes(q) ||
        l.generatedBy.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const sDiff = (leadPriorityOrder[a.status] ?? 9) - (leadPriorityOrder[b.status] ?? 9);
      if (sDiff !== 0) return sDiff;
      return (a.followUpDate || '9999').localeCompare(b.followUpDate || '9999');
    });

  const openReminders = input.followUpReminders.filter((r) => r.status !== 'completed');
  const reminders = openReminders
    .filter((r) => {
      if (onlyMine && actorTokens.length > 0 && !matchesActor(r.assignedTo, actorTokens)) {
        return false;
      }
      if (!q) return true;
      return (
        r.businessName.toLowerCase().includes(q) ||
        r.contactName.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.clientRemarks.toLowerCase().includes(q) ||
        r.nextAction.toLowerCase().includes(q) ||
        r.assignedTo.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const pWeight = (p: FollowUpReminder['priority']) =>
        p === 'urgent' ? 0 : p === 'normal' ? 1 : 2;
      const pDiff = pWeight(a.priority) - pWeight(b.priority);
      if (pDiff !== 0) return pDiff;
      return `${a.followUpDate} ${a.followUpTime}`.localeCompare(
        `${b.followUpDate} ${b.followUpTime}`,
      );
    });

  const openTasks = input.tasks.filter((t) => t.status !== 'live');
  const tasks = openTasks
    .filter((t) => {
      if (onlyMine && actorTokens.length > 0 && !matchesActor(t.assignee, actorTokens)) {
        return false;
      }
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.clientName.toLowerCase().includes(q) ||
        t.deliverableType.toLowerCase().includes(q) ||
        t.assignee.toLowerCase().includes(q) ||
        t.notes.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));

  const openSchedule = input.calendarEvents.filter((ev) => ev.status !== 'completed');
  const schedule = openSchedule
    .filter((ev) => {
      if (onlyMine && actorTokens.length > 0 && !matchesActor(ev.assignee, actorTokens)) {
        return false;
      }
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.clientName.toLowerCase().includes(q) ||
        ev.platform.toLowerCase().includes(q) ||
        ev.assignee.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));

  const matchingTime =
    actorTokens.length > 0
      ? input.timeEntries.filter((te) => matchesActor(te.memberName, actorTokens))
      : input.timeEntries;
  const myHoursTotal =
    Math.round(matchingTime.reduce((sum, te) => sum + (Number(te.hours) || 0), 0) * 10) / 10;

  return {
    matchedProfile,
    leads,
    reminders,
    tasks,
    schedule,
    myHoursTotal,
    allActiveLeadsCount: activeLeads.length,
    dueRemindersCount: openReminders.length,
    openTasksCount: openTasks.length,
    upcomingScheduleCount: openSchedule.length,
  };
}
