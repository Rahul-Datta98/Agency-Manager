import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Copy,
  FileSignature,
  KanbanSquare,
  Mail,
  RefreshCw,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type {
  Campaign,
  Client,
  CurrencyCode,
  Deal,
  DeliverableTask,
  DeliverableType,
  KnowledgeCategory,
  KnowledgeDoc,
  Quotation,
  TimeEntry,
} from '../types/erp';
import {
  CAMPAIGN_CHANNELS,
  DELIVERABLE_TYPES,
  KNOWLEDGE_CATEGORIES,
  SERVICE_LINE_OPTIONS,
} from '../types/erp';
import { buildGmailComposeUrl, formatCurrency } from '../utils/erpCalculations';
import { getClientAuthHeaders, reportApiDiagnosticError } from '../lib/apiClient';

interface AiProposalResult {
  title: string;
  executiveSummary: string;
  lineItems: string[];
  suggestedRetainer: number;
  suggestedSetupFee: number;
  timelineNotes: string;
}

interface AiReportResult {
  subjectLine: string;
  executiveSummary: string;
  wins: string[];
  watchouts: string[];
  nextMonthPriorities: string[];
  emailBody: string;
}

interface AiCreativeResult {
  title: string;
  summary: string;
  deliverableType: string;
  category: string;
  bodyMarkdown: string;
  hooks: string[];
}

interface AiCopilotViewProps {
  agencyName: string;
  authorName: string;
  currency: CurrencyCode;
  defaultTaxRate: number;
  clients: Client[];
  deals: Deal[];
  campaigns: Campaign[];
  tasks: DeliverableTask[];
  timeEntries: TimeEntry[];
  onSaveQuotation: (draft: Omit<Quotation, 'id' | 'ownerId'>) => Promise<void>;
  onSaveTask: (draft: Omit<DeliverableTask, 'id' | 'ownerId'>) => Promise<void>;
  onSaveKnowledgeDoc: (draft: Omit<KnowledgeDoc, 'id' | 'ownerId'>) => Promise<void>;
  onNotify: (msg: string) => void;
}

type StudioTab = 'proposal' | 'report' | 'creative';

