import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  MessageCircle,
  Mic,
  PhoneCall,
  Save,
  Search,
} from 'lucide-react';
import type {
  CallNoteEntry,
  CallNoteOutcome,
  FollowUpReminder,
  LeadContact,
  VoiceInputLanguage,
} from '../types/erp';
import { useCallTimer } from '../hooks/useCallTimer';
import {
  buildUpdatedReminderWithCallNote,
  CALL_OUTCOME_OPTIONS,
} from '../utils/callNotesUtils';
import {
  formatCallDuration,
  formatDurationTag,
  startActiveCallSession,
  toLocalDateIso,
  toLocalTimeHm,
} from '../utils/callTimerUtils';
import { generateSafeId, sanitizeText } from '../utils/erpCalculations';
import { buildSafeTelHref, normalizeLeadWhatsappDigits } from '../utils/leadSheetUtils';
import { computeNextCallSchedule } from '../utils/salesWorkflowUtils';
import { Modal } from './Modal';
import { VoiceCallNoteInput, type VoiceNoteConvertedResult } from './VoiceCallNoteInput';

export interface QuickTalkTarget {
  kind: 'reminder' | 'lead';
  id: string;
  businessName: string;
  contactName: string;
  phone: string;
  reminder?: FollowUpReminder;
  lead?: LeadContact;
}

interface EmployeeQuickTalkModalProps {
  open: boolean;
  ownerId: string;
  currentUserName: string;
  agencyName: string;
  leads: LeadContact[];
  reminders: FollowUpReminder[];
  initialTarget?: QuickTalkTarget | null;
  onClose: () => void;
  onUpdateReminder?: (id: string, patch: Partial<FollowUpReminder>) => Promise<void>;
  onCreateReminder?: (reminder: FollowUpReminder) => Promise<void>;
  onUpdateLeadNotes?: (id: string, notes: string) => Promise<void> | void;
  onLogCallClick?: (targetName: string) => void;
  onNotify?: (msg: string) => void;
}

