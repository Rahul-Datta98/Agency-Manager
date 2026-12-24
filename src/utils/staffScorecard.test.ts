import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMonthlyStaffScorecard,
  buildScorecardWhatsAppText,
  buildStaffScorecardCsv,
  computeStaffScore,
  getScoreGrade,
  isScorecardRowForViewer,
} from './staffScorecard';
import type {
  AttendanceLog,
  DeliverableTask,
  FollowUpReminder,
  TeamMember,
  TimeEntry,
} from '../types/erp';

const members: TeamMember[] = [
  {
    id: 'm1',
    ownerId: 'w1',
    name: 'Aarav Sen',
    role: 'Growth Caller',
    department: 'Strategy',
    weeklyCapacityHours: 40,
    hourlyCostRate: 300,
    billableRate: 900,
    targetUtilization: 80,
    status: 'active',
  },
  {
    id: 'm2',
    ownerId: 'w1',
    name: 'Riya Das',
    role: 'Video Editor',
    department: 'Creative',
    weeklyCapacityHours: 40,
    hourlyCostRate: 350,
    billableRate: 1100,
    targetUtilization: 85,
    status: 'active',
  },
];

test('computeStaffScore and getScoreGrade handle sales and production staff fairly', () => {
  const salesScore = computeStaffScore({
    callsLogged: 20,
    callsConnected: 12,
    loggedHours: 110,
    attendanceHours: 120,
    tasksCompleted: 8,
    tasksActive: 2,
    tasksOverdue: 0,
  });
  assert.ok(salesScore >= 85 && salesScore <= 100, `expected high score, got ${salesScore}`);
  assert.equal(getScoreGrade(salesScore, true), salesScore >= 88 ? 'A+' : 'A');

  const prodScore = computeStaffScore({
    callsLogged: 0,
    callsConnected: 0,
    loggedHours: 120,
    attendanceHours: 120,
    tasksCompleted: 9,
    tasksActive: 1,
    tasksOverdue: 0,
  });
  assert.ok(prodScore >= 88, `expected production staff to reach A+, got ${prodScore}`);
  assert.equal(getScoreGrade(0, false), 'New');
});

