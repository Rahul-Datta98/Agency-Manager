export interface AreaLead {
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

export interface LeadSearchInput {
  query?: string;
  area?: string;
  lat?: number;
  lng?: number;
  radiusMeters?: number;
  phoneOnly?: boolean;
  phoneQuery?: string;
}

export interface LeadSearchResult {
  resolvedArea: string;
  center: { lat: number; lng: number };
  radiusMeters: number;
  source: 'gps' | 'area';
  cached: boolean;
  totalFound: number;
  withPhoneCount: number;
  leads: AreaLead[];
}

export interface LeadSearchHandlerResponse {
  status: number;
  body: Record<string, unknown>;
}

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
] as const;

const USER_AGENT = 'DesiMuchadsERP/1.0 (Agency Lead Finder; contact: ops@desimuchads.in)';
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 60;
export const RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const RATE_LIMIT_MAX_PER_MIN = 15;

interface CacheEntry {
  expiresAt: number;
  result: LeadSearchResult;
}

const searchCache = new Map<string, CacheEntry>();
const ipRateBuckets = new Map<string, number[]>();

const CATEGORY_TAG_MAP: { keywords: string[]; clauses: string[] }[] = [
  {
    keywords: ['cafe', 'cafes', 'coffee', 'chai', 'tea', 'espresso', 'roastery'],
    clauses: ['["amenity"~"cafe|ice_cream",i]', '["shop"~"coffee|tea",i]'],
  },
  {
    keywords: ['restaurant', 'restaurants', 'food', 'dining', 'dhaba', 'bistro', 'eatery', 'kitchen'],
    clauses: ['["amenity"~"restaurant|fast_food|food_court",i]'],
  },
  {
    keywords: ['bakery', 'bakeries', 'cake', 'pastry', 'sweet', 'sweets', 'mithai', 'dessert'],
    clauses: ['["shop"~"bakery|pastry|confectionery",i]'],
  },
  {
    keywords: ['salon', 'salons', 'barber', 'hair', 'beauty', 'spa', 'parlour', 'parlor', 'makeup'],
    clauses: ['["shop"~"hairdresser|beauty|cosmetics",i]', '["leisure"~"spa",i]'],
  },
  {
    keywords: ['gym', 'gyms', 'fitness', 'workout', 'yoga', 'pilates', 'crossfit'],
    clauses: ['["leisure"~"fitness_centre|sports_centre|dance",i]', '["sport"~"fitness|yoga",i]'],
  },
  {
    keywords: ['shop', 'shops', 'store', 'stores', 'retail', 'mart', 'market', 'showroom'],
    clauses: ['["shop"]'],
  },
  {
    keywords: ['boutique', 'clothes', 'clothing', 'fashion', 'apparel', 'garment', 'textile', 'saree'],
    clauses: ['["shop"~"clothes|boutique|fashion|tailor|shoes|fabric",i]'],
  },
  {
    keywords: ['jewellery', 'jewelry', 'jeweller', 'gold', 'diamond'],
    clauses: ['["shop"~"jewelry|jewellery",i]'],
  },
  {
    keywords: ['clinic', 'clinics', 'doctor', 'dentist', 'dental', 'hospital', 'healthcare', 'physio'],
    clauses: ['["amenity"~"clinic|doctors|dentist|hospital",i]', '["healthcare"]'],
  },
  {
    keywords: ['pharmacy', 'medical', 'chemist', 'medicine'],
    clauses: ['["amenity"="pharmacy"]', '["shop"="chemist"]'],
  },
  {
    keywords: ['hotel', 'hotels', 'resort', 'lodge', 'hostel', 'stay', 'guesthouse'],
    clauses: ['["tourism"~"hotel|motel|guest_house|hostel|resort",i]'],
  },
  {
    keywords: ['bar', 'bars', 'pub', 'pubs', 'brewery', 'lounge', 'club', 'nightlife'],
    clauses: ['["amenity"~"bar|pub|nightclub",i]'],
  },
  {
    keywords: ['real estate', 'property', 'builder', 'broker', 'realtor'],
    clauses: ['["office"~"estate_agent|property_management",i]'],
  },
  {
    keywords: ['school', 'college', 'academy', 'coaching', 'tuition', 'institute', 'education'],
    clauses: ['["amenity"~"school|college|university|training|language_school",i]'],
  },
  {
    keywords: ['grocery', 'supermarket', 'kirana', 'organic', 'departmental'],
    clauses: ['["shop"~"supermarket|convenience|greengrocer|department_store",i]'],
  },
  {
    keywords: ['electronics', 'mobile', 'phone', 'laptop', 'computer', 'gadget'],
    clauses: ['["shop"~"electronics|mobile_phone|computer",i]'],
  },
  {
    keywords: ['car', 'auto', 'garage', 'mechanic', 'motor', 'bike', 'showroom'],
    clauses: ['["shop"~"car|car_repair|motorcycle|tyres",i]'],
  },
  {
    keywords: ['agency', 'office', 'coworking', 'studio', 'consulting', 'lawyer', 'ca', 'architect'],
    clauses: ['["office"]'],
  },
  {
    keywords: ['pet', 'vet', 'veterinary', 'grooming'],
    clauses: ['["shop"="pet"]', '["amenity"="veterinary"]'],
  },
  {
    keywords: ['florist', 'flower', 'flowers', 'gift', 'gifts'],
    clauses: ['["shop"~"florist|gift",i]'],
  },
];

