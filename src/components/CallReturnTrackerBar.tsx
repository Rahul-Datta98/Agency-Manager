import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, Minus, PhoneCall, PhoneOff, Plus, RotateCcw, X } from 'lucide-react';
import type { CallNoteOutcome, FollowUpReminder } from '../types/erp';
import { useCallTimer } from '../hooks/useCallTimer';
import {
  AUTO_POSTPONE_OPTIONS,
  buildAutoRetryOrPostponePlan,
  buildNewReminderFromLeadAutoRetry,
  buildReminderPatchFromAutoRetry,
  computeAttemptStatus,
  computePostponeSlot,
  computeSecondAttemptSlot,
  type AutoPostponeOption,
} from '../utils/callAutoRetry';
import { buildUpdatedReminderWithCallNote, CALL_OUTCOME_OPTIONS } from '../utils/callNotesUtils';
import {
  buildCalledAtIso,
  findMatchingReminderForSession,
  formatCallDuration,
  formatCallTimeRange,
  formatDurationEditable,
  parseDurationInput,
  replaceDurationTag,
  toLocalDateIso,
  toLocalTimeHm,
} from '../utils/callTimerUtils';
import { generateSafeId, sanitizeText } from '../utils/erpCalculations';
import { computeNextCallSchedule } from '../utils/salesWorkflowUtils';
import { VoiceFieldFillButton } from './VoiceFieldFillButton';

interface CallReturnTrackerBarProps {
  ownerId: string;
  currentUserName: string;
  todayIso: string;
  reminders: FollowUpReminder[];
  onUpdateReminder: (id: string, patch: Partial<FollowUpReminder>) => Promise<void>;
  onCreateReminder: (reminder: FollowUpReminder) => Promise<void>;
  onNotify?: (msg: string) => void;
}

