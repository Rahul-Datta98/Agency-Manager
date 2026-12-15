import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRetainerInvoiceForClient,
  computeClient360Metrics,
  computeCrmPivotMatrix,
  computeRetainerAdjustmentPreview,
  computeSubscriptionBillingQueue,
  DEFAULT_SERVICE_CATALOG,
} from './odooFeatures';
import type {
  Campaign,
  Client,
  Deal,
  DeliverableTask,
  HelpdeskTicket,
  Invoice,
  Quotation,
  TimeEntry,
} from '../types/erp';

const sampleClient: Client = {
  id: 'cli_1',
  ownerId: 'desi_muchads_hq',
  name: 'Chaiwala Brew Co',
  industry: 'Food & Beverage',
  contactName: 'Rohan Sharma',
  contactEmail: 'rohan@chaiwala.in',
  contactPhone: '+91 98765 43210',
  gstin: '27ABCDE1234F1Z5',
  status: 'active',
  health: 'healthy',
  monthlyRetainer: 60000,
  retainerHours: 40,
  billingCycle: 'monthly',
  accountManager: 'Dev',
  renewalDate: '2027-06-30',
  notes: 'Priority D2C brand',
};

test('computeClient360Metrics aggregates cross-module client KPIs accurately', () => {
  const deals: Deal[] = [
    {
      id: 'd1',
      ownerId: 'desi_muchads_hq',
      title: 'Festive Reels Upsell',
      companyName: 'Chaiwala Brew Co',
      contactName: 'Rohan Sharma',
      contactEmail: 'rohan@chaiwala.in',
      stage: 'proposal',
      value: 35000,
      probability: 60,
      expectedCloseDate: '2026-12-30',
      serviceLines: ['Creative'],
      notes: '',
    },
  ];
  const quotes: Quotation[] = [
    {
      id: 'q1',
      ownerId: 'desi_muchads_hq',
      quoteNumber: 'S00045',
      clientId: 'cli_1',
      clientName: 'Chaiwala Brew Co',
      title: 'Q1 Retainer',
      status: 'confirmed',
      validUntil: '2027-01-31',
      retainerAmount: 60000,
      setupFee: 10000,
      discountPct: 0,
      taxRate: 18,
      totalAmount: 82600,
      lineItems: ['Retainer'],
      notes: '',
    },
  ];
  const campaigns: Campaign[] = [
    {
      id: 'cmp_1',
      ownerId: 'desi_muchads_hq',
      clientId: 'cli_1',
      clientName: 'Chaiwala Brew Co',
      name: 'Winter Meta Scale',
      channel: 'Meta Ads',
      status: 'active',
      budget: 120000,
      spent: 75000,
      impressions: 500000,
      clicks: 12000,
      conversions: 420,
      revenueAttributed: 320000,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    },
  ];
  const tasks: DeliverableTask[] = [
    {
      id: 't1',
      ownerId: 'desi_muchads_hq',
      clientId: 'cli_1',
      clientName: 'Chaiwala Brew Co',
      campaignId: 'cmp_1',
      title: 'Diwali Reel Cut',
      deliverableType: 'Video Asset',
      status: 'in_production',
      priority: 'high',
      assignee: 'Ananya',
      dueDate: '2026-12-20',
      estimatedHours: 8,
      assetUrl: '',
      notes: '',
    },
  ];
  const timeEntries: TimeEntry[] = [
    {
      id: 'te1',
      ownerId: 'desi_muchads_hq',
      clientId: 'cli_1',
      clientName: 'Chaiwala Brew Co',
      memberId: 'm1',
      memberName: 'Ananya',
      taskTitle: 'Editing',
      date: '2026-12-10',
      hours: 20,
      billable: true,
      hourlyRate: 1500,
      costRate: 600,
      notes: '',
    },
  ];
  const invoices: Invoice[] = [
    {
      id: 'inv1',
      ownerId: 'desi_muchads_hq',
      clientId: 'cli_1',
      clientName: 'Chaiwala Brew Co',
      invoiceNumber: 'INV-2026-1001',
      issueDate: '2026-12-01',
      dueDate: '2026-12-15',
      status: 'paid',
      retainerFee: 60000,
      projectFee: 0,
      mediaPassThrough: 0,
      taxRate: 18,
      totalAmount: 70800,
      lineSummary: ['Monthly Retainer'],
      notes: '',
    },
    {
      id: 'inv2',
      ownerId: 'desi_muchads_hq',
      clientId: 'cli_1',
      clientName: 'Chaiwala Brew Co',
      invoiceNumber: 'INV-2026-1002',
      issueDate: '2026-12-10',
      dueDate: '2026-12-24',
      status: 'sent',
      retainerFee: 20000,
      projectFee: 0,
      mediaPassThrough: 0,
      taxRate: 18,
      totalAmount: 23600,
      lineSummary: ['Video Pack'],
      notes: '',
    },
  ];
  const tickets: HelpdeskTicket[] = [
    {
      id: 'tk1',
      ownerId: 'desi_muchads_hq',
      ticketNumber: 'HD-0101',
      clientId: 'cli_1',
      clientName: 'Chaiwala Brew Co',
      subject: 'Update Meta Pixel',
      category: 'Tracking & Analytics',
      priority: 'urgent',
      stage: 'in_progress',
      assignee: 'Dev',
      dueDate: '2026-12-16',
      notes: '',
    },
  ];

  const metrics = computeClient360Metrics(
    sampleClient,
    deals,
    quotes,
    campaigns,
    tasks,
    timeEntries,
    invoices,
    tickets,
  );

  assert.equal(metrics.dealsCount, 1);
  assert.equal(metrics.openDealsValue, 35000);
  assert.equal(metrics.confirmedQuotesTotal, 82600);
  assert.equal(metrics.totalAdSpend, 75000);
  assert.equal(metrics.openTasksCount, 1);
  assert.equal(metrics.loggedHours, 20);
  assert.equal(metrics.retainerBurnPct, 50);
  assert.equal(metrics.totalInvoiced, 94400);
  assert.equal(metrics.totalPaid, 70800);
  assert.equal(metrics.outstandingDue, 23600);
  assert.equal(metrics.openTicketsCount, 1);
});

