import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  Briefcase,
  Check,
  Clock,
  Copy,
  FileSpreadsheet,
  FolderKanban,
  KeyRound,
  LifeBuoy,
  Megaphone,
  MessageSquare,
  Receipt,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  Campaign,
  ChatterLog,
  Client,
  CurrencyCode,
  Deal,
  DeliverableTask,
  FollowUpReminder,
  HelpdeskTicket,
  Invoice,
  LeadContact,
  Quotation,
  TimeEntry,
} from '../types/erp';
import type { ErpDataset } from '../data/demoSeed';
import { formatCurrency } from '../utils/erpCalculations';
import {
  findOwnerDossierByQuery,
  getEffectiveUniqueCode,
  type OwnerRecordDossier,
} from '../utils/uniqueIdLookup';
import { Modal } from './Modal';

interface OwnerUniqueIdLookupModalProps {
  open: boolean;
  onClose: () => void;
  initialQuery?: string;
  currency: CurrencyCode;
  clients: Client[];
  deals: Deal[];
  quotations: Quotation[];
  campaigns: Campaign[];
  tasks: DeliverableTask[];
  timeEntries: TimeEntry[];
  invoices: Invoice[];
  tickets: HelpdeskTicket[];
  chatterLogs: ChatterLog[];
  leadContacts: LeadContact[];
  followUpReminders: FollowUpReminder[];
  onOpenClient360?: (clientId: string) => void;
  onNotify?: (msg: string) => void;
}

