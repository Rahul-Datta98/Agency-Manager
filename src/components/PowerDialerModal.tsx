import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  MessageCircle,
  PhoneCall,
  PhoneOff,
  SkipForward,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { CallNoteOutcome, FollowUpReminder } from '../types/erp';
import {
  buildAutoRetryOrPostponePlan,
  buildReminderPatchFromAutoRetry,
  computeAttemptStatus,
} from '../utils/callAutoRetry';
import { buildUpdatedReminderWithCallNote, CALL_OUTCOME_OPTIONS } from '../utils/callNotesUtils';
import { generateSafeId, sanitizeText } from '../utils/erpCalculations';
import { buildSafeTelHref, normalizeLeadWhatsappDigits } from '../utils/leadSheetUtils';
import { computeNextCallSchedule } from '../utils/salesWorkflowUtils';
import {
  buildObjectionReplies,
  buildPowerDialerQueue,
  detectBestCallWindow,
  extractSmartCallTags,
  OBJECTION_CATEGORIES,
  type ObjectionType,
} from '../utils/smartAutomationSuite';
import { Modal } from './Modal';
import { VoiceFieldFillButton } from './VoiceFieldFillButton';
import { useCallTimer } from '../hooks/useCallTimer';
import {
  doesSessionMatchReminder,
  formatCallDuration,
  replaceDurationTag,
  startActiveCallSession,
  toLocalTimeHm,
} from '../utils/callTimerUtils';

interface PowerDialerModalProps {
  open: boolean;
  reminders: FollowUpReminder[];
  agencyName: string;
  currentUserName: string;
  todayIso: string;
  onClose: () => void;
  onUpdateReminder: (id: string, patch: Partial<FollowUpReminder>) => Promise<void>;
  onLogCallClick?: (targetName: string) => void;
  onNotify?: (msg: string) => void;
}

