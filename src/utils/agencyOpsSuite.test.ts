import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCallSheetSummaryText,
  buildCallSheetTaskHandoff,
  buildCrewWhatsAppPingText,
  buildProofingNotesSummary,
  buildUnifiedApprovalInbox,
  normalizeCrewWhatsAppPhone,
  buildVCardString,
  checkOfficeGeofence,
  computeDailyOfficeQrToken,
  computeFreelancerSummary,
  computeTimelineLayout,
  createDefaultOffboardingChecklist,
  createDefaultOnboardingChecklist,
  daysBetweenIsoDates,
  enqueueOfflineAction,
  formatSecondsToTimestamp,
  getUpcomingRenewals,
  mapCsvToExpenses,
  mapCsvToFreelancers,
  mapCsvToGearItems,
  metersBetweenCoords,
  parseCsvRows,
  parseShareTargetParams,
  parseTimestampToSeconds,
  removeOfflineAction,
  sanitizeVcfFilename,
  sortProofingNotes,
  verifyDailyOfficeQrToken,
  wouldCreateCycle,
} from './agencyOpsSuite';
import type {
  DeliverableTask,
  Expense,
  LeaveRequest,
  Quotation,
  RecurringExpense,
} from '../types/erp';

test('upcoming renewal radar flags overdue, due soon, and upcoming bills within window', () => {
  const items: RecurringExpense[] = [
    {
      id: 'r1',
      ownerId: 'w1',
      clientId: 'overhead',
      clientName: 'Agency Overhead',
      vendor: 'GoDaddy Domain',
      category: 'MarTech SaaS',
      amount: 1200,
      frequency: 'yearly',
      dayOfMonth: 10,
      nextRunDate: '2026-12-17',
      lastPostedDate: '',
      billableToClient: false,
      autoApprove: false,
      status: 'active',
      notes: '',
    },
    {
      id: 'r2',
      ownerId: 'w1',
      clientId: 'overhead',
      clientName: 'Agency Overhead',
      vendor: 'Hostinger Cloud',
      category: 'MarTech SaaS',
      amount: 3200,
      frequency: 'monthly',
      dayOfMonth: 22,
      nextRunDate: '2026-12-22',
      lastPostedDate: '',
      billableToClient: false,
      autoApprove: false,
      status: 'active',
      notes: '',
    },
    {
      id: 'r3',
      ownerId: 'w1',
      clientId: 'overhead',
      clientName: 'Agency Overhead',
      vendor: 'Paused Tool',
      category: 'Media Tooling',
      amount: 999,
      frequency: 'monthly',
      dayOfMonth: 20,
      nextRunDate: '2026-12-20',
      lastPostedDate: '',
      billableToClient: false,
      autoApprove: false,
      status: 'paused',
      notes: '',
    },
    {
      id: 'r4',
      ownerId: 'w1',
      clientId: 'overhead',
      clientName: 'Agency Overhead',
      vendor: 'Far Future Renewal',
      category: 'MarTech SaaS',
      amount: 5000,
      frequency: 'yearly',
      dayOfMonth: 10,
      nextRunDate: '2027-02-15',
      lastPostedDate: '',
      billableToClient: false,
      autoApprove: false,
      status: 'active',
      notes: '',
    },
  ];
  assert.equal(daysBetweenIsoDates('2026-12-19', '2026-12-22'), 3);
  const alerts = getUpcomingRenewals(items, '2026-12-19', 14);
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].vendor, 'GoDaddy Domain');
  assert.equal(alerts[0].urgency, 'overdue');
  assert.equal(alerts[1].vendor, 'Hostinger Cloud');
  assert.equal(alerts[1].urgency, 'due_soon');
});

