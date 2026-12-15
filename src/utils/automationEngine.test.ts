import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRoundRobinAndDedupe,
  buildApprovalChatterLog,
  buildAutoFollowUpFromLead,
  buildCalendarSyncForDeliverable,
  buildCampaignOptimizationTask,
  buildDealWonOnboardingBundle,
  buildInvoiceFromConfirmedQuotation,
  buildLeaveCoverageHandoverPlan,
  buildOwnerPerformanceDigest,
  buildPaymentReminderFromInvoice,
  buildReminderEmailUrl,
  buildReminderWhatsAppUrl,
  buildScopeCreepAddOnQuotation,
  buildWeeklyClientCampaignReports,
  computeEscalatedReminders,
  computeSalesPerformanceAutoPatch,
  detectRevisionScopeCreep,
  evaluateBackupReminderStatus,
  evaluateCampaignGuardrails,
  findOverdueInvoicesForReminder,
  findRenewalAndHealthAlerts,
  findStaleDeals,
  findStuckOrOverdueDeliverables,
  findUntouchedLeadsForReassignment,
  scoreLeadContact,
} from './automationEngine';
import type {
  Campaign,
  Client,
  Deal,
  DeliverableTask,
  FollowUpReminder,
  HelpdeskTicket,
  Invoice,
  LeadContact,
  LeaveRequest,
  Quotation,
  SalesPerformanceRecord,
} from '../types/erp';

describe('Category 1 — Lead Datasheet & Calling Automations', () => {
  it('deduplicates by normalized phone/email and round-robin assigns unassigned leads evenly', () => {
    const existing: LeadContact[] = [
      {
        id: 'lc_existing',
        ownerId: 'ws1',
        businessName: 'Chai Point',
        contactPerson: 'Raj',
        phone: '+91 98201 12233',
        email: 'raj@chai.in',
        area: 'Mumbai',
        category: 'Cafe',
        source: 'Cold Call',
        generatedBy: 'Priya',
        status: 'new',
        followUpDate: '',
        estimatedValue: 30000,
        website: '',
        notes: '',
      },
    ];

    const incoming: LeadContact[] = [
      { ...existing[0], id: 'lc_dup_phone', businessName: 'Chai Point Duplicate', phone: '9820112233', email: '' },
      { ...existing[0], id: 'lc_new_1', businessName: 'BrewHouse', phone: '9811100001', email: 'a@brew.in', generatedBy: '' },
      { ...existing[0], id: 'lc_new_2', businessName: 'FitBox Gym', phone: '9811100002', email: 'b@fit.in', generatedBy: '' },
      { ...existing[0], id: 'lc_new_3', businessName: 'Glow Salon', phone: '9811100003', email: 'c@glow.in', generatedBy: '' },
    ];

    const res = applyRoundRobinAndDedupe(incoming, existing, ['Priya', 'Arjun'], {
      deduplicate: true,
      roundRobin: true,
      startIndex: 0,
    });

    assert.equal(res.duplicateCount, 1);
    assert.equal(res.uniqueLeads.length, 3);
    assert.equal(res.assignedCount, 3);
    assert.equal(res.uniqueLeads[0].generatedBy, 'Priya');
    assert.equal(res.uniqueLeads[1].generatedBy, 'Arjun');
    assert.equal(res.uniqueLeads[2].generatedBy, 'Priya');
  });

  it('auto-builds a timed follow-up reminder from a lead moved to follow_up', () => {
    const lead: LeadContact = {
      id: 'lc_1',
      ownerId: 'ws1',
      businessName: 'Spice Route',
      contactPerson: 'Anita',
      phone: '+91 98765 43210',
      email: '',
      area: 'Delhi',
      category: 'Restaurant',
      source: 'Cold Call',
      generatedBy: 'Priya',
      status: 'follow_up',
      followUpDate: '',
      estimatedValue: 45000,
      website: '',
      notes: 'Requested reels pricing',
    };
    const rem = buildAutoFollowUpFromLead(lead, 'ws1', 'Priya', new Date(2026, 11, 15, 10, 0, 0));
    assert.equal(rem.businessName, 'Spice Route');
    assert.equal(rem.followUpDate, '2026-12-15');
    assert.equal(rem.followUpTime, '12:00');
    assert.equal(rem.priority, 'urgent');
    assert.equal(rem.notifyAdmin, true);
  });
});