export function PowerDialerModal({
  open,
  reminders,
  agencyName,
  currentUserName,
  todayIso,
  onClose,
  onUpdateReminder,
  onLogCallClick,
  onNotify,
}: PowerDialerModalProps) {
  const queue = useMemo(
    () => buildPowerDialerQueue(reminders, todayIso),
    [reminders, todayIso],
  );
  const [cursor, setCursor] = useState(0);
  const [outcome, setOutcome] = useState<CallNoteOutcome>('connected');
  const [quickNote, setQuickNote] = useState('');
  const [nextDays, setNextDays] = useState<0 | 1 | 3 | 7>(1);
  const [saving, setSaving] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [showObjections, setShowObjections] = useState(false);
  const [objectionType, setObjectionType] = useState<ObjectionType>('price');
  const callLinkRef = useRef<HTMLAnchorElement | null>(null);
  const waLinkRef = useRef<HTMLAnchorElement | null>(null);
  const actionsRef = useRef<{
    advanceNext: () => void;
    logAndNext: (markDone?: boolean) => void;
    saving: boolean;
  }>({
    advanceNext: () => {},
    logAndNext: () => {},
    saving: false,
  });

  const safeIdx = queue.length > 0 ? cursor % queue.length : 0;
  const active = queue[safeIdx] ?? null;

  const {
    activeSession,
    elapsedSeconds,
    dismissCallSession,
    updateDurationManually,
  } = useCallTimer(open);
  const matchingActiveSession = doesSessionMatchReminder(activeSession, active)
    ? activeSession
    : null;

  useEffect(() => {
    if (!open || !active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        if (!actionsRef.current.saving) {
          actionsRef.current.logAndNext(false);
        }
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'c' && callLinkRef.current) {
        e.preventDefault();
        callLinkRef.current.click();
      } else if (key === 'w' && waLinkRef.current) {
        e.preventDefault();
        waLinkRef.current.click();
      } else if (key === 's') {
        e.preventDefault();
        actionsRef.current.advanceNext();
      } else if (key === '1' || key === '2' || key === '3' || key === '4') {
        const opt = CALL_OUTCOME_OPTIONS[Number(key) - 1];
        if (opt) {
          e.preventDefault();
          setOutcome(opt.value);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, active]);

  if (!open) return null;

  const stopSpeech = () => {
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // ignore
    }
    setSpeaking(false);
  };

  const handleClose = () => {
    stopSpeech();
    onClose();
  };

  const handleReadBrief = () => {
    if (!active || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onNotify?.('Read-aloud is not supported on this browser.');
      return;
    }
    if (speaking) {
      stopSpeech();
      return;
    }
    const text = `Next call: ${active.businessName}. Contact: ${active.contactName || 'Owner'}. Last note: ${active.lastCallStudyBrief || active.clientRemarks || 'No notes yet.'}`;
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.02;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const advanceNext = () => {
    stopSpeech();
    setQuickNote('');
    setOutcome('connected');
    setShowObjections(false);
    setCursor((prev) => (queue.length > 1 ? (prev + 1) % queue.length : 0));
  };

  const handleLogAndNext = async (markDone = false) => {
    if (!active) return;
    setSaving(true);
    try {
      const nextSchedule =
        !markDone && nextDays > 0
          ? computeNextCallSchedule(nextDays, active.followUpTime || '11:00')
          : null;
      const baseSummary =
        sanitizeText(quickNote, 540) ||
        `Power dialer outcome: ${CALL_OUTCOME_OPTIONS.find((o) => o.value === outcome)?.label ?? outcome}`;
      const callDurationSec = matchingActiveSession ? Math.max(0, elapsedSeconds) : 0;
      const calledAtIso = matchingActiveSession
        ? new Date(matchingActiveSession.startedAtMs).toISOString()
        : new Date().toISOString();
      const summary = replaceDurationTag(baseSummary, callDurationSec);

      const patch = buildUpdatedReminderWithCallNote(
        active,
        {
          id: generateSafeId('cn'),
          calledAt: calledAtIso,
          loggedBy: sanitizeText(currentUserName, 80) || 'Caller',
          outcome,
          spokenLanguage: 'english',
          summaryText: summary,
          clientObjection: '',
          nextCallTalkTrack: '',
        },
        {
          nextDate: nextSchedule?.followUpDate,
          nextTime: nextSchedule?.followUpTime,
        },
      );
      if (markDone) patch.status = 'completed';

      await onUpdateReminder(active.id, patch);
      if (matchingActiveSession) {
        dismissCallSession();
      }
      onNotify?.(
        markDone
          ? `Closed ${active.businessName}${callDurationSec > 0 ? ` (${formatCallDuration(callDurationSec)})` : ''} — moving to next!`
          : `Logged ${active.businessName}${callDurationSec > 0 ? ` (${formatCallDuration(callDurationSec)})` : ''} — loaded next lead!`,
      );
      advanceNext();
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnectedAutoRetry = async () => {
    if (!active) return;
    setSaving(true);
    try {
      const callDurationSec = matchingActiveSession ? Math.max(0, elapsedSeconds) : 0;
      const calledAtIso = matchingActiveSession
        ? new Date(matchingActiveSession.startedAtMs).toISOString()
        : new Date().toISOString();
      const plan = buildAutoRetryOrPostponePlan({
        businessName: active.businessName,
        existingCallUpdates: active.callUpdates,
        wasDisconnectedByOwner: true,
        postponeOption: 'tomorrow',
        noteSummary: quickNote,
        calledAtIso,
        durationSeconds: callDurationSec,
        loggedBy: sanitizeText(currentUserName, 80) || 'Caller',
      });
      const patch = buildReminderPatchFromAutoRetry(active, plan);
      await onUpdateReminder(active.id, patch);
      if (matchingActiveSession) {
        dismissCallSession();
      }
      onNotify?.(plan.humanMessage);
      advanceNext();
    } finally {
      setSaving(false);
    }
  };

  actionsRef.current = {
    advanceNext,
    logAndNext: (markDone = false) => {
      void handleLogAndNext(markDone);
    },
    saving,
  };

  const telHref = active ? buildSafeTelHref(active.phone) : null;
  const waDigits = active ? normalizeLeadWhatsappDigits(active.phone) : '';
  const bestWindow = active ? detectBestCallWindow(active) : null;
  const smartTags = active
    ? extractSmartCallTags(`${active.clientRemarks} ${active.lastCallStudyBrief || ''}`)
    : [];
  const objectionReplies = active
    ? buildObjectionReplies(objectionType, {
        contactName: active.contactName,
        businessName: active.businessName,
        agencyName,
      })
    : [];

  return (
    <Modal open={open} onClose={handleClose} title="Power Dialer Queue Mode">
      {!active ? (
        <div className="p-6 text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 text-[#0D9488] mx-auto" />
          <p className="font-display text-lg font-extrabold text-[#14121E]">Queue cleared!</p>
          <p className="text-xs text-[#5B586B]">All active follow-up calls are completed.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Progress Bar */}
          <div className="flex items-center justify-between gap-2 text-xs font-extrabold">
            <span className="inline-flex items-center gap-1.5 text-[#7C3AED]">
              <Zap className="w-4 h-4" />
              Lead {safeIdx + 1} of {queue.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleReadBrief}
                className="inline-flex items-center gap-1 rounded-lg border border-[#14121E]/30 bg-white px-2.5 py-1 text-[11px] font-bold text-[#14121E] hover:bg-[#D7FF40]"
              >
                {speaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                {speaking ? 'Stop' : 'Listen Brief'}
              </button>
              <button
                type="button"
                onClick={advanceNext}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#14121E]/30 bg-[#FAF7F0] px-2.5 py-1 text-[11px] font-bold text-[#14121E] hover:bg-white"
              >
                <SkipForward className="w-3.5 h-3.5" />
                Skip
                <kbd className="hidden sm:inline rounded border border-[#14121E]/25 bg-white px-1 text-[9px] font-mono">
                  S
                </kbd>
              </button>
            </div>
          </div>

          {/* Active Lead Card */}
          <div className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF7] p-4 shadow-[3px_3px_0_#14121E] space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-xl font-extrabold text-[#14121E]">
                  {active.businessName}
                </h3>
                <p className="text-xs font-bold text-[#5B586B]">
                  {active.contactName || 'Contact'} ·{' '}
                  <span className="font-mono text-[#14121E]">{active.phone || 'No phone'}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(() => {
                  const att = computeAttemptStatus(active);
                  return (
                    <span
                      className={`rounded-lg border px-2 py-1 text-[10px] font-extrabold uppercase ${
                        att.isAutoPostponed
                          ? 'border-[#6D28D9] bg-[#EDE9FE] text-[#5B21B6]'
                          : att.isReadyForSecondAttempt
                            ? 'border-[#D97706] bg-[#FEF3C7] text-[#92400E]'
                            : 'border-[#14121E]/25 bg-white text-[#14121E]'
                      }`}
                    >
                      {att.statusLabel}
                    </span>
                  );
                })()}
                <span
                  className={`rounded-lg border px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                    active.followUpDate < todayIso
                      ? 'border-[#E11D48] bg-[#FFE4E6] text-[#9F1239]'
                      : 'border-[#14121E] bg-[#D7FF40] text-[#14121E]'
                  }`}
                >
                  {active.followUpDate < todayIso ? 'OVERDUE' : active.followUpDate}
                </span>
              </div>
            </div>

            {(bestWindow || smartTags.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {bestWindow && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#0D9488]/40 bg-[#CCFBF1] px-2 py-0.5 text-[10px] font-extrabold text-[#0F766E]">
                    <Clock className="w-3 h-3" />
                    Best Time: {bestWindow}
                  </span>
                )}
                {smartTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md bg-[#EDE9FE] px-2 py-0.5 text-[10px] font-bold text-[#6D28D9]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-[#14121E]/15 bg-white p-2.5 text-xs text-[#14121E] leading-relaxed">
              <div className="text-[10px] font-extrabold uppercase text-[#6D28D9] mb-0.5">
                Previous Brief / What to Say
              </div>
              {active.lastCallStudyBrief || active.clientRemarks || 'No previous remarks logged.'}
            </div>

            {matchingActiveSession && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#14121E] bg-[#14121E] px-3 py-2 text-white">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#22C55E] animate-pulse shrink-0" />
                  <div className="text-[11px] font-mono">
                    <span className="font-black text-[#D7FF40] tabular-nums">
                      {formatCallDuration(elapsedSeconds)}
                    </span>
                    <span className="ml-2 text-[10px] text-white/75">
                      started {toLocalTimeHm(matchingActiveSession.startedAtMs)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => updateDurationManually(elapsedSeconds - 15)}
                    className="rounded border border-white/25 bg-white/10 px-1.5 py-0.5 text-[10px] font-bold hover:bg-white/20"
                  >
                    -15s
                  </button>
                  <button
                    type="button"
                    onClick={() => updateDurationManually(elapsedSeconds + 15)}
                    className="rounded border border-white/25 bg-white/10 px-1.5 py-0.5 text-[10px] font-bold hover:bg-white/20"
                  >
                    +15s
                  </button>
                </div>
              </div>
            )}

            {/* Big Action Buttons */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
              {telHref ? (
                <a
                  ref={callLinkRef}
                  href={telHref}
                  onClick={() => {
                    startActiveCallSession({
                      businessName: active.businessName,
                      contactName: active.contactName,
                      phone: active.phone,
                      reminderId: active.id,
                      leadId: active.leadId || undefined,
                      clientId: active.clientId || undefined,
                      source: 'power_dialer',
                    });
                    onLogCallClick?.(active.businessName);
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#22C55E] px-3 py-2.5 text-xs font-extrabold text-white shadow-[2px_2px_0_#14121E]"
                >
                  <PhoneCall className="w-4 h-4" />
                  <span>Call Now</span>
                  <kbd className="hidden sm:inline rounded bg-black/20 px-1 text-[9px] font-mono">
                    C
                  </kbd>
                </a>
              ) : (
                <div className="flex min-h-[44px] items-center justify-center rounded-xl border border-dashed border-[#14121E]/30 px-3 py-2.5 text-center text-[11px] text-[#5B586B]">
                  No Phone
                </div>
              )}

              {waDigits && (
                <a
                  ref={waLinkRef}
                  href={`https://wa.me/${waDigits}?text=${encodeURIComponent(
                    `Hi ${active.contactName || active.businessName}, calling from ${agencyName} regarding our last chat!`,
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#CCFBF1] px-3 py-2.5 text-xs font-extrabold text-[#0F766E]"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp</span>
                  <kbd className="hidden sm:inline rounded border border-[#0F766E]/30 bg-white/80 px-1 text-[9px] font-mono">
                    W
                  </kbd>
                </a>
              )}

              <button
                type="button"
                onClick={() => setShowObjections((v) => !v)}
                className="col-span-2 sm:col-span-1 min-h-[44px] rounded-xl border-2 border-[#14121E] bg-[#EDE9FE] px-3 py-2.5 text-xs font-extrabold text-[#4C1D95] hover:bg-[#D7FF40]"
              >
                Objection Replies
              </button>
            </div>
          </div>

          {/* Instant 3-Option Zero-Cost Objection Replies */}
          {showObjections && (
            <div className="rounded-2xl border-2 border-[#14121E]/25 bg-[#FAF5FF] p-3 space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {OBJECTION_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setObjectionType(cat.id)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold ${
                      objectionType === cat.id
                        ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                        : 'border-[#14121E]/25 bg-white text-[#14121E]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
              <div className="space-y-1.5">
                {objectionReplies.map((opt) => (
                  <div
                    key={opt.tone}
                    className="rounded-xl border border-[#14121E]/15 bg-white p-2.5 flex items-start justify-between gap-2"
                  >
                    <div className="text-[11px] text-[#14121E]">
                      <span className="font-extrabold text-[#6D28D9] mr-1.5">{opt.tone}:</span>
                      {opt.message}
                    </div>
                    {waDigits && (
                      <a
                        href={`https://wa.me/${waDigits}?text=${encodeURIComponent(opt.message)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg border border-[#14121E] bg-[#22C55E] px-2 py-1 text-[10px] font-extrabold text-white shrink-0"
                      >
                        Send
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Fast Outcome Log & Advance */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {CALL_OUTCOME_OPTIONS.map((opt, idx) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setOutcome(opt.value)}
                  className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold ${
                    outcome === opt.value
                      ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                      : 'border-[#14121E]/25 bg-white text-[#14121E]'
                  }`}
                >
                  {idx < 4 && (
                    <kbd className="hidden sm:inline rounded border border-current/30 px-1 text-[9px] font-mono opacity-80">
                      {idx + 1}
                    </kbd>
                  )}
                  <span>{opt.shortLabel}</span>
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <VoiceFieldFillButton
                  label="Voice Note"
                  hint="Speak the call outcome & next step..."
                  compact
                  onTranscript={(transcript) => {
                    const clean = sanitizeText(transcript, 360);
                    if (!clean) return [];
                    setQuickNote((prev) => (prev ? `${prev} ${clean}` : clean).slice(0, 400));
                    return ['Outcome Note'];
                  }}
                />
                <span className="hidden sm:inline text-[10px] font-semibold text-[#5B586B]">
                  Shortcuts: C Call · W WhatsApp · S Skip · 1–4 Outcome · Ctrl+Enter Log
                </span>
              </div>
              <input
                type="text"
                value={quickNote}
                onChange={(e) => setQuickNote(e.target.value)}
                placeholder="Quick outcome note (or tap Voice Note above)..."
                className="studio-input min-h-[40px] text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1 text-[11px] font-bold text-[#5B586B]">
                <span>Next:</span>
                {([0, 1, 3, 7] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setNextDays(d)}
                    className={`min-h-[34px] rounded-md border px-2 py-0.5 text-[11px] font-extrabold ${
                      nextDays === d
                        ? 'border-[#14121E] bg-[#D7FF40] text-[#14121E]'
                        : 'border-[#14121E]/20 bg-white text-[#14121E]'
                    }`}
                  >
                    {d === 0 ? 'Keep' : `+${d}d`}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDisconnectedAutoRetry()}
                  title="Attempt 1 schedules Attempt 2 (+15m). Attempt 2 auto-postpones to tomorrow."
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] px-3 py-2 text-xs font-extrabold text-[#9F1239] hover:brightness-95 disabled:opacity-60"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                  {computeAttemptStatus(active).isReadyForSecondAttempt
                    ? 'Disconnected → Postpone'
                    : 'Disconnected (Try 2/2)'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleLogAndNext(true)}
                  className="studio-btn-outline min-h-[44px] px-3 py-2 text-xs disabled:opacity-60"
                >
                  Mark Done
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleLogAndNext(false)}
                  className="studio-btn-primary min-h-[44px] px-4 py-2 text-xs disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Log & Next'}
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
