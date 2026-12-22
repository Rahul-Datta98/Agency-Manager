import React, { useMemo, useState } from 'react';
import {
  Edit3,
  MessageCircle,
  Pause,
  Play,
  Plus,
  Rocket,
  Sliders,
  Workflow,
  Zap,
} from 'lucide-react';
import { buildCampaignStatusNudge } from '../utils/whatsappNudge';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import type {
  AutomationChannel,
  AutomationFlow,
  AutomationStatus,
  Campaign,
  CampaignChannel,
  CampaignStatus,
  Client,
  CommsBroadcast,
  CreativeAsset,
  CreativeStatus,
  CurrencyCode,
  LeadContact,
  MediaPlanRow,
  NpsSurveyResponse,
  UtmLink,
} from '../types/erp';
import { MarketingCommsHubPanel } from './MarketingCommsHubPanel';
import { AUTOMATION_CHANNELS, BLUEPRINT_LIMITS, CAMPAIGN_CHANNELS } from '../types/erp';
import {
  computeCampaignMetrics,
  formatCurrency,
  generateSafeId,
  sanitizeText,
} from '../utils/erpCalculations';
import { Modal } from './Modal';
import {
  CreativeLibraryPanel,
  MediaPlanGridPanel,
  UtmBuilderPanel,
} from './MarketingAttributionTabs';

interface CampaignsViewProps {
  ownerId: string;
  currency: CurrencyCode;
  clients: Client[];
  leadContacts?: LeadContact[];
  campaigns: Campaign[];
  automations: AutomationFlow[];
  utmLinks: UtmLink[];
  creativeAssets: CreativeAsset[];
  mediaPlans: MediaPlanRow[];
  onCreateCampaign: (campaign: Campaign) => Promise<void>;
  onUpdateCampaign: (id: string, patch: Partial<Campaign>) => Promise<void>;
  onDeleteCampaign: (id: string) => Promise<void>;
  onCreateAutomation: (input: Omit<AutomationFlow, 'id' | 'ownerId'>) => void;
  onUpdateAutomationStatus: (id: string, status: AutomationStatus) => void;
  onRunAutomation?: (flow: AutomationFlow) => void;
  onDeleteAutomation: (id: string) => void;
  onCreateUtmLink: (input: Omit<UtmLink, 'id' | 'ownerId'>) => void;
  onDeleteUtmLink: (id: string) => void;
  onCreateCreativeAsset: (input: Omit<CreativeAsset, 'id' | 'ownerId'>) => void;
  onUpdateCreativeStatus: (id: string, status: CreativeStatus) => void;
  onDeleteCreativeAsset: (id: string) => void;
  onCreateMediaPlan: (input: Omit<MediaPlanRow, 'id' | 'ownerId'>) => void;
  onDeleteMediaPlan: (id: string) => void;
  agencyName?: string;
  currentUserName?: string;
  canDeleteComms?: boolean;
  commsBroadcasts?: CommsBroadcast[];
  npsSurveys?: NpsSurveyResponse[];
  onCreateCommsBroadcast?: (item: CommsBroadcast) => Promise<void>;
  onUpdateCommsBroadcast?: (id: string, patch: Partial<CommsBroadcast>) => Promise<void>;
  onDeleteCommsBroadcast?: (id: string) => Promise<void>;
  onCreateNpsSurvey?: (item: NpsSurveyResponse) => Promise<void>;
  onDeleteNpsSurvey?: (id: string) => Promise<void>;
}

const STATUS_BADGE: Record<CampaignStatus, string> = {
  active: 'bg-[#CCFBF1] text-[#0F766E] border-[#14121E]',
  paused: 'bg-[#FEF3C7] text-[#92400E] border-[#14121E]',
  draft: 'bg-[#F5F2EB] text-[#5B586B] border-[#14121E]',
  completed: 'bg-[#E0E7FF] text-[#3730A3] border-[#14121E]',
};