test('unified approval inbox merges leaves, expenses, quote discounts, bills, and scope reviews', () => {
  const leaves: LeaveRequest[] = [
    {
      id: 'l1',
      ownerId: 'w1',
      memberId: 'm1',
      memberName: 'Riya',
      leaveType: 'Sick Leave',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      days: 3,
      notes: 'Fever',
      status: 'pending',
    },
  ];
  const expenses: Expense[] = [
    {
      id: 'e1',
      ownerId: 'w1',
      clientId: 'c1',
      clientName: 'Chai Point',
      vendor: 'Studio Props',
      category: 'Production',
      amount: 6500,
      date: '2026-12-19',
      billableToClient: true,
      status: 'pending',
      notes: 'Reel shoot props',
    },
  ];
  const quotes: Quotation[] = [
    {
      id: 'q1',
      ownerId: 'w1',
      clientId: 'c2',
      quoteNumber: 'QT-101',
      clientName: 'SpiceCo',
      title: 'Festive Shoot',
      retainerAmount: 0,
      setupFee: 50000,
      discountPct: 15,
      taxRate: 18,
      totalAmount: 50150,
      status: 'sent',
      validUntil: '2026-12-30',
      lineItems: [],
      notes: '',
    },
  ];
  const tasks: DeliverableTask[] = [
    {
      id: 't1',
      ownerId: 'w1',
      clientId: 'c1',
      clientName: 'Chai Point',
      campaignId: 'cmp1',
      title: 'Diwali Teaser Edit',
      deliverableType: 'Video Asset',
      status: 'client_review',
      priority: 'high',
      assignee: 'Aman',
      dueDate: '2026-12-21',
      estimatedHours: 8,
      assetUrl: '',
      notes: 'Awaiting final approval',
    },
  ];

  const inbox = buildUnifiedApprovalInbox({
    leaveRequests: leaves,
    expenses,
    quotations: quotes,
    recurringExpenses: [],
    tasks,
    todayIso: '2026-12-19',
    discountApprovalThresholdPct: 10,
  });
  assert.equal(inbox.length, 4);
  assert.deepEqual(
    inbox.map((i) => i.kind).sort(),
    ['expense', 'leave', 'quote_discount', 'scope_review'],
  );
});

test('proofing notes parse timestamps, format durations, and sort chronologically', () => {
  assert.equal(parseTimestampToSeconds('00:14'), 14);
  assert.equal(parseTimestampToSeconds('02:05'), 125);
  assert.equal(parseTimestampToSeconds('01:01:01'), 3661);
  assert.equal(formatSecondsToTimestamp(14), '00:14');
  assert.equal(formatSecondsToTimestamp(3661), '01:01:01');

  const sorted = sortProofingNotes([
    {
      id: '2',
      taskId: 't1',
      taskTitle: 'Brand Reel',
      timestamp: '01:02',
      seconds: 62,
      author: 'Client',
      text: 'Swap music',
      resolved: false,
      createdAt: '2026-12-19T10:01:00Z',
    },
    {
      id: '1',
      taskId: 't1',
      taskTitle: 'Brand Reel',
      timestamp: '00:14',
      seconds: 14,
      author: 'Client',
      text: 'Brighten logo',
      resolved: false,
      createdAt: '2026-12-19T10:02:00Z',
    },
  ]);
  assert.equal(sorted[0].text, 'Brighten logo');
  const summary = buildProofingNotesSummary('Brand Reel', sorted);
  assert.match(summary, /\[00:14\] Brighten logo/);
});

test('call sheet WhatsApp summary includes venue, crew, shot list, and packing gear', () => {
  const txt = buildCallSheetSummaryText(
    {
      id: 'cs1',
      title: 'Monsoon Campaign Shoot',
      clientName: 'BrewCo',
      shootDate: '2026-12-22',
      callTime: '06:30',
      wrapTime: '17:00',
      venueName: 'Bandra Studio 4',
      mapsUrl: 'https://maps.google.com/?q=19.05,72.82',
      parkingNotes: 'Basement gate B',
      crew: [{ id: 'c1', name: 'Kabir', role: 'DOP', phone: '9876543210', callTime: '06:15' }],
      shotList: [{ id: 's1', label: 'Hero pour slow-mo', done: true }],
      packingList: [{ id: 'p1', label: 'FX3 + 35mm', done: false }],
      updatedAt: '2026-12-19T00:00:00Z',
    },
    'Desi Muchads',
  );
  assert.match(txt, /Monsoon Campaign Shoot/);
  assert.match(txt, /Kabir \(DOP\)/);
  assert.match(txt, /Hero pour slow-mo/);
  assert.match(txt, /FX3 \+ 35mm/);
});