export function escapeOverpassRegex(raw: string): string {
  return raw
    .trim()
    .slice(0, 80)
    .replace(/[.*+?^${}()|[\]\\"]/g, '\\$&');
}

export function normalizePhoneDigits(raw: string): string {
  return raw.replace(/[^0-9]/g, '');
}

export function isLikelyPhoneSearch(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const digits = normalizePhoneDigits(trimmed);
  const letters = trimmed.replace(/[^a-zA-Z]/g, '');
  return digits.length >= 3 && letters.length === 0;
}

export function isSafePublicHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && Boolean(parsed.hostname.includes('.'));
  } catch {
    return false;
  }
}

export function normalizeWebsiteUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (!isSafePublicHttpUrl(trimmed)) return '';
  const candidate = trimmed.startsWith('http://') || trimmed.startsWith('https://')
    ? trimmed
    : `https://${trimmed}`;
  try {
    return new URL(candidate).toString();
  } catch {
    return '';
  }
}

export function extractPhoneFromTags(tags: Record<string, string | undefined>): {
  phone: string;
  whatsappDigits: string;
} {
  const rawCandidates = [
    tags['phone'],
    tags['contact:phone'],
    tags['contact:mobile'],
    tags['mobile'],
    tags['telephone'],
    tags['contact:whatsapp'],
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .flatMap((v) => v.split(/[;,/]+/).map((part) => part.trim()))
    .filter((part) => normalizePhoneDigits(part).length >= 6);

  const uniquePhones: string[] = [];
  const seenDigits = new Set<string>();
  for (const p of rawCandidates) {
    const d = normalizePhoneDigits(p);
    if (!seenDigits.has(d)) {
      seenDigits.add(d);
      uniquePhones.push(p);
    }
  }

  const primary = uniquePhones[0] ?? '';
  const whatsappSource = tags['contact:whatsapp']?.trim() || primary;
  let waDigits = normalizePhoneDigits(whatsappSource);
  // If a standard 10-digit Indian mobile number has no country code, prefix 91 for wa.me convenience
  if (waDigits.length === 10 && /^[6-9]/.test(waDigits)) {
    waDigits = `91${waDigits}`;
  }

  return {
    phone: uniquePhones.slice(0, 2).join(' / '),
    whatsappDigits: waDigits.length >= 10 ? waDigits : '',
  };
}

export function formatOsmAddress(tags: Record<string, string | undefined>): string {
  if (tags['addr:full']?.trim()) {
    return tags['addr:full'].trim();
  }
  const parts = [
    tags['addr:housenumber'],
    tags['addr:housename'],
    tags['addr:street'],
    tags['addr:suburb'] || tags['addr:neighbourhood'],
    tags['addr:city'] || tags['addr:town'] || tags['addr:village'],
    tags['addr:postcode'],
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim());

  return parts.join(', ');
}

export function formatOsmCategory(tags: Record<string, string | undefined>): string {
  const raw =
    tags['cuisine'] ||
    tags['shop'] ||
    tags['amenity'] ||
    tags['office'] ||
    tags['leisure'] ||
    tags['healthcare'] ||
    tags['tourism'] ||
    tags['craft'] ||
    'Local Business';
  const primary = raw.split(/[;,]/)[0]?.trim() || 'Local Business';
  return primary
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function validateLeadSearchInput(raw: unknown): {
  valid?: {
    query: string;
    area: string;
    lat: number | null;
    lng: number | null;
    radiusMeters: number;
    phoneOnly: boolean;
    phoneQuery: string;
  };
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { error: 'Invalid search payload.' };
  }
  const obj = raw as Record<string, unknown>;
  const query = typeof obj.query === 'string' ? obj.query.trim().slice(0, 100) : '';
  const area = typeof obj.area === 'string' ? obj.area.trim().slice(0, 120) : '';
  const phoneQuery = typeof obj.phoneQuery === 'string' ? obj.phoneQuery.trim().slice(0, 32) : '';
  const phoneOnly = Boolean(obj.phoneOnly);

  const hasLat = typeof obj.lat === 'number' && Number.isFinite(obj.lat);
  const hasLng = typeof obj.lng === 'number' && Number.isFinite(obj.lng);
  let lat: number | null = null;
  let lng: number | null = null;

  if (hasLat || hasLng) {
    if (!hasLat || !hasLng) {
      return { error: 'Both latitude and longitude are required for GPS search.' };
    }
    const latNum = obj.lat as number;
    const lngNum = obj.lng as number;
    if (latNum < -90 || latNum > 90 || lngNum < -180 || lngNum > 180) {
      return { error: 'GPS coordinates are out of valid geographic bounds.' };
    }
    lat = Math.round(latNum * 1e6) / 1e6;
    lng = Math.round(lngNum * 1e6) / 1e6;
  }

  if (lat === null && !area) {
    return { error: 'Enter an area / city / pin code or tap "Use My GPS" to search nearby.' };
  }

  const rawRadius = typeof obj.radiusMeters === 'number' ? obj.radiusMeters : 3000;
  const radiusMeters = Math.max(300, Math.min(15000, Math.round(Number.isFinite(rawRadius) ? rawRadius : 3000)));

  return {
    valid: {
      query,
      area,
      lat,
      lng,
      radiusMeters,
      phoneOnly,
      phoneQuery,
    },
  };
}

export function buildOverpassQuery(params: {
  lat: number;
  lng: number;
  radiusMeters: number;
  query: string;
  phoneOnly: boolean;
  phoneQuery: string;
}): string {
  const { lat, lng, radiusMeters, query, phoneOnly, phoneQuery } = params;
  const around = `(around:${radiusMeters},${lat},${lng})`;
  const lines: string[] = [];

  const lower = query.toLowerCase().trim();
  const isPhoneDirect = isLikelyPhoneSearch(query) || Boolean(phoneQuery.trim());

  if (lower && !isLikelyPhoneSearch(query)) {
    // 1. Match known business niches to fast indexed OpenStreetMap tags
    let matchedCategory = false;
    for (const group of CATEGORY_TAG_MAP) {
      if (group.keywords.some((kw) => lower === kw || lower.includes(kw))) {
        matchedCategory = true;
        for (const clause of group.clauses) {
          lines.push(`  nw${around}${clause};`);
        }
      }
    }

    // 2. For custom keywords (brand/product/unlisted niche), match name/brand/shop/amenity
    if (!matchedCategory) {
      const escaped = escapeOverpassRegex(lower);
      if (escaped) {
        lines.push(`  nw${around}["name"~"${escaped}",i];`);
        lines.push(`  nw${around}["brand"~"${escaped}",i];`);
        lines.push(`  nw${around}["shop"~"${escaped}",i];`);
        lines.push(`  nw${around}["amenity"~"${escaped}",i];`);
      }
    }
  } else if (isPhoneDirect || phoneOnly) {
    // Direct phone number / area code discovery in area
    lines.push(`  nw${around}["phone"]["name"];`);
    lines.push(`  nw${around}["contact:phone"]["name"];`);
    lines.push(`  nw${around}["contact:mobile"]["name"];`);
    lines.push(`  nw${around}["mobile"]["name"];`);
    lines.push(`  nw${around}["contact:whatsapp"]["name"];`);
  } else {
    // Broad local business discovery around GPS / area
    lines.push(`  nw${around}["shop"]["name"];`);
    lines.push(`  nw${around}["amenity"~"cafe|restaurant|fast_food|clinic|dentist|pharmacy|bar",i]["name"];`);
    lines.push(`  nw${around}["office"]["name"];`);
    lines.push(`  nw${around}["leisure"~"fitness_centre|spa|sports_centre",i]["name"];`);
  }

  // Deduplicate identical QL lines
  const uniqueLines = Array.from(new Set(lines));

  return `[out:json][timeout:18];\n(\n${uniqueLines.join('\n')}\n);\nout center 120;`;
}

interface OsmRawElement {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string | undefined>;
}

export function parseOverpassElements(
  elements: OsmRawElement[],
  centerLat: number,
  centerLng: number,
): AreaLead[] {
  const leads: AreaLead[] = [];
  const seenKeys = new Set<string>();

  for (const el of elements) {
    const tags = el.tags;
    if (!tags) continue;
    const name = (tags['name'] || tags['brand'] || tags['operator'] || '').trim();
    if (!name) continue;

    const lat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
    const lng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;

    // Deduplicate overlapping node+way entries for the same venue
    const dedupeKey = `${name.toLowerCase()}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const { phone, whatsappDigits } = extractPhoneFromTags(tags);
    const email = (tags['email'] || tags['contact:email'] || '').trim().slice(0, 140);
    const website = normalizeWebsiteUrl(tags['website'] || tags['contact:website'] || tags['url'] || '');
    const address = formatOsmAddress(tags);
    const openingHours = (tags['opening_hours'] || '').trim().slice(0, 100);
    const category = formatOsmCategory(tags);
    const distanceMeters = haversineMeters(centerLat, centerLng, lat, lng);
    const osmType = el.type === 'way' || el.type === 'relation' ? el.type : 'node';
    const osmId = typeof el.id === 'number' ? el.id : 0;
    const osmUrl =
      osmId > 0
        ? `https://www.openstreetmap.org/${osmType}/${osmId}`
        : `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;

    leads.push({
      id: `osm_${osmType}_${osmId || Math.round(lat * 1e5)}`,
      name: name.slice(0, 120),
      category: category.slice(0, 60),
      phone,
      whatsappDigits,
      email,
      website,
      address: address.slice(0, 220),
      openingHours,
      lat,
      lng,
      distanceMeters,
      osmUrl,
    });
  }

  return leads;
}

export function filterAndSortLeads(
  leads: AreaLead[],
  options: { phoneOnly: boolean; phoneFilter: string },
): AreaLead[] {
  const digitsFilter = normalizePhoneDigits(options.phoneFilter);

  const filtered = leads.filter((lead) => {
    if (options.phoneOnly && !lead.phone) return false;
    if (digitsFilter) {
      const leadDigits = normalizePhoneDigits(lead.phone);
      if (!leadDigits || !leadDigits.includes(digitsFilter)) return false;
    }
    return true;
  });

  // Rank leads with phone numbers first, then closest distance
  return filtered.sort((a, b) => {
    const aHasPhone = a.phone ? 1 : 0;
    const bHasPhone = b.phone ? 1 : 0;
    if (aHasPhone !== bHasPhone) return bHasPhone - aHasPhone;
    return a.distanceMeters - b.distanceMeters;
  });
}

export interface LeadSearchRateLimitInfo {
  limit: number;
  remaining: number;
  resetInSeconds: number;
  windowSeconds: number;
}

function getRateLimitSnapshot(ip: string, now = Date.now()): LeadSearchRateLimitInfo {
  const bucket = ipRateBuckets.get(ip) ?? [];
  const recent = bucket.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  const oldest = recent[0];
  const resetInSeconds =
    recent.length >= RATE_LIMIT_MAX_PER_MIN && oldest
      ? Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 1000))
      : oldest
        ? Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 1000))
        : 60;
  return {
    limit: RATE_LIMIT_MAX_PER_MIN,
    remaining: Math.max(0, RATE_LIMIT_MAX_PER_MIN - recent.length),
    resetInSeconds,
    windowSeconds: Math.round(RATE_LIMIT_WINDOW_MS / 1000),
  };
}

function consumeLeadSearchRateLimit(ip: string): {
  allowed: boolean;
  rateLimit: LeadSearchRateLimitInfo;
} {
  const now = Date.now();
  const bucket = ipRateBuckets.get(ip) ?? [];
  const recent = bucket.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_PER_MIN) {
    ipRateBuckets.set(ip, recent);
    return { allowed: false, rateLimit: getRateLimitSnapshot(ip, now) };
  }
  recent.push(now);
  ipRateBuckets.set(ip, recent);
  return { allowed: true, rateLimit: getRateLimitSnapshot(ip, now) };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 15000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function geocodeArea(
  area: string,
): Promise<{ lat: number; lng: number; displayName: string } | null> {
  const params = new URLSearchParams({
    format: 'jsonv2',
    limit: '1',
    q: area,
  });
  const res = await fetchWithTimeout(
    `${NOMINATIM_BASE}/search?${params.toString()}`,
    {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    },
    10000,
  );
  if (!res.ok) {
    throw new Error(`Area geocoding returned HTTP ${res.status}`);
  }
  const items = (await res.json()) as { lat?: string; lon?: string; display_name?: string }[];
  if (!Array.isArray(items) || items.length === 0) return null;
  const first = items[0];
  const lat = Number(first.lat);
  const lng = Number(first.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return {
    lat,
    lng,
    displayName: typeof first.display_name === 'string' ? first.display_name : area,
  };
}

async function reverseGeocode(lat: number, lng: number): Promise<string> {
  try {
    const params = new URLSearchParams({
      format: 'jsonv2',
      lat: String(lat),
      lon: String(lng),
      zoom: '14',
    });
    const res = await fetchWithTimeout(
      `${NOMINATIM_BASE}/reverse?${params.toString()}`,
      {
        method: 'GET',
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
        },
      },
      7000,
    );
    if (!res.ok) return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    const json = (await res.json()) as {
      display_name?: string;
      address?: Record<string, string | undefined>;
    };
    const addr = json.address;
    if (addr) {
      const compact = [
        addr.suburb || addr.neighbourhood || addr.road,
        addr.city || addr.town || addr.village || addr.state_district,
        addr.state,
      ]
        .filter(Boolean)
        .join(', ');
      if (compact) return compact;
    }
    return json.display_name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  } catch {
    return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  }
}

async function queryOverpass(ql: string): Promise<OsmRawElement[]> {
  let lastError: string = 'Overpass API did not respond.';
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            'User-Agent': USER_AGENT,
            'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            Accept: 'application/json',
          },
          body: `data=${encodeURIComponent(ql)}`,
        },
        22000,
      );
      if (res.status === 429 || res.status === 504 || res.status >= 500) {
        lastError = `OpenStreetMap mirror busy (HTTP ${res.status})`;
        continue;
      }
      if (!res.ok) {
        lastError = `OpenStreetMap search error (HTTP ${res.status})`;
        continue;
      }
      const text = await res.text();
      if (!text.trim().startsWith('{')) {
        lastError = 'OpenStreetMap mirror returned non-JSON busy notice';
        continue;
      }
      const json = JSON.parse(text) as { elements?: OsmRawElement[] };
      return Array.isArray(json.elements) ? json.elements : [];
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network timeout';
    }
  }
  throw new Error(lastError);
}

interface NominatimPoiItem {
  osm_type?: string;
  osm_id?: number;
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  category?: string;
  type?: string;
  extratags?: Record<string, string | undefined>;
}

async function queryNominatimPoiFallback(params: {
  lat: number;
  lng: number;
  radiusMeters: number;
  query: string;
}): Promise<AreaLead[]> {
  const { lat, lng, radiusMeters, query } = params;
  const latDelta = radiusMeters / 111320;
  const lngDelta = radiusMeters / Math.max(10000, 111320 * Math.cos((lat * Math.PI) / 180));
  const viewbox = [
    (lng - lngDelta).toFixed(6),
    (lat + latDelta).toFixed(6),
    (lng + lngDelta).toFixed(6),
    (lat - latDelta).toFixed(6),
  ].join(',');

  const searchKeyword =
    query.trim() && !isLikelyPhoneSearch(query) ? query.trim() : 'shop';
  const searchParams = new URLSearchParams({
    format: 'jsonv2',
    q: searchKeyword,
    viewbox,
    bounded: '1',
    extratags: '1',
    addressdetails: '1',
    limit: '40',
  });

  const res = await fetchWithTimeout(
    `${NOMINATIM_BASE}/search?${searchParams.toString()}`,
    {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    },
    10000,
  );
  if (!res.ok) return [];
  const items = (await res.json()) as NominatimPoiItem[];
  if (!Array.isArray(items)) return [];

  const leads: AreaLead[] = [];
  for (const item of items) {
    const itemLat = Number(item.lat);
    const itemLng = Number(item.lon);
    if (!Number.isFinite(itemLat) || !Number.isFinite(itemLng)) continue;
    const distanceMeters = haversineMeters(lat, lng, itemLat, itemLng);
    if (distanceMeters > radiusMeters * 1.4) continue;

    const tags = item.extratags ?? {};
    const name = (item.name || item.display_name?.split(',')[0] || '').trim();
    if (!name) continue;
    const { phone, whatsappDigits } = extractPhoneFromTags(tags);
    const email = (tags['email'] || tags['contact:email'] || '').trim().slice(0, 140);
    const website = normalizeWebsiteUrl(tags['website'] || tags['contact:website'] || tags['url'] || '');
    const openingHours = (tags['opening_hours'] || '').trim().slice(0, 100);
    const category = (item.type || item.category || 'Local Business')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
    const osmType =
      item.osm_type === 'way' || item.osm_type === 'relation' ? item.osm_type : 'node';
    const osmId = typeof item.osm_id === 'number' ? item.osm_id : 0;

    leads.push({
      id: `nom_${osmType}_${osmId || Math.round(itemLat * 1e5)}`,
      name: name.slice(0, 120),
      category: category.slice(0, 60),
      phone,
      whatsappDigits,
      email,
      website,
      address: (item.display_name || '').slice(0, 220),
      openingHours,
      lat: itemLat,
      lng: itemLng,
      distanceMeters,
      osmUrl:
        osmId > 0
          ? `https://www.openstreetmap.org/${osmType}/${osmId}`
          : `https://www.openstreetmap.org/?mlat=${itemLat}&mlon=${itemLng}#map=17/${itemLat}/${itemLng}`,
    });
  }
  return leads;
}

