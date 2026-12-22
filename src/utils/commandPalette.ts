import type { ErpDataset } from '../data/demoSeed';
import type { NavSection } from '../types/erp';
import { isSectionAllowed } from './erpCalculations';
import { getEffectiveUniqueCode } from './uniqueIdLookup';

export type CrmSubTab = 'pipeline' | 'clients' | 'sheet' | 'reminders';

export type CommandActionId =
  | 'theme-light'
  | 'theme-obsidian'
  | 'theme-auto'
  | 'toggle-density'
  | 'open-approvals'
  | 'open-digital-card';

export interface CommandPaletteItem {
  id: string;
  kind: string;
  label: string;
  sub: string;
  nav: NavSection;
  crmTab?: CrmSubTab;
  actionId?: CommandActionId;
  keywords?: string;
}

export interface CommandSearchOptions {
  query: string;
  dataset: ErpDataset;
  appLabels: Record<NavSection, string>;
  allowedSections?: Set<NavSection>;
  limit?: number;
}

function scoreMatch(item: CommandPaletteItem, q: string): number {
  const label = item.label.toLowerCase();
  const sub = item.sub.toLowerCase();
  const kind = item.kind.toLowerCase();
  const keywords = (item.keywords || '').toLowerCase();

  if (label === q) return 100;
  if (label.startsWith(q)) return 85;
  if (label.includes(q)) return 70;
  if (kind === q || kind.startsWith(q)) return 60;
  if (sub.includes(q)) return 50;
  if (keywords.includes(q)) return 40;
  return 0;
}

/**
 * Builds and ranks all searchable studio apps, tools, and live ERP records
 * for the Ctrl+K Command Palette.
 */
