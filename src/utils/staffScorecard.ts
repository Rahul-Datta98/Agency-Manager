import type {
  AttendanceLog,
  DeliverableTask,
  EmployeeProfile,
  FollowUpReminder,
  LeadContact,
  SalesPerformanceRecord,
  TeamMember,
  TimeEntry,
} from '../types/erp';
import {
  extractDurationSecondsFromSummary,
  formatCompactTalkTime,
  toLocalDateIso,
} from './callTimerUtils';

export interface StaffScorecardRow {
  key: string;
  memberId?: string;
  employeeCode?: string;
  name: string;
  email: string;
  role: string;
  department: string;
  // Calls (from FollowUpReminder.callUpdates in selected YYYY-MM)
  callsLogged: number;
  callsConnected: number;
  talkSeconds: number;
  // Attendance & Hours (from AttendanceLog & TimeEntry in selected YYYY-MM)
  attendanceDays: number;
  attendanceHours: number;
  lateCheckIns: number;
  loggedHours: number;
  billableHours: number;
  // Tasks (from DeliverableTask)
  tasksAssigned: number;
  tasksCompleted: number;
  tasksActive: number;
  tasksOverdue: number;
  // Sales / Leads
  leadsHandled: number;
  leadsWon: number;
  // Overall weighted score (0..100)
  score: number;
  grade: 'A+' | 'A' | 'B' | 'C' | 'New';
}

export interface StaffScorecardSummary {
  monthYm: string;
  rows: StaffScorecardRow[];
  totalCalls: number;
  totalConnected: number;
  totalTalkSeconds: number;
  totalLoggedHours: number;
  totalAttendanceHours: number;
  totalTasksCompleted: number;
  totalTasksOverdue: number;
  avgScore: number;
}

const CONNECTED_OUTCOMES = new Set([
  'connected',
  'interested',
  'callback',
  'proposal_sent',
  'objection',
  'won',
  'lost',
]);