describe('Category 2 — Reminder Escalation & 1-Click Templates', () => {
  it('flags overdue reminders past threshold and builds WhatsApp & Email follow-up URLs', () => {
    const rem: FollowUpReminder = {
      id: 'fup_1',
      ownerId: 'ws1',
      leadId: 'lc_1',
      clientId: '',
      businessName: 'BrewHouse Cafe',
      contactName: 'Rohan',
      phone: '9820112233',
      followUpDate: '2026-12-15',
      followUpTime: '09:00',
      clientRemarks: 'Wants 12 reels + Meta Ads quote',
      nextAction: 'Send revised quote',
      priority: 'urgent',
      status: 'upcoming',
      assignedTo: 'Priya',
      createdBy: 'Priya',
      notifyAdmin: true,
    };

    const escalated = computeEscalatedReminders([rem], '2026-12-15', '10:00', 30);
    assert.equal(escalated.length, 1);
    assert.equal(escalated[0].overdueMinutes, 60);

    const waUrl = buildReminderWhatsAppUrl(rem, 'Desi Muchads');
    assert.match(waUrl, /^https:\/\/wa\.me\/919820112233\?text=/);
    assert.ok(decodeURIComponent(waUrl).includes('Hi Rohan'));

    const mailUrl = buildReminderEmailUrl(rem, 'Desi Muchads', 'rohan@brewhouse.in');
    assert.match(mailUrl, /^mailto:rohan%40brewhouse\.in\?subject=/);
    assert.ok(decodeURIComponent(mailUrl).includes('Wants 12 reels'));
  });
});

describe('Category 3 — Deal Won Onboarding, Quote-to-Invoice & Stale Deals', () => {
  it('creates client, retainer GST invoice, kickoff calendar event, and 3 tasks on Deal Won', () => {
    const deal: Deal = {
      id: 'deal_1',
      ownerId: 'ws1',
      title: 'Performance + Reels Retainer',
      companyName: 'Kala Studio',
      contactName: 'Meera',
      contactEmail: 'meera@kala.in',
      stage: 'won',
      value: 50000,
      probability: 100,
      expectedCloseDate: '2026-12-15',
      serviceLines: ['Paid Social', 'Creative Studio'],
      notes: 'Signed 6-month agreement',
    };

    const bundle = buildDealWonOnboardingBundle({
      deal,
      existingClients: [],
      existingInvoices: [],
      ownerId: 'ws1',
      defaultTaxRate: 18,
      assigneeName: 'Priya',
      todayIso: '2026-12-15',
    });

    assert.ok(bundle.newClient);
    assert.equal(bundle.newClient?.name, 'Kala Studio');
    assert.ok(bundle.starterInvoice);
    assert.equal(bundle.starterInvoice?.totalAmount, 59000);
    assert.equal(bundle.kickoffEvent.date, '2026-12-17');
    assert.equal(bundle.onboardingTasks.length, 3);
  });

  it('generates a GST invoice draft from a confirmed quotation and detects stale deals', () => {
    const quote: Quotation = {
      id: 'q1',
      ownerId: 'ws1',
      quoteNumber: 'QT-2026-09',
      clientId: 'cli_1',
      clientName: 'Kala Studio',
      title: 'Q1 Retainer',
      status: 'confirmed',
      validUntil: '2026-12-30',
      retainerAmount: 40000,
      setupFee: 10000,
      discountPct: 0,
      taxRate: 18,
      totalAmount: 59000,
      lineItems: ['Meta Ads Mgmt'],
      notes: '',
    };

    const inv = buildInvoiceFromConfirmedQuotation(quote, [], 'ws1', '2026-12-15');
    assert.ok(inv);
    assert.equal(inv?.totalAmount, 59000);
    assert.ok(inv?.notes.includes('QT-2026-09'));

    const stale = findStaleDeals(
      [
        {
          id: 'd_stale',
          ownerId: 'ws1',
          title: 'Old Deal',
          companyName: 'Slow Co',
          contactName: 'Dev',
          contactEmail: '',
          stage: 'proposal',
          value: 30000,
          probability: 50,
          expectedCloseDate: '2026-12-01',
          serviceLines: [],
          notes: '',
        },
      ],
      '2026-12-15',
      7,
    );
    assert.equal(stale.length, 1);
    assert.equal(stale[0].daysOverdue, 14);
  });
});

