import type { DeliverableChecklistItem, DeliverableTask, TaskStatus } from '../types/erp';
import { sanitizeText } from './erpCalculations';

export const REEL_PIPELINE_STAGES: readonly {
  status: TaskStatus;
  label: string;
  shortLabel: string;
  hint: string;
}[] = [
  { status: 'briefing', label: 'Script & Hook', shortLabel: 'Script', hint: 'Concept, hook line & brief' },
  { status: 'in_production', label: 'Shoot & Edit', shortLabel: 'Shoot / Edit', hint: 'Recording, cut & captions' },
  { status: 'client_review', label: 'Client Review', shortLabel: 'Review', hint: 'Waiting for sign-off' },
  { status: 'approved', label: 'Approved', shortLabel: 'Approved', hint: 'Cleared for posting' },
  { status: 'live', label: 'Posted / Live', shortLabel: 'Posted', hint: 'Published on channel' },
] as const;

export function parseChecklistLogs(logs?: string[]): DeliverableChecklistItem[] {
  if (!Array.isArray(logs) || logs.length === 0) return [];
  return logs
    .map((raw, idx) => {
      if (typeof raw !== 'string') return null;
      const sep = raw.indexOf('|');
      if (sep === -1) {
        const label = raw.trim();
        return label ? { id: `chk_${idx}`, label, done: false } : null;
      }
      const done = raw.slice(0, sep).trim() === '1';
      const label = raw.slice(sep + 1).trim();
      return label ? { id: `chk_${idx}`, label, done } : null;
    })
    .filter((item): item is DeliverableChecklistItem => item !== null);
}

export function serializeChecklistLogs(items: DeliverableChecklistItem[]): string[] {
  return items
    .slice(0, 25)
    .map((it) => `${it.done ? '1' : '0'}|${sanitizeText(it.label, 220).replace(/\|/g, '/')}`)
    .filter((s) => s.length > 2);
}

export function getChecklistProgress(logs?: string[]): { done: number; total: number; pct: number } {
  const items = parseChecklistLogs(logs);
  if (items.length === 0) return { done: 0, total: 0, pct: 0 };
  const done = items.filter((i) => i.done).length;
  return {
    done,
    total: items.length,
    pct: Math.round((done / items.length) * 100),
  };
}

export function isDeliverableOverdue(task: Pick<DeliverableTask, 'dueDate' | 'status'>, todayIso: string): boolean {
  if (!task.dueDate || task.status === 'approved' || task.status === 'live') return false;
  return task.dueDate < todayIso;
}

export interface TeamWorkloadRow {
  assignee: string;
  activeCount: number;
  reviewCount: number;
  overdueCount: number;
  completedCount: number;
  estimatedHours: number;
  loadLevel: 'light' | 'balanced' | 'heavy';
}

export function computeTeamWorkload(tasks: DeliverableTask[], todayIso: string): TeamWorkloadRow[] {
  const map = new Map<
    string,
    {
      assignee: string;
      activeCount: number;
      reviewCount: number;
      overdueCount: number;
      completedCount: number;
      estimatedHours: number;
    }
  >();

  for (const t of tasks) {
    const clean = (t.assignee || 'Unassigned').trim() || 'Unassigned';
    const key = clean.toLowerCase();
    const row = map.get(key) ?? {
      assignee: clean,
      activeCount: 0,
      reviewCount: 0,
      overdueCount: 0,
      completedCount: 0,
      estimatedHours: 0,
    };
    if (t.status === 'approved' || t.status === 'live') {
      row.completedCount += 1;
    } else {
      row.activeCount += 1;
      row.estimatedHours += Math.max(0, t.estimatedHours || 0);
      if (t.status === 'client_review') row.reviewCount += 1;
      if (isDeliverableOverdue(t, todayIso)) row.overdueCount += 1;
    }
    map.set(key, row);
  }

  return Array.from(map.values())
    .map((r) => ({
      ...r,
      estimatedHours: Math.round(r.estimatedHours * 10) / 10,
      loadLevel:
        r.activeCount >= 5 || r.overdueCount >= 2 || r.estimatedHours >= 32
          ? ('heavy' as const)
          : r.activeCount >= 3 || r.estimatedHours >= 16
            ? ('balanced' as const)
            : ('light' as const),
    }))
    .sort((a, b) => b.activeCount - a.activeCount || b.estimatedHours - a.estimatedHours);
}
