import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  List,
  MapPin,
  Megaphone,
  Pencil,
  Plus,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  CalendarEvent,
  CalendarEventCategory,
  CalendarEventStatus,
  Client,
  DeliverableTask,
  LeaveRequest,
  TaskPriority,
  TeamMember,
} from '../types/erp';
import { CALENDAR_PLATFORMS } from '../types/erp';
import {
  buildCalendarEventsIcs,
  buildGoogleCalendarUrl,
  buildMonthGrid,
  buildWeekDays,
  computeCalendarStats,
  formatIsoDateLocal,
  formatNowTimeLocal,
  formatTimeRange,
  isCalendarEventOverdue,
  shiftIsoDate,
  sortCalendarEvents,
  validateCalendarEventInput,
} from '../utils/calendarUtils';
import { generateSafeId, sanitizeText } from '../utils/erpCalculations';

interface CalendarViewProps {
  ownerId: string;
  agencyName: string;
  events: CalendarEvent[];
  clients: Client[];
  teamMembers: TeamMember[];
  tasks: DeliverableTask[];
  leaveRequests: LeaveRequest[];
  defaultAssignee: string;
  onCreateEvent: (event: CalendarEvent) => Promise<void> | void;
  onUpdateEvent: (id: string, patch: Partial<CalendarEvent>) => Promise<void> | void;
  onDeleteEvent: (id: string) => Promise<void> | void;
  onNotify: (msg: string) => void;
}

type CalendarViewMode = 'month' | 'week' | 'agenda';
type CategoryFilter = 'all' | CalendarEventCategory;

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const CATEGORY_META: Record<
  CalendarEventCategory,
  {
    label: string;
    shortLabel: string;
    chipClass: string;
    dotClass: string;
    badgeClass: string;
    icon: React.ComponentType<{ className?: string }>;
    titlePlaceholder: string;
    notesPlaceholder: string;
  }
> = {
  event: {
    label: 'Event / Meeting',
    shortLabel: 'Event',
    chipClass: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#93C5FD]',
    dotClass: 'bg-[#2563EB]',
    badgeClass: 'bg-[#DBEAFE] text-[#1E40AF] border-[#14121E]',
    icon: CalendarDays,
    titlePlaceholder: 'e.g., Client Brand Shoot Kickoff Call',
    notesPlaceholder: 'Meeting agenda, call attendees, or studio prep notes...',
  },
  post: {
    label: 'Social Post',
    shortLabel: 'Post',
    chipClass: 'bg-[#FFF1EE] text-[#C2410C] border-[#FDBA74]',
    dotClass: 'bg-[#FF5C35]',
    badgeClass: 'bg-[#FFEDD5] text-[#9A3412] border-[#14121E]',
    icon: Megaphone,
    titlePlaceholder: 'e.g., Instagram Reel — Festive Drop Teaser',
    notesPlaceholder: 'Post caption, hashtags, creative asset link, CTA...',
  },
  work: {
    label: 'Work Detail',
    shortLabel: 'Work',
    chipClass: 'bg-[#F3EEFF] text-[#6D28D9] border-[#C4B5FD]',
    dotClass: 'bg-[#7C3AED]',
    badgeClass: 'bg-[#EDE9FE] text-[#5B21B6] border-[#14121E]',
    icon: ClipboardList,
    titlePlaceholder: 'e.g., Finalize Q4 Meta Ad Creatives & Upload',
    notesPlaceholder: 'Deliverable specs, checklist items, or handoff notes...',
  },
};

function formatHumanDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatMonthHeading(year: number, monthIndex: number): string {
  return new Date(year, monthIndex, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

interface EventDraft {
  id: string | null;
  title: string;
  category: CalendarEventCategory;
  date: string;
  startTime: string;
  endTime: string;
  status: CalendarEventStatus;
  priority: TaskPriority;
  clientId: string;
  platform: string;
  assignee: string;
  location: string;
  notes: string;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  ownerId,
  agencyName,
  events,
  clients,
  teamMembers,
  tasks,
  leaveRequests,
  defaultAssignee,
  onCreateEvent,
  onUpdateEvent,
  onDeleteEvent,
  onNotify,
}) => {
  const now = new Date();
  const todayIso = formatIsoDateLocal(now);
  const nowTime = formatNowTimeLocal(now);

  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [cursorYear, setCursorYear] = useState(now.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(now.getMonth());
  const [selectedIso, setSelectedIso] = useState(todayIso);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showDeliverables, setShowDeliverables] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [draft, setDraft] = useState<EventDraft>({
    id: null,
    title: '',
    category: 'post',
    date: todayIso,
    startTime: '10:00',
    endTime: '11:00',
    status: 'scheduled',
    priority: 'medium',
    clientId: '',
    platform: 'Instagram',
    assignee: defaultAssignee,
    location: '',
    notes: '',
  });

  const stats = useMemo(
    () => computeCalendarStats(events, todayIso, nowTime),
    [events, todayIso, nowTime],
  );

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortCalendarEvents(
      events.filter((ev) => {
        if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          ev.title.toLowerCase().includes(q) ||
          ev.clientName.toLowerCase().includes(q) ||
          ev.platform.toLowerCase().includes(q) ||
          ev.assignee.toLowerCase().includes(q) ||
          ev.notes.toLowerCase().includes(q)
        );
      }),
    );
  }, [events, categoryFilter, searchQuery]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of filteredEvents) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [filteredEvents]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, DeliverableTask[]>();
    if (!showDeliverables) return map;
    const q = searchQuery.trim().toLowerCase();
    for (const t of tasks) {
      if (!t.dueDate) continue;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !t.clientName.toLowerCase().includes(q) &&
        !t.assignee.toLowerCase().includes(q)
      ) {
        continue;
      }
      const list = map.get(t.dueDate) ?? [];
      list.push(t);
      map.set(t.dueDate, list);
    }
    return map;
  }, [tasks, showDeliverables, searchQuery]);

  const leavesByDate = useMemo(() => {
    const map = new Map<string, LeaveRequest[]>();
    if (!showDeliverables) return map;
    for (const lv of leaveRequests) {
      if (lv.status === 'refused' || !lv.startDate) continue;
      const list = map.get(lv.startDate) ?? [];
      list.push(lv);
      map.set(lv.startDate, list);
    }
    return map;
  }, [leaveRequests, showDeliverables]);

  const monthCells = useMemo(
    () => buildMonthGrid(cursorYear, cursorMonth, todayIso),
    [cursorYear, cursorMonth, todayIso],
  );

  const weekDays = useMemo(
    () => buildWeekDays(selectedIso, todayIso),
    [selectedIso, todayIso],
  );

  const selectedDayEvents = eventsByDate.get(selectedIso) ?? [];
  const selectedDayTasks = tasksByDate.get(selectedIso) ?? [];
  const selectedDayLeaves = leavesByDate.get(selectedIso) ?? [];

  const agendaBuckets = useMemo(() => {
    const overdue: CalendarEvent[] = [];
    const today: CalendarEvent[] = [];
    const upcoming: CalendarEvent[] = [];
    const completed: CalendarEvent[] = [];

    for (const ev of filteredEvents) {
      if (ev.status === 'completed') {
        completed.push(ev);
      } else if (isCalendarEventOverdue(ev, todayIso, nowTime)) {
        overdue.push(ev);
      } else if (ev.date === todayIso) {
        today.push(ev);
      } else {
        upcoming.push(ev);
      }
    }
    return { overdue, today, upcoming, completed };
  }, [filteredEvents, todayIso, nowTime]);

  const handlePrevPeriod = () => {
    if (viewMode === 'week') {
      const nextIso = shiftIsoDate(selectedIso, -7);
      setSelectedIso(nextIso);
      const [y, m] = nextIso.split('-').map(Number);
      setCursorYear(y);
      setCursorMonth(m - 1);
      return;
    }
    if (cursorMonth === 0) {
      setCursorYear((y) => y - 1);
      setCursorMonth(11);
    } else {
      setCursorMonth((m) => m - 1);
    }
  };

  const handleNextPeriod = () => {
    if (viewMode === 'week') {
      const nextIso = shiftIsoDate(selectedIso, 7);
      setSelectedIso(nextIso);
      const [y, m] = nextIso.split('-').map(Number);
      setCursorYear(y);
      setCursorMonth(m - 1);
      return;
    }
    if (cursorMonth === 11) {
      setCursorYear((y) => y + 1);
      setCursorMonth(0);
    } else {
      setCursorMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    setCursorYear(now.getFullYear());
    setCursorMonth(now.getMonth());
    setSelectedIso(todayIso);
  };

  const openCreateModal = (dateIso = selectedIso, category: CalendarEventCategory = 'post') => {
    setFormError(null);
    setDraft({
      id: null,
      title: '',
      category,
      date: dateIso,
      startTime: '10:00',
      endTime: '11:00',
      status: 'scheduled',
      priority: 'medium',
      clientId: '',
      platform: category === 'post' ? 'Instagram' : '',
      assignee: defaultAssignee || teamMembers[0]?.name || 'Team',
      location: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (ev: CalendarEvent) => {
    setFormError(null);
    setDraft({
      id: ev.id,
      title: ev.title,
      category: ev.category,
      date: ev.date,
      startTime: ev.startTime,
      endTime: ev.endTime,
      status: ev.status,
      priority: ev.priority,
      clientId: ev.clientId,
      platform: ev.platform,
      assignee: ev.assignee,
      location: ev.location,
      notes: ev.notes,
    });
    setModalOpen(true);
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateCalendarEventInput({
      title: draft.title,
      date: draft.date,
      startTime: draft.startTime,
      endTime: draft.endTime,
      category: draft.category,
      status: draft.status,
    });
    if (err) {
      setFormError(err);
      return;
    }

    const matchedClient = clients.find((c) => c.id === draft.clientId);
    const payload = {
      title: sanitizeText(draft.title, 160),
      category: draft.category,
      date: draft.date.trim(),
      startTime: draft.startTime.trim(),
      endTime: draft.endTime.trim(),
      status: draft.status,
      priority: draft.priority,
      clientId: matchedClient ? matchedClient.id : '',
      clientName: matchedClient ? sanitizeText(matchedClient.name, 120) : '',
      platform: draft.category === 'post' ? sanitizeText(draft.platform, 60) : sanitizeText(draft.platform, 60),
      assignee: sanitizeText(draft.assignee, 100),
      location: sanitizeText(draft.location, 240),
      notes: sanitizeText(draft.notes, 1000),
    };

    if (draft.id) {
      await onUpdateEvent(draft.id, payload);
      onNotify(`Updated "${payload.title}" on ${payload.date}.`);
    } else {
      const created: CalendarEvent = {
        id: generateSafeId('cal'),
        ownerId,
        ...payload,
      };
      await onCreateEvent(created);
      onNotify(`Scheduled "${created.title}" for ${created.date}.`);
    }

    setSelectedIso(payload.date);
    const [y, m] = payload.date.split('-').map(Number);
    if (y && m) {
      setCursorYear(y);
      setCursorMonth(m - 1);
    }
    setModalOpen(false);
  };

  const handleToggleCompleted = async (ev: CalendarEvent) => {
    const nextStatus: CalendarEventStatus =
      ev.status === 'completed' ? 'scheduled' : 'completed';
    await onUpdateEvent(ev.id, { status: nextStatus });
    onNotify(
      nextStatus === 'completed'
        ? `Marked "${ev.title}" completed on time.`
        : `Reopened "${ev.title}".`,
    );
  };

  const handleCycleStatus = async (ev: CalendarEvent, nextStatus: CalendarEventStatus) => {
    await onUpdateEvent(ev.id, { status: nextStatus });
  };

  const handleExportIcs = () => {
    if (filteredEvents.length === 0) {
      onNotify('Add at least one event, post, or work detail before exporting .ics.');
      return;
    }
    const content = buildCalendarEventsIcs(filteredEvents, agencyName);
    const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${agencyName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-calendar-${todayIso}.ics`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify(`Exported ${filteredEvents.length} calendar items (.ics) for Google / Apple Calendar.`);
  };

  const renderEventRow = (ev: CalendarEvent) => {
    const meta = CATEGORY_META[ev.category];
    const CatIcon = meta.icon;
    const overdue = isCalendarEventOverdue(ev, todayIso, nowTime);
    const isDone = ev.status === 'completed';

    return (
      <div
        key={ev.id}
        className={`rounded-xl border-2 border-[#14121E] p-3 sm:p-3.5 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isDone
            ? 'bg-[#F8F7FC] opacity-80'
            : overdue
              ? 'bg-[#FFF5F5] shadow-[3px_3px_0_#E11D48]'
              : 'bg-white shadow-[3px_3px_0_#14121E]'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={() => void handleToggleCompleted(ev)}
            aria-label={isDone ? `Reopen ${ev.title}` : `Complete ${ev.title}`}
            title={isDone ? 'Mark as scheduled' : 'Mark as completed'}
            className={`mt-0.5 shrink-0 transition ${
              isDone ? 'text-[#0D9488]' : 'text-[#58546B] hover:text-[#7C3AED]'
            }`}
          >
            {isDone ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <Circle className="h-5 w-5" />
            )}
          </button>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${meta.badgeClass}`}
              >
                <CatIcon className="h-3 w-3" />
                {meta.shortLabel}
              </span>
              {ev.platform && (
                <span className="rounded-md border border-[#14121E]/30 bg-[#FFFBF4] px-1.5 py-0.5 text-[10px] font-bold text-[#14121E]">
                  {ev.platform}
                </span>
              )}
              {overdue && (
                <span className="inline-flex items-center gap-1 rounded-md border border-[#14121E] bg-[#FFE4E6] px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#9F1239]">
                  <AlertTriangle className="h-3 w-3" />
                  Overdue
                </span>
              )}
              {ev.status === 'in_progress' && !overdue && (
                <span className="rounded-md border border-[#14121E] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#92400E]">
                  In Progress
                </span>
              )}
              {ev.priority === 'high' && !isDone && (
                <span className="rounded-md bg-[#14121E] px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#D7FF40]">
                  High Priority
                </span>
              )}
            </div>

            <div
              className={`font-display text-sm font-extrabold text-[#14121E] break-words ${
                isDone ? 'line-through text-[#58546B]' : ''
              }`}
            >
              {ev.title}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#58546B]">
              <span className="inline-flex items-center gap-1 font-mono font-bold text-[#14121E]">
                <Clock className="h-3.5 w-3.5 text-[#7C3AED]" />
                {ev.date} · {formatTimeRange(ev.startTime, ev.endTime)}
              </span>
              {ev.clientName && (
                <span className="font-bold text-[#14121E]">{ev.clientName}</span>
              )}
              {ev.assignee && (
                <span className="inline-flex items-center gap-1">
                  <User className="h-3 w-3" />
                  {ev.assignee}
                </span>
              )}
              {ev.location && (
                <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
                  <MapPin className="h-3 w-3 shrink-0" />
                  <span className="truncate">{ev.location}</span>
                </span>
              )}
            </div>

            {ev.notes && (
              <p className="text-xs text-[#58546B] line-clamp-2 pt-0.5">{ev.notes}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-8 sm:pl-0">
          {!isDone && ev.status !== 'in_progress' && (
            <button
              type="button"
              onClick={() => void handleCycleStatus(ev, 'in_progress')}
              className="rounded-lg border-2 border-[#14121E] bg-[#FEF3C7] px-2.5 py-1 text-[11px] font-extrabold text-[#92400E] hover:brightness-95 transition"
            >
              Start
            </button>
          )}
          <a
            href={buildGoogleCalendarUrl(ev, agencyName)}
            target="_blank"
            rel="noopener noreferrer"
            title="Add directly to Google Calendar"
            className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:bg-[#EFF6FF] transition"
          >
            <ExternalLink className="h-3 w-3 text-[#2563EB]" />
            <span>Google Cal</span>
          </a>
          <button
            type="button"
            onClick={() => openEditModal(ev)}
            aria-label={`Edit ${ev.title}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border-2 border-[#14121E] bg-white text-[#14121E] hover:bg-[var(--studio-pop)] transition"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              void onDeleteEvent(ev.id);
              onNotify(`Deleted "${ev.title}" from calendar.`);
            }}
            aria-label={`Delete ${ev.title}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border-2 border-[#14121E] bg-white text-[#9F1239] hover:bg-[#FFE4E6] transition"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Studio Calendar Header Bar (Google Calendar Style) */}
      <section className="studio-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#14121E] bg-[#FF5C35] text-white shadow-[2px_2px_0_#14121E] shrink-0">
              <CalendarDays className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[#14121E]">
                Studio Calendar &amp; On-Time Planner
              </h1>
              <p className="text-xs text-[#58546B]">
                Mark client events, social media posts &amp; team work details — synced live to Firebase.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportIcs}
              className="studio-btn-outline px-3 py-2 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export .ics</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateModal(selectedIso, 'event')}
              className="studio-btn-outline px-3 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>Event</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateModal(selectedIso, 'post')}
              className="studio-btn-pop px-3 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Social Post</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateModal(selectedIso, 'work')}
              className="studio-btn-primary px-3.5 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Work Detail</span>
            </button>
          </div>
        </div>

        {/* 4 On-Time Performance KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => {
              handleJumpToday();
              setViewMode('agenda');
            }}
            className="rounded-xl border-2 border-[#14121E] bg-[#EFF6FF] p-3 text-left hover:brightness-95 transition"
          >
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1E40AF]">
              Scheduled Today
            </div>
            <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#14121E]">
              {stats.todayCount}
            </div>
            <div className="text-[11px] font-semibold text-[#58546B]">{todayIso}</div>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('agenda')}
            className={`rounded-xl border-2 border-[#14121E] p-3 text-left hover:brightness-95 transition ${
              stats.overdueCount > 0 ? 'bg-[#FFE4E6]' : 'bg-[#ECFDF5]'
            }`}
          >
            <div
              className={`text-[10px] font-extrabold uppercase tracking-wider ${
                stats.overdueCount > 0 ? 'text-[#9F1239]' : 'text-[#065F46]'
              }`}
            >
              Overdue / Late
            </div>
            <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#14121E]">
              {stats.overdueCount}
            </div>
            <div className="text-[11px] font-semibold text-[#58546B]">
              {stats.overdueCount > 0 ? 'Tap to clear queue' : 'All items on track'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCategoryFilter(categoryFilter === 'post' ? 'all' : 'post')}
            className="rounded-xl border-2 border-[#14121E] bg-[#FFF1EE] p-3 text-left hover:brightness-95 transition"
          >
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#9A3412]">
              Posts Queued
            </div>
            <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#14121E]">
              {stats.scheduledPostsCount}
            </div>
            <div className="text-[11px] font-semibold text-[#58546B]">Social content calendar</div>
          </button>

          <div className="rounded-xl border-2 border-[#14121E] bg-[#F3EEFF] p-3">
            <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-[#5B21B6]">
              <span>On-Time Rate</span>
              <span className="font-mono text-xs text-[#14121E]">{stats.completedCount} done</span>
            </div>
            <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#14121E]">
              {stats.onTimeRatePct}%
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full border border-[#14121E] bg-white">
              <div
                className="h-full bg-[#7C3AED] transition-all"
                style={{ width: `${stats.onTimeRatePct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Navigation, View Switcher & Filters */}
      <section className="studio-card p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Date Navigator */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleJumpToday}
              className="rounded-xl border-2 border-[#14121E] bg-white px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:bg-[var(--studio-pop)] transition"
            >
              Today
            </button>
            <div className="inline-flex items-center rounded-xl border-2 border-[#14121E] bg-white overflow-hidden">
              <button
                type="button"
                onClick={handlePrevPeriod}
                aria-label="Previous period"
                className="px-2.5 py-1.5 hover:bg-[var(--studio-soft)] transition border-r border-[#14121E]/20"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleNextPeriod}
                aria-label="Next period"
                className="px-2.5 py-1.5 hover:bg-[var(--studio-soft)] transition"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <h2 className="font-display text-base sm:text-lg font-extrabold text-[#14121E] ml-1">
              {viewMode === 'week'
                ? `${formatHumanDate(weekDays[0].iso)} – ${formatHumanDate(weekDays[6].iso)}`
                : formatMonthHeading(cursorYear, cursorMonth)}
            </h2>
          </div>

          {/* Google-Calendar-Style View Mode Switcher */}
          <div
            className="inline-flex self-start md:self-auto items-center rounded-xl border-2 border-[#14121E] bg-[var(--studio-canvas)] p-1"
            role="tablist"
            aria-label="Calendar view mode"
          >
            {(
              [
                { id: 'month', label: 'Month', icon: CalendarIcon },
                { id: 'week', label: 'Week', icon: CalendarDays },
                { id: 'agenda', label: 'Agenda', icon: List },
              ] as const
            ).map((tab) => {
              const TabIcon = tab.icon;
              const active = viewMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setViewMode(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                    active ? 'bg-[#14121E] text-[#D7FF40]' : 'text-[#14121E] hover:bg-white'
                  }`}
                >
                  <TabIcon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Filter Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-[#14121E]/15">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All Items', dot: 'bg-[#14121E]' },
                { id: 'event', label: 'Events', dot: 'bg-[#2563EB]' },
                { id: 'post', label: 'Social Posts', dot: 'bg-[#FF5C35]' },
                { id: 'work', label: 'Work Details', dot: 'bg-[#7C3AED]' },
              ] as const
            ).map((chip) => {
              const active = categoryFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setCategoryFilter(chip.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border-2 border-[#14121E] px-2.5 py-1 text-xs font-extrabold transition ${
                    active
                      ? 'bg-[#14121E] text-white'
                      : 'bg-white text-[#14121E] hover:bg-[var(--studio-soft)]'
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${chip.dot}`} />
                  {chip.label}
                </button>
              );
            })}

            <label className="ml-1 inline-flex items-center gap-1.5 rounded-lg border border-[#14121E]/30 bg-[var(--studio-canvas)] px-2.5 py-1 text-xs font-bold text-[#14121E] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showDeliverables}
                onChange={(e) => setShowDeliverables(e.target.checked)}
                className="accent-[#0D9488]"
              />
              <span>Project Deadlines</span>
            </label>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#58546B]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search events, posts, clients..."
              aria-label="Search calendar"
              className="studio-input !pl-9 !py-1.5 text-xs"
            />
          </div>
        </div>
      </section>

      {/* VIEW 1: MONTH GRID (Google Calendar Matrix + Selected Day Panel) */}
      {viewMode === 'month' && (
        <div className="space-y-4">
          <section className="studio-card overflow-hidden">
            {/* Weekday Header */}
            <div className="grid grid-cols-7 border-b-2 border-[#14121E] bg-[#14121E] text-white">
              {WEEKDAYS_SHORT.map((day) => (
                <div
                  key={day}
                  className="py-2 text-center font-display text-[11px] sm:text-xs font-extrabold uppercase tracking-wider"
                >
                  {day}
                </div>
              ))}
            </div>

            {/* 35 / 42 Day Matrix */}
            <div className="grid grid-cols-7 divide-x divide-y divide-[#14121E]/15 bg-white">
              {monthCells.map((cell) => {
                const dayEvents = eventsByDate.get(cell.iso) ?? [];
                const dayTasks = tasksByDate.get(cell.iso) ?? [];
                const dayLeaves = leavesByDate.get(cell.iso) ?? [];
                const totalCount = dayEvents.length + dayTasks.length + dayLeaves.length;
                const isSelected = cell.iso === selectedIso;

                return (
                  <div
                    key={cell.iso}
                    onClick={() => setSelectedIso(cell.iso)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedIso(cell.iso);
                      }
                    }}
                    className={`group min-h-[66px] sm:min-h-[112px] p-1.5 sm:p-2 transition cursor-pointer flex flex-col ${
                      isSelected
                        ? 'bg-[#FFFBE6] ring-2 ring-inset ring-[#14121E]'
                        : cell.inCurrentMonth
                          ? 'bg-white hover:bg-[#FAF8FF]'
                          : 'bg-[#F8F7FA] text-[#8E8A9F]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs font-extrabold ${
                          cell.isToday
                            ? 'bg-[#7C3AED] text-white border border-[#14121E]'
                            : isSelected
                              ? 'bg-[#14121E] text-[#D7FF40]'
                              : cell.inCurrentMonth
                                ? 'text-[#14121E]'
                                : 'text-[#9B97AC]'
                        }`}
                      >
                        {cell.dayOfMonth}
                      </span>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedIso(cell.iso);
                          openCreateModal(cell.iso, categoryFilter === 'all' ? 'post' : categoryFilter);
                        }}
                        aria-label={`Add item on ${cell.iso}`}
                        title={`Add event, post, or work on ${cell.iso}`}
                        className="hidden sm:inline-flex h-5 w-5 items-center justify-center rounded-md border border-[#14121E] bg-[var(--studio-pop)] text-[#14121E] opacity-0 group-hover:opacity-100 focus:opacity-100 transition"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>

                    {/* Mobile compact colored dots (< md) */}
                    <div className="mt-1.5 flex flex-wrap items-center gap-1 md:hidden">
                      {dayEvents.slice(0, 4).map((ev) => (
                        <span
                          key={ev.id}
                          className={`h-2 w-2 rounded-full ${CATEGORY_META[ev.category].dotClass} ${
                            ev.status === 'completed' ? 'opacity-35' : ''
                          }`}
                        />
                      ))}
                      {dayTasks.length > 0 && (
                        <span className="h-2 w-2 rounded-full bg-[#0D9488]" />
                      )}
                      {totalCount > 4 && (
                        <span className="text-[9px] font-mono font-bold text-[#58546B]">
                          +{totalCount - 4}
                        </span>
                      )}
                    </div>

                    {/* Desktop Google-Calendar chips (md+) */}
                    <div className="mt-1 hidden md:flex flex-col gap-1 overflow-hidden">
                      {dayEvents.slice(0, 3).map((ev) => {
                        const meta = CATEGORY_META[ev.category];
                        const overdue = isCalendarEventOverdue(ev, todayIso, nowTime);
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(ev);
                            }}
                            className={`w-full truncate rounded-md border px-1.5 py-0.5 text-left text-[11px] font-bold transition hover:brightness-95 ${
                              meta.chipClass
                            } ${ev.status === 'completed' ? 'line-through opacity-55' : ''}`}
                          >
                            {overdue && (
                              <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-[#E11D48] align-middle" />
                            )}
                            {ev.startTime ? `${ev.startTime} ` : ''}
                            {ev.title}
                          </button>
                        );
                      })}
                      {dayEvents.length < 3 &&
                        dayTasks.slice(0, 3 - dayEvents.length).map((t) => (
                          <div
                            key={t.id}
                            className="w-full truncate rounded-md border border-[#5EEAD4] bg-[#F0FDFA] px-1.5 py-0.5 text-[11px] font-bold text-[#0F766E]"
                          >
                            Due: {t.title}
                          </div>
                        ))}
                      {totalCount > 3 && (
                        <span className="px-1 text-[10px] font-extrabold text-[#58546B]">
                          +{totalCount - 3} more
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Selected Day Schedule Panel (Essential for Mobile + Quick Desktop Detail) */}
          <section className="studio-card p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-extrabold text-[#14121E]">
                  Schedule for {formatHumanDate(selectedIso)}
                  {selectedIso === todayIso && (
                    <span className="ml-2 rounded-md border border-[#14121E] bg-[var(--studio-pop)] px-2 py-0.5 text-[10px] uppercase">
                      Today
                    </span>
                  )}
                </h3>
                <p className="text-xs text-[#58546B]">
                  {selectedDayEvents.length} calendar item{selectedDayEvents.length === 1 ? '' : 's'}
                  {selectedDayTasks.length > 0 ? ` · ${selectedDayTasks.length} project deadline(s)` : ''}
                  {selectedDayLeaves.length > 0 ? ` · ${selectedDayLeaves.length} team leave(s)` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openCreateModal(selectedIso, categoryFilter === 'all' ? 'post' : categoryFilter)}
                className="studio-btn-primary px-3 py-1.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add on {selectedIso}</span>
              </button>
            </div>

            {selectedDayEvents.length === 0 &&
            selectedDayTasks.length === 0 &&
            selectedDayLeaves.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[var(--studio-canvas)] p-6 text-center space-y-3">
                <p className="text-xs font-semibold text-[#58546B]">
                  Nothing scheduled for {formatHumanDate(selectedIso)} yet.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => openCreateModal(selectedIso, 'event')}
                    className="studio-btn-outline px-3 py-1.5 text-xs"
                  >
                    + Mark Event
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateModal(selectedIso, 'post')}
                    className="studio-btn-pop px-3 py-1.5 text-xs"
                  >
                    + Schedule Social Post
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateModal(selectedIso, 'work')}
                    className="studio-btn-outline px-3 py-1.5 text-xs"
                  >
                    + Add Work Detail
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {selectedDayEvents.map(renderEventRow)}

                {selectedDayTasks.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-xl border-2 border-[#14121E] bg-[#F0FDFA] p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="rounded-md border border-[#14121E] bg-[#0D9488] px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-white">
                        Deliverable
                      </span>
                      <div className="min-w-0">
                        <div className="font-display text-xs sm:text-sm font-extrabold text-[#14121E] truncate">
                          {t.title}
                        </div>
                        <div className="text-[11px] text-[#58546B]">
                          {t.clientName} · {t.assignee} · Stage: {t.status.replace('_', ' ')}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}

                {selectedDayLeaves.map((lv) => (
                  <div
                    key={lv.id}
                    className="rounded-xl border-2 border-[#14121E] bg-[#ECFDF5] p-3 flex items-center gap-2.5"
                  >
                    <span className="rounded-md border border-[#14121E] bg-[#10B981] px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#14121E]">
                      Team Leave
                    </span>
                    <div className="text-xs font-bold text-[#14121E]">
                      {lv.memberName} — {lv.leaveType} ({lv.days}d · {lv.status})
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* VIEW 2: WEEK SCHEDULE VIEW */}
      {viewMode === 'week' && (
        <section className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {weekDays.map((day, idx) => {
            const dayEvents = eventsByDate.get(day.iso) ?? [];
            const dayTasks = tasksByDate.get(day.iso) ?? [];
            return (
              <div
                key={day.iso}
                className={`studio-card overflow-hidden flex flex-col ${
                  day.isToday ? 'ring-2 ring-[#7C3AED]' : ''
                }`}
              >
                <div
                  className={`px-3 py-2.5 border-b-2 border-[#14121E] flex items-center justify-between ${
                    day.isToday ? 'bg-[#7C3AED] text-white' : 'bg-[#14121E] text-white'
                  }`}
                >
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-80">
                      {WEEKDAYS_SHORT[idx]}
                    </div>
                    <div className="font-mono text-base font-extrabold">{day.dayOfMonth}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateModal(day.iso, categoryFilter === 'all' ? 'post' : categoryFilter)}
                    aria-label={`Add on ${day.iso}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/30 bg-white/15 text-white hover:bg-[#D7FF40] hover:text-[#14121E] transition"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="p-2.5 space-y-2 flex-1 bg-white min-h-[160px]">
                  {dayEvents.length === 0 && dayTasks.length === 0 ? (
                    <div className="text-[11px] text-[#8E8A9F] text-center py-6">Open day</div>
                  ) : (
                    <>
                      {dayEvents.map((ev) => {
                        const meta = CATEGORY_META[ev.category];
                        const overdue = isCalendarEventOverdue(ev, todayIso, nowTime);
                        return (
                          <div
                            key={ev.id}
                            className={`rounded-lg border-2 p-2 text-xs space-y-1 transition ${
                              meta.chipClass
                            } ${ev.status === 'completed' ? 'opacity-60' : ''}`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono text-[10px] font-extrabold">
                                {formatTimeRange(ev.startTime, ev.endTime)}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleToggleCompleted(ev)}
                                aria-label={`Toggle complete ${ev.title}`}
                                className="hover:scale-110 transition"
                              >
                                {ev.status === 'completed' ? (
                                  <Check className="h-3.5 w-3.5 text-[#0D9488]" />
                                ) : (
                                  <Circle className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => openEditModal(ev)}
                              className={`block w-full text-left font-display font-extrabold leading-snug hover:underline ${
                                ev.status === 'completed' ? 'line-through' : ''
                              }`}
                            >
                              {ev.title}
                            </button>
                            <div className="flex flex-wrap items-center gap-1 text-[10px] font-bold">
                              {ev.platform && <span>{ev.platform}</span>}
                              {ev.clientName && <span>· {ev.clientName}</span>}
                              {overdue && (
                                <span className="rounded bg-[#E11D48] px-1 text-white">LATE</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {dayTasks.map((t) => (
                        <div
                          key={t.id}
                          className="rounded-lg border border-[#5EEAD4] bg-[#F0FDFA] p-2 text-[11px] font-bold text-[#0F766E]"
                        >
                          <div className="text-[9px] uppercase font-extrabold">Deliverable Due</div>
                          <div className="truncate">{t.title}</div>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* VIEW 3: AGENDA & ON-TIME QUEUE VIEW */}
      {viewMode === 'agenda' && (
        <div className="space-y-4">
          {agendaBuckets.overdue.length > 0 && (
            <section className="studio-card overflow-hidden">
              <div className="bg-[#E11D48] text-white px-4 py-2.5 border-b-2 border-[#14121E] flex items-center justify-between">
                <div className="flex items-center gap-2 font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider">
                  <AlertTriangle className="h-4 w-4" />
                  Overdue / Needs Action ({agendaBuckets.overdue.length})
                </div>
              </div>
              <div className="p-3.5 sm:p-4 space-y-2.5 bg-[#FFF5F5]">
                {agendaBuckets.overdue.map(renderEventRow)}
              </div>
            </section>
          )}

          <section className="studio-card overflow-hidden">
            <div className="bg-[#14121E] text-white px-4 py-2.5 border-b-2 border-[#14121E] flex items-center justify-between">
              <span className="font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#D7FF40]">
                Today — {formatHumanDate(todayIso)} ({agendaBuckets.today.length})
              </span>
              <button
                type="button"
                onClick={() => openCreateModal(todayIso, 'post')}
                className="rounded-lg bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E]"
              >
                + Add Today
              </button>
            </div>
            <div className="p-3.5 sm:p-4 space-y-2.5 bg-white">
              {agendaBuckets.today.length === 0 ? (
                <p className="text-xs text-[#58546B] py-3 text-center">
                  No remaining events, posts, or work items due today.
                </p>
              ) : (
                agendaBuckets.today.map(renderEventRow)
              )}
            </div>
          </section>

          <section className="studio-card overflow-hidden">
            <div className="bg-[var(--studio-canvas)] px-4 py-2.5 border-b-2 border-[#14121E] flex items-center justify-between">
              <span className="font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#14121E]">
                Upcoming Schedule ({agendaBuckets.upcoming.length})
              </span>
            </div>
            <div className="p-3.5 sm:p-4 space-y-2.5 bg-white">
              {agendaBuckets.upcoming.length === 0 ? (
                <p className="text-xs text-[#58546B] py-3 text-center">
                  No upcoming items scheduled yet. Click &ldquo;+ Social Post&rdquo;, &ldquo;+ Event&rdquo;, or &ldquo;+ Work Detail&rdquo; to plan ahead.
                </p>
              ) : (
                agendaBuckets.upcoming.map(renderEventRow)
              )}
            </div>
          </section>

          {agendaBuckets.completed.length > 0 && (
            <section className="studio-card overflow-hidden">
              <div className="bg-[#ECFDF5] px-4 py-2.5 border-b-2 border-[#14121E] flex items-center justify-between">
                <span className="font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#065F46]">
                  Completed On-Time Log ({agendaBuckets.completed.length})
                </span>
              </div>
              <div className="p-3.5 sm:p-4 space-y-2.5 bg-white">
                {agendaBuckets.completed.map(renderEventRow)}
              </div>
            </section>
          )}
        </div>
      )}

      {/* CREATE / EDIT MODAL (Portal above sticky headers & mobile bottom bar) */}
      {modalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-3 sm:p-4 backdrop-blur-xs"
            onClick={() => setModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="calendar-modal-title"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border-2 border-[#14121E] bg-white shadow-[8px_8px_0_#14121E]"
            >
              <div className="sticky top-0 z-10 flex items-center justify-between bg-[#14121E] px-5 py-3.5 text-white border-b-2 border-[#14121E]">
                <h2 id="calendar-modal-title" className="font-display text-base font-extrabold">
                  {draft.id ? 'Edit Calendar Item' : 'Schedule Event, Post or Work Detail'}
                </h2>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close modal"
                  className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={(e) => void handleSaveDraft(e)} className="p-5 space-y-4">
                {formError && (
                  <div
                    role="alert"
                    className="rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] px-3.5 py-2.5 text-xs font-bold text-[#9F1239]"
                  >
                    {formError}
                  </div>
                )}

                {/* Category Selector */}
                <div>
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1.5">
                    Entry Type
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['event', 'post', 'work'] as CalendarEventCategory[]).map((cat) => {
                      const meta = CATEGORY_META[cat];
                      const Icon = meta.icon;
                      const active = draft.category === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              category: cat,
                              platform:
                                cat === 'post' ? prev.platform || 'Instagram' : '',
                            }))
                          }
                          className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-xl border-2 border-[#14121E] px-2.5 py-2.5 text-xs font-extrabold transition ${
                            active
                              ? 'bg-[#14121E] text-[#D7FF40] shadow-[2px_2px_0_#7C3AED]'
                              : 'bg-white text-[#14121E] hover:bg-[var(--studio-soft)]'
                          }`}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="text-center leading-tight">{meta.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Title */}
                <div>
                  <label
                    htmlFor="cal-title"
                    className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
                  >
                    Title *
                  </label>
                  <input
                    id="cal-title"
                    type="text"
                    required
                    maxLength={160}
                    value={draft.title}
                    onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                    placeholder={CATEGORY_META[draft.category].titlePlaceholder}
                    className="studio-input"
                  />
                </div>

                {/* Date & Time Row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="cal-date"
                      className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
                    >
                      Date *
                    </label>
                    <input
                      id="cal-date"
                      type="date"
                      required
                      value={draft.date}
                      onChange={(e) => setDraft((p) => ({ ...p, date: e.target.value }))}
                      className="studio-input"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="cal-start"
                      className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
                    >
                      Start Time
                    </label>
                    <input
                      id="cal-start"
                      type="time"
                      value={draft.startTime}
                      onChange={(e) => setDraft((p) => ({ ...p, startTime: e.target.value }))}
                      className="studio-input"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="cal-end"
                      className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
                    >
                      End Time
                    </label>
                    <input
                      id="cal-end"
                      type="time"
                      value={draft.endTime}
                      onChange={(e) => setDraft((p) => ({ ...p, endTime: e.target.value }))}
                      className="studio-input"
                    />
                  </div>
                </div>

                {/* Platform (highlighted for Social Posts) + Client */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {draft.category === 'post' && (
                    <div>
                      <label
                        htmlFor="cal-platform"
                        className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
                      >
                        Social Platform
                      </label>
                      <select
                        id="cal-platform"
                        value={draft.platform}
                        onChange={(e) => setDraft((p) => ({ ...p, platform: e.target.value }))}
                        className="studio-input"
                      >
                        {CALENDAR_PLATFORMS.map((pl) => (
                          <option key={pl} value={pl}>
                            {pl}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className={draft.category === 'post' ? '' : 'sm:col-span-2'}>
                    <label
                      htmlFor="cal-client"
                      className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
                    >
                      Client / Brand (Optional)
                    </label>
                    <select
                      id="cal-client"
                      value={draft.clientId}
                      onChange={(e) => setDraft((p) => ({ ...p, clientId: e.target.value }))}
                      className="studio-input"
                    >
                      <option value="">Internal / {agencyName}</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Assignee, Priority, Status */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="cal-assignee"
                      className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
                    >
                      Assigned To
                    </label>
                    <input
                      id="cal-assignee"
                      type="text"
                      list="cal-team-list"
                      maxLength={100}
                      value={draft.assignee}
                      onChange={(e) => setDraft((p) => ({ ...p, assignee: e.target.value }))}
                      placeholder="Team member"
                      className="studio-input"
                    />
                    <datalist id="cal-team-list">
                      {teamMembers.map((m) => (
                        <option key={m.id} value={m.name} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label
                      htmlFor="cal-priority"
                      className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
                    >
                      Priority
                    </label>
                    <select
                      id="cal-priority"
                      value={draft.priority}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, priority: e.target.value as TaskPriority }))
                      }
                      className="studio-input"
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="cal-status"
                      className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
                    >
                      Status
                    </label>
                    <select
                      id="cal-status"
                      value={draft.status}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          status: e.target.value as CalendarEventStatus,
                        }))
                      }
                      className="studio-input"
                    >
                      <option value="scheduled">Scheduled</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                      <option value="missed">Missed / Reschedule</option>
                    </select>
                  </div>
                </div>

                {/* Location / Link */}
                <div>
                  <label
                    htmlFor="cal-location"
                    className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
                  >
                    {draft.category === 'post'
                      ? 'Draft / Drive / Post Link (Optional)'
                      : 'Meeting Link / Location (Optional)'}
                  </label>
                  <input
                    id="cal-location"
                    type="text"
                    maxLength={240}
                    value={draft.location}
                    onChange={(e) => setDraft((p) => ({ ...p, location: e.target.value }))}
                    placeholder={
                      draft.category === 'post'
                        ? 'e.g., Google Drive folder or Figma link'
                        : 'e.g., Google Meet link or Studio Room'
                    }
                    className="studio-input"
                  />
                </div>

                {/* Work Details / Caption Notes */}
                <div>
                  <label
                    htmlFor="cal-notes"
                    className="block text-[11px] font-extrabold uppercase tracking-wider text-[#58546B] mb-1"
                  >
                    {draft.category === 'post'
                      ? 'Post Caption & Creative Details'
                      : 'Work Details & Notes'}
                  </label>
                  <textarea
                    id="cal-notes"
                    rows={3}
                    maxLength={1000}
                    value={draft.notes}
                    onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
                    placeholder={CATEGORY_META[draft.category].notesPlaceholder}
                    className="studio-input"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#14121E]/15">
                  {draft.id ? (
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = draft.id!;
                        const targetTitle = draft.title;
                        setModalOpen(false);
                        void onDeleteEvent(targetId);
                        onNotify(`Deleted "${targetTitle}" from calendar.`);
                      }}
                      className="rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] px-3 py-2 text-xs font-extrabold text-[#9F1239] hover:brightness-95 transition"
                    >
                      Delete Item
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="studio-btn-outline px-4 py-2 text-xs"
                    >
                      Cancel
                    </button>
                    <button type="submit" className="studio-btn-primary px-5 py-2 text-xs">
                      {draft.id ? 'Save Changes' : 'Add to Calendar'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
