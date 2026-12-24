import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarPlus,
  CheckSquare,
  Clapperboard,
  Clock,
  ExternalLink,
  Film,
  GanttChart,
  KanbanSquare,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import type {
  Campaign,
  Client,
  DeliverableTask,
  DeliverableType,
  LeaveRequest,
  TaskPriority,
  TaskStatus,
  TeamMember,
} from '../types/erp';
import { BLUEPRINT_LIMITS, DELIVERABLE_TYPES, TASK_STATUSES } from '../types/erp';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import {
  buildIcsCalendar,
  generateSafeId,
  isSafeHttpUrl,
  sanitizeText,
} from '../utils/erpCalculations';
import {
  computeTeamWorkload,
  getChecklistProgress,
  isDeliverableOverdue,
  parseChecklistLogs,
  REEL_PIPELINE_STAGES,
  serializeChecklistLogs,
} from '../utils/deliverableWorkflowUtils';
import { formatIsoDateLocal } from '../utils/calendarUtils';
import {
  getDefaultChecklistForDeliverable,
  rankTeammatesByLoad,
} from '../utils/smartAutomationSuite';
import {
  loadPersistedFilters,
  pruneSelectedIds,
  savePersistedFilters,
  toggleAllVisibleIds,
} from '../utils/studioDrilldown';
import { Modal } from './Modal';
import { VoiceCallNoteInput } from './VoiceCallNoteInput';
import { VoiceFieldFillButton } from './VoiceFieldFillButton';
import { parseVoiceTaskTranscript } from '../utils/voiceQuickAdd';
import type { ChatterRecordContext } from './OdooChatterDrawer';
import { TaskTimelineView } from './TaskTimelineView';
import { ProofingNotesPanel } from './ProofingNotesPanel';
import { ShootCallSheetsPanel } from './ShootCallSheetsPanel';

interface DeliverablesViewProps {
  ownerId: string;
  agencyName?: string;
  clients: Client[];
  campaigns: Campaign[];
  teamMembers: TeamMember[];
  tasks: DeliverableTask[];
  leaveRequests?: LeaveRequest[];
  onCreateTask: (task: DeliverableTask) => Promise<void>;
  onUpdateTask: (id: string, patch: Partial<DeliverableTask>) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  onOpenChatter?: (ctx: ChatterRecordContext) => void;
}

const PRIORITY_STYLE: Record<TaskPriority, string> = {
  low: 'bg-[#F5F2EB] text-[#5B586B] border-[#14121E]',
  medium: 'bg-[#E0E7FF] text-[#3730A3] border-[#14121E]',
  high: 'bg-[#FEF3C7] text-[#92400E] border-[#14121E]',
  urgent: 'bg-[#FFE4E6] text-[#9F1239] border-[#14121E]',
};

const STAGE_DOT_COLOR: Record<TaskStatus, string> = {
  briefing: 'bg-[#14121E]',
  in_production: 'bg-[#7C3AED]',
  client_review: 'bg-[#F59E0B]',
  approved: 'bg-[#0D9488]',
  live: 'bg-[#FF5C35]',
};

const STAGE_BAR_BG: Record<TaskStatus, string> = {
  briefing: 'bg-[#14121E] text-[#D7FF40]',
  in_production: 'bg-[#7C3AED] text-white',
  client_review: 'bg-[#F59E0B] text-[#14121E]',
  approved: 'bg-[#0D9488] text-white',
  live: 'bg-[#FF5C35] text-white',
};

