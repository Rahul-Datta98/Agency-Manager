import React, { useEffect, useMemo, useState } from 'react';
import {
  AtSign,
  CalendarClock,
  CheckCircle2,
  History,
  Mail,
  MessageSquarePlus,
  PhoneCall,
  Send,
  StickyNote,
  X,
} from 'lucide-react';
import type { ChatterLog, ChatterLogType } from '../types/erp';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import {
  classifyChatterEntry,
  type UnifiedChatterKind,
} from '../utils/crmEnterpriseSuite';

export interface ChatterRecordContext {
  recordType: string;
  recordId: string;
  title: string;
  subtitle: string;
  statusLabel: string;
  stages?: { value: string; label: string }[];
  currentStage?: string;
  onChangeStage?: (nextStage: string) => void;
  fields: { label: string; value: string }[];
  notes?: string;
}

interface OdooChatterDrawerProps {
  record: ChatterRecordContext | null;
  logs: ChatterLog[];
  authorName: string;
  onClose: () => void;
  onAddLog: (input: {
    channel: ChatterLog['channel'];
    recordType: string;
    recordId: string;
    recordTitle: string;
    author: string;
    message: string;
    logType: ChatterLogType;
    activityDueDate: string;
    done: boolean;
  }) => void;
  onToggleDone: (logId: string, done: boolean) => void;
  onDeleteLog?: (logId: string) => void;
}

