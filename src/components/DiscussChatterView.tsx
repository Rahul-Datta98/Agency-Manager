import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Hash,
  MessageSquare,
  Search,
  Send,
  StickyNote,
} from 'lucide-react';
import type { ChatterChannel, ChatterLog, ChatterLogType } from '../types/erp';
import { CHATTER_CHANNELS } from '../types/erp';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { VoiceCallNoteInput } from './VoiceCallNoteInput';

interface DiscussChatterViewProps {
  logs: ChatterLog[];
  authorName: string;
  onAddLog: (input: Omit<ChatterLog, 'id' | 'ownerId'>) => void;
  onToggleDone: (id: string, done: boolean) => void;
  onDeleteLog: (id: string) => void;
  onJumpToRecord?: (recordType: string) => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

export function DiscussChatterView({
  logs,
  authorName,
  onAddLog,
  onToggleDone,
  onDeleteLog,
  onJumpToRecord,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}: DiscussChatterViewProps) {
  const [selectedChannel, setSelectedChannel] = useState<ChatterChannel | 'all-activities'>(
    'general',
  );
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ChatterLogType>('all');
  const [composerText, setComposerText] = useState('');
  const [composerType, setComposerType] = useState<ChatterLogType>('message');
  const [dueDate, setDueDate] = useState('2026-12-18');

  const openActivitiesCount = useMemo(
    () => logs.filter((l) => l.logType === 'activity' && !l.done).length,
    [logs],
  );

  const visibleLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (selectedChannel === 'all-activities') {
        if (l.logType !== 'activity') return false;
      } else if (l.channel !== selectedChannel) {
        return false;
      }
      if (typeFilter !== 'all' && l.logType !== typeFilter) return false;
      if (!q) return true;
      return (
        l.message.toLowerCase().includes(q) ||
        l.author.toLowerCase().includes(q) ||
        l.recordTitle.toLowerCase().includes(q)
      );
    });
  }, [logs, selectedChannel, typeFilter, search]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!composerText.trim()) return;
    const channel: ChatterChannel =
      selectedChannel === 'all-activities' ? 'general' : selectedChannel;
    onAddLog({
      channel,
      recordType: '',
      recordId: '',
      recordTitle: '',
      author: authorName || 'Agency Owner',
      message: composerText.trim(),
      logType: selectedChannel === 'all-activities' ? 'activity' : composerType,
      activityDueDate:
        selectedChannel === 'all-activities' || composerType === 'activity' ? dueDate : '',
      done: false,
    });
    setComposerText('');
  };

  const currentChannelMeta = CHATTER_CHANNELS.find((c) => c.value === selectedChannel);

  return (
    <div className="space-y-5">
      {/* Studio Header */}
      <div className="studio-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7C3AED]">
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Team Channels &amp; Record Chatter</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#14121E] mt-0.5">
            Discuss &amp; Activity Feed
          </h1>
          <p className="text-xs sm:text-sm text-[#5B586B] mt-1">
            Agency channels, linked CRM/Sales/Helpdesk record chatter, and follow-up activities.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-2 text-xs font-extrabold text-[#14121E] self-start lg:self-auto">
          <CalendarClock className="w-4 h-4" />
          <span className="tabular-nums">{openActivitiesCount} Open Activities</span>
        </div>
      </div>

      {/* Main Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Channel Sidebar */}
        <div className="lg:col-span-3 space-y-3">
          <div className="studio-card p-3 space-y-1.5">
            <div className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
              Inbox &amp; Tasks
            </div>
            <button
              type="button"
              onClick={() => setSelectedChannel('all-activities')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border-2 text-xs font-bold transition ${
                selectedChannel === 'all-activities'
                  ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                  : 'border-transparent text-[#14121E] hover:bg-[#F5F2EB]'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <CalendarClock className="w-3.5 h-3.5" />
                Scheduled Activities
              </span>
              <span className="font-mono text-[11px]">{openActivitiesCount}</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedChannel('record-note')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border-2 text-xs font-bold transition ${
                selectedChannel === 'record-note'
                  ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                  : 'border-transparent text-[#14121E] hover:bg-[#F5F2EB]'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <StickyNote className="w-3.5 h-3.5" />
                Record Chatter Logs
              </span>
              <span className="font-mono text-[11px]">
                {logs.filter((l) => l.channel === 'record-note').length}
              </span>
            </button>

            <div className="px-2 pt-3 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
              Agency Channels
            </div>
            {CHATTER_CHANNELS.map((ch) => {
              const count = logs.filter((l) => l.channel === ch.value).length;
              const active = selectedChannel === ch.value;
              return (
                <button
                  key={ch.value}
                  type="button"
                  onClick={() => setSelectedChannel(ch.value)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border-2 text-xs font-bold transition ${
                    active
                      ? 'border-[#14121E] bg-[#D7FF40] text-[#14121E]'
                      : 'border-transparent text-[#14121E] hover:bg-[#F5F2EB]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Hash className="w-3.5 h-3.5 shrink-0 text-[#7C3AED]" />
                    <span className="truncate">{ch.label.replace(/^#/, '')}</span>
                  </span>
                  <span className="font-mono text-[11px] text-[#5B586B]">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Feed & Composer */}
        <div className="lg:col-span-9 studio-card overflow-hidden flex flex-col">
          {/* Feed Header + Search & Type Filter */}
          <div className="p-4 border-b-2 border-[#14121E] bg-[#F5F2EB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-extrabold text-[#14121E]">
                {selectedChannel === 'all-activities'
                  ? 'Scheduled Follow-Up Activities'
                  : selectedChannel === 'record-note'
                    ? 'CRM, Sales & Ticket Record Chatter'
                    : currentChannelMeta?.label ?? '#general'}
              </h2>
              <p className="text-xs text-[#5B586B]">
                {currentChannelMeta?.desc ?? 'Linked record notes and agency action items.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#5B586B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search messages..."
                  className="studio-input pl-8 pr-3 py-1 text-xs w-44"
                />
              </div>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'all' | ChatterLogType)}
                aria-label="Filter messages by type"
                className="studio-input w-auto px-2.5 py-1 text-xs font-semibold"
              >
                <option value="all">All Types</option>
                <option value="message">Messages</option>
                <option value="note">Notes</option>
                <option value="activity">Activities</option>
              </select>
            </div>
          </div>

          {/* Messages List */}
          <div className="divide-y-2 divide-[#14121E]/10 flex-1 min-h-[340px] max-h-[480px] overflow-y-auto">
            {visibleLogs.map((item) => (
              <div key={item.id} className="p-4 flex items-start justify-between gap-3 hover:bg-[#FFFBF4]">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl border-2 border-[#14121E] bg-[#7C3AED] text-white font-display font-extrabold text-xs flex items-center justify-center shrink-0">
                    {item.author
                      .split(' ')
                      .map((w) => w[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-extrabold text-[#14121E]">
                        {item.author}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border border-[#14121E] ${
                          item.logType === 'activity'
                            ? 'bg-[#D7FF40] text-[#14121E]'
                            : item.logType === 'note'
                              ? 'bg-[#FEF3C7] text-[#92400E]'
                              : 'bg-[#F5F2EB] text-[#5B586B]'
                        }`}
                      >
                        {item.logType}
                      </span>
                      {item.recordTitle && (
                        <button
                          type="button"
                          onClick={() => onJumpToRecord?.(item.recordType)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#7C3AED] hover:underline"
                        >
                          {item.recordTitle}
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      )}
                      {item.activityDueDate && (
                        <span className="font-mono text-[11px] text-[#FF5C35] font-bold">
                          Due {item.activityDueDate}
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-sm mt-1 ${
                        item.done ? 'line-through text-[#5B586B]' : 'text-[#14121E]'
                      }`}
                    >
                      {item.message}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {item.logType === 'activity' && (
                    <button
                      type="button"
                      onClick={() => onToggleDone(item.id, !item.done)}
                      className={`px-2.5 py-1 rounded-lg border-2 border-[#14121E] text-[11px] font-bold inline-flex items-center gap-1 ${
                        item.done
                          ? 'bg-[#CCFBF1] text-[#0F766E]'
                          : 'bg-white text-[#14121E] hover:bg-[#D7FF40]'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {item.done ? 'Done' : 'Complete'}
                    </button>
                  )}
                  <ConfirmDeleteButton
                    ariaLabel={`Delete message by ${item.author}`}
                    onConfirm={() => onDeleteLog(item.id)}
                    size="xs"
                  />
                </div>
              </div>
            ))}
            {visibleLogs.length === 0 && (
              <div className="p-10 text-center text-sm text-[#5B586B]">
                No messages or activities in this view yet.
              </div>
            )}
            {hasMore && onLoadMore && (
              <div className="p-3 bg-[#FFFDF8] flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#5B586B]">
                  Loaded latest {logs.length} chatter logs
                </span>
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                  className="studio-btn-outline px-3 py-1 text-xs disabled:opacity-60"
                >
                  {loadingMore ? 'Loading...' : 'Load More (+100)'}
                </button>
              </div>
            )}
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="p-4 border-t-2 border-[#14121E] bg-[#F5F2EB] space-y-2.5"
          >
            <div className="flex flex-wrap items-center gap-2">
              {(['message', 'note', 'activity'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setComposerType(t)}
                  className={`px-2.5 py-1 rounded-lg border-2 border-[#14121E] text-[11px] font-bold capitalize transition ${
                    composerType === t
                      ? 'bg-[#14121E] text-[#D7FF40]'
                      : 'bg-white text-[#14121E]'
                  }`}
                >
                  {t}
                </button>
              ))}
              {composerType === 'activity' && (
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="studio-input px-2.5 py-1 text-xs"
                />
              )}
            </div>
            <VoiceCallNoteInput
              businessName="Team Discussion"
              currentText={composerText}
              compact
              onConverted={(res) => {
                setComposerText((prev) =>
                  prev.trim() ? `${prev.trim()} ${res.summaryText}` : res.summaryText,
                );
              }}
            />
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                placeholder="Post an update, internal note, or follow-up activity..."
                className="studio-input flex-1 px-3 py-2 text-sm"
              />
              <button type="submit" className="studio-btn-primary px-4 py-2 text-xs">
                <Send className="w-3.5 h-3.5" />
                Post
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
