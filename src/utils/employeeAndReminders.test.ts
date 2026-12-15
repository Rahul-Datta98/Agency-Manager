import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSalesPerformanceLeaderboard,
  computeSnoozedFollowUp,
  evaluateFollowUpReminders,
  extractPdfTextPreviewAndHints,
  filterVisibleEmployeeProfiles,
  formatDisplayTime12h,
  validateDueDateTime,
  validateEmployeePdfUpload,
} from './employeeAndReminders';
import type {
  EmployeeProfile,
  FollowUpReminder,
  LeadContact,
  SalesPerformanceRecord,
} from '../types/erp';

describe('validateEmployeePdfUpload', () => {
  it('accepts valid PDF files under 650 KB', () => {
    const res = validateEmployeePdfUpload('rohan_kyc.pdf', 'application/pdf', 120_000);
    assert.equal(res.valid, true);
  });

  it('rejects non-PDF files', () => {
    const res = validateEmployeePdfUpload('photo.png', 'image/png', 50_000);
    assert.equal(res.valid, false);
    assert.match(res.error ?? '', /PDF/i);
  });

  it('rejects oversized PDFs above Firestore safe threshold', () => {
    const res = validateEmployeePdfUpload('huge.pdf', 'application/pdf', 900_000);
    assert.equal(res.valid, false);
    assert.match(res.error ?? '', /max 650 KB/i);
  });
});

describe('extractPdfTextPreviewAndHints', () => {
  it('extracts readable text, email, phone, and name from a simple PDF stream', () => {
    const fakePdf = `%PDF-1.4
1 0 obj << /Type /Catalog >> endobj
BT /F1 12 Tf
(Employee Name: Aarav Sharma) Tj
(Email: aarav.sharma@desimuchads.com) Tj
(Phone: +91 98765 43210) Tj
(Role: Senior Sales Executive) Tj
ET
%%EOF`;
    const bytes = new TextEncoder().encode(fakePdf);
    const result = extractPdfTextPreviewAndHints(bytes);
    assert.equal(result.detectedEmail, 'aarav.sharma@desimuchads.com');
    assert.equal(result.detectedPhone, '+91 98765 43210');
    assert.equal(result.detectedName, 'Aarav Sharma');
    assert.ok(result.summaryText.includes('Senior Sales Executive'));
  });
});

describe('filterVisibleEmployeeProfiles (Strict PII Isolation)', () => {
  const sampleProfiles: EmployeeProfile[] = [
    {
      id: 'emp_1',
      ownerId: 'ws_1',
      employeeCode: 'DM-001',
      fullName: 'Aarav Sharma',
      email: 'aarav@desimuchads.com',
      phone: '+91 98765 11111',
      department: 'Account Mgmt',
      designation: 'Sales Lead',
      dateOfBirth: '1996-04-12',
      joinDate: '2025-01-10',
      address: 'Indiranagar, Bengaluru',
      emergencyContact: 'Priya +91 98765 00000',
      govtIdRef: 'PAN-XXXX1234',
      monthlySalary: 65000,
      status: 'active',
      pdfFileName: 'aarav.pdf',
      pdfUploadedAt: '2026-12-01',
      pdfSizeBytes: 42000,
      pdfSummaryText: '',
      notes: '',
    },
    {
      id: 'emp_2',
      ownerId: 'ws_1',
      employeeCode: 'DM-002',
      fullName: 'Neha Verma',
      email: 'neha@desimuchads.com',
      phone: '+91 98765 22222',
      department: 'Creative',
      designation: 'Growth Strategist',
      dateOfBirth: '1998-09-21',
      joinDate: '2025-03-15',
      address: 'Bandra, Mumbai',
      emergencyContact: 'Raj +91 98765 33333',
      govtIdRef: 'PAN-XXXX5678',
      monthlySalary: 58000,
      status: 'active',
      pdfFileName: '',
      pdfUploadedAt: '',
      pdfSizeBytes: 0,
      pdfSummaryText: '',
      notes: '',
    },
  ];

  it('returns all profiles for Admin/Owner', () => {
    const visible = filterVisibleEmployeeProfiles(sampleProfiles, 'admin@desimuchads.com', true);
    assert.equal(visible.length, 2);
  });

  it('returns ONLY matching profile for a non-admin employee (case-insensitive)', () => {
    const visible = filterVisibleEmployeeProfiles(sampleProfiles, 'NEHA@desimuchads.com', false);
    assert.equal(visible.length, 1);
    assert.equal(visible[0].id, 'emp_2');
  });

  it('returns empty list for non-admin with unknown email', () => {
    const visible = filterVisibleEmployeeProfiles(sampleProfiles, 'stranger@example.com', false);
    assert.equal(visible.length, 0);
  });
});