export function buildCommandPaletteItems(
  options: CommandSearchOptions,
): { items: CommandPaletteItem[]; totalMatches: number } {
  const { query, dataset, appLabels, allowedSections, limit = 14 } = options;
  const q = query.trim().toLowerCase();

  const toolEntries: CommandPaletteItem[] = [
    {
      id: 'tool-lead-sheet',
      kind: 'Tool',
      label: 'Lead Datasheet (Free Finder & 1-Click Call)',
      sub: 'Upload CSV, search free OpenStreetMap leads (15/min), and call fast',
      nav: 'crm',
      crmTab: 'sheet',
      keywords: 'datasheet sheet spreadsheet leads contacts csv upload call dial phone free finder map',
    },
    {
      id: 'tool-approval-inbox',
      kind: 'Action',
      label: 'Open Approval Inbox (Leaves, Bills & Scope)',
      sub: 'One-tap approve, reject, or send WhatsApp nudges for pending items',
      nav: 'home',
      actionId: 'open-approvals',
      keywords: 'approval inbox approve reject leave expense discount bill scope sign off whatsapp nudge',
    },
    {
      id: 'tool-digital-card',
      kind: 'Action',
      label: 'Digital Business Card (QR & vCard)',
      sub: 'Share your studio contact card in meetings and events',
      nav: 'home',
      actionId: 'open-digital-card',
      keywords: 'qr business card vcard share contact',
    },
    {
      id: 'tool-follow-up-reminders',
      kind: 'Tool',
      label: 'Follow-Up & Calling Reminders',
      sub: 'Timed client call reminders with multilingual voice notes & call timer',
      nav: 'crm',
      crmTab: 'reminders',
      keywords: 'follow up reminder call alert client remarks schedule callback voice timer',
    },
    {
      id: 'tool-campaigns-wa',
      kind: 'Tool',
      label: 'Campaigns & Client WhatsApp Reports',
      sub: 'Track Meta/Google ads spend, ROAS, and send 1-tap client updates',
      nav: 'campaigns',
      keywords: 'campaign ads meta google roas whatsapp report automation broadcast nps',
    },
    {
      id: 'tool-proofing-notes',
      kind: 'Tool',
      label: 'Deliverables & Timestamped Proofing',
      sub: 'Manage tasks, shoot call sheets, and send client review nudges',
      nav: 'deliverables',
      keywords: 'deliverables task proofing review timestamp video reel client sign off approval',
    },
    {
      id: 'tool-sales-leaderboard',
      kind: 'Tool',
      label: 'Sales Performance Data & Leaderboard',
      sub: 'Live team lead collection, active leads & completion competition',
      nav: 'hr',
      keywords: 'employee sales performance competition leaderboard leads collected completed',
    },
    {
      id: 'tool-recurring-bills',
      kind: 'Tool',
      label: 'Recurring Monthly Expenses & Subscriptions',
      sub: 'Manage SaaS bills, software renewals & contractor retainers',
      nav: 'finance',
      keywords: 'saas subscription retainer contractor payout recurring schedule',
    },
    {
      id: 'action-theme-obsidian',
      kind: 'Action',
      label: 'Switch to Obsidian Dark Mode',
      sub: 'Deep high-contrast dark theme for extended desk sessions',
      nav: 'home',
      actionId: 'theme-obsidian',
      keywords: 'dark mode black night obsidian theme switch appearance',
    },
    {
      id: 'action-theme-light',
      kind: 'Action',
      label: 'Switch to Light Studio Theme',
      sub: 'Crisp bright daylight canvas with high legibility',
      nav: 'home',
      actionId: 'theme-light',
      keywords: 'light mode bright daylight pop theme switch appearance',
    },
    {
      id: 'action-theme-auto',
      kind: 'Action',
      label: 'Theme: Auto (Follow Device)',
      sub: 'Match your computer or phone system dark/light preference',
      nav: 'home',
      actionId: 'theme-auto',
      keywords: 'auto system device theme os dark light switch appearance',
    },
    {
      id: 'action-toggle-density',
      kind: 'Action',
      label: 'Toggle Table Density (Compact / Comfortable)',
      sub: 'Show more rows per screen on desktop CRM and Finance tables',
      nav: 'home',
      actionId: 'toggle-density',
      keywords: 'compact comfortable density rows spacing table layout',
    },
    ...(Object.keys(appLabels) as NavSection[])
      .filter((id) => id !== 'home')
      .map((id) => ({
        id: `app-${id}`,
        kind: 'App',
        label: appLabels[id],
        sub: `Open ${appLabels[id]} workspace`,
        nav: id,
      })),
  ];

  const canAccess = (nav: NavSection) =>
    allowedSections ? isSectionAllowed(nav, allowedSections) : true;

  const allowedTools = toolEntries.filter((item) => canAccess(item.nav));

  if (!q) {
    return {
      items: allowedTools.slice(0, Math.min(limit, 10)),
      totalMatches: allowedTools.length,
    };
  }

  const recordEntries: CommandPaletteItem[] = [
    ...(dataset.leadContacts ?? []).map((lc) => ({
      id: `lead-${lc.id}`,
      kind: 'Lead Sheet',
      label: lc.businessName,
      sub: [
        lc.contactPerson || 'Contact',
        lc.phone,
        lc.area,
        lc.generatedBy ? `By ${lc.generatedBy}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      nav: 'crm' as NavSection,
      crmTab: 'sheet' as CrmSubTab,
      keywords: `${lc.email || ''} ${lc.category || ''} ${lc.status} ${lc.notes || ''}`,
    })),
    ...dataset.clients.map((c) => {
      const code = getEffectiveUniqueCode('CL', c);
      return {
        id: `client-${c.id}`,
        kind: 'Client',
        label: `[${code}] ${c.name}`,
        sub: `${c.industry} · ${c.accountManager}`,
        nav: 'crm' as NavSection,
        crmTab: 'clients' as CrmSubTab,
        keywords: `${code} ${c.id} ${c.contactEmail || ''} ${c.contactPhone || ''} ${c.status}`,
      };
    }),
    ...dataset.deals.map((d) => {
      const code = getEffectiveUniqueCode('PL', d);
      return {
        id: `deal-${d.id}`,
        kind: 'Deal',
        label: `[${code}] ${d.title}`,
        sub: `${d.companyName} · ${d.stage}`,
        nav: 'crm' as NavSection,
        crmTab: 'pipeline' as CrmSubTab,
        keywords: `${code} ${d.id} ${d.contactName} ${d.contactEmail} ${d.serviceLines.join(' ')}`,
      };
    }),
    ...dataset.invoices.map((inv) => ({
      id: `inv-${inv.id}`,
      kind: 'Invoice',
      label: `${inv.invoiceNumber} · ${inv.clientName}`,
      sub: `${inv.status.toUpperCase()} · Due ${inv.dueDate}`,
      nav: 'finance' as NavSection,
      keywords: `${inv.notes || ''} billing payment`,
    })),
    ...dataset.expenses.map((exp) => ({
      id: `exp-${exp.id}`,
      kind: 'Expense',
      label: exp.vendor,
      sub: `${exp.category} · ${exp.date}`,
      nav: 'finance' as NavSection,
      keywords: `${exp.clientName || ''} ${exp.notes || ''}`,
    })),
    ...dataset.recurringExpenses.map((rec) => ({
      id: `rec-${rec.id}`,
      kind: 'Recurring',
      label: rec.vendor,
      sub: `${rec.category} · ${rec.frequency} · Next ${rec.nextRunDate}`,
      nav: 'finance' as NavSection,
      keywords: `${rec.status} ${rec.notes || ''}`,
    })),
    ...dataset.campaigns.map((cmp) => ({
      id: `cmp-${cmp.id}`,
      kind: 'Campaign',
      label: cmp.name,
      sub: `${cmp.clientName} · ${cmp.channel} · ${cmp.status}`,
      nav: 'campaigns' as NavSection,
      keywords: `${cmp.channel} ${cmp.status} marketing ads whatsapp report`,
    })),
    ...(dataset.automations ?? []).map((auto) => ({
      id: `auto-${auto.id}`,
      kind: 'Automation',
      label: auto.name,
      sub: `${auto.channel} · ${auto.status} · ${auto.enrolledCount} enrolled`,
      nav: 'campaigns' as NavSection,
      keywords: `${auto.trigger || ''} ${auto.actionSummary || ''} ${auto.channel} flow follow up automation`,
    })),
    ...dataset.calendarEvents.map((ev) => ({
      id: `cal-${ev.id}`,
      kind: ev.category === 'post' ? 'Post' : ev.category === 'work' ? 'Work' : 'Event',
      label: ev.title,
      sub: [ev.date, ev.startTime, ev.platform, ev.clientName].filter(Boolean).join(' · '),
      nav: 'calendar' as NavSection,
      keywords: `${ev.assignee || ''} ${ev.status}`,
    })),
    ...dataset.quotations.map((qt) => ({
      id: `quo-${qt.id}`,
      kind: 'Sales',
      label: `${qt.quoteNumber} · ${qt.clientName}`,
      sub: `${qt.title} · ${qt.status}`,
      nav: 'sales' as NavSection,
    })),
    ...dataset.tasks.map((t) => ({
      id: `task-${t.id}`,
      kind: 'Project',
      label: t.title,
      sub: `${t.clientName} · ${t.deliverableType} · ${t.assignee}`,
      nav: 'deliverables' as NavSection,
      keywords: `${t.status} ${t.priority}`,
    })),
    ...dataset.teamMembers.map((tm) => ({
      id: `team-${tm.id}`,
      kind: 'Team',
      label: tm.name,
      sub: `${tm.role} · ${tm.department}`,
      nav: 'hr' as NavSection,
      keywords: `${tm.role} ${tm.department} ${tm.status}`,
    })),
    ...dataset.tickets.map((tk) => ({
      id: `tkt-${tk.id}`,
      kind: 'Ticket',
      label: `${tk.ticketNumber} · ${tk.subject}`,
      sub: `${tk.clientName} · ${tk.stage}`,
      nav: 'helpdesk' as NavSection,
    })),
    ...dataset.knowledgeDocs.map((doc) => ({
      id: `doc-${doc.id}`,
      kind: 'Playbook',
      label: doc.title,
      sub: `${doc.category} · ${doc.author}`,
      nav: 'knowledge' as NavSection,
    })),
  ];

  const ranked = [...allowedTools, ...recordEntries]
    .filter((item) => canAccess(item.nav))
    .map((item) => ({ item, score: scoreMatch(item, q) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label));

  return {
    items: ranked.slice(0, limit).map((entry) => entry.item),
    totalMatches: ranked.length,
  };
}
