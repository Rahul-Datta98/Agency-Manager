import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Crosshair,
  ExternalLink,
  Filter,
  Globe,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import type { LeadContact } from '../types/erp';
import { getClientAuthHeaders, reportApiDiagnosticError } from '../lib/apiClient';
import {
  AREA_LEAD_NICHE_PRESETS,
  AREA_RADIUS_OPTIONS,
  buildAreaLeadSafeTelHref,
  buildCompactAreaLabel,
  buildGoogleMapsSearchUrl,
  buildLeadContactFromAreaLead,
  filterAreaLeadsLocally,
  findAreaLeadDuplicateIds,
  formatDistance,
  FREE_LEAD_CACHE_MINUTES,
  FREE_LEAD_SEARCH_LIMIT_PER_MIN,
  getSafeExternalHref,
  type AreaLeadItem,
  type AreaLeadRateLimit,
  type AreaLeadSearchResponse,
} from '../utils/areaLeadFinder';
import { Modal } from './Modal';

interface AreaLeadFinderModalProps {
  open: boolean;
  ownerId: string;
  currentUserName: string;
  todayIso: string;
  existingLeads: LeadContact[];
  onClose: () => void;
  onCreateLead: (lead: LeadContact) => Promise<void>;
  onBulkCreateLeads: (leads: LeadContact[]) => Promise<void>;
  onNotify?: (msg: string) => void;
}

