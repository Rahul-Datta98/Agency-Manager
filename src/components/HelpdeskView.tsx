import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  LifeBuoy,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  Client,
  HelpdeskTicket,
  TaskPriority,
  TeamMember,
  TicketCategory,
  TicketStage,
} from '../types/erp';
import { TICKET_CATEGORIES, TICKET_STAGES } from '../types/erp';
import { Modal } from './Modal';
import type { ChatterRecordContext } from './OdooChatterDrawer';

interface HelpdeskViewProps {
  tickets: HelpdeskTicket[];
  clients: Client[];
  teamMembers: TeamMember[];
  onAddTicket: (input: Omit<HelpdeskTicket, 'id' | 'ownerId'>) => void;
  onUpdateTicket?: (
    id: string,
    patch: Partial<Omit<HelpdeskTicket, 'id' | 'ownerId'>>,
  ) => void;
  onUpdateTicketStage: (id: string, stage: TicketStage) => void;
  onDeleteTicket: (id: string) => void;
  onOpenChatter: (ctx: ChatterRecordContext) => void;
}

const PRIORITY_STYLE: Record<TaskPriority, string> = {
  low: 'bg-[#F5F2EB] text-[#5B586B] border-[#14121E]',
  medium: 'bg-[#E0E7FF] text-[#3730A3] border-[#14121E]',
  high: 'bg-[#FEF3C7] text-[#92400E] border-[#14121E]',
  urgent: 'bg-[#FFE4E6] text-[#9F1239] border-[#14121E]',
};

const STAGE_DOT: Record<TicketStage, string> = {
  new: 'bg-[#FF5C35]',
  in_progress: 'bg-[#7C3AED]',
  waiting_client: 'bg-[#F59E0B]',
  solved: 'bg-[#0D9488]',
};

