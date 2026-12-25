import type { CallNoteEntry, CallNoteOutcome, FollowUpReminder, LeadContact } from '../types/erp';
import { buildUpdatedReminderWithCallNote } from './callNotesUtils';
import { formatDurationTag, toLocalDateIso, toLocalTimeHm } from './callTimerUtils';
import { generateSafeId, sanitizeText } from './erpCalculations';

export const MAX_CALL_ATTEMPTS = 2;
export const DEFAULT_SECOND_ATTEMPT_MINUTES = 15;

export type AutoPostponeOption = 'later_today' | 'tomorrow' | 'in_2_days' | 'next_week';

export interface PostponeChoice {
  id: AutoPostponeOption;
  label: string;
  shortLabel: string;
  description: string;
}

export const AUTO_POSTPONE_OPTIONS: PostponeChoice[] = [
  {
    id: 'later_today',
    label: 'Later Today (+3h)',
    shortLabel: 'Later Today',
    description: 'Pushes 3 hours ahead (or tomorrow 11:00 if late evening)',
  },
  {
    id: 'tomorrow',
    label: 'Tomorrow (11:00 AM)',
    shortLabel: 'Tomorrow',
    description: 'Moves to next morning at 11:00 AM',
  },
  {
    id: 'in_2_days',
    label: 'In 2 Days (11:00 AM)',
    shortLabel: '+2 Days',
    description: 'Gives a 2-day cool-off before calling again',
  },
  {
    id: 'next_week',
    label: 'Next Week (11:00 AM)',
    shortLabel: 'Next Week',
    description: 'Pushes 7 days forward at 11:00 AM',
  },
];