export async function handleLeadSearchRequest(
  rawBody: unknown,
  clientIp: string,
): Promise<LeadSearchHandlerResponse> {
  const validation = validateLeadSearchInput(rawBody);
  if (!validation.valid) {
    return {
      status: 400,
      body: {
        error: validation.error || 'Invalid lead search request.',
        rateLimit: getRateLimitSnapshot(clientIp),
      },
    };
  }

  const { query, area, lat, lng, radiusMeters, phoneOnly, phoneQuery } = validation.valid;
  const effectivePhoneFilter = phoneQuery || (isLikelyPhoneSearch(query) ? query : '');

  const cacheKey = JSON.stringify({
    q: query.toLowerCase(),
    a: area.toLowerCase(),
    lat: lat !== null ? Number(lat.toFixed(3)) : null,
    lng: lng !== null ? Number(lng.toFixed(3)) : null,
    r: radiusMeters,
    po: phoneOnly,
    pq: normalizePhoneDigits(effectivePhoneFilter),
  });

  // Serve cached results instantly without consuming a live OpenStreetMap search slot.
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      status: 200,
      body: {
        ...cached.result,
        cached: true,
        rateLimit: getRateLimitSnapshot(clientIp),
      },
    };
  }

  const rl = consumeLeadSearchRateLimit(clientIp);
  if (!rl.allowed) {
    return {
      status: 429,
      body: {
        error: `Free limit reached (${RATE_LIMIT_MAX_PER_MIN} live searches/min). Try again in ${rl.rateLimit.resetInSeconds}s.`,
        rateLimit: rl.rateLimit,
      },
    };
  }

  try {
    let centerLat: number;
    let centerLng: number;
    let resolvedArea: string;
    const source: 'gps' | 'area' = lat !== null && lng !== null ? 'gps' : 'area';

    if (lat !== null && lng !== null) {
      centerLat = lat;
      centerLng = lng;
      resolvedArea = area || (await reverseGeocode(lat, lng));
    } else {
      const geo = await geocodeArea(area);
      if (!geo) {
        return {
          status: 404,
          body: {
            error: `Could not locate "${area}". Try adding a city or pin code (e.g., "Bandra West, Mumbai").`,
          },
        };
      }
      centerLat = geo.lat;
      centerLng = geo.lng;
      resolvedArea = geo.displayName;
    }

    const ql = buildOverpassQuery({
      lat: centerLat,
      lng: centerLng,
      radiusMeters,
      query,
      phoneOnly,
      phoneQuery: effectivePhoneFilter,
    });

    let parsed: AreaLead[] = [];
    try {
      const elements = await queryOverpass(ql);
      parsed = parseOverpassElements(elements, centerLat, centerLng);
    } catch {
      // Automatic free OpenStreetMap Nominatim bounded POI fallback if Overpass mirrors are busy
      parsed = await queryNominatimPoiFallback({
        lat: centerLat,
        lng: centerLng,
        radiusMeters,
        query,
      });
    }

    if (parsed.length === 0 && query.trim() && !isLikelyPhoneSearch(query)) {
      const fallbackLeads = await queryNominatimPoiFallback({
        lat: centerLat,
        lng: centerLng,
        radiusMeters,
        query,
      }).catch(() => []);
      if (fallbackLeads.length > 0) {
        parsed = fallbackLeads;
      }
    }

    const leads = filterAndSortLeads(parsed, {
      phoneOnly,
      phoneFilter: effectivePhoneFilter,
    }).slice(0, 100);

    const result: LeadSearchResult = {
      resolvedArea,
      center: { lat: centerLat, lng: centerLng },
      radiusMeters,
      source,
      cached: false,
      totalFound: leads.length,
      withPhoneCount: leads.filter((l) => Boolean(l.phone)).length,
      leads,
    };

    if (searchCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = searchCache.keys().next().value;
      if (oldestKey) searchCache.delete(oldestKey);
    }
    searchCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, result });

    return {
      status: 200,
      body: {
        ...result,
        rateLimit: rl.rateLimit,
      } as unknown as Record<string, unknown>,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach OpenStreetMap right now.';
    return {
      status: 502,
      body: {
        error: `Free OpenStreetMap directory is temporarily busy (${msg}). Try again or narrow the search radius.`,
        rateLimit: rl.rateLimit,
      },
    };
  }
}
