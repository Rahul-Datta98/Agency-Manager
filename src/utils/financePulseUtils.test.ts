import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  Client,
  EmployeeProfile,
  Expense,
  Invoice,
  RecurringExpense,
  TimeEntry,
} from '../types/erp';
import {
  buildClientProfitBreakdown,
  buildMonthlyCashflowPulse,
} from './financePulseUtils';
import { serializeInvoicePaymentLog } from './invoiceUtils';

describe('financePulseUtils', () => {
  it('computes real profit-per-client combining invoices, expenses, and labor hours', () => {
    const clients: Client[] = [
      {
        id: 'c1',
        ownerId: 'ws',
        name: 'Cafe Roast',
        industry: 'F&B',
        contactName: 'Ritu',
        contactEmail: 'ritu@cafe.test',
        status: 'active',
        monthlyRetainer: 50000,
        retainerHours: 40,
        health: 'healthy',
        billingCycle: 'monthly',
        accountManager: 'Priya',
        renewalDate: '2027-01-01',
        notes: '',
      },
    ];
    const invoices: Invoice[] = [
      {
        id: 'inv1',
        ownerId: 'ws',
        invoiceNumber: 'INV-101',
        clientId: 'c1',
        clientName: 'Cafe Roast',
        issueDate: '2026-12-01',
        dueDate: '2026-12-15',
        lineSummary: ['Monthly retainer'],
        retainerFee: 50000,
        projectFee: 0,
        taxRate: 0,
        mediaPassThrough: 0,
        totalAmount: 50000,
        status: 'sent',
        notes: '',
        paymentLogs: [
          serializeInvoicePaymentLog({
            amount: 20000,
            date: '2026-12-05',
            method: 'UPI',
            reference: 'utr1',
            recordedBy: 'Owner',
          }),
        ],
      },
    ];
    const expenses: Expense[] = [
      {
        id: 'e1',
        ownerId: 'ws',
        clientId: 'c1',
        clientName: 'Cafe Roast',
        vendor: 'Props Studio',
        category: 'Production',
        amount: 5000,
        date: '2026-12-10',
        billableToClient: false,
        status: 'approved',
        notes: '',
      },
    ];
    const timeEntries: TimeEntry[] = [
      {
        id: 't1',
        ownerId: 'ws',
        clientId: 'c1',
        clientName: 'Cafe Roast',
        memberId: 'tm1',
        memberName: 'Rohan',
        taskTitle: 'Reels Edit',
        date: '2026-12-08',
        hours: 10,
        billable: true,
        hourlyRate: 2000,
        costRate: 1000,
        notes: '',
      },
    ];

    const rows = buildClientProfitBreakdown({ clients, invoices, expenses, timeEntries });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].collectedRevenue, 20000);
    assert.equal(rows[0].pendingInvoiceDue, 30000);
    assert.equal(rows[0].laborCost, 10000);
    assert.equal(rows[0].directExpenses, 5000);
    assert.equal(rows[0].netProfit, 35000);
    assert.equal(rows[0].marginPct, 70);
    assert.equal(rows[0].health, 'healthy');
  });

  it('computes 3-month cashflow pulse including payroll, recurring bills, and pending dues', () => {
    const pulse = buildMonthlyCashflowPulse({
      clients: [
        {
          id: 'c1',
          ownerId: 'ws',
          name: 'Brand A',
          industry: 'D2C',
          contactName: 'A',
          contactEmail: 'a@b.com',
          status: 'active',
          monthlyRetainer: 100000,
          retainerHours: 40,
          health: 'healthy',
          billingCycle: 'monthly',
          accountManager: 'Owner',
          renewalDate: '2027-01-01',
          notes: '',
        },
      ],
      invoices: [
        {
          id: 'inv1',
          ownerId: 'ws',
          invoiceNumber: 'INV-1',
          clientId: 'c1',
          clientName: 'Brand A',
          issueDate: '2026-12-01',
          dueDate: '2026-12-10',
          lineSummary: ['Retainer'],
          retainerFee: 40000,
          projectFee: 0,
          taxRate: 0,
          mediaPassThrough: 0,
          totalAmount: 40000,
          status: 'overdue',
          notes: '',
        },
      ],
      recurringExpenses: [
        {
          id: 'r1',
          ownerId: 'ws',
          clientId: '',
          clientName: '',
          vendor: 'Canva Pro',
          category: 'MarTech SaaS',
          amount: 12000,
          frequency: 'yearly',
          dayOfMonth: 1,
          nextRunDate: '2027-01-01',
          lastPostedDate: '',
          billableToClient: false,
          autoApprove: true,
          status: 'active',
          notes: '',
        },
      ],
      employeeProfiles: [
        {
          id: 'ep1',
          ownerId: 'ws',
          employeeCode: 'DM-1',
          fullName: 'Priya',
          email: 'p@x.com',
          phone: '',
          designation: 'AM',
          department: 'Account Mgmt',
          joinDate: '2025-01-01',
          dateOfBirth: '',
          monthlySalary: 50000,
          address: '',
          govtIdRef: '',
          emergencyContact: '',
          status: 'active',
          pdfFileName: '',
          pdfSizeBytes: 0,
          pdfUploadedAt: '',
          pdfSummaryText: '',
          notes: '',
        },
      ],
      now: new Date(2026, 11, 19),
    });

    assert.equal(pulse.activeRetainerMrr, 100000);
    assert.equal(pulse.pendingInvoiceDues, 40000);
    assert.equal(pulse.monthlyPayroll, 50000);
    assert.equal(pulse.monthlyRecurringBills, 1000);
    assert.equal(pulse.projectedTotalInflow30d, 140000);
    assert.equal(pulse.projectedTotalOutflow30d, 51000);
    assert.equal(pulse.projectedNetCash30d, 89000);
    assert.equal(pulse.months.length, 3);
  });
});
