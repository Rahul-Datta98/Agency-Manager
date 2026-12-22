import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  MessageCircle,
  MessageSquarePlus,
  Trash2,
} from 'lucide-react';
import type { Client, DeliverableTask } from '../types/erp';
import {
  buildProofingNotesSummary,
  formatSecondsToTimestamp,
  loadOpsStore,
  parseTimestampToSeconds,
  saveOpsStore,
  sortProofingNotes,
  type ProofingNote,
} from '../utils/agencyOpsSuite';
import { generateSafeId } from '../utils/erpCalculations';
import { buildProofingClientNudge } from '../utils/whatsappNudge';

interface ProofingNotesPanelProps {
  ownerId: string;
  tasks: DeliverableTask[];
  clients?: Client[];
  authorName?: string;
}

export function ProofingNotesPanel({
  ownerId,
  tasks,
  clients = [],
  authorName = 'Client / Reviewer',
}: ProofingNotesPanelProps) {
  const [notes, setNotes] = useState<ProofingNote[]>(() =>
    loadOpsStore<ProofingNote[]>('proofing_notes', ownerId, []),
  );
  const [selectedTaskId, setSelectedTaskId] = useState<string>(tasks[0]?.id ?? '');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [timestampInput, setTimestampInput] = useState('00:14');
  const [commentText, setCommentText] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    saveOpsStore('proofing_notes', ownerId, notes);
  }, [ownerId, notes]);

  const activeTask = tasks.find((t) => t.id === selectedTaskId) ?? tasks[0] ?? null;

  const taskNotes = useMemo(() => {
    if (!activeTask) return [];
    return sortProofingNotes(notes.filter((n) => n.taskId === activeTask.id));
  }, [notes, activeTask]);

  const unresolvedCount = useMemo(
    () => taskNotes.filter((n) => !n.resolved).length,
    [taskNotes],
  );

  const visibleNotes = useMemo(() => {
    if (statusFilter === 'open') return taskNotes.filter((n) => !n.resolved);
    if (statusFilter === 'resolved') return taskNotes.filter((n) => n.resolved);
    return taskNotes;
  }, [taskNotes, statusFilter]);

  const activeClient = useMemo(
    () => (activeTask ? clients.find((c) => c.id === activeTask.clientId || c.name === activeTask.clientName) : undefined),
    [clients, activeTask],
  );

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTask || !commentText.trim()) return;
    const seconds = parseTimestampToSeconds(timestampInput);
    const formatted = formatSecondsToTimestamp(seconds);
    const item: ProofingNote = {
      id: generateSafeId('pn'),
      taskId: activeTask.id,
      taskTitle: activeTask.title,
      timestamp: formatted,
      seconds,
      author: authorName,
      text: commentText.trim(),
      resolved: false,
      createdAt: new Date().toISOString(),
    };
    setNotes((prev) => [...prev, item]);
    setCommentText('');
  };

  const handleCopySummary = async () => {
    if (!activeTask) return;
    try {
      await navigator.clipboard.writeText(buildProofingNotesSummary(activeTask.title, taskNotes));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const waUrl = activeTask
    ? `https://wa.me/?text=${encodeURIComponent(buildProofingNotesSummary(activeTask.title, taskNotes))}`
    : '#';

  const clientNudge = activeTask
    ? buildProofingClientNudge(
        activeTask,
        activeClient,
        unresolvedCount,
        buildProofingNotesSummary(
          activeTask.title,
          taskNotes.filter((n) => !n.resolved),
        ),
      )
    : null;

  return (
    <div className="space-y-4">
      <div className="studio-card bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] text-[#14121E] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-extrabold text-[#14121E]">
                Timestamped Video &amp; Design Review Notes
              </h3>
              <p className="text-xs text-[#5B586B]">
                Free Frame.io alternative — drop numbered timestamp markers (e.g. 00:14 — brighten logo) sorted in timeline order.
              </p>
            </div>
          </div>
          {activeTask && (
            <div className="flex flex-wrap items-center gap-2">
              {clientNudge && (
                <a
                  href={clientNudge.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:brightness-95"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  {unresolvedCount > 0 ? 'Nudge Client' : 'Client Sign-Off WA'}
                </a>
              )}
              {taskNotes.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopySummary()}
                    className="studio-btn-outline px-3 py-1.5 text-xs min-h-[36px]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copied ? 'Copied!' : 'Copy List'}
                  </button>
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#25D366] px-3 py-1.5 text-xs font-extrabold text-[#14121E]"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Send to Editor
                  </a>
                </>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E] mb-1">
              Select Deliverable / Cut
            </label>
            <select
              value={activeTask?.id ?? ''}
              onChange={(e) => setSelectedTaskId(e.target.value)}
              className="studio-input text-xs"
            >
              {tasks.length === 0 ? (
                <option value="">No deliverables created yet</option>
              ) : (
                tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} — {t.clientName} ({notes.filter((n) => n.taskId === t.id).length} notes)
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      </div>

      {activeTask && (
        <div className="studio-card bg-white p-4 space-y-4">
          <form onSubmit={handleAddNote} className="grid grid-cols-1 sm:grid-cols-[110px_1fr_auto] gap-2">
            <input
              type="text"
              value={timestampInput}
              onChange={(e) => setTimestampInput(e.target.value)}
              placeholder="00:14"
              aria-label="Timestamp MM:SS"
              className="studio-input text-xs font-mono text-center"
            />
            <input
              type="text"
              required
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="e.g. Brighten brand logo & trim pause by 1 sec"
              className="studio-input text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[var(--studio-accent)] px-4 py-2 text-xs font-extrabold text-[var(--studio-accent-fg)] shadow-[2px_2px_0_#14121E]"
            >
              <MessageSquarePlus className="w-4 h-4" />
              Drop Note
            </button>
          </form>

          {taskNotes.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${taskNotes.length})` },
                  { id: 'open', label: `Open (${unresolvedCount})` },
                  { id: 'resolved', label: `Done (${taskNotes.length - unresolvedCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                    statusFilter === tab.id
                      ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                      : 'border-[#14121E]/25 bg-white text-[#14121E] hover:bg-[#F5F2EB]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {taskNotes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#14121E]/25 p-6 text-center text-xs text-[#5B586B]">
              No review markers yet for <strong>{activeTask.title}</strong>. Add a timestamp above to begin proofing.
            </div>
          ) : visibleNotes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#14121E]/25 p-4 text-center text-xs text-[#5B586B]">
              No notes match the selected filter.
            </div>
          ) : (
            <div className="space-y-2">
              {visibleNotes.map((n, idx) => (
                <div
                  key={n.id}
                  className={`rounded-xl border-2 border-[#14121E] p-3 flex flex-wrap items-center justify-between gap-2 transition ${
                    n.resolved ? 'bg-[#F0FDFA] opacity-75' : 'bg-[#FFFBF4]'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <span className="inline-flex items-center justify-center rounded-lg border border-[#14121E] bg-[#14121E] px-2 py-1 font-mono text-[11px] font-black text-[#D7FF40] shrink-0">
                      #{idx + 1} · {n.timestamp}
                    </span>
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-bold text-[#14121E] ${
                          n.resolved ? 'line-through' : ''
                        }`}
                      >
                        {n.text}
                      </div>
                      <div className="text-[10px] text-[#5B586B] mt-0.5">{n.author}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setNotes((prev) =>
                          prev.map((x) => (x.id === n.id ? { ...x, resolved: !x.resolved } : x)),
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border border-[#14121E] px-2.5 py-1 text-[10px] font-extrabold ${
                        n.resolved
                          ? 'bg-[#CCFBF1] text-[#0F766E]'
                          : 'bg-white text-[#14121E] hover:bg-[#D7FF40]'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      {n.resolved ? 'Resolved' : 'Mark Done'}
                    </button>
                    <button
                      type="button"
                      aria-label="Delete review note"
                      onClick={() => setNotes((prev) => prev.filter((x) => x.id !== n.id))}
                      className="rounded-lg border border-[#14121E] bg-[#FFE4E6] p-1 text-[#9F1239]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
