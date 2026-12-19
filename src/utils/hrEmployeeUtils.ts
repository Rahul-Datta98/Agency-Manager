import type { AttendanceLog, EmployeeProfile, LeaveRequest, TeamMember } from '../types/erp';
import { computeLeaveQuotasForEmployee } from './hrPayroll';

export interface MatchedEmployeeIdentity {
  memberId: string;
  memberName: string;
  source: 'employee_profile' | 'team_member' | 'none';
  matchedProfile: EmployeeProfile | null;
  matchedTeamMember: TeamMember | null;
}

export interface HrPolicyHighlight {
  id: string;
  title: string;
  badge: string;
  detail: string;
}

export const HR_POLICY_HIGHLIGHTS: readonly HrPolicyHighlight[] = [
  {
    id: 'pto',
    title: 'Annual Leave Allowance',
    badge: '18d PTO · 8d Sick',
    detail: '18 Paid Time Off, 8 Sick Leave, 24 Remote Work, and 5 Training days per calendar year.',
  },
  {
    id: 'approval',
    title: 'Owner & Admin Approval',
    badge: 'Pending → Reviewed',
    detail: 'All employee leave requests enter as Pending and are approved or declined by Admin/Owners.',
  },
  {
    id: 'attendance',
    title: 'Simple Time In / Out',
    badge: 'Daily Check-In',
    detail: 'Clock in when starting work and clock out when wrapping up. Monthly hours roll into HR.',
  },
  {
    id: 'coverage',
    title: 'Handover Notice',
    badge: 'Add Coverage Note',
    detail: 'Mention who covers active leads or shoots when requesting time off so work stays smooth.',
  },
] as const;

export interface AgencyHoliday {
  date: string; // YYYY-MM-DD
  name: string;
  type: 'National' | 'Festival' | 'Optional';
}

export const AGENCY_HOLIDAYS: readonly AgencyHoliday[] = [
  { date: '2026-01-26', name: 'Republic Day', type: 'National' },
  { date: '2026-03-04', name: 'Holi', type: 'Festival' },
  { date: '2026-08-15', name: 'Independence Day', type: 'National' },
  { date: '2026-10-02', name: 'Gandhi Jayanti', type: 'National' },
  { date: '2026-10-20', name: 'Dussehra', type: 'Festival' },
  { date: '2026-11-08', name: 'Diwali', type: 'Festival' },
  { date: '2026-12-25', name: 'Christmas Day', type: 'Festival' },
  { date: '2027-01-01', name: "New Year's Day", type: 'Optional' },
  { date: '2027-01-26', name: 'Republic Day', type: 'National' },
] as const;

/**
 * Calculates inclusive calendar days between two YYYY-MM-DD dates.
 * Returns at least 0.5 days and caps at 90 days to match Firestore rules.
 */
export function calculateInclusiveLeaveDays(startDate: string, endDate: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return 1;
  }
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  if (endMs < startMs) return 1;
  const diffDays = Math.round((endMs - startMs) / 86_400_000) + 1;
  return Math.max(0.5, Math.min(90, diffDays));
}

/**
 * Matches the logged-in employee to their teamMembers or employeeProfiles record
 * so self-service leave requests satisfy Firestore workspace membership checks.
 */
export function findEmployeeMatchingMember(input: {
  viewerEmail?: string | null;
  viewerName?: string | null;
  teamMembers: TeamMember[];
  employeeProfiles: EmployeeProfile[];
}): MatchedEmployeeIdentity {
  const email = (input.viewerEmail ?? '').trim().toLowerCase();
  const name = (input.viewerName ?? '').trim().toLowerCase();

  const matchedProfile =
    (email
      ? input.employeeProfiles.find((ep) => ep.email.trim().toLowerCase() === email)
      : undefined) ??
    (name
      ? input.employeeProfiles.find((ep) => ep.fullName.trim().toLowerCase() === name)
      : undefined) ??
    null;

  const matchedTeamMember =
    (name
      ? input.teamMembers.find((tm) => tm.name.trim().toLowerCase() === name)
      : undefined) ??
    (matchedProfile
      ? input.teamMembers.find(
          (tm) => tm.name.trim().toLowerCase() === matchedProfile.fullName.trim().toLowerCase(),
        )
      : undefined) ??
    null;

  // Prefer teamMembers ID for full backward compatibility with older rules & payroll linking,
  // falling back to employeeProfiles ID if no teamMembers row exists yet.
  if (matchedTeamMember) {
    return {
      memberId: matchedTeamMember.id,
      memberName: matchedTeamMember.name,
      source: 'team_member',
      matchedProfile,
      matchedTeamMember,
    };
  }
  if (matchedProfile) {
    return {
      memberId: matchedProfile.id,
      memberName: matchedProfile.fullName,
      source: 'employee_profile',
      matchedProfile,
      matchedTeamMember: null,
    };
  }
  return {
    memberId: '',
    memberName: (input.viewerName ?? '').trim() || (input.viewerEmail ?? '').trim() || 'Employee',
    source: 'none',
    matchedProfile: null,
    matchedTeamMember: null,
  };
}