export function CallReturnTrackerBar({
  ownerId,
  currentUserName,
  todayIso,
  reminders,
  onUpdateReminder,
  onCreateReminder,
  onNotify,
}: CallReturnTrackerBarProps) {
  const {
    activeSession,
    elapsedSeconds,
    returnedPromptOpen,
    dismissCallSession,
    minimizePrompt,
    openPromptNow,
    updateDurationManually,
  } = useCallTimer(true);

  const [outcome, setOutcome] = useState<CallNoteOutcome>('connected');
  const [ownerDisconnected, setOwnerDisconnected] = useState(false);
  const [forcePostponeNow, setForcePostponeNow] = useState(false);
  const [postponeOption, setPostponeOption] = useState<AutoPostponeOption>('tomorrow');
  const [summaryText, setSummaryText] = useState('');
  const [nextDays, setNextDays] = useState<0 | 1 | 3 | 7>(1);
  const [markDone, setMarkDone] = useState(false);
  const [saving, setSaving] = useState(false);
  const [callDate, setCallDate] = useState('');
  const [callStartTime, setCallStartTime] = useState('');
  const [durationDraft, setDurationDraft] = useState('00:00');
  const [durationEdited, setDurationEdited] = useState(false);

  // Sync exact call start date & wall-clock time from when the user tapped Call Now
  useEffect(() => {
    if (!activeSession) {
      setCallDate('');
      setCallStartTime('');
      setDurationDraft('00:00');
      setDurationEdited(false);
      return;
    }
    setCallDate(toLocalDateIso(activeSession.startedAtMs) || todayIso);
    setCallStartTime(toLocalTimeHm(activeSession.startedAtMs) || '11:00');
    setDurationEdited(false);
  }, [activeSession?.id, activeSession?.startedAtMs, todayIso]);

  // Keep MM:SS draft synchronized whenever timer ticks or +/- buttons adjust elapsed time
  useEffect(() => {
    if (!durationEdited) {
      setDurationDraft(formatDurationEditable(elapsedSeconds));
    }
  }, [elapsedSeconds, durationEdited]);

  if (!activeSession) return null;

  const parsedDuration = parseDurationInput(durationDraft);
  const effectiveDurationSeconds =
    durationEdited && parsedDuration !== null ? parsedDuration : elapsedSeconds;

  const effectiveCalledAtIso = buildCalledAtIso(
    callDate || toLocalDateIso(activeSession.startedAtMs) || todayIso,
    callStartTime || toLocalTimeHm(activeSession.startedAtMs) || '11:00',
    activeSession.startedAtMs,
  );
  const liveTimeRangeLabel = formatCallTimeRange(effectiveCalledAtIso, effectiveDurationSeconds);

  const applyDeltaSeconds = (delta: number) => {
    const next = Math.max(0, effectiveDurationSeconds + delta);
    setDurationEdited(false);
    setDurationDraft(formatDurationEditable(next));
    updateDurationManually(next);
  };

  const handleDurationInputChange = (raw: string) => {
    setDurationDraft(raw);
    setDurationEdited(true);
    const parsed = parseDurationInput(raw);
    if (parsed !== null) {
      updateDurationManually(parsed);
    }
  };

  const matchedForPreview = findMatchingReminderForSession(reminders, activeSession);
  const previewAttempt = matchedForPreview
    ? computeAttemptStatus(matchedForPreview)
    : { attemptsDone: 0, nextAttemptNumber: 1 as const, maxAttempts: 2, isReadyForSecondAttempt: false, isAutoPostponed: false, statusLabel: 'Attempt 1/2' };
  const autoRetryActive = !markDone && (ownerDisconnected || outcome === 'no_answer');
  const willAutoPostpone = autoRetryActive && (forcePostponeNow || previewAttempt.attemptsDone >= 1);
  const retryPreviewSlot = willAutoPostpone
    ? computePostponeSlot(new Date(), postponeOption)
    : computeSecondAttemptSlot(new Date());

  const handleSave = async () => {
    setSaving(true);
    try {
      const finalDuration =
        parsedDuration !== null ? parsedDuration : Math.max(0, elapsedSeconds);
      const matched = findMatchingReminderForSession(reminders, activeSession);

      // Auto 2-attempt retry & owner-disconnect postpone flow
      if (!markDone && (ownerDisconnected || outcome === 'no_answer')) {
        const plan = buildAutoRetryOrPostponePlan({
          businessName: activeSession.businessName || activeSession.phone,
          existingCallUpdates: matched?.callUpdates,
          wasDisconnectedByOwner: ownerDisconnected,
          forcePostpone: forcePostponeNow,
          postponeOption,
          noteSummary: summaryText,
          calledAtIso: effectiveCalledAtIso,
          durationSeconds: finalDuration,
          loggedBy: currentUserName || 'Team Member',
        });

        if (matched) {
          const patch = buildReminderPatchFromAutoRetry(matched, plan);
          await onUpdateReminder(matched.id, patch);
        } else {
          const leadStub = {
            id: activeSession.leadId || '',
            ownerId,
            businessName: sanitizeText(activeSession.businessName, 140) || activeSession.phone,
            contactPerson: sanitizeText(activeSession.contactName, 100),
            phone: sanitizeText(activeSession.phone, 40),
            email: '',
            area: '',
            category: '',
            source: 'Cold Call' as const,
            generatedBy: sanitizeText(currentUserName, 100) || 'Team Member',
            status: 'new' as const,
            followUpDate: plan.followUpDate,
            estimatedValue: 0,
            website: '',
            notes: '',
          };
          const newRem = buildNewReminderFromLeadAutoRetry({
            ownerId,
            lead: leadStub,
            plan,
            assignedTo: sanitizeText(currentUserName, 100) || 'Team Member',
            createdBy: sanitizeText(currentUserName, 100) || 'Team Member',
          });
          newRem.clientId = activeSession.clientId || '';
          await onCreateReminder(newRem);
        }

        onNotify?.(plan.humanMessage);
        setSummaryText('');
        setOutcome('connected');
        setOwnerDisconnected(false);
        setForcePostponeNow(false);
        setMarkDone(false);
        dismissCallSession();
        return;
      }

      const outcomeLabel =
        CALL_OUTCOME_OPTIONS.find((o) => o.value === outcome)?.label ?? outcome;
      const baseSummary =
        sanitizeText(summaryText, 540) || `Call completed — ${outcomeLabel}.`;
      const taggedSummary = replaceDurationTag(baseSummary, finalDuration);
      const callEntry = {
        id: generateSafeId('cn'),
        calledAt: effectiveCalledAtIso,
        loggedBy: sanitizeText(currentUserName, 80) || 'Team Member',
        outcome,
        spokenLanguage: 'english' as const,
        summaryText: taggedSummary,
        clientObjection: '',
        nextCallTalkTrack: '',
      };

      const nextSchedule =
        !markDone && nextDays > 0
          ? computeNextCallSchedule(nextDays, matched?.followUpTime || '11:00')
          : null;

      if (matched) {
        const patch = buildUpdatedReminderWithCallNote(matched, callEntry, {
          nextDate: nextSchedule?.followUpDate,
          nextTime: nextSchedule?.followUpTime,
        });
        if (markDone) patch.status = 'completed';
        await onUpdateReminder(matched.id, patch);
      } else {
        const newRem: FollowUpReminder = {
          id: generateSafeId('rem'),
          ownerId,
          leadId: activeSession.leadId || '',
          clientId: activeSession.clientId || '',
          businessName: sanitizeText(activeSession.businessName, 140) || activeSession.phone,
          contactName: sanitizeText(activeSession.contactName, 100),
          phone: sanitizeText(activeSession.phone, 40),
          followUpDate: nextSchedule?.followUpDate || todayIso,
          followUpTime: nextSchedule?.followUpTime || '11:00',
          clientRemarks: taggedSummary.slice(0, 1000),
          nextAction: markDone ? 'Call completed' : `Follow up after ${outcomeLabel}`,
          priority: outcome === 'interested' || outcome === 'won' ? 'urgent' : 'normal',
          status: markDone ? 'completed' : 'upcoming',
          assignedTo: sanitizeText(currentUserName, 100) || 'Team Member',
          createdBy: sanitizeText(currentUserName, 100) || 'Team Member',
          notifyAdmin: false,
          callUpdates: [callEntry],
          lastCallStudyBrief: taggedSummary.slice(0, 1000),
        };
        await onCreateReminder(newRem);
      }

      onNotify?.(
        `Saved ${formatCallDuration(finalDuration)} call log (${toLocalTimeHm(effectiveCalledAtIso)}) for ${activeSession.businessName}.`,
      );
      setSummaryText('');
      setOutcome('connected');
      setOwnerDisconnected(false);
      setForcePostponeNow(false);
      setMarkDone(false);
      dismissCallSession();
    } finally {
      setSaving(false);
    }
  };

  // Minimized live floating call timer pill
  if (!returnedPromptOpen) {
    return (
      <div
        role="status"
        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-5 left-4 z-50 flex items-center gap-2 rounded-2xl border-2 border-[#14121E] bg-[#14121E] px-3 py-2 text-white shadow-[4px_4px_0_#D7FF40]"
      >
        <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E] animate-pulse shrink-0" />
        <div className="min-w-0">
          <div className="truncate max-w-[160px] text-[11px] font-extrabold leading-tight">
            {activeSession.businessName}
          </div>
          <div className="flex items-center gap-1.5 font-mono text-xs font-black text-[#D7FF40] tabular-nums">
            <span>{formatCallDuration(elapsedSeconds)}</span>
            <span className="text-[10px] font-semibold text-white/60">
              from {toLocalTimeHm(activeSession.startedAtMs)}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={openPromptNow}
          className="min-h-[36px] rounded-xl border border-[#D7FF40] bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95 transition"
        >
          End &amp; Log
        </button>
        <button
          type="button"
          aria-label="Cancel active call timer"
          onClick={dismissCallSession}
          className="rounded-lg p-1 text-white/70 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  // Expanded post-call return logging modal
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Log finished call"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-3 sm:p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border-2 border-[#14121E] bg-[#FFFDF7] p-4 sm:p-5 shadow-[6px_6px_0_#14121E] space-y-3.5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl border-2 border-[#14121E] bg-[#22C55E] text-white flex items-center justify-center shrink-0">
              <PhoneCall className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-[#0F766E]">
                Finished Calling?
              </div>
              <h3 className="font-display text-lg font-extrabold text-[#14121E] leading-tight">
                {activeSession.businessName}
              </h3>
              <p className="text-xs font-mono text-[#5B586B]">
                {activeSession.contactName ? `${activeSession.contactName} · ` : ''}
                {activeSession.phone}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Minimize call timer"
            onClick={minimizePrompt}
            className="rounded-lg border border-[#14121E]/25 bg-white p-1.5 text-[#14121E] hover:bg-[#F5F2EB]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Exact Captured Date, Start Time → End Time & Editable Duration */}
        <div className="rounded-xl border-2 border-[#14121E] bg-[#14121E] p-3 text-white space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#D7FF40] shrink-0" />
              <div>
                <div className="text-[10px] font-bold uppercase text-white/70">
                  Captured Call Window
                </div>
                <div className="font-mono text-lg font-black text-[#D7FF40] tabular-nums leading-tight">
                  {formatCallDuration(effectiveDurationSeconds)}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => applyDeltaSeconds(-60)}
                className="inline-flex min-h-[32px] items-center gap-0.5 rounded-lg border border-white/25 bg-white/10 px-2 text-[10px] font-extrabold text-white hover:bg-white/20"
              >
                <Minus className="w-3 h-3" />
                1m
              </button>
              <button
                type="button"
                onClick={() => applyDeltaSeconds(-15)}
                className="inline-flex min-h-[32px] items-center gap-0.5 rounded-lg border border-white/25 bg-white/10 px-2 text-[10px] font-extrabold text-white hover:bg-white/20"
              >
                -15s
              </button>
              <button
                type="button"
                onClick={() => applyDeltaSeconds(15)}
                className="inline-flex min-h-[32px] items-center gap-0.5 rounded-lg border border-white/25 bg-white/10 px-2 text-[10px] font-extrabold text-white hover:bg-white/20"
              >
                +15s
              </button>
              <button
                type="button"
                onClick={() => applyDeltaSeconds(60)}
                className="inline-flex min-h-[32px] items-center gap-0.5 rounded-lg border border-white/25 bg-white/10 px-2 text-[10px] font-extrabold text-white hover:bg-white/20"
              >
                <Plus className="w-3 h-3" />
                1m
              </button>
            </div>
          </div>

          <div className="text-[11px] font-mono font-bold text-white/85 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-[#D7FF40] shrink-0" />
            <span>{liveTimeRangeLabel}</span>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <label className="block">
              <span className="block text-[9px] font-bold uppercase text-white/60 mb-0.5">
                Date
              </span>
              <input
                type="date"
                value={callDate}
                onChange={(e) => setCallDate(e.target.value)}
                className="w-full rounded-lg border border-white/25 bg-white/10 px-2 py-1 text-[11px] font-mono font-bold text-white focus:border-[#D7FF40] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="block text-[9px] font-bold uppercase text-white/60 mb-0.5">
                Start Time
              </span>
              <input
                type="time"
                value={callStartTime}
                onChange={(e) => setCallStartTime(e.target.value)}
                className="w-full rounded-lg border border-white/25 bg-white/10 px-2 py-1 text-[11px] font-mono font-bold text-white focus:border-[#D7FF40] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="block text-[9px] font-bold uppercase text-white/60 mb-0.5">
                Duration (mm:ss)
              </span>
              <input
                type="text"
                value={durationDraft}
                onChange={(e) => handleDurationInputChange(e.target.value)}
                onBlur={() => {
                  const parsed = parseDurationInput(durationDraft);
                  if (parsed !== null) {
                    setDurationDraft(formatDurationEditable(parsed));
                  }
                }}
                placeholder="04:18"
                className={`w-full rounded-lg border px-2 py-1 text-[11px] font-mono font-bold focus:outline-none ${
                  parsedDuration === null
                    ? 'border-[#FB7185] bg-[#9F1239]/30 text-white'
                    : 'border-white/25 bg-white/10 text-[#D7FF40] focus:border-[#D7FF40]'
                }`}
              />
            </label>
          </div>
        </div>
        <p className="text-[10px] font-semibold text-[#5B586B] -mt-2">
          Start date, start time, and duration are captured automatically from when you tapped Call. Edit any field above if needed.
        </p>

        {/* Outcome Chips + Owner Disconnected Auto-Retry Toggle */}
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {CALL_OUTCOME_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setOutcome(opt.value);
                  if (opt.value !== 'no_answer') setOwnerDisconnected(false);
                  if (opt.value === 'won' || opt.value === 'lost') setMarkDone(true);
                  else setMarkDone(false);
                }}
                className={`min-h-[38px] rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                  !ownerDisconnected && outcome === opt.value
                    ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                    : 'border-[#14121E]/25 bg-white text-[#14121E] hover:bg-[#D7FF40]'
                }`}
              >
                {opt.shortLabel}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setOwnerDisconnected((v) => {
                  const next = !v;
                  if (next) {
                    setOutcome('no_answer');
                    setMarkDone(false);
                  }
                  return next;
                });
              }}
              className={`min-h-[38px] inline-flex items-center gap-1 rounded-lg border-2 px-2.5 py-1 text-[11px] font-extrabold transition ${
                ownerDisconnected
                  ? 'border-[#9F1239] bg-[#FFE4E6] text-[#9F1239]'
                  : 'border-[#E11D48]/40 bg-white text-[#9F1239] hover:bg-[#FFE4E6]/60'
              }`}
            >
              <PhoneOff className="w-3.5 h-3.5" />
              Owner Disconnected
            </button>
          </div>

          {autoRetryActive && (
            <div className="rounded-xl border-2 border-[#14121E] bg-[#FEF3C7] p-2.5 text-[11px] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 font-extrabold text-[#92400E]">
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  {willAutoPostpone
                    ? `Auto-Postpone → ${retryPreviewSlot.humanLabel}`
                    : `Auto 2-Attempt Rule: Saving schedules Attempt 2/2 for ${retryPreviewSlot.humanLabel}`}
                </span>
                <span className="rounded border border-[#92400E]/40 bg-white px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#92400E]">
                  {previewAttempt.attemptsDone >= 1 ? 'Attempt 2/2' : 'Attempt 1/2'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {previewAttempt.attemptsDone === 0 && (
                  <button
                    type="button"
                    onClick={() => setForcePostponeNow((v) => !v)}
                    className={`rounded-md border px-2 py-1 text-[10px] font-extrabold ${
                      forcePostponeNow
                        ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                        : 'border-[#92400E]/40 bg-white text-[#92400E]'
                    }`}
                  >
                    {forcePostponeNow ? 'Postponing Now' : 'Skip 2nd Try & Postpone Now'}
                  </button>
                )}
                {willAutoPostpone &&
                  AUTO_POSTPONE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPostponeOption(opt.id)}
                      className={`rounded-md border px-2 py-1 text-[10px] font-extrabold ${
                        postponeOption === opt.id
                          ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                          : 'border-[#92400E]/30 bg-white text-[#14121E]'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>

        {/* Voice Note + Summary */}
        <div className="space-y-1.5">
          <VoiceFieldFillButton
            label="Voice Summary"
            hint="Speak what the client said & next step..."
            compact
            onTranscript={(transcript) => {
              const clean = sanitizeText(transcript, 400);
              if (!clean) return [];
              setSummaryText((prev) => (prev ? `${prev} ${clean}` : clean).slice(0, 540));
              return ['Call Summary'];
            }}
          />
          <textarea
            rows={2}
            value={summaryText}
            onChange={(e) => setSummaryText(e.target.value)}
            placeholder="Quick summary (optional — date, time, duration & outcome save automatically)..."
            className="studio-input text-xs resize-none"
            maxLength={540}
          />
        </div>

        {/* Next Follow-Up Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-[#5B586B]">
          <div className="flex flex-wrap items-center gap-1">
            <span>Next:</span>
            {([0, 1, 3, 7] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setNextDays(d);
                  setMarkDone(false);
                }}
                className={`min-h-[34px] rounded-md border px-2 py-0.5 text-[11px] font-extrabold ${
                  !markDone && nextDays === d
                    ? 'border-[#14121E] bg-[#D7FF40] text-[#14121E]'
                    : 'border-[#14121E]/20 bg-white text-[#14121E]'
                }`}
              >
                {d === 0 ? 'Keep' : `+${d}d`}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setMarkDone((v) => !v)}
              className={`min-h-[34px] rounded-md border px-2 py-0.5 text-[11px] font-extrabold ${
                markDone
                  ? 'border-[#14121E] bg-[#CCFBF1] text-[#0F766E]'
                  : 'border-[#14121E]/20 bg-white text-[#14121E]'
              }`}
            >
              Mark Done
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={dismissCallSession}
            className="min-h-[42px] rounded-xl border border-[#14121E]/25 bg-white px-3 py-2 text-xs font-extrabold text-[#9F1239] hover:bg-[#FFE4E6]"
          >
            Didn&apos;t Call
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="studio-btn-primary min-h-[44px] px-4 py-2 text-xs disabled:opacity-60"
          >
            <CheckCircle2 className="w-4 h-4" />
            {saving
              ? 'Saving...'
              : willAutoPostpone
                ? 'Log & Auto-Postpone'
                : autoRetryActive
                  ? 'Log & Schedule 2nd Try'
                  : 'Save Call Log'}
          </button>
        </div>
      </div>
    </div>
  );
}