describe('Category 4 & 5 — Overdue Invoices, Sales Auto-Sync, Renewals & Owner Digest', () => {
  it('identifies 3d/7d/15d+ overdue invoices and builds payment reminder', () => {
    const inv: Invoice = {
      id: 'inv_1',
      ownerId: 'ws1',
      clientId: 'cli_1',
      clientName: 'Kala Studio',
      invoiceNumber: 'INV-202611-001',
      issueDate: '2026-11-10',
      dueDate: '2026-11-25',
      status: 'overdue',
      retainerFee: 50000,
      projectFee: 0,
      mediaPassThrough: 0,
      taxRate: 18,
      totalAmount: 59000,
      lineSummary: ['Retainer'],
      notes: '',
    };
    const candidates = findOverdueInvoicesForReminder([inv], [], '2026-12-15');
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].tier, '15d+');

    const rem = buildPaymentReminderFromInvoice(candidates[0], undefined, 'ws1', 'INR', '2026-12-15');
    assert.equal(rem.priority, 'urgent');
    assert.ok(rem.clientRemarks.includes('INV-202611-001'));
  });

  it('auto-syncs employee sales performance, flags renewal/health alerts, and builds Owner Digest', () => {
    const existingPerf: SalesPerformanceRecord[] = [
      {
        id: 'spf_1',
        ownerId: 'ws1',
        employeeId: 'emp_1',
        employeeName: 'Priya Nair',
        employeeCode: 'DM-001',
        department: 'Account Mgmt',
        leadsCollected: 10,
        leadsWorking: 4,
        leadsCompleted: 2,
        callsMade: 15,
        followUpsDone: 6,
        targetLeads: 25,
        periodLabel: 'Dec 2026',
        updatedNote: '',
      },
    ];

    const patchRes = computeSalesPerformanceAutoPatch(
      existingPerf,
      'priya nair',
      { callsMade: 1, followUpsDone: 1 },
      'ws1',
    );
    assert.equal(patchRes?.mode, 'update');
    if (patchRes?.mode === 'update') {
      assert.equal(patchRes.patch.callsMade, 16);
      assert.equal(patchRes.patch.followUpsDone, 7);
    }

    const clients: Client[] = [
      {
        id: 'c1',
        ownerId: 'ws1',
        name: 'Renewal Brand',
        industry: 'D2C',
        contactName: 'Amit',
        contactEmail: 'amit@brand.in',
        status: 'active',
        health: 'at_risk',
        monthlyRetainer: 60000,
        retainerHours: 30,
        billingCycle: 'monthly',
        accountManager: 'Priya',
        renewalDate: '2026-12-28',
        notes: '',
      },
    ];

    const alerts = findRenewalAndHealthAlerts(clients, '2026-12-15', 30);
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].reason, 'at_risk');

    const digest = buildOwnerPerformanceDigest({
      agencyName: 'Desi Muchads',
      currency: 'INR',
      leadContacts: [],
      followUpReminders: [],
      deals: [],
      invoices: [],
      clients,
      recurringExpenses: [],
      salesPerformance: existingPerf,
      todayIso: '2026-12-15',
      nowTimeHHMM: '12:00',
      escalationThresholdMinutes: 30,
      renewalWindowDays: 30,
    });
    assert.equal(digest.topPerformerName, 'Priya Nair');
    assert.equal(digest.atRiskOrRenewalClients, 1);
    assert.ok(digest.shareableText.includes('Desi Muchads'));
  });
});