test('task dependency cycle detection and timeline layout', () => {
  const deps = { edit: ['shoot'], color: ['edit'] };
  assert.equal(wouldCreateCycle(deps, 'shoot', 'color'), true);
  assert.equal(wouldCreateCycle(deps, 'color', 'shoot'), false);

  const tasks: DeliverableTask[] = [
    {
      id: 'shoot',
      ownerId: 'w1',
      clientId: 'c1',
      clientName: 'Brand X',
      campaignId: 'cmp1',
      title: 'Shoot',
      deliverableType: 'Video Asset',
      status: 'in_production',
      priority: 'high',
      assignee: 'Kabir',
      dueDate: '2026-12-22',
      estimatedHours: 8,
      assetUrl: '',
      notes: '',
    },
    {
      id: 'edit',
      ownerId: 'w1',
      clientId: 'c1',
      clientName: 'Brand X',
      campaignId: 'cmp1',
      title: 'Edit',
      deliverableType: 'Video Asset',
      status: 'briefing',
      priority: 'medium',
      assignee: 'Aman',
      dueDate: '2026-12-26',
      estimatedHours: 12,
      assetUrl: '',
      notes: '',
    },
  ];
  const layout = computeTimelineLayout(tasks, { edit: ['shoot'] }, '2026-12-19');
  assert.equal(layout.bars.length, 2);
  const editBar = layout.bars.find((b) => b.task.id === 'edit')!;
  assert.equal(editBar.blockedBy.length, 1);
  assert.equal(editBar.blockedBy[0].id, 'shoot');
});

test('GPS geofence calculation and daily rotating office QR token verification', () => {
  const distSame = metersBetweenCoords(19.076, 72.8777, 19.076, 72.8777);
  assert.equal(distSame, 0);
  const distShort = metersBetweenCoords(19.076, 72.8777, 19.077, 72.8777);
  assert.ok(distShort > 100 && distShort < 120);

  const check = checkOfficeGeofence(
    { lat: 19.077, lng: 72.8777 },
    { label: 'HQ', lat: 19.076, lng: 72.8777, radiusMeters: 250, qrSecret: 'S1' },
  );
  assert.equal(check.configured, true);
  assert.equal(check.withinRadius, true);

  const token = computeDailyOfficeQrToken('desi_muchads_hq', '2026-12-19', 'SEC');
  assert.equal(verifyDailyOfficeQrToken(token, 'desi_muchads_hq', '2026-12-19', 'SEC'), true);
  assert.equal(verifyDailyOfficeQrToken(token, 'desi_muchads_hq', '2026-12-20', 'SEC'), false);
});

test('freelancer summary, lifecycle checklists, vCard, share target, and offline queue', () => {
  const frlSummary = computeFreelancerSummary([
    {
      id: 'f1',
      name: 'Rohit',
      specialty: 'Video Editor',
      phone: '9876543210',
      email: '',
      rateLabel: '3k/reel',
      gstOrPan: '',
      upiId: 'rohit@upi',
      deliverablesOwed: '2 Reels',
      totalAgreed: 10000,
      totalPaid: 4000,
      status: 'active',
      notes: '',
    },
  ]);
  assert.equal(frlSummary.totalPending, 6000);

  const onb = createDefaultOnboardingChecklist('Meera', 'Editor', '2026-12-20');
  const off = createDefaultOffboardingChecklist('Vikram', 'Designer', '2026-12-31');
  assert.ok(onb.items.length >= 5);
  assert.ok(off.items.length >= 5);

  const vcf = buildVCardString({
    fullName: 'Dev Datt',
    roleTitle: 'Founder',
    agencyName: 'Desi Muchads',
    phone: '+91 98765 43210',
    email: 'ddatt280@gmail.com',
  });
  assert.match(vcf, /BEGIN:VCARD/);
  assert.match(vcf, /FN:Dev Datt/);
  assert.equal(sanitizeVcfFilename('Dev Datt!'), 'dev-datt.vcf');

  const shared = parseShareTargetParams(
    '?shared=1&share_title=Cafe+Lead&share_text=Call+%2B919876543210+budget+%E2%82%B925%2C000',
  );
  assert.ok(shared);
  assert.equal(shared?.extractedPhone, '+919876543210');
  assert.equal(shared?.extractedAmount, 25000);

  const q1 = enqueueOfflineAction([], {
    kind: 'expense',
    label: 'Uber shoot ride',
    payload: { amount: 450 },
  });
  assert.equal(q1.length, 1);
  assert.equal(removeOfflineAction(q1, q1[0].id).length, 0);
});

