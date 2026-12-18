import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAgencyFinancialReportCsv,
  buildCashflowForecastCsv,
  buildClientProfitabilityCsv,
  buildExpensesCsv,
  computeAgencySummary,
  computeAvailableTeamCapacity,
  computeCampaignMetrics,
  computeClientProfitability,
  computeInvoiceTotal,
  computeMemberUtilization,
  computeQuotationTotal,
  computeWeightedPipeline,
  generateSafeId,
  toCsv,
  validateClientInput,
} from './erpCalculations';
import type {
  Campaign,
  Client,
  Deal,
  Expense,
  Invoice,
  LeaveRequest,
  TeamMember,
  TimeEntry,
} from '../types/erp';
import { BLUEPRINT_LIMITS } from '../types/erp';

test('computeCampaignMetrics calculates CTR, CPC, CPA, ROAS, and pacing accurately', () => {
  const metrics = computeCampaignMetrics({
    budget: 20000,
    spent: 15000,
    impressions: 500000,
    clicks: 10000,
    conversions: 300,
    revenueAttributed: 60000,
  });

  assert.equal(metrics.ctr, 2);
  assert.equal(metrics.cpc, 1.5);
  assert.equal(metrics.cpa, 50);
  assert.equal(metrics.roas, 4);
  assert.equal(metrics.pacingPct, 75);
  assert.equal(metrics.pacingState, 'on_track');

  const overBudget = computeCampaignMetrics({
    budget: 10000,
    spent: 11200,
    impressions: 0,
    clicks: 0,
    conversions: 0,
    revenueAttributed: 22400,
  });
  assert.equal(overBudget.ctr, 0);
  assert.equal(overBudget.cpc, 0);
  assert.equal(overBudget.roas, 2);
  assert.equal(overBudget.pacingState, 'over');
});

test('computeInvoiceTotal taxes agency fees only and passes through media spend at cost', () => {
  const total = computeInvoiceTotal(10000, 2000, 15000, 10);
  // Agency fees = 12000, tax (10%) = 1200, media pass-through = 15000 => 28200
  assert.equal(total, 28200);
});

test('computeWeightedPipeline excludes won and lost deals and weights open stages', () => {
  const deals: Deal[] = [
    {
      id: 'd1',
      ownerId: 'u1',
      title: 'Retainer A',
      companyName: 'Alpha',
      contactName: 'Jane',
      contactEmail: 'jane@alpha.co',
      stage: 'proposal',
      value: 20000,
      probability: 50,
      expectedCloseDate: '2026-12-30',
      serviceLines: ['Paid Social'],
      notes: '',
    },
    {
      id: 'd2',
      ownerId: 'u1',
      title: 'Retainer B',
      companyName: 'Beta',
      contactName: 'Bob',
      contactEmail: 'bob@beta.co',
      stage: 'won',
      value: 50000,
      probability: 100,
      expectedCloseDate: '2026-12-10',
      serviceLines: ['SEO & Content'],
      notes: '',
    },
  ];
  const res = computeWeightedPipeline(deals);
  assert.equal(res.totalOpen, 20000);
  assert.equal(res.weighted, 10000);
});

