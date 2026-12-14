import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Image,
  Link2,
  Plus,
  Table2,
  Trash2,
} from 'lucide-react';
import type {
  CampaignChannel,
  Client,
  CreativeAsset,
  CreativeFormat,
  CreativeStatus,
  CurrencyCode,
  MediaPlanRow,
  UtmLink,
} from '../types/erp';
import {
  CAMPAIGN_CHANNELS,
  CREATIVE_FORMATS,
  CREATIVE_STATUSES,
} from '../types/erp';
import {
  buildUtmUrl,
  formatCurrency,
  isSafeHttpUrl,
} from '../utils/erpCalculations';
import { Modal } from './Modal';

const CREATIVE_BADGE: Record<CreativeStatus, string> = {
  winner: 'bg-[#D7FF40] text-[#14121E] border-[#14121E]',
  testing: 'bg-[#E0E7FF] text-[#3730A3] border-[#14121E]',
  fatigued: 'bg-[#FFE4E6] text-[#9F1239] border-[#14121E]',
  paused: 'bg-[#F5F2EB] text-[#5B586B] border-[#14121E]',
};

interface UtmBuilderPanelProps {
  clients: Client[];
  utmLinks: UtmLink[];
  onCreateUtmLink: (input: Omit<UtmLink, 'id' | 'ownerId'>) => void;
  onDeleteUtmLink: (id: string) => void;
}