test('smart CSV parser maps expenses, freelancers, and studio gear lists', () => {
  const expCsv = 'Vendor,Amount,Category,Date,Client,Notes\n"Lens Rental, Inc",4500,Production,2026-12-18,Acme,FX3 kit';
  const parsed = parseCsvRows(expCsv);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0][0], 'Lens Rental, Inc');

  const expenses = mapCsvToExpenses(expCsv, 'owner1', '2026-12-19', []);
  assert.equal(expenses.length, 1);
  assert.equal(expenses[0].vendor, 'Lens Rental, Inc');
  assert.equal(expenses[0].amount, 4500);
  assert.equal(expenses[0].category, 'Production');

  const frlCsv = 'Name,Specialty,Phone,Total Agreed,Paid\nAnanya,Influencer,9811111111,15000,5000';
  const freelancers = mapCsvToFreelancers(frlCsv);
  assert.equal(freelancers.length, 1);
  assert.equal(freelancers[0].specialty, 'Influencer');
  assert.equal(freelancers[0].totalAgreed, 15000);

  const gearCsv = 'Item,Category,Serial,Assigned To,Status\nSony A7S III,Camera,SN-99,Kabir,On Shoot';
  const gear = mapCsvToGearItems(gearCsv);
  assert.equal(gear.length, 1);
  assert.equal(gear[0].status, 'on_shoot');
});

test('crew WhatsApp ping and call sheet task handoff build ready-to-send outputs', () => {
  assert.equal(normalizeCrewWhatsAppPhone('9876543210'), '919876543210');
  assert.equal(normalizeCrewWhatsAppPhone('+91 98765-43210'), '919876543210');

  const sheet = {
    id: 'cs9',
    title: 'Cafe Launch Reel',
    clientName: 'BrewCo',
    shootDate: '2026-12-28',
    callTime: '08:00',
    wrapTime: '16:00',
    venueName: 'Indiranagar Loft',
    mapsUrl: 'https://maps.google.com/?q=12.97,77.64',
    parkingNotes: 'Use rear lift',
    crew: [{ id: 'c1', name: 'Kabir', role: 'DOP', phone: '9876543210', callTime: '07:45' }],
    shotList: [
      { id: 's1', label: 'Hero pour shot', done: false },
      { id: 's2', label: 'Logo sign-off', done: true },
    ],
    packingList: [],
    updatedAt: '2026-12-24T00:00:00Z',
  };

  const ping = buildCrewWhatsAppPingText(sheet, sheet.crew[0], 'Desi Muchads');
  assert.ok(ping.includes('Kabir'));
  assert.ok(ping.includes('07:45'));
  assert.ok(ping.includes('Indiranagar Loft'));

  const task = buildCallSheetTaskHandoff({
    taskId: 'tk99',
    ownerId: 'w1',
    sheet,
    clients: [],
    assignee: 'Kabir',
  });
  assert.equal(task.deliverableType, 'Video Asset');
  assert.equal(task.assignee, 'Kabir');
  assert.equal(task.dueDate, '2026-12-28');
  assert.deepEqual(task.checklistLogs, ['0|Hero pour shot']);

  const shotTask = buildCallSheetTaskHandoff({
    taskId: 'tk100',
    ownerId: 'w1',
    sheet,
    clients: [],
    assignee: 'Riya',
    shotLabel: 'Hero pour shot',
  });
  assert.ok(shotTask.title.includes('Hero pour shot'));
  assert.equal(shotTask.checklistLogs, undefined);
});