export function CampaignsView({
  ownerId,
  currency,
  clients,
  leadContacts = [],
  campaigns,
  automations,
  utmLinks,
  creativeAssets,
  mediaPlans,
  onCreateCampaign,
  onUpdateCampaign,
  onDeleteCampaign,
  onCreateAutomation,
  onUpdateAutomationStatus,
  onRunAutomation,
  onDeleteAutomation,
  onCreateUtmLink,
  onDeleteUtmLink,
  onCreateCreativeAsset,
  onUpdateCreativeStatus,
  onDeleteCreativeAsset,
  onCreateMediaPlan,
  onDeleteMediaPlan,
  agencyName = 'Desi Muchads',
  currentUserName = 'Team',
  canDeleteComms = false,
  commsBroadcasts = [],
  npsSurveys = [],
  onCreateCommsBroadcast,
  onUpdateCommsBroadcast,
  onDeleteCommsBroadcast,
  onCreateNpsSurvey,
  onDeleteNpsSurvey,
}: CampaignsViewProps) {
  const [subTab, setSubTab] = useState<'media' | 'utm' | 'creatives' | 'mediaplan' | 'automations' | 'comms'>(
    'media',
  );
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [showSimulator, setShowSimulator] = useState(false);
  const [simScalePct, setSimScalePct] = useState(125);
  const [simRoasLift, setSimRoasLift] = useState(10);

  const [createOpen, setCreateOpen] = useState(false);
  const [editingMetrics, setEditingMetrics] = useState<Campaign | null>(null);
  const [autoModalOpen, setAutoModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [newForm, setNewForm] = useState({
    clientId: clients[0]?.id ?? '',
    name: '',
    channel: 'Meta Ads' as CampaignChannel,
    status: 'active' as CampaignStatus,
    budget: '15000',
    spent: '0',
    impressions: '0',
    clicks: '0',
    conversions: '0',
    revenueAttributed: '0',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
  });

  const [metricsForm, setMetricsForm] = useState({
    spent: '0',
    impressions: '0',
    clicks: '0',
    conversions: '0',
    revenueAttributed: '0',
  });

  const [autoForm, setAutoForm] = useState({
    name: '',
    trigger: 'When Lead Stage -> Qualified',
    actionSummary: 'Enroll in 3-step Case Study & Loom Audit sequence',
    channel: 'Email' as AutomationChannel,
    status: 'active' as AutomationStatus,
    enrolledCount: '0',
    conversionRate: '18.5',
  });

  const filtered = useMemo(() => {
    return campaigns.filter((c) => {
      if (channelFilter !== 'all' && c.channel !== channelFilter) return false;
      if (clientFilter !== 'all' && c.clientId !== clientFilter) return false;
      return true;
    });
  }, [campaigns, channelFilter, clientFilter]);

  const totals = useMemo(() => {
    const budget = filtered.reduce((s, c) => s + c.budget, 0);
    const spent = filtered.reduce((s, c) => s + c.spent, 0);
    const rev = filtered.reduce((s, c) => s + c.revenueAttributed, 0);
    const conv = filtered.reduce((s, c) => s + c.conversions, 0);
    return {
      budget,
      spent,
      rev,
      conv,
      roas: spent > 0 ? Math.round((rev / spent) * 100) / 100 : 0,
      cpa: conv > 0 ? Math.round((spent / conv) * 100) / 100 : 0,
    };
  }, [filtered]);

  // What-If ROAS Simulator projections
  const simProjection = useMemo(() => {
    const projectedSpend = Math.round(totals.spent * (simScalePct / 100));
    const projectedRoas = Math.round(totals.roas * (1 + simRoasLift / 100) * 100) / 100;
    const projectedRev = Math.round(projectedSpend * projectedRoas);
    const incrementalRev = projectedRev - totals.rev;
    return { projectedSpend, projectedRoas, projectedRev, incrementalRev };
  }, [totals, simScalePct, simRoasLift]);

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = clients.find((c) => c.id === newForm.clientId);
    if (!client) {
      setFormError('Select a client account first.');
      return;
    }
    if (!newForm.name.trim()) {
      setFormError('Campaign name is required.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      await onCreateCampaign({
        id: generateSafeId('cmp'),
        ownerId,
        clientId: client.id,
        clientName: client.name,
        name: sanitizeText(newForm.name, BLUEPRINT_LIMITS.titleMax),
        channel: newForm.channel,
        status: newForm.status,
        budget: Math.max(0, Number(newForm.budget) || 0),
        spent: Math.max(0, Number(newForm.spent) || 0),
        impressions: Math.max(0, Math.round(Number(newForm.impressions) || 0)),
        clicks: Math.max(0, Math.round(Number(newForm.clicks) || 0)),
        conversions: Math.max(0, Math.round(Number(newForm.conversions) || 0)),
        revenueAttributed: Math.max(0, Number(newForm.revenueAttributed) || 0),
        startDate: newForm.startDate,
        endDate: newForm.endDate,
      });
      setCreateOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const openMetricsModal = (c: Campaign) => {
    setEditingMetrics(c);
    setMetricsForm({
      spent: String(c.spent),
      impressions: String(c.impressions),
      clicks: String(c.clicks),
      conversions: String(c.conversions),
      revenueAttributed: String(c.revenueAttributed),
    });
  };

  const handleUpdateMetrics = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMetrics) return;
    setSubmitting(true);
    try {
      await onUpdateCampaign(editingMetrics.id, {
        spent: Math.max(0, Number(metricsForm.spent) || 0),
        impressions: Math.max(0, Math.round(Number(metricsForm.impressions) || 0)),
        clicks: Math.max(0, Math.round(Number(metricsForm.clicks) || 0)),
        conversions: Math.max(0, Math.round(Number(metricsForm.conversions) || 0)),
        revenueAttributed: Math.max(0, Number(metricsForm.revenueAttributed) || 0),
      });
      setEditingMetrics(null);
    } finally {
      setSubmitting(false);
    }
  };

  const toggleCampaignPause = (c: Campaign) => {
    const next: CampaignStatus = c.status === 'active' ? 'paused' : 'active';
    void onUpdateCampaign(c.id, { status: next });
  };

  const handleCreateAutomation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!autoForm.name.trim()) return;
    onCreateAutomation({
      name: sanitizeText(autoForm.name, BLUEPRINT_LIMITS.titleMax),
      trigger: sanitizeText(autoForm.trigger, BLUEPRINT_LIMITS.titleMax),
      actionSummary: sanitizeText(autoForm.actionSummary, BLUEPRINT_LIMITS.notesMax),
      channel: autoForm.channel,
      status: autoForm.status,
      enrolledCount: Math.max(0, Math.round(Number(autoForm.enrolledCount) || 0)),
      conversionRate: Math.max(0, Math.min(100, Number(autoForm.conversionRate) || 0)),
    });
    setAutoModalOpen(false);
    setAutoForm({
      name: '',
      trigger: 'When Lead Stage -> Qualified',
      actionSummary: 'Enroll in 3-step Case Study & Loom Audit sequence',
      channel: 'Email',
      status: 'active',
      enrolledCount: '0',
      conversionRate: '18.5',
    });
  };

  return (
    <div className="space-y-5">
      {/* Studio Header */}
      <div className="studio-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FF5C35]">
            <Rocket className="w-3.5 h-3.5" />
            <span>Paid Media &amp; Growth Automation</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#14121E] mt-0.5">
            Marketing Hub
          </h1>
          <p className="text-xs sm:text-sm text-[#5B586B] mt-1">
            Live ROAS pacing, What-If media simulator, and trigger-based agency automations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-1 gap-0.5">
            {(
              [
                { id: 'media', label: `Paid Media (${campaigns.length})` },
                { id: 'utm', label: `UTM Builder (${utmLinks.length})` },
                { id: 'creatives', label: `Ad Library (${creativeAssets.length})` },
                { id: 'mediaplan', label: `Media Plan (${mediaPlans.length})` },
                { id: 'automations', label: `Automations (${automations.length})` },
                { id: 'comms', label: 'Comms, Surveys & VoIP' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap ${
                  subTab === t.id
                    ? 'bg-[#14121E] text-[#D7FF40]'
                    : 'text-[#5B586B] hover:text-[#14121E]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {subTab === 'media' && (
            <>
              <button
                type="button"
                onClick={() => setShowSimulator((v) => !v)}
                className={`px-3.5 py-2 text-xs whitespace-nowrap ${
                  showSimulator ? 'studio-btn-pop' : 'studio-btn-outline'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                ROAS Simulator
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewForm((f) => ({ ...f, clientId: clients[0]?.id ?? '' }));
                  setFormError(null);
                  setCreateOpen(true);
                }}
                className="studio-btn-primary px-4 py-2 text-xs"
              >
                <Plus className="w-4 h-4" />
                New Campaign
              </button>
            </>
          )}
          {subTab === 'automations' && (
            <button
              type="button"
              onClick={() => setAutoModalOpen(true)}
              className="studio-btn-primary px-4 py-2 text-xs"
            >
              <Plus className="w-4 h-4" />
              New Automation
            </button>
          )}
        </div>
      </div>

      {subTab === 'utm' && (
        <UtmBuilderPanel
          clients={clients}
          utmLinks={utmLinks}
          onCreateUtmLink={onCreateUtmLink}
          onDeleteUtmLink={onDeleteUtmLink}
        />
      )}

      {subTab === 'creatives' && (
        <CreativeLibraryPanel
          currency={currency}
          clients={clients}
          creativeAssets={creativeAssets}
          onCreateCreativeAsset={onCreateCreativeAsset}
          onUpdateCreativeStatus={onUpdateCreativeStatus}
          onDeleteCreativeAsset={onDeleteCreativeAsset}
        />
      )}

      {subTab === 'mediaplan' && (
        <MediaPlanGridPanel
          currency={currency}
          clients={clients}
          mediaPlans={mediaPlans}
          onCreateMediaPlan={onCreateMediaPlan}
          onDeleteMediaPlan={onDeleteMediaPlan}
        />
      )}

      {subTab === 'comms' && (
        <MarketingCommsHubPanel
          ownerId={ownerId}
          agencyName={agencyName}
          currentUserName={currentUserName}
          canDelete={canDeleteComms}
          clients={clients}
          leads={leadContacts}
          broadcasts={commsBroadcasts}
          surveys={npsSurveys}
          onCreateBroadcast={async (item) => {
            if (onCreateCommsBroadcast) await onCreateCommsBroadcast(item);
          }}
          onUpdateBroadcast={async (id, patch) => {
            if (onUpdateCommsBroadcast) await onUpdateCommsBroadcast(id, patch);
          }}
          onDeleteBroadcast={async (id) => {
            if (onDeleteCommsBroadcast) await onDeleteCommsBroadcast(id);
          }}
          onCreateSurvey={async (item) => {
            if (onCreateNpsSurvey) await onCreateNpsSurvey(item);
          }}
          onDeleteSurvey={async (id) => {
            if (onDeleteNpsSurvey) await onDeleteNpsSurvey(id);
          }}
        />
      )}

      {subTab === 'media' && (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="studio-card-sm p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
                Managed Spend / Budget
              </div>
              <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
                {formatCurrency(totals.spent, currency)}
              </div>
              <div className="text-xs font-medium text-[#5B586B] mt-0.5 tabular-nums">
                of {formatCurrency(totals.budget, currency)} budget
              </div>
            </div>

            <div className="studio-card-sm p-4 bg-[#D7FF40]">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#14121E]">
                Blended ROAS
              </div>
              <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
                {totals.roas}x
              </div>
              <div className="text-xs font-bold text-[#14121E]/80 mt-0.5">
                Attributed return on ad spend
              </div>
            </div>

            <div className="studio-card-sm p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
                Attributed Revenue
              </div>
              <div className="font-display text-2xl font-extrabold text-[#7C3AED] mt-1 tabular-nums">
                {formatCurrency(totals.rev, currency)}
              </div>
              <div className="text-xs font-medium text-[#5B586B] mt-0.5">Across active flights</div>
            </div>

            <div className="studio-card-sm p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B586B]">
                Conversions · Blended CPA
              </div>
              <div className="font-display text-2xl font-extrabold text-[#14121E] mt-1 tabular-nums">
                {totals.conv.toLocaleString()}
              </div>
              <div className="text-xs font-medium text-[#5B586B] mt-0.5 tabular-nums">
                Avg CPA {formatCurrency(totals.cpa, currency)}
              </div>
            </div>
          </div>

          {/* Interactive ROAS & Budget What-If Simulator */}
          {showSimulator && (
            <div className="studio-card p-5 bg-[#14121E] text-white space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#D7FF40]">
                    Interactive Media Forecast Sandbox
                  </div>
                  <h2 className="font-display text-lg font-extrabold text-white">
                    Budget Scale &amp; Creative Lift What-If Simulator
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSimScalePct(125);
                    setSimRoasLift(10);
                  }}
                  className="text-xs font-bold text-[#D7FF40] underline self-start sm:self-auto"
                >
                  Reset Baseline
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-center">
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span className="text-white/80">Spend Scale Factor</span>
                      <span className="font-mono text-[#D7FF40]">{simScalePct}%</span>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={250}
                      step={5}
                      value={simScalePct}
                      onChange={(e) => setSimScalePct(Number(e.target.value))}
                      className="w-full accent-[#D7FF40]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span className="text-white/80">Creative ROAS Lift</span>
                      <span className="font-mono text-[#D7FF40]">
                        {simRoasLift >= 0 ? `+${simRoasLift}%` : `${simRoasLift}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-25}
                      max={50}
                      step={5}
                      value={simRoasLift}
                      onChange={(e) => setSimRoasLift(Number(e.target.value))}
                      className="w-full accent-[#FF5C35]"
                    />
                  </div>
                </div>

                <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border-2 border-white/20 bg-white/5 p-3.5">
                    <div className="text-[10px] font-bold uppercase text-white/60">
                      Projected Ad Spend
                    </div>
                    <div className="font-display text-xl font-extrabold text-white mt-1 tabular-nums">
                      {formatCurrency(simProjection.projectedSpend, currency)}
                    </div>
                  </div>
                  <div className="rounded-xl border-2 border-[#D7FF40] bg-[#D7FF40]/15 p-3.5">
                    <div className="text-[10px] font-bold uppercase text-[#D7FF40]">
                      Projected Revenue ({simProjection.projectedRoas}x)
                    </div>
                    <div className="font-display text-xl font-extrabold text-[#D7FF40] mt-1 tabular-nums">
                      {formatCurrency(simProjection.projectedRev, currency)}
                    </div>
                  </div>
                  <div className="rounded-xl border-2 border-white/20 bg-white/5 p-3.5">
                    <div className="text-[10px] font-bold uppercase text-white/60">
                      Incremental Revenue Delta
                    </div>
                    <div
                      className={`font-display text-xl font-extrabold mt-1 tabular-nums ${
                        simProjection.incrementalRev >= 0 ? 'text-[#2DD4BF]' : 'text-[#FB7185]'
                      }`}
                    >
                      {simProjection.incrementalRev >= 0 ? '+' : ''}
                      {formatCurrency(simProjection.incrementalRev, currency)}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Filters */}
          <div className="studio-card-sm p-3.5 flex flex-wrap items-center gap-3">
            <select
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              aria-label="Filter campaigns by client"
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
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              aria-label="Filter campaigns by channel"
              className="studio-input w-auto px-3 py-1.5 text-xs font-semibold"
            >
              <option value="all">All Channels</option>
              {CAMPAIGN_CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </div>

          {/* Campaigns Table */}
          <div className="studio-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-[#14121E] text-[11px] font-bold uppercase tracking-wider text-[#14121E] bg-[#F5F2EB]">
                    <th className="py-3 px-4">Campaign / Client</th>
                    <th className="py-3 px-4">Channel</th>
                    <th className="py-3 px-4">Pacing</th>
                    <th className="py-3 px-4 text-right">CTR / CPA</th>
                    <th className="py-3 px-4 text-right">ROAS</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-[#14121E]/10 text-sm">
                  {filtered.map((c) => {
                    const m = computeCampaignMetrics(c);
                    return (
                      <tr key={c.id} className="hover:bg-[#FFFBF4] transition">
                        <td className="py-3.5 px-4">
                          <div className="font-display font-bold text-[#14121E]">{c.name}</div>
                          <div className="text-xs text-[#5B586B]">
                            {c.clientName} · {c.startDate} to {c.endDate}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="text-xs font-bold px-2.5 py-1 rounded-lg border-2 border-[#14121E] bg-[#F5F2EB] text-[#14121E] whitespace-nowrap">
                            {c.channel}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 min-w-[180px]">
                          <div className="flex justify-between text-xs mb-1 tabular-nums">
                            <span className="font-bold text-[#14121E]">
                              {formatCurrency(c.spent, currency)}
                            </span>
                            <span className="text-[#5B586B]">
                              / {formatCurrency(c.budget, currency)} ({m.pacingPct}%)
                            </span>
                          </div>
                          <div className="w-full h-2.5 bg-[#F5F2EB] border border-[#14121E] rounded-full overflow-hidden">
                            <div
                              className={`h-full ${
                                m.pacingState === 'over'
                                  ? 'bg-[#FF5C35]'
                                  : m.pacingState === 'under'
                                    ? 'bg-[#F59E0B]'
                                    : 'bg-[#7C3AED]'
                              }`}
                              style={{ width: `${Math.min(100, m.pacingPct)}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums">
                          <div className="text-xs font-bold text-[#14121E]">{m.ctr}% CTR</div>
                          <div className="text-xs text-[#5B586B]">
                            {formatCurrency(m.cpa, currency)} CPA
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums">
                          <span
                            className={`font-display text-sm font-extrabold ${
                              m.roas >= 3
                                ? 'text-[#0D9488]'
                                : m.roas >= 1.5
                                  ? 'text-[#14121E]'
                                  : 'text-[#E11D48]'
                            }`}
                          >
                            {m.roas}x
                          </span>
                          <div className="text-[11px] text-[#5B586B]">
                            {formatCurrency(c.revenueAttributed, currency)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-md border capitalize ${STATUS_BADGE[c.status]}`}
                          >
                            {c.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <a
                              href={
                                buildCampaignStatusNudge(
                                  c,
                                  clients.find((cl) => cl.id === c.clientId || cl.name === c.clientName),
                                  currency,
                                  agencyName,
                                ).whatsappUrl
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Send live ${c.name} report to client on WhatsApp`}
                              aria-label={`Send ${c.name} report on WhatsApp`}
                              className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#DCFCE7] px-2 py-1 text-[11px] font-extrabold text-[#166534] hover:brightness-95 transition"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span className="hidden xl:inline">WA</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => toggleCampaignPause(c)}
                              title={c.status === 'active' ? 'Pause campaign' : 'Resume campaign'}
                              aria-label={c.status === 'active' ? `Pause ${c.name}` : `Resume ${c.name}`}
                              className="studio-btn-outline p-1.5"
                            >
                              {c.status === 'active' ? (
                                <Pause className="w-3.5 h-3.5" />
                              ) : (
                                <Play className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => openMetricsModal(c)}
                              className="studio-btn-pop px-2.5 py-1 text-[11px]"
                            >
                              <Edit3 className="w-3 h-3" />
                              KPIs
                            </button>
                            <ConfirmDeleteButton
                              ariaLabel={`Delete ${c.name}`}
                              onConfirm={() => onDeleteCampaign(c.id)}
                              size="sm"
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-sm text-[#5B586B]">
                        No campaigns found for the selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
      {subTab === 'automations' && (
        /* Marketing Automation Workflows */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {automations.map((flow) => (
            <div key={flow.id} className="studio-card p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md border-2 border-[#14121E] bg-[#D7FF40] text-[#14121E]">
                    {flow.channel}
                  </span>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-md border capitalize ${
                      flow.status === 'active'
                        ? 'bg-[#CCFBF1] text-[#0F766E] border-[#14121E]'
                        : flow.status === 'paused'
                          ? 'bg-[#FEF3C7] text-[#92400E] border-[#14121E]'
                          : 'bg-[#F5F2EB] text-[#5B586B] border-[#14121E]'
                    }`}
                  >
                    {flow.status}
                  </span>
                </div>

                <h3 className="font-display text-base font-extrabold text-[#14121E] mt-3">
                  {flow.name}
                </h3>

                <div className="mt-3 space-y-2 text-xs">
                  <div className="rounded-xl border-2 border-[#14121E]/15 bg-[#F5F2EB] px-3 py-2">
                    <span className="text-[10px] font-bold uppercase text-[#5B586B] block">
                      Trigger
                    </span>
                    <span className="font-semibold text-[#14121E]">{flow.trigger}</span>
                  </div>
                  <div className="rounded-xl border-2 border-[#14121E]/15 bg-[#FFFBF4] px-3 py-2">
                    <span className="text-[10px] font-bold uppercase text-[#5B586B] block">
                      Automated Action
                    </span>
                    <span className="text-[#14121E]">{flow.actionSummary}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-3 border-t-2 border-[#14121E]/10 pt-3">
                <div className="grid grid-cols-2 gap-3 tabular-nums">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[#5B586B]">Enrolled</div>
                    <div className="font-display text-lg font-extrabold text-[#14121E]">
                      {flow.enrolledCount.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[#5B586B]">
                      Conversion
                    </div>
                    <div className="font-display text-lg font-extrabold text-[#7C3AED]">
                      {flow.conversionRate}%
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {onRunAutomation && (
                      <button
                        type="button"
                        onClick={() => onRunAutomation(flow)}
                        className="studio-btn-pop px-2.5 py-1.5 text-[11px]"
                      >
                        <Zap className="w-3.5 h-3.5" />
                        Run Now
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAutomationStatus(
                          flow.id,
                          flow.status === 'active' ? 'paused' : 'active',
                        )
                      }
                      className="studio-btn-outline px-2.5 py-1.5 text-[11px]"
                    >
                      {flow.status === 'active' ? (
                        <>
                          <Pause className="w-3 h-3" /> Pause
                        </>
                      ) : (
                        <>
                          <Play className="w-3 h-3" /> Activate
                        </>
                      )}
                    </button>
                  </div>
                  <ConfirmDeleteButton
                    ariaLabel={`Delete ${flow.name}`}
                    onConfirm={() => onDeleteAutomation(flow.id)}
                    size="sm"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* New Campaign Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Launch New Media Campaign"
      >
        <form onSubmit={handleCreateCampaign} className="space-y-4">
          {formError && (
            <div className="p-3 text-xs font-semibold text-[#9F1239] bg-[#FFE4E6] border-2 border-[#14121E] rounded-xl">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Campaign Name *
              </label>
              <input
                type="text"
                required
                value={newForm.name}
                onChange={(e) => setNewForm({ ...newForm, name: e.target.value })}
                placeholder="e.g. Q1 Meta Advantage+ Prospecting"
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Client *</label>
              <select
                value={newForm.clientId}
                onChange={(e) => setNewForm({ ...newForm, clientId: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Channel</label>
              <select
                value={newForm.channel}
                onChange={(e) =>
                  setNewForm({ ...newForm, channel: e.target.value as CampaignChannel })
                }
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {CAMPAIGN_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Monthly Budget ({currency})
              </label>
              <input
                type="number"
                min="0"
                value={newForm.budget}
                onChange={(e) => setNewForm({ ...newForm, budget: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Initial Spend ({currency})
              </label>
              <input
                type="number"
                min="0"
                value={newForm.spent}
                onChange={(e) => setNewForm({ ...newForm, spent: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Start Date</label>
              <input
                type="date"
                value={newForm.startDate}
                onChange={(e) => setNewForm({ ...newForm, startDate: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">End Date</label>
              <input
                type="date"
                value={newForm.endDate}
                onChange={(e) => setNewForm({ ...newForm, endDate: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="studio-btn-primary px-5 py-2 text-xs disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Create Campaign'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Update Live KPIs Modal */}
      <Modal
        open={Boolean(editingMetrics)}
        onClose={() => setEditingMetrics(null)}
        title={`Update Live KPIs · ${editingMetrics?.name ?? ''}`}
      >
        <form onSubmit={handleUpdateMetrics} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Spend ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={metricsForm.spent}
                onChange={(e) => setMetricsForm({ ...metricsForm, spent: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Attributed Revenue ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={metricsForm.revenueAttributed}
                onChange={(e) =>
                  setMetricsForm({ ...metricsForm, revenueAttributed: e.target.value })
                }
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Impressions</label>
              <input
                type="number"
                min="0"
                value={metricsForm.impressions}
                onChange={(e) => setMetricsForm({ ...metricsForm, impressions: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Clicks</label>
              <input
                type="number"
                min="0"
                value={metricsForm.clicks}
                onChange={(e) => setMetricsForm({ ...metricsForm, clicks: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">Conversions</label>
              <input
                type="number"
                min="0"
                value={metricsForm.conversions}
                onChange={(e) => setMetricsForm({ ...metricsForm, conversions: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingMetrics(null)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="studio-btn-primary px-5 py-2 text-xs disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Metrics'}
            </button>
          </div>
        </form>
      </Modal>

      {/* New Automation Modal */}
      <Modal
        open={autoModalOpen}
        onClose={() => setAutoModalOpen(false)}
        title="Create Marketing Automation Flow"
      >
        <form onSubmit={handleCreateAutomation} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">Flow Name *</label>
              <input
                type="text"
                required
                value={autoForm.name}
                onChange={(e) => setAutoForm({ ...autoForm, name: e.target.value })}
                placeholder="e.g. Retainer Renewal 30-Day Executive Summary"
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Channel</label>
              <select
                value={autoForm.channel}
                onChange={(e) =>
                  setAutoForm({ ...autoForm, channel: e.target.value as AutomationChannel })
                }
                className="studio-input w-full px-3 py-2 text-sm"
              >
                {AUTOMATION_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Est. Conversion (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={autoForm.conversionRate}
                onChange={(e) => setAutoForm({ ...autoForm, conversionRate: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">Trigger Event</label>
              <input
                type="text"
                required
                value={autoForm.trigger}
                onChange={(e) => setAutoForm({ ...autoForm, trigger: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Automated Action Summary
              </label>
              <textarea
                rows={2}
                required
                value={autoForm.actionSummary}
                onChange={(e) => setAutoForm({ ...autoForm, actionSummary: e.target.value })}
                className="studio-input w-full px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAutoModalOpen(false)}
              className="studio-btn-outline px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" className="studio-btn-primary px-5 py-2 text-xs">
              Save Automation
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