test('computeClientProfitability and computeMemberUtilization compute margins and burn rate', () => {
  const clients: Client[] = [
    {
      id: 'c1',
      ownerId: 'u1',
      name: 'Vela Coffee',
      industry: 'DTC',
      contactName: 'Maya',
      contactEmail: 'maya@vela.co',
      status: 'active',
      health: 'healthy',
      monthlyRetainer: 10000,
      retainerHours: 50,
      billingCycle: 'monthly',
      accountManager: 'Alex',
      renewalDate: '2027-06-01',
      notes: '',
    },
  ];
  const members: TeamMember[] = [
    {
      id: 'm1',
      ownerId: 'u1',
      name: 'Alex',
      role: 'Media Buyer',
      department: 'Paid Media',
      weeklyCapacityHours: 40,
      hourlyCostRate: 60,
      billableRate: 175,
      targetUtilization: 80,
      status: 'active',
    },
  ];
  const entries: TimeEntry[] = [
    {
      id: 't1',
      ownerId: 'u1',
      clientId: 'c1',
      clientName: 'Vela Coffee',
      memberId: 'm1',
      memberName: 'Alex',
      taskTitle: 'Meta Scaling',
      date: '2026-12-11',
      hours: 40,
      billable: true,
      hourlyRate: 175,
      costRate: 60,
      notes: '',
    },
  ];
  const expenses: Expense[] = [
    {
      id: 'e1',
      ownerId: 'u1',
      clientId: 'c1',
      clientName: 'Vela Coffee',
      vendor: 'UGC Creator',
      category: 'Production',
      amount: 1600,
      date: '2026-12-10',
      billableToClient: false,
      status: 'paid',
      notes: '',
    },
  ];

  const prof = computeClientProfitability(clients, entries, expenses);
  assert.equal(prof[0].loggedHours, 40);
  assert.equal(prof[0].retainerBurnPct, 80);
  assert.equal(prof[0].laborCost, 2400);
  assert.equal(prof[0].totalDeliveryCost, 4000);
  assert.equal(prof[0].grossProfit, 6000);
  assert.equal(prof[0].grossMarginPct, 60);
  assert.equal(prof[0].effectiveHourlyRate, 250);

  const util = computeMemberUtilization(members, entries);
  assert.equal(util[0].monthlyCapacityHours, 160);
  assert.equal(util[0].utilizationPct, 25);
  assert.equal(util[0].billableValue, 7000);

  const summary = computeAgencySummary(
    clients,
    [],
    [
      {
        id: 'cmp1',
        ownerId: 'u1',
        clientId: 'c1',
        clientName: 'Vela Coffee',
        name: 'Holiday Meta',
        channel: 'Meta Ads',
        status: 'active',
        budget: 10000,
        spent: 5000,
        impressions: 100000,
        clicks: 2500,
        conversions: 120,
        revenueAttributed: 25000,
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      } as Campaign,
    ],
    members,
    entries,
    [
      {
        id: 'inv1',
        ownerId: 'u1',
        clientId: 'c1',
        clientName: 'Vela Coffee',
        invoiceNumber: 'INV-1001',
        issueDate: '2026-12-01',
        dueDate: '2026-12-15',
        status: 'paid',
        retainerFee: 10000,
        projectFee: 0,
        mediaPassThrough: 5000,
        taxRate: 0,
        totalAmount: 15000,
        lineSummary: ['Monthly Retainer'],
        notes: '',
      } as Invoice,
    ],
    expenses,
  );
  assert.equal(summary.blendedROAS, 5);
  assert.equal(summary.collectedAgencyRevenue, 10000);
  assert.equal(summary.agencyGrossMarginPct, 60);
});

test('validateClientInput catches empty fields and invalid emails and generateSafeId matches Firestore pattern', () => {
  assert.ok(
    validateClientInput({
      name: '',
      industry: 'SaaS',
      contactName: 'Sam',
      contactEmail: 'sam@test.com',
      monthlyRetainer: 5000,
      retainerHours: 25,
      accountManager: 'Elena',
    }),
  );
  assert.ok(
    validateClientInput({
      name: 'Acme',
      industry: 'SaaS',
      contactName: 'Sam',
      contactEmail: 'not-an-email',
      monthlyRetainer: 5000,
      retainerHours: 25,
      accountManager: 'Elena',
    }),
  );
  assert.equal(
    validateClientInput({
      name: 'Acme',
      industry: 'SaaS',
      contactName: 'Sam',
      contactEmail: 'sam@acme.io',
      monthlyRetainer: 8000,
      retainerHours: 40,
      accountManager: '',
    }),
    null,
  );

  const safeId = generateSafeId('cli');
  assert.ok(BLUEPRINT_LIMITS.idPattern.test(safeId));
  assert.ok(safeId.length <= BLUEPRINT_LIMITS.idMax);

  const csv = toCsv(['Name', 'Notes'], [['Acme, Inc.', 'Quoted "VIP"']]);
  assert.equal(csv, 'Name,Notes\n"Acme, Inc.","Quoted ""VIP"""');
});

