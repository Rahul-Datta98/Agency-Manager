import type {
  CurrencyCode,
  EmployeeProfile,
  LeaveRequest,
  LeaveType,
  SalesPerformanceRecord,
  TeamMember,
  TimeEntry,
} from '../types/erp';
import { LEAVE_TYPES } from '../types/erp';
import { toCsv } from './erpCalculations';

export const ANNUAL_LEAVE_QUOTAS: Record<LeaveType, number> = {
  'Paid Time Off': 18,
  'Sick Leave': 8,
  'Remote Work': 24,
  'Conference / Training': 5,
};

export interface LeaveQuotaBucket {
  leaveType: LeaveType;
  annualAllowance: number;
  approvedDays: number;
  pendingDays: number;
  remainingDays: number;
  overQuotaDays: number;
}

export interface EmployeeLeaveQuotaSummary {
  employeeKey: string;
  employeeName: string;
  buckets: LeaveQuotaBucket[];
  totalAnnualAllowance: number;
  totalApprovedDays: number;
  totalPendingDays: number;
  totalRemainingDays: number;
  excessUnpaidDays: number;
}

export interface MonthlyPayrollRow {
  employeeKey: string;
  fullName: string;
  email: string;
  department: string;
  designation: string;
  baseSalary: number;
  salarySource: 'profile' | 'capacity_rate' | 'unset';
  loggedHours: number;
  billableHours: number;
  approvedLeaveDays: number;
  excessUnpaidDays: number;
  leaveDeduction: number;
  leadsCompleted: number;
  commissionAmount: number;
  bonusAmount: number;
  netPayout: number;
}

export interface MonthlyPayrollSummary {
  monthKey: string;
  commissionPerWonLead: number;
  rows: MonthlyPayrollRow[];
  totalBasePayroll: number;
  totalCommissions: number;
  totalBonuses: number;
  totalDeductions: number;
  totalNetPayout: number;
}

function norm(val: unknown): string {
  return String(val ?? '')
    .trim()
    .toLowerCase();
}

export function computeLeaveQuotasForEmployee(params: {
  employeeId?: string;
  employeeName: string;
  leaveRequests: LeaveRequest[];
  quotas?: Partial<Record<LeaveType, number>>;
}): EmployeeLeaveQuotaSummary {
  const idLower = norm(params.employeeId);
  const nameLower = norm(params.employeeName);
  const quotas = { ...ANNUAL_LEAVE_QUOTAS, ...(params.quotas || {}) };

  const matchingLeaves = params.leaveRequests.filter((lv) => {
    const lvId = norm(lv.memberId);
    const lvName = norm(lv.memberName);
    if (idLower && lvId && lvId === idLower) return true;
    if (nameLower && lvName && lvName === nameLower) return true;
    return false;
  });

  const buckets: LeaveQuotaBucket[] = LEAVE_TYPES.map((leaveType) => {
    const annualAllowance = Math.max(0, quotas[leaveType] ?? 0);
    let approvedDays = 0;
    let pendingDays = 0;

    for (const lv of matchingLeaves) {
      if (lv.leaveType !== leaveType) continue;
      const days = Number.isFinite(lv.days) && lv.days > 0 ? lv.days : 0;
      if (lv.status === 'approved') approvedDays += days;
      else if (lv.status === 'pending') pendingDays += days;
    }

    const remainingDays = Math.max(0, annualAllowance - approvedDays);
    const overQuotaDays = Math.max(0, approvedDays - annualAllowance);

    return {
      leaveType,
      annualAllowance,
      approvedDays: Math.round(approvedDays * 10) / 10,
      pendingDays: Math.round(pendingDays * 10) / 10,
      remainingDays: Math.round(remainingDays * 10) / 10,
      overQuotaDays: Math.round(overQuotaDays * 10) / 10,
    };
  });

  const totalAnnualAllowance = buckets.reduce((sum, b) => sum + b.annualAllowance, 0);
  const totalApprovedDays = buckets.reduce((sum, b) => sum + b.approvedDays, 0);
  const totalPendingDays = buckets.reduce((sum, b) => sum + b.pendingDays, 0);
  const totalRemainingDays = buckets.reduce((sum, b) => sum + b.remainingDays, 0);
  const excessUnpaidDays = buckets.reduce((sum, b) => sum + b.overQuotaDays, 0);

  return {
    employeeKey: params.employeeId || params.employeeName,
    employeeName: params.employeeName,
    buckets,
    totalAnnualAllowance,
    totalApprovedDays,
    totalPendingDays,
    totalRemainingDays,
    excessUnpaidDays,
  };
}

