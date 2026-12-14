import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  PhoneCall,
  Plus,
  Search,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import type { CurrencyCode, Deal, LeadContact } from '../types/erp';
import { BLUEPRINT_LIMITS } from '../types/erp';
import {
  generateSafeId,
  isSafeHttpUrl,
  sanitizeText,
  toCsv,
} from '../utils/erpCalculations';

export interface AreaLeadItem {
  id: string;
  name: string;
  category: string;
  phone: string;
  whatsappDigits: string;
  email: string;
  website: string;
  address: string;
  openingHours: string;
  lat: number;
  lng: number;
  distanceMeters: number;
  osmUrl: string;
}

interface LeadSearchApiResult {
  resolvedArea: string;
  center: { lat: number; lng: number };
  radiusMeters: number;
  source: 'gps' | 'area';
  cached: boolean;
  totalFound: number;
  withPhoneCount: number;
  leads: AreaLeadItem[];
  error?: string;
}

interface AreaLeadSearchViewProps {
  ownerId: string;
  currency: CurrencyCode;
  currentUserName?: string;
  existingDeals: Deal[];
  existingLeadContacts?: LeadContact[];
  onCreateDeal: (deal: Deal) => Promise<void>;
  onSaveToLeadSheet?: (lead: LeadContact) => Promise<void>;
  onNotify?: (msg: string) => void;
}

const QUICK_CATEGORIES = [
  { label: 'Cafes', query: 'cafe' },
  { label: 'Restaurants', query: 'restaurant' },
  { label: 'Shops', query: 'shop' },
  { label: 'Salons & Spas', query: 'salon' },
  { label: 'Gyms & Fitness', query: 'gym' },
  { label: 'Bakeries', query: 'bakery' },
  { label: 'Clinics', query: 'clinic' },
  { label: 'Boutiques', query: 'boutique' },
  { label: 'Hotels', query: 'hotel' },
  { label: 'Real Estate', query: 'real estate' },
];

const RADIUS_OPTIONS = [
  { label: '1 km', meters: 1000 },
  { label: '2 km', meters: 2000 },
  { label: '3 km', meters: 3000 },
  { label: '5 km', meters: 5000 },
  { label: '10 km', meters: 10000 },
];

function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '';
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function buildSafeTelHref(phone: string): string {
  const firstPhone = phone.split('/')[0]?.trim() || phone;
  const cleaned = firstPhone.replace(/[^0-9+]/g, '');
  return cleaned ? `tel:${cleaned}` : '#';
}