test('computeQuotationTotal applies discount before tax accurately', () => {
  const totals = computeQuotationTotal(20000, 5000, 10, 8);
  // Subtotal = 25000, 10% discount = 2500, taxable = 22500, 8% tax = 1800, grandTotal = 24300
  assert.equal(totals.subtotal, 25000);
  assert.equal(totals.discountAmount, 2500);
  assert.equal(totals.taxableSubtotal, 22500);
  assert.equal(totals.taxAmount, 1800);
  assert.equal(totals.grandTotal, 24300);
});

test('computeAvailableTeamCapacity deducts approved PTO/Conference days but not Remote Work or pending requests', () => {
  const members: TeamMember[] = [
    {
      id: 'm1',
      ownerId: 'u1',
      name: 'Elena',
      role: 'Creative Lead',
      department: 'Creative',
      weeklyCapacityHours: 40,
      hourlyCostRate: 68,
      billableRate: 185,
      targetUtilization: 85,
      status: 'active',
    },
    {
      id: 'm2',
      ownerId: 'u1',
      name: 'Priya',
      role: 'Strategist',
      department: 'Strategy',
      weeklyCapacityHours: 30,
      hourlyCostRate: 62,
      billableRate: 165,
      targetUtilization: 80,
      status: 'contractor',
    },
  ];
  const leaves: LeaveRequest[] = [
    {
      id: 'l1',
      ownerId: 'u1',
      memberId: 'm1',
      memberName: 'Elena',
      leaveType: 'Paid Time Off',
      startDate: '2026-12-23',
      endDate: '2026-12-25',
      days: 3,
      status: 'approved',
      notes: '',
    },
    {
      id: 'l2',
      ownerId: 'u1',
      memberId: 'm2',
      memberName: 'Priya',
      leaveType: 'Remote Work',
      startDate: '2026-12-15',
      endDate: '2026-12-17',
      days: 3,
      status: 'approved',
      notes: '',
    },
    {
      id: 'l3',
      ownerId: 'u1',
      memberId: 'm1',
      memberName: 'Elena',
      leaveType: 'Sick Leave',
      startDate: '2026-12-28',
      endDate: '2026-12-28',
      days: 1,
      status: 'pending',
      notes: '',
    },
  ];

  const cap = computeAvailableTeamCapacity(members, leaves);
  // Gross = (40 + 30) * 4 = 280h. Approved non-remote leave = 3 days * 8h = 24h. Net = 256h.
  assert.equal(cap.grossMonthlyHours, 280);
  assert.equal(cap.approvedLeaveHours, 24);
  assert.equal(cap.netAvailableHours, 256);
  assert.equal(cap.approvedLeaveDays, 6);
  assert.equal(cap.pendingLeaveCount, 1);
});

import {
  buildGmailComposeUrl,
  buildIcsCalendar,
  buildTimeToInvoiceDraft,
  buildUtmUrl,
  computeAgencyNotifications,
  computeCashflowForecast,
  computeRetainerAlerts,
  isSafeHttpUrl,
} from './erpCalculations';

test('buildUtmUrl validates http(s) URLs, rejects javascript URLs, and builds slugified UTM query params', () => {
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('https://nordicroast.com/holiday'), true);

  const bad = buildUtmUrl({
    baseUrl: 'javascript:alert(1)',
    source: 'meta',
    medium: 'paid_social',
    campaign: 'holiday',
  });
  assert.equal(bad.url, null);
  assert.ok(bad.error);

  const good = buildUtmUrl({
    baseUrl: 'https://nordicroast.com/holiday?ref=vip',
    source: 'Meta Ads',
    medium: 'Paid Social',
    campaign: 'Holiday Gift Box 2026',
    content: 'Hook 3 Video',
  });
  assert.equal(good.error, null);
  assert.ok(good.url?.includes('ref=vip'));
  assert.ok(good.url?.includes('utm_source=meta_ads'));
  assert.ok(good.url?.includes('utm_medium=paid_social'));
  assert.ok(good.url?.includes('utm_campaign=holiday_gift_box_2026'));
  assert.ok(good.url?.includes('utm_content=hook_3_video'));
});

