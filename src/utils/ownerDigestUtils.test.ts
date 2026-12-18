import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  AttendanceLog,
  FollowUpReminder,
  Invoice,
  LeadContact,
  RecurringExpense,
} from '../types/erp';
import {
  computeOwnerDailyDigest,
  formatOwnerDailyDigestText,
} from './ownerDigestUtils';

describe('ownerDigestUtils', () => {
  it('aggregates attendance, calls, visits, cash due, and hot leads', () => {
    const attendanceLogs: AttendanceLog[] = [
      {
        id: 'a1',
        ownerId: 'ws',
        userEmail: 'ravi@dm.in',
        userName: 'Ravi',
        date: '2026-12-18',
        timeIn: '09:30',
        timeOut: '',
        totalHours: 0,
        status: 'clocked_in',
        notes: '',
      },
      {
        id: 'a2',
        ownerId: 'ws',
        userEmail: 'neha@dm.in',
        userName: 'Neha',
        date: '2026-12-18',
        timeIn: '09:00',
        timeOut: '13:30',
        totalHours: 4.5,
        status: 'clocked_out',
        notes: '',
      },
    ];
    const reminders: FollowUpReminder[] = [
      {
        id: 'f1',
        ownerId: 'ws',
        leadId: '',
        clientId: '',
        businessName: 'Cafe',
        contactName: '',
        phone: '',
        followUpDate: '2026-12-18',
        followUpTime: '10:00',
        clientRemarks: '',
        nextAction: '',
        priority: 'normal',
        status: 'completed',
        visitStatus: 'visited_client',
        assignedTo: 'Ravi',
        createdBy: 'Ravi',
        notifyAdmin: true,
      },
      {
        id: 'f2',
        ownerId: 'ws',
        leadId: '',
        clientId: '',
        businessName: 'Gym',
        contactName: '',
        phone: '',
        followUpDate: '2026-12-17',
        followUpTime: '15:00',
        clientRemarks: '',
        nextAction: '',
        priority: 'urgent',
        status: 'upcoming',
        visitStatus: 'going_to_visit',
        assignedTo: 'Neha',
        createdBy: 'Neha',
        notifyAdmin: true,
      },
      {
        id: 'f3',
        ownerId: 'ws',
        leadId: '',
        clientId: '',
        businessName: 'Studio',
        contactName: '',
        phone: '',
        followUpDate: '2026-12-18',
        followUpTime: '16:00',
        clientRemarks: '',
        nextAction: '',
        priority: 'normal',
        status: 'upcoming',
        visitStatus: 'on_visit',
        assignedTo: 'Ravi',
        createdBy: 'Ravi',
        notifyAdmin: false,
      },
    ];
    const invoices: Invoice[] = [
      {
        id: 'i1',
        ownerId: 'ws',
        clientId: 'c1',
        clientName: 'Alpha',
        invoiceNumber: 'INV-1',
        issueDate: '2026-12-01',
        dueDate: '2026-12-10',
        status: 'overdue',
        retainerFee: 50000,
        projectFee: 0,
        mediaPassThrough: 0,
        taxRate: 18,
        totalAmount: 59000,
        lineSummary: [],
        notes: '',
      },
      {
        id: 'i2',
        ownerId: 'ws',
        clientId: 'c2',
        clientName: 'Beta',
        invoiceNumber: 'INV-2',
        issueDate: '2026-12-15',
        dueDate: '2026-12-30',
        status: 'sent',
        retainerFee: 20000,
        projectFee: 0,
        mediaPassThrough: 0,
        taxRate: 18,
        totalAmount: 23600,
        lineSummary: [],
        notes: '',
      },
    ];
    const recurringExpenses: RecurringExpense[] = [
      {
        id: 'rec1',
        ownerId: 'ws',
        clientId: '',
        clientName: '',
        vendor: 'Figma',
        category: 'MarTech SaaS',
        amount: 3500,
        frequency: 'monthly',
        dayOfMonth: 18,
        nextRunDate: '2026-12-18',
        lastPostedDate: '',
        billableToClient: false,
        autoApprove: true,
        status: 'active',
        notes: '',
      },
    ];
    const leadContacts: LeadContact[] = [
      {
        id: 'l1',
        ownerId: 'ws',
        businessName: 'Nova Foods',
        contactPerson: '',
        phone: '',
        email: '',
        area: '',
        category: '',
        source: 'Referral / Partner',
        generatedBy: 'Ravi',
        status: 'qualified',
        followUpDate: '2026-12-19',
        estimatedValue: 30000,
        website: '',
        notes: '',
      },
    ];

    const digest = computeOwnerDailyDigest({
      todayIso: '2026-12-18',
      attendanceLogs,
      reminders,
      leadContacts,
      invoices,
      recurringExpenses,
    });

    assert.equal(digest.clockedInCount, 1);
    assert.deepEqual(digest.clockedInNames, ['Ravi']);
    assert.equal(digest.totalHoursToday, 4.5);
    assert.equal(digest.callsCompletedToday, 1);
    assert.equal(digest.callsDueToday, 1);
    assert.equal(digest.callsOverdue, 1);
    assert.equal(digest.goingToVisitCount, 1);
    assert.equal(digest.onVisitCount, 1);
    assert.equal(digest.visitedCount, 1);
    assert.equal(digest.overdueInvoicesCount, 1);
    assert.equal(digest.overdueCashAmount, 59000);
    assert.equal(digest.pendingCashAmount, 23600);
    assert.equal(digest.dueRecurringCount, 1);
    assert.equal(digest.dueRecurringAmount, 3500);
    assert.equal(digest.hotLeadsCount, 1);

    const text = formatOwnerDailyDigestText(digest, 'Desi Muchads', 'INR');
    assert.match(text, /Desi Muchads — Daily Owner Briefing \(2026-12-18\)/);
    assert.match(text, /Ravi/);
    assert.match(text, /1 overdue/);
  });
});