const ATTEMPT_MISS_TAG_RE = /\[(?:attempt\s*[12]\/2|disconnected|auto-postponed)\b/i;

export interface ComputedScheduleSlot {
  followUpDate: string; // YYYY-MM-DD (local)
  followUpTime: string; // HH:MM (24h local)
  humanLabel: string;
}

export interface LeadAttemptStatus {
  attemptsDone: number;
  nextAttemptNumber: 1 | 2;
  maxAttempts: number;
  isReadyForSecondAttempt: boolean;
  isAutoPostponed: boolean;
  statusLabel: string;
}

export interface AutoRetryPlan {
  action: 'retry_attempt_2' | 'auto_postponed';
  attemptNumber: 1 | 2;
  followUpDate: string;
  followUpTime: string;
  status: FollowUpReminder['status'];
  nextAction: string;
  callEntry: CallNoteEntry;
  humanMessage: string;
}

function addLocalDays(base: Date, days: number): Date {
  const next = new Date(base.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

/**
 * Counts consecutive most-recent missed/disconnected calls (`no_answer` or tagged disconnect).
 * Resets to 0 as soon as a call connects with a real outcome (connected/interested/callback/etc.).
 */
export function countConsecutiveMissedAttempts(
  callUpdates: CallNoteEntry[] | undefined,
): number {
  if (!Array.isArray(callUpdates) || callUpdates.length === 0) return 0;
  const sortedNewestFirst = [...callUpdates].sort((a, b) =>
    String(b.calledAt || '').localeCompare(String(a.calledAt || '')),
  );
  let count = 0;
  for (const entry of sortedNewestFirst) {
    const isMiss =
      entry.outcome === 'no_answer' || ATTEMPT_MISS_TAG_RE.test(entry.summaryText || '');
    if (!isMiss) break;
    count += 1;
  }
  return count;
}

export function isMissedOrDisconnectedOutcome(
  outcome: CallNoteOutcome,
  wasDisconnectedByOwner = false,
): boolean {
  return wasDisconnectedByOwner || outcome === 'no_answer';
}

export function computeAttemptStatus(reminder: Pick<FollowUpReminder, 'callUpdates' | 'status' | 'nextAction'>): LeadAttemptStatus {
  const attemptsDone = countConsecutiveMissedAttempts(reminder.callUpdates);
  const postponedFlag =
    reminder.status === 'snoozed' ||
    /auto-postponed/i.test(reminder.nextAction || '') ||
    (attemptsDone >= MAX_CALL_ATTEMPTS && reminder.status !== 'completed');

  if (postponedFlag) {
    return {
      attemptsDone,
      nextAttemptNumber: 1,
      maxAttempts: MAX_CALL_ATTEMPTS,
      isReadyForSecondAttempt: false,
      isAutoPostponed: true,
      statusLabel: `Auto-Postponed (${Math.max(attemptsDone, MAX_CALL_ATTEMPTS)}/${MAX_CALL_ATTEMPTS})`,
    };
  }

  if (attemptsDone === 1) {
    return {
      attemptsDone,
      nextAttemptNumber: 2,
      maxAttempts: MAX_CALL_ATTEMPTS,
      isReadyForSecondAttempt: true,
      isAutoPostponed: false,
      statusLabel: 'Attempt 2/2 Due',
    };
  }

  return {
    attemptsDone,
    nextAttemptNumber: 1,
    maxAttempts: MAX_CALL_ATTEMPTS,
    isReadyForSecondAttempt: false,
    isAutoPostponed: false,
    statusLabel: 'Attempt 1/2',
  };
}

/**
 * Computes the 2nd attempt retry slot (+15 min same day, rolling to tomorrow 10:30 if late night).
 */
export function computeSecondAttemptSlot(
  now: Date = new Date(),
  minutesAhead: number = DEFAULT_SECOND_ATTEMPT_MINUTES,
): ComputedScheduleSlot {
  const safeMinutes = Math.max(5, Math.min(180, Math.round(minutesAhead)));
  const candidate = new Date(now.getTime() + safeMinutes * 60_000);
  const hour = candidate.getHours();
  const min = candidate.getMinutes();

  // After 8:30 PM or before 8:00 AM, move the retry to tomorrow morning 10:30
  if (hour > 20 || (hour === 20 && min >= 30) || hour < 8) {
    const tomorrow = addLocalDays(now, hour < 8 ? 0 : 1);
    const followUpDate = toLocalDateIso(tomorrow);
    return {
      followUpDate,
      followUpTime: '10:30',
      humanLabel: `${followUpDate} 10:30`,
    };
  }

  const followUpDate = toLocalDateIso(candidate);
  const followUpTime = toLocalTimeHm(candidate);
  return {
    followUpDate,
    followUpTime,
    humanLabel: `today ${followUpTime} (+${safeMinutes}m)`,
  };
}

/**
 * Computes the auto-postponed schedule slot for disconnected leads.
 */
export function computePostponeSlot(
  now: Date = new Date(),
  option: AutoPostponeOption = 'tomorrow',
): ComputedScheduleSlot {
  if (option === 'later_today') {
    const plus3h = new Date(now.getTime() + 3 * 3600_000);
    if (plus3h.getDate() === now.getDate() && plus3h.getHours() < 20) {
      const followUpDate = toLocalDateIso(plus3h);
      const followUpTime = toLocalTimeHm(plus3h);
      return {
        followUpDate,
        followUpTime,
        humanLabel: `later today at ${followUpTime}`,
      };
    }
    const nextDay = addLocalDays(now, 1);
    const followUpDate = toLocalDateIso(nextDay);
    return {
      followUpDate,
      followUpTime: '11:00',
      humanLabel: `tomorrow (${followUpDate}) at 11:00`,
    };
  }

  const daysToAdd = option === 'in_2_days' ? 2 : option === 'next_week' ? 7 : 1;
  const target = addLocalDays(now, daysToAdd);
  const followUpDate = toLocalDateIso(target);
  const labelPrefix =
    option === 'tomorrow' ? 'tomorrow' : option === 'in_2_days' ? 'in 2 days' : 'next week';
  return {
    followUpDate,
    followUpTime: '11:00',
    humanLabel: `${labelPrefix} (${followUpDate}) at 11:00`,
  };
}

/**
 * Core 2-attempt auto-retry & auto-postpone engine.
 * - Attempt 1 disconnected/no-answer -> schedules Attempt 2/2 automatically (+15 min).
 * - Attempt 2 disconnected/no-answer (or `forcePostpone: true`) -> auto-postpones lead to `postponeOption`.
 */
export function buildAutoRetryOrPostponePlan(params: {
  businessName: string;
  existingCallUpdates?: CallNoteEntry[];
  wasDisconnectedByOwner?: boolean;
  forcePostpone?: boolean;
  postponeOption?: AutoPostponeOption;
  secondAttemptMinutes?: number;
  noteSummary?: string;
  calledAtIso?: string;
  durationSeconds?: number;
  loggedBy: string;
  now?: Date;
}): AutoRetryPlan {
  const now = params.now ?? new Date();
  const prevMisses = countConsecutiveMissedAttempts(params.existingCallUpdates);
  const shouldPostpone = Boolean(params.forcePostpone) || prevMisses >= MAX_CALL_ATTEMPTS - 1;
  const attemptNumber: 1 | 2 = shouldPostpone ? 2 : 1;
  const reasonLabel = params.wasDisconnectedByOwner ? 'Disconnected by owner' : 'No answer';
  const durationPrefix =
    params.durationSeconds && params.durationSeconds > 0
      ? `${formatDurationTag(params.durationSeconds)} `
      : '';
  const extraNote = sanitizeText(params.noteSummary || '', 380);
  const calledAtIso = (params.calledAtIso || now.toISOString()).slice(0, 40);
  const loggedBy = sanitizeText(params.loggedBy || 'Team Member', 80) || 'Team Member';

  if (shouldPostpone) {
    const slot = computePostponeSlot(now, params.postponeOption ?? 'tomorrow');
    const attemptTag = params.forcePostpone
      ? `[Disconnected · Auto-Postponed]`
      : `[Attempt 2/2 · Auto-Postponed]`;
    const summaryText = sanitizeText(
      `${durationPrefix}${attemptTag} ${reasonLabel} — postponed to ${slot.followUpDate} ${slot.followUpTime}.${
        extraNote ? ` ${extraNote}` : ''
      }`,
      600,
    );
    return {
      action: 'auto_postponed',
      attemptNumber,
      followUpDate: slot.followUpDate,
      followUpTime: slot.followUpTime,
      status: 'snoozed',
      nextAction: sanitizeText(
        `Auto-Postponed to ${slot.followUpDate} ${slot.followUpTime} (${reasonLabel})`,
        200,
      ),
      callEntry: {
        id: generateSafeId('cn'),
        calledAt: calledAtIso,
        loggedBy,
        outcome: 'no_answer',
        spokenLanguage: 'english',
        summaryText,
        clientObjection: '',
        nextCallTalkTrack: 'Re-try calmly at the postponed slot; send a short WhatsApp intro before calling.',
      },
      humanMessage: `${params.businessName} auto-postponed to ${slot.humanLabel}.`,
    };
  }

  const slot = computeSecondAttemptSlot(now, params.secondAttemptMinutes ?? DEFAULT_SECOND_ATTEMPT_MINUTES);
  const summaryText = sanitizeText(
    `${durationPrefix}[Attempt 1/2 · ${reasonLabel}] Auto-scheduled Attempt 2/2 for ${slot.followUpDate} ${slot.followUpTime}.${
      extraNote ? ` ${extraNote}` : ''
    }`,
    600,
  );
  return {
    action: 'retry_attempt_2',
    attemptNumber: 1,
    followUpDate: slot.followUpDate,
    followUpTime: slot.followUpTime,
    status: 'upcoming',
    nextAction: sanitizeText(
      `Auto-Retry: Call Attempt 2/2 at ${slot.followUpTime} (${slot.followUpDate})`,
      200,
    ),
    callEntry: {
      id: generateSafeId('cn'),
      calledAt: calledAtIso,
      loggedBy,
      outcome: 'no_answer',
      spokenLanguage: 'english',
      summaryText,
      clientObjection: '',
      nextCallTalkTrack: 'Try calling 2nd time in 15 minutes before auto-postponing.',
    },
    humanMessage: `Attempt 1/2 logged for ${params.businessName} — Attempt 2/2 auto-scheduled for ${slot.humanLabel}.`,
  };
}

/**
 * Produces a Firestore-rule-compatible patch for an existing `FollowUpReminder`.
 * Uses strictly allowed keys: callUpdates, clientRemarks, nextAction, followUpDate, followUpTime, status.
 */
export function buildReminderPatchFromAutoRetry(
  reminder: FollowUpReminder,
  plan: AutoRetryPlan,
): Partial<FollowUpReminder> {
  const basePatch = buildUpdatedReminderWithCallNote(reminder, plan.callEntry, {
    nextAction: plan.nextAction,
    nextDate: plan.followUpDate,
    nextTime: plan.followUpTime,
  });
  basePatch.status = plan.status;
  return basePatch;
}

/**
 * Builds a brand new `FollowUpReminder` from a `LeadContact` when an employee triggers
 * Auto-Retry (2x) or Auto-Postpone on a lead that didn't have a reminder yet.
 */
export function buildNewReminderFromLeadAutoRetry(params: {
  ownerId: string;
  lead: LeadContact;
  plan: AutoRetryPlan;
  assignedTo: string;
  createdBy: string;
}): FollowUpReminder {
  return {
    id: generateSafeId('rem'),
    ownerId: params.ownerId,
    leadId: params.lead.id,
    clientId: '',
    businessName: sanitizeText(params.lead.businessName, 140),
    contactName: sanitizeText(params.lead.contactPerson || params.lead.businessName, 100),
    phone: sanitizeText(params.lead.phone || '', 40),
    followUpDate: params.plan.followUpDate,
    followUpTime: params.plan.followUpTime,
    clientRemarks: sanitizeText(params.plan.callEntry.summaryText, 1000),
    nextAction: params.plan.nextAction,
    priority: 'normal',
    status: params.plan.status,
    assignedTo: sanitizeText(params.assignedTo || 'Team Member', 100),
    createdBy: sanitizeText(params.createdBy || 'Team Member', 100),
    notifyAdmin: false,
    callUpdates: [params.plan.callEntry],
  };
}