export function OwnerUniqueIdLookupModal({
  open,
  onClose,
  initialQuery = '',
  currency,
  clients,
  deals,
  quotations,
  campaigns,
  tasks,
  timeEntries,
  invoices,
  tickets,
  chatterLogs,
  leadContacts,
  followUpReminders,
  onOpenClient360,
  onNotify,
}: OwnerUniqueIdLookupModalProps) {
  const [lookupQuery, setLookupQuery] = useState(initialQuery);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setLookupQuery(initialQuery);
      setSelectedCode(null);
    }
  }, [open, initialQuery]);

  const datasetForLookup = useMemo<ErpDataset>(
    () =>
      ({
        clients,
        deals,
        quotations,
        campaigns,
        tasks,
        timeEntries,
        invoices,
        tickets,
        chatterLogs,
        leadContacts,
        followUpReminders,
        profile: {
          id: 'owner',
          agencyName: 'Desi Muchads',
          displayName: 'Owner',
          email: '',
          currency,
          defaultTaxRate: 18,
          targetUtilization: 78,
        },
        teamMembers: [],
        automations: [],
        leaveRequests: [],
        expenses: [],
        knowledgeDocs: [],
        workspaceRoles: [],
        utmLinks: [],
        creativeAssets: [],
        mediaPlans: [],
        calendarEvents: [],
        recurringExpenses: [],
        employeeProfiles: [],
        salesPerformance: [],
      } as unknown as ErpDataset),
    [
      clients,
      deals,
      quotations,
      campaigns,
      tasks,
      timeEntries,
      invoices,
      tickets,
      chatterLogs,
      leadContacts,
      followUpReminders,
      currency,
    ],
  );

  const matches = useMemo(
    () => findOwnerDossierByQuery(lookupQuery, datasetForLookup),
    [lookupQuery, datasetForLookup],
  );

  const activeDossier: OwnerRecordDossier | null = useMemo(() => {
    if (matches.length === 0) return null;
    if (selectedCode) {
      return matches.find((m) => m.primaryCode === selectedCode) ?? matches[0];
    }
    return matches[0];
  }, [matches, selectedCode]);

  // Quick suggestions showing recent Clients + Deals with their Unique IDs
  const quickIdChips = useMemo(() => {
    const items: Array<{ code: string; label: string; kind: 'CL' | 'PL' }> = [];
    for (const c of clients.slice(0, 6)) {
      items.push({ code: getEffectiveUniqueCode('CL', c), label: c.name, kind: 'CL' });
    }
    for (const d of deals.slice(0, 6)) {
      items.push({ code: getEffectiveUniqueCode('PL', d), label: d.companyName, kind: 'PL' });
    }
    return items;
  }, [clients, deals]);

  const handleCopyCode = (code: string) => {
    void navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    onNotify?.(`Copied Unique ID: ${code}`);
    window.setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 1500);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Owner Unique ID Full Dossier Lookup"
      subtitle="Search any DM-CL-XXXX client ID or DM-PL-XXXX sales pipeline ID to inspect every linked detail, invoice, quote, task, and call note."
    >
      <div className="space-y-4">
        {/* Search Input + Quick Jump */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-3 py-2 text-xs font-extrabold text-[#14121E] hover:bg-[#D7FF40] shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#58546B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                autoFocus
                value={lookupQuery}
                onChange={(e) => {
                  setLookupQuery(e.target.value);
                  setSelectedCode(null);
                }}
                placeholder="Enter Unique ID (e.g., DM-CL-4821 or DM-PL-9104), name, email, or phone..."
                aria-label="Owner Unique ID lookup search"
                className="studio-input w-full !pl-9 !py-2 text-xs font-mono font-bold"
              />
            </div>
          </div>

          {quickIdChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#58546B]">
                Recent IDs:
              </span>
              {quickIdChips.map((chip) => (
                <button
                  key={`${chip.kind}-${chip.code}`}
                  type="button"
                  onClick={() => {
                    setLookupQuery(chip.code);
                    setSelectedCode(chip.code);
                  }}
                  className={`inline-flex items-center gap-1 rounded-md border border-[#14121E] px-2 py-0.5 text-[10px] font-mono font-extrabold transition ${
                    activeDossier?.primaryCode === chip.code
                      ? 'bg-[#14121E] text-[#D7FF40]'
                      : 'bg-white text-[#14121E] hover:bg-[#D7FF40]/40'
                  }`}
                >
                  <KeyRound className="w-2.5 h-2.5" />
                  <span>{chip.code}</span>
                  <span className="font-sans font-semibold text-[#58546B] truncate max-w-[110px]">
                    {chip.label}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Multiple matches selector */}
        {matches.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-2">
            <span className="text-[11px] font-extrabold text-[#14121E] mr-1">
              {matches.length} matches:
            </span>
            {matches.map((m) => (
              <button
                key={`${m.recordKind}-${m.primaryCode}`}
                type="button"
                onClick={() => setSelectedCode(m.primaryCode)}
                className={`rounded-lg border border-[#14121E] px-2.5 py-1 text-[11px] font-mono font-bold ${
                  activeDossier?.primaryCode === m.primaryCode
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'bg-white text-[#14121E]'
                }`}
              >
                {m.primaryCode} · {m.displayName}
              </button>
            ))}
          </div>
        )}

        {/* Active Full Dossier View */}
        {!lookupQuery.trim() ? (
          <div className="rounded-2xl border-2 border-dashed border-[#14121E]/25 bg-[#FFFDF8] p-8 text-center space-y-1.5">
            <KeyRound className="w-7 h-7 text-[#7C3AED] mx-auto" />
            <p className="font-display text-sm font-extrabold text-[#14121E]">
              Enter a Unique Client or Pipeline ID above
            </p>
            <p className="text-xs text-[#58546B]">
              Every client account has a <span className="font-mono font-bold">DM-CL-XXXX</span> ID and every pipeline opportunity has a{' '}
              <span className="font-mono font-bold">DM-PL-XXXX</span> ID. Click any badge above or type to inspect the complete dossier.
            </p>
          </div>
        ) : !activeDossier ? (
          <div className="rounded-2xl border-2 border-[#14121E] bg-[#FFE4E6]/60 p-6 text-center space-y-1">
            <p className="font-display text-sm font-extrabold text-[#9F1239]">
              No record matched &ldquo;{lookupQuery}&rdquo;
            </p>
            <p className="text-xs text-[#58546B]">
              Double-check the DM-CL-XXXX / DM-PL-XXXX code or try searching by company name, contact name, email, or phone.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Dossier Identity Banner */}
            <div className="rounded-2xl border-2 border-[#14121E] bg-[#14121E] text-white p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#D7FF40] px-2 py-0.5 font-mono text-xs font-extrabold text-[#14121E]">
                      {activeDossier.primaryCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(activeDossier.primaryCode)}
                      aria-label={`Copy ID ${activeDossier.primaryCode}`}
                      className="rounded border border-white/30 bg-white/10 p-1 text-white hover:bg-white/20"
                    >
                      {copiedCode === activeDossier.primaryCode ? (
                        <Check className="w-3 h-3 text-[#D7FF40]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                    <span className="rounded-md border border-white/25 bg-white/10 px-2 py-0.5 text-[10px] font-extrabold uppercase">
                      {activeDossier.recordKind === 'client' ? 'Client Account' : 'Sales Pipeline Deal'}
                    </span>
                  </div>
                  <h3 className="font-display text-xl font-extrabold text-white mt-1.5">
                    {activeDossier.displayName}
                  </h3>
                </div>

                {activeDossier.client && onOpenClient360 && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenClient360(activeDossier.client!.id);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#D7FF40] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:brightness-95"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Open Full 360° Editor
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-white/15">
                <div className="rounded-xl bg-white/10 p-2.5">
                  <div className="text-[10px] uppercase font-bold text-white/70">Total Invoiced</div>
                  <div className="font-mono text-sm font-extrabold text-[#D7FF40]">
                    {formatCurrency(activeDossier.totalInvoiced, currency)}
                  </div>
                </div>
                <div className="rounded-xl bg-white/10 p-2.5">
                  <div className="text-[10px] uppercase font-bold text-white/70">Paid Collected</div>
                  <div className="font-mono text-sm font-extrabold text-[#34D399]">
                    {formatCurrency(activeDossier.totalCollected, currency)}
                  </div>
                </div>
                <div className="rounded-xl bg-white/10 p-2.5">
                  <div className="text-[10px] uppercase font-bold text-white/70">Logged Hours</div>
                  <div className="font-mono text-sm font-extrabold text-white">
                    {activeDossier.totalLoggedHours}h
                  </div>
                </div>
                <div className="rounded-xl bg-white/10 p-2.5">
                  <div className="text-[10px] uppercase font-bold text-white/70">Active Stage / Status</div>
                  <div className="text-xs font-extrabold text-white capitalize">
                    {activeDossier.client?.status ?? activeDossier.primaryDeal?.stage ?? '—'}
                  </div>
                </div>
              </div>
            </div>

            {/* Client & Deal Primary Details */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activeDossier.client && (
                <div className="rounded-xl border-2 border-[#14121E] bg-white p-3.5 space-y-1.5 text-xs">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#7C3AED]">
                    Client Profile &amp; Retainer
                  </div>
                  <p>
                    <strong>Contact:</strong> {activeDossier.client.contactName} (
                    {activeDossier.client.contactEmail || '—'} ·{' '}
                    {activeDossier.client.contactPhone || 'No phone'})
                  </p>
                  <p>
                    <strong>Industry:</strong> {activeDossier.client.industry} ·{' '}
                    <strong>Manager:</strong> {activeDossier.client.accountManager}
                  </p>
                  <p>
                    <strong>Retainer:</strong>{' '}
                    {formatCurrency(activeDossier.client.monthlyRetainer, currency)} /{' '}
                    {activeDossier.client.billingCycle} ({activeDossier.client.retainerHours}h) ·{' '}
                    <strong>Renewal:</strong> {activeDossier.client.renewalDate || 'TBD'}
                  </p>
                  {activeDossier.client.gstin && (
                    <p className="font-mono">
                      <strong>GSTIN:</strong> {activeDossier.client.gstin}
                    </p>
                  )}
                  {activeDossier.client.billingAddress && (
                    <p>
                      <strong>Address:</strong> {activeDossier.client.billingAddress}
                    </p>
                  )}
                  {activeDossier.client.notes && (
                    <p className="rounded-lg bg-[#F5F2EB] p-2 text-[#58546B]">
                      {activeDossier.client.notes}
                    </p>
                  )}
                </div>
              )}

              {activeDossier.primaryDeal && (
                <div className="rounded-xl border-2 border-[#14121E] bg-white p-3.5 space-y-1.5 text-xs">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0D9488] flex items-center justify-between">
                    <span>Pipeline Opportunity Details</span>
                    <span className="font-mono text-[#14121E]">
                      {getEffectiveUniqueCode('PL', activeDossier.primaryDeal)}
                    </span>
                  </div>
                  <p>
                    <strong>Title:</strong> {activeDossier.primaryDeal.title}
                  </p>
                  <p>
                    <strong>Stage:</strong>{' '}
                    <span className="uppercase font-bold">{activeDossier.primaryDeal.stage}</span> (
                    {activeDossier.primaryDeal.probability}% prob) ·{' '}
                    <strong>Value:</strong>{' '}
                    {formatCurrency(activeDossier.primaryDeal.value, currency)}/mo
                  </p>
                  <p>
                    <strong>Contact:</strong> {activeDossier.primaryDeal.contactName} (
                    {activeDossier.primaryDeal.contactEmail || '—'})
                  </p>
                  <p>
                    <strong>Services:</strong>{' '}
                    {activeDossier.primaryDeal.serviceLines.join(', ') || 'Agency Retainer'}
                  </p>
                  {activeDossier.primaryDeal.notes && (
                    <p className="rounded-lg bg-[#F5F2EB] p-2 text-[#58546B]">
                      {activeDossier.primaryDeal.notes}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Linked Records Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl border-2 border-[#14121E] bg-[#FFFDF8] p-3 space-y-1.5">
                <div className="font-extrabold flex items-center gap-1.5 text-[#14121E]">
                  <Receipt className="w-3.5 h-3.5 text-[#0D9488]" />
                  Invoices ({activeDossier.invoices.length}) &amp; Quotes ({activeDossier.quotations.length})
                </div>
                {activeDossier.invoices.slice(0, 3).map((inv) => (
                  <div key={inv.id} className="flex justify-between font-mono text-[11px]">
                    <span className="truncate">{inv.invoiceNumber}</span>
                    <span>
                      {formatCurrency(inv.totalAmount, currency)} ({inv.status})
                    </span>
                  </div>
                ))}
                {activeDossier.quotations.slice(0, 2).map((q) => (
                  <div key={q.id} className="flex justify-between font-mono text-[11px] text-[#58546B]">
                    <span className="truncate">{q.quoteNumber}</span>
                    <span>{q.status}</span>
                  </div>
                ))}
                {activeDossier.invoices.length === 0 && activeDossier.quotations.length === 0 && (
                  <p className="text-[#58546B]">No invoices or quotes yet.</p>
                )}
              </div>

              <div className="rounded-xl border-2 border-[#14121E] bg-[#FFFDF8] p-3 space-y-1.5">
                <div className="font-extrabold flex items-center gap-1.5 text-[#14121E]">
                  <FolderKanban className="w-3.5 h-3.5 text-[#7C3AED]" />
                  Campaigns ({activeDossier.campaigns.length}) &amp; Tasks ({activeDossier.tasks.length})
                </div>
                {activeDossier.campaigns.slice(0, 2).map((c) => (
                  <div key={c.id} className="truncate text-[11px] font-semibold">
                    • {c.name} ({c.channel} · {c.status})
                  </div>
                ))}
                {activeDossier.tasks.slice(0, 3).map((t) => (
                  <div key={t.id} className="truncate text-[11px] text-[#58546B]">
                    ✓ {t.title} ({t.status})
                  </div>
                ))}
                {activeDossier.campaigns.length === 0 && activeDossier.tasks.length === 0 && (
                  <p className="text-[#58546B]">No campaigns or tasks linked.</p>
                )}
              </div>

              <div className="rounded-xl border-2 border-[#14121E] bg-[#FFFDF8] p-3 space-y-1.5">
                <div className="font-extrabold flex items-center gap-1.5 text-[#14121E]">
                  <BellRing className="w-3.5 h-3.5 text-[#D97706]" />
                  Reminders ({activeDossier.reminders.length}) &amp; Chatter ({activeDossier.chatterLogs.length})
                </div>
                {activeDossier.reminders.slice(0, 2).map((r) => (
                  <div key={r.id} className="text-[11px] text-[#14121E]">
                    <span className="font-mono font-bold">{r.followUpDate} {r.followUpTime}:</span>{' '}
                    <span className="text-[#58546B]">{r.clientRemarks || 'Scheduled follow-up'}</span>
                  </div>
                ))}
                {activeDossier.chatterLogs.slice(0, 2).map((l) => (
                  <div key={l.id} className="truncate text-[11px] text-[#58546B]">
                    <MessageSquare className="w-3 h-3 inline mr-1" />
                    {l.author}: {l.message}
                  </div>
                ))}
                {activeDossier.reminders.length === 0 &&
                  activeDossier.chatterLogs.length === 0 &&
                  activeDossier.matchingLeads.length === 0 && (
                    <p className="text-[#58546B]">No reminders or call notes yet.</p>
                  )}
                {activeDossier.matchingLeads.slice(0, 1).map((lc) => (
                  <div key={lc.id} className="text-[11px] font-semibold text-[#6D28D9]">
                    Lead Sheet Source: {lc.area || '—'} · {lc.phone || '—'}
                  </div>
                ))}
              </div>
            </div>

            {activeDossier.tickets.length > 0 && (
              <div className="rounded-xl border-2 border-[#14121E] bg-white p-3 text-xs flex flex-wrap items-center gap-2">
                <LifeBuoy className="w-3.5 h-3.5 text-[#FF5C35]" />
                <strong>Helpdesk Tickets ({activeDossier.tickets.length}):</strong>
                {activeDossier.tickets.map((tk) => (
                  <span
                    key={tk.id}
                    className="rounded border border-[#14121E] bg-[#F5F2EB] px-2 py-0.5 text-[11px] font-bold"
                  >
                    {tk.subject} ({tk.stage})
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
