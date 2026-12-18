import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Briefcase,
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  KanbanSquare,
  Lightbulb,
  Mail,
  MapPin,
  MessageSquare,
  Navigation,
  PhoneCall,
  Search,
  Table2,
  Trophy,
  UserCheck,
  X,
} from 'lucide-react';
import { AttendancePanel } from './AttendancePanel';
import type {
  AttendanceLog,
  CalendarEvent,
  ClientVisitStatus,
  DeliverableTask,
  EmployeeProfile,
  FollowUpReminder,
  LeadContact,
  LeadContactStatus,
  NavSection,
  TaskStatus,
  TimeEntry,
} from '../types/erp';
import { CLIENT_VISIT_STATUSES, LEAD_CONTACT_STATUSES, TASK_STATUSES } from '../types/erp';
import { isSafeHttpUrl } from '../utils/erpCalculations';
import { buildSafeTelHref } from '../utils/leadSheetUtils';
import {
  buildEmployeeWorkingDataset,
  EMPLOYEE_REQUIRED_LEAD_FIELDS,
  EMPLOYEE_REQUIRED_TASK_FIELDS,
} from '../utils/workspaceTabs';

type EmployeeFieldTab = 'leads' | 'attendance' | 'reminders' | 'tasks' | 'schedule';

interface EmployeeWorkFieldsViewProps {
  viewerName: string;
  viewerEmail?: string | null;
  leadContacts: LeadContact[];
  followUpReminders: FollowUpReminder[];
  tasks: DeliverableTask[];
  calendarEvents: CalendarEvent[];
  timeEntries: TimeEntry[];
  attendanceLogs?: AttendanceLog[];
  employeeProfiles: EmployeeProfile[];
  allowedSections?: Set<NavSection>;
  onUpdateLeadStatus: (id: string, status: LeadContactStatus) => Promise<void> | void;
  onUpdateTaskStatus: (id: string, status: TaskStatus) => Promise<void> | void;
  onCompleteReminder: (id: string) => Promise<void> | void;
  onUpdateReminderVisitStatus?: (
    id: string,
    visitStatus: ClientVisitStatus,
  ) => Promise<void> | void;
  onClockIn?: (notes: string) => void | Promise<void>;
  onClockOut?: (logId: string, notes: string) => void | Promise<void>;
  onLogCallClick?: (targetName: string) => void;
  onOpenApp: (section: NavSection) => void;
  onOpenCrmTab?: (subTab: 'pipeline' | 'clients' | 'sheet' | 'reminders') => void;
}

const LEAD_STATUS_BADGE: Record<LeadContactStatus, string> = {
  new: 'bg-white text-[#14121E]',
  contacted: 'bg-[#E0F2FE] text-[#0369A1]',
  follow_up: 'bg-[#FEF08A] text-[#854D0E]',
  qualified: 'bg-[#EDE9FE] text-[#6D28D9]',
  converted: 'bg-[#CCFBF1] text-[#0F766E]',
  not_interested: 'bg-slate-200 text-slate-600',
};