test('computeRetainerAlerts and buildTimeToInvoiceDraft detect >=85% burn and compute overage billing', () => {
  const client: Client = {
    id: 'c_over',
    ownerId: 'u1',
    name: 'Vanguard Industrial',
    industry: 'B2B',
    contactName: 'David',
    contactEmail: 'david@vanguard.com',
    status: 'active',
    health: 'at_risk',
    monthlyRetainer: 14000,
    retainerHours: 70,
    billingCycle: 'monthly',
    accountManager: 'Marcus',
    renewalDate: '2027-01-31',
    notes: '',
  };
  const entries: TimeEntry[] = [
    {
      id: 'te_1',
      ownerId: 'u1',
      clientId: 'c_over',
      clientName: 'Vanguard Industrial',
      memberId: 'm1',
      memberName: 'Priya',
      taskTitle: 'SEO Guide',
      date: '2026-12-10',
      hours: 76,
      billable: true,
      hourlyRate: 200,
      costRate: 65,
      notes: '',
    },
  ];
  const expenses: Expense[] = [
    {
      id: 'ex_1',
      ownerId: 'u1',
      clientId: 'c_over',
      clientName: 'Vanguard Industrial',
      vendor: 'Supermetrics',
      category: 'Media Tooling',
      amount: 500,
      date: '2026-12-08',
      billableToClient: true,
      status: 'approved',
      notes: '',
    },
  ];

  const alerts = computeRetainerAlerts([client], entries);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].severity, 'critical');
  assert.equal(alerts[0].overageHours, 6);

  const draft = buildTimeToInvoiceDraft(client, entries, expenses, 10);
  // Retainer 14000 + Overage (6h * 200 = 1200) = 15200 agency fees; +10% tax (1520) + 500 pass-through = 17220
  assert.equal(draft.retainerFee, 14000);
  assert.equal(draft.projectFee, 1200);
  assert.equal(draft.passThroughExpenses, 500);
  assert.equal(draft.totalAmount, 17220);
});

test('computeCashflowForecast, computeAgencyNotifications, buildIcsCalendar, and buildGmailComposeUrl work end-to-end', () => {
  const client: Client = {
    id: 'c1',
    ownerId: 'u1',
    name: 'Kestrel Health',
    industry: 'SaaS',
    contactName: 'Nina',
    contactEmail: 'nina@kestrel.io',
    status: 'active',
    health: 'healthy',
    monthlyRetainer: 20000,
    retainerHours: 100,
    billingCycle: 'monthly',
    accountManager: 'Marcus',
    renewalDate: '2027-06-30',
    notes: '',
  };
  const deal: Deal = {
    id: 'd1',
    ownerId: 'u1',
    title: 'Expansion',
    companyName: 'Solaris',
    contactName: 'Elena',
    contactEmail: 'elena@solaris.co',
    stage: 'negotiation',
    value: 10000,
    probability: 80,
    expectedCloseDate: '2027-01-15',
    serviceLines: ['Paid Social'],
    notes: '',
  };

  const forecast = computeCashflowForecast([client], [deal], [], [], 6, '2027-01-01');
  assert.equal(forecast.length, 6);
  assert.equal(forecast[0].retainerMRR, 20000);
  assert.ok(forecast[5].projectedRevenue > forecast[0].projectedRevenue);

  const notifs = computeAgencyNotifications({
    clients: [client],
    invoices: [
      {
        id: 'i1',
        ownerId: 'u1',
        clientId: 'c1',
        clientName: 'Kestrel Health',
        invoiceNumber: 'INV-900',
        issueDate: '2026-11-01',
        dueDate: '2026-11-15',
        status: 'overdue',
        retainerFee: 20000,
        projectFee: 0,
        mediaPassThrough: 0,
        taxRate: 0,
        totalAmount: 20000,
        lineSummary: ['Retainer'],
        notes: '',
      },
    ],
    quotations: [],
    tickets: [],
    leaveRequests: [],
    timeEntries: [],
  });
  assert.equal(notifs.length, 1);
  assert.equal(notifs[0].severity, 'critical');

  const ics = buildIcsCalendar(
    [
      {
        id: 't1',
        title: 'Launch Deck',
        clientName: 'Kestrel Health',
        dueDate: '2026-12-20',
        assignee: 'Marcus',
        status: 'in_production',
      },
    ],
    [],
    'Meridian Studio',
  );
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261220'));
  assert.ok(ics.includes('END:VCALENDAR'));

  const gmail = buildGmailComposeUrl('nina@kestrel.io', 'Monthly Report', 'ROAS hit 5.2x');
  assert.ok(gmail.startsWith('https://mail.google.com/mail/?'));
  assert.ok(gmail.includes('nina%40kestrel.io'));
});