export function EmployeeQuickTalkModal({
  open,
  ownerId,
  currentUserName,
  agencyName,
  leads,
  reminders,
  initialTarget = null,
  onClose,
  onUpdateReminder,
  onCreateReminder,
  onUpdateLeadNotes,
  onLogCallClick,
  onNotify,
}: EmployeeQuickTalkModalProps) {
  const [search, setSearch] = useState('');
  const [selectedTarget, setSelectedTarget] = useState<QuickTalkTarget | null>(initialTarget);
  const [outcome, setOutcome] = useState<CallNoteOutcome>('connected');
  const [noteText, setNoteText] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [spokenLanguage, setSpokenLanguage] = useState<VoiceInputLanguage>('auto');
  const [nextDays, setNextDays] = useState<0 | 1 | 3 | 7>(1);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { activeSession, elapsedSeconds, dismissCallSession } = useCallTimer(open);

  useEffect(() => {
    if (!open) return;
    setSelectedTarget(initialTarget);
    setNoteText('');
    setNextAction('');
    setOutcome('connected');
    setNextDays(1);
    setErrorMsg(null);
    setSearch('');
  }, [open, initialTarget]);

  const targetChoices = useMemo<QuickTalkTarget[]>(() => {
    const q = search.trim().toLowerCase();
    const list: QuickTalkTarget[] = [];
    for (const rem of reminders) {
      list.push({
        kind: 'reminder',
        id: rem.id,
        businessName: rem.businessName,
        contactName: rem.contactName || '',
        phone: rem.phone || '',
        reminder: rem,
      });
    }
    for (const lead of leads) {
      if (reminders.some((r) => r.leadId === lead.id && r.status !== 'completed')) continue;
      list.push({
        kind: 'lead',
        id: lead.id,
        businessName: lead.businessName,
        contactName: lead.contactPerson || '',
        phone: lead.phone || '',
        lead,
      });
    }
    if (!q) return list.slice(0, 20);
    return list
      .filter(
        (t) =>
          t.businessName.toLowerCase().includes(q) ||
          t.contactName.toLowerCase().includes(q) ||
          t.phone.toLowerCase().includes(q),
      )
      .slice(0, 20);
  }, [leads, reminders, search]);

  const matchingSession =
    activeSession &&
    selectedTarget &&
    (activeSession.reminderId === selectedTarget.id ||
      activeSession.leadId === selectedTarget.id ||
      activeSession.businessName.toLowerCase() === selectedTarget.businessName.toLowerCase())
      ? activeSession
      : null;

  const telHref = selectedTarget ? buildSafeTelHref(selectedTarget.phone) : null;
  const waDigits = selectedTarget ? normalizeLeadWhatsappDigits(selectedTarget.phone) : '';
  const waHref =
    waDigits && selectedTarget
      ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
          `Hi ${selectedTarget.contactName || selectedTarget.businessName}, this is ${currentUserName} from ${agencyName}. Following up on our conversation!`,
        )}`
      : null;

  const handleDial = () => {
    if (!selectedTarget || !selectedTarget.phone) return;
    startActiveCallSession({
      businessName: selectedTarget.businessName,
      contactName: selectedTarget.contactName,
      phone: selectedTarget.phone,
      reminderId: selectedTarget.kind === 'reminder' ? selectedTarget.id : undefined,
      leadId: selectedTarget.kind === 'lead' ? selectedTarget.id : undefined,
      source: 'employee_work',
    });
    onLogCallClick?.(selectedTarget.businessName);
  };

  const handleVoiceConverted = (res: VoiceNoteConvertedResult) => {
    setNoteText((prev) => {
      const merged = [prev.trim(), res.summaryText.trim()].filter(Boolean).join(' ');
      return merged.slice(0, 1000);
    });
    if (res.detectedLanguage) setSpokenLanguage(res.detectedLanguage);
    if (res.nextAction && !nextAction.trim()) {
      setNextAction(res.nextAction.slice(0, 220));
    }
    if (res.suggestedOutcome) setOutcome(res.suggestedOutcome);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!selectedTarget) {
      setErrorMsg('Select a client or lead first.');
      return;
    }
    const cleanNote = sanitizeText(noteText, 1000);
    if (!cleanNote) {
      setErrorMsg('Talk using the mic or type a short client note before saving.');
      return;
    }

    setSaving(true);
    try {
      const nowMs = Date.now();
      const startedAtMs = matchingSession ? matchingSession.startedAtMs : nowMs;
      const durationSec = matchingSession ? Math.max(0, elapsedSeconds) : 0;
      const callDate = toLocalDateIso(startedAtMs);
      const durationTag = durationSec > 0 ? `${formatDurationTag(durationSec)} ` : '';
      const enrichedSummary = `${durationTag}${cleanNote}`.slice(0, 1000);

      const entry: CallNoteEntry = {
        id: generateSafeId('cn'),
        calledAt: new Date(startedAtMs).toISOString(),
        loggedBy: currentUserName || 'Team Member',
        outcome,
        summaryText: enrichedSummary,
        spokenLanguage,
      };

      const schedule =
        nextDays === 0
          ? { followUpDate: callDate, followUpTime: '17:00' }
          : computeNextCallSchedule(nextDays, '11:00', new Date(startedAtMs));

      if (selectedTarget.kind === 'reminder' && selectedTarget.reminder && onUpdateReminder) {
        const patch = buildUpdatedReminderWithCallNote(selectedTarget.reminder, entry, {
          nextAction: nextAction.trim() || selectedTarget.reminder.nextAction,
          nextDate: schedule.followUpDate,
          nextTime: schedule.followUpTime,
        });
        await onUpdateReminder(selectedTarget.id, patch);
      } else if (selectedTarget.kind === 'lead' && selectedTarget.lead) {
        const existingLeadNote = (selectedTarget.lead.notes || '').trim();
        const combinedLeadNote = `${durationTag}(${callDate} · ${currentUserName}): ${cleanNote}${
          existingLeadNote ? `\n${existingLeadNote}` : ''
        }`.slice(0, 1200);
        if (onUpdateLeadNotes) {
          await onUpdateLeadNotes(selectedTarget.id, combinedLeadNote);
        }
        // Also log a Follow-Up Reminder so exact call timing shows in CallStatsStrip & Call Logs
        if (onCreateReminder) {
          const newRem: FollowUpReminder = {
            id: generateSafeId('rem'),
            ownerId,
            leadId: selectedTarget.id,
            clientId: '',
            businessName: selectedTarget.businessName,
            contactName: selectedTarget.contactName || selectedTarget.businessName,
            phone: selectedTarget.phone || '',
            followUpDate: schedule.followUpDate,
            followUpTime: schedule.followUpTime,
            clientRemarks: enrichedSummary,
            nextAction: nextAction.trim() || 'Follow up after quick call',
            priority: outcome === 'interested' || outcome === 'callback' ? 'urgent' : 'normal',
            status: outcome === 'won' || outcome === 'lost' ? 'completed' : 'upcoming',
            assignedTo: currentUserName || 'Team',
            createdBy: currentUserName || 'Team',
            notifyAdmin: false,
            callUpdates: [entry],
          };
          await onCreateReminder(newRem);
        }
      }

      if (matchingSession) {
        dismissCallSession();
      }
      onNotify?.(
        `Saved client note for ${selectedTarget.businessName}${
          durationSec > 0 ? ` (${formatCallDuration(durationSec)})` : ''
        }.`,
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save client note.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Quick Talk & Client Note"
      subtitle="Speak or type notes, track exact call timing, and save straight to CRM."
    >
      <form onSubmit={handleSave} className="space-y-4">
        {errorMsg && (
          <div className="rounded-xl border border-[#E11D48] bg-[#FFE4E6] px-3 py-2 text-xs font-bold text-[#9F1239]">
            {errorMsg}
          </div>
        )}

        {/* Client / Lead Picker */}
        {!selectedTarget ? (
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--studio-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search client, lead, or phone..."
                className="studio-input !pl-9 text-xs"
              />
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-[var(--studio-border-soft)] rounded-xl border border-[var(--studio-border-soft)] bg-[var(--studio-surface)]">
              {targetChoices.length === 0 ? (
                <div className="p-4 text-center text-xs text-[var(--studio-muted)]">
                  No matching leads or call reminders found.
                </div>
              ) : (
                targetChoices.map((item) => (
                  <button
                    key={`${item.kind}_${item.id}`}
                    type="button"
                    onClick={() => setSelectedTarget(item)}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-[var(--studio-well)] transition flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[var(--studio-ink)] truncate">
                        {item.businessName}
                      </div>
                      <div className="text-[11px] text-[var(--studio-muted)] truncate">
                        {item.contactName || 'Contact'} · {item.phone || 'No phone'} ·{' '}
                        {item.kind === 'reminder' ? 'Call Reminder' : 'Lead Sheet'}
                      </div>
                    </div>
                    <Mic className="w-3.5 h-3.5 text-[var(--studio-accent)] shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Selected Target Card + Instant Call / WhatsApp */}
            <div className="rounded-xl border border-[var(--studio-border-soft)] bg-[var(--studio-well)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-display text-sm font-extrabold text-[var(--studio-ink)] truncate">
                    {selectedTarget.businessName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedTarget(null)}
                    className="text-[11px] font-bold text-[var(--studio-accent)] hover:underline shrink-0"
                  >
                    Change
                  </button>
                </div>
                <div className="text-xs text-[var(--studio-muted)] truncate">
                  {selectedTarget.contactName || 'Decision Maker'} ·{' '}
                  <span className="font-mono font-bold text-[var(--studio-ink)] tabular-nums">
                    {selectedTarget.phone || 'No phone'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {telHref && (
                  <a
                    href={telHref}
                    onClick={handleDial}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#14121E] bg-[#16A34A] px-3 py-2 min-h-[38px] text-xs font-extrabold text-white hover:brightness-105 transition whitespace-nowrap"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    Call &amp; Time
                  </a>
                )}
                {waHref && (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="studio-btn-outline px-2.5 py-2 min-h-[38px] text-xs"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-[#0D9488]" />
                    WA
                  </a>
                )}
              </div>
            </div>

            {/* Live Call Timer Banner when Active */}
            {matchingSession && (
              <div className="rounded-xl border border-[#0D9488] bg-[#0D9488]/10 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-extrabold text-[#0F766E]">
                  <Clock className="w-3.5 h-3.5" />
                  Call Timer Active · Started {toLocalTimeHm(matchingSession.startedAtMs)}
                </span>
                <span className="font-mono text-sm font-extrabold tabular-nums text-[var(--studio-ink)]">
                  {formatCallDuration(elapsedSeconds)}
                </span>
              </div>
            )}

            {/* Voice Talk-to-Note Recorder */}
            <VoiceCallNoteInput
              businessName={selectedTarget.businessName}
              contactName={selectedTarget.contactName}
              currentText={noteText}
              compact
              onConverted={handleVoiceConverted}
              onNotify={onNotify}
            />

            {/* Written / Edited Client Note */}
            <div>
              <label htmlFor="quick-talk-note" className="block text-xs font-bold text-[var(--studio-ink)] mb-1">
                Client Note / Call Summary *
              </label>
              <textarea
                id="quick-talk-note"
                rows={3}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Tap Speak above or type what the client said, budget, objections, deliverables..."
                className="studio-input text-xs"
              />
            </div>

            {/* Outcome & Next Follow-Up */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="quick-talk-outcome" className="block text-xs font-bold text-[var(--studio-ink)] mb-1">
                  Call Outcome
                </label>
                <select
                  id="quick-talk-outcome"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value as CallNoteOutcome)}
                  className="studio-input text-xs font-semibold"
                >
                  {CALL_OUTCOME_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <span className="block text-xs font-bold text-[var(--studio-ink)] mb-1">
                  Next Follow-Up
                </span>
                <div className="flex items-center gap-1">
                  {([0, 1, 3, 7] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setNextDays(days)}
                      className={`flex-1 rounded-lg border px-2 py-2 text-[11px] font-extrabold transition ${
                        nextDays === days
                          ? 'border-[var(--studio-ink)] bg-[var(--studio-ink)] text-[var(--studio-pop)]'
                          : 'border-[var(--studio-border-soft)] bg-[var(--studio-surface)] text-[var(--studio-ink)] hover:bg-[var(--studio-well)]'
                      }`}
                    >
                      {days === 0 ? 'Today' : days === 1 ? '1d' : `${days}d`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="quick-talk-next" className="block text-xs font-bold text-[var(--studio-ink)] mb-1">
                Next Action (Optional)
              </label>
              <input
                id="quick-talk-next"
                type="text"
                value={nextAction}
                onChange={(e) => setNextAction(e.target.value)}
                placeholder="e.g. Send revised reel quote on WhatsApp"
                className="studio-input text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="studio-btn-outline px-4 py-2 min-h-[40px] text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="studio-btn-primary px-4 py-2 min-h-[40px] text-xs disabled:opacity-60"
              >
                {saving ? (
                  'Saving...'
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    Save Note &amp; Timing
                  </>
                )}
              </button>
            </div>
          </>
        )}

        {!selectedTarget && (
          <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-[var(--studio-muted)]">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#0D9488]" />
              Call timing attaches automatically when dialed from the app.
            </span>
            <button type="button" onClick={onClose} className="studio-btn-outline px-3 py-1.5 text-xs">
              Close
            </button>
          </div>
        )}
      </form>
    </Modal>
  );
}