export function HelpdeskView({
  tickets,
  clients,
  teamMembers,
  onAddTicket,
  onUpdateTicket,
  onUpdateTicketStage,
  onDeleteTicket,
  onOpenChatter,
}: HelpdeskViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [dragTicketId, setDragTicketId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<TicketStage | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<HelpdeskTicket | null>(null);

  const [clientId, setClientId] = useState(clients[0]?.id ?? '');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<TicketCategory>('Creative Revision');
  const [priority, setPriority] = useState<TaskPriority>('high');
  const [assignee, setAssignee] = useState(teamMembers[0]?.name ?? 'Unassigned');
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        t.subject.toLowerCase().includes(q) ||
        t.clientName.toLowerCase().includes(q) ||
        t.ticketNumber.toLowerCase().includes(q) ||
        t.assignee.toLowerCase().includes(q)
      );
    });
  }, [tickets, search, categoryFilter]);

  const urgentOpenCount = useMemo(
    () => tickets.filter((t) => t.stage !== 'solved' && t.priority === 'urgent').length,
    [tickets],
  );

  const openCreateModal = () => {
    setEditingTicket(null);
    setClientId(clients[0]?.id ?? '');
    setSubject('');
    setCategory('Creative Revision');
    setPriority('high');
    setAssignee(teamMembers[0]?.name ?? 'Unassigned');
    setDueDate(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (t: HelpdeskTicket) => {
    setEditingTicket(t);
    setClientId(t.clientId);
    setSubject(t.subject);
    setCategory(t.category);
    setPriority(t.priority);
    setAssignee(t.assignee);
    setDueDate(t.dueDate);
    setNotes(t.notes);
    setModalOpen(true);
  };

  const openTicketChatter = (t: HelpdeskTicket) => {
    onOpenChatter({
      recordType: 'ticket',
      recordId: t.id,
      title: `${t.ticketNumber} · ${t.subject}`,
      subtitle: `${t.clientName} · ${t.category}`,
      statusLabel: TICKET_STAGES.find((s) => s.value === t.stage)?.label ?? t.stage,
      stages: TICKET_STAGES,
      currentStage: t.stage,
      onChangeStage: (next) => onUpdateTicketStage(t.id, next as TicketStage),
      fields: [
        { label: 'Client', value: t.clientName },
        { label: 'Priority', value: t.priority.toUpperCase() },
        { label: 'Assignee', value: t.assignee },
        { label: 'SLA Target', value: t.dueDate },
      ],
      notes: t.notes,
    });
  };

  const handleSaveTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) {
      setFormError('Ticket subject is required.');
      return;
    }

    if (editingTicket && onUpdateTicket) {
      // clientId is immutable per Firestore rules
      onUpdateTicket(editingTicket.id, {
        subject: subject.trim(),
        category,
        priority,
        assignee: assignee.trim() || 'Unassigned',
        dueDate,
        notes: notes.trim(),
      });
    } else {
      const client = clients.find((c) => c.id === clientId) ?? clients[0];
      if (!client) {
        setFormError('Please add a client in CRM before creating a helpdesk ticket.');
        return;
      }
      onAddTicket({
        ticketNumber: `HD-${String(105 + tickets.length).padStart(4, '0')}`,
        clientId: client.id,
        clientName: client.name,
        subject: subject.trim(),
        category,
        priority,
        stage: 'new',
        assignee: assignee.trim() || 'Unassigned',
        dueDate,
        notes: notes.trim(),
      });
    }
    setFormError(null);
    setModalOpen(false);
  };

  const handleDropOnStage = (stage: TicketStage) => {
    setDragOverStage(null);
    if (!dragTicketId) return;
    const found = tickets.find((t) => t.id === dragTicketId);
    setDragTicketId(null);
    if (!found || found.stage === stage) return;
    onUpdateTicketStage(found.id, stage);
  };

  const advanceTicket = (t: HelpdeskTicket) => {
    const idx = TICKET_STAGES.findIndex((s) => s.value === t.stage);
    if (idx < 0 || idx >= TICKET_STAGES.length - 1) return;
    onUpdateTicketStage(t.id, TICKET_STAGES[idx + 1].value);
  };

  return (
    <div className="space-y-5">
      {/* Studio Header */}
      <div className="studio-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FF5C35]">
            <LifeBuoy className="w-3.5 h-3.5" />
            <span>Client SLA &amp; Revisions Desk · Drag &amp; Drop</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#14121E] mt-0.5">
            Helpdesk &amp; Client Requests
          </h1>
          <p className="text-xs sm:text-sm text-[#5B586B] mt-1 tabular-nums">
            {tickets.filter((t) => t.stage !== 'solved').length} open tickets ·{' '}
            <span className="font-bold text-[#E11D48]">{urgentOpenCount} urgent SLA</span>
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="studio-btn-primary px-4 py-2 text-xs self-start lg:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Ticket
        </button>
      </div>

      {/* Filters */}
      <div className="studio-card-sm p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#5B586B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ticket #, subject, client, assignee..."
            className="studio-input w-full pl-9 pr-3 py-1.5 text-xs"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter tickets by category"
          className="studio-input w-auto px-3 py-1.5 text-xs font-semibold"
        >
          <option value="ALL">All Categories</option>
          {TICKET_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Drag & Drop Ticket Kanban */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {TICKET_STAGES.map((stage) => {
          const items = filtered.filter((t) => t.stage === stage.value);
          const isDropTarget = dragOverStage === stage.value;
          return (
            <div
              key={stage.value}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverStage(stage.value);
              }}
              onDragLeave={() => {
                if (dragOverStage === stage.value) setDragOverStage(null);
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
                  <span className={`w-2.5 h-2.5 rounded-full ${STAGE_DOT[stage.value]}`} />
                  <span className="font-display text-xs font-extrabold uppercase tracking-wide text-[#14121E]">
                    {stage.label}
                  </span>
                </div>
                <span className="text-[11px] font-mono font-bold bg-[#14121E] text-[#D7FF40] px-1.5 py-0.5 rounded">
                  {items.length}
                </span>
              </div>

              <div className="space-y-3 flex-1">
                {items.map((t) => (
                  <div
                    key={t.id}
                    draggable
                    onDragStart={() => setDragTicketId(t.id)}
                    onDragEnd={() => {
                      setDragTicketId(null);
                      setDragOverStage(null);
                    }}
                    className={`studio-card-sm p-3.5 space-y-2.5 cursor-grab active:cursor-grabbing hover:-translate-y-0.5 transition ${
                      dragTicketId === t.id ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#7C3AED]">
                        {t.ticketNumber}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${PRIORITY_STYLE[t.priority]}`}
                      >
                        {t.priority}
                      </span>
                    </div>

                    <div className="font-display text-sm font-extrabold text-[#14121E] leading-snug">
                      {t.subject}
                    </div>

                    <div className="text-xs text-[#5B586B]">
                      {t.clientName} · <span className="font-semibold text-[#14121E]">{t.category}</span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] pt-2 border-t border-[#14121E]/10 tabular-nums">
                      <span className="font-semibold text-[#14121E] truncate max-w-[110px]">
                        {t.assignee}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[#5B586B]">
                        {t.priority === 'urgent' && t.stage !== 'solved' && (
                          <AlertCircle className="w-3 h-3 text-[#E11D48]" />
                        )}
                        SLA {t.dueDate}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1 pt-1">
                      <div>
                        {stage.value !== 'solved' && (
                          <button
                            type="button"
                            onClick={() => advanceTicket(t)}
                            className="inline-flex items-center gap-1 text-[11px] font-bold bg-[#D7FF40] text-[#14121E] border border-[#14121E] px-2 py-0.5 rounded-md hover:bg-[#c8f527] whitespace-nowrap"
                          >
                            Next
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openTicketChatter(t)}
                          aria-label={`Open chatter for ${t.ticketNumber}`}
                          className="p-1 text-[#5B586B] hover:text-[#7C3AED]"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                        {onUpdateTicket && (
                          <button
                            type="button"
                            onClick={() => openEditModal(t)}
                            aria-label={`Edit ${t.ticketNumber}`}
                            className="p-1 text-[#5B586B] hover:text-[#14121E]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteTicket(t.id)}
                          aria-label={`Delete ${t.ticketNumber}`}
                          className="p-1 text-[#5B586B] hover:text-[#E11D48]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {items.length === 0 && (
                  <div className="text-center py-8 text-xs font-medium text-[#5B586B] border-2 border-dashed border-[#14121E]/20 rounded-xl">
                    Drop ticket here
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Create / Edit Ticket Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTicket ? `Edit Ticket · ${editingTicket.ticketNumber}` : 'Log Client Support Ticket'}
      >
        <form onSubmit={handleSaveTicket} className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="p-3 text-xs font-bold text-[#9F1239] bg-[#FFE4E6] border-2 border-[#14121E] rounded-xl"
            >
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">Subject *</label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Meta Pixel Purchase event mismatch on checkout"
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Client{editingTicket ? ' (locked)' : ''}
              </label>
              <select
                value={clientId}
                disabled={Boolean(editingTicket)}
                onChange={(e) => setClientId(e.target.value)}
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
              <label className="block text-xs font-bold text-[#14121E] mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TicketCategory)}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {TICKET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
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
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {teamMembers.map((m) => (
                  <option key={m.id} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">SLA Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">Details</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Steps to reproduce, creative revision notes, or asset links..."
                className="studio-input w-full px-3 py-2 text-sm"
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
            <button type="submit" className="studio-btn-primary px-5 py-2 text-xs">
              {editingTicket ? 'Save Ticket' : 'Create Ticket'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
