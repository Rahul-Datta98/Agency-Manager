import type { LeadContact } from '../types/erp';
import { findDuplicateLeadMatch } from './dealClientSnapshot';
import { generateSafeId, sanitizeText } from './erpCalculations';

export const FREE_LEAD_SEARCH_LIMIT_PER_MIN = 15;
export const FREE_LEAD_CACHE_MINUTES = 5;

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

export interface AreaLeadRateLimit {
  limit: number;
  remaining: number;
  resetInSeconds: number;
  windowSeconds: number;
}

export interface AreaLeadSearchResponse {
  resolvedArea: string;
  center: { lat: number; lng: number };
  radiusMeters: number;
  source: 'gps' | 'area';
  cached: boolean;
  totalFound: number;
  withPhoneCount: number;
  leads: AreaLeadItem[];
  rateLimit?: AreaLeadRateLimit;
  error?: string;
}

export const AREA_LEAD_NICHE_PRESETS = [
  'Cafe',
  'Restaurant',
  'Bakery',
  'Salon',
  'Gym',
  'Boutique',
  'Clinic',
  'Jewellery',
  'Hotel',
  'Real Estate',
  'Coaching',
  'Grocery',
] as const;

export const AREA_RADIUS_OPTIONS: { value: number; label: string }[] = [
  { value: 1000, label: '1 km' },
  { value: 2000, label: '2 km' },
  { value: 3000, label: '3 km' },
  { value: 5000, label: '5 km' },
  { value: 10000, label: '10 km' },
  { value: 15000, label: '15 km' },
];

export function formatDistance(meters: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(meters) ? meters : 0));
  if (safe < 1000) return `${safe} m`;
  return `${(safe / 1000).toFixed(safe >= 10000 ? 0 : 1)} km`;
}

export function getSafeExternalHref(rawUrl: string | undefined): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function buildGoogleMapsSearchUrl(name: string, address?: string): string {
  const query = [name, address].map((p) => (p || '').trim()).filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query || 'local business')}`;
}

export function buildAreaLeadSafeTelHref(phone: string): string {
  const first = String(phone || '').split('/')[0]?.trim() || '';
  const cleaned = first.replace(/[^\d+]/g, '');
  if (cleaned.replace(/[^\d]/g, '').length < 6) return '';
  return `tel:${cleaned}`;
}

export function buildCompactAreaLabel(resolvedArea: string, fallbackArea?: string): string {
  const raw = (fallbackArea || resolvedArea || '').trim();
  if (!raw) return '';
  return sanitizeText(
    raw
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .slice(0, 2)
      .join(', '),
    80,
  );
}

export function buildLeadContactFromAreaLead(
  item: AreaLeadItem,
  options: {
    ownerId: string;
    currentUserName: string;
    todayIso: string;
    areaLabel: string;
  },
): LeadContact {
  const aboutParts = [
    item.category ? `${item.category}` : '',
    item.address ? `Address: ${item.address}` : '',
    item.openingHours ? `Hours: ${item.openingHours}` : '',
    item.distanceMeters > 0 ? `~${formatDistance(item.distanceMeters)} from search center` : '',
  ].filter(Boolean);

  const noteParts = [
    'Imported free from OpenStreetMap Area Lead Finder.',
    item.address ? `Location: ${item.address}.` : '',
    item.openingHours ? `Hours: ${item.openingHours}.` : '',
    getSafeExternalHref(item.osmUrl) ? `Map: ${getSafeExternalHref(item.osmUrl)}` : '',
  ].filter(Boolean);

  return {
    id: generateSafeId('lead'),
    ownerId: options.ownerId,
    businessName: sanitizeText(item.name, 140),
    contactPerson: '',
    phone: sanitizeText(item.phone.split('/')[0]?.trim() || item.phone, 40),
    email: sanitizeText(item.email, 120),
    area: buildCompactAreaLabel(options.areaLabel),
    category: sanitizeText(item.category, 60),
    source: 'Area Lead Search',
    generatedBy: sanitizeText(options.currentUserName, 80) || 'Team',
    status: 'new',
    followUpDate: options.todayIso,
    estimatedValue: 0,
    website: getSafeExternalHref(item.website),
    companyAbout: sanitizeText(aboutParts.join(' · '), 400),
    notes: sanitizeText(noteParts.join(' '), 600),
  };
}

export function findAreaLeadDuplicateIds(
  areaLeads: AreaLeadItem[],
  existingLeads: LeadContact[],
): Set<string> {
  const dupIds = new Set<string>();
  for (const item of areaLeads) {
    const primaryPhone = item.phone.split('/')[0]?.trim() || '';
    if (findDuplicateLeadMatch(existingLeads, item.name, primaryPhone)) {
      dupIds.add(item.id);
    }
  }
  return dupIds;
}

export function filterAreaLeadsLocally(
  leads: AreaLeadItem[],
  query: string,
): AreaLeadItem[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return leads;
  return leads.filter((lead) =>
    [lead.name, lead.category, lead.phone, lead.address, lead.email]
      .join(' ')
      .toLowerCase()
      .includes(needle),
  );
}