test('financial report & P&L CSV builders compute totals, mask margins when requested, and neutralize formulas', () => {
  // Formula injection protection on string cells, while preserving negative numbers
  const safeCsv = toCsv(['Vendor', 'Delta'], [['=CMD()', -250], ['+SUM(A1:A2)', 100]]);
  assert.ok(safeCsv.includes("'=CMD(),-250"));
  assert.ok(safeCsv.includes("'+SUM(A1:A2),100"));

  const client: Client = {
    id: 'c1',
    ownerId: 'u1',
    name: 'Kestrel Health',
    industry: 'HealthTech',
    contactName: 'Dr. Nina',
    contactEmail: 'nina@kestrel.io',
    status: 'active',
    health: 'healthy',
    monthlyRetainer: 20000,
    retainerHours: 100,
    billingCycle: 'monthly',
    accountManager: 'Marcus',
    renewalDate: '2027-06-30',
    notes: '',
  };
  const timeEntries: TimeEntry[] = [
    {
      id: 't1',
      ownerId: 'u1',
      clientId: 'c1',
      clientName: 'Kestrel Health',
      memberId: 'm1',
      memberName: 'Marcus',
      date: '2026-12-10',
      hours: 50,
      billable: true,
      hourlyRate: 200,
      costRate: 80,
      taskTitle: 'ABM Strategy',
      notes: '',
    },
  ];
  const expenses: Expense[] = [
    {
      id: 'e1',
      ownerId: 'u1',
      clientId: 'c1',
      clientName: 'Kestrel Health',
      vendor: 'Semrush',
      category: 'MarTech SaaS',
      amount: 1000,
      date: '2026-12-05',
      billableToClient: false,
      status: 'paid',
      notes: 'SEO seats',
    },
    {
      id: 'e2',
      ownerId: 'u1',
      clientId: 'c1',
      clientName: 'Kestrel Health',
      vendor: 'Stock Footage',
      category: 'Production',
      amount: 500,
      date: '2026-12-06',
      billableToClient: true,
      status: 'approved',
      notes: 'Pass-through',
    },
  ];
  const invoices: Invoice[] = [
    {
      id: 'i1',
      ownerId: 'u1',
      clientId: 'c1',
      clientName: 'Kestrel Health',
      invoiceNumber: 'INV-2026-1001',
      issueDate: '2026-12-01',
      dueDate: '2026-12-15',
      status: 'paid',
      retainerFee: 20000,
      projectFee: 0,
      mediaPassThrough: 500,
      taxRate: 0,
      totalAmount: 20500,
      lineSummary: ['Monthly Retainer'],
      notes: '',
    },
  ];

  const prof = computeClientProfitability([client], timeEntries, expenses);
  const pnlCsv = buildClientProfitabilityCsv(prof, 'USD');
  assert.ok(pnlCsv.startsWith('Client,Currency,Retainer Revenue,Logged Hours'));
  assert.ok(pnlCsv.includes('Kestrel Health,USD,20000,50,100,50,4000,1000,5000,15000,75,400'));
  assert.ok(pnlCsv.includes('AGENCY TOTAL,USD,20000,50,100,50,4000,1000,5000,15000,75,400'));

  const expCsv = buildExpensesCsv(expenses, 'USD');
  assert.ok(expCsv.includes('Semrush,MarTech SaaS,Kestrel Health,No,paid,USD,1000'));
  assert.ok(expCsv.includes('TOTAL,,,,,,USD,1500,2 expense records'));

  const forecast = computeCashflowForecast([client], [], timeEntries, expenses, 6, '2027-01-01');
  const forecastFullCsv = buildCashflowForecastCsv(forecast, 'USD', true);
  assert.ok(forecastFullCsv.includes('Projected Costs,Net Cashflow'));
  assert.ok(forecastFullCsv.includes('6-MONTH TOTAL,USD,120000'));

  const forecastMaskedCsv = buildCashflowForecastCsv(forecast, 'USD', false);
  assert.ok(!forecastMaskedCsv.includes('Projected Costs'));
  assert.ok(!forecastMaskedCsv.includes('Net Cashflow'));

  const fullReportCsv = buildAgencyFinancialReportCsv({
    agencyName: 'Meridian Studio',
    currency: 'USD',
    clients: [client],
    deals: [],
    invoices,
    expenses,
    timeEntries,
    generatedDate: '2026-12-13',
  });
  assert.ok(fullReportCsv.includes('SECTION 1: EXECUTIVE FINANCIAL SUMMARY'));
  assert.ok(fullReportCsv.includes('Agency Net Operating Profit,USD,15000'));
  assert.ok(fullReportCsv.includes('SECTION 2: CLIENT PROFIT & LOSS (P&L) BREAKDOWN'));
  assert.ok(fullReportCsv.includes('SECTION 3: EXPENSE BREAKDOWN BY CATEGORY'));
  assert.ok(fullReportCsv.includes('SECTION 4: 6-MONTH CASHFLOW & MRR FORECAST'));
});