export function AreaLeadSearchView({
  ownerId,
  currency,
  currentUserName = '',
  existingDeals,
  existingLeadContacts = [],
  onCreateDeal,
  onSaveToLeadSheet,
  onNotify,
}: AreaLeadSearchViewProps) {
  const [query, setQuery] = useState('cafe');
  const [area, setArea] = useState('');
  const [phoneQuery, setPhoneQuery] = useState('');
  const [radiusMeters, setRadiusMeters] = useState(3000);
  const [phoneOnly, setPhoneOnly] = useState(false);

  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LeadSearchApiResult | null>(null);
  const [localFilter, setLocalFilter] = useState('');
  const [addedIds, setAddedIds] = useState<Set<string>>(() => new Set());
  const [savedSheetIds, setSavedSheetIds] = useState<Set<string>>(() => new Set());
  const [savingSheetId, setSavingSheetId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);

  const existingCompanySet = useMemo(
    () => new Set(existingDeals.map((d) => d.companyName.trim().toLowerCase())),
    [existingDeals],
  );

  const existingSheetSet = useMemo(
    () => new Set(existingLeadContacts.map((l) => l.businessName.trim().toLowerCase())),
    [existingLeadContacts],
  );

  const runSearch = async (overrides?: {
    query?: string;
    area?: string;
    coords?: { lat: number; lng: number } | null;
    radiusMeters?: number;
    phoneOnly?: boolean;
    phoneQuery?: string;
  }) => {
    const nextQuery = overrides?.query ?? query;
    const nextArea = overrides?.area ?? area;
    const nextCoords = overrides && 'coords' in overrides ? overrides.coords : gpsCoords;
    const nextRadius = overrides?.radiusMeters ?? radiusMeters;
    const nextPhoneOnly = overrides?.phoneOnly ?? phoneOnly;
    const nextPhoneQuery = overrides?.phoneQuery ?? phoneQuery;

    if (!nextCoords && !nextArea.trim()) {
      setError('Enter an area / city / pin code or tap "Use My GPS" to discover nearby leads.');
      return;
    }

    setSearching(true);
    setError(null);
    try {
      const res = await fetch('/api/leads/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: nextQuery.trim(),
          area: nextCoords ? '' : nextArea.trim(),
          lat: nextCoords?.lat,
          lng: nextCoords?.lng,
          radiusMeters: nextRadius,
          phoneOnly: nextPhoneOnly,
          phoneQuery: nextPhoneQuery.trim(),
        }),
      });
      const json = (await res.json()) as LeadSearchApiResult;
      if (!res.ok) {
        setError(json.error || 'Could not search nearby leads right now.');
        return;
      }
      setResult(json);
      if (json.source === 'gps' && json.resolvedArea && !nextArea.trim()) {
        setArea(json.resolvedArea);
      }
    } catch {
      setError('Network error while contacting the free OpenStreetMap directory. Please retry.');
    } finally {
      setSearching(false);
    }
  };

  const handleUseGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('GPS geolocation is not supported by this browser. Enter an area or pin code instead.');
      return;
    }
    setLocatingGps(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: Math.round(pos.coords.latitude * 1e6) / 1e6,
          lng: Math.round(pos.coords.longitude * 1e6) / 1e6,
        };
        setGpsCoords(coords);
        setLocatingGps(false);
        onNotify?.('GPS location locked! Searching nearby businesses...');
        void runSearch({ coords, area: '' });
      },
      (geoErr) => {
        setLocatingGps(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setError('Location permission was denied. Allow GPS in your browser or type any area/pin code.');
        } else if (geoErr.code === geoErr.TIMEOUT) {
          setError('GPS lock timed out. Try again or type your locality name.');
        } else {
          setError('Unable to read GPS coordinates on this device. Type any city or locality to search.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch();
  };

  const handleQuickCategory = (catQuery: string) => {
    setQuery(catQuery);
    if (gpsCoords || area.trim()) {
      void runSearch({ query: catQuery });
    }
  };

  const visibleLeads = useMemo(() => {
    if (!result) return [];
    const q = localFilter.trim().toLowerCase();
    const digits = localFilter.replace(/[^0-9]/g, '');
    return result.leads.filter((lead) => {
      if (phoneOnly && !lead.phone) return false;
      if (!q) return true;
      const phoneMatch = digits
        ? lead.phone.replace(/[^0-9]/g, '').includes(digits)
        : false;
      return (
        lead.name.toLowerCase().includes(q) ||
        lead.category.toLowerCase().includes(q) ||
        lead.address.toLowerCase().includes(q) ||
        lead.phone.toLowerCase().includes(q) ||
        phoneMatch
      );
    });
  }, [result, localFilter, phoneOnly]);

  const handleAddToPipeline = async (lead: AreaLeadItem) => {
    setAddingId(lead.id);
    try {
      const closeDate = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
      const defaultRetainer = currency === 'INR' ? 25000 : 1500;
      const noteParts = [
        `Category: ${lead.category}`,
        lead.phone ? `Phone: ${lead.phone}` : 'Phone: Not listed on OSM',
        lead.address ? `Address: ${lead.address}` : '',
        lead.website ? `Website: ${lead.website}` : '',
        lead.openingHours ? `Hours: ${lead.openingHours}` : '',
        `Map: ${lead.osmUrl}`,
      ].filter(Boolean);

      const newDeal: Deal = {
        id: generateSafeId('deal'),
        ownerId,
        title: sanitizeText(`${lead.name} — ${lead.category} Growth Pitch`, 140),
        companyName: sanitizeText(lead.name, BLUEPRINT_LIMITS.nameMax),
        contactName: sanitizeText(
          lead.phone ? `Front Desk (${lead.phone.split('/')[0].trim()})` : 'Business Owner',
          100,
        ),
        contactEmail: sanitizeText(lead.email, BLUEPRINT_LIMITS.emailMax),
        stage: 'lead',
        value: defaultRetainer,
        probability: 15,
        expectedCloseDate: closeDate,
        serviceLines: ['Paid Social', 'SEO & Content'],
        notes: sanitizeText(noteParts.join(' | '), BLUEPRINT_LIMITS.notesMax),
      };

      await onCreateDeal(newDeal);
      setAddedIds((prev) => new Set(prev).add(lead.id));
      onNotify?.(`Added "${lead.name}" to your CRM Sales Pipeline.`);
    } finally {
      setAddingId(null);
    }
  };

  const handleSaveToSheet = async (lead: AreaLeadItem) => {
    if (!onSaveToLeadSheet) return;
    setSavingSheetId(lead.id);
    try {
      const noteParts = [
        lead.openingHours ? `Hours: ${lead.openingHours}` : '',
        `Map: ${lead.osmUrl}`,
      ].filter(Boolean);
      const record: LeadContact = {
        id: generateSafeId('lead'),
        ownerId,
        businessName: sanitizeText(lead.name, 140),
        contactPerson: '',
        phone: sanitizeText(lead.phone, 40),
        email: sanitizeText(lead.email, 160),
        area: sanitizeText(lead.address || result?.resolvedArea || '', 140),
        category: sanitizeText(lead.category, 80),
        source: 'Area Lead Search',
        generatedBy: sanitizeText(currentUserName || 'Area Search', 100),
        status: 'new',
        followUpDate: '',
        estimatedValue: 0,
        website: sanitizeText(lead.website, 300),
        notes: sanitizeText(noteParts.join(' | '), 1000),
      };
      await onSaveToLeadSheet(record);
      setSavedSheetIds((prev) => new Set(prev).add(lead.id));
      onNotify?.(`Saved "${lead.name}" to Lead Contact Sheet.`);
    } finally {
      setSavingSheetId(null);
    }
  };

  const handleCopyPhone = (lead: AreaLeadItem) => {
    if (!lead.phone) return;
    void navigator.clipboard?.writeText(lead.phone);
    setCopiedId(lead.id);
    onNotify?.(`Copied phone: ${lead.phone}`);
    window.setTimeout(() => setCopiedId((prev) => (prev === lead.id ? null : prev)), 2000);
  };

  const handleExportCsv = () => {
    if (visibleLeads.length === 0) return;
    const csv = toCsv(
      ['Business Name', 'Category', 'Phone', 'Email', 'Website', 'Address', 'Distance (m)', 'Opening Hours', 'Map URL'],
      visibleLeads.map((l) => [
        l.name,
        l.category,
        l.phone,
        l.email,
        l.website,
        l.address,
        l.distanceMeters,
        l.openingHours,
        l.osmUrl,
      ]),
    );
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'desimuchads-area-leads.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify?.(`Exported ${visibleLeads.length} local leads to CSV.`);
  };

  return (
    <div className="space-y-4">
      {/* Free Area + GPS + Phone Search Studio Panel */}
      <div className="studio-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0D9488]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>100% Free Lead Discovery · OpenStreetMap GPS &amp; Phone Finder</span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#14121E] mt-0.5">
              Nearby Business &amp; Area Lead Search
            </h2>
            <p className="text-xs text-[#5B586B] mt-0.5">
              Search cafes, shops, salons, gyms, clinics, or any keyword by GPS location, locality, or phone number — zero API cost.
            </p>
          </div>
          <button
            type="button"
            onClick={handleUseGps}
            disabled={locatingGps || searching}
            className="studio-btn-pop px-4 py-2.5 text-xs shrink-0 self-start sm:self-center disabled:opacity-60"
          >
            {locatingGps ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Crosshair className="w-4 h-4" />
            )}
            {locatingGps ? 'Locating GPS...' : 'Use My GPS'}
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            {/* Keyword / Business Type */}
            <div className="md:col-span-4">
              <label htmlFor="lead-query" className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E] mb-1">
                Business / Keyword / Anything
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-[#5B586B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="lead-query"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cafes, shops, salons, dentist, bakery..."
                  className="studio-input w-full !pl-9 !py-2 text-xs sm:text-sm"
                />
              </div>
            </div>

            {/* Area / City / GPS */}
            <div className="md:col-span-4">
              <label htmlFor="lead-area" className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E] mb-1">
                Area, City or Pin Code
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-[#FF5C35] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="lead-area"
                  type="text"
                  value={area}
                  onChange={(e) => {
                    setArea(e.target.value);
                    if (gpsCoords) setGpsCoords(null);
                  }}
                  placeholder="e.g., Bandra West Mumbai or 400050"
                  className="studio-input w-full !pl-9 !py-2 text-xs sm:text-sm"
                />
              </div>
            </div>

            {/* Phone / Area Code Filter */}
            <div className="md:col-span-2">
              <label htmlFor="lead-phone" className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E] mb-1">
                Phone / Code
              </label>
              <div className="relative">
                <Phone className="w-3.5 h-3.5 text-[#0D9488] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="lead-phone"
                  type="text"
                  value={phoneQuery}
                  onChange={(e) => setPhoneQuery(e.target.value)}
                  placeholder="e.g. 9820, 022"
                  className="studio-input w-full !pl-8 !py-2 text-xs sm:text-sm font-mono"
                />
              </div>
            </div>

            {/* Radius */}
            <div className="md:col-span-2">
              <label htmlFor="lead-radius" className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E] mb-1">
                Radius
              </label>
              <select
                id="lead-radius"
                value={radiusMeters}
                onChange={(e) => setRadiusMeters(Number(e.target.value))}
                className="studio-input w-full !py-2 text-xs sm:text-sm font-bold"
              >
                {RADIUS_OPTIONS.map((opt) => (
                  <option key={opt.meters} value={opt.meters}>
                    Within {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Controls row: GPS active pill + With Phone Only + Submit */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-extrabold text-[#14121E] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={phoneOnly}
                  onChange={(e) => setPhoneOnly(e.target.checked)}
                  className="h-4 w-4 accent-[#7C3AED]"
                />
                <span>With Phone Number Only</span>
              </label>

              {gpsCoords && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border-2 border-[#14121E] bg-[#CCFBF1] px-2.5 py-1 text-[11px] font-mono font-bold text-[#0F766E]">
                  <Crosshair className="w-3 h-3" />
                  GPS Locked ({gpsCoords.lat.toFixed(4)}, {gpsCoords.lng.toFixed(4)})
                  <button
                    type="button"
                    onClick={() => setGpsCoords(null)}
                    aria-label="Clear GPS lock"
                    className="ml-1 hover:text-[#14121E]"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={searching}
              className="studio-btn-primary px-5 py-2 text-xs sm:text-sm disabled:opacity-60"
            >
              {searching ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              {searching ? 'Searching Directory...' : 'Search Area Leads'}
            </button>
          </div>
        </form>

        {/* 1-Tap Popular Niche Chips */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t-2 border-dashed border-[#14121E]/15">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#5B586B] mr-1">
            Quick Search:
          </span>
          {QUICK_CATEGORIES.map((cat) => (
            <button
              key={cat.query}
              type="button"
              onClick={() => handleQuickCategory(cat.query)}
              className={`rounded-lg border-2 px-2.5 py-1 text-xs font-bold transition whitespace-nowrap ${
                query.trim().toLowerCase() === cat.query
                  ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                  : 'border-[#14121E]/25 bg-white text-[#14121E] hover:border-[#14121E] hover:bg-[#F5F2EB]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] px-4 py-3 text-xs font-bold text-[#9F1239]"
          >
            {error}
          </div>
        )}
      </div>

      {/* Results Area */}
      {result && (
        <div className="space-y-4">
          {/* Summary & Live Result Filter Bar */}
          <div className="studio-card-sm px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-[#14121E]">
                <span className="rounded-md border border-[#14121E] bg-[#D7FF40] px-2 py-0.5 font-mono">
                  {visibleLeads.length} leads
                </span>
                <span className="rounded-md border border-[#14121E] bg-[#CCFBF1] text-[#0F766E] px-2 py-0.5 font-mono">
                  {visibleLeads.filter((l) => Boolean(l.phone)).length} with phone
                </span>
                <span className="text-[#5B586B] truncate max-w-md">
                  Near {result.resolvedArea} ({result.radiusMeters / 1000} km)
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#5B586B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={localFilter}
                  onChange={(e) => setLocalFilter(e.target.value)}
                  placeholder="Filter results or phone..."
                  className="studio-input !pl-8 !py-1.5 !w-48 text-xs"
                />
              </div>
              <button
                type="button"
                disabled={visibleLeads.length === 0}
                onClick={handleExportCsv}
                className="studio-btn-outline px-3 py-1.5 text-xs disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
          </div>

          {visibleLeads.length === 0 ? (
            <div className="studio-card p-10 text-center space-y-2">
              <p className="font-display text-base font-extrabold text-[#14121E]">
                No matching places found in this radius
              </p>
              <p className="text-xs text-[#5B586B] max-w-md mx-auto">
                Try increasing the radius to 5 km or 10 km, turning off &ldquo;With Phone Number Only&rdquo;,
                or searching a broader keyword like &ldquo;shop&rdquo; or &ldquo;cafe&rdquo;.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleLeads.map((lead) => {
                const alreadyInCrm =
                  addedIds.has(lead.id) || existingCompanySet.has(lead.name.trim().toLowerCase());
                const safeWebsite = isSafeHttpUrl(lead.website) ? lead.website : '';
                return (
                  <article
                    key={lead.id}
                    className="studio-card-sm p-4 flex flex-col justify-between gap-3 hover:-translate-y-0.5 transition"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-display text-base font-extrabold text-[#14121E] leading-snug break-words">
                            {lead.name}
                          </h3>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span className="rounded border border-[#14121E] bg-[#F5F2EB] px-1.5 py-0.5 text-[10px] font-extrabold text-[#14121E]">
                              {lead.category}
                            </span>
                            <span className="font-mono text-[10px] font-bold text-[#5B586B]">
                              {formatDistance(lead.distanceMeters)} away
                            </span>
                          </div>
                        </div>
                        <a
                          href={lead.osmUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open on OpenStreetMap"
                          aria-label={`Open ${lead.name} on map`}
                          className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E] hover:bg-[#D7FF40] transition shrink-0"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                        </a>
                      </div>

                      {lead.address && (
                        <p className="text-xs text-[#5B586B] leading-relaxed">
                          {lead.address}
                        </p>
                      )}

                      {lead.openingHours && (
                        <div className="flex items-center gap-1.5 text-[11px] text-[#5B586B]">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{lead.openingHours}</span>
                        </div>
                      )}

                      {/* Phone & Outreach Strip */}
                      <div
                        className={`rounded-xl border-2 border-[#14121E] px-3 py-2 flex flex-wrap items-center justify-between gap-2 ${
                          lead.phone ? 'bg-[#F0FDF4]' : 'bg-[#F5F2EB]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Phone className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                          {lead.phone ? (
                            <span className="font-mono text-xs font-extrabold text-[#14121E] truncate">
                              {lead.phone}
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-[#5B586B]">
                              No public phone listed
                            </span>
                          )}
                        </div>
                        {lead.phone && (
                          <div className="flex items-center gap-1 shrink-0">
                            <a
                              href={buildSafeTelHref(lead.phone)}
                              title="Call business"
                              aria-label={`Call ${lead.name}`}
                              className="rounded-md border border-[#14121E] bg-white p-1 text-[#14121E] hover:bg-[#D7FF40] transition"
                            >
                              <PhoneCall className="w-3.5 h-3.5" />
                            </a>
                            {lead.whatsappDigits && (
                              <a
                                href={`https://wa.me/${lead.whatsappDigits}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Message on WhatsApp"
                                aria-label={`WhatsApp ${lead.name}`}
                                className="rounded-md border border-[#14121E] bg-[#22C55E] p-1 text-white hover:brightness-95 transition"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => handleCopyPhone(lead)}
                              title="Copy phone number"
                              aria-label={`Copy phone for ${lead.name}`}
                              className="rounded-md border border-[#14121E] bg-white p-1 text-[#14121E] hover:bg-[#F5F2EB] transition"
                            >
                              {copiedId === lead.id ? (
                                <Check className="w-3.5 h-3.5 text-[#0F766E]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Footer Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t-2 border-dashed border-[#14121E]/15">
                      {safeWebsite ? (
                        <a
                          href={safeWebsite}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#7C3AED] hover:underline truncate max-w-[115px]"
                        >
                          <Globe className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Website</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="text-[11px] font-medium text-[#5B586B]">
                          OSM Lead
                        </span>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        {onSaveToLeadSheet && (
                          <button
                            type="button"
                            disabled={
                              savedSheetIds.has(lead.id) ||
                              existingSheetSet.has(lead.name.trim().toLowerCase()) ||
                              savingSheetId === lead.id
                            }
                            onClick={() => void handleSaveToSheet(lead)}
                            className={`inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] px-2.5 py-1.5 text-xs font-extrabold transition ${
                              savedSheetIds.has(lead.id) ||
                              existingSheetSet.has(lead.name.trim().toLowerCase())
                                ? 'bg-[#EDE9FE] text-[#6D28D9] cursor-default'
                                : 'bg-white text-[#14121E] hover:bg-[#FEF08A]'
                            }`}
                          >
                            {savedSheetIds.has(lead.id) ||
                            existingSheetSet.has(lead.name.trim().toLowerCase()) ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                In Sheet
                              </>
                            ) : (
                              <>
                                <Table2 className="w-3.5 h-3.5" />
                                Save to Sheet
                              </>
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={alreadyInCrm || addingId === lead.id}
                          onClick={() => void handleAddToPipeline(lead)}
                          className={`inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] px-2.5 py-1.5 text-xs font-extrabold transition ${
                            alreadyInCrm
                              ? 'bg-[#CCFBF1] text-[#0F766E] cursor-default'
                              : 'bg-[#14121E] text-[#D7FF40] hover:brightness-110'
                          }`}
                        >
                          {alreadyInCrm ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              In Pipeline
                            </>
                          ) : addingId === lead.id ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Adding...
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" />
                              Pipeline
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
