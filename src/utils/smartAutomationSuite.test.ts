import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  AttendanceLog,
  Client,
  DeliverableTask,
  Expense,
  FollowUpReminder,
  Invoice,
  LeadContact,
  LeaveRequest,
  RecurringExpense,
  TeamMember,
  TimeEntry,
} from '../types/erp';
import {
  buildEndOfDaySummaryText,
  buildEscalatingPaymentReminder,
  buildMorningBriefSpeechText,
  buildObjectionReplies,
  buildPowerDialerQueue,
  computeClientHealthScores,
  detectAttendanceFlags,
  detectBestCallWindow,
  detectClientMessageSentiment,
  detectClientScopeCreep,
  detectExpenseAnomalies,
  expandSlashSnippet,
  extractSmartCallTags,
  getDefaultChecklistForDeliverable,
  parseClipboardLeadText,
  rankTeammatesByLoad,
  scoreLeadTemperature,
} from './smartAutomationSuite';

const baseLead: LeadContact = {
  id: 'l1',
  ownerId: 'ws',
  businessName: 'Cafe Roast',
  contactPerson: 'Ritu',
  phone: '9876543210',
  email: 'ritu@cafe.in',
  category: 'Cafe',
  area: 'Mumbai',
  source: 'WhatsApp',
  generatedBy: 'Priya',
  status: 'qualified',
  followUpDate: '2026-12-19',
  estimatedValue: 35000,
  website: '',
  notes: 'Urgent quote needed for 12 reels',
};

const baseClient: Client = {
  id: 'c1',
  ownerId: 'ws',
  name: 'Brand Alpha',
  industry: 'D2C',
  contactName: 'Rohan',
  contactEmail: 'rohan@alpha.in',
  contactPhone: '9876543210',
  status: 'active',
  health: 'healthy',
  monthlyRetainer: 50000,
  retainerHours: 20,
  billingCycle: 'monthly',
  accountManager: 'Owner',
  renewalDate: '2027-01-01',
  notes: '',
};