test('empty workspace dataset produces finite zero KPIs and valid empty CSV reports', async () => {
  const { createEmptyDataset } = await import('../data/demoSeed');
  const empty = createEmptyDataset('clean_owner');
  assert.equal(empty.clients.length, 0);
  assert.equal(empty.deals.length, 0);
  assert.equal(empty.invoices.length, 0);
  assert.equal(empty.expenses.length, 0);
  assert.equal(empty.teamMembers.length, 0);
  assert.equal(empty.profile.seededDemo, false);

  const summary = computeAgencySummary(
    empty.clients,
    empty.deals,
    empty.campaigns,
    empty.teamMembers,
    empty.timeEntries,
    empty.invoices,
    empty.expenses,
  );
  assert.equal(summary.activeRetainerMRR, 0);
  assert.equal(summary.blendedROAS, 0);
  assert.equal(summary.agencyGrossMarginPct, 0);
  assert.equal(summary.avgTeamUtilizationPct, 0);
  assert.equal(summary.outstandingReceivables, 0);

  const reportCsv = buildAgencyFinancialReportCsv({
    agencyName: empty.profile.agencyName,
    currency: empty.profile.currency,
    clients: empty.clients,
    deals: empty.deals,
    invoices: empty.invoices,
    expenses: empty.expenses,
    timeEntries: empty.timeEntries,
    generatedDate: '2026-12-13',
  });
  assert.ok(reportCsv.includes('SECTION 1: EXECUTIVE FINANCIAL SUMMARY'));
  assert.ok(!reportCsv.includes('NaN'));
  assert.ok(!reportCsv.includes('Infinity'));
});

