import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  CalendarEvent,
  DeliverableTask,
  EmployeeProfile,
  FollowUpReminder,
  LeadContact,
  TimeEntry,
  WorkspaceAccess,
} from '../types/erp';
import { DESI_MUCHADS_SHARED_WORKSPACE_ID } from './workspaceSync';
import {
  buildEmployeeWorkingDataset,
  buildWorkspaceSwitcherOptions,
  isLegacyMeridianWorkspaceName,
  normalizeAgencyBrandName,
  resolveAvailableDashboardTabs,
  resolveDashboardTabFromRole,
  resolveImportantNotesAccess,
} from './workspaceTabs';

test('removes legacy Meridian Growth Partners brand variants', () => {
  assert.equal(isLegacyMeridianWorkspaceName('Meridian Growth Partners'), true);
  assert.equal(isLegacyMeridianWorkspaceName('meridian growth partners'), true);
  assert.equal(isLegacyMeridianWorkspaceName('Desi Muchads'), false);

  assert.equal(normalizeAgencyBrandName('Meridian Growth Partners'), 'Desi Muchads');
  assert.equal(normalizeAgencyBrandName('My Marketing Agency'), 'Desi Muchads');
  assert.equal(normalizeAgencyBrandName('  Desi Muchads HQ  '), 'Desi Muchads HQ');
});

test('buildWorkspaceSwitcherOptions excludes Meridian Growth Partners and revoked entries and adds Personal Owner', () => {
  const shared: WorkspaceAccess[] = [
    {
      id: 'ws_meridian',
      ownerId: 'legacy_meridian_1',
      agencyName: 'Meridian Growth Partners',
      memberEmail: 'emp@agency.in',
      memberName: 'Riya',
      role: 'creative_media',
      assignedClientIds: [],
      allowedSections: ['home'],
      status: 'active',
    },
    {
      id: 'ws_revoked',
      ownerId: 'revoked_1',
      agencyName: 'Partner Studio',
      memberEmail: 'emp@agency.in',
      memberName: 'Riya',
      role: 'account_manager',
      assignedClientIds: [],
      allowedSections: ['home'],
      status: 'revoked',
    },
    {
      id: 'ws_valid',
      ownerId: 'partner_1',
      agencyName: 'Alpha Brand Lab',
      memberEmail: 'emp@agency.in',
      memberName: 'Riya',
      role: 'account_manager',
      assignedClientIds: [],
      allowedSections: ['home', 'crm'],
      status: 'active',
    },
  ];

  const options = buildWorkspaceSwitcherOptions({
    userUid: 'uid_owner_1',
    sharedWorkspaces: shared,
  });

  assert.equal(
    options.some((o) => o.label.toLowerCase().includes('meridian')),
    false,
  );
  assert.deepEqual(
    options.map((o) => ({ id: o.id, label: o.label, kind: o.kind })),
    [
      {
        id: DESI_MUCHADS_SHARED_WORKSPACE_ID,
        label: 'Desi Muchads HQ (Shared)',
        kind: 'shared_hq',
      },
      {
        id: 'uid_owner_1',
        label: 'Personal Owner',
        kind: 'personal_owner',
      },
      {
        id: 'partner_1',
        label: 'Alpha Brand Lab (account manager)',
        kind: 'external',
      },
    ],
  );
});

test('dashboard tab resolution exposes Personal Owner and Employee tabs to Owner, Employee only to Staff, none to Client', () => {
  assert.deepEqual(
    resolveAvailableDashboardTabs({ canManageTeam: true, activeRole: 'owner' }).map((t) => t.id),
    ['personal_owner', 'employee'],
  );
  assert.equal(resolveDashboardTabFromRole('owner', true), 'personal_owner');
  assert.equal(resolveDashboardTabFromRole('creative_media', true), 'employee');

  assert.deepEqual(
    resolveAvailableDashboardTabs({ canManageTeam: false, activeRole: 'creative_media' }).map(
      (t) => t.id,
    ),
    ['employee'],
  );
  assert.equal(resolveDashboardTabFromRole('creative_media', false), 'employee');
  assert.deepEqual(
    resolveAvailableDashboardTabs({ canManageTeam: false, activeRole: 'client_viewer' }),
    [],
  );
});

test('Important Notes are visible to all internal members including Employees while keeping Owner management/phones restricted', () => {
  const employeeAccess = resolveImportantNotesAccess({
    activeRole: 'creative_media',
    canManageTeam: false,
    canEditOperations: true,
  });
  assert.equal(employeeAccess.canView, true);
  assert.equal(employeeAccess.canReply, true);
  assert.equal(employeeAccess.canManage, false);
  assert.equal(employeeAccess.canViewOwnerPhones, false);

  const ownerAccess = resolveImportantNotesAccess({
    activeRole: 'owner',
    canManageTeam: true,
    canEditOperations: true,
  });
  assert.equal(ownerAccess.canView, true);
  assert.equal(ownerAccess.canReply, true);
  assert.equal(ownerAccess.canManage, true);
  assert.equal(ownerAccess.canViewOwnerPhones, true);

  const clientAccess = resolveImportantNotesAccess({
    activeRole: 'client_viewer',
    canManageTeam: false,
    canEditOperations: false,
  });
  assert.equal(clientAccess.canView, false);
  assert.equal(clientAccess.canReply, false);
  assert.equal(clientAccess.canManage, false);
});