export function computeMonthlyPayrollSummary(params: {
  monthKey: string; // YYYY-MM
  employeeProfiles: EmployeeProfile[];
  teamMembers: TeamMember[];
  timeEntries: TimeEntry[];
  leaveRequests: LeaveRequest[];
  salesPerformance: SalesPerformanceRecord[];
  commissionPerWonLead?: number;
  bonusByEmployeeKey?: Record<string, number>;
  workingDaysPerMonth?: number;
}): MonthlyPayrollSummary {
  const monthKey = (params.monthKey || new Date().toISOString().slice(0, 7)).slice(0, 7);
  const commissionPerWonLead =
    Number.isFinite(params.commissionPerWonLead) && (params.commissionPerWonLead ?? 0) >= 0
      ? Number(params.commissionPerWonLead)
      : 1500;
  const workingDaysPerMonth = Math.max(15, params.workingDaysPerMonth ?? 22);
  const bonusMap = params.bonusByEmployeeKey || {};

  // Unify employee list from EmployeeProfiles first, then any unmatched TeamMembers
  const entriesByEmailOrName = new Map<
    string,
    {
      employeeKey: string;
      id: string;
      fullName: string;
      email: string;
      department: string;
      designation: string;
      baseSalary: number;
      salarySource: 'profile' | 'capacity_rate' | 'unset';
    }
  >();

  for (const emp of params.employeeProfiles) {
    if (emp.status === 'inactive') continue;
    const key = emp.id || norm(emp.email) || norm(emp.fullName);
    const hasSalary = Number.isFinite(emp.monthlySalary) && emp.monthlySalary > 0;
    entriesByEmailOrName.set(norm(emp.fullName) || key, {
      employeeKey: key,
      id: emp.id,
      fullName: emp.fullName,
      email: emp.email || '',
      department: emp.department || 'Strategy',
      designation: emp.designation || 'Specialist',
      baseSalary: hasSalary ? Math.round(emp.monthlySalary) : 0,
      salarySource: hasSalary ? 'profile' : 'unset',
    });
  }

  for (const tm of params.teamMembers) {
    const nameKey = norm(tm.name);
    if (!nameKey) continue;
    const existing = entriesByEmailOrName.get(nameKey);
    const estimatedMonthly =
      tm.hourlyCostRate > 0 && tm.weeklyCapacityHours > 0
        ? Math.round(tm.hourlyCostRate * tm.weeklyCapacityHours * 4.33)
        : 0;
    if (existing) {
      if (existing.baseSalary === 0 && estimatedMonthly > 0) {
        existing.baseSalary = estimatedMonthly;
        existing.salarySource = 'capacity_rate';
      }
      continue;
    }
    entriesByEmailOrName.set(nameKey, {
      employeeKey: tm.id || nameKey,
      id: tm.id,
      fullName: tm.name,
      email: '',
      department: tm.department || 'Strategy',
      designation: tm.role || 'Team Member',
      baseSalary: estimatedMonthly,
      salarySource: estimatedMonthly > 0 ? 'capacity_rate' : 'unset',
    });
  }

  const rows: MonthlyPayrollRow[] = [];

  for (const person of entriesByEmailOrName.values()) {
    const personNameLower = norm(person.fullName);
    const personIdLower = norm(person.id);

    // Time entries in selected month
    let loggedHours = 0;
    let billableHours = 0;
    for (const te of params.timeEntries) {
      if (!String(te.date || '').startsWith(monthKey)) continue;
      const matches =
        (personIdLower && norm(te.memberId) === personIdLower) ||
        norm(te.memberName) === personNameLower;
      if (!matches) continue;
      const hrs = Number.isFinite(te.hours) ? te.hours : 0;
      loggedHours += hrs;
      if (te.billable) billableHours += hrs;
    }

    // Approved leave days overlapping selected month + annual over-quota excess
    let monthApprovedLeaveDays = 0;
    for (const lv of params.leaveRequests) {
      if (lv.status !== 'approved') continue;
      const matches =
        (personIdLower && norm(lv.memberId) === personIdLower) ||
        norm(lv.memberName) === personNameLower;
      if (!matches) continue;
      const startMonth = String(lv.startDate || '').slice(0, 7);
      const endMonth = String(lv.endDate || '').slice(0, 7);
      if (startMonth === monthKey || endMonth === monthKey) {
        monthApprovedLeaveDays += Number.isFinite(lv.days) ? lv.days : 0;
      }
    }

    const annualQuota = computeLeaveQuotasForEmployee({
      employeeId: person.id,
      employeeName: person.fullName,
      leaveRequests: params.leaveRequests,
    });
    const excessUnpaidDays = Math.min(monthApprovedLeaveDays, annualQuota.excessUnpaidDays);
    const leaveDeduction =
      person.baseSalary > 0 && excessUnpaidDays > 0
        ? Math.round((person.baseSalary / workingDaysPerMonth) * excessUnpaidDays)
        : 0;

    // Leads completed from salesPerformance
    let leadsCompleted = 0;
    for (const sp of params.salesPerformance) {
      const matches =
        (personIdLower && norm(sp.employeeId) === personIdLower) ||
        norm(sp.employeeName) === personNameLower;
      if (matches) {
        leadsCompleted += Number.isFinite(sp.leadsCompleted) ? sp.leadsCompleted : 0;
      }
    }

    const commissionAmount = Math.round(leadsCompleted * commissionPerWonLead);
    const bonusAmount = Math.max(0, Math.round(Number(bonusMap[person.employeeKey] || 0) || 0));
    const netPayout = Math.max(
      0,
      person.baseSalary + commissionAmount + bonusAmount - leaveDeduction,
    );

    rows.push({
      employeeKey: person.employeeKey,
      fullName: person.fullName,
      email: person.email,
      department: person.department,
      designation: person.designation,
      baseSalary: person.baseSalary,
      salarySource: person.salarySource,
      loggedHours: Math.round(loggedHours * 10) / 10,
      billableHours: Math.round(billableHours * 10) / 10,
      approvedLeaveDays: Math.round(monthApprovedLeaveDays * 10) / 10,
      excessUnpaidDays: Math.round(excessUnpaidDays * 10) / 10,
      leaveDeduction,
      leadsCompleted,
      commissionAmount,
      bonusAmount,
      netPayout,
    });
  }

  rows.sort((a, b) => b.netPayout - a.netPayout || a.fullName.localeCompare(b.fullName));

  return {
    monthKey,
    commissionPerWonLead,
    rows,
    totalBasePayroll: rows.reduce((s, r) => s + r.baseSalary, 0),
    totalCommissions: rows.reduce((s, r) => s + r.commissionAmount, 0),
    totalBonuses: rows.reduce((s, r) => s + r.bonusAmount, 0),
    totalDeductions: rows.reduce((s, r) => s + r.leaveDeduction, 0),
    totalNetPayout: rows.reduce((s, r) => s + r.netPayout, 0),
  };
}

export function buildMonthlyPayrollCsv(
  summary: MonthlyPayrollSummary,
  currency: CurrencyCode,
): string {
  const headers = [
    'Month',
    'Currency',
    'Employee',
    'Email',
    'Department',
    'Designation',
    'Base Salary',
    'Logged Hours',
    'Billable Hours',
    'Approved Leave Days',
    'Excess Unpaid Days',
    'Leave Deduction',
    'Leads Closed',
    'Commission',
    'Bonus',
    'Net Payout',
  ];

  const rows = summary.rows.map((r) => [
    summary.monthKey,
    currency,
    r.fullName,
    r.email || '—',
    r.department,
    r.designation,
    r.baseSalary,
    r.loggedHours,
    r.billableHours,
    r.approvedLeaveDays,
    r.excessUnpaidDays,
    r.leaveDeduction,
    r.leadsCompleted,
    r.commissionAmount,
    r.bonusAmount,
    r.netPayout,
  ]);

  return toCsv(headers, rows);
}