export const EmployeeWorkFieldsView: React.FC<EmployeeWorkFieldsViewProps> = ({
  viewerName,
  viewerEmail,
  leadContacts,
  followUpReminders,
  tasks,
  calendarEvents,
  timeEntries,
  attendanceLogs = [],
  employeeProfiles,
  allowedSections,
  onUpdateLeadStatus,
  onUpdateTaskStatus,
  onCompleteReminder,
  onUpdateReminderVisitStatus,
  onClockIn,
  onClockOut,
  onLogCallClick,
  onOpenApp,
  onOpenCrmTab,
}) => {
  const [activeFieldTab, setActiveFieldTab] = useState<EmployeeFieldTab>('leads');
  const [onlyMine, setOnlyMine] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const work = useMemo(
    () =>
      buildEmployeeWorkingDataset({
        leadContacts,
        followUpReminders,
        tasks,
        calendarEvents,
        timeEntries,
        employeeProfiles,
        viewerName,
        viewerEmail,
        onlyMine,
        query: searchQuery,
      }),
    [
      leadContacts,
      followUpReminders,
      tasks,
      calendarEvents,
      timeEntries,
      employeeProfiles,
      viewerName,
      viewerEmail,
      onlyMine,
      searchQuery,
    ],
  );

  const canSee = (sec: NavSection) => !allowedSections || allowedSections.has(sec);

  const subTabs: { id: EmployeeFieldTab; label: string; count: number }[] = [
    { id: 'leads', label: 'Lead Sheet', count: work.leads.length },
    { id: 'attendance', label: 'Attendance (In/Out)', count: attendanceLogs.length },
    { id: 'reminders', label: 'Call Reminders', count: work.reminders.length },
    { id: 'tasks', label: 'Deliverables', count: work.tasks.length },
    { id: 'schedule', label: 'Calendar & Time', count: work.schedule.length },
  ];

  return (
    <section
      id="home-employee-workspace"
      aria-label="Employee required working fields"
      className="studio-card overflow-hidden bg-white scroll-mt-16"
    >
      {/* Employee Workspace Header */}
      <div className="bg-[#14121E] text-white p-4 sm:p-5 border-b-2 border-[#14121E] space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-[#D7FF40] bg-[#221E33] text-[#D7FF40] shrink-0">
              <UserCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#D7FF40]">
                Employee Profile
                {work.matchedProfile?.designation
                  ? ` · ${work.matchedProfile.designation}`
                  : ''}
              </div>
              <h2 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-white truncate">
                {work.matchedProfile?.fullName || viewerName} — Lead Sheet, Discussions, Attendance &amp; Calendar
              </h2>
              <p className="text-xs text-white/75 mt-0.5">
                Quick access to your Lead Sheet, Discussions, Attendance (Time In / Time Out), Calendar &amp; live Important Notes. Financial margins &amp; Admin controls stay hidden.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canSee('crm') && (
              <button
                type="button"
                onClick={() => (onOpenCrmTab ? onOpenCrmTab('sheet') : onOpenApp('crm'))}
                className="studio-btn-pop px-3 py-2 text-xs whitespace-nowrap"
              >
                <Table2 className="h-3.5 w-3.5" />
                Lead Sheet
              </button>
            )}
            {canSee('discuss') && (
              <button
                type="button"
                onClick={() => onOpenApp('discuss')}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-white/30 bg-white/10 px-3 py-2 text-xs font-extrabold text-white hover:bg-white/20 transition whitespace-nowrap"
              >
                <MessageSquare className="h-3.5 w-3.5 text-[#D7FF40]" />
                Discussions
              </button>
            )}
            {canSee('calendar') && (
              <button
                type="button"
                onClick={() => onOpenApp('calendar')}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-white/30 bg-white/10 px-3 py-2 text-xs font-extrabold text-white hover:bg-white/20 transition whitespace-nowrap"
              >
                <CalendarDays className="h-3.5 w-3.5 text-[#6EE7B7]" />
                Calendar
              </button>
            )}
            {canSee('hr') && (
              <button
                type="button"
                onClick={() => onOpenApp('hr')}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-white/30 bg-white/10 px-3 py-2 text-xs font-extrabold text-white hover:bg-white/20 transition whitespace-nowrap"
              >
                <Trophy className="h-3.5 w-3.5 text-[#D7FF40]" />
                My Profile
              </button>
            )}
          </div>
        </div>

        {/* 4 Summary Focus Counters */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => setActiveFieldTab('leads')}
            className="rounded-xl border border-white/20 bg-white/10 px-3 py-2.5 text-left hover:bg-white/15 transition"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/70">
              Active Leads
            </div>
            <div className="font-mono text-xl font-extrabold text-[#D7FF40] tabular-nums mt-0.5">
              {work.allActiveLeadsCount}
            </div>
            <div className="text-[11px] text-white/75 truncate">
              Phone, Pitch, Area &amp; Status
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveFieldTab('reminders')}
            className="rounded-xl border border-white/20 bg-white/10 px-3 py-2.5 text-left hover:bg-white/15 transition"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/70">
              Callbacks Due
            </div>
            <div className="font-mono text-xl font-extrabold text-white tabular-nums mt-0.5">
              {work.dueRemindersCount}
            </div>
            <div className="text-[11px] text-white/75 truncate">
              Remarks, Next Action &amp; Time
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveFieldTab('tasks')}
            className="rounded-xl border border-white/20 bg-white/10 px-3 py-2.5 text-left hover:bg-white/15 transition"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/70">
              Open Deliverables
            </div>
            <div className="font-mono text-xl font-extrabold text-white tabular-nums mt-0.5">
              {work.openTasksCount}
            </div>
            <div className="text-[11px] text-white/75 truncate">
              Client, Due Date &amp; Stage
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveFieldTab('schedule')}
            className="rounded-xl border border-white/20 bg-white/10 px-3 py-2.5 text-left hover:bg-white/15 transition"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/70">
              Logged Hours
            </div>
            <div className="font-mono text-xl font-extrabold text-[#6EE7B7] tabular-nums mt-0.5">
              {work.myHoursTotal}h
            </div>
            <div className="text-[11px] text-white/75 truncate">
              {work.upcomingScheduleCount} scheduled events
            </div>
          </button>
        </div>
      </div>

      {/* Sub-Tabs, Scope Toggle & Search */}
      <div className="px-3.5 py-3 sm:px-5 bg-[#F5F2EB] border-b-2 border-[#14121E] flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Employee required working field sections"
          className="flex flex-nowrap items-center gap-1 rounded-xl border-2 border-[#14121E] bg-white p-1 overflow-x-auto no-scrollbar"
        >
          {subTabs.map((tab) => {
            const active = activeFieldTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveFieldTab(tab.id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'text-[#14121E] hover:bg-[#F5F2EB]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-85">
                  ({tab.count})
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="inline-flex rounded-xl border-2 border-[#14121E] bg-white p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setOnlyMine(false)}
              className={`rounded-lg px-2.5 py-1 text-xs font-extrabold transition whitespace-nowrap ${
                !onlyMine ? 'bg-[#14121E] text-[#D7FF40]' : 'text-[#14121E]'
              }`}
            >
              All Team Queue
            </button>
            <button
              type="button"
              onClick={() => setOnlyMine(true)}
              className={`rounded-lg px-2.5 py-1 text-xs font-extrabold transition whitespace-nowrap ${
                onlyMine ? 'bg-[#14121E] text-[#D7FF40]' : 'text-[#14121E]'
              }`}
            >
              Assigned to Me
            </button>
          </div>

          <div className="relative sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#58546B]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search required fields..."
              aria-label="Search employee working fields"
              className="studio-input !pl-8 !pr-8 !py-1.5 text-xs bg-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#58546B] hover:text-[#14121E]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="p-3.5 sm:p-5 space-y-4">
        {activeFieldTab === 'leads' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-[#58546B] font-medium">
                Required calling &amp; outreach fields:{' '}
                <strong className="text-[#14121E]">
                  {EMPLOYEE_REQUIRED_LEAD_FIELDS.join(' · ')}
                </strong>
              </div>
              {canSee('crm') && (
                <button
                  type="button"
                  onClick={() => (onOpenCrmTab ? onOpenCrmTab('sheet') : onOpenApp('crm'))}
                  className="inline-flex items-center gap-1 font-extrabold text-[#6D28D9] hover:underline whitespace-nowrap"
                >
                  Open Full Lead Datasheet
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {work.leads.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF8F2] p-6 text-center space-y-2">
                <Briefcase className="h-6 w-6 text-[#7C3AED] mx-auto" />
                <p className="font-display text-sm font-extrabold text-[#14121E]">
                  No active leads match this filter
                </p>
                <p className="text-xs text-[#58546B]">
                  {onlyMine
                    ? 'Switch to "All Team Queue" or add leads assigned to your name in the Lead Datasheet.'
                    : 'Upload a PDF or add leads in the Lead Datasheet to see all calling & pitch fields here.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {work.leads.slice(0, 12).map((lead) => {
                  const telHref = buildSafeTelHref(lead.phone);
                  return (
                    <article
                      key={lead.id}
                      className="rounded-xl border-2 border-[#14121E] bg-[#FFFDF8] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-display text-sm font-extrabold text-[#14121E] truncate">
                            {lead.businessName}
                          </h3>
                          <div className="text-[11px] font-semibold text-[#58546B] truncate">
                            {lead.contactPerson || 'Owner / Decision Maker'}
                            {lead.category ? ` · ${lead.category}` : ''}
                            {lead.generatedBy ? ` · Rep: ${lead.generatedBy}` : ''}
                          </div>
                        </div>
                        <select
                          aria-label={`Update status for ${lead.businessName}`}
                          value={lead.status}
                          onChange={(e) =>
                            void onUpdateLeadStatus(lead.id, e.target.value as LeadContactStatus)
                          }
                          className={`rounded-lg border-2 border-[#14121E] px-2 py-1 text-[11px] font-extrabold shrink-0 ${LEAD_STATUS_BADGE[lead.status]}`}
                        >
                          {LEAD_CONTACT_STATUSES.map((st) => (
                            <option key={st.value} value={st.value}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border border-[#14121E]/15 bg-white p-2.5 text-xs">
                        <div>
                          <span className="block text-[10px] font-extrabold uppercase text-[#58546B]">
                            Phone
                          </span>
                          {lead.phone ? (
                            <div className="flex items-center justify-between gap-1.5 mt-0.5">
                              <span className="font-mono font-bold text-[#14121E] tabular-nums truncate">
                                {lead.phone}
                              </span>
                              {telHref && (
                                <a
                                  href={telHref}
                                  onClick={() => onLogCallClick?.(lead.businessName)}
                                  className="inline-flex items-center gap-1 rounded border border-[#14121E] bg-[#16A34A] px-2 py-0.5 text-[10px] font-extrabold text-white shrink-0"
                                >
                                  <PhoneCall className="h-2.5 w-2.5" />
                                  Call
                                </a>
                              )}
                            </div>
                          ) : (
                            <span className="text-[#58546B]">—</span>
                          )}
                        </div>

                        <div>
                          <span className="block text-[10px] font-extrabold uppercase text-[#58546B]">
                            Email
                          </span>
                          <span className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-[#14121E] truncate max-w-full">
                            <Mail className="h-3 w-3 text-[#58546B] shrink-0" />
                            {lead.email || '—'}
                          </span>
                        </div>

                        <div>
                          <span className="block text-[10px] font-extrabold uppercase text-[#58546B]">
                            Area / Location
                          </span>
                          <span className="mt-0.5 inline-flex items-center gap-1 font-semibold text-[#14121E] truncate max-w-full">
                            <MapPin className="h-3 w-3 text-[#FF5C35] shrink-0" />
                            {lead.area || '—'}
                          </span>
                        </div>

                        <div>
                          <span className="block text-[10px] font-extrabold uppercase text-[#58546B]">
                            Follow-Up Date
                          </span>
                          <span className="mt-0.5 font-mono font-bold text-[#14121E] tabular-nums">
                            {lead.followUpDate || 'Not set'}
                          </span>
                        </div>
                      </div>

                      {(lead.pitchAngle || lead.companyAbout || lead.notes) && (
                        <div className="space-y-1 text-xs">
                          {lead.pitchAngle && (
                            <div className="rounded-lg border border-[#7C3AED]/25 bg-[#F5F3FF] px-2.5 py-1.5 text-[#14121E]">
                              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-[#6D28D9] mr-1.5">
                                <Lightbulb className="h-3 w-3" />
                                Pitch:
                              </span>
                              <span className="font-medium">{lead.pitchAngle}</span>
                            </div>
                          )}
                          {(lead.companyAbout || lead.notes) && (
                            <p className="text-[11px] text-[#58546B] line-clamp-2">
                              {lead.companyAbout || lead.notes}
                            </p>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeFieldTab === 'reminders' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-[#58546B] font-medium">
                Required callback fields:{' '}
                <strong className="text-[#14121E]">
                  Business Name · Contact · Phone · Date/Time · Client Remarks · Next Action
                </strong>
              </div>
              {canSee('crm') && (
                <button
                  type="button"
                  onClick={() => (onOpenCrmTab ? onOpenCrmTab('reminders') : onOpenApp('crm'))}
                  className="inline-flex items-center gap-1 font-extrabold text-[#6D28D9] hover:underline whitespace-nowrap"
                >
                  Open All Reminders
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {work.reminders.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF8F2] p-6 text-center text-xs font-medium text-[#58546B]">
                No pending call reminders right now.
              </div>
            ) : (
              <div className="space-y-2.5">
                {work.reminders.slice(0, 12).map((rem) => {
                  const telHref = buildSafeTelHref(rem.phone);
                  return (
                    <div
                      key={rem.id}
                      className="rounded-xl border-2 border-[#14121E] bg-[#FFFDF8] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-sm font-extrabold text-[#14121E]">
                            {rem.businessName}
                          </span>
                          <span className="rounded border border-[#14121E] bg-[#FEF08A] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#14121E] tabular-nums">
                            {rem.followUpDate} {rem.followUpTime}
                          </span>
                          {rem.priority === 'urgent' && (
                            <span className="rounded border border-[#14121E] bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-extrabold text-white uppercase">
                              Urgent
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#58546B]">
                          Contact: <strong className="text-[#14121E]">{rem.contactName || '—'}</strong> ·{' '}
                          Phone: <span className="font-mono font-bold text-[#14121E]">{rem.phone || '—'}</span> ·{' '}
                          Rep: <strong className="text-[#14121E]">{rem.assignedTo || 'Team'}</strong>
                        </div>
                        {rem.clientRemarks && (
                          <div className="text-xs text-[#14121E]">
                            <span className="font-bold text-[#6D28D9]">Client Remarks:</span>{' '}
                            {rem.clientRemarks}
                          </div>
                        )}
                        {rem.nextAction && (
                          <div className="text-xs text-[#322E44]">
                            <span className="font-bold">Next Action:</span> {rem.nextAction}
                          </div>
                        )}
                        {onUpdateReminderVisitStatus && (
                          <div className="pt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#58546B] mr-0.5">
                              Client Visit:
                            </span>
                            {CLIENT_VISIT_STATUSES.map((vs) => {
                              const active = rem.visitStatus === vs.value;
                              const nextStatus: ClientVisitStatus = active ? 'none' : vs.value;
                              const Icon =
                                vs.value === 'going_to_visit'
                                  ? Navigation
                                  : vs.value === 'on_visit'
                                    ? MapPin
                                    : CheckCheck;
                              const activeCls =
                                vs.value === 'going_to_visit'
                                  ? 'border-[#14121E] bg-[#DBEAFE] text-[#1D4ED8]'
                                  : vs.value === 'on_visit'
                                    ? 'border-[#14121E] bg-[#FEF08A] text-[#92400E]'
                                    : 'border-[#14121E] bg-[#DCFCE7] text-[#166534]';
                              return (
                                <button
                                  key={vs.value}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() =>
                                    void onUpdateReminderVisitStatus(rem.id, nextStatus)
                                  }
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-extrabold transition ${
                                    active
                                      ? activeCls
                                      : 'border-[#14121E]/25 bg-white text-[#14121E] hover:border-[#14121E]'
                                  }`}
                                >
                                  <Icon className="w-3 h-3" />
                                  {vs.label}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {telHref && (
                          <a
                            href={telHref}
                            onClick={() => onLogCallClick?.(rem.businessName)}
                            className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#16A34A] px-2.5 py-1.5 text-xs font-extrabold text-white whitespace-nowrap"
                          >
                            <PhoneCall className="h-3.5 w-3.5" />
                            Call
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => void onCompleteReminder(rem.id)}
                          className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-1.5 text-xs font-extrabold text-[#14121E] whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Mark Done
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeFieldTab === 'tasks' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-[#58546B] font-medium">
                Required project fields:{' '}
                <strong className="text-[#14121E]">
                  {EMPLOYEE_REQUIRED_TASK_FIELDS.join(' · ')}
                </strong>
              </div>
              {canSee('deliverables') && (
                <button
                  type="button"
                  onClick={() => onOpenApp('deliverables')}
                  className="inline-flex items-center gap-1 font-extrabold text-[#6D28D9] hover:underline whitespace-nowrap"
                >
                  Open Projects Board
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {work.tasks.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF8F2] p-6 text-center text-xs font-medium text-[#58546B]">
                <KanbanSquare className="h-6 w-6 text-[#0D9488] mx-auto mb-1.5" />
                No open deliverables or tasks matching your filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {work.tasks.slice(0, 12).map((task) => (
                  <article
                    key={task.id}
                    className="rounded-xl border-2 border-[#14121E] bg-[#FFFDF8] p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-display text-sm font-extrabold text-[#14121E] truncate">
                          {task.title}
                        </h3>
                        <div className="text-[11px] font-bold text-[#6D28D9]">
                          {task.clientName || 'Internal'} · {task.deliverableType}
                        </div>
                      </div>
                      <select
                        aria-label={`Update stage for ${task.title}`}
                        value={task.status}
                        onChange={(e) =>
                          void onUpdateTaskStatus(task.id, e.target.value as TaskStatus)
                        }
                        className="rounded-lg border-2 border-[#14121E] bg-white px-2 py-1 text-[11px] font-extrabold text-[#14121E] shrink-0"
                      >
                        {TASK_STATUSES.map((st) => (
                          <option key={st.value} value={st.value}>
                            {st.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#58546B]">
                      <span>
                        Assignee: <strong className="text-[#14121E]">{task.assignee}</strong>
                      </span>
                      <span className="font-mono tabular-nums">
                        Due: <strong className="text-[#14121E]">{task.dueDate || '—'}</strong>
                      </span>
                      <span className="uppercase font-extrabold text-[#14121E]">
                        {task.priority}
                      </span>
                      {task.estimatedHours > 0 && (
                        <span className="font-mono tabular-nums">{task.estimatedHours}h</span>
                      )}
                    </div>

                    {task.notes && (
                      <p className="text-[11px] text-[#322E44] line-clamp-2">{task.notes}</p>
                    )}

                    {task.assetUrl && isSafeHttpUrl(task.assetUrl) && (
                      <a
                        href={task.assetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#0D9488] hover:underline"
                      >
                        Open Working Asset
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {activeFieldTab === 'schedule' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {canSee('time') && (
                <button
                  type="button"
                  onClick={() => onOpenApp('time')}
                  className="rounded-xl border-2 border-[#14121E] bg-[#FFFBF4] p-4 text-left hover:bg-[#D7FF40]/30 transition flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-[11px] font-extrabold uppercase text-[#58546B]">
                      Timesheet Tracker
                    </div>
                    <div className="font-display text-base font-extrabold text-[#14121E]">
                      {work.myHoursTotal} Hours Logged
                    </div>
                    <div className="text-xs text-[#58546B]">
                      Open Timesheets to log daily work hours
                    </div>
                  </div>
                  <Clock className="h-5 w-5 text-[#0284C7] shrink-0" />
                </button>
              )}

              {canSee('calendar') && (
                <button
                  type="button"
                  onClick={() => onOpenApp('calendar')}
                  className="rounded-xl border-2 border-[#14121E] bg-[#FFFBF4] p-4 text-left hover:bg-[#D7FF40]/30 transition flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-[11px] font-extrabold uppercase text-[#58546B]">
                      Work &amp; Post Calendar
                    </div>
                    <div className="font-display text-base font-extrabold text-[#14121E]">
                      {work.upcomingScheduleCount} Active Items
                    </div>
                    <div className="text-xs text-[#58546B]">
                      Open Calendar to manage shoots, posts &amp; meetings
                    </div>
                  </div>
                  <CalendarDays className="h-5 w-5 text-[#FF5C35] shrink-0" />
                </button>
              )}
            </div>

            {work.schedule.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF8F2] p-6 text-center text-xs font-medium text-[#58546B]">
                No upcoming calendar work items matching your filter.
              </div>
            ) : (
              <div className="divide-y divide-[#14121E]/15 rounded-xl border-2 border-[#14121E] bg-white overflow-hidden">
                {work.schedule.slice(0, 10).map((ev) => (
                  <div
                    key={ev.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-display font-extrabold text-[#14121E]">
                        {ev.title}
                      </div>
                      <div className="text-[11px] text-[#58546B]">
                        {ev.clientName || 'Internal'} · {ev.platform || ev.category} · Assignee:{' '}
                        <strong className="text-[#14121E]">{ev.assignee}</strong>
                      </div>
                    </div>
                    <div className="font-mono font-bold text-[#14121E] tabular-nums">
                      {ev.date} {ev.startTime ? `· ${ev.startTime}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeFieldTab === 'attendance' && (
          <div>
            {onClockIn && onClockOut ? (
              <AttendancePanel
                logs={attendanceLogs}
                viewerEmail={viewerEmail || ''}
                viewerName={work.matchedProfile?.fullName || viewerName}
                isOwnerView={false}
                onClockIn={onClockIn}
                onClockOut={onClockOut}
                compact
              />
            ) : (
              <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF8F2] p-6 text-center text-xs font-medium text-[#58546B]">
                Open Timesheets &amp; Attendance to punch Time In / Time Out.
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
