import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Briefcase,
  CalendarDays,
  CalendarOff,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  CornerUpLeft,
  ExternalLink,
  Inbox,
  KanbanSquare,
  Lightbulb,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Mic,
  Navigation,
  PhoneCall,
  PhoneOff,
  Plus,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Table2,
  Trophy,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import { AttendancePanel } from './AttendancePanel';
import { CallHistoryStudyModal } from './CallHistoryStudyModal';
import { CallStatsStrip } from './CallStatsStrip';
import { ConfirmDeleteButton, useCanDelete } from './ConfirmDeleteButton';
import { EmployeeNoticePriorityBar } from './EmployeeNoticePriorityBar';
import {
  EmployeeQuickTalkModal,
  type QuickTalkTarget,
} from './EmployeeQuickTalkModal';
import { EmployeeSendLeadModal } from './EmployeeSendLeadModal';
import { Modal } from './Modal';
import { PowerDialerModal } from './PowerDialerModal';
import type {
  AttendanceLog,
  CalendarEvent,
  ClientVisitStatus,
  DeliverableTask,
  EmployeeLeadSubmission,
  EmployeeLeadSubmissionUrgency,
  EmployeeProfile,
  FollowUpReminder,
  LeadContact,
  LeadContactStatus,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
  NavSection,
  OwnerNote,
  TaskStatus,
  TeamMember,
  TimeEntry,
} from '../types/erp';
import {
  CLIENT_VISIT_STATUSES,
  LEAD_CONTACT_STATUSES,
  LEAVE_TYPES,
  TASK_STATUSES,
} from '../types/erp';
import { isSafeHttpUrl } from '../utils/erpCalculations';
import { useCallTimer } from '../hooks/useCallTimer';
import {
  getActiveShiftElapsedLabel,
  getActiveShiftForUser,
} from '../utils/attendanceUtils';
import {
  computeCallStats,
  formatCallDuration,
  formatCompactTalkTime,
  startActiveCallSession,
  toLocalTimeHm,
} from '../utils/callTimerUtils';
import {
  buildEmployeeAttendanceMonthSummary,
  calculateInclusiveLeaveDays,
  filterLeaveRequestsForEmployee,
  findEmployeeMatchingMember,
  HR_POLICY_HIGHLIGHTS,
} from '../utils/hrEmployeeUtils';
import { computeLeaveQuotasForEmployee } from '../utils/hrPayroll';
import { buildSafeTelHref, normalizeLeadWhatsappDigits } from '../utils/leadSheetUtils';
import {
  buildSubmissionFromLeadWithCallContext,
  buildSubmissionFromReminder,
  buildSubmissionLookupByLeadId,
  computeEmployeeDailyGoalProgress,
  formatShortDuration,
  getCallSummaryFromReminders,
  getLatestCallSummaryForLead,
  getMatchingRemindersForLead,
  hasRecordedCallForLead,
  hasRecordedCallForReminder,
  isSubmissionAlreadyPendingForLead,
  SUBMISSION_STATUS_META,
} from '../utils/employeeLeadSubmissions';
import {
  AUTO_POSTPONE_OPTIONS,
  buildAutoRetryOrPostponePlan,
  buildNewReminderFromLeadAutoRetry,
  buildReminderPatchFromAutoRetry,
  computeAttemptStatus,
  type AutoPostponeOption,
} from '../utils/callAutoRetry';
import {
  buildEmployeeWorkingDataset,
  EMPLOYEE_REQUIRED_LEAD_FIELDS,
  EMPLOYEE_REQUIRED_TASK_FIELDS,
} from '../utils/workspaceTabs';

type EmployeeFieldTab =
  | 'leads'
  | 'submitted'
  | 'attendance'
  | 'hr'
  | 'reminders'
  | 'tasks'
  | 'schedule';

type LeadQuickFilter = 'all' | 'called' | 'hot' | 'needs_call' | 'sent';
type ReminderQuickFilter = 'all' | 'called' | 'retry_due' | 'postponed';

interface EmployeeWorkFieldsViewProps {
  agencyName?: string;
  ownerId?: string;
  viewerName: string;
  viewerEmail?: string | null;
  leadContacts: LeadContact[];
  followUpReminders: FollowUpReminder[];
  tasks: DeliverableTask[];
  calendarEvents: CalendarEvent[];
  timeEntries: TimeEntry[];
  attendanceLogs?: AttendanceLog[];
  leaveRequests?: LeaveRequest[];
  teamMembers?: TeamMember[];
  employeeProfiles: EmployeeProfile[];
  allowedSections?: Set<NavSection>;
  onUpdateLeadStatus: (id: string, status: LeadContactStatus) => Promise<void> | void;
  onUpdateLeadNotes?: (id: string, notes: string) => Promise<void> | void;
  onUpdateTaskStatus: (id: string, status: TaskStatus) => Promise<void> | void;
  onCompleteReminder: (id: string) => Promise<void> | void;
  onUpdateReminder?: (id: string, patch: Partial<FollowUpReminder>) => Promise<void>;
  onCreateReminder?: (reminder: FollowUpReminder) => Promise<void>;
  onUpdateReminderVisitStatus?: (
    id: string,
    visitStatus: ClientVisitStatus,
  ) => Promise<void> | void;
  onClockIn?: (notes: string) => void | Promise<void>;
  onClockOut?: (logId: string, notes: string) => void | Promise<void>;
  onAddLeaveRequest?: (input: Omit<LeaveRequest, 'id' | 'ownerId'>) => void;
  onUpdateLeaveStatus?: (id: string, status: LeaveStatus) => void;
  onDeleteLeaveRequest?: (id: string) => void;
  onDeleteLeadContact?: (id: string) => Promise<void> | void;
  onDeleteTask?: (id: string) => Promise<void> | void;
  onDeleteReminder?: (id: string) => Promise<void> | void;
  onDeleteAttendanceLog?: (id: string) => Promise<void> | void;
  onLogCallClick?: (targetName: string) => void;
  onOpenApp: (section: NavSection) => void;
  onOpenCrmTab?: (subTab: 'pipeline' | 'clients' | 'sheet' | 'reminders') => void;
  onNotify?: (msg: string) => void;
  ownerNotes?: OwnerNote[];
  onReplyOwnerNote?: (id: string, message: string) => Promise<void> | void;
  onJumpToAllNotices?: () => void;
  employeeLeadSubmissions?: EmployeeLeadSubmission[];
  onSubmitLeadToOwner?: (submission: EmployeeLeadSubmission) => Promise<void>;
  onResubmitLeadToOwner?: (
    id: string,
    patch: Partial<EmployeeLeadSubmission>,
  ) => Promise<void>;
  isOwnerView?: boolean;
}

const LEAD_STATUS_BADGE: Record<LeadContactStatus, string> = {
  new: 'bg-white text-[#14121E]',
  contacted: 'bg-[#E0F2FE] text-[#0369A1]',
  follow_up: 'bg-[#FEF08A] text-[#854D0E]',
  qualified: 'bg-[#EDE9FE] text-[#6D28D9]',
  converted: 'bg-[#CCFBF1] text-[#0F766E]',
  not_interested: 'bg-slate-200 text-slate-600',
};