export const OdooChatterDrawer: React.FC<OdooChatterDrawerProps> = ({
  record,
  logs,
  authorName,
  onClose,
  onAddLog,
  onToggleDone,
  onDeleteLog,
}) => {
  const [composerTab, setComposerTab] = useState<ChatterLogType>('note');
  const [kindFilter, setKindFilter] = useState<'all' | UnifiedChatterKind>('all');
  const [message, setMessage] = useState('');
  const [activityDueDate, setActivityDueDate] = useState(() => new Date().toISOString().slice(0, 10));

  const allRecordLogs = useMemo(() => {
    if (!record) return [];
    return logs.filter(
      (l) => l.recordId === record.recordId && l.recordType === record.recordType,
    );
  }, [logs, record]);

  const recordLogs = useMemo(() => {
    if (kindFilter === 'all') return allRecordLogs;
    return allRecordLogs.filter((l) => classifyChatterEntry(l) === kindFilter);
  }, [allRecordLogs, kindFilter]);

  useEffect(() => {
    if (!record) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [record, onClose]);

  if (!record) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) return;
    onAddLog({
      channel: 'record-note',
      recordType: record.recordType,
      recordId: record.recordId,
      recordTitle: record.title,
      author: authorName || 'Agency Owner',
      message: trimmed,
      logType: composerTab,
      activityDueDate: composerTab === 'activity' ? activityDueDate : '',
      done: false,
    });
    setMessage('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${record.recordType}: ${record.title}`}
      className="fixed inset-0 z-50 flex justify-end bg-[#14121E]/55 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-4xl flex-col border-l-2 border-[#14121E] bg-[var(--studio-canvas)] shadow-[-8px_0_0_#14121E]">
        {/* Studio Form Header + Stage Pipeline Bar */}
        <div className="border-b-2 border-[#14121E] bg-white px-5 py-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="inline-block rounded-md border-2 border-[#14121E] bg-[var(--studio-pop)] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#14121E]">
                {record.recordType} · Form &amp; Chatter
              </div>
              <h2 className="mt-1.5 truncate font-display text-xl font-extrabold text-[#14121E]">
                {record.title}
              </h2>
              <p className="truncate text-xs font-medium text-[#58546B]">{record.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close form sheet"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border-2 border-[#14121E] bg-white text-[#14121E] shadow-[2px_2px_0_#14121E] hover:bg-[var(--studio-pop)] transition shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Interactive Stage Switcher */}
          {record.stages && record.stages.length > 0 && (
            <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t-2 border-dashed border-[#14121E]/15 pt-3">
              {record.stages.map((st, idx) => {
                const isActive = st.value === record.currentStage;
                return (
                  <button
                    key={st.value}
                    type="button"
                    onClick={() => record.onChangeStage?.(st.value)}
                    disabled={!record.onChangeStage}
                    className={`whitespace-nowrap rounded-lg border-2 border-[#14121E] px-2.5 py-1 text-xs font-bold transition ${
                      isActive
                        ? 'bg-[var(--studio-accent)] text-[var(--studio-accent-fg)] shadow-[2px_2px_0_#14121E]'
                        : 'bg-white text-[#14121E] hover:bg-[var(--studio-soft)]'
                    }`}
                  >
                    {idx + 1}. {st.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Split Record Sheet (Left) + Chatter Thread (Right) */}
        <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
          {/* Form Sheet */}
          <div className="border-b-2 border-[#14121E] bg-white p-5 lg:col-span-7 lg:border-b-0 lg:border-r-2">
            <h3 className="font-display text-xs font-extrabold uppercase tracking-wider text-[#58546B]">
              Record Dossier
            </h3>
            <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {record.fields.map((f) => (
                <div
                  key={f.label}
                  className="rounded-xl border-2 border-[#14121E] bg-[var(--studio-canvas)] p-3"
                >
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-[#58546B]">
                    {f.label}
                  </dt>
                  <dd className="mt-1 text-sm font-bold text-[#14121E] tabular-nums">
                    {f.value || '—'}
                  </dd>
                </div>
              ))}
            </dl>

            {record.notes && (
              <div className="mt-5">
                <h4 className="font-display text-xs font-extrabold uppercase tracking-wider text-[#58546B]">
                  Internal Brief &amp; Notes
                </h4>
                <p className="mt-2 whitespace-pre-wrap rounded-xl border-2 border-[#14121E] bg-[var(--studio-warm)] p-4 text-sm leading-relaxed text-[#14121E]">
                  {record.notes}
                </p>
              </div>
            )}
          </div>

          {/* Right-Side Chatter */}
          <div className="flex flex-col studio-grid-bg p-5 lg:col-span-5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setComposerTab('note')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border-2 border-[#14121E] px-2.5 py-1.5 text-xs font-bold transition ${
                  composerTab === 'note'
                    ? 'bg-[var(--studio-accent)] text-[var(--studio-accent-fg)] shadow-[2px_2px_0_#14121E]'
                    : 'bg-white text-[#14121E] hover:bg-[var(--studio-soft)]'
                }`}
              >
                <StickyNote className="h-3.5 w-3.5" />
                Log Note
              </button>
              <button
                type="button"
                onClick={() => setComposerTab('message')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border-2 border-[#14121E] px-2.5 py-1.5 text-xs font-bold transition ${
                  composerTab === 'message'
                    ? 'bg-[var(--studio-teal)] text-white shadow-[2px_2px_0_#14121E]'
                    : 'bg-white text-[#14121E] hover:bg-[var(--studio-soft)]'
                }`}
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                Send Message
              </button>
              <button
                type="button"
                onClick={() => setComposerTab('activity')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border-2 border-[#14121E] px-2.5 py-1.5 text-xs font-bold transition ${
                  composerTab === 'activity'
                    ? 'bg-[var(--studio-pop)] text-[#14121E] shadow-[2px_2px_0_#14121E]'
                    : 'bg-white text-[#14121E] hover:bg-[var(--studio-soft)]'
                }`}
              >
                <CalendarClock className="h-3.5 w-3.5" />
                Activity
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-3 space-y-2.5">
              {composerTab === 'activity' && (
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#58546B]">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={activityDueDate}
                    onChange={(e) => setActivityDueDate(e.target.value)}
                    className="studio-input mt-1 !py-1.5 !text-xs"
                  />
                </div>
              )}
              <div className="flex flex-wrap gap-1">
                {[
                  { tag: '[VOIP] ', label: 'VoIP Call', icon: PhoneCall },
                  { tag: '[EMAIL] ', label: 'Email', icon: Mail },
                  { tag: '[SMS] ', label: 'SMS/WA', icon: MessageSquarePlus },
                  { tag: '@team ', label: '@Mention', icon: AtSign },
                ].map(({ tag, label, icon: Icon }) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setMessage((prev) => (prev.startsWith(tag) ? prev : `${tag}${prev}`))}
                    className="inline-flex items-center gap-1 rounded-md border border-[#14121E]/25 bg-white px-2 py-0.5 text-[10px] font-bold text-[#14121E] hover:bg-[#D7FF40]"
                  >
                    <Icon className="w-2.5 h-2.5" />
                    {label}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={
                  composerTab === 'activity'
                    ? 'Schedule follow-up call, review, or client email...'
                    : composerTab === 'message'
                      ? 'Write a client-visible update...'
                      : 'Log VoIP call, email, SMS, @mention, or internal note...'
                }
                className="studio-input"
              />
              <button type="submit" className="studio-btn-primary px-3.5 py-2 text-xs">
                <Send className="h-3.5 w-3.5" />
                {composerTab === 'activity'
                  ? 'Schedule Activity'
                  : composerTab === 'message'
                    ? 'Send Message'
                    : 'Log Note'}
              </button>
            </form>

            {/* Chatter Timeline */}
            <div className="mt-5 flex-1 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-display text-xs font-extrabold uppercase tracking-wider text-[#58546B] inline-flex items-center gap-1">
                  <History className="w-3.5 h-3.5" />
                  Unified Timeline ({recordLogs.length}/{allRecordLogs.length})
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'call', label: 'Calls/VoIP' },
                    { id: 'email', label: 'Email' },
                    { id: 'sms', label: 'SMS/WA' },
                    { id: 'mention', label: '@Mentions' },
                    { id: 'audit', label: 'Audit' },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setKindFilter(pill.id)}
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-bold transition ${
                      kindFilter === pill.id
                        ? 'bg-[#D7FF40] text-[#14121E] border-[#14121E]'
                        : 'bg-white text-[#58546B] border-[#14121E]/20'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
              {recordLogs.length === 0 ? (
                <div className="rounded-xl border-2 border-dashed border-[#14121E]/35 bg-white p-4 text-center text-xs font-medium text-[#58546B]">
                  No timeline entries match this filter yet.
                </div>
              ) : (
                recordLogs.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl border-2 border-[#14121E] p-3 text-xs shadow-[2px_2px_0_#14121E] ${
                      item.logType === 'activity' ? 'bg-[var(--studio-warm)]' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#14121E]">{item.author}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded border border-[#14121E] bg-[var(--studio-soft)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#14121E]">
                          {item.logType}
                          {item.activityDueDate ? ` · ${item.activityDueDate}` : ''}
                        </span>
                        {onDeleteLog && (
                          <ConfirmDeleteButton
                            ariaLabel={`Delete chatter log by ${item.author}`}
                            onConfirm={() => onDeleteLog(item.id)}
                            size="xs"
                          />
                        )}
                      </div>
                    </div>
                    <p
                      className={`mt-1.5 leading-relaxed text-[#14121E] ${
                        item.done ? 'line-through opacity-55' : ''
                      }`}
                    >
                      {item.message}
                    </p>
                    {item.logType === 'activity' && (
                      <button
                        type="button"
                        onClick={() => onToggleDone(item.id, !item.done)}
                        className="mt-2 inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-white px-2 py-0.5 text-[11px] font-bold text-[#14121E] hover:bg-[var(--studio-pop)] transition"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {item.done ? 'Completed (Reopen)' : 'Mark Activity Done'}
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