describe('Category 6 — Creative Delivery, Content Calendar & Client Approvals', () => {
  it('auto-syncs deliverables to calendar without duplicates and logs client approvals', () => {
    const task: DeliverableTask = {
      id: 'tsk_42',
      ownerId: 'ws1',
      clientId: 'cli_1',
      clientName: 'Kala Studio',
      campaignId: '',
      title: 'Diwali Reel Batch',
      deliverableType: 'Social Calendar',
      status: 'in_production',
      priority: 'high',
      assignee: 'Meera',
      dueDate: '2026-12-20',
      estimatedHours: 5,
      assetUrl: '',
      notes: 'Rev 1 draft',
    };

    const first = buildCalendarSyncForDeliverable(task, [], 'ws1');
    assert.equal(first?.mode, 'create');
    if (first?.mode === 'create') {
      assert.equal(first.event.category, 'post');
      assert.ok(first.event.notes.includes('[TASK:tsk_42]'));
      const second = buildCalendarSyncForDeliverable(
        { ...task, status: 'approved', dueDate: '2026-12-21' },
        [first.event],
        'ws1',
      );
      assert.equal(second?.mode, 'update');
      if (second?.mode === 'update') {
        assert.equal(second.patch.status, 'completed');
        assert.equal(second.patch.date, '2026-12-21');
      }
    }

    const log = buildApprovalChatterLog(task, 'ws1', 'Client Portal', '2026-12-15');
    assert.equal(log.channel, 'creative-reviews');
    assert.ok(log.message.includes('Diwali Reel Batch'));
  });

  it('detects revision scope creep, builds add-on quotation, and flags stuck/overdue deliverables', () => {
    const tickets: HelpdeskTicket[] = [
      {
        id: 't1',
        ownerId: 'ws1',
        ticketNumber: 'HD-1',
        clientId: 'cli_1',
        clientName: 'Kala Studio',
        subject: 'Logo revision 1',
        category: 'Creative Revision',
        priority: 'medium',
        stage: 'in_progress',
        assignee: 'Meera',
        dueDate: '2026-12-16',
        notes: '',
      },
      {
        id: 't2',
        ownerId: 'ws1',
        ticketNumber: 'HD-2',
        clientId: 'cli_1',
        clientName: 'Kala Studio',
        subject: 'Reel revision 2',
        category: 'Creative Revision',
        priority: 'medium',
        stage: 'in_progress',
        assignee: 'Meera',
        dueDate: '2026-12-16',
        notes: '',
      },
      {
        id: 't3',
        ownerId: 'ws1',
        ticketNumber: 'HD-3',
        clientId: 'cli_1',
        clientName: 'Kala Studio',
        subject: 'Banner revision 3',
        category: 'Creative Revision',
        priority: 'high',
        stage: 'new',
        assignee: 'Meera',
        dueDate: '2026-12-17',
        notes: '',
      },
    ];

    const scopeAlerts = detectRevisionScopeCreep([], tickets, [], 3);
    assert.equal(scopeAlerts.length, 1);
    assert.equal(scopeAlerts[0].revisionCount, 3);

    const addonQuote = buildScopeCreepAddOnQuotation(scopeAlerts[0], [], 'ws1', 18, '2026-12-15');
    assert.equal(addonQuote.setupFee, 3500);
    assert.equal(addonQuote.totalAmount, 4130);

    const stuck = findStuckOrOverdueDeliverables(
      [
        {
          id: 'tsk_old',
          ownerId: 'ws1',
          clientId: 'cli_1',
          clientName: 'Kala Studio',
          campaignId: '',
          title: 'Overdue Landing Page',
          deliverableType: 'Landing Page',
          status: 'client_review',
          priority: 'high',
          assignee: 'Meera',
          dueDate: '2026-12-10',
          estimatedHours: 4,
          assetUrl: '',
          notes: '',
        },
      ],
      '2026-12-15',
    );
    assert.equal(stuck.length, 1);
    assert.equal(stuck[0].reason, 'overdue');
    assert.equal(stuck[0].daysOverdue, 5);
  });
});

describe('Category 7 — Marketing Campaigns, Ad Spend & ROAS Guardrails', () => {
  it('flags overspent, pacing warning, and low ROAS campaigns and generates weekly client reports', () => {
    const camps: Campaign[] = [
      {
        id: 'cmp_1',
        ownerId: 'ws1',
        clientId: 'cli_1',
        clientName: 'Kala Studio',
        name: 'Meta Retargeting',
        channel: 'Meta Ads',
        status: 'active',
        budget: 100000,
        spent: 88000,
        impressions: 200000,
        clicks: 4500,
        conversions: 80,
        revenueAttributed: 140000, // ROAS 1.59x (< 2.5x)
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      },
    ];

    const alerts = evaluateCampaignGuardrails(camps, {
      budgetAlertEnabled: true,
      budgetThresholdPct: 80,
      lowRoasEnabled: true,
      minRoasThreshold: 2.5,
    });
    assert.equal(alerts.length, 2);
    assert.equal(alerts[0].type, 'pacing_warning');
    assert.equal(alerts[1].type, 'low_roas');

    const optTask = buildCampaignOptimizationTask(alerts[1], [], 'ws1', 'Rohan', '2026-12-15');
    assert.ok(optTask);
    assert.equal(optTask?.priority, 'urgent');
    // Second call skips duplicate open optimization task
    assert.equal(buildCampaignOptimizationTask(alerts[1], [optTask!], 'ws1', 'Rohan', '2026-12-15'), null);

    const reports = buildWeeklyClientCampaignReports({
      campaigns: camps,
      clients: [],
      agencyName: 'Desi Muchads',
      currency: 'INR',
      todayIso: '2026-12-15',
    });
    assert.equal(reports.length, 1);
    assert.equal(reports[0].blendedRoas, 1.59);
    assert.ok(reports[0].shareableText.includes('Meta Retargeting'));
  });
});