import {
  buildTeamInviteUrl,
  buildWorkspaceAccessId,
  canEditFinanceForRole,
  canEditOperationsForRole,
  canManageTeamForRole,
  countDatasetRecords,
  isValidEmailAddress,
  normalizeEmail,
} from './erpCalculations';

test('team access helpers normalize emails, build safe access IDs, invite URLs, and enforce RBAC matrix', async () => {
  assert.equal(normalizeEmail('  Alex.Rivera@Agency.COM '), 'alex.rivera@agency.com');
  assert.equal(isValidEmailAddress('alex.rivera@agency.com'), true);
  assert.equal(isValidEmailAddress('not-an-email'), false);
  assert.equal(isValidEmailAddress(''), false);

  const accessId = buildWorkspaceAccessId('owner_uid_123', 'Alex.Rivera+ops@Agency.com');
  assert.equal(accessId, 'owner_uid_123__alex.rivera+ops@agency.com');
  assert.ok(accessId.length <= 300);

  const inviteUrl = buildTeamInviteUrl('https://my-agency.vercel.app/', '/app', 'owner_uid_123');
  assert.equal(inviteUrl, 'https://my-agency.vercel.app/app?workspace=owner_uid_123');

  // Role permission matrix checks (matches firestore.rules 4-tier RBAC)
  assert.equal(canManageTeamForRole('owner'), true);
  assert.equal(canManageTeamForRole('account_manager'), false);
  assert.equal(canManageTeamForRole('creative_media'), false);
  assert.equal(canManageTeamForRole('client_viewer'), false);

  assert.equal(canEditFinanceForRole('owner'), true);
  assert.equal(canEditFinanceForRole('account_manager'), false);
  assert.equal(canEditFinanceForRole('creative_media'), false);
  assert.equal(canEditFinanceForRole('client_viewer'), false);

  assert.equal(canEditOperationsForRole('owner'), true);
  assert.equal(canEditOperationsForRole('account_manager'), true);
  assert.equal(canEditOperationsForRole('creative_media'), true);
  assert.equal(canEditOperationsForRole('client_viewer'), false);

  // countDatasetRecords returns 0 for clean empty dataset and reflects added records
  const { createEmptyDataset } = await import('../data/demoSeed');
  const empty = createEmptyDataset('clean_owner');
  assert.equal(countDatasetRecords(empty), 0);

  empty.clients.push({
    id: 'c_new',
    ownerId: 'clean_owner',
    name: 'Acme Digital',
    industry: 'SaaS',
    contactName: 'Sam',
    contactEmail: 'sam@acme.io',
    status: 'active',
    health: 'healthy',
    monthlyRetainer: 5000,
    retainerHours: 25,
    billingCycle: 'monthly',
    accountManager: 'Unassigned',
    renewalDate: '2027-06-01',
    notes: '',
  });
  assert.equal(countDatasetRecords(empty), 1);
});

import {
  formatCurrency,
  formatCurrencyCompact,
  formatCurrencyExact,
  getDefaultSectionsForRole,
  getEffectiveAllowedSections,
  isSectionAllowed,
  sanitizeAllowedSections,
} from './erpCalculations';