describe('smartAutomationSuite', () => {
  it('scores lead temperature and flags stale leads accurately', () => {
    const hot = scoreLeadTemperature(baseLead, '2026-12-19');
    assert.equal(hot.label, 'hot');
    assert.ok(hot.score >= 70);
    assert.equal(hot.isStale, false);

    const stale = scoreLeadTemperature(
      { ...baseLead, status: 'new', notes: '', followUpDate: '2026-12-10', estimatedValue: 0 },
      '2026-12-19',
    );
    assert.equal(stale.isStale, true);
    assert.ok(stale.score < hot.score);
  });

  it('detects best call window and extracts smart call tags', () => {
    const rem: FollowUpReminder = {
      id: 'r1',
      ownerId: 'ws',
      leadId: '',
      clientId: '',
      businessName: 'Cafe',
      contactName: 'Ritu',
      phone: '9876543210',
      followUpDate: '2026-12-19',
      followUpTime: '11:00',
      clientRemarks: 'Liked reels',
      nextAction: 'Send quote',
      priority: 'urgent',
      status: 'upcoming',
      assignedTo: 'Priya',
      createdBy: 'Owner',
      notifyAdmin: true,
      callUpdates: [
        {
          id: 'cu1',
          calledAt: new Date(2026, 11, 18, 10, 30).toISOString(),
          loggedBy: 'Priya',
          outcome: 'interested',
          spokenLanguage: 'hinglish',
          summaryText: 'Interested in reels and meta ads, checking budget with partner',
          clientObjection: 'Budget tight',
          nextCallTalkTrack: 'Offer pilot',
        },
      ],
    };
    assert.equal(detectBestCallWindow(rem), 'Morning (9 AM–12 PM)');
    const tags = extractSmartCallTags('Asked for quote on reels & meta ads, will confirm budget with partner');
    assert.ok(tags.includes('#Budget'));
    assert.ok(tags.includes('#Proposal'));
    assert.ok(tags.includes('#Reels'));
  });

  it('expands slash snippets and parses clipboard lead text locally', () => {
    assert.ok(expandSlashSnippet('/upi').includes('UPI'));
    assert.ok(expandSlashSnippet('Hi /rate').includes('starter growth package'));
    const parsed = parseClipboardLeadText(
      'Chai Craft Cafe Mumbai\nRitu Verma\n+91 98765 43210\nritu@chaicraft.in',
    );
    assert.equal(parsed.businessName, 'Chai Craft Cafe Mumbai');
    assert.equal(parsed.contactPerson, 'Ritu Verma');
    assert.equal(parsed.email, 'ritu@chaicraft.in');
    assert.equal(parsed.city.toLowerCase(), 'mumbai');
    assert.equal(parsed.category.toLowerCase(), 'cafe');
  });

  it('builds 3 instant objection replies and escalating payment reminders', () => {
    const replies = buildObjectionReplies('price', {
      contactName: 'Ritu',
      businessName: 'Cafe Roast',
      agencyName: 'Desi Muchads',
    });
    assert.equal(replies.length, 3);
    assert.ok(replies[0].message.includes('Ritu'));

    const inv: Invoice = {
      id: 'inv1',
      ownerId: 'ws',
      clientId: 'c1',
      clientName: 'Brand Alpha',
      invoiceNumber: 'DM-101',
      issueDate: '2026-12-01',
      dueDate: '2026-12-10',
      status: 'overdue',
      retainerFee: 40000,
      projectFee: 0,
      mediaPassThrough: 0,
      taxRate: 0,
      totalAmount: 40000,
      lineSummary: ['Retainer'],
      notes: '',
    };
    const plan = buildEscalatingPaymentReminder(inv, baseClient, 'Desi Muchads', '2026-12-19', 'dm@upi');
    assert.ok(plan);
    assert.equal(plan.tone, 'urgent');
    assert.equal(plan.balanceDue, 40000);
    assert.ok(plan.whatsappUrl?.includes('wa.me/919876543210'));
  });

  it('detects scope creep, expense anomalies, and client health risk', () => {
    const entries: TimeEntry[] = [
      {
        id: 't1',
        ownerId: 'ws',
        clientId: 'c1',
        clientName: 'Brand Alpha',
        memberId: 'm1',
        memberName: 'Priya',
        taskTitle: 'Edit',
        date: '2026-12-12',
        hours: 22,
        billable: true,
        hourlyRate: 1500,
        costRate: 500,
        notes: '',
      },
    ];
    const creep = detectClientScopeCreep([baseClient], entries);
    assert.equal(creep.length, 1);
    assert.equal(creep[0].severity, 'over_cap');

    const expenses: Expense[] = [
      {
        id: 'e1',
        ownerId: 'ws',
        clientId: '',
        clientName: '',
        vendor: 'Canva',
        category: 'MarTech SaaS',
        amount: 1000,
        date: '2026-12-10',
        billableToClient: false,
        status: 'approved',
        notes: '',
      },
      {
        id: 'e2',
        ownerId: 'ws',
        clientId: '',
        clientName: '',
        vendor: 'Canva',
        category: 'MarTech SaaS',
        amount: 1000,
        date: '2026-12-12',
        billableToClient: false,
        status: 'approved',
        notes: '',
      },
    ];
    const recs: RecurringExpense[] = [
      {
        id: 'rc1',
        ownerId: 'ws',
        clientId: '',
        clientName: '',
        vendor: 'Canva',
        category: 'MarTech SaaS',
        amount: 1500,
        frequency: 'monthly',
        dayOfMonth: 1,
        nextRunDate: '2027-01-01',
        lastPostedDate: '',
        billableToClient: false,
        autoApprove: true,
        status: 'active',
        notes: '',
      },
    ];
    const anomalies = detectExpenseAnomalies(expenses, recs);
    assert.ok(anomalies.some((a) => a.kind === 'duplicate'));
    assert.ok(anomalies.some((a) => a.kind === 'spike'));

    const health = computeClientHealthScores({
      clients: [baseClient],
      invoices: [],
      tasks: [],
      timeEntries: entries,
      todayIso: '2026-12-19',
    });
    assert.equal(health[0].score, 80);
  });

  it('provides checklists, workload ranking, attendance flags, EOD summary, brief, sentiment, and dialer queue', () => {
    assert.ok(getDefaultChecklistForDeliverable('Video Asset').length >= 5);

    const members: TeamMember[] = [
      {
        id: 'm1',
        ownerId: 'ws',
        name: 'Priya',
        role: 'AM',
        department: 'Account Mgmt',
        weeklyCapacityHours: 40,
        hourlyCostRate: 500,
        billableRate: 1500,
        targetUtilization: 80,
        status: 'active',
      },
      {
        id: 'm2',
        ownerId: 'ws',
        name: 'Rohan',
        role: 'Editor',
        department: 'Creative',
        weeklyCapacityHours: 40,
        hourlyCostRate: 400,
        billableRate: 1200,
        targetUtilization: 80,
        status: 'active',
      },
    ];
    const tasks: DeliverableTask[] = [
      {
        id: 'tk1',
        ownerId: 'ws',
        clientId: 'c1',
        clientName: 'Brand Alpha',
        campaignId: '',
        title: 'Reel 1',
        deliverableType: 'Video Asset',
        status: 'in_production',
        priority: 'high',
        assignee: 'Priya',
        dueDate: '2026-12-18',
        estimatedHours: 3,
        assetUrl: '',
        notes: '',
      },
    ];
    const leaves: LeaveRequest[] = [];
    const ranked = rankTeammatesByLoad({ teamMembers: members, tasks, leaveRequests: leaves, todayIso: '2026-12-19' });
    assert.equal(ranked[0].name, 'Rohan');
    assert.equal(ranked[0].recommended, true);

    const logs: AttendanceLog[] = [
      {
        id: 'a1',
        ownerId: 'ws',
        userEmail: 'p@x.com',
        userName: 'Priya',
        date: '2026-12-18',
        timeIn: '09:45',
        timeOut: '',
        totalHours: 0,
        status: 'clocked_in',
        notes: '',
      },
    ];
    assert.equal(detectAttendanceFlags(logs, '2026-12-19')[0].kind, 'missing_timeout');

    const eod = buildEndOfDaySummaryText({
      agencyName: 'Desi Muchads',
      todayIso: '2026-12-19',
      reminders: [],
      tasks,
      invoices: [],
      attendanceLogs: logs,
    });
    assert.ok(eod.includes('Desi Muchads'));

    const brief = buildMorningBriefSpeechText({
      agencyName: 'Desi Muchads',
      overdueCalls: 2,
      todayCalls: 5,
      dueTasks: 3,
      pendingDues: 25000,
      scopeAlerts: 1,
      missingPunches: 1,
    });
    assert.ok(brief.includes('2 overdue'));

    assert.equal(detectClientMessageSentiment({ message: 'Loved the reel, approved!' }), 'happy');
    assert.equal(detectClientMessageSentiment({ message: 'This is urgent, please fix ASAP' }), 'urgent');
    assert.equal(detectClientMessageSentiment({ message: 'Very disappointed with the delay' }), 'frustrated');

    const q = buildPowerDialerQueue(
      [
        {
          id: 'u1',
          ownerId: 'ws',
          leadId: '',
          clientId: '',
          businessName: 'Later Co',
          contactName: '',
          phone: '1111111111',
          followUpDate: '2026-12-25',
          followUpTime: '11:00',
          clientRemarks: '',
          nextAction: '',
          priority: 'low',
          status: 'upcoming',
          assignedTo: 'Priya',
          createdBy: 'Owner',
          notifyAdmin: false,
        },
        {
          id: 'o1',
          ownerId: 'ws',
          leadId: '',
          clientId: '',
          businessName: 'Overdue Hot',
          contactName: '',
          phone: '2222222222',
          followUpDate: '2026-12-17',
          followUpTime: '11:00',
          clientRemarks: '',
          nextAction: '',
          priority: 'urgent',
          status: 'upcoming',
          assignedTo: 'Priya',
          createdBy: 'Owner',
          notifyAdmin: true,
        },
      ],
      '2026-12-19',
    );
    assert.equal(q[0].id, 'o1');
  });
});