export const EmployeeWorkFieldsView: React.FC<EmployeeWorkFieldsViewProps> = ({
  agencyName = 'Desi Muchads',
  ownerId = 'desi_muchads_hq',
  viewerName,
  viewerEmail,
  leadContacts,
  followUpReminders,
  tasks,
  calendarEvents,
  timeEntries,
  attendanceLogs = [],
  leaveRequests = [],
  teamMembers = [],
  employeeProfiles,
  allowedSections,
  onUpdateLeadStatus,
  onUpdateLeadNotes,
  onUpdateTaskStatus,
  onCompleteReminder,
  onUpdateReminder,
  onCreateReminder,
  onUpdateReminderVisitStatus,
  onClockIn,
  onClockOut,
  onAddLeaveRequest,
  onUpdateLeaveStatus,
  onDeleteLeaveRequest,
  onDeleteLeadContact,
  onDeleteTask,
  onDeleteReminder,
  onDeleteAttendanceLog,
  onLogCallClick,
  onOpenApp,
  onOpenCrmTab,
  onNotify,
  ownerNotes = [],
  onReplyOwnerNote,
  onJumpToAllNotices,
  employeeLeadSubmissions = [],
  onSubmitLeadToOwner,
  onResubmitLeadToOwner,
  isOwnerView = false,
}) => {
  const canDelete = useCanDelete();
  const [activeFieldTab, setActiveFieldTab] = useState<EmployeeFieldTab>('leads');
  const [leadQuickFilter, setLeadQuickFilter] = useState<LeadQuickFilter>('all');
  const [reminderQuickFilter, setReminderQuickFilter] = useState<ReminderQuickFilter>('all');
  const [leadVisibleLimit, setLeadVisibleLimit] = useState(24);
  const [reminderVisibleLimit, setReminderVisibleLimit] = useState(24);
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(() => new Set());
  const [selectedReminderIds, setSelectedReminderIds] = useState<Set<string>>(() => new Set());
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchUrgency, setBatchUrgency] = useState<EmployeeLeadSubmissionUrgency>('normal');
  const [batchNote, setBatchNote] = useState('');
  const [batchSending, setBatchSending] = useState(false);
  const [autoRetryTarget, setAutoRetryTarget] = useState<{
    lead?: LeadContact;
    reminder?: FollowUpReminder;
  } | null>(null);
  const [autoRetryNote, setAutoRetryNote] = useState('');
  const [autoRetryPostponeOpt, setAutoRetryPostponeOpt] =
    useState<AutoPostponeOption>('tomorrow');
  const [autoRetryBusy, setAutoRetryBusy] = useState(false);
  const [batchRetryOpen, setBatchRetryOpen] = useState(false);
  const [batchRetryMode, setBatchRetryMode] = useState<'smart_2x' | 'postpone_now'>('smart_2x');
  const [batchRetryPostponeOpt, setBatchRetryPostponeOpt] =
    useState<AutoPostponeOption>('tomorrow');
  const [batchRetryNote, setBatchRetryNote] = useState('');
  const [batchRetryBusy, setBatchRetryBusy] = useState(false);
  const [onlyMine, setOnlyMine] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [powerDialerOpen, setPowerDialerOpen] = useState(false);
  const [quickTalkOpen, setQuickTalkOpen] = useState(false);
  const [quickTalkTarget, setQuickTalkTarget] = useState<QuickTalkTarget | null>(null);
  const [sendLeadOpen, setSendLeadOpen] = useState(false);
  const [sendLeadInitial, setSendLeadInitial] = useState<LeadContact | null>(null);
  const [editingSubmission, setEditingSubmission] = useState<EmployeeLeadSubmission | null>(null);
  const [studyReminderId, setStudyReminderId] = useState<string | null>(null);
  const [showCallStats, setShowCallStats] = useState(false);
  const todayIso = new Date().toISOString().slice(0, 10);
  const currentMonthYm = todayIso.slice(0, 7);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [lType, setLType] = useState<LeaveType>('Paid Time Off');
  const [lStart, setLStart] = useState(todayIso);
  const [lEnd, setLEnd] = useState(todayIso);
  const [lDays, setLDays] = useState(1);
  const [lNotes, setLNotes] = useState('');
  const { activeSession, elapsedSeconds, openPromptNow } = useCallTimer(true);

  const work = useMemo(
    () =>
      buildEmployeeWorkingDataset({
        leadContacts,
        followUpReminders,
        tasks,
        calendarEvents,
        timeEntries,
        employeeProfiles,
        viewerName,
        viewerEmail,
        onlyMine,
        query: searchQuery,
      }),
    [
      leadContacts,
      followUpReminders,
      tasks,
      calendarEvents,
      timeEntries,
      employeeProfiles,
      viewerName,
      viewerEmail,
      onlyMine,
      searchQuery,
    ],
  );

  const matchedIdentity = useMemo(
    () =>
      findEmployeeMatchingMember({
        viewerEmail,
        viewerName,
        teamMembers,
        employeeProfiles,
      }),
    [viewerEmail, viewerName, teamMembers, employeeProfiles],
  );

  const visibleHrLeaves = useMemo(() => {
    if (canDelete) return leaveRequests;
    return filterLeaveRequestsForEmployee(leaveRequests, {
      memberIds: [matchedIdentity.matchedProfile?.id, matchedIdentity.memberId],
      memberNames: [matchedIdentity.matchedProfile?.fullName, matchedIdentity.memberName, viewerName],
    });
  }, [canDelete, leaveRequests, matchedIdentity, viewerName]);

  const myQuotas = useMemo(
    () =>
      computeLeaveQuotasForEmployee({
        employeeId: matchedIdentity.matchedProfile?.id ?? (matchedIdentity.memberId || undefined),
        employeeName:
          matchedIdentity.matchedProfile?.fullName || matchedIdentity.memberName || viewerName || 'Team Member',
        leaveRequests,
      }),
    [matchedIdentity, viewerName, leaveRequests],
  );

  const myAttendanceMonth = useMemo(
    () => buildEmployeeAttendanceMonthSummary(attendanceLogs, viewerEmail, currentMonthYm),
    [attendanceLogs, viewerEmail, currentMonthYm],
  );

  const activeShift = useMemo(
    () => getActiveShiftForUser(attendanceLogs, viewerEmail || ''),
    [attendanceLogs, viewerEmail],
  );

  const callStats = useMemo(
    () => computeCallStats(followUpReminders, todayIso),
    [followUpReminders, todayIso],
  );

  const studyReminder = useMemo(
    () =>
      studyReminderId
        ? followUpReminders.find((r) => r.id === studyReminderId) ?? null
        : null,
    [followUpReminders, studyReminderId],
  );

  const submissionByLeadId = useMemo(
    () => buildSubmissionLookupByLeadId(employeeLeadSubmissions),
    [employeeLeadSubmissions],
  );

  const visibleSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employeeLeadSubmissions.filter((s) => {
      if (onlyMine && viewerEmail) {
        if (s.submittedByEmail.toLowerCase() !== viewerEmail.toLowerCase()) return false;
      }
      if (!q) return true;
      return (
        s.businessName.toLowerCase().includes(q) ||
        s.contactPerson.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.area.toLowerCase().includes(q) ||
        s.submittedByName.toLowerCase().includes(q)
      );
    });
  }, [employeeLeadSubmissions, onlyMine, viewerEmail, searchQuery]);

  const returnedSubmissionsCount = useMemo(
    () => employeeLeadSubmissions.filter((s) => s.status === 'returned').length,
    [employeeLeadSubmissions],
  );

  const leadsSentTodayCount = useMemo(
    () =>
      employeeLeadSubmissions.filter((s) => {
        if (!String(s.submittedAtIso || '').startsWith(todayIso)) return false;
        if (viewerEmail && s.submittedByEmail.toLowerCase() !== viewerEmail.toLowerCase()) {
          return false;
        }
        return true;
      }).length,
    [employeeLeadSubmissions, todayIso, viewerEmail],
  );

  const dailyGoal = useMemo(
    () =>
      computeEmployeeDailyGoalProgress({
        todayCalls: callStats.todayCalls,
        callGoal: 15,
        leadsSentToday: leadsSentTodayCount,
        leadGoal: 5,
        openTasksCompletedToday: tasks.filter((t) => t.status === 'approved' || t.status === 'live')
          .length,
        taskGoal: 3,
      }),
    [callStats.todayCalls, leadsSentTodayCount, tasks],
  );

  const calledLeads = useMemo(
    () => work.leads.filter((lead) => hasRecordedCallForLead(lead, followUpReminders)),
    [work.leads, followUpReminders],
  );

  const calledReminders = useMemo(
    () => work.reminders.filter((rem) => hasRecordedCallForReminder(rem)),
    [work.reminders],
  );

  const retryDueReminders = useMemo(
    () => work.reminders.filter((rem) => computeAttemptStatus(rem).isReadyForSecondAttempt),
    [work.reminders],
  );

  const postponedReminders = useMemo(
    () => work.reminders.filter((rem) => computeAttemptStatus(rem).isAutoPostponed),
    [work.reminders],
  );

  const canAutoRetry = Boolean(onUpdateReminder || onCreateReminder);

  const filteredLeads = useMemo(() => {
    return work.leads.filter((lead) => {
      if (leadQuickFilter === 'called') {
        return hasRecordedCallForLead(lead, followUpReminders);
      }
      if (leadQuickFilter === 'hot') {
        return lead.status === 'qualified' || lead.status === 'follow_up';
      }
      if (leadQuickFilter === 'needs_call') {
        return lead.status === 'new' || lead.status === 'follow_up';
      }
      if (leadQuickFilter === 'sent') {
        return submissionByLeadId.has(lead.id);
      }
      return true;
    });
  }, [work.leads, leadQuickFilter, followUpReminders, submissionByLeadId]);

  const filteredReminders = useMemo(() => {
    if (reminderQuickFilter === 'called') return calledReminders;
    if (reminderQuickFilter === 'retry_due') return retryDueReminders;
    if (reminderQuickFilter === 'postponed') return postponedReminders;
    return work.reminders;
  }, [work.reminders, calledReminders, retryDueReminders, postponedReminders, reminderQuickFilter]);

  const toggleLeadSelected = (leadId: string) => {
    setSelectedLeadIds((prev) => {
      const next = new Set(prev);
      if (next.has(leadId)) next.delete(leadId);
      else next.add(leadId);
      return next;
    });
  };

  const toggleReminderSelected = (reminderId: string) => {
    setSelectedReminderIds((prev) => {
      const next = new Set(prev);
      if (next.has(reminderId)) next.delete(reminderId);
      else next.add(reminderId);
      return next;
    });
  };

  const handleSelectAllCalledLeads = () => {
    const unsent = calledLeads.filter(
      (lead) => !isSubmissionAlreadyPendingForLead(lead.id, lead.businessName, employeeLeadSubmissions),
    );
    if (unsent.length === 0) {
      onNotify?.('All called leads are already pending in the Owner Review Box.');
      return;
    }
    setSelectedLeadIds(new Set(unsent.map((l) => l.id)));
  };

  const handleSelectAllCalledReminders = () => {
    const unsent = calledReminders.filter(
      (rem) => !isSubmissionAlreadyPendingForLead(rem.leadId || '', rem.businessName, employeeLeadSubmissions),
    );
    if (unsent.length === 0) {
      onNotify?.('All called follow-ups are already pending in the Owner Review Box.');
      return;
    }
    setSelectedReminderIds(new Set(unsent.map((r) => r.id)));
  };

  const clearAllSelections = () => {
    setSelectedLeadIds(new Set());
    setSelectedReminderIds(new Set());
  };

  const selectedLeadObjects = useMemo(
    () => work.leads.filter((l) => selectedLeadIds.has(l.id)),
    [work.leads, selectedLeadIds],
  );

  const selectedReminderObjects = useMemo(
    () => work.reminders.filter((r) => selectedReminderIds.has(r.id)),
    [work.reminders, selectedReminderIds],
  );

  const totalSelectedCount = selectedLeadObjects.length + selectedReminderObjects.length;

  const handleBatchSendToOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitLeadToOwner || totalSelectedCount === 0) return;
    setBatchSending(true);
    let sentCount = 0;
    let skippedCount = 0;
    const seenNames = new Set<string>();
    try {
      for (const lead of selectedLeadObjects) {
        const key = lead.businessName.trim().toLowerCase();
        if (
          seenNames.has(key) ||
          isSubmissionAlreadyPendingForLead(lead.id, lead.businessName, employeeLeadSubmissions)
        ) {
          skippedCount += 1;
          continue;
        }
        seenNames.add(key);
        const rec = buildSubmissionFromLeadWithCallContext({
          ownerId,
          lead,
          reminders: followUpReminders,
          urgency: batchUrgency,
          extraNote: batchNote,
          submittedByName: displayFullName,
          submittedByEmail: viewerEmail || '',
        });
        await onSubmitLeadToOwner(rec);
        sentCount += 1;
      }

      for (const rem of selectedReminderObjects) {
        const key = rem.businessName.trim().toLowerCase();
        if (
          seenNames.has(key) ||
          isSubmissionAlreadyPendingForLead(rem.leadId || '', rem.businessName, employeeLeadSubmissions)
        ) {
          skippedCount += 1;
          continue;
        }
        seenNames.add(key);
        const rec = buildSubmissionFromReminder({
          ownerId,
          reminder: rem,
          urgency: batchUrgency,
          extraNote: batchNote,
          submittedByName: displayFullName,
          submittedByEmail: viewerEmail || '',
        });
        await onSubmitLeadToOwner(rec);
        sentCount += 1;
      }

      clearAllSelections();
      setBatchNote('');
      setBatchModalOpen(false);
      if (sentCount > 0) {
        onNotify?.(
          `Sent ${sentCount} called lead${sentCount === 1 ? '' : 's'} to Owner Review Box${
            skippedCount > 0 ? ` (${skippedCount} already pending skipped)` : ''
          }!`,
        );
      } else {
        onNotify?.('Selected leads are already waiting in the Owner Review Box.');
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not send selected leads.');
    } finally {
      setBatchSending(false);
    }
  };

  const handleSingleAutoRetry = async (forcePostpone: boolean) => {
    if (!autoRetryTarget || !canAutoRetry) return;
    setAutoRetryBusy(true);
    try {
      const targetLead = autoRetryTarget.lead;
      const matchedRem =
        autoRetryTarget.reminder ??
        (targetLead ? getMatchingRemindersForLead(targetLead, followUpReminders)[0] : undefined);
      const businessName =
        matchedRem?.businessName || targetLead?.businessName || 'Lead';
      const plan = buildAutoRetryOrPostponePlan({
        businessName,
        existingCallUpdates: matchedRem?.callUpdates,
        wasDisconnectedByOwner: true,
        forcePostpone,
        postponeOption: autoRetryPostponeOpt,
        noteSummary: autoRetryNote,
        loggedBy: displayFullName,
      });

      if (matchedRem && onUpdateReminder) {
        await onUpdateReminder(matchedRem.id, buildReminderPatchFromAutoRetry(matchedRem, plan));
      } else if (targetLead && onCreateReminder) {
        const newRem = buildNewReminderFromLeadAutoRetry({
          ownerId,
          lead: targetLead,
          plan,
          assignedTo: targetLead.generatedBy || displayFullName,
          createdBy: displayFullName,
        });
        await onCreateReminder(newRem);
      } else {
        onNotify?.('Could not schedule auto-retry for this lead.');
        return;
      }

      setAutoRetryNote('');
      setAutoRetryTarget(null);
      onNotify?.(plan.humanMessage);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not update retry schedule.');
    } finally {
      setAutoRetryBusy(false);
    }
  };

  const handleBatchAutoRetry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAutoRetry || totalSelectedCount === 0) return;
    setBatchRetryBusy(true);
    let retryScheduledCount = 0;
    let postponedCount = 0;
    const seenNames = new Set<string>();
    const forcePostpone = batchRetryMode === 'postpone_now';
    try {
      for (const rem of selectedReminderObjects) {
        const key = rem.businessName.trim().toLowerCase();
        if (seenNames.has(key)) continue;
        seenNames.add(key);
        const plan = buildAutoRetryOrPostponePlan({
          businessName: rem.businessName,
          existingCallUpdates: rem.callUpdates,
          wasDisconnectedByOwner: true,
          forcePostpone,
          postponeOption: batchRetryPostponeOpt,
          noteSummary: batchRetryNote,
          loggedBy: displayFullName,
        });
        if (onUpdateReminder) {
          await onUpdateReminder(rem.id, buildReminderPatchFromAutoRetry(rem, plan));
          if (plan.action === 'auto_postponed') postponedCount += 1;
          else retryScheduledCount += 1;
        }
      }

      for (const lead of selectedLeadObjects) {
        const key = lead.businessName.trim().toLowerCase();
        if (seenNames.has(key)) continue;
        seenNames.add(key);
        const existingRem = getMatchingRemindersForLead(lead, followUpReminders)[0];
        const plan = buildAutoRetryOrPostponePlan({
          businessName: lead.businessName,
          existingCallUpdates: existingRem?.callUpdates,
          wasDisconnectedByOwner: true,
          forcePostpone,
          postponeOption: batchRetryPostponeOpt,
          noteSummary: batchRetryNote,
          loggedBy: displayFullName,
        });
        if (existingRem && onUpdateReminder) {
          await onUpdateReminder(
            existingRem.id,
            buildReminderPatchFromAutoRetry(existingRem, plan),
          );
        } else if (onCreateReminder) {
          const newRem = buildNewReminderFromLeadAutoRetry({
            ownerId,
            lead,
            plan,
            assignedTo: lead.generatedBy || displayFullName,
            createdBy: displayFullName,
          });
          await onCreateReminder(newRem);
        } else {
          continue;
        }
        if (plan.action === 'auto_postponed') postponedCount += 1;
        else retryScheduledCount += 1;
      }

      clearAllSelections();
      setBatchRetryNote('');
      setBatchRetryOpen(false);
      const summaryParts: string[] = [];
      if (retryScheduledCount > 0) {
        summaryParts.push(`${retryScheduledCount} scheduled for Attempt 2/2`);
      }
      if (postponedCount > 0) {
        summaryParts.push(`${postponedCount} auto-postponed`);
      }
      onNotify?.(
        summaryParts.length > 0
          ? `Auto-Retry complete: ${summaryParts.join(' · ')}.`
          : 'No leads were updated.',
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not run batch auto-retry.');
    } finally {
      setBatchRetryBusy(false);
    }
  };

  const handleCopyPitch = async (lead: LeadContact) => {
    const pitchText = [
      `Hi ${lead.contactPerson || lead.businessName}, this is ${displayFullName} from ${agencyName}.`,
      lead.pitchAngle || `We help ${lead.category || 'brands'} grow faster with reels, ads & creative content.`,
      `Would you be open to a quick 5-minute call today?`,
    ].join(' ');
    try {
      await navigator.clipboard.writeText(pitchText);
      onNotify?.(`Pitch copied for ${lead.businessName}!`);
    } catch {
      onNotify?.('Could not copy pitch automatically.');
    }
  };

  const openQuickTalkForLead = (lead: LeadContact) => {
    setQuickTalkTarget({
      kind: 'lead',
      id: lead.id,
      businessName: lead.businessName,
      contactName: lead.contactPerson || '',
      phone: lead.phone || '',
      lead,
    });
    setQuickTalkOpen(true);
  };

  const openQuickTalkForReminder = (rem: FollowUpReminder) => {
    if (onUpdateReminder) {
      setStudyReminderId(rem.id);
      return;
    }
    setQuickTalkTarget({
      kind: 'reminder',
      id: rem.id,
      businessName: rem.businessName,
      contactName: rem.contactName || '',
      phone: rem.phone || '',
      reminder: rem,
    });
    setQuickTalkOpen(true);
  };

  const displayFullName = work.matchedProfile?.fullName || viewerName || 'Team Member';
  const initials = displayFullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase() || 'DM';

  const handleSubmitQuickLeave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddLeaveRequest || !matchedIdentity.memberId) return;
    onAddLeaveRequest({
      memberId: matchedIdentity.memberId,
      memberName: matchedIdentity.memberName,
      leaveType: lType,
      startDate: lStart,
      endDate: lEnd >= lStart ? lEnd : lStart,
      days: Math.max(0.5, Math.min(90, Number(lDays) || 1)),
      status: 'pending',
      notes: lNotes.trim(),
    });
    setLeaveModalOpen(false);
    setLNotes('');
  };

  const canSee = (sec: NavSection) => !allowedSections || allowedSections.has(sec);

  const subTabs: { id: EmployeeFieldTab; label: string; count: number; alert?: boolean }[] = [
    { id: 'leads', label: 'Lead Sheet', count: work.leads.length },
    {
      id: 'submitted',
      label: 'Sent to Owner',
      count: employeeLeadSubmissions.length,
      alert: returnedSubmissionsCount > 0,
    },
    { id: 'reminders', label: 'Follow-Ups', count: work.reminders.length },
    { id: 'attendance', label: 'Attendance', count: attendanceLogs.length },
    { id: 'hr', label: 'Leave & HR', count: visibleHrLeaves.length },
    { id: 'tasks', label: 'Deliverables', count: work.tasks.length },
    { id: 'schedule', label: 'Calendar & Time', count: work.schedule.length },
  ];

  return (
    <section
      id="home-employee-workspace"
      aria-label="Employee required working fields"
      className="studio-card overflow-hidden bg-white scroll-mt-16"
    >
      {/* Decorative Fast-Paced Employee Action Cockpit Header */}
      <div className="relative overflow-hidden bg-[#14121E] text-white p-4 sm:p-6 border-b-2 border-[#14121E] space-y-4">
        {/* Subtle decorative studio glow orbs */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-12 h-48 w-48 rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #C8FF2E 0%, transparent 70%)' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 left-1/4 h-44 w-44 rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #7C3AED 0%, transparent 70%)' }}
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-[#D7FF40] bg-gradient-to-br from-[#7C3AED] to-[#0F766E] font-display text-base font-extrabold text-white shadow-[3px_3px_0_#D7FF40] shrink-0">
              {initials}
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-bold text-white/80">
                <span className="inline-flex items-center gap-1 uppercase tracking-wider text-[#D7FF40]">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  Speed Cockpit
                </span>
                {work.matchedProfile?.designation && (
                  <span>· {work.matchedProfile.designation}</span>
                )}
                <button
                  type="button"
                  onClick={() => setActiveFieldTab('attendance')}
                  className="inline-flex items-center gap-1.5 text-[11px] font-bold hover:underline"
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      activeShift ? 'bg-[#34D399]' : 'bg-white/40'
                    }`}
                  />
                  {activeShift
                    ? `On Shift · ${getActiveShiftElapsedLabel(activeShift)}`
                    : 'Tap to Clock In'}
                </button>
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white truncate">
                {displayFullName} — Call, Talk &amp; Execute
              </h2>
              <p className="text-xs text-white/75">
                Every call auto-tracks exact date, start time &amp; duration. Dictate client notes directly into CRM.
              </p>
            </div>
          </div>

          {/* Primary Velocity Action Strip */}
          <div className="relative flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPowerDialerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3.5 py-2.5 min-h-[40px] text-xs font-extrabold text-[#14121E] shadow-[3px_3px_0_#7C3AED] hover:-translate-y-0.5 transition whitespace-nowrap"
            >
              <Zap className="h-3.5 w-3.5 fill-current" />
              Power Dialer ({work.reminders.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setQuickTalkTarget(null);
                setQuickTalkOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#6EE7B7] bg-[#0F766E] px-3.5 py-2.5 min-h-[40px] text-xs font-extrabold text-white hover:brightness-110 transition whitespace-nowrap"
            >
              <Mic className="h-3.5 w-3.5" />
              Talk &amp; Note
            </button>
            {onSubmitLeadToOwner && (
              <button
                type="button"
                onClick={() => {
                  setSendLeadInitial(null);
                  setEditingSubmission(null);
                  setSendLeadOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#C4B5FD] bg-[#7C3AED] px-3.5 py-2.5 min-h-[40px] text-xs font-extrabold text-white hover:brightness-110 transition whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                Send Lead to Owner
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCallStats((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 min-h-[40px] text-xs font-bold transition whitespace-nowrap ${
                showCallStats
                  ? 'border-[#D7FF40] bg-white/20 text-[#D7FF40]'
                  : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Call Logs
            </button>
            {canSee('discuss') && (
              <button
                type="button"
                onClick={() => onOpenApp('discuss')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2 min-h-[40px] text-xs font-bold text-white hover:bg-white/20 transition whitespace-nowrap"
              >
                <MessageSquare className="h-3.5 w-3.5 text-[#D7FF40]" />
                Discuss
              </button>
            )}
            {canSee('hr') && (
              <button
                type="button"
                onClick={() => onOpenApp('hr')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2 min-h-[40px] text-xs font-bold text-white hover:bg-white/20 transition whitespace-nowrap"
              >
                <Trophy className="h-3.5 w-3.5 text-[#D7FF40]" />
                My Profile
              </button>
            )}
          </div>
        </div>

        {/* Live Timed Call Active Strip */}
        {activeSession && (
          <div className="relative rounded-xl border border-[#D7FF40] bg-[#D7FF40]/15 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 text-xs">
              <PhoneCall className="h-4 w-4 text-[#D7FF40] shrink-0" />
              <span className="font-extrabold text-white truncate">
                Call Tracking: {activeSession.businessName}
              </span>
              <span className="text-white/75 hidden sm:inline">
                · Started {toLocalTimeHm(activeSession.startedAtMs)}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono text-sm font-extrabold tabular-nums text-[#D7FF40]">
                {formatCallDuration(elapsedSeconds)}
              </span>
              <button
                type="button"
                onClick={openPromptNow}
                className="rounded-lg bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95"
              >
                Log Note
              </button>
            </div>
          </div>
        )}

        {/* 5 High-Velocity KPI Focus Counters */}
        <div className="relative grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <button
            type="button"
            onClick={() => setActiveFieldTab('leads')}
            className="rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-left hover:bg-white/15 hover:-translate-y-0.5 transition"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/70">
              Active Leads
            </div>
            <div className="font-mono text-xl font-extrabold text-[#D7FF40] tabular-nums mt-0.5">
              {work.allActiveLeadsCount}
            </div>
            <div className="text-[11px] text-white/70 truncate">1-tap timed dial</div>
          </button>

          <button
            type="button"
            onClick={() => setActiveFieldTab('reminders')}
            className="rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-left hover:bg-white/15 hover:-translate-y-0.5 transition"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/70">
              Callbacks Due
            </div>
            <div className="font-mono text-xl font-extrabold text-[#FDE047] tabular-nums mt-0.5">
              {work.dueRemindersCount}
            </div>
            <div className="text-[11px] text-white/70 truncate">Queue ready to dial</div>
          </button>

          <button
            type="button"
            onClick={() => setShowCallStats(true)}
            className="rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-left hover:bg-white/15 hover:-translate-y-0.5 transition"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/70">
              Calls &amp; Talk Time
            </div>
            <div className="font-mono text-xl font-extrabold text-[#6EE7B7] tabular-nums mt-0.5">
              {callStats.todayCalls}
              <span className="ml-1.5 text-xs font-semibold text-white/80">
                {formatCompactTalkTime(callStats.todayTalkSeconds)}
              </span>
            </div>
            <div className="text-[11px] text-white/70 truncate">
              {callStats.totalCalls} total logged
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveFieldTab('tasks')}
            className="rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-left hover:bg-white/15 hover:-translate-y-0.5 transition"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/70">
              Deliverables
            </div>
            <div className="font-mono text-xl font-extrabold text-white tabular-nums mt-0.5">
              {work.openTasksCount}
            </div>
            <div className="text-[11px] text-white/70 truncate">Open work items</div>
          </button>

          <button
            type="button"
            onClick={() => setActiveFieldTab('schedule')}
            className="col-span-2 sm:col-span-1 rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-left hover:bg-white/15 hover:-translate-y-0.5 transition"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/70">
              Logged Hours
            </div>
            <div className="font-mono text-xl font-extrabold text-[#A78BFA] tabular-nums mt-0.5">
              {work.myHoursTotal}h
            </div>
            <div className="text-[11px] text-white/70 truncate">
              {work.upcomingScheduleCount} events scheduled
            </div>
          </button>
        </div>

        {/* Daily Goal Pace Progress Strip */}
        <div className="relative rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-bold text-white/85">
            <span>
              Daily Pace:{' '}
              <strong className="font-mono text-[#D7FF40] tabular-nums">{dailyGoal.overallPct}%</strong>
            </span>
            <span>
              Calls:{' '}
              <strong className="font-mono text-[#6EE7B7] tabular-nums">
                {callStats.todayCalls}/{dailyGoal.callGoal}
              </strong>
            </span>
            <span>
              Leads Sent:{' '}
              <strong className="font-mono text-[#C4B5FD] tabular-nums">
                {leadsSentTodayCount}/{dailyGoal.leadGoal}
              </strong>
            </span>
            {returnedSubmissionsCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveFieldTab('submitted')}
                className="inline-flex items-center gap-1 rounded-md bg-[#FFE4E6] px-2 py-0.5 text-[10px] font-extrabold text-[#9F1239]"
              >
                <CornerUpLeft className="h-3 w-3" />
                {returnedSubmissionsCount} returned by owner
              </button>
            )}
          </div>
          <div className="w-full sm:w-52 h-2 rounded-full bg-white/15 overflow-hidden shrink-0">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#D7FF40] via-[#34D399] to-[#A78BFA] transition-all duration-500"
              style={{ width: `${dailyGoal.overallPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Synced Important Notice & Priority Bar (Owner Notes Live Sync) */}
      <EmployeeNoticePriorityBar
        ownerNotes={ownerNotes}
        onReplyOwnerNote={onReplyOwnerNote}
        onJumpToAllNotices={onJumpToAllNotices}
      />

      {/* Sub-Tabs, Scope Toggle & Search — full-width wrapping row so zero tabs clip or hide */}
      <div className="px-3.5 py-3 sm:px-5 bg-[#F5F2EB] border-b-2 border-[#14121E] flex flex-col gap-2.5">
        <div
          role="tablist"
          aria-label="Employee required working field sections"
          className="flex flex-wrap items-center gap-1 rounded-xl border-2 border-[#14121E] bg-white p-1.5"
        >
          {subTabs.map((tab) => {
            const active = activeFieldTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveFieldTab(tab.id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition whitespace-nowrap inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'text-[#14121E] hover:bg-[#F5F2EB]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-85">
                  ({tab.count})
                </span>
                {tab.alert && (
                  <span
                    className="h-2 w-2 rounded-full bg-[#E11D48] shrink-0"
                    aria-label="Action needed"
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border-2 border-[#14121E] bg-white p-0.5 self-start shrink-0">
            <button
              type="button"
              onClick={() => setOnlyMine(false)}
              className={`rounded-lg px-2.5 py-1 text-xs font-extrabold transition whitespace-nowrap ${
                !onlyMine ? 'bg-[#14121E] text-[#D7FF40]' : 'text-[#14121E]'
              }`}
            >
              All Team Queue
            </button>
            <button
              type="button"
              onClick={() => setOnlyMine(true)}
              className={`rounded-lg px-2.5 py-1 text-xs font-extrabold transition whitespace-nowrap ${
                onlyMine ? 'bg-[#14121E] text-[#D7FF40]' : 'text-[#14121E]'
              }`}
            >
              Assigned to Me
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#58546B]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search required fields..."
              aria-label="Search employee working fields"
              className="studio-input !pl-8 !pr-8 !py-1.5 text-xs bg-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#58546B] hover:text-[#14121E]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="p-3.5 sm:p-5 space-y-4">
        {/* Toggleable Live Call Stats & Timing Log Strip */}
        {(showCallStats || activeFieldTab === 'reminders') && callStats.totalCalls > 0 && (
          <CallStatsStrip reminders={followUpReminders} todayIso={todayIso} />
        )}

        {/* Prominent Batch Action Bar when leads / follow-ups are selected */}
        {(onSubmitLeadToOwner || canAutoRetry) && totalSelectedCount > 0 && (
          <div
            role="region"
            aria-label="Selected leads batch actions"
            className="rounded-xl border-2 border-[#14121E] bg-[#14121E] text-white px-3.5 py-2.5 shadow-[3px_3px_0_#D7FF40] flex flex-wrap items-center justify-between gap-2.5"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex h-6 min-w-[24px] items-center justify-center rounded-md bg-[#D7FF40] px-1.5 font-mono text-xs font-extrabold text-[#14121E] tabular-nums">
                {totalSelectedCount}
              </span>
              <span className="font-extrabold">
                lead{totalSelectedCount === 1 ? '' : 's'} selected
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={clearAllSelections}
                className="rounded-lg border border-white/30 bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-white/20"
              >
                Clear
              </button>
              {canAutoRetry && (
                <button
                  type="button"
                  onClick={() => setBatchRetryOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border-2 border-[#FCA5A5] bg-[#DC2626] px-3 py-1.5 text-xs font-extrabold text-white hover:brightness-110"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                  Disconnected? Auto-Postpone ({totalSelectedCount})
                </button>
              )}
              {onSubmitLeadToOwner && (
                <button
                  type="button"
                  onClick={() => setBatchModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border-2 border-[#D7FF40] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:brightness-95"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send Selected ({totalSelectedCount}) to Owner
                </button>
              )}
            </div>
          </div>
        )}

        {activeFieldTab === 'leads' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-[#58546B] font-medium">
                Required calling &amp; outreach fields:{' '}
                <strong className="text-[#14121E]">
                  {EMPLOYEE_REQUIRED_LEAD_FIELDS.join(' · ')}
                </strong>
              </div>
              {canSee('crm') && (
                <button
                  type="button"
                  onClick={() => (onOpenCrmTab ? onOpenCrmTab('sheet') : onOpenApp('crm'))}
                  className="inline-flex items-center gap-1 font-extrabold text-[#6D28D9] hover:underline whitespace-nowrap"
                >
                  Open Full Lead Datasheet
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Quick Lead Filter Chips + Select Called Leads */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${work.leads.length})` },
                    { id: 'called', label: `Called (${calledLeads.length})` },
                    { id: 'hot', label: 'Hot / Follow-Up' },
                    { id: 'needs_call', label: 'Needs Call' },
                    { id: 'sent', label: `Sent to Owner (${submissionByLeadId.size})` },
                  ] as { id: LeadQuickFilter; label: string }[]
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setLeadQuickFilter(chip.id)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                      leadQuickFilter === chip.id
                        ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                        : 'border-[#14121E]/25 bg-white text-[#14121E] hover:bg-[#F5F2EB]'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              {onSubmitLeadToOwner && calledLeads.length > 0 && (
                <button
                  type="button"
                  onClick={handleSelectAllCalledLeads}
                  className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#FEF08A] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Select All Called ({calledLeads.length})
                </button>
              )}
            </div>

            {filteredLeads.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF8F2] p-6 text-center space-y-2">
                <Briefcase className="h-6 w-6 text-[#7C3AED] mx-auto" />
                <p className="font-display text-sm font-extrabold text-[#14121E]">
                  No active leads match this filter
                </p>
                <p className="text-xs text-[#58546B]">
                  {onlyMine
                    ? 'Switch to "All Team Queue" or add leads assigned to your name in the Lead Datasheet.'
                    : 'Upload a PDF or add leads in the Lead Datasheet to see all calling & pitch fields here.'}
                </p>
              </div>
            ) : (
              <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {filteredLeads.slice(0, leadVisibleLimit).map((lead) => {
                  const telHref = buildSafeTelHref(lead.phone);
                  const waDigits = normalizeLeadWhatsappDigits(lead.phone || '');
                  const existingSub = submissionByLeadId.get(lead.id);
                  const isCalled = hasRecordedCallForLead(lead, followUpReminders);
                  const callInfo = getLatestCallSummaryForLead(lead, followUpReminders);
                  const primaryLeadReminder = getMatchingRemindersForLead(
                    lead,
                    followUpReminders,
                  )[0];
                  const leadAttempt = primaryLeadReminder
                    ? computeAttemptStatus(primaryLeadReminder)
                    : null;
                  const isSelected = selectedLeadIds.has(lead.id);
                  const alreadyPending = isSubmissionAlreadyPendingForLead(
                    lead.id,
                    lead.businessName,
                    employeeLeadSubmissions,
                  );
                  const waHref = waDigits
                    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
                        `Hi ${lead.contactPerson || lead.businessName}, reaching out from ${agencyName}!`,
                      )}`
                    : null;
                  const topBarColor =
                    lead.status === 'converted'
                      ? '#0D9488'
                      : lead.status === 'qualified'
                        ? '#7C3AED'
                        : lead.status === 'follow_up'
                          ? '#D97706'
                          : lead.status === 'contacted'
                            ? '#0284C7'
                            : '#14121E';
                  return (
                    <article
                      key={lead.id}
                      className={`rounded-xl border-2 overflow-hidden transition ${
                        isSelected
                          ? 'border-[#7C3AED] bg-[#F5F3FF] shadow-[3px_3px_0_#7C3AED]'
                          : 'border-[#14121E] bg-[#FFFDF8] shadow-[3px_3px_0_#14121E] hover:-translate-y-0.5'
                      }`}
                    >
                      <div className="h-1.5 w-full" style={{ backgroundColor: topBarColor }} />
                      <div className="p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            {(onSubmitLeadToOwner || canAutoRetry) && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                disabled={alreadyPending && !canAutoRetry}
                                onChange={() => toggleLeadSelected(lead.id)}
                                aria-label={`Select ${lead.businessName} for batch actions`}
                                title={
                                  alreadyPending && !canAutoRetry
                                    ? 'Already pending in Owner Review Box'
                                    : 'Select for Owner Review or Auto-Postpone'
                                }
                                className="mt-0.5 h-4 w-4 shrink-0 rounded border-2 border-[#14121E] accent-[#7C3AED] cursor-pointer disabled:opacity-40"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <h3 className="font-display text-sm font-extrabold text-[#14121E] truncate">
                                  {lead.businessName}
                                </h3>
                                {isCalled && (
                                  <span className="inline-flex items-center gap-1 rounded border border-[#16A34A]/50 bg-[#DCFCE7] px-1.5 py-0.5 text-[10px] font-extrabold text-[#166534] whitespace-nowrap">
                                    <PhoneCall className="h-2.5 w-2.5" />
                                    {callInfo.callCount > 0
                                      ? `Called ${callInfo.callCount}x${
                                          callInfo.totalDurationSec > 0
                                            ? ` · ${formatShortDuration(callInfo.totalDurationSec)}`
                                            : ''
                                        }`
                                      : 'Called'}
                                  </span>
                                )}
                                {leadAttempt?.isReadyForSecondAttempt && (
                                  <span className="inline-flex items-center gap-1 rounded border border-[#D97706] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-extrabold text-[#92400E] whitespace-nowrap">
                                    <RotateCcw className="h-2.5 w-2.5" />
                                    Attempt 2/2 Due
                                  </span>
                                )}
                                {leadAttempt?.isAutoPostponed && (
                                  <span className="inline-flex items-center gap-1 rounded border border-[#7C3AED]/60 bg-[#EDE9FE] px-1.5 py-0.5 text-[10px] font-extrabold text-[#5B21B6] whitespace-nowrap">
                                    <PhoneOff className="h-2.5 w-2.5" />
                                    Auto-Postponed
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-semibold text-[#58546B] truncate">
                                {lead.contactPerson || 'Owner / Decision Maker'}
                                {lead.category ? ` · ${lead.category}` : ''}
                                {lead.generatedBy ? ` · Rep: ${lead.generatedBy}` : ''}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <select
                              aria-label={`Update status for ${lead.businessName}`}
                              value={lead.status}
                              onChange={(e) =>
                                void onUpdateLeadStatus(lead.id, e.target.value as LeadContactStatus)
                              }
                              className={`rounded-lg border-2 border-[#14121E] px-2 py-1 text-[11px] font-extrabold shrink-0 ${LEAD_STATUS_BADGE[lead.status]}`}
                            >
                              {LEAD_CONTACT_STATUSES.map((st) => (
                                <option key={st.value} value={st.value}>
                                  {st.label}
                                </option>
                              ))}
                            </select>
                            {onDeleteLeadContact && (
                              <ConfirmDeleteButton
                                ariaLabel={`Delete lead ${lead.businessName}`}
                                onConfirm={() => onDeleteLeadContact(lead.id)}
                                size="xs"
                              />
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border border-[#14121E]/15 bg-white p-2.5 text-xs">
                          <div>
                            <span className="block text-[10px] font-extrabold uppercase text-[#58546B]">
                              Phone
                            </span>
                            <span className="font-mono font-bold text-[#14121E] tabular-nums truncate block mt-0.5">
                              {lead.phone || '—'}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] font-extrabold uppercase text-[#58546B]">
                              Area / Follow-Up
                            </span>
                            <span className="mt-0.5 inline-flex items-center gap-1 font-semibold text-[#14121E] truncate max-w-full">
                              <MapPin className="h-3 w-3 text-[#FF5C35] shrink-0" />
                              {lead.area || '—'}
                              {lead.followUpDate ? ` · ${lead.followUpDate}` : ''}
                            </span>
                          </div>
                        </div>

                        {/* Fast Action Strip: Tracked Call · Voice/Client Note · WhatsApp */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {telHref && (
                            <a
                              href={telHref}
                              data-call-business={lead.businessName}
                              data-call-contact={lead.contactPerson || ''}
                              data-call-lead-id={lead.id}
                              onClick={() => {
                                startActiveCallSession({
                                  businessName: lead.businessName,
                                  contactName: lead.contactPerson || '',
                                  phone: lead.phone,
                                  leadId: lead.id,
                                  source: 'lead_sheet',
                                });
                                onLogCallClick?.(lead.businessName);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#16A34A] px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:brightness-105 transition whitespace-nowrap"
                            >
                              <PhoneCall className="h-3 w-3" />
                              Call &amp; Track
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => openQuickTalkForLead(lead)}
                            className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#EDE9FE] px-2.5 py-1.5 text-[11px] font-extrabold text-[#5B21B6] hover:bg-[#DDD6FE] transition whitespace-nowrap"
                          >
                            <Mic className="h-3 w-3" />
                            Talk &amp; Note
                          </button>
                          {canAutoRetry && (
                            <button
                              type="button"
                              onClick={() => {
                                setAutoRetryTarget({
                                  lead,
                                  reminder: primaryLeadReminder,
                                });
                                setAutoRetryNote('');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#FEE2E2] px-2.5 py-1.5 text-[11px] font-extrabold text-[#991B1B] hover:bg-[#FECACA] transition whitespace-nowrap"
                            >
                              <PhoneOff className="h-3 w-3" />
                              Disconnected / 2x
                            </button>
                          )}
                          {waHref && (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#CCFBF1] px-2.5 py-1.5 text-[11px] font-extrabold text-[#0F766E] hover:brightness-95 transition whitespace-nowrap"
                            >
                              <MessageCircle className="h-3 w-3" />
                              WhatsApp
                            </a>
                          )}
                          {onSubmitLeadToOwner && (
                            <button
                              type="button"
                              onClick={() => {
                                setSendLeadInitial(lead);
                                setEditingSubmission(null);
                                setSendLeadOpen(true);
                              }}
                              className={`inline-flex items-center gap-1 rounded-lg border-2 px-2.5 py-1.5 text-[11px] font-extrabold transition whitespace-nowrap ${
                                existingSub
                                  ? SUBMISSION_STATUS_META[existingSub.status].badgeClass
                                  : 'border-[#14121E] bg-[#FEF08A] text-[#14121E] hover:brightness-95'
                              }`}
                            >
                              <Send className="h-3 w-3" />
                              {existingSub
                                ? SUBMISSION_STATUS_META[existingSub.status].shortLabel
                                : 'Send to Owner'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleCopyPitch(lead)}
                            aria-label={`Copy pitch for ${lead.businessName}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#14121E]/25 bg-white px-2 py-1.5 text-[11px] font-bold text-[#14121E] hover:bg-[#F5F2EB] transition whitespace-nowrap"
                          >
                            <Copy className="h-3 w-3" />
                            Pitch
                          </button>
                        </div>

                        {(lead.pitchAngle || lead.companyAbout || lead.notes) && (
                          <div className="space-y-1 text-xs">
                            {lead.pitchAngle && (
                              <div className="rounded-lg border border-[#7C3AED]/25 bg-[#F5F3FF] px-2.5 py-1.5 text-[#14121E]">
                                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-[#6D28D9] mr-1.5">
                                  <Lightbulb className="h-3 w-3" />
                                  Pitch:
                                </span>
                                <span className="font-medium">{lead.pitchAngle}</span>
                              </div>
                            )}
                            {(lead.notes || lead.companyAbout) && (
                              <p className="text-[11px] text-[#58546B] line-clamp-2 whitespace-pre-line">
                                {lead.notes || lead.companyAbout}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
              {filteredLeads.length > leadVisibleLimit && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setLeadVisibleLimit(filteredLeads.length)}
                    className="rounded-xl border-2 border-[#14121E] bg-white px-4 py-2 text-xs font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition"
                  >
                    Show All {filteredLeads.length} Leads ({filteredLeads.length - leadVisibleLimit} more)
                  </button>
                </div>
              )}
              </>
            )}
          </div>
        )}

        {activeFieldTab === 'submitted' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-[#58546B] font-medium">
                <Inbox className="h-4 w-4 text-[#7C3AED]" />
                <span>
                  Leads sent from here land in the{' '}
                  <strong className="text-[#14121E]">Owner Review Box</strong>. Owners confirm and
                  route them to Follow-Ups or the Sales Pipeline.
                </span>
              </div>
              {onSubmitLeadToOwner && (
                <button
                  type="button"
                  onClick={() => {
                    setSendLeadInitial(null);
                    setEditingSubmission(null);
                    setSendLeadOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Send New Lead
                </button>
              )}
            </div>

            {visibleSubmissions.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF8F2] p-6 text-center space-y-2">
                <Inbox className="h-6 w-6 text-[#7C3AED] mx-auto" />
                <p className="font-display text-sm font-extrabold text-[#14121E]">
                  No leads sent to owner yet
                </p>
                <p className="text-xs text-[#58546B]">
                  Use &ldquo;Send Lead to Owner&rdquo; to submit a hot lead or forward any lead from
                  your Lead Sheet for owner review.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {visibleSubmissions.map((sub) => {
                  const meta = SUBMISSION_STATUS_META[sub.status];
                  const canResubmit =
                    (sub.status === 'returned' || sub.status === 'pending_review') &&
                    (!viewerEmail ||
                      sub.submittedByEmail.toLowerCase() === viewerEmail.toLowerCase());
                  return (
                    <article
                      key={sub.id}
                      className="rounded-xl border-2 border-[#14121E] bg-[#FFFDF8] p-3.5 space-y-2 shadow-[2px_2px_0_#14121E]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-display text-sm font-extrabold text-[#14121E] truncate">
                            {sub.businessName}
                          </h3>
                          <div className="text-[11px] text-[#58546B]">
                            {[sub.contactPerson, sub.phone, sub.area].filter(Boolean).join(' · ') ||
                              'No contact details'}
                          </div>
                        </div>
                        <span
                          className={`rounded-lg border px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap shrink-0 ${meta.badgeClass}`}
                        >
                          {meta.shortLabel}
                        </span>
                      </div>
                      {sub.notes && (
                        <p className="text-xs text-[#2B2639] line-clamp-2">{sub.notes}</p>
                      )}
                      {sub.ownerNote && (
                        <div className="rounded-lg border border-[#7C3AED]/30 bg-[#EDE9FE] px-2.5 py-1.5 text-[11px] font-semibold text-[#4C1D95]">
                          Owner Note: {sub.ownerNote}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#58546B] pt-1 border-t border-[#14121E]/10">
                        <span>
                          Sent by <strong className="text-[#14121E]">{sub.submittedByName}</strong> ·{' '}
                          {sub.submittedAtIso.slice(0, 10)}
                        </span>
                        {canResubmit && onResubmitLeadToOwner && (
                          <button
                            type="button"
                            onClick={() => {
                              setSendLeadInitial(null);
                              setEditingSubmission(sub);
                              setSendLeadOpen(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E]"
                          >
                            Edit &amp; Re-send
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeFieldTab === 'reminders' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-[#58546B] font-medium">
                <span
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                    isOwnerView
                      ? 'border-[#14121E] bg-[#D7FF40] text-[#14121E]'
                      : 'border-[#2563EB]/40 bg-[#DBEAFE] text-[#1D4ED8]'
                  }`}
                >
                  {isOwnerView ? (
                    <>Owner Management View</>
                  ) : (
                    <>
                      <Lock className="h-3 w-3" />
                      Owner-Managed · Visible to You
                    </>
                  )}
                </span>
                <span>
                  {isOwnerView
                    ? 'You can complete, reschedule, and manage all follow-ups here.'
                    : 'View all owner follow-ups live, dial with timing, and add call notes.'}
                </span>
              </div>
              {canSee('crm') && (
                <button
                  type="button"
                  onClick={() => (onOpenCrmTab ? onOpenCrmTab('reminders') : onOpenApp('crm'))}
                  className="inline-flex items-center gap-1 font-extrabold text-[#6D28D9] hover:underline whitespace-nowrap"
                >
                  Open All Reminders
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Quick Follow-Up Filter + Select Called */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setReminderQuickFilter('all')}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                    reminderQuickFilter === 'all'
                      ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                      : 'border-[#14121E]/25 bg-white text-[#14121E] hover:bg-[#F5F2EB]'
                  }`}
                >
                  All ({work.reminders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setReminderQuickFilter('called')}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                    reminderQuickFilter === 'called'
                      ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                      : 'border-[#14121E]/25 bg-white text-[#14121E] hover:bg-[#F5F2EB]'
                  }`}
                >
                  Called ({calledReminders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setReminderQuickFilter('retry_due')}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                    reminderQuickFilter === 'retry_due'
                      ? 'border-[#14121E] bg-[#D97706] text-white'
                      : 'border-[#D97706]/50 bg-[#FEF3C7] text-[#92400E] hover:bg-[#FDE68A]'
                  }`}
                >
                  <RotateCcw className="h-3 w-3" />
                  Retry 2/2 Due ({retryDueReminders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setReminderQuickFilter('postponed')}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                    reminderQuickFilter === 'postponed'
                      ? 'border-[#14121E] bg-[#7C3AED] text-white'
                      : 'border-[#7C3AED]/40 bg-[#EDE9FE] text-[#5B21B6] hover:bg-[#DDD6FE]'
                  }`}
                >
                  <PhoneOff className="h-3 w-3" />
                  Postponed ({postponedReminders.length})
                </button>
              </div>
              {onSubmitLeadToOwner && calledReminders.length > 0 && (
                <button
                  type="button"
                  onClick={handleSelectAllCalledReminders}
                  className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#FEF08A] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Select All Called ({calledReminders.length})
                </button>
              )}
            </div>

            {filteredReminders.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF8F2] p-6 text-center text-xs font-medium text-[#58546B]">
                {reminderQuickFilter === 'called'
                  ? 'No called follow-ups logged yet.'
                  : reminderQuickFilter === 'retry_due'
                    ? 'No leads waiting for Attempt 2/2 right now.'
                    : reminderQuickFilter === 'postponed'
                      ? 'No auto-postponed leads right now.'
                      : 'No pending call reminders right now.'}
              </div>
            ) : (
              <>
              <div className="space-y-2.5">
                {filteredReminders.slice(0, reminderVisibleLimit).map((rem) => {
                  const telHref = buildSafeTelHref(rem.phone);
                  const isCalled = hasRecordedCallForReminder(rem);
                  const remCallInfo = getCallSummaryFromReminders([rem]);
                  const attemptStatus = computeAttemptStatus(rem);
                  const isSelected = selectedReminderIds.has(rem.id);
                  const alreadyPending = isSubmissionAlreadyPendingForLead(
                    rem.leadId || '',
                    rem.businessName,
                    employeeLeadSubmissions,
                  );
                  return (
                    <div
                      key={rem.id}
                      className={`rounded-xl border-2 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                        isSelected
                          ? 'border-[#7C3AED] bg-[#F5F3FF]'
                          : 'border-[#14121E] bg-[#FFFDF8]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {(onSubmitLeadToOwner || canAutoRetry) && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={alreadyPending && !canAutoRetry}
                            onChange={() => toggleReminderSelected(rem.id)}
                            aria-label={`Select follow-up ${rem.businessName} for batch actions`}
                            title={
                              alreadyPending && !canAutoRetry
                                ? 'Already pending in Owner Review Box'
                                : 'Select for Owner Review or Auto-Postpone'
                            }
                            className="mt-0.5 h-4 w-4 shrink-0 rounded border-2 border-[#14121E] accent-[#7C3AED] cursor-pointer disabled:opacity-40"
                          />
                        )}
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-sm font-extrabold text-[#14121E]">
                              {rem.businessName}
                            </span>
                            <span className="rounded border border-[#14121E] bg-[#FEF08A] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#14121E] tabular-nums">
                              {rem.followUpDate} {rem.followUpTime}
                            </span>
                            {isCalled && (
                              <span className="inline-flex items-center gap-1 rounded border border-[#16A34A]/50 bg-[#DCFCE7] px-1.5 py-0.5 text-[10px] font-extrabold text-[#166534]">
                                <PhoneCall className="h-2.5 w-2.5" />
                                Called {remCallInfo.callCount}x
                                {remCallInfo.totalDurationSec > 0
                                  ? ` · ${formatShortDuration(remCallInfo.totalDurationSec)}`
                                  : ''}
                              </span>
                            )}
                            {attemptStatus.isReadyForSecondAttempt && (
                              <span className="inline-flex items-center gap-1 rounded border border-[#D97706] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-extrabold text-[#92400E]">
                                <RotateCcw className="h-2.5 w-2.5" />
                                Attempt 2/2 Due
                              </span>
                            )}
                            {attemptStatus.isAutoPostponed && (
                              <span className="inline-flex items-center gap-1 rounded border border-[#7C3AED]/60 bg-[#EDE9FE] px-1.5 py-0.5 text-[10px] font-extrabold text-[#5B21B6]">
                                <PhoneOff className="h-2.5 w-2.5" />
                                Auto-Postponed
                              </span>
                            )}
                            {alreadyPending && (
                              <span className="rounded border border-[#CA8A04] bg-[#FEF08A] px-1.5 py-0.5 text-[10px] font-extrabold text-[#854D0E]">
                                Pending Owner Review
                              </span>
                            )}
                            {rem.priority === 'urgent' && (
                              <span className="rounded border border-[#14121E] bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-extrabold text-white uppercase">
                                Urgent
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#58546B]">
                            Contact: <strong className="text-[#14121E]">{rem.contactName || '—'}</strong> ·{' '}
                            Phone: <span className="font-mono font-bold text-[#14121E]">{rem.phone || '—'}</span> ·{' '}
                            Rep: <strong className="text-[#14121E]">{rem.assignedTo || 'Team'}</strong>
                          </div>
                        {rem.clientRemarks && (
                          <div className="text-xs text-[#14121E]">
                            <span className="font-bold text-[#6D28D9]">Client Remarks:</span>{' '}
                            {rem.clientRemarks}
                          </div>
                        )}
                        {rem.nextAction && (
                          <div className="text-xs text-[#322E44]">
                            <span className="font-bold">Next Action:</span> {rem.nextAction}
                          </div>
                        )}
                        {onUpdateReminderVisitStatus && (
                          <div className="pt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#58546B] mr-0.5">
                              Client Visit:
                            </span>
                            {CLIENT_VISIT_STATUSES.map((vs) => {
                              const active = rem.visitStatus === vs.value;
                              const nextStatus: ClientVisitStatus = active ? 'none' : vs.value;
                              const Icon =
                                vs.value === 'going_to_visit'
                                  ? Navigation
                                  : vs.value === 'on_visit'
                                    ? MapPin
                                    : CheckCheck;
                              const activeCls =
                                vs.value === 'going_to_visit'
                                  ? 'border-[#14121E] bg-[#DBEAFE] text-[#1D4ED8]'
                                  : vs.value === 'on_visit'
                                    ? 'border-[#14121E] bg-[#FEF08A] text-[#92400E]'
                                    : 'border-[#14121E] bg-[#DCFCE7] text-[#166534]';
                              return (
                                <button
                                  key={vs.value}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() =>
                                    void onUpdateReminderVisitStatus(rem.id, nextStatus)
                                  }
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-extrabold transition ${
                                    active
                                      ? activeCls
                                      : 'border-[#14121E]/25 bg-white text-[#14121E] hover:border-[#14121E]'
                                  }`}
                                >
                                  <Icon className="w-3 h-3" />
                                  {vs.label}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {telHref && (
                          <a
                            href={telHref}
                            data-call-business={rem.businessName}
                            data-call-contact={rem.contactName || ''}
                            data-call-reminder-id={rem.id}
                            onClick={() => {
                              startActiveCallSession({
                                businessName: rem.businessName,
                                contactName: rem.contactName || '',
                                phone: rem.phone || '',
                                reminderId: rem.id,
                                source: 'employee_work',
                              });
                              onLogCallClick?.(rem.businessName);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#16A34A] px-2.5 py-1.5 text-xs font-extrabold text-white whitespace-nowrap"
                          >
                            <PhoneCall className="h-3.5 w-3.5" />
                            Call &amp; Track
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => openQuickTalkForReminder(rem)}
                          className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#EDE9FE] px-2.5 py-1.5 text-xs font-extrabold text-[#5B21B6] hover:bg-[#DDD6FE] whitespace-nowrap"
                        >
                          <Mic className="h-3.5 w-3.5" />
                          Notes ({rem.callUpdates?.length || 0})
                        </button>
                        {canAutoRetry && (
                          <button
                            type="button"
                            onClick={() => {
                              setAutoRetryTarget({ reminder: rem });
                              setAutoRetryNote('');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#FEE2E2] px-2.5 py-1.5 text-xs font-extrabold text-[#991B1B] hover:bg-[#FECACA] whitespace-nowrap"
                          >
                            <PhoneOff className="h-3.5 w-3.5" />
                            Disconnected / 2x
                          </button>
                        )}
                        {isOwnerView && (
                          <button
                            type="button"
                            onClick={() => void onCompleteReminder(rem.id)}
                            className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-1.5 text-xs font-extrabold text-[#14121E] whitespace-nowrap"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Done
                          </button>
                        )}
                        {isOwnerView && onDeleteReminder && (
                          <ConfirmDeleteButton
                            ariaLabel={`Delete reminder ${rem.businessName}`}
                            onConfirm={() => onDeleteReminder(rem.id)}
                            size="xs"
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {filteredReminders.length > reminderVisibleLimit && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setReminderVisibleLimit(filteredReminders.length)}
                    className="rounded-xl border-2 border-[#14121E] bg-white px-4 py-2 text-xs font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition"
                  >
                    Show All {filteredReminders.length} Follow-Ups ({filteredReminders.length - reminderVisibleLimit} more)
                  </button>
                </div>
              )}
              </>
            )}
          </div>
        )}

        {activeFieldTab === 'tasks' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-[#58546B] font-medium">
                Required project fields:{' '}
                <strong className="text-[#14121E]">
                  {EMPLOYEE_REQUIRED_TASK_FIELDS.join(' · ')}
                </strong>
              </div>
              {canSee('deliverables') && (
                <button
                  type="button"
                  onClick={() => onOpenApp('deliverables')}
                  className="inline-flex items-center gap-1 font-extrabold text-[#6D28D9] hover:underline whitespace-nowrap"
                >
                  Open Projects Board
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {work.tasks.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF8F2] p-6 text-center text-xs font-medium text-[#58546B]">
                <KanbanSquare className="h-6 w-6 text-[#0D9488] mx-auto mb-1.5" />
                No open deliverables or tasks matching your filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {work.tasks.slice(0, 12).map((task) => (
                  <article
                    key={task.id}
                    className="rounded-xl border-2 border-[#14121E] bg-[#FFFDF8] p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-display text-sm font-extrabold text-[#14121E] truncate">
                          {task.title}
                        </h3>
                        <div className="text-[11px] font-bold text-[#6D28D9]">
                          {task.clientName || 'Internal'} · {task.deliverableType}
                        </div>
                      </div>
                      <select
                        aria-label={`Update stage for ${task.title}`}
                        value={task.status}
                        onChange={(e) =>
                          void onUpdateTaskStatus(task.id, e.target.value as TaskStatus)
                        }
                        className="rounded-lg border-2 border-[#14121E] bg-white px-2 py-1 text-[11px] font-extrabold text-[#14121E] shrink-0"
                      >
                        {TASK_STATUSES.map((st) => (
                          <option key={st.value} value={st.value}>
                            {st.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#58546B]">
                      <span>
                        Assignee: <strong className="text-[#14121E]">{task.assignee}</strong>
                      </span>
                      <span className="font-mono tabular-nums">
                        Due: <strong className="text-[#14121E]">{task.dueDate || '—'}</strong>
                      </span>
                      <span className="uppercase font-extrabold text-[#14121E]">
                        {task.priority}
                      </span>
                      {task.estimatedHours > 0 && (
                        <span className="font-mono tabular-nums">{task.estimatedHours}h</span>
                      )}
                    </div>

                    {task.notes && (
                      <p className="text-[11px] text-[#322E44] line-clamp-2">{task.notes}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {task.assetUrl && isSafeHttpUrl(task.assetUrl) ? (
                        <a
                          href={task.assetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#0D9488] hover:underline"
                        >
                          Open Working Asset
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <span />
                      )}
                      {onDeleteTask && (
                        <ConfirmDeleteButton
                          ariaLabel={`Delete deliverable ${task.title}`}
                          onConfirm={() => onDeleteTask(task.id)}
                          size="xs"
                        />
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {activeFieldTab === 'schedule' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {canSee('time') && (
                <button
                  type="button"
                  onClick={() => onOpenApp('time')}
                  className="rounded-xl border-2 border-[#14121E] bg-[#FFFBF4] p-4 text-left hover:bg-[#D7FF40]/30 transition flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-[11px] font-extrabold uppercase text-[#58546B]">
                      Timesheet Tracker
                    </div>
                    <div className="font-display text-base font-extrabold text-[#14121E]">
                      {work.myHoursTotal} Hours Logged
                    </div>
                    <div className="text-xs text-[#58546B]">
                      Open Timesheets to log daily work hours
                    </div>
                  </div>
                  <Clock className="h-5 w-5 text-[#0284C7] shrink-0" />
                </button>
              )}

              {canSee('calendar') && (
                <button
                  type="button"
                  onClick={() => onOpenApp('calendar')}
                  className="rounded-xl border-2 border-[#14121E] bg-[#FFFBF4] p-4 text-left hover:bg-[#D7FF40]/30 transition flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-[11px] font-extrabold uppercase text-[#58546B]">
                      Work &amp; Post Calendar
                    </div>
                    <div className="font-display text-base font-extrabold text-[#14121E]">
                      {work.upcomingScheduleCount} Active Items
                    </div>
                    <div className="text-xs text-[#58546B]">
                      Open Calendar to manage shoots, posts &amp; meetings
                    </div>
                  </div>
                  <CalendarDays className="h-5 w-5 text-[#FF5C35] shrink-0" />
                </button>
              )}
            </div>

            {work.schedule.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF8F2] p-6 text-center text-xs font-medium text-[#58546B]">
                No upcoming calendar work items matching your filter.
              </div>
            ) : (
              <div className="divide-y divide-[#14121E]/15 rounded-xl border-2 border-[#14121E] bg-white overflow-hidden">
                {work.schedule.slice(0, 10).map((ev) => (
                  <div
                    key={ev.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-display font-extrabold text-[#14121E]">
                        {ev.title}
                      </div>
                      <div className="text-[11px] text-[#58546B]">
                        {ev.clientName || 'Internal'} · {ev.platform || ev.category} · Assignee:{' '}
                        <strong className="text-[#14121E]">{ev.assignee}</strong>
                      </div>
                    </div>
                    <div className="font-mono font-bold text-[#14121E] tabular-nums">
                      {ev.date} {ev.startTime ? `· ${ev.startTime}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeFieldTab === 'attendance' && (
          <div>
            {onClockIn && onClockOut ? (
              <AttendancePanel
                logs={attendanceLogs}
                viewerEmail={viewerEmail || ''}
                viewerName={work.matchedProfile?.fullName || viewerName}
                isOwnerView={canDelete}
                onClockIn={onClockIn}
                onClockOut={onClockOut}
                onDeleteLog={onDeleteAttendanceLog}
                compact
              />
            ) : (
              <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF8F2] p-6 text-center text-xs font-medium text-[#58546B]">
                Open Timesheets &amp; Attendance to punch Time In / Time Out.
              </div>
            )}
          </div>
        )}

        {activeFieldTab === 'hr' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-display text-sm font-extrabold text-[#14121E]">
                  {canDelete ? 'Team Leave Requests & HR Hub' : 'My Leave Requests & HR Self-Service'}
                </div>
                <p className="text-xs text-[#58546B]">
                  {canDelete
                    ? 'Review, approve, refuse, or delete employee leave requests across the team.'
                    : 'Check leave balances, apply for leave (reviewed by Admin & Owners), and track attendance.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onAddLeaveRequest && (
                  <button
                    type="button"
                    onClick={() => {
                      setLStart(todayIso);
                      setLEnd(todayIso);
                      setLDays(1);
                      setLeaveModalOpen(true);
                    }}
                    className="studio-btn-primary px-3.5 py-2 text-xs"
                  >
                    <CalendarOff className="h-3.5 w-3.5" />
                    Apply for Leave
                  </button>
                )}
                {canSee('hr') && (
                  <button
                    type="button"
                    onClick={() => onOpenApp('hr')}
                    className="studio-btn-outline px-3 py-2 text-xs"
                  >
                    Open Full HR Portal
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Leave Balance Chips + Current Month Attendance */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {myQuotas.buckets.map((b) => (
                <div
                  key={b.leaveType}
                  className="rounded-xl border-2 border-[#14121E]/20 bg-[#FFFDF8] p-3"
                >
                  <div className="text-[10px] font-extrabold uppercase text-[#58546B] truncate">
                    {b.leaveType}
                  </div>
                  <div className="font-display text-lg font-extrabold text-[#0F766E] tabular-nums">
                    {b.remainingDays}d left
                  </div>
                  <div className="text-[10px] font-bold text-[#58546B] tabular-nums">
                    {b.approvedDays} used · {b.pendingDays} pending
                  </div>
                </div>
              ))}
              <div className="rounded-xl border-2 border-[#14121E] bg-[#D7FF40]/40 p-3">
                <div className="text-[10px] font-extrabold uppercase text-[#14121E]">
                  {currentMonthYm} Hours
                </div>
                <div className="font-display text-lg font-extrabold text-[#14121E] tabular-nums">
                  {myAttendanceMonth.totalHours}h
                </div>
                <div className="text-[10px] font-bold text-[#14121E]/80 tabular-nums">
                  {myAttendanceMonth.daysWorked} days worked
                </div>
              </div>
            </div>

            {/* Leave Requests List */}
            {visibleHrLeaves.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF8F2] p-6 text-center text-xs font-medium text-[#58546B]">
                No leave requests yet. Click &ldquo;Apply for Leave&rdquo; to submit a request for Owner/Admin review.
              </div>
            ) : (
              <div className="rounded-xl border-2 border-[#14121E] bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b-2 border-[#14121E] bg-[#F5F2EB] text-[10px] font-extrabold uppercase tracking-wider text-[#14121E]">
                        {canDelete && <th className="py-2.5 px-3">Employee</th>}
                        <th className="py-2.5 px-3">Type</th>
                        <th className="py-2.5 px-3">Dates</th>
                        <th className="py-2.5 px-3 text-right">Days</th>
                        <th className="py-2.5 px-3">Status</th>
                        {canDelete && <th className="py-2.5 px-3 text-right">Owner Actions</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#14121E]/10">
                      {visibleHrLeaves.slice(0, 12).map((lv) => (
                        <tr key={lv.id} className="hover:bg-[#FFFBF4]">
                          {canDelete && (
                            <td className="py-2.5 px-3 font-bold text-[#14121E]">
                              {lv.memberName}
                            </td>
                          )}
                          <td className="py-2.5 px-3 font-semibold text-[#14121E]">
                            {lv.leaveType}
                            {lv.notes && (
                              <div className="text-[10px] font-normal text-[#58546B] truncate max-w-[180px]">
                                {lv.notes}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-[#58546B] whitespace-nowrap">
                            {lv.startDate} → {lv.endDate}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                            {lv.days}d
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-block rounded border border-[#14121E] px-2 py-0.5 text-[10px] font-extrabold capitalize ${
                                lv.status === 'approved'
                                  ? 'bg-[#CCFBF1] text-[#0F766E]'
                                  : lv.status === 'refused'
                                    ? 'bg-[#FFE4E6] text-[#9F1239]'
                                    : 'bg-[#FEF3C7] text-[#92400E]'
                              }`}
                            >
                              {lv.status}
                            </span>
                          </td>
                          {canDelete && (
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                {lv.status === 'pending' && onUpdateLeaveStatus && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => onUpdateLeaveStatus(lv.id, 'approved')}
                                      aria-label={`Approve leave for ${lv.memberName}`}
                                      className="rounded border border-[#14121E] bg-[#0D9488] px-2 py-0.5 text-[10px] font-bold text-white inline-flex items-center gap-0.5"
                                    >
                                      <Check className="h-3 w-3" />
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onUpdateLeaveStatus(lv.id, 'refused')}
                                      aria-label={`Refuse leave for ${lv.memberName}`}
                                      className="rounded border border-[#14121E] bg-[#FFE4E6] px-2 py-0.5 text-[10px] font-bold text-[#9F1239] inline-flex items-center gap-0.5"
                                    >
                                      <X className="h-3 w-3" />
                                      Refuse
                                    </button>
                                  </>
                                )}
                                {onDeleteLeaveRequest && (
                                  <ConfirmDeleteButton
                                    ariaLabel={`Delete leave request for ${lv.memberName}`}
                                    onConfirm={() => onDeleteLeaveRequest(lv.id)}
                                    size="xs"
                                  />
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Quick HR Policy Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {HR_POLICY_HIGHLIGHTS.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-[#14121E]/15 bg-[#FAF8F2] p-3 space-y-1"
                >
                  <div className="text-[10px] font-black uppercase text-[#6D28D9]">{p.badge}</div>
                  <div className="font-display text-xs font-extrabold text-[#14121E]">{p.title}</div>
                  <p className="text-[11px] text-[#58546B] leading-snug">{p.detail}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Quick Apply for Leave Modal */}
      <Modal
        open={leaveModalOpen}
        onClose={() => setLeaveModalOpen(false)}
        title="Apply for Leave"
      >
        <form onSubmit={handleSubmitQuickLeave} className="space-y-4">
          <div className="rounded-xl border border-[#14121E]/15 bg-[#F5F2EB] px-3 py-2 text-xs">
            <span className="font-bold text-[#58546B]">Requesting as: </span>
            <span className="font-extrabold text-[#14121E]">{matchedIdentity.memberName}</span>
            {matchedIdentity.source === 'none' && (
              <p className="text-[11px] text-[#9F1239] mt-1 font-bold">
                Ask Admin/Owner to add your email in Employee Database or Team Directory first.
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Leave Type</label>
              <select
                value={lType}
                onChange={(e) => setLType(e.target.value as LeaveType)}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {LEAVE_TYPES.map((lt) => (
                  <option key={lt} value={lt}>
                    {lt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Total Days</label>
              <input
                type="number"
                min="0.5"
                max="90"
                step="0.5"
                value={lDays}
                onChange={(e) => setLDays(Number(e.target.value))}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Start Date</label>
              <input
                type="date"
                required
                value={lStart}
                onChange={(e) => {
                  const next = e.target.value;
                  setLStart(next);
                  const nextEnd = lEnd < next ? next : lEnd;
                  setLEnd(nextEnd);
                  setLDays(calculateInclusiveLeaveDays(next, nextEnd));
                }}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">End Date</label>
              <input
                type="date"
                required
                min={lStart}
                value={lEnd}
                onChange={(e) => {
                  const next = e.target.value;
                  setLEnd(next);
                  setLDays(calculateInclusiveLeaveDays(lStart, next));
                }}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Reason &amp; Handover Note
              </label>
              <textarea
                rows={2}
                value={lNotes}
                onChange={(e) => setLNotes(e.target.value)}
                placeholder="Reason for leave and who is covering your active leads/tasks..."
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLeaveModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!matchedIdentity.memberId}
              className="studio-btn-primary px-5 py-2 text-xs disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Submit for Approval
            </button>
          </div>
        </form>
      </Modal>

      {/* Embedded Power Dialer (exact timed calling & objection handling system) */}
      <PowerDialerModal
        open={powerDialerOpen}
        reminders={followUpReminders}
        agencyName={agencyName}
        currentUserName={displayFullName}
        todayIso={todayIso}
        onClose={() => setPowerDialerOpen(false)}
        onUpdateReminder={async (id, patch) => {
          if (onUpdateReminder) {
            await onUpdateReminder(id, patch);
          } else if (patch.status === 'completed') {
            await onCompleteReminder(id);
          }
        }}
        onLogCallClick={onLogCallClick}
        onNotify={onNotify}
      />

      {/* Full Call History & Voice Study Modal for Reminders */}
      <CallHistoryStudyModal
        reminder={studyReminder}
        agencyName={agencyName}
        currentUserName={displayFullName}
        onClose={() => setStudyReminderId(null)}
        onUpdateReminder={async (id, patch) => {
          if (onUpdateReminder) {
            await onUpdateReminder(id, patch);
          }
        }}
        onNotify={onNotify}
      />

      {/* Quick Talk & Client Note Modal (voice dictation + live call timer) */}
      <EmployeeQuickTalkModal
        open={quickTalkOpen}
        ownerId={ownerId}
        currentUserName={displayFullName}
        agencyName={agencyName}
        leads={leadContacts}
        reminders={followUpReminders}
        initialTarget={quickTalkTarget}
        onClose={() => {
          setQuickTalkOpen(false);
          setQuickTalkTarget(null);
        }}
        onUpdateReminder={onUpdateReminder}
        onCreateReminder={onCreateReminder}
        onUpdateLeadNotes={onUpdateLeadNotes}
        onLogCallClick={onLogCallClick}
        onNotify={onNotify}
      />

      {/* Send Lead to Owner Review Box Modal */}
      {onSubmitLeadToOwner && (
        <EmployeeSendLeadModal
          open={sendLeadOpen}
          onClose={() => {
            setSendLeadOpen(false);
            setSendLeadInitial(null);
            setEditingSubmission(null);
          }}
          ownerId={ownerId}
          currentUserName={displayFullName}
          currentUserEmail={viewerEmail || ''}
          initialLead={sendLeadInitial}
          editingSubmission={editingSubmission}
          onSubmitNew={onSubmitLeadToOwner}
          onResubmit={onResubmitLeadToOwner}
          onNotify={onNotify}
        />
      )}

      {/* Batch Send Called Leads to Owner Review Box Modal */}
      {onSubmitLeadToOwner && (
        <Modal
          open={batchModalOpen}
          onClose={() => !batchSending && setBatchModalOpen(false)}
          title={`Send ${totalSelectedCount} Selected Lead${totalSelectedCount === 1 ? '' : 's'} to Owner`}
          subtitle="Includes call counts, talk duration, and latest call notes automatically."
        >
          <form onSubmit={(e) => void handleBatchSendToOwner(e)} className="space-y-4">
            <div className="max-h-60 overflow-y-auto space-y-2 rounded-xl border-2 border-[#14121E] bg-[#FBF9F4] p-2.5">
              {selectedLeadObjects.map((lead) => {
                const info = getLatestCallSummaryForLead(lead, followUpReminders);
                return (
                  <div
                    key={`b-lead-${lead.id}`}
                    className="rounded-lg border border-[#14121E]/20 bg-white px-2.5 py-2 text-xs flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-extrabold text-[#14121E] truncate">
                        {lead.businessName}
                      </div>
                      <div className="text-[11px] text-[#58546B] truncate">
                        {info.callCount > 0
                          ? `Called ${info.callCount}x (${formatShortDuration(info.totalDurationSec)})${
                              info.latestNote ? ` · ${info.latestNote}` : ''
                            }`
                          : lead.notes || lead.status}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleLeadSelected(lead.id)}
                      aria-label={`Remove ${lead.businessName} from batch`}
                      className="rounded p-1 text-[#58546B] hover:bg-[#FFE4E6] hover:text-[#9F1239]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
              {selectedReminderObjects.map((rem) => {
                const info = getCallSummaryFromReminders([rem]);
                return (
                  <div
                    key={`b-rem-${rem.id}`}
                    className="rounded-lg border border-[#14121E]/20 bg-white px-2.5 py-2 text-xs flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-extrabold text-[#14121E] truncate">
                        {rem.businessName}{' '}
                        <span className="text-[10px] font-bold text-[#6D28D9]">(Follow-Up)</span>
                      </div>
                      <div className="text-[11px] text-[#58546B] truncate">
                        {info.callCount > 0
                          ? `Called ${info.callCount}x (${formatShortDuration(info.totalDurationSec)})${
                              info.latestNote ? ` · ${info.latestNote}` : ''
                            }`
                          : rem.clientRemarks || rem.nextAction || 'Called follow-up'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleReminderSelected(rem.id)}
                      aria-label={`Remove ${rem.businessName} from batch`}
                      className="rounded p-1 text-[#58546B] hover:bg-[#FFE4E6] hover:text-[#9F1239]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
                Priority for Owner
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { value: 'normal', label: 'Normal', cls: 'bg-[#14121E] text-[#D7FF40]' },
                    { value: 'urgent', label: 'Urgent / Hot', cls: 'bg-[#FF5C35] text-white' },
                  ] as { value: EmployeeLeadSubmissionUrgency; label: string; cls: string }[]
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setBatchUrgency(opt.value)}
                    className={`rounded-lg border-2 border-[#14121E] px-3 py-1.5 text-xs font-extrabold transition ${
                      batchUrgency === opt.value ? opt.cls : 'bg-white text-[#14121E]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
                Optional Note for Owner (attached to all selected leads)
              </span>
              <textarea
                rows={2}
                value={batchNote}
                onChange={(e) => setBatchNote(e.target.value)}
                maxLength={300}
                placeholder="e.g., Called today morning — all interested in reels package quote."
                className="studio-input mt-1 text-xs"
              />
            </label>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={batchSending}
                onClick={() => setBatchModalOpen(false)}
                className="rounded-xl border-2 border-[#14121E] bg-white px-4 py-2 text-xs font-extrabold text-[#14121E]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={batchSending || totalSelectedCount === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-2 text-xs font-extrabold text-[#14121E] shadow-[3px_3px_0_#14121E] disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                {batchSending
                  ? 'Sending...'
                  : `Send ${totalSelectedCount} Lead${totalSelectedCount === 1 ? '' : 's'} to Owner`}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Single-Lead Auto-Try 2x & Owner-Disconnected Auto-Postpone Modal */}
      {canAutoRetry && autoRetryTarget && (() => {
        const tLead = autoRetryTarget.lead;
        const matchedRem =
          autoRetryTarget.reminder ??
          (tLead ? getMatchingRemindersForLead(tLead, followUpReminders)[0] : undefined);
        const businessName = matchedRem?.businessName || tLead?.businessName || 'Lead';
        const phone = matchedRem?.phone || tLead?.phone || '';
        const telHref = buildSafeTelHref(phone);
        const statusInfo = matchedRem
          ? computeAttemptStatus(matchedRem)
          : {
              attemptsDone: 0,
              nextAttemptNumber: 1 as const,
              maxAttempts: 2,
              isReadyForSecondAttempt: false,
              isAutoPostponed: false,
              statusLabel: 'Attempt 1/2',
            };
        const isSecondAttemptFinal = statusInfo.attemptsDone >= 1;
        return (
          <Modal
            open={Boolean(autoRetryTarget)}
            onClose={() => !autoRetryBusy && setAutoRetryTarget(null)}
            title={`Auto-Try 2x: ${businessName}`}
            subtitle="Call twice automatically — if the owner disconnects, postpone cleanly to a later slot."
          >
            <div className="space-y-4">
              {/* Step Flow Indicator */}
              <div className="grid grid-cols-3 gap-2 text-center text-[11px] font-extrabold">
                <div
                  className={`rounded-xl border-2 px-2 py-2 ${
                    statusInfo.attemptsDone === 0
                      ? 'border-[#14121E] bg-[#FEF08A] text-[#14121E]'
                      : 'border-[#16A34A]/60 bg-[#DCFCE7] text-[#166534]'
                  }`}
                >
                  1. Attempt 1/2
                </div>
                <div
                  className={`rounded-xl border-2 px-2 py-2 ${
                    statusInfo.attemptsDone === 1
                      ? 'border-[#14121E] bg-[#FDE68A] text-[#92400E]'
                      : statusInfo.attemptsDone >= 2
                        ? 'border-[#16A34A]/60 bg-[#DCFCE7] text-[#166534]'
                        : 'border-[#14121E]/20 bg-[#F5F2EB] text-[#58546B]'
                  }`}
                >
                  2. Attempt 2/2 (+15m)
                </div>
                <div
                  className={`rounded-xl border-2 px-2 py-2 ${
                    statusInfo.isAutoPostponed
                      ? 'border-[#14121E] bg-[#EDE9FE] text-[#5B21B6]'
                      : 'border-[#14121E]/20 bg-[#F5F2EB] text-[#58546B]'
                  }`}
                >
                  3. Auto-Postpone
                </div>
              </div>

              {telHref && (
                <a
                  href={telHref}
                  onClick={() => {
                    startActiveCallSession({
                      businessName,
                      contactName: matchedRem?.contactName || tLead?.contactPerson || '',
                      phone,
                      reminderId: matchedRem?.id,
                      leadId: tLead?.id || matchedRem?.leadId,
                      source: 'employee_work',
                    });
                    onLogCallClick?.(businessName);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#16A34A] px-4 py-2.5 text-xs font-extrabold text-white shadow-[3px_3px_0_#14121E]"
                >
                  <PhoneCall className="h-4 w-4" />
                  Dial {phone} Now ({isSecondAttemptFinal ? 'Try 2/2' : 'Try 1/2'})
                </a>
              )}

              <div className="space-y-1.5">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
                  Postpone Slot (used after 2nd disconnect or Skip Now)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {AUTO_POSTPONE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAutoRetryPostponeOpt(opt.id)}
                      className={`rounded-lg border-2 px-2.5 py-2 text-[11px] font-extrabold transition ${
                        autoRetryPostponeOpt === opt.id
                          ? 'border-[#14121E] bg-[#7C3AED] text-white'
                          : 'border-[#14121E]/25 bg-white text-[#14121E] hover:border-[#14121E]'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
                  Optional Disconnect Note
                </span>
                <textarea
                  rows={2}
                  value={autoRetryNote}
                  onChange={(e) => setAutoRetryNote(e.target.value)}
                  maxLength={280}
                  placeholder="e.g., Owner cut call while busy in meeting."
                  className="studio-input mt-1 text-xs"
                />
              </label>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={autoRetryBusy}
                  onClick={() => setAutoRetryTarget(null)}
                  className="rounded-xl border-2 border-[#14121E] bg-white px-3.5 py-2 text-xs font-extrabold text-[#14121E]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={autoRetryBusy}
                  onClick={() => void handleSingleAutoRetry(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#EDE9FE] px-3.5 py-2 text-xs font-extrabold text-[#5B21B6] disabled:opacity-60"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                  Skip &amp; Postpone Now
                </button>
                <button
                  type="button"
                  disabled={autoRetryBusy}
                  onClick={() => void handleSingleAutoRetry(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#DC2626] px-4 py-2 text-xs font-extrabold text-white shadow-[3px_3px_0_#14121E] disabled:opacity-60"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {autoRetryBusy
                    ? 'Saving...'
                    : isSecondAttemptFinal
                      ? 'Owner Disconnected — Postpone'
                      : 'Owner Disconnected — Schedule Try 2/2'}
                </button>
              </div>
            </div>
          </Modal>
        );
      })()}

      {/* Batch Selected Leads Auto-Retry / Postpone Modal */}
      {canAutoRetry && (
        <Modal
          open={batchRetryOpen}
          onClose={() => !batchRetryBusy && setBatchRetryOpen(false)}
          title={`Auto-Retry / Postpone ${totalSelectedCount} Selected Lead${totalSelectedCount === 1 ? '' : 's'}`}
          subtitle="Apply the 2-attempt calling rule or immediately postpone disconnected leads to a later slot."
        >
          <form onSubmit={(e) => void handleBatchAutoRetry(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setBatchRetryMode('smart_2x')}
                className={`rounded-xl border-2 p-3 text-left transition ${
                  batchRetryMode === 'smart_2x'
                    ? 'border-[#14121E] bg-[#FEF3C7] shadow-[2px_2px_0_#14121E]'
                    : 'border-[#14121E]/25 bg-white hover:border-[#14121E]'
                }`}
              >
                <div className="text-xs font-extrabold text-[#14121E]">
                  Smart 2-Attempt Auto
                </div>
                <div className="text-[11px] text-[#58546B] mt-0.5">
                  Attempt 1 schedules Try 2/2 (+15m). Attempt 2 auto-postpones.
                </div>
              </button>
              <button
                type="button"
                onClick={() => setBatchRetryMode('postpone_now')}
                className={`rounded-xl border-2 p-3 text-left transition ${
                  batchRetryMode === 'postpone_now'
                    ? 'border-[#14121E] bg-[#EDE9FE] shadow-[2px_2px_0_#14121E]'
                    : 'border-[#14121E]/25 bg-white hover:border-[#14121E]'
                }`}
              >
                <div className="text-xs font-extrabold text-[#14121E]">
                  Postpone All Selected Now
                </div>
                <div className="text-[11px] text-[#58546B] mt-0.5">
                  Owner disconnected — immediately move all selected leads later.
                </div>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
                Postpone Slot
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {AUTO_POSTPONE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBatchRetryPostponeOpt(opt.id)}
                    className={`rounded-lg border-2 px-2.5 py-2 text-[11px] font-extrabold transition ${
                      batchRetryPostponeOpt === opt.id
                        ? 'border-[#14121E] bg-[#7C3AED] text-white'
                        : 'border-[#14121E]/25 bg-white text-[#14121E] hover:border-[#14121E]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#58546B]">
                Optional Reason Note
              </span>
              <textarea
                rows={2}
                value={batchRetryNote}
                onChange={(e) => setBatchRetryNote(e.target.value)}
                maxLength={280}
                placeholder="e.g., Owner disconnected / unavailable during afternoon calls."
                className="studio-input mt-1 text-xs"
              />
            </label>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={batchRetryBusy}
                onClick={() => setBatchRetryOpen(false)}
                className="rounded-xl border-2 border-[#14121E] bg-white px-4 py-2 text-xs font-extrabold text-[#14121E]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={batchRetryBusy || totalSelectedCount === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#DC2626] px-4 py-2 text-xs font-extrabold text-white shadow-[3px_3px_0_#14121E] disabled:opacity-60"
              >
                <PhoneOff className="h-3.5 w-3.5" />
                {batchRetryBusy
                  ? 'Updating...'
                  : batchRetryMode === 'postpone_now'
                    ? `Postpone ${totalSelectedCount} Lead${totalSelectedCount === 1 ? '' : 's'}`
                    : `Run 2-Try Auto on ${totalSelectedCount} Lead${totalSelectedCount === 1 ? '' : 's'}`}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
};