describe('buildSalesPerformanceLeaderboard', () => {
  it('merges Admin performance updates and live Lead Datasheet rows into ranked non-PII competition', () => {
    const perf: SalesPerformanceRecord[] = [
      {
        id: 'sp_1',
        ownerId: 'ws_1',
        employeeId: 'emp_1',
        employeeName: 'Aarav Sharma',
        employeeCode: 'DM-001',
        department: 'Account Mgmt',
        leadsCollected: 20,
        leadsWorking: 8,
        leadsCompleted: 5,
        callsMade: 44,
        followUpsDone: 16,
        targetLeads: 25,
        periodLabel: 'Dec 2026',
        updatedNote: 'Strong closer',
      },
      {
        id: 'sp_2',
        ownerId: 'ws_1',
        employeeId: 'emp_2',
        employeeName: 'Neha Verma',
        employeeCode: 'DM-002',
        department: 'Strategy',
        leadsCollected: 18,
        leadsWorking: 6,
        leadsCompleted: 9,
        callsMade: 38,
        followUpsDone: 14,
        targetLeads: 20,
        periodLabel: 'Dec 2026',
        updatedNote: 'Top conversion rate',
      },
    ];

    const leads: LeadContact[] = [
      {
        id: 'lc_1',
        ownerId: 'ws_1',
        businessName: 'Cafe Mocha',
        contactPerson: 'Sam',
        phone: '+91 90000 11111',
        email: '',
        area: 'Delhi',
        category: 'Cafe',
        source: 'Cold Call',
        generatedBy: 'Kabir',
        status: 'new',
        followUpDate: '',
        estimatedValue: 30000,
        website: '',
        notes: '',
      },
      {
        id: 'lc_2',
        ownerId: 'ws_1',
        businessName: 'Gym Pulse',
        contactPerson: 'Vikram',
        phone: '+91 90000 22222',
        email: '',
        area: 'Delhi',
        category: 'Gym',
        source: 'Cold Call',
        generatedBy: 'Kabir',
        status: 'converted',
        followUpDate: '',
        estimatedValue: 45000,
        website: '',
        notes: '',
      },
    ];

    const lb = buildSalesPerformanceLeaderboard(perf, leads);
    assert.equal(lb.rows.length, 3);
    // Neha has 9 completed -> Rank #1
    assert.equal(lb.rows[0].employeeName, 'Neha Verma');
    assert.equal(lb.rows[0].rank, 1);
    assert.equal(lb.rows[0].completionRatePct, 50);
    // Aarav has 5 completed -> Rank #2
    assert.equal(lb.rows[1].employeeName, 'Aarav Sharma');
    assert.equal(lb.rows[1].rank, 2);
    // Kabir from Live Datasheet -> Rank #3 (2 collected, 1 working, 1 completed)
    assert.equal(lb.rows[2].employeeName, 'Kabir');
    assert.equal(lb.rows[2].leadsCollected, 2);
    assert.equal(lb.rows[2].leadsWorking, 1);
    assert.equal(lb.rows[2].leadsCompleted, 1);
    assert.equal(lb.totalCollected, 40);
    assert.equal(lb.totalCompleted, 15);
  });
});