describe('Category 10 — Lead Scoring, Untouched Reassign, Leave Handover & Backup Reminder', () => {
  it('scores leads into Hot/Warm/Cold tiers and finds untouched leads for reassignment', () => {
    const hotLead: LeadContact = {
      id: 'l_hot',
      ownerId: 'ws1',
      businessName: 'Urban Brew',
      contactPerson: 'Vikram',
      phone: '+91 9820199881',
      email: 'vikram@urbanbrew.in',
      area: 'Mumbai',
      category: 'F&B',
      source: 'Referral / Partner',
      generatedBy: 'Rohan',
      status: 'qualified',
      followUpDate: '2026-12-16',
      estimatedValue: 120000,
      website: '',
      notes: '',
    };
    const coldLead: LeadContact = {
      ...hotLead,
      id: 'l_cold',
      businessName: 'Cold Shop',
      contactPerson: '',
      phone: '',
      email: '',
      source: 'Cold Call',
      status: 'new',
      estimatedValue: 0,
      followUpDate: '2026-12-10',
    };

    const hotScore = scoreLeadContact(hotLead);
    assert.equal(hotScore.tier, 'hot');
    assert.ok(hotScore.score >= 85);

    const coldScore = scoreLeadContact(coldLead);
    assert.equal(coldScore.tier, 'cold');
    assert.ok(coldScore.score < 40);

    const untouched = findUntouchedLeadsForReassignment([hotLead, coldLead], [], ['Rohan', 'Priya'], '2026-12-15');
    assert.equal(untouched.length, 1);
    assert.equal(untouched[0].lead.id, 'l_cold');
    assert.equal(untouched[0].nextRep, 'Priya');
  });

  it('builds Leave Coverage handover plan and evaluates backup reminder schedule', () => {
    const leave: LeaveRequest = {
      id: 'lv_1',
      ownerId: 'ws1',
      memberId: 'm1',
      memberName: 'Rohan',
      leaveType: 'Paid Time Off',
      startDate: '2026-12-16',
      endDate: '2026-12-20',
      days: 5,
      status: 'approved',
      notes: '',
    };
    const reminders: FollowUpReminder[] = [
      {
        id: 'fup_1',
        ownerId: 'ws1',
        leadId: '',
        clientId: '',
        businessName: 'Kala Studio',
        contactName: 'Ritu',
        phone: '+91 9820111111',
        followUpDate: '2026-12-17',
        followUpTime: '11:00',
        clientRemarks: 'Follow up on quote',
        nextAction: 'Call',
        priority: 'normal',
        status: 'upcoming',
        assignedTo: 'Rohan',
        createdBy: 'Owner',
        notifyAdmin: true,
      },
    ];
    const tasks: DeliverableTask[] = [
      {
        id: 'tsk_leave',
        ownerId: 'ws1',
        clientId: 'cli_1',
        clientName: 'Kala Studio',
        campaignId: '',
        title: 'Shoot Storyboard',
        deliverableType: 'Video Asset',
        status: 'in_production',
        priority: 'high',
        assignee: 'Rohan',
        dueDate: '2026-12-18',
        estimatedHours: 3,
        assetUrl: '',
        notes: '',
      },
    ];

    const plan = buildLeaveCoverageHandoverPlan({
      leave,
      reminders,
      tasks,
      activeRepPool: ['Rohan', 'Priya'],
    });
    assert.ok(plan);
    assert.equal(plan?.backupAssignee, 'Priya');
    assert.equal(plan?.reminderUpdates.length, 1);
    assert.equal(plan?.taskUpdates.length, 1);

    const dueBackup = evaluateBackupReminderStatus('2026-12-01', '2026-12-15', 7);
    assert.equal(dueBackup.isDue, true);
    assert.equal(dueBackup.daysSinceBackup, 14);

    const freshBackup = evaluateBackupReminderStatus('2026-12-14', '2026-12-15', 7);
    assert.equal(freshBackup.isDue, false);
  });
});

