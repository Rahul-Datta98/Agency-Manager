import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMonthlyPayrollCsv,
  computeLeaveQuotasForEmployee,
  computeMonthlyPayrollSummary,
} from './hrPayroll';
import type {
  EmployeeProfile,
  LeaveRequest,
  SalesPerformanceRecord,
  TeamMember,
  TimeEntry,
} from '../types/erp';

test('computeLeaveQuotasForEmployee tracks approved, pending, remaining, and excess unpaid leave days', () => {
  const leaves: LeaveRequest[] = [
    {
      id: 'lv_1',
      ownerId: 'u1',
      memberId: 'emp_1',
      memberName: 'Priya Sharma',
      leaveType: 'Paid Time Off',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      days: 5,
      status: 'approved',
      notes: '',
    },
    {
      id: 'lv_2',
      ownerId: 'u1',
      memberId: 'emp_1',
      memberName: 'Priya Sharma',
      leaveType: 'Paid Time Off',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      days: 3,
      status: 'pending',
      notes: '',
    },
    {
      id: 'lv_3',
      ownerId: 'u1',
      memberId: 'emp_1',
      memberName: 'Priya Sharma',
      leaveType: 'Sick Leave',
      startDate: '2026-12-10',
      endDate: '2026-12-19',
      days: 10,
      status: 'approved',
      notes: '',
    },
  ];

  const summary = computeLeaveQuotasForEmployee({
    employeeId: 'emp_1',
    employeeName: 'Priya Sharma',
    leaveRequests: leaves,
  });

  const pto = summary.buckets.find((b) => b.leaveType === 'Paid Time Off')!;
  assert.equal(pto.annualAllowance, 18);
  assert.equal(pto.approvedDays, 5);
  assert.equal(pto.pendingDays, 3);
  assert.equal(pto.remainingDays, 13);
  assert.equal(pto.overQuotaDays, 0);

  const sick = summary.buckets.find((b) => b.leaveType === 'Sick Leave')!;
  assert.equal(sick.annualAllowance, 8);
  assert.equal(sick.approvedDays, 10);
  assert.equal(sick.remainingDays, 0);
  assert.equal(sick.overQuotaDays, 2);
  assert.equal(summary.excessUnpaidDays, 2);
});

test('computeMonthlyPayrollSummary combines base salary, billable hours, sales commission, bonus, and unpaid deductions', () => {
  const employees: EmployeeProfile[] = [
    {
      id: 'emp_1',
      ownerId: 'u1',
      employeeCode: 'DM-01',
      fullName: 'Priya Sharma',
      email: 'priya@desimuchads.in',
      phone: '',
      department: 'Paid Media',
      designation: 'Performance Lead',
      dateOfBirth: '',
      joinDate: '2025-01-15',
      address: '',
      emergencyContact: '',
      govtIdRef: '',
      monthlySalary: 44000,
      status: 'active',
      pdfFileName: '',
      pdfUploadedAt: '',
      pdfSizeBytes: 0,
      pdfSummaryText: '',
      notes: '',
    },
  ];
  const teamMembers: TeamMember[] = [
    {
      id: 'tm_2',
      ownerId: 'u1',
      name: 'Rohan Verma',
      role: 'Video Editor',
      department: 'Creative',
      weeklyCapacityHours: 40,
      hourlyCostRate: 250,
      billableRate: 900,
      targetUtilization: 80,
      status: 'active',
    },
  ];
  const timeEntries: TimeEntry[] = [
    {
      id: 'te_1',
      ownerId: 'u1',
      clientId: 'c1',
      clientName: 'Brand X',
      memberId: 'emp_1',
      memberName: 'Priya Sharma',
      taskTitle: 'Meta Ads Audit',
      date: '2026-12-03',
      hours: 12,
      billable: true,
      hourlyRate: 1500,
      costRate: 500,
      notes: '',
    },
  ];
  const leaves: LeaveRequest[] = [
    {
      id: 'lv_sick',
      ownerId: 'u1',
      memberId: 'emp_1',
      memberName: 'Priya Sharma',
      leaveType: 'Sick Leave',
      startDate: '2026-12-08',
      endDate: '2026-12-17',
      days: 10,
      status: 'approved',
      notes: '',
    },
  ];
  const salesPerformance: SalesPerformanceRecord[] = [
    {
      id: 'sp_1',
      ownerId: 'u1',
      employeeId: 'emp_1',
      employeeName: 'Priya Sharma',
      employeeCode: 'DM-01',
      department: 'Paid Media',
      leadsCollected: 25,
      leadsWorking: 8,
      leadsCompleted: 3,
      callsMade: 40,
      followUpsDone: 18,
      targetLeads: 30,
      periodLabel: '2026-12',
      updatedNote: '',
    },
  ];

  const payroll = computeMonthlyPayrollSummary({
    monthKey: '2026-12',
    employeeProfiles: employees,
    teamMembers,
    timeEntries,
    leaveRequests: leaves,
    salesPerformance,
    commissionPerWonLead: 2000,
    bonusByEmployeeKey: { emp_1: 5000 },
  });

  const priya = payroll.rows.find((r) => r.fullName === 'Priya Sharma')!;
  assert.equal(priya.baseSalary, 44000);
  assert.equal(priya.billableHours, 12);
  assert.equal(priya.excessUnpaidDays, 2);
  assert.equal(priya.leaveDeduction, 4000); // 44000 / 22 * 2
  assert.equal(priya.commissionAmount, 6000); // 3 * 2000
  assert.equal(priya.bonusAmount, 5000);
  assert.equal(priya.netPayout, 51000);

  const rohan = payroll.rows.find((r) => r.fullName === 'Rohan Verma')!;
  assert.equal(rohan.salarySource, 'capacity_rate');
  assert.equal(rohan.baseSalary, Math.round(250 * 40 * 4.33));

  const csv = buildMonthlyPayrollCsv(payroll, 'INR');
  assert.equal(csv.includes('Priya Sharma'), true);
  assert.equal(csv.includes('51000'), true);
});