describe('evaluateFollowUpReminders & computeSnoozedFollowUp', () => {
  const reminders: FollowUpReminder[] = [
    {
      id: 'rem_1',
      ownerId: 'ws_1',
      leadId: 'lc_1',
      clientId: '',
      businessName: 'Chai Craft',
      contactName: 'Ritu',
      phone: '+91 98111 22334',
      followUpDate: '2026-12-15',
      followUpTime: '09:30',
      clientRemarks: 'Client asked for Instagram reel package pricing after 10 AM',
      nextAction: 'Send revised quote and call',
      priority: 'urgent',
      status: 'upcoming',
      assignedTo: 'Aarav',
      createdBy: 'Aarav',
      notifyAdmin: true,
    },
    {
      id: 'rem_2',
      ownerId: 'ws_1',
      leadId: 'lc_2',
      clientId: '',
      businessName: 'Urban Salon',
      contactName: 'Meera',
      phone: '+91 98222 33445',
      followUpDate: '2026-12-15',
      followUpTime: '10:20',
      clientRemarks: 'Wants to discuss Diwali shoot budget',
      nextAction: 'Call back',
      priority: 'normal',
      status: 'upcoming',
      assignedTo: 'Neha',
      createdBy: 'Neha',
      notifyAdmin: true,
    },
    {
      id: 'rem_3',
      ownerId: 'ws_1',
      leadId: '',
      clientId: 'cli_1',
      businessName: 'Done Brand',
      contactName: 'Ajay',
      phone: '+91 98333 44556',
      followUpDate: '2026-12-14',
      followUpTime: '11:00',
      clientRemarks: 'Signed agreement',
      nextAction: 'Onboard',
      priority: 'low',
      status: 'completed',
      assignedTo: 'Aarav',
      createdBy: 'Aarav',
      notifyAdmin: true,
    },
  ];

  it('classifies overdue, due_now (<=30 min), and completed reminders accurately', () => {
    const res = evaluateFollowUpReminders(reminders, '2026-12-15', '10:00');
    assert.equal(res.overdueCount, 1);
    assert.equal(res.dueNowCount, 1);
    assert.equal(res.adminAlertCount, 2);
    assert.equal(res.items[0].reminder.id, 'rem_1');
    assert.equal(res.items[0].urgency, 'overdue');
    assert.equal(res.items[1].reminder.id, 'rem_2');
    assert.equal(res.items[1].urgency, 'due_now');
    assert.equal(res.items[2].urgency, 'completed');
  });

  it('computes 15m, 30m, 1h, 2h, today_4pm, and tomorrow_11am reschedule targets cleanly', () => {
    const base = new Date(2026, 11, 15, 14, 15, 0);
    const plus15m = computeSnoozedFollowUp('15m', base);
    assert.equal(plus15m.followUpDate, '2026-12-15');
    assert.equal(plus15m.followUpTime, '14:30');

    const plus30m = computeSnoozedFollowUp('30m', base);
    assert.equal(plus30m.followUpDate, '2026-12-15');
    assert.equal(plus30m.followUpTime, '14:45');

    const plus1h = computeSnoozedFollowUp('1h', base);
    assert.equal(plus1h.followUpDate, '2026-12-15');
    assert.equal(plus1h.followUpTime, '15:15');

    const plus2h = computeSnoozedFollowUp('2h', base);
    assert.equal(plus2h.followUpDate, '2026-12-15');
    assert.equal(plus2h.followUpTime, '16:15');

    const today4 = computeSnoozedFollowUp('today_4pm', base);
    assert.equal(today4.followUpDate, '2026-12-15');
    assert.equal(today4.followUpTime, '16:00');

    // After 4 PM, today_4pm rolls over to tomorrow 4:00 PM
    const eveningBase = new Date(2026, 11, 15, 17, 10, 0);
    const next4 = computeSnoozedFollowUp('today_4pm', eveningBase);
    assert.equal(next4.followUpDate, '2026-12-16');
    assert.equal(next4.followUpTime, '16:00');

    const tomorrow = computeSnoozedFollowUp('tomorrow_11am', base);
    assert.equal(tomorrow.followUpDate, '2026-12-16');
    assert.equal(tomorrow.followUpTime, '11:00');
  });

  it('validates due date/time strictly and formats 12-hour display labels', () => {
    assert.deepEqual(validateDueDateTime('2026-12-15', '9:05'), {
      valid: true,
      normalizedDate: '2026-12-15',
      normalizedTime: '09:05',
    });
    assert.equal(validateDueDateTime('', '11:00').valid, false);
    assert.equal(validateDueDateTime('2026-02-31', '11:00').valid, false);
    assert.equal(validateDueDateTime('2026-12-15', '25:99').valid, false);

    assert.equal(formatDisplayTime12h('00:05'), '12:05 AM');
    assert.equal(formatDisplayTime12h('09:30'), '9:30 AM');
    assert.equal(formatDisplayTime12h('12:00'), '12:00 PM');
    assert.equal(formatDisplayTime12h('16:45'), '4:45 PM');
  });
});