test('buildMonthlyStaffScorecard aggregates calls, attendance, hours, and tasks for selected month', () => {
  const attendanceLogs: AttendanceLog[] = [
    {
      id: 'a1',
      ownerId: 'w1',
      userEmail: 'aarav@studio.in',
      userName: 'Aarav Sen',
      date: '2026-12-03',
      timeIn: '09:50',
      timeOut: '18:20',
      totalHours: 8.5,
      status: 'clocked_out',
      notes: '',
    },
    {
      id: 'a2',
      ownerId: 'w1',
      userEmail: 'aarav@studio.in',
      userName: 'Aarav Sen',
      date: '2026-12-04',
      timeIn: '10:35', // late
      timeOut: '18:35',
      totalHours: 8,
      status: 'clocked_out',
      notes: '',
    },
    {
      id: 'a3',
      ownerId: 'w1',
      userEmail: 'aarav@studio.in',
      userName: 'Aarav Sen',
      date: '2026-11-28', // previous month — ignored
      timeIn: '09:30',
      timeOut: '17:30',
      totalHours: 8,
      status: 'clocked_out',
      notes: '',
    },
  ];

  const timeEntries: TimeEntry[] = [
    {
      id: 't1',
      ownerId: 'w1',
      clientId: 'c1',
      clientName: 'Brand X',
      memberId: 'm2',
      memberName: 'Riya Das',
      taskTitle: 'Edit Festive Reel',
      date: '2026-12-05',
      hours: 12.5,
      billable: true,
      hourlyRate: 1100,
      costRate: 350,
      notes: '',
    },
  ];

  const tasks: DeliverableTask[] = [
    {
      id: 'tk1',
      ownerId: 'w1',
      clientId: 'c1',
      clientName: 'Brand X',
      campaignId: 'cp1',
      title: 'Festive Reel Cut 1',
      deliverableType: 'Video Asset',
      status: 'approved',
      priority: 'high',
      assignee: 'Riya Das',
      dueDate: '2026-12-10',
      estimatedHours: 6,
      assetUrl: '',
      notes: '',
    },
    {
      id: 'tk2',
      ownerId: 'w1',
      clientId: 'c1',
      clientName: 'Brand X',
      campaignId: 'cp1',
      title: 'Ad Hook Variants',
      deliverableType: 'Video Asset',
      status: 'in_production',
      priority: 'urgent',
      assignee: 'Riya Das',
      dueDate: '2026-12-01', // overdue vs 2026-12-24
      estimatedHours: 4,
      assetUrl: '',
      notes: '',
    },
  ];

  const followUpReminders: FollowUpReminder[] = [
    {
      id: 'r1',
      ownerId: 'w1',
      leadId: 'l1',
      clientId: '',
      businessName: 'Cafe Roast',
      contactName: 'Karan',
      phone: '9876543210',
      followUpDate: '2026-12-10',
      followUpTime: '11:00',
      clientRemarks: '',
      nextAction: 'Send proposal',
      priority: 'normal',
      status: 'upcoming',
      visitStatus: 'none',
      assignedTo: 'Aarav Sen',
      createdBy: 'Aarav Sen',
      notifyAdmin: false,
      callUpdates: [
        {
          id: 'cu1',
          calledAt: new Date(2026, 11, 5, 11, 15).toISOString(),
          loggedBy: 'Aarav Sen',
          outcome: 'interested',
          spokenLanguage: 'english',
          summaryText: '[04m 30s] Shared retainer pricing.',
        },
        {
          id: 'cu2',
          calledAt: new Date(2026, 11, 6, 14, 0).toISOString(),
          loggedBy: 'Aarav Sen',
          outcome: 'no_answer',
          spokenLanguage: 'english',
          summaryText: '[20s] Rang out.',
        },
      ],
    },
  ];

  const summary = buildMonthlyStaffScorecard({
    monthYm: '2026-12',
    todayIso: '2026-12-24',
    teamMembers: members,
    attendanceLogs,
    timeEntries,
    tasks,
    followUpReminders,
  });

  const aarav = summary.rows.find((r) => r.name === 'Aarav Sen');
  const riya = summary.rows.find((r) => r.name === 'Riya Das');
  assert.ok(aarav, 'Aarav row should exist');
  assert.ok(riya, 'Riya row should exist');

  assert.equal(aarav.callsLogged, 2);
  assert.equal(aarav.callsConnected, 1);
  assert.equal(aarav.talkSeconds, 290);
  assert.equal(aarav.attendanceDays, 2);
  assert.equal(aarav.attendanceHours, 16.5);
  assert.equal(aarav.lateCheckIns, 1);

  assert.equal(riya.loggedHours, 12.5);
  assert.equal(riya.billableHours, 12.5);
  assert.equal(riya.tasksCompleted, 1);
  assert.equal(riya.tasksActive, 1);
  assert.equal(riya.tasksOverdue, 1);

  assert.equal(summary.totalCalls, 2);
  assert.equal(summary.totalConnected, 1);
  assert.equal(summary.totalTasksCompleted, 1);
  assert.equal(summary.totalTasksOverdue, 1);

  const csv = buildStaffScorecardCsv(summary.rows, '2026-12');
  assert.ok(csv.includes('Aarav Sen'));
  assert.ok(csv.includes('Riya Das'));

  const wa = buildScorecardWhatsAppText(aarav, '2026-12', 'Desi Muchads');
  assert.ok(wa.includes('Desi Muchads'));
  assert.ok(wa.includes('Aarav Sen'));

  assert.equal(isScorecardRowForViewer(aarav, 'aarav@studio.in', ''), true);
  assert.equal(isScorecardRowForViewer(aarav, 'other@studio.in', 'Riya Das'), false);
});