test('computeRetainerAdjustmentPreview calculates deltas, ACV, and effective rate', () => {
  const preview = computeRetainerAdjustmentPreview(60000, 40, 75000, 50, 25);
  assert.equal(preview.retainerDelta, 15000);
  assert.equal(preview.retainerDeltaPct, 25);
  assert.equal(preview.hoursDelta, 10);
  assert.equal(preview.annualContractValue, 900000);
  assert.equal(preview.effectiveHourlyRate, 1500);
  assert.equal(preview.projectedBurnPct, 50);
});

test('computeCrmPivotMatrix groups deals by stage, service line, and probability tier', () => {
  const deals: Deal[] = [
    {
      id: 'd1',
      ownerId: 'o',
      title: 'A',
      companyName: 'Co A',
      contactName: 'X',
      contactEmail: '',
      stage: 'proposal',
      value: 50000,
      probability: 60,
      expectedCloseDate: '2026-12-20',
      serviceLines: ['Paid Social'],
      notes: '',
    },
    {
      id: 'd2',
      ownerId: 'o',
      title: 'B',
      companyName: 'Co B',
      contactName: 'Y',
      contactEmail: '',
      stage: 'negotiation',
      value: 100000,
      probability: 80,
      expectedCloseDate: '2026-12-22',
      serviceLines: ['Paid Social'],
      notes: '',
    },
  ];

  const byStage = computeCrmPivotMatrix(deals, 'stage');
  assert.equal(byStage.grandTotalValue, 150000);
  assert.equal(byStage.grandWeightedValue, 110000);
  assert.equal(byStage.rows.length, 2);

  const byService = computeCrmPivotMatrix(deals, 'service');
  assert.equal(byService.rows.length, 1);
  assert.equal(byService.rows[0].label, 'Paid Social');
  assert.equal(byService.rows[0].avgDealValue, 75000);

  const byProb = computeCrmPivotMatrix(deals, 'probability');
  assert.equal(byProb.rows.length, 2);
});

test('computeSubscriptionBillingQueue detects unbilled retainers and generates GST invoices', () => {
  const quarterlyClient: Client = {
    ...sampleClient,
    id: 'cli_2',
    name: 'Spice Route Foods',
    monthlyRetainer: 50000,
    billingCycle: 'quarterly',
  };
  const existingInv: Invoice = {
    id: 'inv_dec',
    ownerId: 'desi_muchads_hq',
    clientId: 'cli_1',
    clientName: 'Chaiwala Brew Co',
    invoiceNumber: 'INV-2026-1099',
    issueDate: '2026-12-03',
    dueDate: '2026-12-17',
    status: 'sent',
    retainerFee: 60000,
    projectFee: 0,
    mediaPassThrough: 0,
    taxRate: 18,
    totalAmount: 70800,
    lineSummary: ['Monthly Retainer'],
    notes: '',
  };

  const queue = computeSubscriptionBillingQueue(
    [sampleClient, quarterlyClient],
    [existingInv],
    '2026-12',
    18,
  );
  assert.equal(queue.length, 2);
  assert.equal(queue[0].alreadyInvoicedThisMonth, true);
  assert.equal(queue[0].existingInvoiceNumber, 'INV-2026-1099');
  assert.equal(queue[1].alreadyInvoicedThisMonth, false);
  assert.equal(queue[1].cycleAmount, 150000);
  assert.equal(queue[1].totalWithTax, 177000);

  const generated = buildRetainerInvoiceForClient(
    quarterlyClient,
    'desi_muchads_hq',
    18,
    '2026-12-15',
    1100,
  );
  assert.equal(generated.retainerFee, 150000);
  assert.equal(generated.totalAmount, 177000);
  assert.equal(generated.dueDate, '2026-12-29');
  assert.ok(DEFAULT_SERVICE_CATALOG.length >= 6);
});