export function DeliverablesView({
  ownerId,
  agencyName = 'Agency Studio ERP',
  clients,
  campaigns,
  teamMembers,
  tasks,
  leaveRequests = [],
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onOpenChatter,
}: DeliverablesViewProps) {
  const [viewMode, setViewMode] = useState<
    'board' | 'reels' | 'calendar' | 'gantt' | 'deps' | 'proofing' | 'callsheets'
  >('board');
  const initialTaskFilters = useMemo(
    () =>
      loadPersistedFilters('deliverables', {
        clientFilter: 'all',
        priorityFilter: 'all',
        assigneeFilter: 'all',
        search: '',
      }),
    [],
  );
  const [showWorkload, setShowWorkload] = useState(false);
  const [clientFilter, setClientFilter] = useState<string>(initialTaskFilters.clientFilter);
  const [priorityFilter, setPriorityFilter] = useState<string>(initialTaskFilters.priorityFilter);
  const [assigneeFilter, setAssigneeFilter] = useState<string>(initialTaskFilters.assigneeFilter);
  const [search, setSearch] = useState(initialTaskFilters.search);

  React.useEffect(() => {
    savePersistedFilters('deliverables', {
      clientFilter,
      priorityFilter,
      assigneeFilter,
      search,
    });
  }, [clientFilter, priorityFilter, assigneeFilter, search]);
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);
  const todayIso = useMemo(() => formatIsoDateLocal(new Date()), []);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<DeliverableTask | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<TaskStatus>('in_production');
  const [bulkPriority, setBulkPriority] = useState<TaskPriority>('high');
  const [bulkAssignee, setBulkAssignee] = useState<string>('');
  const [bulkWorking, setBulkWorking] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const [form, setForm] = useState({
    clientId: clients[0]?.id ?? '',
    campaignId: '',
    title: '',
    deliverableType: 'Ad Creative' as DeliverableType,
    status: 'briefing' as TaskStatus,
    priority: 'high' as TaskPriority,
    assignee: teamMembers[0]?.name ?? 'Unassigned',
    dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    estimatedHours: '6',
    assetUrl: '',
    notes: '',
    checklistText: '',
  });

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (clientFilter !== 'all' && t.clientId !== clientFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (assigneeFilter !== 'all' && t.assignee !== assigneeFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.clientName.toLowerCase().includes(q) ||
        t.assignee.toLowerCase().includes(q) ||
        t.deliverableType.toLowerCase().includes(q)
      );
    });
  }, [tasks, clientFilter, priorityFilter, assigneeFilter, search]);

  const assigneeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const m of teamMembers) if (m.name.trim()) set.add(m.name.trim());
    for (const t of tasks) if (t.assignee.trim()) set.add(t.assignee.trim());
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [teamMembers, tasks]);

  const visibleTaskIds = useMemo(() => filteredTasks.map((t) => t.id), [filteredTasks]);
  const activeSelectedTaskIds = useMemo(
    () => pruneSelectedIds(visibleTaskIds, selectedTaskIds),
    [visibleTaskIds, selectedTaskIds],
  );
  const allVisibleSelected =
    visibleTaskIds.length > 0 && activeSelectedTaskIds.length === visibleTaskIds.length;

  const toggleTaskSelection = (taskId: string) => {
    setConfirmBulkDelete(false);
    setSelectedTaskIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId],
    );
  };

  const applyBulkTaskPatch = async (patch: Partial<DeliverableTask>) => {
    if (activeSelectedTaskIds.length === 0) return;
    setBulkWorking(true);
    try {
      await Promise.all(activeSelectedTaskIds.map((id) => onUpdateTask(id, patch)));
      setSelectedTaskIds([]);
      setConfirmBulkDelete(false);
    } finally {
      setBulkWorking(false);
    }
  };

  const handleBulkDeleteTasks = async () => {
    if (!confirmBulkDelete) {
      setConfirmBulkDelete(true);
      return;
    }
    if (activeSelectedTaskIds.length === 0) return;
    setBulkWorking(true);
    try {
      await Promise.all(activeSelectedTaskIds.map((id) => onDeleteTask(id)));
      setSelectedTaskIds([]);
      setConfirmBulkDelete(false);
    } finally {
      setBulkWorking(false);
    }
  };

  const calendarGroups = useMemo(() => {
    const map = new Map<string, DeliverableTask[]>();
    const sorted = [...filteredTasks].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    for (const t of sorted) {
      const key = t.dueDate || 'Unscheduled';
      const arr = map.get(key) ?? [];
      arr.push(t);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [filteredTasks]);

  const totalEstimatedHours = useMemo(
    () => filteredTasks.reduce((sum, t) => sum + t.estimatedHours, 0),
    [filteredTasks],
  );
  const clientReviewCount = useMemo(
    () => filteredTasks.filter((t) => t.status === 'client_review').length,
    [filteredTasks],
  );
  const overdueCount = useMemo(
    () => filteredTasks.filter((t) => isDeliverableOverdue(t, todayIso)).length,
    [filteredTasks, todayIso],
  );
  const workloadRows = useMemo(
    () => computeTeamWorkload(tasks, todayIso),
    [tasks, todayIso],
  );

  // Gantt Timeline window calculation
  const ganttTimeline = useMemo(() => {
    const parseUtc = (d: string) => {
      const parsed = Date.parse(`${d}T00:00:00Z`);
      return Number.isFinite(parsed) ? parsed : Date.parse('2026-12-15T00:00:00Z');
    };
    const DAY_MS = 86_400_000;
    const rows = filteredTasks
      .map((t) => {
        const endMs = parseUtc(t.dueDate);
        const spanDays = Math.max(2, Math.min(14, Math.ceil((t.estimatedHours || 4) / 4)));
        const startMs = endMs - (spanDays - 1) * DAY_MS;
        return { task: t, startMs, endMs, spanDays };
      })
      .sort((a, b) => a.startMs - b.startMs);

    if (rows.length === 0) {
      return { rows: [], minMs: 0, totalDays: 14, ticks: [] as { label: string; pct: number }[] };
    }

    const minMs = Math.min(...rows.map((r) => r.startMs)) - DAY_MS;
    const maxMs = Math.max(...rows.map((r) => r.endMs)) + DAY_MS;
    const totalDays = Math.max(10, Math.round((maxMs - minMs) / DAY_MS));
    const fmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const tickCount = Math.min(7, totalDays);
    const ticks = Array.from({ length: tickCount }, (_, i) => {
      const pct = (i / Math.max(1, tickCount - 1)) * 100;
      const ms = minMs + ((maxMs - minMs) * i) / Math.max(1, tickCount - 1);
      return { label: fmt.format(new Date(ms)), pct };
    });

    return { rows, minMs, totalDays, ticks };
  }, [filteredTasks]);

  const handleExportIcs = () => {
    const ics = buildIcsCalendar(filteredTasks, leaveRequests, agencyName);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'meridian-studio-schedule.ics';
    a.click();
    URL.revokeObjectURL(url);
  };

  const openCreateModal = () => {
    setEditingTask(null);
    setForm({
      clientId: clients[0]?.id ?? '',
      campaignId: '',
      title: '',
      deliverableType: 'Ad Creative',
      status: 'briefing',
      priority: 'high',
      assignee: teamMembers[0]?.name ?? 'Unassigned',
      dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      estimatedHours: '6',
      assetUrl: '',
      notes: '',
      checklistText: '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (task: DeliverableTask) => {
    setEditingTask(task);
    setForm({
      clientId: task.clientId,
      campaignId: task.campaignId,
      title: task.title,
      deliverableType: task.deliverableType,
      status: task.status,
      priority: task.priority,
      assignee: task.assignee,
      dueDate: task.dueDate,
      estimatedHours: String(task.estimatedHours),
      assetUrl: task.assetUrl,
      notes: task.notes,
      checklistText: parseChecklistLogs(task.checklistLogs)
        .map((c) => `${c.done ? '[x] ' : ''}${c.label}`)
        .join('\n'),
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openTaskChatter = (task: DeliverableTask) => {
    if (!onOpenChatter) return;
    onOpenChatter({
      recordType: 'deliverable',
      recordId: task.id,
      title: task.title,
      subtitle: `${task.clientName} · ${task.deliverableType} · Due ${task.dueDate}`,
      statusLabel: TASK_STATUSES.find((s) => s.value === task.status)?.label ?? task.status,
      stages: TASK_STATUSES,
      currentStage: task.status,
      onChangeStage: (nextStage) => void onUpdateTask(task.id, { status: nextStage as TaskStatus }),
      fields: [
        { label: 'Client', value: task.clientName },
        { label: 'Assignee', value: task.assignee },
        { label: 'Priority', value: task.priority.toUpperCase() },
        { label: 'Estimate', value: `${task.estimatedHours} hrs` },
      ],
      notes: task.notes,
    });
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = clients.find((c) => c.id === form.clientId);
    if (!editingTask && !client) {
      setFormError('Select a client first.');
      return;
    }
    if (!form.title.trim()) {
      setFormError('Deliverable title is required.');
      return;
    }
    const hrs = Number(form.estimatedHours);
    if (!Number.isFinite(hrs) || hrs < 0) {
      setFormError('Estimated hours must be a non-negative number.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const parsedChecklist = form.checklistText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line, i) => {
          const isDone = /^\[x\]\s*/i.test(line);
          return {
            id: `chk_${i}`,
            done: isDone,
            label: line.replace(/^\[[ xX]\]\s*/, '').trim(),
          };
        })
        .filter((item) => item.label.length > 0);
      const checklistLogs = serializeChecklistLogs(parsedChecklist);

      if (editingTask) {
        // Note: clientId is immutable per Firestore security rules
        await onUpdateTask(editingTask.id, {
          campaignId: form.campaignId,
          title: sanitizeText(form.title, BLUEPRINT_LIMITS.titleMax),
          deliverableType: form.deliverableType,
          status: form.status,
          priority: form.priority,
          assignee: sanitizeText(form.assignee || 'Unassigned', BLUEPRINT_LIMITS.nameMax),
          dueDate: form.dueDate,
          estimatedHours: hrs,
          assetUrl: sanitizeText(form.assetUrl, BLUEPRINT_LIMITS.assetUrlMax),
          notes: sanitizeText(form.notes, BLUEPRINT_LIMITS.notesMax),
          checklistLogs,
        });
      } else {
        await onCreateTask({
          id: generateSafeId('tsk'),
          ownerId,
          clientId: client!.id,
          clientName: client!.name,
          campaignId: form.campaignId,
          title: sanitizeText(form.title, BLUEPRINT_LIMITS.titleMax),
          deliverableType: form.deliverableType,
          status: form.status,
          priority: form.priority,
          assignee: sanitizeText(form.assignee || 'Unassigned', BLUEPRINT_LIMITS.nameMax),
          dueDate: form.dueDate,
          estimatedHours: hrs,
          assetUrl: sanitizeText(form.assetUrl, BLUEPRINT_LIMITS.assetUrlMax),
          notes: sanitizeText(form.notes, BLUEPRINT_LIMITS.notesMax),
          ...(checklistLogs.length > 0 ? { checklistLogs } : {}),
        });
      }
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDropOnStage = (stage: TaskStatus) => {
    setDragOverStatus(null);
    if (!dragTaskId) return;
    const found = tasks.find((t) => t.id === dragTaskId);
    setDragTaskId(null);
    if (!found || found.status === stage) return;
    void onUpdateTask(found.id, { status: stage });
  };

  const advanceStatus = (task: DeliverableTask) => {
    const idx = TASK_STATUSES.findIndex((s) => s.value === task.status);
    if (idx < 0 || idx >= TASK_STATUSES.length - 1) return;
    void onUpdateTask(task.id, { status: TASK_STATUSES[idx + 1].value });
  };

  const clientCampaigns = campaigns.filter((c) => c.clientId === form.clientId);

  return (
    <div className="space-y-5">
      {/* Studio Header Bar */}
      <div className="studio-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7C3AED]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Creative Production Studio · Drag &amp; Drop</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#14121E] mt-0.5">
            Projects &amp; Deliverables
          </h1>
          <p className="text-xs sm:text-sm text-[#5B586B] mt-1 tabular-nums">
            {filteredTasks.length} deliverables · {totalEstimatedHours}h scoped ·{' '}
            <span className="font-bold text-[#14121E]">{clientReviewCount} in client review</span>
            {overdueCount > 0 && (
              <span className="ml-2 inline-flex items-center gap-1 rounded border border-[#9F1239]/40 bg-[#FFE4E6] px-1.5 py-0.5 text-[10px] font-black text-[#9F1239]">
                <AlertTriangle className="w-3 h-3" />
                {overdueCount} overdue
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-1">
            <button
              type="button"
              onClick={() => setViewMode('board')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap ${
                viewMode === 'board'
                  ? 'bg-[#14121E] text-[#D7FF40]'
                  : 'text-[#5B586B] hover:text-[#14121E]'
              }`}
            >
              <KanbanSquare className="w-3.5 h-3.5" />
              Kanban
            </button>
            <button
              type="button"
              onClick={() => setViewMode('reels')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap ${
                viewMode === 'reels'
                  ? 'bg-[#14121E] text-[#D7FF40]'
                  : 'text-[#5B586B] hover:text-[#14121E]'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              Reel Pipeline
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap ${
                viewMode === 'calendar'
                  ? 'bg-[#14121E] text-[#D7FF40]'
                  : 'text-[#5B586B] hover:text-[#14121E]'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              Calendar
            </button>
            <button
              type="button"
              onClick={() => setViewMode('gantt')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap ${
                viewMode === 'gantt'
                  ? 'bg-[#14121E] text-[#D7FF40]'
                  : 'text-[#5B586B] hover:text-[#14121E]'
              }`}
            >
              <GanttChart className="w-3.5 h-3.5" />
              Gantt
            </button>
            <button
              type="button"
              onClick={() => setViewMode('deps')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap ${
                viewMode === 'deps'
                  ? 'bg-[#14121E] text-[#D7FF40]'
                  : 'text-[#5B586B] hover:text-[#14121E]'
              }`}
            >
              <GanttChart className="w-3.5 h-3.5" />
              Deps
            </button>
            <button
              type="button"
              onClick={() => setViewMode('proofing')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap ${
                viewMode === 'proofing'
                  ? 'bg-[#14121E] text-[#D7FF40]'
                  : 'text-[#5B586B] hover:text-[#14121E]'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              Proofing
            </button>
            <button
              type="button"
              onClick={() => setViewMode('callsheets')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap ${
                viewMode === 'callsheets'
                  ? 'bg-[#14121E] text-[#D7FF40]'
                  : 'text-[#5B586B] hover:text-[#14121E]'
              }`}
            >
              <Clapperboard className="w-3.5 h-3.5" />
              Call Sheets
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowWorkload((v) => !v)}
            className={`px-3 py-2 text-xs font-bold rounded-xl border-2 border-[#14121E] inline-flex items-center gap-1.5 transition ${
              showWorkload ? 'bg-[#D7FF40] text-[#14121E]' : 'bg-white text-[#14121E] hover:bg-[#F5F2EB]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Workload
          </button>

          <button
            type="button"
            onClick={handleExportIcs}
            title="Export deliverables & team leave to Google Calendar (.ics)"
            className="studio-btn-outline px-3 py-2 text-xs"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            Export .ics
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="studio-btn-primary px-4 py-2 text-xs"
          >
            <Plus className="w-4 h-4" />
            New Deliverable
          </button>
        </div>
      </div>

      {/* Filter Strip */}
      <div className="studio-card-sm p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#5B586B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search deliverable, client, asset type..."
            className="studio-input w-full pl-9 pr-3 py-1.5 text-xs"
          />
        </div>
        <select
          value={clientFilter}
          onChange={(e) => setClientFilter(e.target.value)}
          aria-label="Filter deliverables by client"
          className="studio-input w-auto px-3 py-1.5 text-xs font-semibold"
        >
          <option value="all">All Clients</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          aria-label="Filter deliverables by priority"
          className="studio-input w-auto px-3 py-1.5 text-xs font-semibold"
        >
          <option value="all">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <select
          value={assigneeFilter}
          onChange={(e) => setAssigneeFilter(e.target.value)}
          aria-label="Filter deliverables by assignee"
          className="studio-input w-auto px-3 py-1.5 text-xs font-semibold"
        >
          <option value="all">All Assignees</option>
          {assigneeOptions.map((person) => (
            <option key={person} value={person}>
              {person}
            </option>
          ))}
        </select>
        {(viewMode === 'board' || viewMode === 'reels') && visibleTaskIds.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setConfirmBulkDelete(false);
              setSelectedTaskIds((prev) => toggleAllVisibleIds(visibleTaskIds, prev));
            }}
            className="studio-btn-outline px-3 py-1.5 text-xs"
          >
            <CheckSquare className="w-3.5 h-3.5" />
            {allVisibleSelected ? 'Clear Visible' : `Select Visible (${visibleTaskIds.length})`}
          </button>
        )}
      </div>

      {/* Bulk Task Action Bar */}
      {activeSelectedTaskIds.length > 0 && (
        <div
          role="region"
          aria-label="Bulk task actions"
          className="rounded-2xl border-2 border-[#14121E] bg-[#14121E] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-[4px_4px_0_var(--studio-accent)]"
        >
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-[#D7FF40] px-2 py-0.5 font-mono text-xs font-extrabold text-[#14121E] tabular-nums">
              {activeSelectedTaskIds.length} selected
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedTaskIds([]);
                setConfirmBulkDelete(false);
              }}
              className="text-xs font-bold text-white/80 hover:text-white underline"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1">
              <select
                aria-label="Bulk task stage"
                value={bulkStatus}
                onChange={(e) => setBulkStatus(e.target.value as TaskStatus)}
                className="rounded-lg border border-white/25 bg-[#221E33] px-2 py-1 text-xs font-bold text-white outline-none"
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={bulkWorking}
                onClick={() => void applyBulkTaskPatch({ status: bulkStatus })}
                className="rounded-lg border border-[#D7FF40] bg-[#D7FF40] px-2.5 py-1 text-xs font-extrabold text-[#14121E] hover:brightness-95 disabled:opacity-50"
              >
                Move
              </button>
            </div>

            <div className="inline-flex items-center gap-1">
              <select
                aria-label="Bulk task priority"
                value={bulkPriority}
                onChange={(e) => setBulkPriority(e.target.value as TaskPriority)}
                className="rounded-lg border border-white/25 bg-[#221E33] px-2 py-1 text-xs font-bold text-white outline-none"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
              <button
                type="button"
                disabled={bulkWorking}
                onClick={() => void applyBulkTaskPatch({ priority: bulkPriority })}
                className="rounded-lg border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-extrabold text-white hover:bg-white/20 disabled:opacity-50"
              >
                Priority
              </button>
            </div>

            <div className="inline-flex items-center gap-1">
              <select
                aria-label="Bulk task assignee"
                value={bulkAssignee || assigneeOptions[0] || ''}
                onChange={(e) => setBulkAssignee(e.target.value)}
                className="rounded-lg border border-white/25 bg-[#221E33] px-2 py-1 text-xs font-bold text-white outline-none max-w-[140px]"
              >
                {assigneeOptions.map((person) => (
                  <option key={person} value={person}>
                    {person}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={bulkWorking || !(bulkAssignee || assigneeOptions[0])}
                onClick={() =>
                  void applyBulkTaskPatch({ assignee: bulkAssignee || assigneeOptions[0] })
                }
                className="rounded-lg border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-extrabold text-white hover:bg-white/20 disabled:opacity-50"
              >
                Assign
              </button>
            </div>

            <button
              type="button"
              disabled={bulkWorking}
              onClick={() => void handleBulkDeleteTasks()}
              className="rounded-lg border border-[#FDA4AF]/60 bg-[#BE123C] px-2.5 py-1 text-xs font-extrabold text-white hover:bg-[#9F1239] disabled:opacity-50"
            >
              {confirmBulkDelete ? 'Confirm Delete?' : 'Delete'}
            </button>
          </div>
        </div>
      )}

      {/* Team Workload Strip */}
      {showWorkload && workloadRows.length > 0 && (
        <div className="studio-card p-4 bg-[#FFFDF8] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-extrabold text-[#14121E] inline-flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#6D3BFF]" />
              Team Active Workload Meter
            </h2>
            <span className="text-[11px] font-semibold text-[#5B586B]">
              Click a team member to filter board
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {workloadRows.map((row) => (
              <button
                key={row.assignee}
                type="button"
                onClick={() =>
                  setAssigneeFilter((prev) => (prev === row.assignee ? 'all' : row.assignee))
                }
                className={`text-left rounded-xl border-2 border-[#14121E] p-3 transition ${
                  assigneeFilter === row.assignee ? 'bg-[#D7FF40]' : 'bg-white hover:bg-[#FFF7E6]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-xs font-extrabold text-[#14121E] truncate">
                    {row.assignee}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase border border-[#14121E]/25 ${
                      row.loadLevel === 'heavy'
                        ? 'bg-[#FFE4E6] text-[#9F1239]'
                        : row.loadLevel === 'balanced'
                          ? 'bg-[#FEF3C7] text-[#92400E]'
                          : 'bg-[#CCFBF1] text-[#0F766E]'
                    }`}
                  >
                    {row.loadLevel}
                  </span>
                </div>
                <div className="mt-1.5 text-[11px] font-mono text-[#5B586B] tabular-nums">
                  {row.activeCount} active · {row.estimatedHours}h
                  {row.overdueCount > 0 ? (
                    <span className="text-[#9F1239] font-bold"> · {row.overdueCount} late</span>
                  ) : null}
                </div>
                <div className="w-full h-2 rounded-full bg-[#F5F2EB] border border-[#14121E]/25 overflow-hidden mt-2">
                  <div
                    className={`h-full ${
                      row.loadLevel === 'heavy'
                        ? 'bg-[#FF5C35]'
                        : row.loadLevel === 'balanced'
                          ? 'bg-[#F59E0B]'
                          : 'bg-[#0D9488]'
                    }`}
                    style={{ width: `${Math.min(100, row.activeCount * 20)}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Kanban Board OR Reel & Shoot Pipeline */}
      {viewMode === 'board' || viewMode === 'reels' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
          {(viewMode === 'reels'
            ? REEL_PIPELINE_STAGES.map((st) => ({ value: st.status, label: st.label }))
            : TASK_STATUSES
          ).map((stage) => {
            const items = filteredTasks.filter((t) =>
              viewMode === 'reels'
                ? t.status === stage.value &&
                  (t.deliverableType === 'Video Asset' ||
                    t.deliverableType === 'Social Calendar' ||
                    t.deliverableType === 'Ad Creative' ||
                    t.title.toLowerCase().includes('reel') ||
                    t.title.toLowerCase().includes('shoot') ||
                    t.title.toLowerCase().includes('video'))
                : t.status === stage.value,
            );
            const stageHrs = items.reduce((s, t) => s + t.estimatedHours, 0);
            const isDropTarget = dragOverStatus === stage.value;
            return (
              <div
                key={stage.value}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverStatus(stage.value);
                }}
                onDragLeave={() => {
                  if (dragOverStatus === stage.value) setDragOverStatus(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnStage(stage.value);
                }}
                className={`rounded-2xl border-2 p-3 flex flex-col min-h-[340px] transition ${
                  isDropTarget
                    ? 'border-[#7C3AED] bg-[#F3E8FF] shadow-[4px_4px_0_#7C3AED]'
                    : 'border-[#14121E] bg-[#F5F2EB]'
                }`}
              >
                <div className="flex items-center justify-between mb-3 pb-2 border-b-2 border-[#14121E]/15">
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${STAGE_DOT_COLOR[stage.value]}`} />
                    <span className="font-display text-xs font-extrabold text-[#14121E] uppercase tracking-wide">
                      {stage.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-mono font-bold text-[#5B586B] tabular-nums">
                      {stageHrs}h
                    </span>
                    <span className="text-[11px] font-mono font-bold bg-[#14121E] text-[#D7FF40] px-1.5 py-0.5 rounded">
                      {items.length}
                    </span>
                  </div>
                </div>

                <div className="space-y-3 flex-1">
                  {items.map((task) => {
                    const isSelected = activeSelectedTaskIds.includes(task.id);
                    return (
                    <div
                      key={task.id}
                      draggable
                      onDragStart={() => setDragTaskId(task.id)}
                      onDragEnd={() => {
                        setDragTaskId(null);
                        setDragOverStatus(null);
                      }}
                      className={`studio-card-sm p-3 space-y-2.5 cursor-grab active:cursor-grabbing transition hover:-translate-y-0.5 ${
                        dragTaskId === task.id ? 'opacity-60' : ''
                      } ${isSelected ? 'ring-2 ring-[var(--studio-accent)] border-[var(--studio-accent)]' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleTaskSelection(task.id)}
                            aria-label={`Select deliverable ${task.title}`}
                            className="h-3.5 w-3.5 rounded border-[#14121E] accent-[#7C3AED] shrink-0 cursor-pointer"
                          />
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#7C3AED] truncate">
                            {task.deliverableType}
                          </span>
                        </div>
                        <select
                          aria-label={`Priority for ${task.title}`}
                          value={task.priority}
                          onChange={(e) =>
                            void onUpdateTask(task.id, { priority: e.target.value as TaskPriority })
                          }
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border outline-none cursor-pointer ${PRIORITY_STYLE[task.priority]}`}
                        >
                          <option value="low">Low</option>
                          <option value="medium">Med</option>
                          <option value="high">High</option>
                          <option value="urgent">Urgent</option>
                        </select>
                      </div>

                      <div className="font-display text-sm font-bold text-[#14121E] leading-snug">
                        {task.title}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-[#5B586B]">
                        <span>{task.clientName}</span>
                        {isDeliverableOverdue(task, todayIso) && (
                          <span className="inline-flex items-center gap-0.5 rounded border border-[#9F1239]/40 bg-[#FFE4E6] px-1.5 py-0.5 text-[9px] font-black uppercase text-[#9F1239]">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            Overdue
                          </span>
                        )}
                      </div>

                      {task.revisionNote && (
                        <div className="rounded-lg border border-[#F59E0B]/40 bg-[#FEF3C7] px-2 py-1 text-[10px] font-bold text-[#92400E] line-clamp-2">
                          Client note: {task.revisionNote}
                        </div>
                      )}

                      {(() => {
                        const prog = getChecklistProgress(task.checklistLogs);
                        if (prog.total === 0) return null;
                        return (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px] font-mono font-bold text-[#14121E]">
                              <span className="inline-flex items-center gap-1">
                                <CheckSquare className="w-3 h-3 text-[#6D3BFF]" />
                                {prog.done}/{prog.total} steps
                              </span>
                              <span>{prog.pct}%</span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-[#F5F2EB] overflow-hidden border border-[#14121E]/20">
                              <div
                                className="h-full bg-[#0D9488]"
                                style={{ width: `${prog.pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })()}

                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#5B586B] pt-2 border-t border-[#14121E]/10 tabular-nums">
                        <select
                          aria-label={`Assignee for ${task.title}`}
                          value={task.assignee}
                          onChange={(e) => void onUpdateTask(task.id, { assignee: e.target.value })}
                          className="font-semibold text-[#14121E] bg-transparent border border-transparent hover:border-[#14121E]/25 focus:border-[var(--studio-accent)] rounded px-1 py-0.5 truncate max-w-[116px] outline-none cursor-pointer"
                        >
                          {assigneeOptions.includes(task.assignee) ? null : (
                            <option value={task.assignee}>{task.assignee}</option>
                          )}
                          {assigneeOptions.map((person) => (
                            <option key={person} value={person}>
                              {person}
                            </option>
                          ))}
                        </select>
                        <span className={`font-mono shrink-0 ${isDeliverableOverdue(task, todayIso) ? 'text-[#9F1239] font-bold' : ''}`}>
                          {task.dueDate} · {task.estimatedHours}h
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-1 pt-1">
                        <div className="flex items-center gap-1">
                          {stage.value !== 'live' && (
                            <button
                              type="button"
                              onClick={() => advanceStatus(task)}
                              className="text-[11px] font-bold bg-[#D7FF40] text-[#14121E] border border-[#14121E] px-2 py-0.5 rounded-md hover:bg-[#c8f527] whitespace-nowrap"
                            >
                              Advance →
                            </button>
                          )}
                          {task.assetUrl && isSafeHttpUrl(task.assetUrl) && (
                            <a
                              href={task.assetUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label="Open deliverable asset"
                              className="p-1 text-[#5B586B] hover:text-[#7C3AED]"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          {onOpenChatter && (
                            <button
                              type="button"
                              onClick={() => openTaskChatter(task)}
                              aria-label={`Open chatter for ${task.title}`}
                              className="p-1 text-[#5B586B] hover:text-[#7C3AED]"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(task)}
                            aria-label={`Edit ${task.title}`}
                            className="p-1 text-[#5B586B] hover:text-[#14121E]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <ConfirmDeleteButton
                            ariaLabel={`Delete ${task.title}`}
                            onConfirm={() => onDeleteTask(task.id)}
                            size="xs"
                          />
                        </div>
                      </div>
                    </div>
                    );
                  })}
                  {items.length === 0 && (
                    <div className="text-center py-8 text-xs font-medium text-[#5B586B] border-2 border-dashed border-[#14121E]/20 rounded-xl">
                      Drop deliverable here
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : viewMode === 'calendar' ? (
        /* Content Calendar View */
        <div className="space-y-4">
          {calendarGroups.map(([dateStr, items]) => (
            <div key={dateStr} className="studio-card overflow-hidden">
              <div className="px-5 py-3 bg-[#14121E] text-white flex items-center justify-between">
                <span className="font-mono text-xs font-bold tracking-wide text-[#D7FF40]">
                  {dateStr}
                </span>
                <span className="text-xs font-semibold text-white/80">
                  {items.length} deliverable{items.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="divide-y-2 divide-[#14121E]/10">
                {items.map((task) => (
                  <div
                    key={task.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FFFBF4] transition"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-[#14121E]">
                          {task.title}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${PRIORITY_STYLE[task.priority]}`}
                        >
                          {task.priority}
                        </span>
                      </div>
                      <div className="text-xs text-[#5B586B] mt-0.5">
                        {task.clientName} · {task.deliverableType} · {task.assignee} ·{' '}
                        <span className="font-mono">{task.estimatedHours}h</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={task.status}
                        onChange={(e) =>
                          void onUpdateTask(task.id, { status: e.target.value as TaskStatus })
                        }
                        aria-label={`Change status for ${task.title}`}
                        className="studio-input text-xs font-semibold px-2.5 py-1.5"
                      >
                        {TASK_STATUSES.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => openEditModal(task)}
                        aria-label={`Edit ${task.title}`}
                        className="studio-btn-outline p-1.5"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {onOpenChatter && (
                        <button
                          type="button"
                          onClick={() => openTaskChatter(task)}
                          aria-label={`Open chatter for ${task.title}`}
                          className="studio-btn-outline p-1.5"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <ConfirmDeleteButton
                        ariaLabel={`Delete ${task.title}`}
                        onConfirm={() => onDeleteTask(task.id)}
                        size="sm"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {calendarGroups.length === 0 && (
            <div className="studio-card p-10 text-center text-sm font-medium text-[#5B586B]">
              No deliverables match your filters.
            </div>
          )}
        </div>
      ) : viewMode === 'deps' ? (
        <TaskTimelineView
          ownerId={ownerId}
          tasks={filteredTasks}
          onEditTask={(task) => openEditModal(task)}
        />
      ) : viewMode === 'proofing' ? (
        <ProofingNotesPanel ownerId={ownerId} tasks={filteredTasks} clients={clients} />
      ) : viewMode === 'callsheets' ? (
        <ShootCallSheetsPanel
          ownerId={ownerId}
          agencyName={agencyName}
          clientNames={clients.map((c) => c.name)}
          clients={clients}
          teamMembers={teamMembers}
          onCreateTask={onCreateTask}
        />
      ) : (
        /* Interactive Gantt / Timeline View */
        <div className="studio-card overflow-hidden">
          <div className="p-4 border-b-2 border-[#14121E] bg-[#F5F2EB] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-extrabold text-[#14121E]">
                Agency Production Gantt Timeline
              </h2>
              <p className="text-xs text-[#5B586B]">
                Duration spans estimated from scoped hours &amp; due dates. Click any bar to edit.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
              {TASK_STATUSES.map((st) => (
                <span key={st.value} className="inline-flex items-center gap-1.5">
                  <span className={`w-2.5 h-2.5 rounded-full ${STAGE_DOT_COLOR[st.value]}`} />
                  {st.label}
                </span>
              ))}
            </div>
          </div>

          {ganttTimeline.rows.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#5B586B]">
              No deliverables match your filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[780px]">
                {/* Timeline Ruler Header */}
                <div className="grid grid-cols-12 border-b-2 border-[#14121E] bg-[#FFFDF8] text-[11px] font-mono font-bold text-[#5B586B]">
                  <div className="col-span-4 px-4 py-2.5 border-r-2 border-[#14121E]/15 uppercase tracking-wider">
                    Deliverable / Client
                  </div>
                  <div className="col-span-8 relative px-4 py-2.5">
                    <div className="flex items-center justify-between">
                      {ganttTimeline.ticks.map((tick, idx) => (
                        <span key={idx}>{tick.label}</span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Gantt Rows */}
                <div className="divide-y-2 divide-[#14121E]/10">
                  {ganttTimeline.rows.map(({ task, startMs, spanDays }) => {
                    const DAY_MS = 86_400_000;
                    const offsetDays = Math.max(0, (startMs - ganttTimeline.minMs) / DAY_MS);
                    const leftPct = Math.min(90, (offsetDays / ganttTimeline.totalDays) * 100);
                    const widthPct = Math.max(
                      10,
                      Math.min(100 - leftPct, (spanDays / ganttTimeline.totalDays) * 100),
                    );
                    return (
                      <div
                        key={task.id}
                        className="grid grid-cols-12 items-center hover:bg-[#FFFBF4] transition"
                      >
                        <div className="col-span-4 px-4 py-3 border-r-2 border-[#14121E]/15 min-w-0">
                          <div className="font-display text-xs font-extrabold text-[#14121E] truncate">
                            {task.title}
                          </div>
                          <div className="text-[11px] text-[#5B586B] truncate">
                            {task.clientName} · {task.assignee} ·{' '}
                            <span className="font-mono">{task.estimatedHours}h</span>
                          </div>
                        </div>
                        <div className="col-span-8 px-4 py-3 relative">
                          <div className="relative h-8 w-full rounded-lg bg-[#F5F2EB] border border-[#14121E]/15 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => openEditModal(task)}
                              title={`${task.title} — Due ${task.dueDate} (${task.estimatedHours}h)`}
                              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                              className={`absolute top-1 bottom-1 rounded-md border-2 border-[#14121E] px-2 flex items-center justify-between gap-1 text-[10px] font-bold shadow-[2px_2px_0_#14121E] hover:brightness-105 transition overflow-hidden whitespace-nowrap ${STAGE_BAR_BG[task.status]}`}
                            >
                              <span className="truncate">{task.deliverableType}</span>
                              <span className="font-mono opacity-90 shrink-0">{task.dueDate.slice(5)}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Deliverable Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTask ? `Edit Deliverable · ${editingTask.clientName}` : 'Create Agency Deliverable'}
      >
        <form onSubmit={handleSaveTask} className="space-y-4">
          {formError && (
            <div className="p-3 text-xs font-semibold text-[#9F1239] bg-[#FFE4E6] border-2 border-[#14121E] rounded-xl">
              {formError}
            </div>
          )}
          {!editingTask && (
            <div className="rounded-xl border-2 border-dashed border-[#14121E]/20 bg-[#FAF8F2] p-2.5">
              <VoiceFieldFillButton
                label="Voice Fill Task"
                hint='Try: "Urgent Video Asset reels for Roast Club due tomorrow 4 hours"'
                compact
                onTranscript={(txt) => {
                  const parsed = parseVoiceTaskTranscript(
                    txt,
                    new Date().toISOString().slice(0, 10),
                    clients.map((c) => c.name),
                  );
                  const matchedClient = parsed.clientName
                    ? clients.find((c) => c.name.toLowerCase() === parsed.clientName.toLowerCase())
                    : undefined;
                  setForm((prev) => ({
                    ...prev,
                    title: parsed.title || prev.title,
                    clientId: matchedClient ? matchedClient.id : prev.clientId,
                    campaignId: matchedClient && matchedClient.id !== prev.clientId ? '' : prev.campaignId,
                    deliverableType: parsed.deliverableType || prev.deliverableType,
                    priority: parsed.priority || prev.priority,
                    dueDate: parsed.dueDate || prev.dueDate,
                    estimatedHours: parsed.estimatedHours || prev.estimatedHours,
                    notes: prev.notes.trim() ? `${prev.notes.trim()}\n${parsed.notes}` : parsed.notes,
                  }));
                  return parsed.filledFields;
                }}
              />
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Deliverable Title *
              </label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Q1 TikTok UGC Hook Pack (6 Variations)"
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Client *{editingTask ? ' (locked)' : ''}
              </label>
              <select
                value={form.clientId}
                disabled={Boolean(editingTask)}
                onChange={(e) => setForm({ ...form, clientId: e.target.value, campaignId: '' })}
                className="studio-input w-full px-3 py-2 text-sm disabled:opacity-60"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Deliverable Type
              </label>
              <select
                value={form.deliverableType}
                onChange={(e) =>
                  setForm({ ...form, deliverableType: e.target.value as DeliverableType })
                }
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {DELIVERABLE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Stage</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as TaskStatus })}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Priority</label>
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Assignee</label>
              <select
                value={form.assignee}
                onChange={(e) => setForm({ ...form, assignee: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {teamMembers.map((m) => (
                  <option key={m.id} value={m.name}>
                    {m.name} ({m.department})
                  </option>
                ))}
                {!teamMembers.some((m) => m.name === form.assignee) && form.assignee && (
                  <option value={form.assignee}>{form.assignee}</option>
                )}
              </select>
              {(() => {
                const ranked = rankTeammatesByLoad({
                  teamMembers,
                  tasks,
                  leaveRequests,
                  todayIso: formatIsoDateLocal(new Date()),
                });
                const best = ranked[0];
                const chosen = ranked.find((r) => r.name === form.assignee);
                if (!best && !chosen) return null;
                return (
                  <div className="mt-1 space-y-0.5 text-[10px] font-bold">
                    {chosen?.onLeaveToday && (
                      <div className="text-[#E11D48]">
                        ⚠ {chosen.name} is on approved leave today.
                      </div>
                    )}
                    {best && !best.onLeaveToday && best.name !== form.assignee && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, assignee: best.name })}
                        className="text-[#0F766E] hover:underline"
                      >
                        Smart pick: {best.name} ({best.openTasks} open task{best.openTasks === 1 ? '' : 's'})
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Due Date</label>
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Estimated Hours
              </label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={form.estimatedHours}
                onChange={(e) => setForm({ ...form, estimatedHours: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Linked Campaign (Optional)
              </label>
              <select
                value={form.campaignId}
                onChange={(e) => setForm({ ...form, campaignId: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                <option value="">None</option>
                {clientCampaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Asset / Figma / Drive URL
              </label>
              <input
                type="url"
                value={form.assetUrl}
                onChange={(e) => setForm({ ...form, assetUrl: e.target.value })}
                placeholder="https://figma.com/file/..."
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-bold text-[#14121E]">Creative Brief / Revision Notes</label>
              <VoiceCallNoteInput
                businessName={form.title || 'Deliverable Task'}
                currentText={form.notes}
                compact
                onConverted={(res) => {
                  setForm((prev) => ({
                    ...prev,
                    notes: prev.notes.trim()
                      ? `${prev.notes.trim()} ${res.summaryText}`
                      : res.summaryText,
                  }));
                }}
              />
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Key messaging, aspect ratios, approval notes..."
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-bold text-[#14121E]">
                  Subtask Checklist (one per line · prefix <span className="font-mono">[x]</span> when done)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const tpl = getDefaultChecklistForDeliverable(form.deliverableType).map((line) =>
                      line.replace(/^0\|/, ''),
                    );
                    setForm((prev) => ({
                      ...prev,
                      checklistText: prev.checklistText.trim()
                        ? `${prev.checklistText.trim()}\n${tpl.join('\n')}`
                        : tpl.join('\n'),
                    }));
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-[#D7FF40] px-2 py-0.5 text-[10px] font-extrabold text-[#14121E] hover:brightness-95"
                >
                  <Sparkles className="w-3 h-3" />
                  Auto Checklist ({form.deliverableType})
                </button>
              </div>
              <textarea
                rows={3}
                value={form.checklistText}
                onChange={(e) => setForm({ ...form, checklistText: e.target.value })}
                placeholder={'[x] Script & hook approved\nShoot B-roll in studio\nEdit cut + captions\nClient sign-off'}
                className="studio-input w-full px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="studio-btn-primary px-5 py-2 text-xs disabled:opacity-50"
            >
              {submitting ? 'Saving...' : editingTask ? 'Save Changes' : 'Add Deliverable'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