export function AreaLeadFinderModal({
  open,
  ownerId,
  currentUserName,
  todayIso,
  existingLeads,
  onClose,
  onCreateLead,
  onBulkCreateLeads,
  onNotify,
}: AreaLeadFinderModalProps) {
  const [query, setQuery] = useState('Cafe');
  const [area, setArea] = useState('');
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [radiusMeters, setRadiusMeters] = useState(3000);
  const [phoneOnly, setPhoneOnly] = useState(false);

  const [searching, setSearching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultMeta, setResultMeta] = useState<{
    resolvedArea: string;
    totalFound: number;
    withPhoneCount: number;
    cached: boolean;
    source: 'gps' | 'area';
  } | null>(null);
  const [results, setResults] = useState<AreaLeadItem[]>([]);
  const [localFilter, setLocalFilter] = useState('');

  const [rateLimit, setRateLimit] = useState<AreaLeadRateLimit>({
    limit: FREE_LEAD_SEARCH_LIMIT_PER_MIN,
    remaining: FREE_LEAD_SEARCH_LIMIT_PER_MIN,
    resetInSeconds: 60,
    windowSeconds: 60,
  });
  const [cooldownSec, setCooldownSec] = useState(0);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());
  const [addingId, setAddingId] = useState<string | null>(null);
  const [bulkImporting, setBulkImporting] = useState(false);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => {
        if (prev <= 1) {
          setRateLimit((rl) => ({
            ...rl,
            remaining: rl.limit,
            resetInSeconds: rl.windowSeconds,
          }));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  const duplicateIds = useMemo(
    () => findAreaLeadDuplicateIds(results, existingLeads),
    [results, existingLeads],
  );

  const visibleResults = useMemo(
    () => filterAreaLeadsLocally(results, localFilter),
    [results, localFilter],
  );

  const newVisibleResults = useMemo(
    () => visibleResults.filter((item) => !duplicateIds.has(item.id) && !addedIds.has(item.id)),
    [visibleResults, duplicateIds, addedIds],
  );

  const areaLabelForImport = useMemo(
    () => buildCompactAreaLabel(resultMeta?.resolvedArea || '', area),
    [resultMeta?.resolvedArea, area],
  );

  const applyServerRateLimit = (rl?: AreaLeadRateLimit, is429 = false) => {
    if (!rl) return;
    setRateLimit(rl);
    if (is429 || rl.remaining === 0) {
      setCooldownSec(Math.max(1, rl.resetInSeconds || 60));
    }
  };

  const runSearch = async (overrideGps?: { lat: number; lng: number } | null) => {
    const activeGps = overrideGps !== undefined ? overrideGps : gpsCoords;
    const cleanArea = area.trim();
    if (!activeGps && !cleanArea) {
      setErrorMsg('Enter an area, city, or pin code — or tap "Use My GPS".');
      return;
    }

    setSearching(true);
    setErrorMsg(null);
    setSelectedIds(new Set());
    try {
      const authHeaders = await getClientAuthHeaders();
      const res = await fetch('/api/leads/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          query: query.trim(),
          area: cleanArea,
          ...(activeGps ? { lat: activeGps.lat, lng: activeGps.lng } : {}),
          radiusMeters,
          phoneOnly,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as AreaLeadSearchResponse;
      applyServerRateLimit(json.rateLimit, res.status === 429);

      if (!res.ok) {
        const msg = json.error || 'Could not search free leads right now. Please try again.';
        if (res.status !== 429 && res.status !== 404) {
          reportApiDiagnosticError('/api/leads/search', res.status, msg);
        }
        setErrorMsg(msg);
        return;
      }

      const list = Array.isArray(json.leads) ? json.leads : [];
      setResults(list);
      setLocalFilter('');
      setResultMeta({
        resolvedArea: json.resolvedArea || cleanArea || 'Nearby GPS Area',
        totalFound: json.totalFound ?? list.length,
        withPhoneCount: json.withPhoneCount ?? list.filter((l) => Boolean(l.phone)).length,
        cached: Boolean(json.cached),
        source: json.source || (activeGps ? 'gps' : 'area'),
      });
      onNotify?.(
        json.cached
          ? `Loaded ${list.length} cached free leads (0 quota used).`
          : `Found ${list.length} free leads around ${buildCompactAreaLabel(json.resolvedArea || cleanArea)}.`,
      );
    } catch {
      setErrorMsg('Network issue while searching OpenStreetMap. Please try again.');
    } finally {
      setSearching(false);
    }
  };

  const handleUseGps = () => {
    setErrorMsg(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg('GPS location is unavailable on this browser. Type a city or pin code instead.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setGpsCoords(coords);
        setLocatingGps(false);
        void runSearch(coords);
      },
      (err) => {
        setLocatingGps(false);
        setErrorMsg(
          err.code === 1
            ? 'Location permission blocked. Allow location or type an area/pin code.'
            : 'Could not detect GPS location. Try typing an area or pin code.',
        );
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  };

  const handleAddSingle = async (item: AreaLeadItem) => {
    setAddingId(item.id);
    try {
      const lead = buildLeadContactFromAreaLead(item, {
        ownerId,
        currentUserName: currentUserName || 'Team',
        todayIso,
        areaLabel: areaLabelForImport,
      });
      await onCreateLead(lead);
      setAddedIds((prev) => {
        const next = new Set(prev);
        next.add(item.id);
        return next;
      });
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
      onNotify?.(`Added "${item.name}" to your Lead Datasheet.`);
    } finally {
      setAddingId(null);
    }
  };

  const handleBulkImport = async () => {
    const picked = results.filter(
      (item) => selectedIds.has(item.id) && !duplicateIds.has(item.id) && !addedIds.has(item.id),
    );
    if (picked.length === 0) return;
    setBulkImporting(true);
    try {
      const mapped = picked.map((item) =>
        buildLeadContactFromAreaLead(item, {
          ownerId,
          currentUserName: currentUserName || 'Team',
          todayIso,
          areaLabel: areaLabelForImport,
        }),
      );
      await onBulkCreateLeads(mapped);
      setAddedIds((prev) => {
        const next = new Set(prev);
        picked.forEach((p) => next.add(p.id));
        return next;
      });
      setSelectedIds(new Set());
      onNotify?.(`Imported ${mapped.length} free leads into your Lead Datasheet!`);
    } finally {
      setBulkImporting(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllNew = () => {
    setSelectedIds(new Set(newVisibleResults.map((item) => item.id)));
  };

  const isRateLimited = cooldownSec > 0 && rateLimit.remaining === 0;
  const googleFallbackUrl = buildGoogleMapsSearchUrl(
    query.trim() || 'businesses',
    area.trim() || resultMeta?.resolvedArea || '',
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Free Area Lead Finder (OpenStreetMap)"
    >
      <div className="space-y-3.5 max-h-[80vh] overflow-y-auto pr-1">
        {/* Transparent Free & Rate Limit Banner */}
        <div className="rounded-xl border-2 border-[#14121E] bg-[#14121E] px-3 py-2.5 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-[#D7FF40] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#14121E]">
              <Sparkles className="w-3 h-3" />
              100% Free · ₹0 Cost
            </span>
            <span className="text-[11px] font-bold text-white/90">
              Up to <span className="text-[#D7FF40] font-black">{rateLimit.limit} live searches / min</span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-extrabold ${
                isRateLimited
                  ? 'bg-[#FFE4E6] text-[#9F1239]'
                  : rateLimit.remaining <= 4
                    ? 'bg-[#FEF3C7] text-[#92400E]'
                    : 'bg-[#CCFBF1] text-[#0F766E]'
              }`}
            >
              <Clock className="w-3 h-3" />
              {isRateLimited
                ? `Wait ${cooldownSec}s`
                : `${rateLimit.remaining} / ${rateLimit.limit} left this min`}
            </span>
          </div>
          <p className="w-full text-[10px] font-medium text-white/70">
            Powered by free OpenStreetMap directory (no API keys or paid credits). Repeat searches stay cached for {FREE_LEAD_CACHE_MINUTES} min and use 0 search quota.
          </p>
        </div>

        {/* Search Controls */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch();
          }}
          className="rounded-xl border-2 border-[#14121E] bg-[#FFFDF7] p-3 space-y-2.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-1">
                Niche / Keyword / Phone Prefix
              </label>
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g., Cafe, Salon, Gym, Blue Tokai"
                className="studio-input text-xs min-h-[40px]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B] mb-1">
                Area / City / Pin Code
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={area}
                  onChange={(e) => {
                    setArea(e.target.value);
                    if (gpsCoords && e.target.value.trim()) setGpsCoords(null);
                  }}
                  placeholder="e.g., Salt Lake, Kolkata or 400050"
                  className="studio-input text-xs min-h-[40px] flex-1"
                />
                <button
                  type="button"
                  disabled={locatingGps || searching}
                  onClick={handleUseGps}
                  title="Search around your current GPS location"
                  className={`inline-flex min-h-[40px] items-center gap-1 rounded-xl border-2 border-[#14121E] px-2.5 text-[11px] font-extrabold shrink-0 transition ${
                    gpsCoords
                      ? 'bg-[#CCFBF1] text-[#0F766E]'
                      : 'bg-white text-[#14121E] hover:bg-[#D7FF40]'
                  }`}
                >
                  {locatingGps ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Crosshair className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">{gpsCoords ? 'GPS On' : 'GPS'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Quick Niche Chips */}
          <div className="flex flex-wrap gap-1.5">
            {AREA_LEAD_NICHE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setQuery(preset)}
                className={`rounded-lg border px-2 py-0.5 text-[10px] font-extrabold transition ${
                  query.trim().toLowerCase() === preset.toLowerCase()
                    ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                    : 'border-[#14121E]/25 bg-white text-[#14121E] hover:bg-[#D7FF40]/50'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          {/* Radius + Phone Only + Submit */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-extrabold uppercase text-[#5B586B]">Radius:</span>
              {AREA_RADIUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRadiusMeters(opt.value)}
                  className={`rounded-lg border px-2 py-1 text-[10px] font-extrabold transition ${
                    radiusMeters === opt.value
                      ? 'border-[#14121E] bg-[#D7FF40] text-[#14121E]'
                      : 'border-[#14121E]/25 bg-white text-[#14121E] hover:bg-[#F5F2EB]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPhoneOnly((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[10px] font-extrabold transition ${
                  phoneOnly
                    ? 'border-[#0F766E] bg-[#0F766E] text-white'
                    : 'border-[#14121E]/25 bg-white text-[#14121E] hover:bg-[#CCFBF1]'
                }`}
              >
                <Phone className="w-3 h-3" />
                <span>Phone Only</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={searching || locatingGps || isRateLimited}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#14121E] px-4 py-2 text-xs font-extrabold text-[#D7FF40] shadow-[2px_2px_0_#7C3AED] hover:brightness-110 disabled:opacity-50 transition"
            >
              {searching ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              <span>
                {searching
                  ? 'Searching...'
                  : isRateLimited
                    ? `Wait ${cooldownSec}s`
                    : 'Find Free Leads'}
              </span>
            </button>
          </div>
        </form>

        {/* Error Message */}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] px-3 py-2 text-xs font-bold text-[#9F1239] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Results Meta & Bulk Bar */}
        {resultMeta && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#14121E]/20 bg-[#F5F2EB] px-3 py-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-2 font-bold text-[#14121E]">
                <MapPin className="w-3.5 h-3.5 text-[#7C3AED]" />
                <span>{buildCompactAreaLabel(resultMeta.resolvedArea)}</span>
                <span className="rounded bg-white px-1.5 py-0.5 border border-[#14121E]/20 font-mono text-[10px]">
                  {resultMeta.totalFound} found
                </span>
                <span className="rounded bg-[#CCFBF1] px-1.5 py-0.5 border border-[#0F766E]/30 font-mono text-[10px] text-[#0F766E]">
                  {resultMeta.withPhoneCount} w/ phone
                </span>
                {resultMeta.cached && (
                  <span className="rounded bg-[#D7FF40] px-1.5 py-0.5 border border-[#14121E] text-[10px] font-extrabold text-[#14121E]">
                    Cached · 0 quota used
                  </span>
                )}
              </div>

              <a
                href={googleFallbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[#14121E]/30 bg-white px-2 py-1 text-[10px] font-extrabold text-[#14121E] hover:bg-[#D7FF40]"
              >
                <ExternalLink className="w-3 h-3" />
                Open in Google Maps
              </a>
            </div>

            {results.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Filter className="w-3.5 h-3.5 text-[#5B586B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={localFilter}
                    onChange={(e) => setLocalFilter(e.target.value)}
                    placeholder="Filter these results (0 quota used)..."
                    className="studio-input text-xs pl-8 py-1.5 min-h-[36px]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={newVisibleResults.length === 0}
                    onClick={selectAllNew}
                    className="rounded-lg border border-[#14121E]/30 bg-white px-2.5 py-1.5 text-[11px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] disabled:opacity-40"
                  >
                    Select All New ({newVisibleResults.length})
                  </button>
                  {selectedIds.size > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedIds(new Set())}
                        className="rounded-lg border border-[#14121E]/25 bg-white px-2 py-1.5 text-[11px] font-bold text-[#5B586B]"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        disabled={bulkImporting}
                        onClick={() => void handleBulkImport()}
                        className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-[11px] font-extrabold text-[#14121E] shadow-[2px_2px_0_#14121E] hover:brightness-95 disabled:opacity-50"
                      >
                        {bulkImporting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Plus className="w-3.5 h-3.5" />
                        )}
                        Import Selected ({selectedIds.size})
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Lead Results List */}
        {resultMeta && visibleResults.length === 0 && !searching && (
          <div className="rounded-xl border border-dashed border-[#14121E]/30 bg-[#FAF8F2] p-6 text-center space-y-2">
            <p className="text-xs font-extrabold text-[#14121E]">
              No matching OpenStreetMap businesses found here.
            </p>
            <p className="text-[11px] text-[#5B586B]">
              Try increasing the radius, turning off Phone Only, or searching a broader keyword.
            </p>
            <a
              href={googleFallbackUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Search this area on Google Maps
            </a>
          </div>
        )}

        {visibleResults.length > 0 && (
          <div className="space-y-2">
            {visibleResults.map((item) => {
              const isDup = duplicateIds.has(item.id);
              const isAdded = addedIds.has(item.id);
              const isSelected = selectedIds.has(item.id);
              const telHref = buildAreaLeadSafeTelHref(item.phone);
              const safeWebsite = getSafeExternalHref(item.website);
              const safeOsmUrl = getSafeExternalHref(item.osmUrl);
              const gmUrl = buildGoogleMapsSearchUrl(item.name, item.address || area);

              return (
                <div
                  key={item.id}
                  className={`rounded-xl border-2 p-3 transition ${
                    isAdded
                      ? 'border-[#0F766E] bg-[#F0FDFA]'
                      : isSelected
                        ? 'border-[#7C3AED] bg-[#FAF7FF]'
                        : 'border-[#14121E]/20 bg-white hover:border-[#14121E]'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={isDup || isAdded}
                      onChange={() => toggleSelect(item.id)}
                      aria-label={`Select ${item.name}`}
                      className="mt-1 h-4 w-4 accent-[#7C3AED] cursor-pointer disabled:opacity-40"
                    />
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-display text-sm font-extrabold text-[#14121E]">
                              {item.name}
                            </span>
                            <span className="rounded border border-[#14121E]/20 bg-[#F5F2EB] px-1.5 py-0.5 text-[10px] font-bold text-[#5B586B]">
                              {item.category}
                            </span>
                            <span className="rounded bg-[#E0E7FF] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#3730A3]">
                              {formatDistance(item.distanceMeters)}
                            </span>
                            {isDup && !isAdded && (
                              <span className="rounded bg-[#FEF3C7] border border-[#D97706]/40 px-1.5 py-0.5 text-[10px] font-extrabold text-[#92400E]">
                                Already in CRM
                              </span>
                            )}
                            {isAdded && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-[#CCFBF1] border border-[#0F766E]/40 px-1.5 py-0.5 text-[10px] font-extrabold text-[#0F766E]">
                                <CheckCircle2 className="w-3 h-3" />
                                Added
                              </span>
                            )}
                          </div>
                          {item.address && (
                            <p className="text-[11px] font-medium text-[#5B586B] mt-0.5">
                              {item.address}
                            </p>
                          )}
                          {item.openingHours && (
                            <p className="text-[10px] font-semibold text-[#5B586B]">
                              Hours: {item.openingHours}
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={isDup || isAdded || addingId === item.id}
                          onClick={() => void handleAddSingle(item)}
                          className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border-2 px-3 py-1 text-[11px] font-extrabold shrink-0 transition ${
                            isAdded
                              ? 'border-[#0F766E] bg-[#CCFBF1] text-[#0F766E]'
                              : isDup
                                ? 'border-[#14121E]/20 bg-[#F5F2EB] text-[#5B586B]'
                                : 'border-[#14121E] bg-[#D7FF40] text-[#14121E] shadow-[2px_2px_0_#14121E] hover:brightness-95'
                          }`}
                        >
                          {addingId === item.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isAdded ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          <span>{isAdded ? 'Added' : isDup ? 'In CRM' : 'Add Lead'}</span>
                        </button>
                      </div>

                      {/* Contact & Quick Action Strip */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {item.phone && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#0F766E]/30 bg-[#CCFBF1]/60 px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#0F766E]">
                            <Phone className="w-3 h-3" />
                            {item.phone}
                          </span>
                        )}
                        {telHref && (
                          <a
                            href={telHref}
                            className="inline-flex items-center gap-1 rounded-md border border-[#14121E]/25 bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#14121E] hover:bg-[#D7FF40]"
                          >
                            Call
                          </a>
                        )}
                        {item.whatsappDigits && (
                          <a
                            href={`https://wa.me/${item.whatsappDigits}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-[#16A34A]/40 bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-extrabold text-[#166534] hover:brightness-95"
                          >
                            <MessageCircle className="w-3 h-3" />
                            WhatsApp
                          </a>
                        )}
                        {item.email && (
                          <a
                            href={`mailto:${item.email}`}
                            className="inline-flex items-center gap-1 rounded-md border border-[#14121E]/25 bg-white px-2 py-0.5 text-[10px] font-bold text-[#14121E] hover:bg-[#F5F2EB]"
                          >
                            <Mail className="w-3 h-3" />
                            {item.email}
                          </a>
                        )}
                        {safeWebsite && (
                          <a
                            href={safeWebsite}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-[#14121E]/25 bg-white px-2 py-0.5 text-[10px] font-bold text-[#3730A3] hover:bg-[#E0E7FF]"
                          >
                            <Globe className="w-3 h-3" />
                            Website
                          </a>
                        )}
                        <a
                          href={gmUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-[#14121E]/20 bg-[#FAF8F2] px-2 py-0.5 text-[10px] font-bold text-[#14121E] hover:bg-[#D7FF40]"
                          title="Open on Google Maps to check extra phone numbers or reviews"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Google Maps
                        </a>
                        {safeOsmUrl && (
                          <a
                            href={safeOsmUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-[#5B586B] hover:text-[#14121E]"
                          >
                            OSM
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
