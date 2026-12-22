import React, { useState } from 'react';
import { CheckCircle2, Clock, Minus, PhoneCall, Plus, X } from 'lucide-react';
import type { CallNoteOutcome, FollowUpReminder } from '../types/erp';
import { useCallTimer } from '../hooks/useCallTimer';
import { buildUpdatedReminderWithCallNote, CALL_OUTCOME_OPTIONS } from '../utils/callNotesUtils';
import {
  findMatchingReminderForSession,
  formatCallDuration,
  prependDurationTag,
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
  const [summaryText, setSummaryText] = useState('');
  const [nextDays, setNextDays] = useState<0 | 1 | 3 | 7>(1);
  const [markDone, setMarkDone] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!activeSession) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      const outcomeLabel =
        CALL_OUTCOME_OPTIONS.find((o) => o.value === outcome)?.label ?? outcome;
      const baseSummary =
        sanitizeText(summaryText, 540) ||
        `Call completed — ${outcomeLabel}.`;
      const taggedSummary = prependDurationTag(baseSummary, elapsedSeconds);
      const callEntry = {
        id: generateSafeId('cn'),
        calledAt: new Date().toISOString(),
        loggedBy: sanitizeText(currentUserName, 80) || 'Team Member',
        outcome,
        spokenLanguage: 'english' as const,
        summaryText: taggedSummary,
        clientObjection: '',
        nextCallTalkTrack: '',
      };

      const matched = findMatchingReminderForSession(reminders, activeSession);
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
        `Saved ${formatCallDuration(elapsedSeconds)} call log for ${activeSession.businessName}.`,
      );
      setSummaryText('');
      setOutcome('connected');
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
          <div className="font-mono text-xs font-black text-[#D7FF40] tabular-nums">
            {formatCallDuration(elapsedSeconds)}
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

        {/* Adjustable Free Call Timer */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#14121E] bg-[#14121E] px-3 py-2.5 text-white">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#D7FF40]" />
            <div>
              <div className="text-[10px] font-bold uppercase text-white/70">
                Tracked Duration
              </div>
              <div className="font-mono text-xl font-black text-[#D7FF40] tabular-nums leading-none">
                {formatCallDuration(elapsedSeconds)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => updateDurationManually(elapsedSeconds - 60)}
              className="inline-flex min-h-[36px] items-center gap-0.5 rounded-lg border border-white/30 bg-white/10 px-2 text-[11px] font-extrabold text-white hover:bg-white/20"
            >
              <Minus className="w-3 h-3" />
              1m
            </button>
            <button
              type="button"
              onClick={() => updateDurationManually(elapsedSeconds + 60)}
              className="inline-flex min-h-[36px] items-center gap-0.5 rounded-lg border border-white/30 bg-white/10 px-2 text-[11px] font-extrabold text-white hover:bg-white/20"
            >
              <Plus className="w-3 h-3" />
              1m
            </button>
          </div>
        </div>
        <p className="text-[10px] font-semibold text-[#5B586B] -mt-2">
          Timer tracks time spent outside the app after tapping Call Now. Adjust above if needed.
        </p>

        {/* Outcome Chips */}
        <div className="flex flex-wrap gap-1.5">
          {CALL_OUTCOME_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                setOutcome(opt.value);
                if (opt.value === 'won' || opt.value === 'lost') setMarkDone(true);
              }}
              className={`min-h-[38px] rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                outcome === opt.value
                  ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                  : 'border-[#14121E]/25 bg-white text-[#14121E] hover:bg-[#D7FF40]'
              }`}
            >
              {opt.shortLabel}
            </button>
          ))}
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
            placeholder="Quick summary (optional — duration & outcome save automatically)..."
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
            {saving ? 'Saving...' : 'Save Call Log'}
          </button>
        </div>
      </div>
    </div>
  );
}
