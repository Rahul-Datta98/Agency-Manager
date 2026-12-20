import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  ClipboardCopy,
  Cloud,
  Copy,
  Database,
  Download,
  ExternalLink,
  Flag,
  Link2,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  MessageCircle,
  Mic,
  MicOff,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  CalendarEvent,
  Campaign,
  Client,
  ClientMessage,
  ClientMessageSenderRole,
  CurrencyCode,
  Deal,
  DeliverableTask,
  Expense,
  Invoice,
  LeaveRequest,
  NavSection,
  QuotaCounters,
  TimeEntry,
  UserProfile,
  VaultFile,
  WorkspaceRole,
  WorkspaceRoleType,
} from '../types/erp';
import { ALL_ASSIGNABLE_SECTIONS, WORKSPACE_ROLES } from '../types/erp';
import {
  buildAgencyFinancialReportCsv,
  buildGmailComposeUrl,
  buildIcsCalendar,
  computeCampaignMetrics,
  formatCurrency,
  getDefaultSectionsForRole,
  isSafeHttpUrl,
  toCsv,
} from '../utils/erpCalculations';
import { formatVaultFileSize } from '../utils/vaultFiles';
import {
  buildTeamInviteMessage,
  buildWhatsAppInviteUrl,
  DESI_MUCHADS_SHARED_WORKSPACE_ID,
  type CloudSyncState,
} from '../utils/workspaceSync';
import { formatRelativeActivityTime } from '../utils/liveActivity';
import { PWAInstallButton } from './PWAInstallButton';
import { useMicPermission } from '../hooks/useMicPermission';
import { SystemHealthDiagnosticsCard } from './SystemHealthDiagnosticsCard';
import { parseWorkspaceBackupJson, type ParsedBackupSummary } from '../utils/backupRestore';
import { ClientChatPanel } from './ClientChatPanel';
import {
  buildWorkspaceSwitcherOptions,
  normalizeAgencyBrandName,
} from '../utils/workspaceTabs';

interface ClientPortalViewProps {
  agencyName: string;
  currency: CurrencyCode;
  clients: Client[];
  campaigns: Campaign[];
  tasks: DeliverableTask[];
  timeEntries: TimeEntry[];
  invoices: Invoice[];
  calendarEvents?: CalendarEvent[];
  vaultFiles?: VaultFile[];
  clientMessages?: ClientMessage[];
  viewerName?: string;
  chatSenderRole?: ClientMessageSenderRole;
  canDeleteClientMessages?: boolean;
  onSendClientMessage?: (clientId: string, clientName: string, message: string) => Promise<void>;
  onDeleteClientMessage?: (msgId: string) => Promise<void>;
  initialClientId?: string | null;
  lockedClientView?: boolean;
  onApproveDeliverable: (taskId: string) => Promise<void>;
  onRequestRevision?: (client: Client, task: DeliverableTask) => void;
  onRequestRevisionWithNote?: (taskId: string, note: string) => Promise<void>;
}