export function UtmBuilderPanel({
  clients,
  utmLinks,
  onCreateUtmLink,
  onDeleteUtmLink,
}: UtmBuilderPanelProps) {
  const [clientId, setClientId] = useState(clients[0]?.id ?? '');
  const [label, setLabel] = useState('');
  const [baseUrl, setBaseUrl] = useState('https://');
  const [source, setSource] = useState('meta');
  const [medium, setMedium] = useState('paid_social');
  const [campaign, setCampaign] = useState('');
  const [content, setContent] = useState('');
  const [term, setTerm] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const preview = useMemo(
    () => buildUtmUrl({ baseUrl, source, medium, campaign, content, term }),
    [baseUrl, source, medium, campaign, content, term],
  );

  const handleCopy = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard blocked in sandboxed iframe
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) {
      setFormError('Give this tracking link a clear label.');
      return;
    }
    if (preview.error || !preview.url) {
      setFormError(preview.error || 'Enter a valid http(s) URL and UTM parameters.');
      return;
    }
    const client = clients.find((c) => c.id === clientId);
    onCreateUtmLink({
      clientId: client?.id ?? '',
      clientName: client?.name ?? 'Agency Campaign',
      label: label.trim().slice(0, 140),
      baseUrl: baseUrl.trim().slice(0, 400),
      source: source.trim().toLowerCase().slice(0, 80),
      medium: medium.trim().toLowerCase().slice(0, 80),
      campaign: campaign.trim().toLowerCase().slice(0, 100),
      content: content.trim().toLowerCase().slice(0, 100),
      term: term.trim().toLowerCase().slice(0, 100),
      fullUrl: preview.url.slice(0, 800),
    });
    setFormError(null);
    setLabel('');
    setCampaign('');
    setContent('');
    setTerm('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <form onSubmit={handleSave} className="studio-card p-5 space-y-3.5 lg:col-span-5">
        <div className="flex items-center gap-2">
          <Link2 className="w-4 h-4 text-[#6D3BFF]" />
          <h2 className="font-display text-lg font-extrabold text-[#14121E]">
            UTM &amp; Attribution Link Builder
          </h2>
        </div>

        {formError && (
          <div className="rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] px-3 py-2 text-xs font-bold text-[#9F1239]">
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[#14121E] mb-1">Client Account</label>
            <select
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="studio-input text-xs"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#14121E] mb-1">Link Label *</label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Q1 Launch — Meta Video #1"
              className="studio-input text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-[#14121E] mb-1">
            Destination URL (https://...) *
          </label>
          <input
            type="url"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://clientdomain.com/landing-page"
            className="studio-input text-xs font-mono"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-xs font-bold text-[#14121E] mb-1">utm_source *</label>
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="meta"
              className="studio-input text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#14121E] mb-1">utm_medium *</label>
            <input
              type="text"
              value={medium}
              onChange={(e) => setMedium(e.target.value)}
              placeholder="paid_social"
              className="studio-input text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#14121E] mb-1">utm_campaign *</label>
            <input
              type="text"
              value={campaign}
              onChange={(e) => setCampaign(e.target.value)}
              placeholder="q1_growth"
              className="studio-input text-xs font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-bold text-[#14121E] mb-1">
              utm_content (Creative)
            </label>
            <input
              type="text"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="hook_3_ugc"
              className="studio-input text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#14121E] mb-1">
              utm_term (Audience)
            </label>
            <input
              type="text"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="lookalike_1pct"
              className="studio-input text-xs font-mono"
            />
          </div>
        </div>

        <div className="rounded-xl border-2 border-[#14121E] bg-[#14121E] p-3 text-white">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#D7FF40]">
              Live Tagged URL Preview
            </span>
            {preview.url && (
              <button
                type="button"
                onClick={() => void handleCopy('preview', preview.url!)}
                className="inline-flex items-center gap-1 rounded-md bg-[#D7FF40] px-2 py-0.5 text-[10px] font-bold text-[#14121E]"
              >
                {copiedId === 'preview' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                Copy
              </button>
            )}
          </div>
          <p className="font-mono text-[11px] break-all text-white/90">
            {preview.url || preview.error}
          </p>
        </div>

        <button type="submit" className="studio-btn-primary w-full justify-center py-2.5 text-xs">
          <Plus className="w-4 h-4" />
          Save to UTM Library
        </button>
      </form>

      <div className="studio-card overflow-hidden lg:col-span-7">
        <div className="p-4 border-b-2 border-[#14121E] bg-[#F5F2EB] flex items-center justify-between">
          <h3 className="font-display text-base font-extrabold text-[#14121E]">
            Saved Attribution Links ({utmLinks.length})
          </h3>
          <span className="text-[11px] font-semibold text-[#5B586B]">
            Standardized lowercase UTM taxonomy
          </span>
        </div>

        <div className="divide-y-2 divide-[#14121E]/10">
          {utmLinks.map((item) => (
            <div key={item.id} className="p-4 space-y-2 hover:bg-[#FFFBF4]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-display text-sm font-extrabold text-[#14121E]">
                    {item.label}
                  </div>
                  <div className="text-xs text-[#5B586B] mt-0.5">
                    {item.clientName} · <span className="font-mono">{item.source}</span> /{' '}
                    <span className="font-mono">{item.medium}</span> /{' '}
                    <span className="font-mono">{item.campaign}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopy(item.id, item.fullUrl)}
                    className="studio-btn-pop px-2.5 py-1 text-[11px]"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="w-3 h-3" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" /> Copy
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteUtmLink(item.id)}
                    aria-label={`Delete ${item.label}`}
                    className="p-1.5 text-[#5B586B] hover:text-[#E11D48]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="rounded-lg border border-[#14121E]/15 bg-[#F5F2EB] px-2.5 py-1.5 font-mono text-[11px] text-[#14121E] break-all">
                {item.fullUrl}
              </div>
            </div>
          ))}
          {utmLinks.length === 0 && (
            <div className="p-8 text-center text-sm text-[#5B586B]">
              No saved UTM links yet. Build your first tracking URL on the left.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface CreativeLibraryPanelProps {
  currency: CurrencyCode;
  clients: Client[];
  creativeAssets: CreativeAsset[];
  onCreateCreativeAsset: (input: Omit<CreativeAsset, 'id' | 'ownerId'>) => void;
  onUpdateCreativeStatus: (id: string, status: CreativeStatus) => void;
  onDeleteCreativeAsset: (id: string) => void;
}

export function CreativeLibraryPanel({
  currency,
  clients,
  creativeAssets,
  onCreateCreativeAsset,
  onUpdateCreativeStatus,
  onDeleteCreativeAsset,
}: CreativeLibraryPanelProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | CreativeStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    clientId: clients[0]?.id ?? '',
    campaignName: '',
    title: '',
    channel: 'Meta Ads' as CampaignChannel,
    format: '9:16 Video' as CreativeFormat,
    status: 'testing' as CreativeStatus,
    hookLine: '',
    ctr: '2.4',
    roas: '3.8',
    spend: '2500',
    assetUrl: '',
  });

  const filtered = useMemo(
    () =>
      statusFilter === 'all'
        ? creativeAssets
        : creativeAssets.filter((a) => a.status === statusFilter),
    [creativeAssets, statusFilter],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const client = clients.find((c) => c.id === form.clientId) ?? clients[0];
    if (!client || !form.title.trim()) return;
    const safeUrl = isSafeHttpUrl(form.assetUrl) ? form.assetUrl.trim().slice(0, 300) : '';
    onCreateCreativeAsset({
      clientId: client.id,
      clientName: client.name,
      campaignName: form.campaignName.trim().slice(0, 140),
      title: form.title.trim().slice(0, 160),
      channel: form.channel,
      format: form.format,
      status: form.status,
      hookLine: form.hookLine.trim().slice(0, 400),
      ctr: Math.max(0, Math.min(100, Number(form.ctr) || 0)),
      roas: Math.max(0, Number(form.roas) || 0),
      spend: Math.max(0, Number(form.spend) || 0),
      assetUrl: safeUrl,
    });
    setModalOpen(false);
    setForm((f) => ({ ...f, title: '', hookLine: '', assetUrl: '' }));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'winner', 'testing', 'fatigued', 'paused'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl border-2 border-[#14121E] text-xs font-bold capitalize transition ${
                statusFilter === st
                  ? 'bg-[#14121E] text-[#D7FF40]'
                  : 'bg-white text-[#14121E] hover:bg-[#F5F2EB]'
              }`}
            >
              {st === 'all' ? `All Creatives (${creativeAssets.length})` : st}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="studio-btn-primary px-4 py-2 text-xs"
        >
          <Plus className="w-4 h-4" />
          Log Creative Asset
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((asset) => (
          <div key={asset.id} className="studio-card p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md border-2 border-[#14121E] bg-[#F5F2EB]">
                    {asset.channel}
                  </span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md border border-[#14121E]/30 bg-white text-[#5B586B]">
                    {asset.format}
                  </span>
                </div>
                <span
                  className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-md border-2 ${CREATIVE_BADGE[asset.status]}`}
                >
                  {asset.status}
                </span>
              </div>

              <div>
                <h3 className="font-display text-base font-extrabold text-[#14121E]">
                  {asset.title}
                </h3>
                <p className="text-xs text-[#5B586B]">
                  {asset.clientName}
                  {asset.campaignName ? ` · ${asset.campaignName}` : ''}
                </p>
              </div>

              {asset.hookLine && (
                <div className="rounded-xl border-2 border-[#14121E]/15 bg-[#FFFBF4] p-3 text-xs italic text-[#14121E]">
                  {asset.hookLine}
                </div>
              )}
            </div>

            <div className="space-y-3 border-t-2 border-[#14121E]/10 pt-3">
              <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                <div className="rounded-lg border border-[#14121E]/15 bg-[#F5F2EB] p-2">
                  <div className="text-[10px] font-bold uppercase text-[#5B586B]">CTR</div>
                  <div className="font-mono text-sm font-extrabold text-[#14121E]">
                    {asset.ctr}%
                  </div>
                </div>
                <div className="rounded-lg border border-[#14121E]/15 bg-[#F5F2EB] p-2">
                  <div className="text-[10px] font-bold uppercase text-[#5B586B]">ROAS</div>
                  <div className="font-mono text-sm font-extrabold text-[#0D9488]">
                    {asset.roas}x
                  </div>
                </div>
                <div className="rounded-lg border border-[#14121E]/15 bg-[#F5F2EB] p-2">
                  <div className="text-[10px] font-bold uppercase text-[#5B586B]">Spend</div>
                  <div className="font-mono text-sm font-extrabold text-[#14121E]">
                    {formatCurrency(asset.spend, currency)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label={`Change status for ${asset.title}`}
                    value={asset.status}
                    onChange={(e) =>
                      onUpdateCreativeStatus(asset.id, e.target.value as CreativeStatus)
                    }
                    className="studio-input w-auto px-2.5 py-1 text-xs font-bold"
                  >
                    {CREATIVE_STATUSES.map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                  {asset.assetUrl && isSafeHttpUrl(asset.assetUrl) && (
                    <a
                      href={asset.assetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="studio-btn-outline px-2.5 py-1 text-[11px]"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Preview
                    </a>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteCreativeAsset(asset.id)}
                  aria-label={`Delete ${asset.title}`}
                  className="p-1.5 text-[#5B586B] hover:text-[#E11D48]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Log Ad Creative Asset">
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">Creative Title *</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Hook #4 — Founder Demo Comparison"
                className="studio-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Client</label>
              <select
                value={form.clientId}
                onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                className="studio-input text-sm"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Campaign</label>
              <input
                type="text"
                value={form.campaignName}
                onChange={(e) => setForm({ ...form, campaignName: e.target.value })}
                placeholder="Holiday Scale"
                className="studio-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Channel</label>
              <select
                value={form.channel}
                onChange={(e) => setForm({ ...form, channel: e.target.value as CampaignChannel })}
                className="studio-input text-sm"
              >
                {CAMPAIGN_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Format</label>
              <select
                value={form.format}
                onChange={(e) => setForm({ ...form, format: e.target.value as CreativeFormat })}
                className="studio-input text-sm"
              >
                {CREATIVE_FORMATS.map((fmt) => (
                  <option key={fmt} value={fmt}>
                    {fmt}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Opening 3-Second Hook Line
              </label>
              <input
                type="text"
                value={form.hookLine}
                onChange={(e) => setForm({ ...form, hookLine: e.target.value })}
                placeholder='"Stop paying 3x for..."'
                className="studio-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">CTR (%)</label>
              <input
                type="number"
                step="0.01"
                value={form.ctr}
                onChange={(e) => setForm({ ...form, ctr: e.target.value })}
                className="studio-input text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">ROAS (x)</label>
              <input
                type="number"
                step="0.01"
                value={form.roas}
                onChange={(e) => setForm({ ...form, roas: e.target.value })}
                className="studio-input text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Spend ({currency})
              </label>
              <input
                type="number"
                value={form.spend}
                onChange={(e) => setForm({ ...form, spend: e.target.value })}
                className="studio-input text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">
                Frame.io / Figma URL
              </label>
              <input
                type="url"
                value={form.assetUrl}
                onChange={(e) => setForm({ ...form, assetUrl: e.target.value })}
                placeholder="https://frame.io/..."
                className="studio-input text-sm"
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
              <Image className="w-3.5 h-3.5" />
              Save Creative
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

interface MediaPlanGridPanelProps {
  currency: CurrencyCode;
  clients: Client[];
  mediaPlans: MediaPlanRow[];
  onCreateMediaPlan: (input: Omit<MediaPlanRow, 'id' | 'ownerId'>) => void;
  onDeleteMediaPlan: (id: string) => void;
}

export function MediaPlanGridPanel({
  currency,
  clients,
  mediaPlans,
  onCreateMediaPlan,
  onDeleteMediaPlan,
}: MediaPlanGridPanelProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    clientId: clients[0]?.id ?? '',
    quarter: 'Q1 2027',
    channel: 'Meta Ads' as CampaignChannel,
    month1Budget: '20000',
    month2Budget: '22000',
    month3Budget: '25000',
    actualSpend: '0',
    targetRoas: '4.0',
    notes: '',
  });

  const totals = useMemo(() => {
    const m1 = mediaPlans.reduce((s, r) => s + r.month1Budget, 0);
    const m2 = mediaPlans.reduce((s, r) => s + r.month2Budget, 0);
    const m3 = mediaPlans.reduce((s, r) => s + r.month3Budget, 0);
    const actual = mediaPlans.reduce((s, r) => s + r.actualSpend, 0);
    return { m1, m2, m3, qTotal: m1 + m2 + m3, actual };
  }, [mediaPlans]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const client = clients.find((c) => c.id === form.clientId) ?? clients[0];
    if (!client) return;
    onCreateMediaPlan({
      clientId: client.id,
      clientName: client.name,
      quarter: form.quarter.trim() || 'Q1 2027',
      channel: form.channel,
      month1Budget: Math.max(0, Number(form.month1Budget) || 0),
      month2Budget: Math.max(0, Number(form.month2Budget) || 0),
      month3Budget: Math.max(0, Number(form.month3Budget) || 0),
      actualSpend: Math.max(0, Number(form.actualSpend) || 0),
      targetRoas: Math.max(0, Number(form.targetRoas) || 0),
      notes: form.notes.trim().slice(0, 600),
    });
    setModalOpen(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-[#14121E]">
            Quarterly Media Plan &amp; Budget Allocation Grid
          </h2>
          <p className="text-xs text-[#5B586B]">
            Quarterly Flight Total:{' '}
            <strong className="font-mono text-[#14121E]">
              {formatCurrency(totals.qTotal, currency)}
            </strong>{' '}
            · Paced Spend:{' '}
            <strong className="font-mono text-[#6D3BFF]">
              {formatCurrency(totals.actual, currency)}
            </strong>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="studio-btn-primary px-4 py-2 text-xs"
        >
          <Plus className="w-4 h-4" />
          Add Media Plan Row
        </button>
      </div>

      <div className="studio-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b-2 border-[#14121E] text-[11px] font-bold uppercase tracking-wider text-[#14121E] bg-[#F5F2EB]">
                <th className="py-3 px-4">Client / Quarter</th>
                <th className="py-3 px-4">Channel</th>
                <th className="py-3 px-4 text-right">Month 1</th>
                <th className="py-3 px-4 text-right">Month 2</th>
                <th className="py-3 px-4 text-right">Month 3</th>
                <th className="py-3 px-4 text-right">Qtr Planned</th>
                <th className="py-3 px-4 text-right">Actual vs M1</th>
                <th className="py-3 px-4 text-right">Target ROAS</th>
                <th className="py-3 px-4 text-right">Del</th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-[#14121E]/10 text-sm tabular-nums">
              {mediaPlans.map((row) => {
                const qPlanned = row.month1Budget + row.month2Budget + row.month3Budget;
                const variance = row.actualSpend - row.month1Budget;
                const overM1 = row.actualSpend > row.month1Budget && row.month1Budget > 0;
                return (
                  <tr key={row.id} className="hover:bg-[#FFFBF4]">
                    <td className="py-3 px-4">
                      <div className="font-display font-bold text-[#14121E]">{row.clientName}</div>
                      <div className="text-xs text-[#5B586B]">
                        {row.quarter} {row.notes ? `· ${row.notes}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-xs font-bold px-2 py-0.5 rounded-md border border-[#14121E] bg-[#F5F2EB] whitespace-nowrap">
                        {row.channel}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs">
                      {formatCurrency(row.month1Budget, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs">
                      {formatCurrency(row.month2Budget, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs">
                      {formatCurrency(row.month3Budget, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-extrabold text-[#14121E]">
                      {formatCurrency(qPlanned, currency)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="font-mono text-xs font-bold text-[#14121E]">
                        {formatCurrency(row.actualSpend, currency)}
                      </div>
                      <div
                        className={`text-[10px] font-bold ${
                          overM1 ? 'text-[#E11D48]' : 'text-[#0D9488]'
                        }`}
                      >
                        {variance >= 0 ? '+' : ''}
                        {formatCurrency(variance, currency)} vs M1
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-bold text-[#6D3BFF]">
                      {row.targetRoas}x
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteMediaPlan(row.id)}
                        aria-label={`Delete media plan for ${row.clientName}`}
                        className="p-1 text-[#5B586B] hover:text-[#E11D48]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#14121E] bg-[#D7FF40]/40 font-mono text-xs font-extrabold text-[#14121E]">
                <td colSpan={2} className="py-3 px-4 font-display">
                  Agency Quarterly Totals
                </td>
                <td className="py-3 px-4 text-right">{formatCurrency(totals.m1, currency)}</td>
                <td className="py-3 px-4 text-right">{formatCurrency(totals.m2, currency)}</td>
                <td className="py-3 px-4 text-right">{formatCurrency(totals.m3, currency)}</td>
                <td className="py-3 px-4 text-right">{formatCurrency(totals.qTotal, currency)}</td>
                <td className="py-3 px-4 text-right">{formatCurrency(totals.actual, currency)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Quarterly Media Plan">
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Client</label>
              <select
                value={form.clientId}
                onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                className="studio-input text-sm"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Quarter</label>
              <input
                type="text"
                value={form.quarter}
                onChange={(e) => setForm({ ...form, quarter: e.target.value })}
                className="studio-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Channel</label>
              <select
                value={form.channel}
                onChange={(e) => setForm({ ...form, channel: e.target.value as CampaignChannel })}
                className="studio-input text-sm"
              >
                {CAMPAIGN_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Target ROAS (x)</label>
              <input
                type="number"
                step="0.1"
                value={form.targetRoas}
                onChange={(e) => setForm({ ...form, targetRoas: e.target.value })}
                className="studio-input text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Month 1 Budget</label>
              <input
                type="number"
                value={form.month1Budget}
                onChange={(e) => setForm({ ...form, month1Budget: e.target.value })}
                className="studio-input text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Month 2 Budget</label>
              <input
                type="number"
                value={form.month2Budget}
                onChange={(e) => setForm({ ...form, month2Budget: e.target.value })}
                className="studio-input text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Month 3 Budget</label>
              <input
                type="number"
                value={form.month3Budget}
                onChange={(e) => setForm({ ...form, month3Budget: e.target.value })}
                className="studio-input text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#14121E] mb-1">Actual Spend</label>
              <input
                type="number"
                value={form.actualSpend}
                onChange={(e) => setForm({ ...form, actualSpend: e.target.value })}
                className="studio-input text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#14121E] mb-1">Flight Notes</label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Primary objective or seasonal shift..."
                className="studio-input text-sm"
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
              <Table2 className="w-3.5 h-3.5" />
              Save Allocation
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
