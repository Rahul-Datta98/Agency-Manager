import React, { useEffect, useMemo, useState } from 'react';
import {
  Brain,
  Calendar,
  Check,
  Clock,
  Copy,
  ListPlus,
  Loader2,
  MessageCircle,
  MessageSquareQuote,
  PhoneCall,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import type { CallNoteEntry, CallNoteOutcome, FollowUpReminder } from '../types/erp';
import { getClientAuthHeaders, reportApiDiagnosticError } from '../lib/apiClient';
import { generateSafeId, sanitizeText } from '../utils/erpCalculations';
import {
  buildCallHistoryStudyDigest,
  buildUpdatedReminderWithCallNote,
  CALL_OUTCOME_OPTIONS,
  getEffectiveCallHistory,
  getOutcomeMeta,
} from '../utils/callNotesUtils';
import {
  buildCalledAtIso,
  computeElapsedSeconds,
  doesSessionMatchReminder,
  extractDurationSecondsFromSummary,
  formatCallDuration,
  formatCallTimeRange,
  formatDurationEditable,
  loadActiveCallSession,
  parseDurationInput,
  replaceDurationTag,
  saveActiveCallSession,
  stripDurationTag,
  toLocalDateIso,
  toLocalTimeHm,
} from '../utils/callTimerUtils';
import { computeNextCallSchedule } from '../utils/salesWorkflowUtils';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { Modal } from './Modal';
import { VoiceCallNoteInput, type VoiceNoteConvertedResult } from './VoiceCallNoteInput';

interface AiCallStudyResult {
  overallSummary: string;
  clientPreferences: string[];
  objectionsToHandle: string[];
  whatToSayNext: string;
  suggestedQuestions: string[];
  suggestedWhatsapp: string;
  combinedBriefLine: string;
}

interface CallHistoryStudyModalProps {
  reminder: FollowUpReminder | null;
  agencyName: string;
  currentUserName: string;
  onClose: () => void;
  onUpdateReminder: (id: string, patch: Partial<FollowUpReminder>) => Promise<void>;
  onCreateTaskFromCallTip?: (payload: {
    clientId: string;
    businessName: string;
    title: string;
    notes: string;
    dueDate: string;
  }) => Promise<void> | void;
  onNotify?: (msg: string) => void;
}

function buildQuickWhatsAppHref(phone: string, text: string): string | null {
  const digits = (phone || '').replace(/[^\d]/g, '');
  if (digits.length < 8) return null;
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

export function CallHistoryStudyModal({
  reminder,
  agencyName,
  currentUserName,
  onClose,
  onUpdateReminder,
  onCreateTaskFromCallTip,
  onNotify,
}: CallHistoryStudyModalProps) {
  const [outcome, setOutcome] = useState<CallNoteOutcome>('connected');
  const [summaryText, setSummaryText] = useState('');
  const [clientObjection, setClientObjection] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [nextCallTalkTrack, setNextCallTalkTrack] = useState('');
  const [spokenLanguage, setSpokenLanguage] = useState<CallNoteEntry['spokenLanguage']>('auto');
  const [nextDaysPreset, setNextDaysPreset] = useState<0 | 1 | 3 | 7>(0);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [callDate, setCallDate] = useState(() => toLocalDateIso(Date.now()));
  const [callStartTime, setCallStartTime] = useState(() => toLocalTimeHm(Date.now()));
  const [durationDraft, setDurationDraft] = useState('00:00');
  const [linkedSessionId, setLinkedSessionId] = useState<string | null>(null);

  const [studying, setStudying] = useState(false);
  const [studyError, setStudyError] = useState<string | null>(null);
  const [studyResult, setStudyResult] = useState<AiCallStudyResult | null>(null);
  const [copiedNextTip, setCopiedNextTip] = useState(false);
  const [creatingTipTask, setCreatingTipTask] = useState(false);
  const [tipTaskCreated, setTipTaskCreated] = useState(false);

  // Auto-populate exact Date, Start Time, and live Duration if a call session matches this reminder
  useEffect(() => {
    if (!reminder) return;
    const session = loadActiveCallSession();
    if (doesSessionMatchReminder(session, reminder) && session) {
      setCallDate(toLocalDateIso(session.startedAtMs));
      setCallStartTime(toLocalTimeHm(session.startedAtMs));
      setDurationDraft(formatDurationEditable(computeElapsedSeconds(session, Date.now())));
      setLinkedSessionId(session.id);
    } else {
      setCallDate(toLocalDateIso(Date.now()));
      setCallStartTime(toLocalTimeHm(Date.now()));
      setDurationDraft('00:00');
      setLinkedSessionId(null);
    }
  }, [reminder?.id]);

  const history = useMemo(
    () => (reminder ? getEffectiveCallHistory(reminder) : []),
    [reminder],
  );
  const digest = useMemo(
    () => (reminder ? buildCallHistoryStudyDigest(reminder) : null),
    [reminder],
  );

  if (!reminder || !digest) return null;

  const handleVoiceConverted = (res: VoiceNoteConvertedResult) => {
    setSummaryText((prev) =>
      prev.trim() ? `${prev.trim()} ${res.summaryText}` : res.summaryText,
    );
    setSpokenLanguage(res.detectedLanguage);
    setOutcome(res.suggestedOutcome);
    if (res.clientObjection && !clientObjection.trim()) {
      setClientObjection(res.clientObjection);
    }
    if (res.nextAction && !nextAction.trim()) {
      setNextAction(res.nextAction);
    }
    if (res.nextCallTalkTrack) {
      setNextCallTalkTrack(res.nextCallTalkTrack);
    }
    setFormError(null);
  };

  const handleSaveCallUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSummaryRaw = sanitizeText(summaryText, 540);
    if (!cleanSummaryRaw) {
      setFormError('Record a voice note or type what the client said.');
      return;
    }
    const parsedDuration = parseDurationInput(durationDraft);
    if (parsedDuration === null) {
      setFormError('Enter duration like 04:18, 5m, or 90s.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const nextSchedule =
        nextDaysPreset > 0
          ? computeNextCallSchedule(nextDaysPreset, reminder.followUpTime || '11:00')
          : null;
      const calledAtIso = buildCalledAtIso(callDate, callStartTime);
      const taggedSummary = replaceDurationTag(cleanSummaryRaw, parsedDuration);

      const patch = buildUpdatedReminderWithCallNote(
        reminder,
        {
          id: generateSafeId('cn'),
          calledAt: calledAtIso,
          loggedBy: sanitizeText(currentUserName, 80) || 'Team Member',
          outcome,
          spokenLanguage,
          summaryText: taggedSummary,
          clientObjection: sanitizeText(clientObjection, 240),
          nextCallTalkTrack: sanitizeText(nextCallTalkTrack, 300),
        },
        {
          nextAction: sanitizeText(nextAction, 200),
          nextDate: nextSchedule?.followUpDate,
          nextTime: nextSchedule?.followUpTime,
        },
      );

      await onUpdateReminder(reminder.id, patch);
      if (linkedSessionId) {
        const currentSession = loadActiveCallSession();
        if (currentSession?.id === linkedSessionId) {
          saveActiveCallSession(null);
        }
        setLinkedSessionId(null);
      }
      setSummaryText('');
      setClientObjection('');
      setNextAction('');
      setNextCallTalkTrack('');
      setSpokenLanguage('auto');
      setNextDaysPreset(0);
      setCallDate(toLocalDateIso(Date.now()));
      setCallStartTime(toLocalTimeHm(Date.now()));
      setDurationDraft('00:00');
      setStudyResult(null);
      onNotify?.(
        `Saved call update${parsedDuration > 0 ? ` (${formatCallDuration(parsedDuration)})` : ''} for ${reminder.businessName}.`,
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCallEntry = async (entryId: string) => {
    const existing = Array.isArray(reminder.callUpdates) ? reminder.callUpdates : [];
    const remaining = existing.filter((item) => item.id !== entryId);
    await onUpdateReminder(reminder.id, {
      callUpdates: remaining,
      clientRemarks: remaining[0]?.summaryText ?? reminder.clientRemarks,
    });
    onNotify?.('Deleted call update entry.');
  };

  const handleRunAiStudy = async () => {
    if (history.length === 0) {
      setStudyError('Log at least one call note before running AI Call Study.');
      return;
    }
    setStudying(true);
    setStudyError(null);
    try {
      const authHeaders = await getClientAuthHeaders();
      const res = await fetch('/api/ai/call-study', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          agencyName,
          businessName: reminder.businessName,
          contactName: reminder.contactName,
          calls: history,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        study?: AiCallStudyResult;
        error?: string;
      };
      if (!res.ok || !json.study) {
        const msg = json.error || 'AI Call Study failed. Please try again.';
        reportApiDiagnosticError('/api/ai/call-study', res.status, msg);
        setStudyError(msg);
        return;
      }
      setStudyResult(json.study);
      if (json.study.combinedBriefLine) {
        await onUpdateReminder(reminder.id, {
          lastCallStudyBrief: json.study.combinedBriefLine.slice(0, 1000),
        });
      }
      onNotify?.(`AI studied ${history.length} call${history.length === 1 ? '' : 's'} for ${reminder.businessName}.`);
    } catch {
      setStudyError('Network issue while studying calls. Please try again.');
    } finally {
      setStudying(false);
    }
  };

  const handleCopyTalkTrack = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNextTip(true);
      onNotify?.('Copied next-call talking points.');
      window.setTimeout(() => setCopiedNextTip(false), 1800);
    } catch {
      onNotify?.('Copy blocked by browser.');
    }
  };

  const handleTurnTipIntoTask = async (tipText: string) => {
    if (!onCreateTaskFromCallTip || !tipText.trim()) return;
    setCreatingTipTask(true);
    try {
      await onCreateTaskFromCallTip({
        clientId: reminder.clientId,
        businessName: reminder.businessName,
        title: `Follow up: ${reminder.businessName}`,
        notes: tipText.trim(),
        dueDate: reminder.followUpDate,
      });
      setTipTaskCreated(true);
      onNotify?.(`Task created from AI call tip for ${reminder.businessName}.`);
      window.setTimeout(() => setTipTaskCreated(false), 2600);
    } finally {
      setCreatingTipTask(false);
    }
  };

  const waHref = studyResult?.suggestedWhatsapp
    ? buildQuickWhatsAppHref(reminder.phone, studyResult.suggestedWhatsapp)
    : null;

  return (
    <Modal
      open={Boolean(reminder)}
      onClose={onClose}
      title={`Call Notes & Study · ${reminder.businessName}`}
    >
      <div className="space-y-5 max-h-[78vh] overflow-y-auto pr-1">
        {/* Top Client Summary Strip */}
        <div className="rounded-xl border-2 border-[#14121E] bg-[#D7FF40]/40 p-3 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#14121E] flex items-center gap-1.5">
              <PhoneCall className="w-3.5 h-3.5" />
              <span>
                {reminder.contactName || reminder.businessName}
                {reminder.phone ? ` · ${reminder.phone}` : ''}
              </span>
            </div>
            <p className="text-[11px] font-semibold text-[#14121E]/80 mt-0.5">
              {digest.quickStudyLine}
            </p>
          </div>
          <span className="rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1 font-mono text-xs font-extrabold text-[#14121E] shrink-0">
            {digest.totalCalls} Call{digest.totalCalls === 1 ? '' : 's'}
          </span>
        </div>

        {/* Fast Add Call Update Form (with Voice Input) */}
        <form
          onSubmit={(e) => void handleSaveCallUpdate(e)}
          className="rounded-2xl border-2 border-[#14121E] bg-white p-3.5 space-y-3 shadow-[3px_3px_0_#14121E]"
        >
          <div className="text-xs font-extrabold uppercase tracking-wider text-[#6D28D9] flex items-center gap-1.5">
            <MessageSquareQuote className="w-4 h-4" />
            Add New Call Update (Plain English for Whole Team)
          </div>

          <VoiceCallNoteInput
            businessName={reminder.businessName}
            contactName={reminder.contactName}
            currentText={summaryText}
            onConverted={handleVoiceConverted}
            onNotify={onNotify}
            compact
          />

          {/* Outcome Quick Chips */}
          <div className="flex flex-wrap gap-1.5">
            {CALL_OUTCOME_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setOutcome(opt.value)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                  outcome === opt.value
                    ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                    : 'border-[#14121E]/25 bg-[#FAF8F2] text-[#14121E] hover:bg-[#D7FF40]/40'
                }`}
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>

          {/* Exact Call Date, Start Time & Duration */}
          <div className="rounded-xl border border-[#14121E]/20 bg-[#FAF8F2] p-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-[#0F766E]">
                <Clock className="w-3.5 h-3.5" />
                {linkedSessionId ? 'Auto-Captured from Call Timer' : 'Call Date, Start Time & Duration'}
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {([
                  { label: '30s', sec: 30 },
                  { label: '2m', sec: 120 },
                  { label: '5m', sec: 300 },
                  { label: '10m', sec: 600 },
                ] as const).map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setDurationDraft(formatDurationEditable(preset.sec));
                      setFormError(null);
                    }}
                    className="rounded border border-[#14121E]/20 bg-white px-1.5 py-0.5 text-[10px] font-mono font-bold text-[#14121E] hover:bg-[#D7FF40]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="block text-[10px] font-bold text-[#5B586B] mb-0.5">Date</span>
                <input
                  type="date"
                  value={callDate}
                  onChange={(e) => setCallDate(e.target.value)}
                  className="studio-input py-1.5 text-[11px] font-mono"
                />
              </label>
              <label className="block">
                <span className="block text-[10px] font-bold text-[#5B586B] mb-0.5">Start Time</span>
                <input
                  type="time"
                  value={callStartTime}
                  onChange={(e) => setCallStartTime(e.target.value)}
                  className="studio-input py-1.5 text-[11px] font-mono"
                />
              </label>
              <label className="block">
                <span className="block text-[10px] font-bold text-[#5B586B] mb-0.5">
                  Duration (mm:ss)
                </span>
                <input
                  type="text"
                  value={durationDraft}
                  onChange={(e) => {
                    setDurationDraft(e.target.value);
                    setFormError(null);
                  }}
                  onBlur={() => {
                    const parsed = parseDurationInput(durationDraft);
                    if (parsed !== null) {
                      setDurationDraft(formatDurationEditable(parsed));
                    }
                  }}
                  placeholder="04:18"
                  className="studio-input py-1.5 text-[11px] font-mono"
                />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-extrabold text-[#14121E] mb-1">
              What the Client Said (in simple English) *
            </label>
            <textarea
              rows={3}
              value={summaryText}
              onChange={(e) => {
                setSummaryText(e.target.value);
                setFormError(null);
              }}
              placeholder="e.g., Client liked the reel samples, asked for a 20k starter quote, and wants us to call Tuesday evening..."
              className="studio-input text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-[#5B586B] mb-1">
                Client Concern / Objection (Optional)
              </label>
              <input
                type="text"
                value={clientObjection}
                onChange={(e) => setClientObjection(e.target.value)}
                placeholder="e.g., Budget is tight, wants partner approval"
                className="studio-input text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#5B586B] mb-1">
                Next Step / Action (Optional)
              </label>
              <input
                type="text"
                value={nextAction}
                onChange={(e) => setNextAction(e.target.value)}
                placeholder="e.g., Send starter quote + call back"
                className="studio-input text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#5B586B] mb-1">
              What to Say on the Next Call (Optional)
            </label>
            <input
              type="text"
              value={nextCallTalkTrack}
              onChange={(e) => setNextCallTalkTrack(e.target.value)}
              placeholder="Auto-filled by voice note or write your own reminder tip..."
              className="studio-input text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#5B586B]">
              <span>Next Call:</span>
              {([
                { days: 0, label: 'Keep date' },
                { days: 1, label: 'Tomorrow' },
                { days: 3, label: '+3 days' },
                { days: 7, label: '+7 days' },
              ] as const).map((item) => (
                <button
                  key={item.days}
                  type="button"
                  onClick={() => setNextDaysPreset(item.days)}
                  className={`rounded-lg border px-2 py-0.5 text-[11px] font-extrabold ${
                    nextDaysPreset === item.days
                      ? 'border-[#14121E] bg-[#D7FF40] text-[#14121E]'
                      : 'border-[#14121E]/25 bg-white text-[#14121E]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="studio-btn-primary px-4 py-2 text-xs disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Call Update'}
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-[#E11D48] bg-[#FFE4E6] px-2.5 py-1.5 text-[11px] font-bold text-[#9F1239] flex items-center gap-1.5"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
        </form>

        {/* Study All Calls & What to Say Next Panel */}
        <div className="rounded-2xl border-2 border-[#14121E] bg-[#FAF7FF] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#14121E]">
              <Brain className="w-4 h-4 text-[#7C3AED]" />
              <span>Study All Calls · What to Say Next</span>
            </div>
            <button
              type="button"
              disabled={studying || history.length === 0}
              onClick={() => void handleRunAiStudy()}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#14121E] px-3 py-1.5 text-[11px] font-extrabold text-[#D7FF40] hover:brightness-110 disabled:opacity-50"
            >
              {studying ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{studying ? 'Studying...' : 'AI Study All Calls'}</span>
            </button>
          </div>

          {studyError && (
            <div
              role="alert"
              className="rounded-lg border border-[#E11D48] bg-[#FFE4E6] px-2.5 py-1.5 text-[11px] font-bold text-[#9F1239]"
            >
              {studyError}
            </div>
          )}

          {studyResult ? (
            <div className="space-y-2.5 text-xs">
              <div className="rounded-xl border border-[#14121E]/20 bg-white p-2.5">
                <div className="text-[10px] font-extrabold uppercase text-[#6D28D9]">
                  Full Story So Far
                </div>
                <p className="mt-1 font-medium text-[#14121E] leading-relaxed">
                  {studyResult.overallSummary}
                </p>
              </div>

              <div className="rounded-xl border-2 border-[#14121E] bg-[#D7FF40]/60 p-2.5 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase text-[#14121E]">
                    What to Say on the Next Call
                  </span>
                  <div className="flex items-center gap-1.5">
                    {onCreateTaskFromCallTip && (
                      <button
                        type="button"
                        disabled={creatingTipTask}
                        onClick={() => void handleTurnTipIntoTask(studyResult.whatToSayNext)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-[#14121E] px-2 py-0.5 text-[10px] font-extrabold text-[#D7FF40] hover:brightness-110 disabled:opacity-60"
                      >
                        {tipTaskCreated ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <ListPlus className="w-3 h-3" />
                        )}
                        {tipTaskCreated
                          ? 'Task Created'
                          : creatingTipTask
                            ? 'Adding...'
                            : 'Create Task'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopyTalkTrack(studyResult.whatToSayNext)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#14121E]"
                    >
                      {copiedNextTip ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedNextTip ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
                <p className="font-bold text-[#14121E] leading-relaxed">
                  {studyResult.whatToSayNext}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {studyResult.clientPreferences.length > 0 && (
                  <div className="rounded-xl border border-[#14121E]/20 bg-white p-2.5">
                    <div className="text-[10px] font-extrabold uppercase text-[#0F766E] mb-1">
                      What Client Cares About
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px] font-medium text-[#14121E]">
                      {studyResult.clientPreferences.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {studyResult.objectionsToHandle.length > 0 && (
                  <div className="rounded-xl border border-[#14121E]/20 bg-white p-2.5">
                    <div className="text-[10px] font-extrabold uppercase text-[#9F1239] mb-1">
                      Concerns to Address First
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px] font-medium text-[#14121E]">
                      {studyResult.objectionsToHandle.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {studyResult.suggestedQuestions.length > 0 && (
                <div className="rounded-xl border border-[#14121E]/20 bg-white p-2.5">
                  <div className="text-[10px] font-extrabold uppercase text-[#3730A3] mb-1">
                    Smart Questions to Ask Next
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] font-medium text-[#14121E]">
                    {studyResult.suggestedQuestions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              {studyResult.suggestedWhatsapp && (
                <div className="rounded-xl border border-[#0F766E]/40 bg-[#F0FDFA] p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold uppercase text-[#0F766E]">
                      Suggested WhatsApp Message
                    </div>
                    <p className="text-[11px] font-medium text-[#14121E] mt-0.5">
                      {studyResult.suggestedWhatsapp}
                    </p>
                  </div>
                  {waHref && (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#22C55E] px-3 py-1.5 text-[11px] font-extrabold text-white shrink-0"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Send
                    </a>
                  )}
                </div>
              )}
            </div>
          ) : reminder.lastCallStudyBrief ? (
            <div className="rounded-xl border border-[#14121E]/20 bg-white p-2.5 text-xs font-medium text-[#14121E] leading-relaxed space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[10px] font-extrabold uppercase text-[#6D28D9]">
                  Last Saved Study Brief
                </div>
                {onCreateTaskFromCallTip && (
                  <button
                    type="button"
                    disabled={creatingTipTask}
                    onClick={() => void handleTurnTipIntoTask(reminder.lastCallStudyBrief || '')}
                    className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-[#D7FF40] px-2 py-0.5 text-[10px] font-extrabold text-[#14121E] hover:brightness-95 disabled:opacity-60"
                  >
                    {tipTaskCreated ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <ListPlus className="w-3 h-3" />
                    )}
                    {tipTaskCreated ? 'Task Created' : 'Turn into Task'}
                  </button>
                )}
              </div>
              <p>{reminder.lastCallStudyBrief}</p>
            </div>
          ) : (
            <p className="text-[11px] font-medium text-[#5B586B]">
              Click &ldquo;AI Study All Calls&rdquo; to read every call update together and get an instant plain-English plan for what to say next.
            </p>
          )}
        </div>

        {/* Chronological Call Updates Timeline */}
        <div className="space-y-2">
          <div className="text-xs font-extrabold uppercase tracking-wider text-[#5B586B]">
            Every Call Update ({history.length})
          </div>

          {history.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#14121E]/30 bg-[#FAF8F2] p-4 text-center text-xs text-[#5B586B]">
              No calls logged yet. Use the Voice Input button above to add your first call summary in seconds.
            </div>
          ) : (
            <div className="space-y-2.5">
              {history.map((entry, idx) => {
                const outcomeMeta = getOutcomeMeta(entry.outcome);
                const isStored = !entry.id.startsWith('legacy_');
                const entryDurationSec = extractDurationSecondsFromSummary(entry.summaryText) ?? 0;
                const cleanBody = stripDurationTag(entry.summaryText) || entry.summaryText;
                return (
                  <div
                    key={entry.id}
                    className="rounded-xl border-2 border-[#14121E]/20 bg-white p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-[#14121E] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#D7FF40]">
                          Call #{history.length - idx}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${outcomeMeta.badgeClass}`}
                        >
                          {outcomeMeta.shortLabel}
                        </span>
                        {entryDurationSec > 0 && (
                          <span className="inline-flex items-center gap-1 rounded border border-[#0F766E] bg-[#CCFBF1] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#0F766E]">
                            <Clock className="w-2.5 h-2.5" />
                            {formatCallDuration(entryDurationSec)}
                          </span>
                        )}
                        <span className="rounded bg-[#F5F2EB] px-1.5 py-0.5 text-[10px] font-bold text-[#5B586B] capitalize">
                          {entry.spokenLanguage}
                        </span>
                      </div>
                      {isStored && (
                        <ConfirmDeleteButton
                          ariaLabel={`Delete call update ${entry.id}`}
                          onConfirm={() => handleDeleteCallEntry(entry.id)}
                          size="xs"
                        />
                      )}
                    </div>
                    <div className="inline-flex flex-wrap items-center gap-1.5 text-[10px] font-mono font-bold text-[#5B586B]">
                      <Calendar className="w-3 h-3 text-[#0F766E]" />
                      <span>{formatCallTimeRange(entry.calledAt, entryDurationSec)}</span>
                      <span className="text-[#14121E]/40">·</span>
                      <span className="font-sans">{entry.loggedBy}</span>
                    </div>
                    <p className="text-xs font-medium text-[#14121E] leading-relaxed whitespace-pre-wrap">
                      {cleanBody}
                    </p>
                    {entry.clientObjection && (
                      <div className="text-[11px] font-bold text-[#9F1239]">
                        Concern: {entry.clientObjection}
                      </div>
                    )}
                    {entry.nextCallTalkTrack && (
                      <div className="text-[11px] font-bold text-[#0F766E]">
                        Next Tip: {entry.nextCallTalkTrack}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