function normKey(value: string | undefined | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function emailLocalPart(email: string | undefined | null): string {
  const clean = normKey(email);
  const at = clean.indexOf('@');
  return at > 0 ? clean.slice(0, at) : clean;
}

function round1(value: number): number {
  return Math.round((Number(value) || 0) * 10) / 10;
}

function isLateTimeIn(timeIn: string | undefined): boolean {
  const match = String(timeIn || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return false;
  const mins = Number(match[1]) * 60 + Number(match[2]);
  // After 10:15 AM local check-in counts as late for standard agency shift
  return mins > 10 * 60 + 15;
}

export function getScoreGrade(
  score: number,
  hasActivity: boolean,
): StaffScorecardRow['grade'] {
  if (!hasActivity) return 'New';
  if (score >= 88) return 'A+';
  if (score >= 72) return 'A';
  if (score >= 52) return 'B';
  return 'C';
}

/**
 * Computes a fair 0..100 monthly execution score balancing:
 * - Calls & connected conversations (up to 30 pts)
 * - Logged work + attendance hours (up to 35 pts)
 * - Deliverable completion minus overdue drag (up to 35 pts)
 * For non-sales staff with 0 calls, re-normalizes gently via logged hours & tasks.
 */
export function computeStaffScore(input: {
  callsLogged: number;
  callsConnected: number;
  loggedHours: number;
  attendanceHours: number;
  tasksCompleted: number;
  tasksActive: number;
  tasksOverdue: number;
}): number {
  const effectiveHours = Math.max(input.loggedHours, input.attendanceHours);
  const totalActivity =
    input.callsLogged + effectiveHours + input.tasksCompleted + input.tasksActive;
  if (totalActivity <= 0) return 0;

  const isSalesActive = input.callsLogged > 0;
  const callPts = isSalesActive
    ? Math.min(20, input.callsLogged * 1.25) + Math.min(10, input.callsConnected * 1.5)
    : 0;
  const hoursPts = Math.min(isSalesActive ? 35 : 50, (effectiveHours / 120) * (isSalesActive ? 35 : 50));
  const taskTotal = input.tasksCompleted + input.tasksActive;
  const completionRatio = taskTotal > 0 ? input.tasksCompleted / taskTotal : effectiveHours >= 20 ? 0.65 : 0;
  const taskWeight = isSalesActive ? 35 : 50;
  const taskPts = Math.max(
    0,
    Math.min(taskWeight, completionRatio * taskWeight) - Math.min(15, input.tasksOverdue * 4),
  );

  return Math.max(0, Math.min(100, Math.round(callPts + hoursPts + taskPts)));
}

/**
 * Aggregates live workspace data into a monthly staff scorecard sorted by score.
 * Pure function — safe for both Admin full-team views and isolated Employee self-views.
 */
export function buildMonthlyStaffScorecard(input: {
  monthYm: string; // YYYY-MM
  todayIso: string; // YYYY-MM-DD
  teamMembers?: TeamMember[];
  employeeProfiles?: EmployeeProfile[];
  attendanceLogs?: AttendanceLog[];
  timeEntries?: TimeEntry[];
  tasks?: DeliverableTask[];
  followUpReminders?: FollowUpReminder[];
  leadContacts?: LeadContact[];
  salesPerformance?: SalesPerformanceRecord[];
}): StaffScorecardSummary {
  const monthYm = /^\d{4}-\d{2}$/.test(input.monthYm)
    ? input.monthYm
    : input.todayIso.slice(0, 7);
  const todayIso = input.todayIso;

  const teamMembers = input.teamMembers ?? [];
  const employeeProfiles = input.employeeProfiles ?? [];
  const attendanceLogs = input.attendanceLogs ?? [];
  const timeEntries = input.timeEntries ?? [];
  const tasks = input.tasks ?? [];
  const followUpReminders = input.followUpReminders ?? [];
  const leadContacts = input.leadContacts ?? [];
  const salesPerformance = input.salesPerformance ?? [];

  type MutableRow = StaffScorecardRow & { attendanceDateSet: Set<string>; aliases: Set<string> };
  const rowsByKey = new Map<string, MutableRow>();

  const registerPerson = (meta: {
    memberId?: string;
    employeeCode?: string;
    name: string;
    email?: string;
    role?: string;
    department?: string;
  }): MutableRow => {
    const cleanName = (meta.name || '').trim();
    const cleanEmail = normKey(meta.email);
    const nameKey = normKey(cleanName);
    const emailPrefix = emailLocalPart(cleanEmail);

    // Match existing row by memberId, email, or name
    for (const existing of rowsByKey.values()) {
      if (meta.memberId && existing.memberId && meta.memberId === existing.memberId) {
        if (!existing.email && cleanEmail) existing.email = cleanEmail;
        if (!existing.employeeCode && meta.employeeCode) existing.employeeCode = meta.employeeCode;
        if (nameKey) existing.aliases.add(nameKey);
        if (emailPrefix) existing.aliases.add(emailPrefix);
        return existing;
      }
      if (cleanEmail && existing.email && cleanEmail === existing.email) {
        if (!existing.memberId && meta.memberId) existing.memberId = meta.memberId;
        if (!existing.employeeCode && meta.employeeCode) existing.employeeCode = meta.employeeCode;
        if (nameKey) existing.aliases.add(nameKey);
        return existing;
      }
      if (nameKey && existing.aliases.has(nameKey)) {
        if (!existing.memberId && meta.memberId) existing.memberId = meta.memberId;
        if (!existing.email && cleanEmail) existing.email = cleanEmail;
        if (!existing.employeeCode && meta.employeeCode) existing.employeeCode = meta.employeeCode;
        if (emailPrefix) existing.aliases.add(emailPrefix);
        return existing;
      }
    }

    const key = meta.memberId || cleanEmail || nameKey || `staff_${rowsByKey.size}`;
    const displayName = cleanName || (cleanEmail ? cleanEmail.split('@')[0] : 'Team Member');
    const aliases = new Set<string>();
    if (nameKey) aliases.add(nameKey);
    if (emailPrefix) aliases.add(emailPrefix);
    if (cleanEmail) aliases.add(cleanEmail);

    const row: MutableRow = {
      key,
      memberId: meta.memberId,
      employeeCode: meta.employeeCode,
      name: displayName,
      email: cleanEmail,
      role: meta.role || 'Team Member',
      department: meta.department || 'Operations',
      callsLogged: 0,
      callsConnected: 0,
      talkSeconds: 0,
      attendanceDays: 0,
      attendanceHours: 0,
      lateCheckIns: 0,
      loggedHours: 0,
      billableHours: 0,
      tasksAssigned: 0,
      tasksCompleted: 0,
      tasksActive: 0,
      tasksOverdue: 0,
      leadsHandled: 0,
      leadsWon: 0,
      score: 0,
      grade: 'New',
      attendanceDateSet: new Set<string>(),
      aliases,
    };
    rowsByKey.set(key, row);
    return row;
  };

  // Seed directory & employee profiles first so names/roles/departments stay canonical
  for (const m of teamMembers) {
    registerPerson({
      memberId: m.id,
      name: m.name,
      role: m.role,
      department: m.department,
    });
  }
  for (const ep of employeeProfiles) {
    registerPerson({
      memberId: undefined,
      employeeCode: ep.employeeCode,
      name: ep.fullName,
      email: ep.email,
      role: ep.designation,
      department: ep.department,
    });
  }

  // 1. Attendance logs for month
  for (const log of attendanceLogs) {
    if (!log || !String(log.date || '').startsWith(monthYm)) continue;
    const row = registerPerson({
      name: log.userName || log.userEmail,
      email: log.userEmail,
    });
    if (log.date && !row.attendanceDateSet.has(log.date)) {
      row.attendanceDateSet.add(log.date);
      row.attendanceDays += 1;
    }
    row.attendanceHours += Math.max(0, Number(log.totalHours) || 0);
    if (isLateTimeIn(log.timeIn)) {
      row.lateCheckIns += 1;
    }
  }

  // 2. Time entries for month
  for (const entry of timeEntries) {
    if (!entry || !String(entry.date || '').startsWith(monthYm)) continue;
    const row = registerPerson({
      memberId: entry.memberId || undefined,
      name: entry.memberName || 'Team Member',
    });
    const hrs = Math.max(0, Number(entry.hours) || 0);
    row.loggedHours += hrs;
    if (entry.billable) row.billableHours += hrs;
  }

  // 3. CRM Call logs (exact local YYYY-MM via toLocalDateIso)
  for (const rem of followUpReminders) {
    const updates = Array.isArray(rem.callUpdates) ? rem.callUpdates : [];
    for (const entry of updates) {
      if (!entry) continue;
      const localDate = toLocalDateIso(entry.calledAt);
      if (!localDate || !localDate.startsWith(monthYm)) continue;
      const callerRaw = (entry.loggedBy || '').trim();
      if (!callerRaw) continue;
      const row = registerPerson({
        name: callerRaw,
        email: callerRaw.includes('@') ? callerRaw : undefined,
      });
      row.callsLogged += 1;
      if (CONNECTED_OUTCOMES.has(entry.outcome)) row.callsConnected += 1;
      row.talkSeconds += extractDurationSecondsFromSummary(entry.summaryText) ?? 0;
    }
  }

  // 4. Deliverable Tasks (include tasks due in month or still active/overdue assigned to person)
  for (const task of tasks) {
    if (!task) continue;
    const assigneeRaw = (task.assignee || '').trim();
    if (!assigneeRaw) continue;
    const dueIso = String(task.dueDate || '').trim();
    const isInMonth = !dueIso || dueIso.startsWith(monthYm);
    const isDone = task.status === 'approved' || task.status === 'live';
    const isOverdue = Boolean(!isDone && dueIso && dueIso < todayIso);
    if (!isInMonth && !isOverdue && isDone) continue;

    const row = registerPerson({ name: assigneeRaw });
    row.tasksAssigned += 1;
    if (isDone) {
      row.tasksCompleted += 1;
    } else {
      row.tasksActive += 1;
      if (isOverdue) row.tasksOverdue += 1;
    }
  }

  // 5. Leads handled & converted in selected month
  for (const lead of leadContacts) {
    if (!lead) continue;
    const ownerName = (lead.generatedBy || '').trim();
    if (!ownerName) continue;
    const leadDate = String(lead.followUpDate || '').slice(0, 7);
    if (leadDate && /^\d{4}-\d{2}$/.test(leadDate) && leadDate !== monthYm) continue;
    const row = registerPerson({ name: ownerName });
    row.leadsHandled += 1;
    if (lead.status === 'converted') row.leadsWon += 1;
  }

  // 6. Supplement call counts only if a salesPerformance entry explicitly tracks extra calls
  for (const sp of salesPerformance) {
    if (!sp) continue;
    const row = registerPerson({
      employeeCode: sp.employeeCode || undefined,
      name: sp.employeeName,
      department: sp.department,
    });
    if (row.leadsWon === 0 && (sp.leadsCompleted || 0) > 0) {
      row.leadsWon = sp.leadsCompleted;
    }
    if (row.leadsHandled === 0 && (sp.leadsCollected || 0) > 0) {
      row.leadsHandled = sp.leadsCollected;
    }
  }

  const finalRows: StaffScorecardRow[] = Array.from(rowsByKey.values()).map((r) => {
    const attendanceHours = round1(r.attendanceHours);
    const loggedHours = round1(r.loggedHours);
    const billableHours = round1(r.billableHours);
    const score = computeStaffScore({
      callsLogged: r.callsLogged,
      callsConnected: r.callsConnected,
      loggedHours,
      attendanceHours,
      tasksCompleted: r.tasksCompleted,
      tasksActive: r.tasksActive,
      tasksOverdue: r.tasksOverdue,
    });
    const hasActivity =
      r.callsLogged > 0 ||
      attendanceHours > 0 ||
      loggedHours > 0 ||
      r.tasksAssigned > 0 ||
      r.leadsHandled > 0;
    return {
      key: r.key,
      memberId: r.memberId,
      employeeCode: r.employeeCode,
      name: r.name,
      email: r.email,
      role: r.role,
      department: r.department,
      callsLogged: r.callsLogged,
      callsConnected: r.callsConnected,
      talkSeconds: r.talkSeconds,
      attendanceDays: r.attendanceDays,
      attendanceHours,
      lateCheckIns: r.lateCheckIns,
      loggedHours,
      billableHours,
      tasksAssigned: r.tasksAssigned,
      tasksCompleted: r.tasksCompleted,
      tasksActive: r.tasksActive,
      tasksOverdue: r.tasksOverdue,
      leadsHandled: r.leadsHandled,
      leadsWon: r.leadsWon,
      score,
      grade: getScoreGrade(score, hasActivity),
    };
  });

  finalRows.sort(
    (a, b) =>
      b.score - a.score ||
      b.callsLogged - a.callsLogged ||
      b.loggedHours - a.loggedHours ||
      a.name.localeCompare(b.name),
  );

  const activeRows = finalRows.filter((r) => r.grade !== 'New');
  const totalCalls = finalRows.reduce((s, r) => s + r.callsLogged, 0);
  const totalConnected = finalRows.reduce((s, r) => s + r.callsConnected, 0);
  const totalTalkSeconds = finalRows.reduce((s, r) => s + r.talkSeconds, 0);
  const totalLoggedHours = round1(finalRows.reduce((s, r) => s + r.loggedHours, 0));
  const totalAttendanceHours = round1(finalRows.reduce((s, r) => s + r.attendanceHours, 0));
  const totalTasksCompleted = finalRows.reduce((s, r) => s + r.tasksCompleted, 0);
  const totalTasksOverdue = finalRows.reduce((s, r) => s + r.tasksOverdue, 0);
  const avgScore =
    activeRows.length > 0
      ? Math.round(activeRows.reduce((s, r) => s + r.score, 0) / activeRows.length)
      : 0;

  return {
    monthYm,
    rows: finalRows,
    totalCalls,
    totalConnected,
    totalTalkSeconds,
    totalLoggedHours,
    totalAttendanceHours,
    totalTasksCompleted,
    totalTasksOverdue,
    avgScore,
  };
}

export function buildScorecardWhatsAppText(
  row: StaffScorecardRow,
  monthYm: string,
  agencyName: string,
): string {
  return [
    `*${agencyName} — Monthly Scorecard (${monthYm})*`,
    `Staff: ${row.name}${row.employeeCode ? ` (${row.employeeCode})` : ''}`,
    `Grade: ${row.grade} · Score: ${row.score}/100`,
    `Calls: ${row.callsLogged} (${row.callsConnected} connected · ${formatCompactTalkTime(row.talkSeconds)})`,
    `Attendance: ${row.attendanceDays} days · ${row.attendanceHours}h (${row.lateCheckIns} late)`,
    `Logged Work: ${row.loggedHours}h (${row.billableHours}h billable)`,
    `Tasks: ${row.tasksCompleted} done · ${row.tasksActive} active · ${row.tasksOverdue} overdue`,
  ].join('\n');
}

function csvCell(value: string | number): string {
  return `"${String(value ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""')}"`;
}

export function buildStaffScorecardCsv(rows: StaffScorecardRow[], monthYm: string): string {
  const header = [
    'Month',
    'Code',
    'Name',
    'Role',
    'Department',
    'Score',
    'Grade',
    'Calls Logged',
    'Calls Connected',
    'Talk Time',
    'Attendance Days',
    'Attendance Hours',
    'Late Check-Ins',
    'Logged Hours',
    'Billable Hours',
    'Tasks Completed',
    'Tasks Active',
    'Tasks Overdue',
    'Leads Handled',
    'Leads Won',
  ]
    .map(csvCell)
    .join(',');

  const lines = rows.map((r) =>
    [
      monthYm,
      r.employeeCode || '',
      r.name,
      r.role,
      r.department,
      r.score,
      r.grade,
      r.callsLogged,
      r.callsConnected,
      formatCompactTalkTime(r.talkSeconds),
      r.attendanceDays,
      r.attendanceHours,
      r.lateCheckIns,
      r.loggedHours,
      r.billableHours,
      r.tasksCompleted,
      r.tasksActive,
      r.tasksOverdue,
      r.leadsHandled,
      r.leadsWon,
    ]
      .map(csvCell)
      .join(','),
  );

  return [header, ...lines].join('\n');
}

/**
 * Checks whether a scorecard row belongs to the currently signed-in non-admin viewer.
 */
export function isScorecardRowForViewer(
  row: StaffScorecardRow,
  viewerEmail: string | null | undefined,
  viewerName: string | null | undefined,
): boolean {
  const cleanEmail = normKey(viewerEmail);
  const emailPrefix = emailLocalPart(cleanEmail);
  const cleanName = normKey(viewerName);
  if (cleanEmail && row.email && row.email === cleanEmail) return true;
  if (cleanName && normKey(row.name) === cleanName) return true;
  if (emailPrefix && normKey(row.name) === emailPrefix) return true;
  return false;
}