test('Desi Muchads defaults to INR (₹) with Indian locale grouping and enforces per-section access control', async () => {
  const { createEmptyDataset } = await import('../data/demoSeed');
  const empty = createEmptyDataset('dm_owner');
  assert.equal(empty.profile.agencyName, 'Desi Muchads');
  assert.equal(empty.profile.currency, 'INR');
  assert.equal(empty.profile.defaultTaxRate, 18);

  // Default currency is INR with ₹ symbol and Indian lakhs grouping
  const formattedDefault = formatCurrency(125000);
  assert.ok(formattedDefault.includes('₹'), `Expected ₹ in "${formattedDefault}"`);
  assert.ok(formattedDefault.includes('1,25,000'), `Expected 1,25,000 in "${formattedDefault}"`);

  const formattedExact = formatCurrencyExact(125000.5, 'INR');
  assert.ok(formattedExact.includes('₹'));
  assert.ok(formattedExact.includes('1,25,000.50'));

  // Compact chart axis formatting (INR Lakhs/Crores & USD K/M)
  assert.equal(formatCurrencyCompact(25000, 'INR'), '₹25K');
  assert.equal(formatCurrencyCompact(150000, 'INR'), '₹1.5L');
  assert.equal(formatCurrencyCompact(12500000, 'INR'), '₹1.3Cr');
  assert.equal(formatCurrencyCompact(-45000, 'INR'), '-₹45K');
  assert.equal(formatCurrencyCompact(25000, 'USD'), '$25K');
  assert.equal(formatCurrencyCompact(1500000, 'USD'), '$1.5M');

  // Granular section access control
  assert.deepEqual(sanitizeAllowedSections(['crm', 'finance', 'crm', 'invalid_xyz' as never]), [
    'crm',
    'finance',
  ]);

  const customSections = getEffectiveAllowedSections('account_manager', ['crm', 'deliverables'], false);
  assert.equal(isSectionAllowed('home', customSections), true);
  assert.equal(isSectionAllowed('crm', customSections), true);
  assert.equal(isSectionAllowed('deliverables', customSections), true);
  assert.equal(isSectionAllowed('finance', customSections), false);
  assert.equal(isSectionAllowed('admin', customSections), false);

  // Role defaults when no custom sections are specified
  const viewerSections = getDefaultSectionsForRole('client_viewer');
  assert.deepEqual(viewerSections, ['portal', 'deliverables', 'helpdesk']);

  // Admin / owner gets full access including admin panel
  const adminSections = getEffectiveAllowedSections('owner', ['crm'], true);
  assert.equal(isSectionAllowed('admin', adminSections), true);
  assert.equal(isSectionAllowed('finance', adminSections), true);
});

test('computeAgencyNotifications surfaces overdue Lead Sheet follow-ups and formats Sales Orders in active currency', () => {
  const notifs = computeAgencyNotifications({
    clients: [],
    invoices: [],
    quotations: [
      {
        id: 'q_inr',
        quoteNumber: 'QT-2026-01',
        clientName: 'Chai Culture',
        status: 'confirmed',
        totalAmount: 150000,
      },
    ],
    tickets: [],
    leaveRequests: [],
    timeEntries: [],
    currency: 'INR',
    leadContacts: [
      {
        id: 'lc_overdue',
        ownerId: 'u1',
        businessName: 'Brew House Mumbai',
        contactPerson: 'Rohan',
        phone: '+91 98201 11223',
        email: '',
        area: 'Bandra',
        category: 'Cafe',
        source: 'Referral / Partner',
        generatedBy: 'Aarav',
        status: 'follow_up',
        estimatedValue: 75000,
        followUpDate: '2020-01-10',
        website: '',
        notes: 'Send reel pitch',
      },
      {
        id: 'lc_converted',
        ownerId: 'u1',
        businessName: 'Converted Brand',
        contactPerson: 'Diya',
        phone: '',
        email: '',
        area: 'Delhi',
        category: 'D2C',
        source: 'Website Form',
        generatedBy: 'Aarav',
        status: 'converted',
        estimatedValue: 100000,
        followUpDate: '2020-01-05',
        website: '',
        notes: '',
      },
    ],
  });

  const leadNotif = notifs.find((n) => n.id === 'notif_lead_lc_overdue');
  assert.ok(leadNotif, 'Expected overdue Lead Sheet follow-up alert');
  assert.equal(leadNotif?.severity, 'critical');
  assert.equal(leadNotif?.category, 'Lead Sheet');
  assert.equal(leadNotif?.targetSection, 'crm');
  assert.equal(leadNotif?.subTab, 'sheet');
  assert.equal(notifs.some((n) => n.id === 'notif_lead_lc_converted'), false);

  const salesNotif = notifs.find((n) => n.id === 'notif_so_q_inr');
  assert.ok(salesNotif?.detail.includes('₹'), `Expected ₹ in "${salesNotif?.detail}"`);
});