test('buildEmployeeWorkingDataset filters leads, reminders, tasks, schedule and hours for employee required fields', () => {
  const employeeProfiles: EmployeeProfile[] = [
    {
      id: 'emp_1',
      ownerId: 'w1',
      employeeCode: 'DM-01',
      fullName: 'Riya Sharma',
      email: 'riya@desimuchads.in',
      phone: '+91 9811111111',
      designation: 'Media Executive',
      department: 'Paid Media',
      dateOfBirth: '1998-05-12',
      joinDate: '2026-01-01',
      address: 'Mumbai',
      emergencyContact: '+91 9811111112',
      govtIdRef: '',
      monthlySalary: 35000,
      status: 'active',
      pdfFileName: '',
      pdfUploadedAt: '',
      pdfSizeBytes: 0,
      pdfSummaryText: '',
      notes: '',
    },
  ];
  const leadContacts: LeadContact[] = [
    {
      id: 'l1',
      ownerId: 'w1',
      businessName: 'Urban Roast Cafe',
      contactPerson: 'Aarav',
      phone: '+91 9820012345',
      email: 'aarav@urbanroast.in',
      area: 'Bandra',
      category: 'F&B',
      pitchAngle: 'Reels retainer + performance ads',
      source: 'Area Lead Search',
      status: 'follow_up',
      followUpDate: '2026-12-18',
      estimatedValue: 45000,
      website: 'https://urbanroast.in',
      generatedBy: 'Riya Sharma',
      notes: 'Interested in festive reel package',
    },
    {
      id: 'l2',
      ownerId: 'w1',
      businessName: 'Closed Dead Lead',
      contactPerson: 'Other',
      phone: '',
      email: '',
      area: 'Andheri',
      category: 'Retail',
      source: 'Cold Call',
      status: 'not_interested',
      followUpDate: '',
      estimatedValue: 0,
      website: '',
      generatedBy: 'Karan',
      notes: '',
    },
  ];
  const followUpReminders: FollowUpReminder[] = [
    {
      id: 'r1',
      ownerId: 'w1',
      leadId: 'l1',
      clientId: '',
      businessName: 'Urban Roast Cafe',
      contactName: 'Aarav',
      phone: '+91 9820012345',
      followUpDate: '2026-12-18',
      followUpTime: '11:30',
      clientRemarks: 'Call before noon',
      nextAction: 'Send revised quote',
      assignedTo: 'Riya Sharma',
      priority: 'urgent',
      status: 'upcoming',
      createdBy: 'Owner',
      notifyAdmin: false,
    },
  ];
  const tasks: DeliverableTask[] = [
    {
      id: 't1',
      ownerId: 'w1',
      title: 'Q4 Reel Cut',
      clientId: 'c1',
      clientName: 'Urban Roast Cafe',
      campaignId: '',
      deliverableType: 'Video Asset',
      assignee: 'Riya Sharma',
      dueDate: '2026-12-19',
      status: 'in_production',
      priority: 'high',
      estimatedHours: 4,
      assetUrl: '',
      notes: 'Add captions',
    },
  ];
  const calendarEvents: CalendarEvent[] = [
    {
      id: 'ev1',
      ownerId: 'w1',
      title: 'Shoot Day',
      category: 'work',
      clientId: 'c1',
      clientName: 'Urban Roast Cafe',
      date: '2026-12-19',
      startTime: '10:00',
      endTime: '13:00',
      assignee: 'Riya Sharma',
      platform: 'Instagram',
      priority: 'high',
      status: 'scheduled',
      location: 'Mumbai',
      notes: '',
    },
  ];
  const timeEntries: TimeEntry[] = [
    {
      id: 'te1',
      ownerId: 'w1',
      clientId: 'c1',
      clientName: 'Urban Roast Cafe',
      memberId: 'emp_1',
      memberName: 'Riya Sharma',
      taskTitle: 'Editing',
      date: '2026-12-17',
      hours: 3.5,
      billable: true,
      hourlyRate: 1500,
      costRate: 500,
      notes: 'Reel cut',
    },
    {
      id: 'te2',
      ownerId: 'w1',
      clientId: 'c1',
      clientName: 'Other',
      memberId: 'emp_2',
      memberName: 'Another Rep',
      taskTitle: 'Copy',
      date: '2026-12-17',
      hours: 5,
      billable: true,
      hourlyRate: 1500,
      costRate: 500,
      notes: 'Deck',
    },
  ];

  const ds = buildEmployeeWorkingDataset({
    leadContacts,
    followUpReminders,
    tasks,
    calendarEvents,
    timeEntries,
    employeeProfiles,
    viewerName: 'Riya Sharma',
    viewerEmail: 'riya@desimuchads.in',
    onlyMine: true,
    query: 'urban',
  });

  assert.equal(ds.matchedProfile?.fullName, 'Riya Sharma');
  assert.equal(ds.leads.length, 1);
  assert.equal(ds.leads[0].pitchAngle, 'Reels retainer + performance ads');
  assert.equal(ds.reminders.length, 1);
  assert.equal(ds.tasks.length, 1);
  assert.equal(ds.schedule.length, 1);
  assert.equal(ds.myHoursTotal, 3.5);
});
