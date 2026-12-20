import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, GanttChart, Link2, Lock, Plus, X } from 'lucide-react';
import type { DeliverableTask, TaskStatus } from '../types/erp';
import {
  computeTimelineLayout,
  loadOpsStore,
  saveOpsStore,
  wouldCreateCycle,
  type TaskDependencyMap,
} from '../utils/agencyOpsSuite';
import { formatIsoDateLocal } from '../utils/calendarUtils';

interface TaskTimelineViewProps {
  ownerId: string;
  tasks: DeliverableTask[];
  onEditTask?: (task: DeliverableTask) => void;
}

const BAR_COLORS: Record<TaskStatus, string> = {
  briefing: 'bg-[#14121E] text-[#D7FF40]',
  in_production: 'bg-[#6D3BFF] text-white',
  client_review: 'bg-[#F59E0B] text-[#14121E]',
  approved: 'bg-[#0D9488] text-white',
  live: 'bg-[#FF5C35] text-white',
};

export function TaskTimelineView({ ownerId, tasks, onEditTask }: TaskTimelineViewProps) {
  const [deps, setDeps] = useState<TaskDependencyMap>(() =>
    loadOpsStore<TaskDependencyMap>('task_deps', ownerId, {}),
  );
  const [linkingTaskId, setLinkingTaskId] = useState<string>('');
  const [candidatePrereqId, setCandidatePrereqId] = useState<string>('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const todayIso = useMemo(() => formatIsoDateLocal(new Date()), []);

  useEffect(() => {
    saveOpsStore('task_deps', ownerId, deps);
  }, [ownerId, deps]);

  const layout = useMemo(
    () => computeTimelineLayout(tasks, deps, todayIso),
    [tasks, deps, todayIso],
  );

  const taskById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  const handleAddDependency = () => {
    setLinkError(null);
    if (!linkingTaskId || !candidatePrereqId) return;
    if (linkingTaskId === candidatePrereqId) {
      setLinkError('A task cannot depend on itself.');
      return;
    }
    if (wouldCreateCycle(deps, linkingTaskId, candidatePrereqId)) {
      setLinkError('That link would create a circular dependency.');
      return;
    }
    setDeps((prev) => {
      const existing = prev[linkingTaskId] ?? [];
      if (existing.includes(candidatePrereqId)) return prev;
      return { ...prev, [linkingTaskId]: [...existing, candidatePrereqId] };
    });
    setCandidatePrereqId('');
  };

  const handleRemoveDependency = (taskId: string, prereqId: string) => {
    setDeps((prev) => ({
      ...prev,
      [taskId]: (prev[taskId] ?? []).filter((id) => id !== prereqId),
    }));
  };

  return (
    <div className="space-y-4">
      <div className="studio-card bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] text-[#14121E] flex items-center justify-center shrink-0">
              <GanttChart className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-extrabold text-[#14121E]">
                Task Dependencies &amp; Timeline
              </h3>
              <p className="text-xs text-[#5B586B]">
                Chain Shoot → Edit → Color → Client Approval. Timeline bars on PC, stacked agenda cards on mobile.
              </p>
            </div>
          </div>
          <span className="font-mono text-[11px] font-bold text-[#5B586B]">
            {layout.minIso} → {layout.maxIso}
          </span>
        </div>

        {/* Link Dependency Bar */}
        {tasks.length >= 2 && (
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr_auto] gap-2 items-center pt-2 border-t border-[#14121E]/10">
            <select
              value={candidatePrereqId}
              onChange={(e) => setCandidatePrereqId(e.target.value)}
              aria-label="Prerequisite task"
              className="studio-input text-xs"
            >
              <option value="">Prerequisite (e.g. Shoot)...</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.clientName})
                </option>
              ))}
            </select>
            <span className="text-xs font-black text-[#6D28D9] text-center">→ unlocks →</span>
            <select
              value={linkingTaskId}
              onChange={(e) => setLinkingTaskId(e.target.value)}
              aria-label="Dependent task"
              className="studio-input text-xs"
            >
              <option value="">Next Task (e.g. Edit)...</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.clientName})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddDependency}
              className="inline-flex items-center justify-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-2 text-xs font-extrabold text-[#14121E]"
            >
              <Plus className="w-3.5 h-3.5" />
              Link
            </button>
          </div>
        )}
        {linkError && (
          <div className="text-xs font-bold text-[#9F1239] flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            {linkError}
          </div>
        )}
      </div>

      {tasks.length === 0 ? (
        <div className="studio-card bg-white p-8 text-center text-xs text-[#5B586B]">
          Add deliverables first to visualize dependencies and timelines.
        </div>
      ) : (
        <>
          {/* PC Timeline Bars */}
          <div className="hidden md:block studio-card bg-white p-4 space-y-2.5 overflow-x-auto">
            {layout.bars.map((bar) => {
              const allPrereqs = (deps[bar.task.id] ?? [])
                .map((id) => taskById.get(id))
                .filter((x): x is DeliverableTask => Boolean(x));
              const isBlocked = bar.blockedBy.length > 0;
              return (
                <div
                  key={bar.task.id}
                  className="grid grid-cols-[240px_1fr] gap-3 items-center py-1.5 border-b border-[#14121E]/10 last:border-b-0"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onEditTask?.(bar.task)}
                      className="text-left text-xs font-extrabold text-[#14121E] hover:underline truncate block w-full"
                    >
                      {bar.task.title}
                    </button>
                    <div className="text-[10px] text-[#5B586B] truncate">
                      {bar.task.clientName} · {bar.task.assignee}
                    </div>
                    {allPrereqs.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {allPrereqs.map((pre) => (
                          <span
                            key={pre.id}
                            className="inline-flex items-center gap-1 rounded border border-[#14121E]/30 bg-[#FFFBF4] px-1.5 py-0.5 text-[10px] font-bold text-[#14121E]"
                          >
                            <Link2 className="w-2.5 h-2.5" />
                            {pre.title}
                            <button
                              type="button"
                              aria-label={`Remove dependency ${pre.title}`}
                              onClick={() => handleRemoveDependency(bar.task.id, pre.id)}
                              className="text-[#9F1239]"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="relative h-8 rounded-lg bg-[#F5F2EB] border border-[#14121E]/15">
                    <div
                      style={{ left: `${bar.leftPct}%`, width: `${bar.widthPct}%` }}
                      className={`absolute top-1 bottom-1 rounded-md border border-[#14121E] px-2 flex items-center gap-1 text-[10px] font-extrabold truncate ${
                        BAR_COLORS[bar.task.status]
                      }`}
                      title={`${bar.startIso} → ${bar.endIso}`}
                    >
                      {isBlocked && <Lock className="w-3 h-3 shrink-0" />}
                      <span className="truncate">
                        {bar.task.status.replace('_', ' ')} · {bar.endIso.slice(5)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Mobile Stacked Agenda Cards */}
          <div className="md:hidden space-y-2.5">
            {layout.bars.map((bar) => (
              <div key={bar.task.id} className="studio-card bg-white p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#14121E] truncate">
                    {bar.task.title}
                  </span>
                  <span
                    className={`rounded-md border border-[#14121E] px-2 py-0.5 text-[10px] font-black uppercase shrink-0 ${
                      BAR_COLORS[bar.task.status]
                    }`}
                  >
                    {bar.task.status.replace('_', ' ')}
                  </span>
                </div>
                <div className="text-[11px] text-[#5B586B]">
                  {bar.task.clientName} · {bar.task.assignee} · Due {bar.endIso}
                </div>
                {bar.blockedBy.length > 0 && (
                  <div className="inline-flex items-center gap-1 rounded-md border border-[#9F1239] bg-[#FFE4E6] px-2 py-0.5 text-[10px] font-bold text-[#9F1239]">
                    <Lock className="w-3 h-3" />
                    Waiting on: {bar.blockedBy.map((b) => b.title).join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
