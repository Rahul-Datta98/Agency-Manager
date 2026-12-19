import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AttendanceLog, EmployeeProfile, LeaveRequest, TeamMember } from '../types/erp';
import {
  AGENCY_HOLIDAYS,
  buildEmployeeAttendanceMonthSummary,
  buildEmployeePayslipEstimate,
  calculateInclusiveLeaveDays,
  filterLeaveRequestsForEmployee,
  findEmployeeMatchingMember,
  HR_POLICY_HIGHLIGHTS,
} from './hrEmployeeUtils';

const sampleMembers: TeamMember[] = [
  {
    id: 'tm_1',
    ownerId: 'ws',
    name: 'Priya Sharma',
    role: 'Account Manager',
    department: 'Account Mgmt',
    weeklyCapacityHours: 40,
    hourlyCostRate: 500,
    billableRate: 1500,
    targetUtilization: 80,
    status: 'active',
  },
];

const sampleProfiles: EmployeeProfile[] = [
  {
    id: 'emp_1',
    ownerId: 'ws',
    employeeCode: 'DM-E01',
    fullName: 'Priya Sharma',
    email: 'priya@desimuchads.in',
    phone: '9876543210',
    designation: 'Account Manager',
    department: 'Account Mgmt',
    joinDate: '2025-01-10',
    dateOfBirth: '1996-05-12',
    monthlySalary: 60000,
    address: 'Mumbai',
    govtIdRef: '',
    emergencyContact: '',
    status: 'active',
    pdfFileName: '',
    pdfSizeBytes: 0,
    pdfUploadedAt: '',
    pdfSummaryText: '',
    notes: '',
  },
  {
    id: 'emp_2',
    ownerId: 'ws',
    employeeCode: 'DM-E02',
    fullName: 'Rohan Verma',
    email: 'rohan@desimuchads.in',
    phone: '9876500000',
    designation: 'Video Editor',
    department: 'Creative',
    joinDate: '2025-03-01',
    dateOfBirth: '1998-08-20',
    monthlySalary: 45000,
    address: 'Delhi',
    govtIdRef: '',
    emergencyContact: '',
    status: 'active',
    pdfFileName: '',
    pdfSizeBytes: 0,
    pdfUploadedAt: '',
    pdfSummaryText: '',
    notes: '',
  },
];

describe('hrEmployeeUtils', () => {
  it('exposes HR policy highlights and calculates inclusive leave days safely', () => {
    assert.ok(HR_POLICY_HIGHLIGHTS.length >= 4);
    assert.ok(AGENCY_HOLIDAYS.length >= 6);
    assert.ok(AGENCY_HOLIDAYS.every((h) => /^\d{4}-\d{2}-\d{2}$/.test(h.date) && h.name.length > 0));
    assert.equal(calculateInclusiveLeaveDays('2026-12-20', '2026-12-20'), 1);
    assert.equal(calculateInclusiveLeaveDays('2026-12-20', '2026-12-22'), 3);
    assert.equal(calculateInclusiveLeaveDays('2026-12-25', '2026-12-20'), 1);
    assert.equal(calculateInclusiveLeaveDays('bad', '2026-12-20'), 1);
    assert.equal(calculateInclusiveLeaveDays('2026-01-01', '2026-12-31'), 90);
  });

  it('matches employees to teamMembers first, then falls back to employeeProfiles', () => {
    const matchedTm = findEmployeeMatchingMember({
      viewerEmail: 'priya@desimuchads.in',
      viewerName: 'Priya Sharma',
      teamMembers: sampleMembers,
      employeeProfiles: sampleProfiles,
    });
    assert.equal(matchedTm.source, 'team_member');
    assert.equal(matchedTm.memberId, 'tm_1');
    assert.equal(matchedTm.matchedProfile?.id, 'emp_1');

    const matchedEmp = findEmployeeMatchingMember({
      viewerEmail: 'rohan@desimuchads.in',
      viewerName: 'Rohan V',
      teamMembers: sampleMembers,
      employeeProfiles: sampleProfiles,
    });
    assert.equal(matchedEmp.source, 'employee_profile');
    assert.equal(matchedEmp.memberId, 'emp_2');
    assert.equal(matchedEmp.memberName, 'Rohan Verma');
  });

  it('filters leave history strictly to the matched employee', () => {
    const leaves: LeaveRequest[] = [
      {
        id: 'lv_1',
        ownerId: 'ws',
        memberId: 'tm_1',
        memberName: 'Priya Sharma',
        leaveType: 'Paid Time Off',
        startDate: '2026-12-22',
        endDate: '2026-12-24',
        days: 3,
        status: 'pending',
        notes: '',
      },
      {
        id: 'lv_2',
        ownerId: 'ws',
        memberId: 'emp_2',
        memberName: 'Rohan Verma',
        leaveType: 'Sick Leave',
        startDate: '2026-12-10',
        endDate: '2026-12-11',
        days: 2,
        status: 'approved',
        notes: '',
      },
    ];
    const priyaLeaves = filterLeaveRequestsForEmployee(leaves, {
      memberIds: ['tm_1', 'emp_1'],
      memberNames: ['Priya Sharma'],
    });
    assert.equal(priyaLeaves.length, 1);
    assert.equal(priyaLeaves[0].id, 'lv_1');
  });

  it('summarizes monthly attendance hours and detects open shifts', () => {
    const logs: AttendanceLog[] = [
      {
        id: 'a1',
        ownerId: 'ws',
        userEmail: 'priya@desimuchads.in',
        userName: 'Priya Sharma',
        date: '2026-12-01',
        timeIn: '09:30',
        timeOut: '18:30',
        totalHours: 9,
        status: 'clocked_out',
        notes: '',
      },
      {
        id: 'a2',
        ownerId: 'ws',
        userEmail: 'priya@desimuchads.in',
        userName: 'Priya Sharma',
        date: '2026-12-02',
        timeIn: '10:00',
        timeOut: '',
        totalHours: 0,
        status: 'clocked_in',
        notes: '',
      },
      {
        id: 'a3',
        ownerId: 'ws',
        userEmail: 'other@desimuchads.in',
        userName: 'Other',
        date: '2026-12-02',
        timeIn: '09:00',
        timeOut: '17:00',
        totalHours: 8,
        status: 'clocked_out',
        notes: '',
      },
    ];
    const summary = buildEmployeeAttendanceMonthSummary(logs, 'priya@desimuchads.in', '2026-12');
    assert.equal(summary.daysWorked, 2);
    assert.equal(summary.totalHours, 9);
    assert.equal(summary.avgShiftHours, 9);
    assert.equal(summary.activeShiftOpen, true);
  });

  it('computes employee payslip estimate with over-quota unpaid leave deductions', () => {
    const leaves: LeaveRequest[] = [
      {
        id: 'lv_over',
        ownerId: 'ws',
        memberId: 'emp_1',
        memberName: 'Priya Sharma',
        leaveType: 'Sick Leave',
        startDate: '2026-11-01',
        endDate: '2026-11-10',
        days: 10, // 8d annual sick quota -> 2d unpaid
        status: 'approved',
        notes: '',
      },
    ];
    const est = buildEmployeePayslipEstimate({
      monthlySalary: 60000,
      employeeId: 'emp_1',
      employeeName: 'Priya Sharma',
      leaveRequests: leaves,
    });
    assert.equal(est.unpaidLeaveDays, 2);
    assert.equal(est.leaveDeduction, 4000);
    assert.equal(est.estimatedNetPay, 56000);
  });
});