export function ClientPortalView({
  agencyName,
  currency,
  clients,
  campaigns,
  tasks,
  timeEntries,
  invoices,
  calendarEvents = [],
  vaultFiles = [],
  clientMessages = [],
  viewerName = 'Agency Team',
  chatSenderRole,
  canDeleteClientMessages = false,
  onSendClientMessage,
  onDeleteClientMessage,
  initialClientId,
  lockedClientView = false,
  onApproveDeliverable,
  onRequestRevision,
  onRequestRevisionWithNote,
}: ClientPortalViewProps) {
  const [selectedClientId, setSelectedClientId] = useState(
    initialClientId && clients.some((c) => c.id === initialClientId)
      ? initialClientId
      : (clients[0]?.id ?? ''),
  );
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [revisionTaskId, setRevisionTaskId] = useState<string | null>(null);
  const [revisionDraft, setRevisionDraft] = useState('');
  const [sendingRevision, setSendingRevision] = useState(false);

  useEffect(() => {
    if (initialClientId && clients.some((c) => c.id === initialClientId)) {
      setSelectedClientId(initialClientId);
    }
  }, [initialClientId, clients]);

  const client = clients.find((c) => c.id === selectedClientId) ?? clients[0];

  const clientCampaigns = useMemo(
    () => (client ? campaigns.filter((c) => c.clientId === client.id) : []),
    [campaigns, client],
  );
  const clientTasks = useMemo(
    () => (client ? tasks.filter((t) => t.clientId === client.id) : []),
    [tasks, client],
  );
  const clientInvoices = useMemo(
    () => (client ? invoices.filter((i) => i.clientId === client.id) : []),
    [invoices, client],
  );
  const clientVaultDocs = useMemo(
    () =>
      client
        ? vaultFiles.filter(
            (f) => f.accessScope === 'client_shared' && (!f.clientId || f.clientId === client.id),
          )
        : [],
    [vaultFiles, client],
  );
  const upcomingPosts = useMemo(
    () =>
      client
        ? calendarEvents
            .filter(
              (ev) =>
                ev.category === 'post' &&
                ev.status !== 'completed' &&
                (ev.clientId === client.id ||
                  ev.clientName.toLowerCase() === client.name.toLowerCase()),
            )
            .sort((a, b) => a.date.localeCompare(b.date))
            .slice(0, 8)
        : [],
    [calendarEvents, client],
  );
  const loggedHours = useMemo(
    () =>
      client
        ? Math.round(
            timeEntries
              .filter((t) => t.clientId === client.id)
              .reduce((s, t) => s + t.hours, 0) * 10,
          ) / 10
        : 0,
    [timeEntries, client],
  );

  if (!client) {
    return (
      <div className="studio-card p-10 text-center text-sm text-[#5B586B]">
        Add a client in CRM to preview the live Client Portal.
      </div>
    );
  }

  const totalSpend = clientCampaigns.reduce((s, c) => s + c.spent, 0);
  const totalRev = clientCampaigns.reduce((s, c) => s + c.revenueAttributed, 0);
  const roas = totalSpend > 0 ? Math.round((totalRev / totalSpend) * 100) / 100 : 0;
  const burnPct =
    client.retainerHours > 0 ? Math.round((loggedHours / client.retainerHours) * 100) : 0;

  const handleCopySummary = async () => {
    const summaryText = [
      `${agencyName} — Executive Snapshot for ${client.name}`,
      `• Managed Ad Spend: ${formatCurrency(totalSpend, currency)} | Attributed Revenue: ${formatCurrency(totalRev, currency)} (${roas}x ROAS)`,
      `• Retainer Hours Used: ${loggedHours}h / ${client.retainerHours}h (${burnPct}%)`,
      `• Deliverables in Review: ${clientTasks.filter((t) => t.status === 'client_review').length} | Live: ${clientTasks.filter((t) => t.status === 'live').length}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summaryText);
    } catch {
      // Fallback if clipboard blocked
    }
    setCopiedSummary(true);
    window.setTimeout(() => setCopiedSummary(false), 2500);
  };

  const portalShareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?portal=${encodeURIComponent(client.id)}&view=client`
      : `?portal=${encodeURIComponent(client.id)}&view=client`;

  const gmailHref = buildGmailComposeUrl(
    client.contactEmail,
    `${agencyName} — ${client.name} Growth Portal & Executive Update`,
    `Hi ${client.contactName},\n\nHere is your live performance snapshot:\n- Managed Ad Spend: ${formatCurrency(totalSpend, currency)}\n- Attributed Revenue: ${formatCurrency(totalRev, currency)} (${roas}x Blended ROAS)\n- Retainer Hours Used: ${loggedHours}h / ${client.retainerHours}h (${burnPct}%)\n\nView & approve deliverables in your live Client Portal:\n${portalShareUrl}\n\nBest,\n${client.accountManager}`,
  );

  const whatsappSummaryText = [
    `${agencyName} — ${client.name} Portal Update`,
    `• Blended ROAS: ${roas}x (${formatCurrency(totalRev, currency)} attributed)`,
    `• Retainer Hours: ${loggedHours}h / ${client.retainerHours}h (${burnPct}%)`,
    `• Pending Sign-Offs: ${clientTasks.filter((t) => t.status === 'client_review').length}`,
    `Portal: ${portalShareUrl}`,
  ].join('\n');

  const whatsappDigits = (client.contactPhone || '').replace(/[^\d]/g, '');
  const normalizedWa = whatsappDigits.length === 10 ? `91${whatsappDigits}` : whatsappDigits;
  const whatsappShareUrl = normalizedWa
    ? `https://wa.me/${normalizedWa}?text=${encodeURIComponent(whatsappSummaryText)}`
    : `https://wa.me/?text=${encodeURIComponent(whatsappSummaryText)}`;

  const handleCopyPortalLink = async () => {
    try {
      await navigator.clipboard.writeText(portalShareUrl);
    } catch {
      // Fallback if clipboard blocked
    }
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2500);
  };

  return (
    <div className="space-y-5">
      {/* Portal Top Bar */}
      <div className="studio-card p-5 bg-[#14121E] text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#D7FF40]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{agencyName} · White-Label Client Portal</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-0.5">
            {client.name} Growth Workspace
          </h1>
          <p className="text-xs sm:text-sm text-white/75 mt-1">
            Account Lead: <strong className="text-white">{client.accountManager}</strong> · Renewal{' '}
            <span className="font-mono">{client.renewalDate}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          {!lockedClientView && (
            <select
              value={client.id}
              onChange={(e) => setSelectedClientId(e.target.value)}
              aria-label="Preview client portal for account"
              className="rounded-xl border-2 border-[#D7FF40] bg-white px-3 py-2 text-xs font-extrabold text-[#14121E] outline-none"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => void handleCopyPortalLink()}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#D7FF40] bg-[#6D3BFF] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#5B2DE0] whitespace-nowrap"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
            {copiedLink ? 'Portal Link Copied!' : 'Copy Share Link'}
          </button>

          <a
            href={gmailHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-white/30 bg-white/10 px-3.5 py-2 min-h-[40px] text-xs font-bold text-white hover:bg-white/20 whitespace-nowrap"
          >
            <Mail className="w-3.5 h-3.5" />
            Email
          </a>

          <a
            href={whatsappShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-white/30 bg-[#15803D] px-3.5 py-2 min-h-[40px] text-xs font-bold text-white hover:bg-[#166534] whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            WhatsApp Update
          </a>

          <button
            type="button"
            onClick={() => void handleCopySummary()}
            className="studio-btn-pop px-3.5 py-2 min-h-[40px] text-xs"
          >
            {copiedSummary ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Copied!
              </>
            ) : (
              <>
                <ClipboardCopy className="w-3.5 h-3.5" />
                Copy Summary
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-white/30 bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Report
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="studio-card-sm p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
            Retainer Hours Used
          </div>
          <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
            {loggedHours}h{' '}
            <span className="text-sm font-medium text-[#5B586B]">/ {client.retainerHours}h</span>
          </div>
          <div className="w-full h-2.5 bg-[#F5F2EB] border border-[#14121E] rounded-full overflow-hidden mt-2">
            <div
              className={`h-full ${burnPct > 90 ? 'bg-[#FF5C35]' : 'bg-[#7C3AED]'}`}
              style={{ width: `${Math.min(100, burnPct)}%` }}
            />
          </div>
        </div>

        <div className="studio-card-sm p-4 bg-[#D7FF40]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#14121E]">
            Blended Campaign ROAS
          </div>
          <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
            {roas}x
          </div>
          <div className="text-xs font-bold text-[#14121E]/80 mt-0.5 tabular-nums">
            {formatCurrency(totalRev, currency)} attributed
          </div>
        </div>

        <div className="studio-card-sm p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
            Media Spend Pacing
          </div>
          <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
            {formatCurrency(totalSpend, currency)}
          </div>
          <div className="text-xs text-[#5B586B] mt-0.5">
            Across {clientCampaigns.length} active flights
          </div>
        </div>

        <div className="studio-card-sm p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
            Awaiting Your Sign-Off
          </div>
          <div className="font-display text-2xl font-extrabold text-[#FF5C35] mt-1 tabular-nums">
            {clientTasks.filter((t) => t.status === 'client_review').length}
          </div>
          <div className="text-xs text-[#5B586B] mt-0.5">Deliverables ready for review</div>
        </div>
      </div>

      {/* Client Self-Service Quick Summary Strip */}
      <div
        aria-label="Client portal quick overview"
        className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 no-print"
      >
        <div className="studio-card-sm px-3.5 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#58546B]">
            Open Invoices
          </span>
          <span className="font-mono text-sm font-extrabold text-[#14121E] tabular-nums">
            {clientInvoices.filter((i) => i.status === 'sent' || i.status === 'overdue').length}
          </span>
        </div>
        <div className="studio-card-sm px-3.5 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#58546B]">
            Upcoming Posts
          </span>
          <span className="font-mono text-sm font-extrabold text-[#14121E] tabular-nums">
            {upcomingPosts.length}
          </span>
        </div>
        <div className="studio-card-sm px-3.5 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#58546B]">
            Shared Docs
          </span>
          <span className="font-mono text-sm font-extrabold text-[#14121E] tabular-nums">
            {clientVaultDocs.length}
          </span>
        </div>
        <div className="studio-card-sm px-3.5 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#58546B]">
            Live Assets
          </span>
          <span className="font-mono text-sm font-extrabold text-[#0F766E] tabular-nums">
            {clientTasks.filter((t) => t.status === 'live' || t.status === 'approved').length}
          </span>
        </div>
      </div>

      {/* Deliverables Sign-Off & Revision Queue */}
      <div className="studio-card overflow-hidden">
        <div className="p-4 border-b-2 border-[#14121E] bg-[#F5F2EB] flex items-center justify-between">
          <h2 className="font-display text-base font-extrabold text-[#14121E]">
            Creative Deliverables &amp; Sign-Off Queue ({clientTasks.length})
          </h2>
          <span className="text-xs font-semibold text-[#5B586B]">
            Approve ready assets or flag a revision directly to Helpdesk
          </span>
        </div>

        <div className="divide-y-2 divide-[#14121E]/10">
          {clientTasks.map((task) => (
            <div
              key={task.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FFFBF4]"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-extrabold text-[#14121E]">
                    {task.title}
                  </span>
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded border border-[#14121E] bg-[#F5F2EB] text-[#14121E]">
                    {task.status.replace('_', ' ')}
                  </span>
                </div>
                <div className="text-xs text-[#5B586B] mt-0.5">
                  {task.deliverableType} · Lead: {task.assignee} · Due {task.dueDate}
                </div>
                {task.revisionNote && (
                  <div className="mt-1.5 rounded-lg border border-[#F59E0B]/40 bg-[#FEF3C7] px-2.5 py-1 text-[11px] text-[#92400E] font-medium">
                    Latest revision note: {task.revisionNote}
                  </div>
                )}
                {revisionTaskId === task.id && (
                  <div className="mt-2 flex flex-col sm:flex-row gap-2 max-w-xl">
                    <input
                      type="text"
                      maxLength={360}
                      value={revisionDraft}
                      onChange={(e) => setRevisionDraft(e.target.value)}
                      placeholder="Describe the change needed (e.g., trim intro hook, update logo color)..."
                      className="studio-input flex-1 px-3 py-1.5 text-xs"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={sendingRevision || !revisionDraft.trim()}
                        onClick={async () => {
                          if (!onRequestRevisionWithNote || !revisionDraft.trim()) return;
                          setSendingRevision(true);
                          try {
                            await onRequestRevisionWithNote(task.id, revisionDraft.trim());
                            setRevisionTaskId(null);
                            setRevisionDraft('');
                          } finally {
                            setSendingRevision(false);
                          }
                        }}
                        className="rounded-xl border-2 border-[#14121E] bg-[#FF5C35] px-3 py-1.5 text-xs font-extrabold text-white disabled:opacity-50"
                      >
                        Send Note
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRevisionTaskId(null);
                          setRevisionDraft('');
                        }}
                        className="studio-btn-outline px-2.5 py-1.5 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
                {task.assetUrl && isSafeHttpUrl(task.assetUrl) && (
                  <a
                    href={task.assetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="studio-btn-outline px-2.5 py-1.5 text-xs"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Preview Asset
                  </a>
                )}
                {task.status === 'client_review' && (
                  <button
                    type="button"
                    onClick={() => void onApproveDeliverable(task.id)}
                    className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#0D9488] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0f766e]"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve Asset
                  </button>
                )}
                {(onRequestRevisionWithNote || onRequestRevision) && task.status !== 'live' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onRequestRevisionWithNote && task.status === 'client_review') {
                        setRevisionTaskId(task.id);
                        setRevisionDraft(task.revisionNote ?? '');
                      } else if (onRequestRevision) {
                        onRequestRevision(client, task);
                      }
                    }}
                    className="studio-btn-outline px-3 py-1.5 text-xs hover:bg-[#FFE4E6] hover:text-[#9F1239]"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    Request Revision
                  </button>
                )}
              </div>
            </div>
          ))}
          {clientTasks.length === 0 && (
            <div className="p-8 text-center text-sm text-[#5B586B]">
              No active deliverables scheduled for this account yet.
            </div>
          )}
        </div>
      </div>

      {/* Upcoming Social Posts Preview */}
      {upcomingPosts.length > 0 && (
        <div className="studio-card overflow-hidden">
          <div className="p-4 border-b-2 border-[#14121E] bg-[#F5F2EB] flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-extrabold text-[#14121E] inline-flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[#6D3BFF]" />
                Upcoming Social Posts Preview ({upcomingPosts.length})
              </h2>
              <p className="text-[11px] text-[#5B586B]">
                Read-only schedule of posts queued to go live for {client.name}.
              </p>
            </div>
          </div>
          <div className="divide-y divide-[#14121E]/10 bg-white">
            {upcomingPosts.map((post) => (
              <div
                key={post.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <div className="font-display text-sm font-extrabold text-[#14121E]">
                    {post.title}
                  </div>
                  <div className="text-xs text-[#5B586B] mt-0.5">
                    {post.platform || 'Social'} · {post.date}
                    {post.startTime ? ` at ${post.startTime}` : ''}
                    {post.notes ? ` · ${post.notes}` : ''}
                  </div>
                </div>
                <span className="self-start sm:self-center text-[10px] font-bold uppercase px-2 py-0.5 rounded border border-[#14121E]/25 bg-[#EDE9FE] text-[#6D28D9]">
                  {post.status.replace('_', ' ')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Campaigns & Invoices Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="studio-card overflow-hidden">
          <div className="p-4 border-b-2 border-[#14121E] bg-[#F5F2EB]">
            <h2 className="font-display text-base font-extrabold text-[#14121E]">
              Live Campaign Performance
            </h2>
          </div>
          <div className="divide-y-2 divide-[#14121E]/10">
            {clientCampaigns.map((c) => {
              const m = computeCampaignMetrics(c);
              return (
                <div key={c.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-display text-sm font-bold text-[#14121E]">{c.name}</div>
                    <div className="text-xs text-[#5B586B]">
                      {c.channel} · {m.pacingPct}% budget paced
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-display text-sm font-extrabold text-[#0D9488]">
                      {m.roas}x ROAS
                    </div>
                    <div className="text-xs text-[#5B586B]">
                      {formatCurrency(c.spent, currency)} spent
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="studio-card overflow-hidden">
          <div className="p-4 border-b-2 border-[#14121E] bg-[#F5F2EB]">
            <h2 className="font-display text-base font-extrabold text-[#14121E]">
              Billing &amp; Invoices
            </h2>
          </div>
          <div className="divide-y-2 divide-[#14121E]/10">
            {clientInvoices.map((inv) => (
              <div key={inv.id} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-xs font-bold text-[#14121E]">
                    {inv.invoiceNumber}
                  </div>
                  <div className="text-xs text-[#5B586B]">Due {inv.dueDate}</div>
                </div>
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="font-display text-sm font-extrabold text-[#14121E]">
                    {formatCurrency(inv.totalAmount, currency)}
                  </span>
                  <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded border border-[#14121E] bg-[#F5F2EB]">
                    {inv.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Shared Client Documents (Client Portal Scope) */}
      <div className="studio-card overflow-hidden">
        <div className="p-4 border-b-2 border-[#14121E] bg-[#F5F2EB] flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-extrabold text-[#14121E]">
              Shared Client Documents &amp; Brand Files
            </h2>
            <p className="text-[11px] text-[#5B586B]">
              Contracts, brand guidelines, creative deliverables &amp; drive links shared by {agencyName}.
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-[#0F766E]">
            {clientVaultDocs.length} shared
          </span>
        </div>
        {clientVaultDocs.length > 0 ? (
          <div className="divide-y-2 divide-[#14121E]/10 bg-white">
            {clientVaultDocs.map((vf) => (
              <div
                key={vf.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-extrabold text-[#14121E]">
                      {vf.title}
                    </span>
                    <span className="rounded border border-[#14121E]/25 bg-[#F5F2EB] px-2 py-0.5 text-[10px] font-bold text-[#14121E]">
                      {vf.category}
                    </span>
                  </div>
                  <div className="text-xs text-[#5B586B] mt-0.5">
                    {vf.storageType === 'inline'
                      ? `${vf.fileName} (${formatVaultFileSize(vf.sizeBytes)})`
                      : 'External Cloud Link'}{' '}
                    · Shared {vf.uploadedAt}
                    {vf.notes ? ` · ${vf.notes}` : ''}
                  </div>
                </div>
                <div className="shrink-0">
                  {vf.storageType === 'url' && isSafeHttpUrl(vf.externalUrl) ? (
                    <a
                      href={vf.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open Document
                    </a>
                  ) : vf.storageType === 'inline' && vf.fileDataUrl ? (
                    <a
                      href={vf.fileDataUrl}
                      download={vf.fileName || `${vf.title}.pdf`}
                      className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#CCFBF1] px-3 py-1.5 text-xs font-extrabold text-[#0F766E]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download File
                    </a>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-6 text-center text-xs text-[#5B586B] bg-white">
            No shared contracts or brand files uploaded for {client.name} yet.
          </div>
        )}
      </div>

      {/* Dedicated Client Portal Chat Thread (Strictly Separate from Internal Discussions) */}
      {onSendClientMessage && (
        <ClientChatPanel
          clientId={client.id}
          clientName={client.name}
          agencyName={agencyName}
          messages={clientMessages}
          viewerRole={chatSenderRole ?? (lockedClientView ? 'client' : 'agency')}
          viewerName={viewerName}
          canDelete={canDeleteClientMessages}
          onSendMessage={onSendClientMessage}
          onDeleteMessage={onDeleteClientMessage}
        />
      )}
    </div>
  );
}

interface SettingsViewProps {
  ownerId: string;
  isAuthenticated: boolean;
  userEmail: string | null;
  profile: UserProfile;
  quota: QuotaCounters;
  clients: Client[];
  deals?: Deal[];
  campaigns: Campaign[];
  tasks: DeliverableTask[];
  leaveRequests: LeaveRequest[];
  timeEntries: TimeEntry[];
  invoices: Invoice[];
  expenses?: Expense[];
  workspaceRoles?: import('../types/erp').WorkspaceRole[];
  sharedWorkspaces?: import('../types/erp').WorkspaceAccess[];
  activeWorkspaceOwnerId?: string;
  isOwnWorkspace?: boolean;
  canManageTeam?: boolean;
  canEditWorkspace?: boolean;
  syncState?: CloudSyncState;
  lastSyncedAt?: number | null;
  isOnline?: boolean;
  localPendingCount?: number;
  syncingLocal?: boolean;
  activeRole: WorkspaceRoleType;
  onChangeActiveRole: (role: WorkspaceRoleType) => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onForceRefresh?: () => Promise<void>;
  onSaveProfile: (patch: Partial<Omit<UserProfile, 'id' | 'email'>>) => Promise<void>;
  onClearAllData: () => Promise<void>;
  onSyncLocalToCloud?: () => Promise<void>;
  onSwitchWorkspace?: (targetOwnerId: string) => Promise<void>;
  onCreateWorkspaceRole?: (input: Omit<WorkspaceRole, 'id' | 'ownerId'>) => void;
  onUpdateWorkspaceRole?: (id: string, patch: Partial<WorkspaceRole>) => void;
  onDeleteWorkspaceRole?: (id: string) => void;
  fullDataset?: import('../data/demoSeed').ErpDataset;
  clearingData?: boolean;
  emailVerified?: boolean | null;
  onExportFullBackup?: () => Promise<void> | void;
  onImportWorkspaceBackup?: (
    dataset: import('../data/demoSeed').ErpDataset,
    summary: ParsedBackupSummary,
  ) => Promise<void>;
}

export function SettingsView({
  ownerId,
  isAuthenticated,
  userEmail,
  profile,
  quota,
  clients,
  deals = [],
  campaigns,
  tasks,
  leaveRequests,
  timeEntries,
  invoices,
  expenses = [],
  workspaceRoles = [],
  sharedWorkspaces = [],
  activeWorkspaceOwnerId,
  isOwnWorkspace = true,
  canManageTeam = true,
  canEditWorkspace = true,
  syncState = 'local_only',
  lastSyncedAt = null,
  isOnline = true,
  localPendingCount = 0,
  syncingLocal = false,
  activeRole,
  onChangeActiveRole,
  onSignIn,
  onSignOut,
  onForceRefresh,
  onSaveProfile,
  onClearAllData,
  onSyncLocalToCloud,
  onSwitchWorkspace,
  onCreateWorkspaceRole,
  onUpdateWorkspaceRole,
  onDeleteWorkspaceRole,
  fullDataset,
  clearingData = false,
  emailVerified = null,
  onExportFullBackup,
  onImportWorkspaceBackup,
}: SettingsViewProps) {
  const [agencyName, setAgencyName] = useState(profile.agencyName);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [currency, setCurrency] = useState<CurrencyCode>(profile.currency);
  const [defaultTaxRate, setDefaultTaxRate] = useState(String(profile.defaultTaxRate));
  const [targetUtilization, setTargetUtilization] = useState(String(profile.targetUtilization));
  const [savedBanner, setSavedBanner] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [pendingBackup, setPendingBackup] = useState<{
    dataset: import('../data/demoSeed').ErpDataset;
    summary: ParsedBackupSummary;
    fileName: string;
  } | null>(null);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [refreshingSync, setRefreshingSync] = useState(false);
  const backupInputRef = React.useRef<HTMLInputElement | null>(null);

  // Team Access invite form state
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<WorkspaceRoleType>('creative_media');
  const [teamError, setTeamError] = useState<string | null>(null);
  const [copiedInviteUrl, setCopiedInviteUrl] = useState(false);
  const [copiedMemberId, setCopiedMemberId] = useState<string | null>(null);
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  useEffect(() => {
    setAgencyName(profile.agencyName);
    setDisplayName(profile.displayName);
    setCurrency(profile.currency);
    setDefaultTaxRate(String(profile.defaultTaxRate));
    setTargetUtilization(String(profile.targetUtilization));
  }, [profile]);

  const effectiveOwnerId = activeWorkspaceOwnerId || ownerId;
  const canEditAccess = canManageTeam && activeRole === 'owner';
  const workspaceOptions = useMemo(
    () =>
      buildWorkspaceSwitcherOptions({
        userUid: ownerId && ownerId !== 'local_workspace' ? ownerId : null,
        sharedWorkspaces,
      }),
    [ownerId, sharedWorkspaces],
  );
  const teamInviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?workspace=${encodeURIComponent(effectiveOwnerId)}`
      : `?workspace=${encodeURIComponent(effectiveOwnerId)}`;

  const handleCopyTeamLink = async () => {
    try {
      await navigator.clipboard.writeText(teamInviteUrl);
    } catch {
      // fallback if clipboard blocked
    }
    setCopiedInviteUrl(true);
    window.setTimeout(() => setCopiedInviteUrl(false), 2500);
  };

  const handleCopyMemberInvite = async (memberId: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(msg);
    } catch {
      // ignore
    }
    setCopiedMemberId(memberId);
    window.setTimeout(() => setCopiedMemberId((prev) => (prev === memberId ? null : prev)), 2200);
  };

  const handleForceRefreshClick = async () => {
    if (!onForceRefresh) return;
    setRefreshingSync(true);
    try {
      await onForceRefresh();
    } finally {
      setRefreshingSync(false);
    }
  };

  const toggleMemberSection = (member: WorkspaceRole, section: NavSection) => {
    if (!onUpdateWorkspaceRole) return;
    const current =
      member.allowedSections && member.allowedSections.length > 0
        ? member.allowedSections
        : getDefaultSectionsForRole(member.role);
    const next = current.includes(section)
      ? current.filter((s) => s !== section)
      : [...current, section];
    if (next.length === 0) return;
    onUpdateWorkspaceRole(member.id, { allowedSections: next });
  };

  const toggleMemberClient = (member: WorkspaceRole, clientId: string) => {
    if (!onUpdateWorkspaceRole) return;
    const current = member.assignedClientIds ?? [];
    const next = current.includes(clientId)
      ? current.filter((id) => id !== clientId)
      : [...current, clientId];
    onUpdateWorkspaceRole(member.id, { assignedClientIds: next.slice(0, 25) });
  };

  const handleInviteTeammate = (e: React.FormEvent) => {
    e.preventDefault();
    setTeamError(null);
    const cleanName = memberName.trim();
    const cleanEmail = memberEmail.trim().toLowerCase();
    if (!cleanName) {
      setTeamError('Enter your teammate’s name.');
      return;
    }
    if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(cleanEmail)) {
      setTeamError('Enter a valid email address (Google or Email Sign-In).');
      return;
    }
    if (workspaceRoles.some((r) => r.email.toLowerCase() === cleanEmail)) {
      setTeamError('That email is already on your team access list.');
      return;
    }
    onCreateWorkspaceRole?.({
      name: cleanName.slice(0, 120),
      email: cleanEmail.slice(0, 160),
      role: memberRole,
      assignedClientIds: [],
      allowedSections: getDefaultSectionsForRole(memberRole),
      status: 'active',
    });
    setMemberName('');
    setMemberEmail('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveProfile({
      agencyName: agencyName.trim() || 'Desi Muchads',
      displayName: displayName.trim() || 'Agency Owner',
      currency,
      defaultTaxRate: Math.max(0, Math.min(50, Number(defaultTaxRate) || 0)),
      targetUtilization: Math.max(0, Math.min(100, Number(targetUtilization) || 78)),
    });
    setSavedBanner(true);
    window.setTimeout(() => setSavedBanner(false), 3000);
  };

  const downloadExport = (filename: string, content: string, mime = 'text/csv;charset=utf-8;') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportClientsCsv = () =>
    downloadExport(
      'agency-clients.csv',
      toCsv(
        ['Client', 'Industry', 'Contact', 'Status', 'Monthly Retainer', 'Retainer Hours', 'Account Manager'],
        clients.map((c) => [
          c.name,
          c.industry,
          c.contactName,
          c.status,
          c.monthlyRetainer,
          c.retainerHours,
          c.accountManager,
        ]),
      ),
    );

  const exportFinancialReportCsv = () =>
    downloadExport(
      'agency-financial-report.csv',
      `\uFEFF${buildAgencyFinancialReportCsv({
        agencyName: profile.agencyName,
        currency: profile.currency,
        clients,
        deals,
        invoices,
        expenses,
        timeEntries,
      })}`,
    );

  const exportFullJsonBackup = () => {
    const today = new Date().toISOString().slice(0, 10);
    const payload = fullDataset
      ? {
          exportedAt: new Date().toISOString(),
          brand: profile.agencyName,
          version: '2.0',
          ...fullDataset,
        }
      : {
          exportedAt: new Date().toISOString(),
          profile,
          clients,
          deals,
          campaigns,
          tasks,
          leaveRequests,
          timeEntries,
          invoices,
          expenses,
          workspaceRoles,
        };
    downloadExport(
      `desi-muchads-backup-${today}.json`,
      JSON.stringify(payload, null, 2),
      'application/json',
    );
  };

  const readPct = Math.min(100, Math.round((quota.reads / 50000) * 10000) / 100);
  const writePct = Math.min(100, Math.round((quota.writes / 20000) * 10000) / 100);

  return (
    <div className="space-y-5">
      <div className="studio-card p-4 sm:p-5">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7C3AED]">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Workspace Configuration, Team Access &amp; Firebase Cloud</span>
        </div>
        <h1 className="font-display text-xl sm:text-3xl font-extrabold tracking-tight text-[#14121E] mt-0.5">
          Settings, Team &amp; Cloud Sync
        </h1>
        <p className="text-xs sm:text-sm text-[#5B586B] mt-1">
          Back up all ERP records to Firebase, invite teammates with role-based permissions, and configure agency defaults.
        </p>
      </div>

      {/* Team Access & Shared Collaboration Card */}
      <div className="studio-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#6D3BFF]">
              <Shield className="w-3.5 h-3.5" />
              <span>Multi-User Firebase Team Access</span>
            </div>
            <h2 className="font-display text-lg font-extrabold text-[#14121E]">
              Give Your Team Live Access Across Mobile &amp; PC
            </h2>
            <p className="text-xs text-[#5B586B] mt-0.5">
              Add teammates by their Google or Email sign-in address below. Role changes, section permissions, and revocations sync instantaneously in real time across every open device.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyTeamLink()}
            className="studio-btn-pop px-4 py-2 text-xs shrink-0 w-full sm:w-auto justify-center"
          >
            {copiedInviteUrl ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
            {copiedInviteUrl ? 'Invite Link Copied!' : 'Copy Team Invite Link'}
          </button>
        </div>

        {/* Workspace Switcher — Shared HQ, Personal Owner, or Invited (excluding legacy names) */}
        {isAuthenticated && onSwitchWorkspace && (
          <div className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="text-xs font-bold text-[#14121E]">
              Active Cloud Workspace:{' '}
              <span className="text-[#6D3BFF]">
                {effectiveOwnerId === DESI_MUCHADS_SHARED_WORKSPACE_ID
                  ? `${normalizeAgencyBrandName(profile.agencyName)} HQ (Live Shared Team)`
                  : isOwnWorkspace
                    ? 'Personal Owner Workspace'
                    : `${normalizeAgencyBrandName(profile.agencyName)} (Shared Team)`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {workspaceOptions.map((ws) => (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => void onSwitchWorkspace(ws.id)}
                  className={`rounded-lg border-2 border-[#14121E] px-2.5 py-1 text-xs font-bold whitespace-nowrap ${
                    effectiveOwnerId === ws.id
                      ? 'bg-[#14121E] text-[#D7FF40]'
                      : 'bg-white text-[#14121E]'
                  }`}
                >
                  {ws.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {!isAuthenticated && (
          <div className="rounded-xl border-2 border-[#14121E] bg-[#FEF3C7] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs font-bold text-[#92400E]">
            <span>
              Connect Firebase first so your team invites sync live to the cloud and teammates can join from their own Mobile or PC devices.
            </span>
            <button
              type="button"
              onClick={() => void onSignIn()}
              className="studio-btn-primary px-3.5 py-1.5 text-xs shrink-0 w-full sm:w-auto justify-center"
            >
              <LogIn className="w-3.5 h-3.5" />
              Connect Firebase
            </button>
          </div>
        )}

        {/* Owner-Only Lock Notice for non-Owner views */}
        {!canEditAccess && (
          <div className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-3 flex items-center gap-2.5 text-xs font-bold text-[#14121E]">
            <Shield className="w-4 h-4 text-[#6D3BFF] shrink-0" />
            <span>
              Owner-Only Access Control: Only the <strong>Owner</strong> can add/remove members, edit roles, or change section permissions.
            </span>
          </div>
        )}

        {/* Invite Form (Owner Only) */}
        {canEditAccess && onCreateWorkspaceRole && (
          <form
            onSubmit={handleInviteTeammate}
            className="rounded-xl border-2 border-[#14121E] bg-[#FFFBF4] p-3.5 space-y-3"
          >
            {teamError && (
              <div
                role="alert"
                className="rounded-lg border-2 border-[#14121E] bg-[#FFE4E6] px-3 py-2 text-xs font-bold text-[#9F1239]"
              >
                {teamError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-3">
                <label htmlFor="team-member-name" className="block text-[11px] font-bold text-[#14121E] mb-1">
                  Teammate / Client Name *
                </label>
                <input
                  id="team-member-name"
                  type="text"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  placeholder="Rohan Verma"
                  className="studio-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-4">
                <label htmlFor="team-member-email" className="block text-[11px] font-bold text-[#14121E] mb-1">
                  Login Email (Google or Email) *
                </label>
                <input
                  id="team-member-email"
                  type="email"
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  placeholder="rohan@desimuchads.com"
                  className="studio-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="team-member-role" className="block text-[11px] font-bold text-[#14121E] mb-1">
                  Permission Role
                </label>
                <select
                  id="team-member-role"
                  value={memberRole}
                  onChange={(e) => setMemberRole(e.target.value as WorkspaceRoleType)}
                  className="studio-input w-full px-3 py-2 text-sm"
                >
                  {WORKSPACE_ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 flex items-end">
                <button type="submit" className="studio-btn-primary w-full py-2.5 text-xs justify-center">
                  Grant Access
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Active Team Members List */}
        {workspaceRoles.length > 0 ? (
          <div className="divide-y-2 divide-[#14121E]/10 rounded-xl border-2 border-[#14121E] overflow-hidden bg-white">
            {workspaceRoles.map((member) => {
              const memberSections =
                member.allowedSections && member.allowedSections.length > 0
                  ? member.allowedSections
                  : getDefaultSectionsForRole(member.role);
              const isExpanded = expandedMemberId === member.id;
              const isConfirmingRemove = confirmRemoveId === member.id;
              const roleLabel =
                WORKSPACE_ROLES.find((r) => r.value === member.role)?.label ?? member.role;
              const inviteMsg = buildTeamInviteMessage({
                memberName: member.name,
                memberEmail: member.email,
                agencyName: profile.agencyName,
                roleLabel,
                sectionCount: memberSections.length,
                inviteUrl: teamInviteUrl,
              });
              const inviteGmail = buildGmailComposeUrl(
                member.email,
                `Invitation: Join ${profile.agencyName} Live Workspace`,
                inviteMsg,
              );
              const inviteWhatsApp = buildWhatsAppInviteUrl(inviteMsg);
              return (
                <div key={member.id}>
                  <div className="p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-extrabold text-[#14121E]">
                          {member.name}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded border border-[#14121E] ${
                            member.status === 'active'
                              ? 'bg-[#CCFBF1] text-[#0F766E]'
                              : member.status === 'invited'
                                ? 'bg-[#FEF3C7] text-[#92400E]'
                                : 'bg-[#FFE4E6] text-[#9F1239]'
                          }`}
                        >
                          {member.status}
                        </span>
                        <span className="text-[11px] font-bold text-[#6D3BFF]">
                          {memberSections.length} sections
                        </span>
                      </div>
                      <div className="text-xs font-mono text-[#5B586B] truncate">{member.email}</div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canEditAccess && onUpdateWorkspaceRole && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedMemberId(isExpanded ? null : member.id)
                          }
                          className={`rounded-xl border-2 border-[#14121E] px-2.5 py-1.5 text-xs font-extrabold transition ${
                            isExpanded
                              ? 'bg-[#14121E] text-[#D7FF40]'
                              : 'bg-[#F5F2EB] text-[#14121E] hover:bg-[#D7FF40]'
                          }`}
                        >
                          {isExpanded ? 'Hide Access' : 'Edit Access'}
                        </button>
                      )}

                      {canEditAccess && onUpdateWorkspaceRole ? (
                        <select
                          aria-label={`Role for ${member.name}`}
                          value={member.role}
                          onChange={(e) => {
                            const nextRole = e.target.value as WorkspaceRoleType;
                            onUpdateWorkspaceRole(member.id, {
                              role: nextRole,
                              allowedSections: getDefaultSectionsForRole(nextRole),
                            });
                          }}
                          className="studio-input !w-auto !py-1.5 !px-2.5 text-xs font-bold"
                        >
                          {WORKSPACE_ROLES.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs font-bold text-[#14121E] px-2 py-1 rounded-lg bg-[#F5F2EB] border border-[#14121E]">
                          {roleLabel}
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleCopyMemberInvite(member.id, inviteMsg)}
                        className="studio-btn-outline px-2.5 py-1.5 text-xs"
                      >
                        {copiedMemberId === member.id ? (
                          <Check className="w-3.5 h-3.5 text-[#0F766E]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedMemberId === member.id ? 'Copied' : 'Copy'}
                      </button>

                      <a
                        href={inviteWhatsApp}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="studio-btn-outline px-2.5 py-1.5 text-xs"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-[#0F766E]" />
                        WhatsApp
                      </a>

                      <a
                        href={inviteGmail}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="studio-btn-outline px-2.5 py-1.5 text-xs"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Email
                      </a>

                      {canEditAccess && onUpdateWorkspaceRole && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateWorkspaceRole(member.id, {
                              status: member.status === 'revoked' ? 'active' : 'revoked',
                            })
                          }
                          className="studio-btn-outline px-2.5 py-1.5 text-xs"
                        >
                          {member.status === 'revoked' ? 'Reactivate' : 'Revoke'}
                        </button>
                      )}

                      {canEditAccess && onDeleteWorkspaceRole && (
                        isConfirmingRemove ? (
                          <div className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#FFE4E6] px-2 py-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteWorkspaceRole(member.id);
                                setConfirmRemoveId(null);
                              }}
                              className="rounded border border-[#14121E] bg-[#E11D48] px-2 py-0.5 text-[11px] font-extrabold text-white"
                            >
                              Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveId(null)}
                              className="rounded border border-[#14121E] bg-white px-2 py-0.5 text-[11px] font-bold text-[#14121E]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(member.id)}
                            aria-label={`Remove team access for ${member.name}`}
                            className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E] hover:bg-[#FFE4E6] hover:text-[#9F1239]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  {isExpanded && canEditAccess && onUpdateWorkspaceRole && (
                    <div className="border-t-2 border-[#14121E]/15 bg-[#FAF7F0] p-3.5 space-y-3">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#5B586B]">
                            Allowed ERP Sections ({memberSections.length})
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateWorkspaceRole(member.id, {
                                  allowedSections: ALL_ASSIGNABLE_SECTIONS.map((s) => s.id),
                                })
                              }
                              className="text-[11px] font-extrabold text-[#6D3BFF] hover:underline"
                            >
                              All Sections
                            </button>
                            <span className="text-[#5B586B]">·</span>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateWorkspaceRole(member.id, {
                                  allowedSections: getDefaultSectionsForRole(member.role),
                                })
                              }
                              className="text-[11px] font-extrabold text-[#14121E] hover:underline"
                            >
                              Role Default
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                          {ALL_ASSIGNABLE_SECTIONS.map((sec) => {
                            const enabled = memberSections.includes(sec.id);
                            return (
                              <button
                                key={sec.id}
                                type="button"
                                onClick={() => toggleMemberSection(member, sec.id)}
                                aria-pressed={enabled}
                                className={`flex items-center gap-2 rounded-xl border-2 px-2.5 py-1.5 text-left text-xs font-bold transition ${
                                  enabled
                                    ? 'border-[#14121E] bg-[#D7FF40] text-[#14121E]'
                                    : 'border-[#14121E]/20 bg-white text-[#5B586B] hover:border-[#14121E]'
                                }`}
                              >
                                {enabled ? (
                                  <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <Square className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span className="truncate">{sec.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {clients.length > 0 && (
                        <div className="space-y-1.5 pt-2 border-t border-[#14121E]/10">
                          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#5B586B]">
                            Assigned Client Brands ({member.assignedClientIds.length})
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {clients.map((cli) => {
                              const picked = member.assignedClientIds.includes(cli.id);
                              return (
                                <button
                                  key={cli.id}
                                  type="button"
                                  onClick={() => toggleMemberClient(member, cli.id)}
                                  aria-pressed={picked}
                                  className={`rounded-lg border-2 px-2.5 py-1 text-xs font-bold transition ${
                                    picked
                                      ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                                      : 'border-[#14121E]/25 bg-white text-[#14121E] hover:border-[#14121E]'
                                  }`}
                                >
                                  {cli.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#F5F2EB]/60 p-4 text-center text-xs text-[#5B586B]">
            No team members added yet. Add a teammate&apos;s Google or Email login above to share live Firebase access.
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Agency Profile Form */}
        <form onSubmit={handleSave} className="studio-card p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-extrabold text-[#14121E]">
              Agency Identity &amp; Defaults
            </h2>
            {savedBanner && (
              <span className="text-xs font-bold px-2.5 py-1 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] text-[#14121E]">
                Saved to Cloud!
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">Agency Name</label>
              <input
                type="text"
                disabled={!canManageTeam}
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
                className="studio-input w-full px-3 py-2 text-sm disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Owner Display Name
              </label>
              <input
                type="text"
                disabled={!isOwnWorkspace}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="studio-input w-full px-3 py-2 text-sm disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Default Currency
              </label>
              <select
                disabled={!canManageTeam}
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="studio-input w-full px-3 py-2 text-sm disabled:opacity-60"
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="CAD">CAD ($)</option>
                <option value="AUD">AUD ($)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Default Tax Rate (%)
              </label>
              <input
                type="number"
                disabled={!canManageTeam}
                min="0"
                max="50"
                step="0.1"
                value={defaultTaxRate}
                onChange={(e) => setDefaultTaxRate(e.target.value)}
                className="studio-input w-full px-3 py-2 text-sm font-mono disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Target Team Utilization (%)
              </label>
              <input
                type="number"
                disabled={!canManageTeam}
                min="0"
                max="100"
                value={targetUtilization}
                onChange={(e) => setTargetUtilization(e.target.value)}
                className="studio-input w-full px-3 py-2 text-sm font-mono disabled:opacity-60"
              />
            </div>
          </div>

          {canManageTeam && (
            <button type="submit" className="studio-btn-primary px-5 py-2.5 text-xs w-full sm:w-auto justify-center">
              <Save className="w-4 h-4" />
              Save Agency Settings
            </button>
          )}
        </form>

        {/* Firebase Spark Cloud & Data Portability */}
        <div className="space-y-5">
          <div className="studio-card p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud className="w-5 h-5 text-[#7C3AED]" />
                <h2 className="font-display text-lg font-extrabold text-[#14121E]">
                  Firebase Cloud Sync (Free Tier)
                </h2>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider ${
                  !isOnline
                    ? 'text-[#B45309]'
                    : isAuthenticated && syncState === 'live'
                      ? 'text-[#0F766E]'
                      : isAuthenticated && (syncState === 'saving' || syncState === 'connecting')
                        ? 'text-[#6D3BFF]'
                        : 'text-[#B45309]'
                }`}
              >
                {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                {!isOnline
                  ? 'Offline (Queued)'
                  : !isAuthenticated
                    ? 'Local Browser'
                    : syncState === 'live'
                      ? `Live Sync${lastSyncedAt ? ` · ${formatRelativeActivityTime(lastSyncedAt)}` : ''}`
                      : syncState === 'saving' || syncState === 'connecting'
                        ? 'Syncing...'
                        : syncState === 'unverified_email'
                          ? 'Verify Email'
                          : 'Cloud Attention'}
              </span>
            </div>

            <p className="text-xs text-[#5B586B]">
              {isAuthenticated
                ? `Signed in as ${userEmail}. All 22 Firestore collections + live team permissions are synced in real time across Mobile & PC with multi-tab offline persistence.`
                : 'Currently storing changes in your browser. Connect Firebase with Google or Email to sync all 22 ERP collections and team permissions live across devices.'}
            </p>

            {isAuthenticated && canEditWorkspace && localPendingCount > 0 && onSyncLocalToCloud && (
              <div className="rounded-xl border-2 border-[#14121E] bg-[#D7FF40]/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <span className="text-xs font-bold text-[#14121E]">
                  Found {localPendingCount} local browser record{localPendingCount === 1 ? '' : 's'} not yet uploaded to cloud.
                </span>
                <button
                  type="button"
                  disabled={syncingLocal}
                  onClick={() => void onSyncLocalToCloud()}
                  className="studio-btn-primary px-3.5 py-1.5 text-xs shrink-0"
                >
                  <Database className="w-3.5 h-3.5" />
                  {syncingLocal ? 'Uploading...' : 'Sync Local Records to Firebase'}
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 tabular-nums">
              <div className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-3">
                <div className="text-[10px] font-bold uppercase text-[#5B586B]">
                  Session Reads / 50k
                </div>
                <div className="font-display text-lg font-extrabold text-[#14121E] mt-0.5">
                  {quota.reads} <span className="text-xs text-[#5B586B]">({readPct}%)</span>
                </div>
              </div>
              <div className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-3">
                <div className="text-[10px] font-bold uppercase text-[#5B586B]">
                  Session Writes / 20k
                </div>
                <div className="font-display text-lg font-extrabold text-[#14121E] mt-0.5">
                  {quota.writes} <span className="text-xs text-[#5B586B]">({writePct}%)</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isAuthenticated ? (
                <>
                  {onForceRefresh && (
                    <button
                      type="button"
                      disabled={refreshingSync}
                      onClick={() => void handleForceRefreshClick()}
                      className="studio-btn-pop px-3.5 py-2 text-xs disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshingSync ? 'animate-spin' : ''}`} />
                      {refreshingSync ? 'Re-Syncing...' : 'Force Sync Now'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void onSignOut()}
                    className="studio-btn-outline px-3.5 py-2 text-xs"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  className="studio-btn-primary px-4 py-2 text-xs"
                >
                  <LogIn className="w-4 h-4" />
                  Connect Firebase Cloud
                </button>
              )}

              {canManageTeam &&
                (!confirmClear ? (
                  <button
                    type="button"
                    disabled={clearingData}
                    onClick={() => setConfirmClear(true)}
                    className="studio-btn-outline px-3.5 py-2 text-xs text-[#9F1239] hover:bg-[#FFE4E6] disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear All Data
                  </button>
                ) : (
                  <div className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] px-2.5 py-1.5">
                    <span className="text-[11px] font-bold text-[#9F1239]">
                      Erase all records?
                    </span>
                    <button
                      type="button"
                      disabled={clearingData}
                      onClick={async () => {
                        await onClearAllData();
                        setConfirmClear(false);
                      }}
                      className="rounded-lg border border-[#14121E] bg-[#E11D48] px-2.5 py-1 text-[11px] font-extrabold text-white hover:brightness-95 disabled:opacity-50"
                    >
                      {clearingData ? 'Clearing...' : 'Confirm Clear'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="rounded-lg border border-[#14121E] bg-white px-2 py-1 text-[11px] font-bold text-[#14121E]"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
            </div>
          </div>

          <div className="studio-card p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#6D3BFF]" />
                <h2 className="font-display text-base font-extrabold text-[#14121E]">
                  {canManageTeam ? 'Active Workspace Role Preview' : 'Your Assigned Team Role'}
                </h2>
              </div>
              <PWAInstallButton showWhenInstalled />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {WORKSPACE_ROLES.map((r) => {
                const disabled = !canManageTeam && r.value !== activeRole;
                return (
                  <button
                    key={r.value}
                    type="button"
                    disabled={disabled}
                    onClick={() => onChangeActiveRole(r.value)}
                    className={`rounded-xl border-2 border-[#14121E] p-2.5 text-left transition disabled:opacity-40 disabled:cursor-not-allowed ${
                      activeRole === r.value
                        ? 'bg-[#14121E] text-[#D7FF40]'
                        : 'bg-[#F5F2EB] text-[#14121E] hover:bg-[#FFFBF4]'
                    }`}
                  >
                    <div className="text-xs font-extrabold">{r.label}</div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        activeRole === r.value ? 'text-white/80' : 'text-[#5B586B]'
                      }`}
                    >
                      {r.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <MicPermissionSettingsCard />

          <div className="studio-card p-4 sm:p-5 space-y-3">
            <h2 className="font-display text-base font-extrabold text-[#14121E]">
              Google Workspace Sync &amp; Data Backups
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadExport(
                    'agency-schedule.ics',
                    buildIcsCalendar(tasks, leaveRequests, profile.agencyName),
                    'text/calendar;charset=utf-8;',
                  )
                }
                className="studio-btn-pop px-3.5 py-2 text-xs"
              >
                <Calendar className="w-3.5 h-3.5" />
                Export Calendar (.ics)
              </button>
              <button
                type="button"
                onClick={exportClientsCsv}
                className="studio-btn-outline px-3.5 py-2 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                Export Clients CSV
              </button>
              {activeRole !== 'creative_media' && (
                <button
                  type="button"
                  onClick={exportFinancialReportCsv}
                  className="studio-btn-outline px-3.5 py-2 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Financial &amp; P&amp;L CSV
                </button>
              )}
              <button
                type="button"
                onClick={exportFullJsonBackup}
                className="studio-btn-outline px-3.5 py-2 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                Full JSON Snapshot
              </button>
              {onImportWorkspaceBackup && canManageTeam && (
                <>
                  <input
                    ref={backupInputRef}
                    type="file"
                    accept=".json,application/json"
                    aria-label="Upload JSON workspace backup"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setBackupError(null);
                      const reader = new FileReader();
                      reader.onload = () => {
                        const text = typeof reader.result === 'string' ? reader.result : '';
                        const parsed = parseWorkspaceBackupJson(
                          text,
                          effectiveOwnerId,
                          userEmail ?? profile.email,
                        );
                        if (parsed.ok) {
                          setPendingBackup({
                            dataset: parsed.dataset,
                            summary: parsed.summary,
                            fileName: file.name,
                          });
                        } else {
                          setPendingBackup(null);
                          setBackupError(parsed.error);
                        }
                      };
                      reader.onerror = () => {
                        setPendingBackup(null);
                        setBackupError('Could not read the selected file.');
                      };
                      reader.readAsText(file);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => backupInputRef.current?.click()}
                    className="studio-btn-outline px-3.5 py-2 text-xs"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import JSON Backup
                  </button>
                </>
              )}
            </div>

            {backupError && (
              <div
                role="alert"
                className="rounded-xl border-2 border-[#E11D48] bg-[#FFF1F2] px-3.5 py-2.5 text-xs font-bold text-[#9F1239]"
              >
                {backupError}
              </div>
            )}

            {pendingBackup && onImportWorkspaceBackup && (
              <div className="rounded-xl border-2 border-[#14121E] bg-[#ECFDF5] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-display text-xs font-extrabold uppercase tracking-wider text-[#065F46]">
                      Ready to Restore: {pendingBackup.fileName}
                    </div>
                    <div className="text-xs font-medium text-[#14121E] mt-0.5">
                      {pendingBackup.summary.agencyName} ({pendingBackup.summary.currency}) ·{' '}
                      <strong>{pendingBackup.summary.totalRecords}</strong> total records (
                      {pendingBackup.summary.counts.clients} clients,{' '}
                      {pendingBackup.summary.counts.leadContacts} leads,{' '}
                      {pendingBackup.summary.counts.deals} deals,{' '}
                      {pendingBackup.summary.counts.invoices} invoices,{' '}
                      {pendingBackup.summary.counts.recurringExpenses} recurring,{' '}
                      {pendingBackup.summary.counts.calendarEvents} calendar)
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={restoringBackup}
                    onClick={async () => {
                      setRestoringBackup(true);
                      setBackupError(null);
                      try {
                        await onImportWorkspaceBackup(
                          pendingBackup.dataset,
                          pendingBackup.summary,
                        );
                        setPendingBackup(null);
                      } catch {
                        setBackupError('Failed to apply workspace backup. Please try again.');
                      } finally {
                        setRestoringBackup(false);
                      }
                    }}
                    className="studio-btn-primary px-3.5 py-1.5 text-xs disabled:opacity-60"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {restoringBackup ? 'Restoring...' : 'Confirm & Restore'}
                  </button>
                  <button
                    type="button"
                    disabled={restoringBackup}
                    onClick={() => setPendingBackup(null)}
                    className="studio-btn-outline px-3 py-1.5 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Owner-Only System Health & Diagnostics */}
        {canManageTeam && (
          <SystemHealthDiagnosticsCard
            workspaceOwnerId={effectiveOwnerId}
            isAuthenticated={isAuthenticated}
            userEmail={userEmail}
            emailVerified={emailVerified}
            resolvedRole={activeRole}
            onExportFullBackup={onExportFullBackup ?? exportFullJsonBackup}
          />
        )}
      </div>
    </div>
  );
}

function MicPermissionSettingsCard() {
  const {
    permission,
    requesting,
    error,
    bannerDismissed,
    requestPermission,
    refreshPermission,
    resetBanner,
  } = useMicPermission();
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const handleEnable = async () => {
    setStatusNote(null);
    const ok = await requestPermission();
    if (ok) {
      setStatusNote('Microphone access enabled. Voice input is ready across call notes and dictation.');
    }
  };

  const badgeClass =
    permission === 'granted'
      ? 'border-[#0F766E]/40 bg-[#CCFBF1] text-[#0F766E]'
      : permission === 'denied'
        ? 'border-[#E11D48] bg-[#FFE4E6] text-[#9F1239]'
        : permission === 'unsupported'
          ? 'border-[#14121E]/25 bg-[#F5F2EB] text-[#5B586B]'
          : 'border-[#14121E] bg-[#D7FF40] text-[#14121E]';

  const badgeLabel =
    permission === 'granted'
      ? 'Allowed'
      : permission === 'denied'
        ? 'Blocked'
        : permission === 'unsupported'
          ? 'Unavailable'
          : 'Ask on Tap';

  return (
    <div className="studio-card p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {permission === 'denied' ? (
            <MicOff className="w-4 h-4 text-[#E11D48]" />
          ) : (
            <Mic className="w-4 h-4 text-[#7C3AED]" />
          )}
          <h2 className="font-display text-base font-extrabold text-[#14121E]">
            Microphone &amp; Voice Input
          </h2>
        </div>
        <span className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[11px] font-extrabold ${badgeClass}`}>
          {badgeLabel}
        </span>
      </div>

      <p className="text-xs font-medium text-[#5B586B] leading-relaxed">
        Grant microphone access on your mobile phone or desktop browser to record call notes and use instant voice dictation directly inside CRM, Tasks, and Discuss.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {permission !== 'granted' && (
          <button
            type="button"
            disabled={requesting || permission === 'unsupported'}
            onClick={() => void handleEnable()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#7C3AED] px-3.5 py-2 text-xs font-extrabold text-white shadow-[2px_2px_0_#14121E] hover:brightness-105 disabled:opacity-50"
          >
            {requesting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4" />}
            <span>{requesting ? 'Requesting...' : permission === 'denied' ? 'Retry Mic Access' : 'Enable Microphone'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => void refreshPermission()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-white px-3 py-2 text-xs font-extrabold text-[#14121E] hover:bg-[#F5F2EB]"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Check Status</span>
        </button>

        {bannerDismissed && permission === 'prompt' && (
          <button
            type="button"
            onClick={() => {
              resetBanner();
              setStatusNote('Mobile microphone prompt banner re-enabled.');
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-3 py-2 text-xs font-extrabold text-[#14121E] hover:bg-[#D7FF40]"
          >
            Show Mobile Prompt Again
          </button>
        )}
      </div>

      {statusNote && (
        <div className="rounded-lg border border-[#0F766E]/40 bg-[#CCFBF1] px-2.5 py-1.5 text-[11px] font-bold text-[#0F766E]">
          {statusNote}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#E11D48] bg-[#FFE4E6] px-2.5 py-1.5 text-[11px] font-bold text-[#9F1239]"
        >
          {error}
        </div>
      )}
    </div>
  );
}