/**
 * Filters leave requests belonging to a specific employee by memberId or name.
 */
export function filterLeaveRequestsForEmployee(
  leaveRequests: LeaveRequest[],
  opts: {
    memberIds: (string | undefined | null)[];
    memberNames: (string | undefined | null)[];
  },
): LeaveRequest[] {
  const idSet = new Set(opts.memberIds.filter((v): v is string => Boolean(v && v.trim())));
  const nameSet = new Set(
    opts.memberNames
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((n) => n.trim().toLowerCase()),
  );
  return leaveRequests.filter(
    (lv) => idSet.has(lv.memberId) || nameSet.has(lv.memberName.trim().toLowerCase()),
  );
}

export interface EmployeeAttendanceMonthSummary {
  monthYm: string;
  daysWorked: number;
  totalHours: number;
  avgShiftHours: number;
  activeShiftOpen: boolean;
}

export function buildEmployeeAttendanceMonthSummary(
  logs: AttendanceLog[],
  viewerEmail: string | null | undefined,
  monthYm: string,
): EmployeeAttendanceMonthSummary {
  const email = (viewerEmail ?? '').trim().toLowerCase();
  const mine = logs.filter((l) => {
    const inMonth = (l.date || '').startsWith(monthYm);
    if (!inMonth) return false;
    return email ? l.userEmail.trim().toLowerCase() === email : true;
  });
  const uniqueDays = new Set(mine.map((l) => l.date));
  const totalHours =
    Math.round(mine.reduce((sum, l) => sum + (Number(l.totalHours) || 0), 0) * 100) / 100;
  const completedCount = mine.filter((l) => l.status === 'clocked_out').length;
  const avgShiftHours =
    completedCount > 0 ? Math.round((totalHours / completedCount) * 100) / 100 : 0;
  return {
    monthYm,
    daysWorked: uniqueDays.size,
    totalHours,
    avgShiftHours,
    activeShiftOpen: mine.some((l) => l.status === 'clocked_in'),
  };
}

export interface EmployeePayslipEstimate {
  monthlySalary: number;
  unpaidLeaveDays: number;
  leaveDeduction: number;
  estimatedNetPay: number;
  approvedLeaveDays: number;
  pendingLeaveDays: number;
}

export function buildEmployeePayslipEstimate(input: {
  monthlySalary: number;
  employeeId?: string;
  employeeName: string;
  leaveRequests: LeaveRequest[];
}): EmployeePayslipEstimate {
  const base = Math.max(0, Number(input.monthlySalary) || 0);
  const quotas = computeLeaveQuotasForEmployee({
    employeeId: input.employeeId,
    employeeName: input.employeeName,
    leaveRequests: input.leaveRequests,
  });
  const unpaidLeaveDays = quotas.excessUnpaidDays;
  const dailyRate = base > 0 ? base / 30 : 0;
  const leaveDeduction = Math.round(unpaidLeaveDays * dailyRate);
  const estimatedNetPay = Math.max(0, Math.round(base - leaveDeduction));
  return {
    monthlySalary: base,
    unpaidLeaveDays,
    leaveDeduction,
    estimatedNetPay,
    approvedLeaveDays: quotas.totalApprovedDays,
    pendingLeaveDays: quotas.totalPendingDays,
  };
}