export function AiCopilotView({
  agencyName,
  authorName,
  currency,
  defaultTaxRate,
  clients,
  deals,
  campaigns,
  tasks,
  timeEntries,
  onSaveQuotation,
  onSaveTask,
  onSaveKnowledgeDoc,
  onNotify,
}: AiCopilotViewProps) {
  const [tab, setTab] = useState<StudioTab>('proposal');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Proposal Studio state
  const openDeals = useMemo(
    () => deals.filter((d) => d.stage !== 'won' && d.stage !== 'lost'),
    [deals],
  );
  const [selectedDealId, setSelectedDealId] = useState<string>(openDeals[0]?.id ?? '');
  const [customCompany, setCustomCompany] = useState<string>(openDeals[0]?.companyName ?? '');
  const [customTitle, setCustomTitle] = useState<string>(openDeals[0]?.title ?? '');
  const [customContact, setCustomContact] = useState<string>(openDeals[0]?.contactName ?? '');
  const [customBudget, setCustomBudget] = useState<number>(openDeals[0]?.value ?? 15000);
  const [selectedServices, setSelectedServices] = useState<string[]>(
    openDeals[0]?.serviceLines ?? ['Paid Social', 'Creative Studio'],
  );
  const [proposalNotes, setProposalNotes] = useState<string>(openDeals[0]?.notes ?? '');
  const [proposalTone, setProposalTone] = useState<string>('executive and crisp');
  const [proposalResult, setProposalResult] = useState<AiProposalResult | null>(null);

  // Client Report Studio state
  const [reportClientId, setReportClientId] = useState<string>(clients[0]?.id ?? '');
  const [reportMonth, setReportMonth] = useState<string>('December 2026');
  const [reportNotes, setReportNotes] = useState<string>('');
  const [reportResult, setReportResult] = useState<AiReportResult | null>(null);

  // Creative & SOP Studio state
  const [creativeMode, setCreativeMode] = useState<'creative_brief' | 'ad_hooks' | 'sop_playbook'>(
    'ad_hooks',
  );
  const [creativeClientId, setCreativeClientId] = useState<string>(clients[0]?.id ?? '');
  const [creativeChannel, setCreativeChannel] = useState<string>(CAMPAIGN_CHANNELS[0]);
  const [creativeObjective, setCreativeObjective] = useState<string>('');
  const [creativeAudience, setCreativeAudience] = useState<string>('');
  const [creativeOffer, setCreativeOffer] = useState<string>('');
  const [creativeResult, setCreativeResult] = useState<AiCreativeResult | null>(null);

  const selectedReportClient = useMemo(
    () => clients.find((c) => c.id === reportClientId) ?? clients[0] ?? null,
    [clients, reportClientId],
  );

  const reportClientMetrics = useMemo(() => {
    if (!selectedReportClient) {
      return {
        adSpend: 0,
        attributedRevenue: 0,
        blendedRoas: 0,
        retainerHoursUsed: 0,
        activeCampaigns: [] as string[],
        shippedDeliverables: [] as string[],
      };
    }
    const clientCampaigns = campaigns.filter((c) => c.clientId === selectedReportClient.id);
    const adSpend = clientCampaigns.reduce((s, c) => s + c.spent, 0);
    const attributedRevenue = clientCampaigns.reduce((s, c) => s + c.revenueAttributed, 0);
    const blendedRoas = adSpend > 0 ? attributedRevenue / adSpend : 0;
    const retainerHoursUsed = timeEntries
      .filter((t) => t.clientId === selectedReportClient.id)
      .reduce((s, t) => s + t.hours, 0);
    const activeCampaigns = clientCampaigns.map(
      (c) =>
        `${c.name} (${c.channel}: ${formatCurrency(c.spent, currency)} spent, ${formatCurrency(c.revenueAttributed, currency)} rev)`,
    );
    const shippedDeliverables = tasks
      .filter((t) => t.clientId === selectedReportClient.id)
      .map((t) => `${t.title} [${t.status}]`);

    return {
      adSpend,
      attributedRevenue,
      blendedRoas,
      retainerHoursUsed,
      activeCampaigns,
      shippedDeliverables,
    };
  }, [selectedReportClient, campaigns, timeEntries, tasks, currency]);

  const handleSelectDeal = (dealId: string) => {
    setSelectedDealId(dealId);
    const found = deals.find((d) => d.id === dealId);
    if (found) {
      setCustomCompany(found.companyName);
      setCustomTitle(found.title);
      setCustomContact(found.contactName);
      setCustomBudget(found.value);
      setSelectedServices(found.serviceLines);
      setProposalNotes(found.notes);
    }
  };

  const toggleService = (service: string) => {
    setSelectedServices((prev) =>
      prev.includes(service) ? prev.filter((s) => s !== service) : [...prev, service],
    );
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify('Copied to clipboard.');
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('Copy unavailable in this browser context.');
    }
  };

  const handleGenerateProposal = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const authHeaders = await getClientAuthHeaders();
      const res = await fetch('/api/ai/proposal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          agencyName,
          companyName: customCompany,
          dealTitle: customTitle,
          contactName: customContact,
          monthlyBudget: customBudget,
          serviceLines: selectedServices,
          notes: proposalNotes,
          tone: proposalTone,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || `Request failed (${res.status})`;
        reportApiDiagnosticError('/api/ai/proposal', res.status, msg);
        throw new Error(msg);
      }
      setProposalResult(data.proposal);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Proposal generation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProposalAsQuote = async () => {
    if (!proposalResult) return;
    const retainer = Math.max(0, Number(proposalResult.suggestedRetainer) || customBudget);
    const setup = Math.max(0, Number(proposalResult.suggestedSetupFee) || 0);
    const subtotal = retainer + setup;
    const totalAmount = Math.round((subtotal + subtotal * (defaultTaxRate / 100)) * 100) / 100;
    const matchingClient = clients.find(
      (c) => c.name.toLowerCase() === customCompany.trim().toLowerCase(),
    );
    const quoteNumber = `S${String(Math.floor(10000 + Math.random() * 89999))}`;
    await onSaveQuotation({
      quoteNumber,
      clientId: matchingClient?.id ?? '',
      clientName: customCompany || 'Prospect Account',
      title: proposalResult.title.slice(0, 140),
      status: 'draft',
      validUntil: '2027-01-31',
      retainerAmount: retainer,
      setupFee: setup,
      discountPct: 0,
      taxRate: defaultTaxRate,
      totalAmount,
      lineItems: proposalResult.lineItems.slice(0, 10),
      notes: `${proposalResult.executiveSummary}\n\nTimeline: ${proposalResult.timelineNotes}`.slice(
        0,
        1000,
      ),
    });
    onNotify(`Saved AI proposal as Draft Quotation ${quoteNumber} in Sales.`);
  };

  const handleGenerateReport = async () => {
    if (!selectedReportClient) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const authHeaders = await getClientAuthHeaders();
      const res = await fetch('/api/ai/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          agencyName,
          clientName: selectedReportClient.name,
          contactName: selectedReportClient.contactName,
          industry: selectedReportClient.industry,
          monthLabel: reportMonth,
          adSpend: reportClientMetrics.adSpend,
          attributedRevenue: reportClientMetrics.attributedRevenue,
          blendedRoas: reportClientMetrics.blendedRoas,
          retainerHoursUsed: reportClientMetrics.retainerHoursUsed,
          retainerHoursCap: selectedReportClient.retainerHours,
          activeCampaigns: reportClientMetrics.activeCampaigns,
          shippedDeliverables: reportClientMetrics.shippedDeliverables,
          notes: reportNotes || selectedReportClient.notes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || `Request failed (${res.status})`;
        reportApiDiagnosticError('/api/ai/report', res.status, msg);
        throw new Error(msg);
      }
      setReportResult(data.report);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Executive report generation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateCreative = async () => {
    setErrorMsg(null);
    setLoading(true);
    const client = clients.find((c) => c.id === creativeClientId);
    try {
      const authHeaders = await getClientAuthHeaders();
      const res = await fetch('/api/ai/creative', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          mode: creativeMode,
          clientName: client?.name || agencyName,
          channel: creativeChannel,
          objective: creativeObjective,
          audience: creativeAudience,
          offerDetails: creativeOffer,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || `Request failed (${res.status})`;
        reportApiDiagnosticError('/api/ai/creative', res.status, msg);
        throw new Error(msg);
      }
      setCreativeResult(data.output);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Creative generation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCreativeToTasks = async () => {
    if (!creativeResult) return;
    const client = clients.find((c) => c.id === creativeClientId) ?? clients[0];
    if (!client) return;
    const matchedType = DELIVERABLE_TYPES.includes(creativeResult.deliverableType as DeliverableType)
      ? (creativeResult.deliverableType as DeliverableType)
      : 'Ad Creative';
    await onSaveTask({
      clientId: client.id,
      clientName: client.name,
      campaignId: '',
      title: creativeResult.title.slice(0, 160),
      deliverableType: matchedType,
      status: 'briefing',
      priority: 'high',
      assignee: authorName,
      dueDate: '2026-12-22',
      estimatedHours: 8,
      assetUrl: '',
      notes: `${creativeResult.summary}\n\nHooks:\n- ${creativeResult.hooks.join('\n- ')}`.slice(
        0,
        1000,
      ),
    });
    onNotify(`Saved "${creativeResult.title}" as a Briefing deliverable in Projects.`);
  };

  const handleSaveCreativeToWiki = async () => {
    if (!creativeResult) return;
    const matchedCategory = KNOWLEDGE_CATEGORIES.includes(
      creativeResult.category as KnowledgeCategory,
    )
      ? (creativeResult.category as KnowledgeCategory)
      : creativeMode === 'sop_playbook'
        ? 'SOP'
        : 'Creative Brief';
    await onSaveKnowledgeDoc({
      title: creativeResult.title.slice(0, 160),
      category: matchedCategory,
      author: authorName,
      summary: creativeResult.summary.slice(0, 300),
      content: `${creativeResult.bodyMarkdown}\n\nKey Hooks / Takeaways:\n${creativeResult.hooks.map((h, i) => `${i + 1}. ${h}`).join('\n')}`.slice(
        0,
        6000,
      ),
      pinned: false,
    });
    onNotify(`Published "${creativeResult.title}" to Knowledge Base.`);
  };

  const gmailReportHref =
    reportResult && selectedReportClient
      ? buildGmailComposeUrl(
          selectedReportClient.contactEmail,
          reportResult.subjectLine,
          reportResult.emailBody,
        )
      : null;

  return (
    <div className="space-y-6">
      {/* Studio Banner */}
      <div className="studio-card relative overflow-hidden bg-[#14121E] p-6 text-[#FAF7F0]">
        <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-lg border-2 border-[#D7FF40] bg-[#D7FF40]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#D7FF40]">
              <Sparkles className="h-3.5 w-3.5" />
              Agency AI Copilot Studio
            </div>
            <h1 className="font-display mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Proposals, Client Reports & Creative Briefs
            </h1>
            <p className="mt-1.5 text-sm text-[#CFC8E3]">
              Draft SOW quotations directly from CRM deals, generate executive monthly ROAS reports
              from live client metrics, and push AI briefs straight into Projects or your Wiki.
            </p>
          </div>
          <div className="flex flex-wrap xl:flex-nowrap shrink-0 gap-2">
            {(
              [
                { id: 'proposal', label: 'Proposal & SOW', icon: FileSignature },
                { id: 'report', label: 'Client Report', icon: Mail },
                { id: 'creative', label: 'Briefs & Ad Hooks', icon: Wand2 },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setErrorMsg(null);
                  }}
                  className={`inline-flex items-center gap-2 rounded-xl border-2 px-3.5 py-2.5 text-xs font-bold whitespace-nowrap transition-transform hover:-translate-y-0.5 ${
                    active
                      ? 'border-[#14121E] bg-[#D7FF40] text-[#14121E] shadow-[3px_3px_0_#6D3BFF]'
                      : 'border-[#332E47] bg-[#211E30] text-[#FAF7F0] hover:border-[#D7FF40]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="studio-card-sm flex items-start gap-3 bg-[#FFE8E4] p-4 text-sm text-[#14121E]">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#FF5A36]" />
          <div>
            <p className="font-bold">AI Copilot could not complete the request</p>
            <p className="mt-0.5 text-xs text-[#4A2520]">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* TAB 1: PROPOSAL & SOW WRITER */}
      {tab === 'proposal' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="studio-card space-y-4 bg-[#FFFDF8] p-5 lg:col-span-5">
            <h2 className="font-display text-lg font-extrabold text-[#14121E]">
              1. Deal & Scope Inputs
            </h2>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#5E5874]">
                Prefill from Open CRM Deal
              </label>
              <select
                className="studio-input"
                value={selectedDealId}
                onChange={(e) => handleSelectDeal(e.target.value)}
              >
                <option value="">Custom Prospect (Manual Entry)</option>
                {deals.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.companyName} — {d.title} ({formatCurrency(d.value, currency)}/mo)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#14121E]">Company Name</label>
                <input
                  className="studio-input"
                  value={customCompany}
                  onChange={(e) => setCustomCompany(e.target.value)}
                  placeholder="Solaris Mobility"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#14121E]">Primary Contact</label>
                <input
                  className="studio-input"
                  value={customContact}
                  onChange={(e) => setCustomContact(e.target.value)}
                  placeholder="Elena Rostova"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#14121E]">Engagement Title</label>
              <input
                className="studio-input"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Q1 Performance Media + Brand Refresh"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#14121E]">
                  Target Monthly Retainer ({currency})
                </label>
                <input
                  type="number"
                  min={500}
                  className="studio-input font-mono"
                  value={customBudget}
                  onChange={(e) => setCustomBudget(Number(e.target.value))}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#14121E]">Proposal Tone</label>
                <select
                  className="studio-input"
                  value={proposalTone}
                  onChange={(e) => setProposalTone(e.target.value)}
                >
                  <option value="executive and crisp">Executive & Crisp</option>
                  <option value="bold creative agency">Bold Creative Studio</option>
                  <option value="data-driven growth">Data-Driven Performance</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#14121E]">Service Lines</label>
              <div className="flex flex-wrap gap-1.5">
                {SERVICE_LINE_OPTIONS.map((svc) => {
                  const selected = selectedServices.includes(svc);
                  return (
                    <button
                      key={svc}
                      type="button"
                      onClick={() => toggleService(svc)}
                      className={`rounded-lg border-2 px-2.5 py-1 text-xs font-bold transition-colors ${
                        selected
                          ? 'border-[#14121E] bg-[#6D3BFF] text-white'
                          : 'border-[#14121E]/25 bg-[#FAF7F0] text-[#14121E] hover:border-[#14121E]'
                      }`}
                    >
                      {svc}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#14121E]">
                Discovery Notes & Goals
              </label>
              <textarea
                rows={3}
                className="studio-input"
                value={proposalNotes}
                onChange={(e) => setProposalNotes(e.target.value)}
                placeholder="Key KPIs, current bottlenecks, ad spend budget, or launch deadlines..."
              />
            </div>

            <button
              type="button"
              disabled={loading || !customCompany.trim() || !customTitle.trim()}
              onClick={handleGenerateProposal}
              className="studio-btn-primary w-full justify-center py-3 text-sm disabled:opacity-50"
            >
              {loading ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Drafting SOW Proposal...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate Proposal & SOW
                </>
              )}
            </button>
          </div>

          <div className="studio-card flex flex-col justify-between bg-[#FFFDF8] p-5 lg:col-span-7">
            {!proposalResult ? (
              <div className="flex h-full min-h-[340px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF7F0] p-8 text-center">
                <FileSignature className="h-10 w-10 text-[#6D3BFF]" />
                <h3 className="font-display mt-3 text-lg font-extrabold text-[#14121E]">
                  Ready to draft a winning agency SOW
                </h3>
                <p className="mt-1 max-w-md text-xs text-[#5E5874]">
                  Select any open CRM deal or type a prospect brief on the left. Once generated,
                  save the proposal directly into Sales Quotations in one click.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-[#14121E]/15 pb-3">
                  <div>
                    <span className="inline-block rounded-md border border-[#14121E] bg-[#D7FF40] px-2 py-0.5 text-[10px] font-bold uppercase text-[#14121E]">
                      AI Draft Ready
                    </span>
                    <h3 className="font-display mt-1.5 text-xl font-extrabold text-[#14121E]">
                      {proposalResult.title}
                    </h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          'proposal',
                          `${proposalResult.title}\n\n${proposalResult.executiveSummary}\n\nScope:\n- ${proposalResult.lineItems.join('\n- ')}\n\nTimeline:\n${proposalResult.timelineNotes}`,
                        )
                      }
                      className="studio-btn-outline text-xs"
                    >
                      {copiedKey === 'proposal' ? (
                        <Check className="h-3.5 w-3.5 text-[#15B76C]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveProposalAsQuote}
                      className="studio-btn-pop text-xs"
                    >
                      <FileSignature className="h-3.5 w-3.5" />
                      Save to Sales Quotations
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border-2 border-[#14121E] bg-[#F3ECFF] p-3">
                    <p className="text-[11px] font-bold uppercase text-[#5E5874]">
                      Suggested Monthly Retainer
                    </p>
                    <p className="font-mono mt-1 text-xl font-bold text-[#14121E]">
                      {formatCurrency(proposalResult.suggestedRetainer, currency)}
                    </p>
                  </div>
                  <div className="rounded-xl border-2 border-[#14121E] bg-[#FFF5DF] p-3">
                    <p className="text-[11px] font-bold uppercase text-[#5E5874]">
                      Suggested Setup / Audit Fee
                    </p>
                    <p className="font-mono mt-1 text-xl font-bold text-[#14121E]">
                      {formatCurrency(proposalResult.suggestedSetupFee, currency)}
                    </p>
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wide text-[#5E5874]">
                    Executive Summary
                  </h4>
                  <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-[#14121E]">
                    {proposalResult.executiveSummary}
                  </p>
                </div>

                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wide text-[#5E5874]">
                    Scope of Work Line Items
                  </h4>
                  <ul className="mt-2 space-y-2">
                    {proposalResult.lineItems.map((item, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 rounded-xl border-2 border-[#14121E]/15 bg-[#FAF7F0] p-2.5 text-sm text-[#14121E]"
                      >
                        <span className="font-mono mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[#14121E] bg-[#D7FF40] text-[11px] font-bold">
                          {idx + 1}
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border-2 border-[#14121E]/15 bg-[#FAF7F0] p-3">
                  <p className="text-[11px] font-bold uppercase text-[#5E5874]">
                    Onboarding & Launch Timeline
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#14121E]">
                    {proposalResult.timelineNotes}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: EXECUTIVE CLIENT REPORT GENERATOR */}
      {tab === 'report' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="studio-card space-y-4 bg-[#FFFDF8] p-5 lg:col-span-5">
            <h2 className="font-display text-lg font-extrabold text-[#14121E]">
              1. Live Client Telemetry
            </h2>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#14121E]">Select Client</label>
              <select
                className="studio-input"
                value={reportClientId}
                onChange={(e) => setReportClientId(e.target.value)}
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.industry})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#14121E]">Reporting Period</label>
              <input
                className="studio-input"
                value={reportMonth}
                onChange={(e) => setReportMonth(e.target.value)}
              />
            </div>

            {selectedReportClient && (
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border-2 border-[#14121E] bg-[#FAF7F0] p-3">
                <div>
                  <p className="text-[10px] font-bold uppercase text-[#5E5874]">Ad Spend</p>
                  <p className="font-mono text-base font-bold text-[#14121E]">
                    {formatCurrency(reportClientMetrics.adSpend, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-[#5E5874]">Attributed Rev</p>
                  <p className="font-mono text-base font-bold text-[#15B76C]">
                    {formatCurrency(reportClientMetrics.attributedRevenue, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-[#5E5874]">Blended ROAS</p>
                  <p className="font-mono text-base font-bold text-[#6D3BFF]">
                    {reportClientMetrics.blendedRoas.toFixed(2)}x
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-[#5E5874]">Retainer Burn</p>
                  <p className="font-mono text-base font-bold text-[#14121E]">
                    {reportClientMetrics.retainerHoursUsed}h / {selectedReportClient.retainerHours}h
                  </p>
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-bold text-[#14121E]">
                Account Director Emphasis (Optional)
              </label>
              <textarea
                rows={3}
                className="studio-input"
                value={reportNotes}
                onChange={(e) => setReportNotes(e.target.value)}
                placeholder="Highlight holiday ROAS surge, upcoming Q1 budget shift, or creative refresh needs..."
              />
            </div>

            <button
              type="button"
              disabled={loading || !selectedReportClient}
              onClick={handleGenerateReport}
              className="studio-btn-primary w-full justify-center py-3 text-sm disabled:opacity-50"
            >
              {loading ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Synthesizing Executive Report...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate Monthly Client Report
                </>
              )}
            </button>
          </div>

          <div className="studio-card bg-[#FFFDF8] p-5 lg:col-span-7">
            {!reportResult ? (
              <div className="flex h-full min-h-[340px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF7F0] p-8 text-center">
                <Mail className="h-10 w-10 text-[#FF5A36]" />
                <h3 className="font-display mt-3 text-lg font-extrabold text-[#14121E]">
                  Turn live ERP metrics into an executive client email
                </h3>
                <p className="mt-1 max-w-md text-xs text-[#5E5874]">
                  Desi Muchads pulls this client&apos;s actual ad spend, attributed revenue, ROAS,
                  deliverables, and retainer hours and drafts a board-ready recap.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-[#14121E]/15 pb-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase text-[#5E5874]">Email Subject</p>
                    <h3 className="font-display text-lg font-extrabold text-[#14121E]">
                      {reportResult.subjectLine}
                    </h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          'report',
                          `Subject: ${reportResult.subjectLine}\n\n${reportResult.emailBody}`,
                        )
                      }
                      className="studio-btn-outline text-xs"
                    >
                      {copiedKey === 'report' ? (
                        <Check className="h-3.5 w-3.5 text-[#15B76C]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      Copy Email
                    </button>
                    {gmailReportHref && (
                      <a
                        href={gmailReportHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="studio-btn-pop text-xs"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Open in Gmail
                      </a>
                    )}
                  </div>
                </div>

                <p className="text-sm leading-relaxed text-[#14121E]">
                  {reportResult.executiveSummary}
                </p>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-xl border-2 border-[#14121E] bg-[#E8FFF3] p-3">
                    <p className="text-xs font-extrabold uppercase text-[#0E6A3E]">Key Wins</p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-[#14121E]">
                      {reportResult.wins.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-xl border-2 border-[#14121E] bg-[#FFF5DF] p-3">
                    <p className="text-xs font-extrabold uppercase text-[#9A5B00]">
                      Watchouts & Risks
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-[#14121E]">
                      {reportResult.watchouts.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="rounded-xl border-2 border-[#14121E] bg-[#F3ECFF] p-3">
                  <p className="text-xs font-extrabold uppercase text-[#4B21CC]">
                    Next Month Priorities
                  </p>
                  <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs text-[#14121E]">
                    {reportResult.nextMonthPriorities.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ol>
                </div>

                <div>
                  <p className="mb-1 text-xs font-bold uppercase text-[#5E5874]">
                    Ready-to-Send Email Body
                  </p>
                  <div className="max-h-56 overflow-y-auto whitespace-pre-line rounded-xl border-2 border-[#14121E]/20 bg-[#FAF7F0] p-3 text-xs leading-relaxed text-[#14121E]">
                    {reportResult.emailBody}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CREATIVE BRIEF, AD HOOKS & SOP STUDIO */}
      {tab === 'creative' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="studio-card space-y-4 bg-[#FFFDF8] p-5 lg:col-span-5">
            <h2 className="font-display text-lg font-extrabold text-[#14121E]">
              1. Studio Generator Setup
            </h2>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'ad_hooks', label: 'Ad Hooks' },
                  { id: 'creative_brief', label: 'Creative Brief' },
                  { id: 'sop_playbook', label: 'Agency SOP' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setCreativeMode(m.id)}
                  className={`rounded-xl border-2 px-2.5 py-2 text-xs font-bold ${
                    creativeMode === m.id
                      ? 'border-[#14121E] bg-[#D7FF40] text-[#14121E] shadow-[2px_2px_0_#14121E]'
                      : 'border-[#14121E]/20 bg-[#FAF7F0] text-[#5E5874]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#14121E]">Client / Brand</label>
                <select
                  className="studio-input"
                  value={creativeClientId}
                  onChange={(e) => setCreativeClientId(e.target.value)}
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#14121E]">Channel</label>
                <select
                  className="studio-input"
                  value={creativeChannel}
                  onChange={(e) => setCreativeChannel(e.target.value)}
                >
                  {CAMPAIGN_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#14121E]">
                Objective / Topic
              </label>
              <input
                className="studio-input"
                value={creativeObjective}
                onChange={(e) => setCreativeObjective(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#14121E]">
                Target Audience / ICP
              </label>
              <input
                className="studio-input"
                value={creativeAudience}
                onChange={(e) => setCreativeAudience(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#14121E]">
                Offer, Proof Points, or Process Details
              </label>
              <textarea
                rows={3}
                className="studio-input"
                value={creativeOffer}
                onChange={(e) => setCreativeOffer(e.target.value)}
              />
            </div>

            <button
              type="button"
              disabled={loading || !creativeObjective.trim()}
              onClick={handleGenerateCreative}
              className="studio-btn-primary w-full justify-center py-3 text-sm disabled:opacity-50"
            >
              {loading ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Generating Studio Asset...
                </>
              ) : (
                <>
                  <Wand2 className="h-4 w-4" />
                  Generate with AI Copilot
                </>
              )}
            </button>
          </div>

          <div className="studio-card bg-[#FFFDF8] p-5 lg:col-span-7">
            {!creativeResult ? (
              <div className="flex h-full min-h-[340px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#FAF7F0] p-8 text-center">
                <Wand2 className="h-10 w-10 text-[#6D3BFF]" />
                <h3 className="font-display mt-3 text-lg font-extrabold text-[#14121E]">
                  Creative hooks, briefs & SOPs in seconds
                </h3>
                <p className="mt-1 max-w-md text-xs text-[#5E5874]">
                  Generate channel-specific ad copy or internal SOP playbooks, then push them
                  directly to your Projects board or Knowledge Base with one click.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-[#14121E]/15 pb-3">
                  <div>
                    <span className="inline-block rounded-md border border-[#14121E] bg-[#F3ECFF] px-2 py-0.5 text-[10px] font-bold uppercase text-[#4B21CC]">
                      {creativeResult.deliverableType} · {creativeResult.category}
                    </span>
                    <h3 className="font-display mt-1.5 text-xl font-extrabold text-[#14121E]">
                      {creativeResult.title}
                    </h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleSaveCreativeToTasks}
                      className="studio-btn-outline text-xs"
                    >
                      <KanbanSquare className="h-3.5 w-3.5" />
                      Save to Projects
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveCreativeToWiki}
                      className="studio-btn-pop text-xs"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      Save to Wiki
                    </button>
                  </div>
                </div>

                <p className="text-sm font-medium text-[#14121E]">{creativeResult.summary}</p>

                {creativeResult.hooks.length > 0 && (
                  <div className="rounded-xl border-2 border-[#14121E] bg-[#FFF5DF] p-3">
                    <p className="text-xs font-extrabold uppercase text-[#14121E]">
                      Scroll-Stopping Hooks & Key Angles
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {creativeResult.hooks.map((hook, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2 rounded-lg border border-[#14121E]/15 bg-white px-2.5 py-1.5 text-xs font-medium text-[#14121E]"
                        >
                          <span className="font-mono font-bold text-[#6D3BFF]">0{i + 1}</span>
                          <span>{hook}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="max-h-72 overflow-y-auto whitespace-pre-line rounded-xl border-2 border-[#14121E]/15 bg-[#FAF7F0] p-4 text-xs leading-relaxed text-[#14121E]">
                  {creativeResult.bodyMarkdown}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
