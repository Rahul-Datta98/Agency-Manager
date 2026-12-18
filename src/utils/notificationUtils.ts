import type {
  ClientMessage,
  DeliverableTask,
  FollowUpReminder,
  Invoice,
  LeadContact,
  NavSection,
} from '../types/erp';
import { isDeliverableOverdue } from './deliverableWorkflowUtils';

export type AppNotificationKind =
  | 'client_chat'
  | 'deliverable_review'
  | 'deliverable_revision'
  | 'follow_up_due'
  | 'invoice_overdue';

export interface AppNotificationItem {
  id: string;
  kind: AppNotificationKind;
  title: string;
  subtitle: string;
  section: NavSection;
  clientId?: string;
  severity: 'urgent' | 'normal' | 'info';
  dateLabel: string;
}

const READ_KEY = 'desimuchads_read_notifications_v1';

export function loadReadNotificationIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(READ_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function saveReadNotificationIds(ids: Set<string>): void {
  try {
    window.localStorage.setItem(READ_KEY, JSON.stringify(Array.from(ids).slice(-200)));
  } catch {
    // Ignore storage quota issues
  }
}

export function buildAppNotifications(input: {
  todayIso: string;
  isClientViewer: boolean;
  canSeeFinance: boolean;
  clientMessages: ClientMessage[];
  tasks: DeliverableTask[];
  leadContacts: LeadContact[];
  followUpReminders: FollowUpReminder[];
  invoices: Invoice[];
}): AppNotificationItem[] {
  const items: AppNotificationItem[] = [];
  const {
    todayIso,
    isClientViewer,
    canSeeFinance,
    clientMessages,
    tasks,
    leadContacts,
    followUpReminders,
    invoices,
  } = input;

  // 1. Recent client chat messages
  const targetRole = isClientViewer ? 'agency' : 'client';
  clientMessages
    .filter((m) => m.senderRole === targetRole)
    .slice(0, 6)
    .forEach((m) => {
      items.push({
        id: `chat_${m.id}`,
        kind: 'client_chat',
        title: isClientViewer
          ? `New message from ${m.senderName}`
          : `${m.clientName} replied in Client Portal`,
        subtitle: m.message.slice(0, 90),
        section: 'portal',
        clientId: m.clientId,
        severity: 'normal',
        dateLabel: (m.sentAtIso || '').slice(0, 10) || 'Recent',
      });
    });

  // 2. Deliverable review / revision alerts
  tasks.forEach((t) => {
    if (isClientViewer && t.status === 'client_review') {
      items.push({
        id: `rev_cli_${t.id}`,
        kind: 'deliverable_review',
        title: `Ready for approval: ${t.title}`,
        subtitle: `${t.deliverableType} · Due ${t.dueDate || 'TBD'}`,
        section: 'portal',
        clientId: t.clientId,
        severity: 'urgent',
        dateLabel: t.dueDate || todayIso,
      });
    } else if (!isClientViewer && t.revisionNote && t.status === 'in_production') {
      items.push({
        id: `rev_req_${t.id}_${t.revisionNote.slice(0, 20)}`,
        kind: 'deliverable_revision',
        title: `Revision requested: ${t.title}`,
        subtitle: `${t.clientName}: ${t.revisionNote.slice(0, 80)}`,
        section: 'deliverables',
        clientId: t.clientId,
        severity: 'urgent',
        dateLabel: todayIso,
      });
    } else if (!isClientViewer && isDeliverableOverdue(t, todayIso)) {
      items.push({
        id: `tsk_due_${t.id}_${t.dueDate}`,
        kind: 'deliverable_review',
        title: `Overdue deliverable: ${t.title}`,
        subtitle: `${t.clientName} · ${t.assignee}`,
        section: 'deliverables',
        clientId: t.clientId,
        severity: 'urgent',
        dateLabel: t.dueDate,
      });
    }
  });

  if (!isClientViewer) {
    // 3. Follow-ups due today / overdue
    followUpReminders
      .filter((r) => r.status !== 'completed' && r.followUpDate && r.followUpDate <= todayIso)
      .slice(0, 6)
      .forEach((r) => {
        items.push({
          id: `fup_${r.id}_${r.followUpDate}`,
          kind: 'follow_up_due',
          title:
            r.followUpDate < todayIso
              ? `Overdue call: ${r.businessName}`
              : `Call due today: ${r.businessName}`,
          subtitle: `${r.contactName || 'Contact'} · ${r.followUpTime || 'Anytime'}`,
          section: 'crm',
          severity: r.followUpDate < todayIso ? 'urgent' : 'normal',
          dateLabel: r.followUpDate,
        });
      });

    leadContacts
      .filter(
        (l) =>
          l.status !== 'converted' &&
          l.status !== 'not_interested' &&
          l.followUpDate &&
          l.followUpDate <= todayIso,
      )
      .slice(0, 5)
      .forEach((l) => {
        items.push({
          id: `lead_due_${l.id}_${l.followUpDate}`,
          kind: 'follow_up_due',
          title:
            l.followUpDate < todayIso
              ? `Overdue lead: ${l.businessName}`
              : `Lead follow-up: ${l.businessName}`,
          subtitle: `${l.contactPerson || l.phone || 'Lead Sheet'}`,
          section: 'crm',
          severity: l.followUpDate < todayIso ? 'urgent' : 'info',
          dateLabel: l.followUpDate,
        });
      });

    // 4. Overdue / due-today invoices (Owners only)
    if (canSeeFinance) {
      invoices
        .filter(
          (i) =>
            (i.status === 'overdue' ||
              (i.status === 'sent' && i.dueDate && i.dueDate <= todayIso)),
        )
        .slice(0, 6)
        .forEach((i) => {
          items.push({
            id: `inv_due_${i.id}_${i.status}`,
            kind: 'invoice_overdue',
            title:
              i.status === 'overdue'
                ? `Overdue invoice ${i.invoiceNumber}`
                : `Invoice due ${i.invoiceNumber}`,
            subtitle: `${i.clientName} · Due ${i.dueDate}`,
            section: 'finance',
            clientId: i.clientId,
            severity: 'urgent',
            dateLabel: i.dueDate,
          });
        });
    }
  }

  return items.sort((a, b) => {
    const rank = { urgent: 0, normal: 1, info: 2 };
    return rank[a.severity] - rank[b.severity];
  });
}
