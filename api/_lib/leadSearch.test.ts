import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOverpassQuery,
  escapeOverpassRegex,
  extractPhoneFromTags,
  filterAndSortLeads,
  haversineMeters,
  isLikelyPhoneSearch,
  normalizeWebsiteUrl,
  parseOverpassElements,
  validateLeadSearchInput,
} from './leadSearch';

test('escapeOverpassRegex escapes regex metacharacters and quotes safely', () => {
  assert.equal(escapeOverpassRegex('cafe"(test)+.*'), 'cafe\\"\\(test\\)\\+\\.\\*');
});

test('isLikelyPhoneSearch distinguishes digits/area codes from business keywords', () => {
  assert.equal(isLikelyPhoneSearch('+91 98201'), true);
  assert.equal(isLikelyPhoneSearch('022-2640'), true);
  assert.equal(isLikelyPhoneSearch('cafe'), false);
  assert.equal(isLikelyPhoneSearch('cafe 24'), false);
});

test('extractPhoneFromTags extracts phone, deduplicates, and builds WhatsApp digits', () => {
  const res = extractPhoneFromTags({
    phone: '98201-55443',
    'contact:phone': '98201 55443; +91 22 2640 1122',
  });
  assert.equal(res.phone, '98201-55443 / +91 22 2640 1122');
  assert.equal(res.whatsappDigits, '919820155443');
});

test('normalizeWebsiteUrl blocks javascript/data schemes and normalizes bare domains', () => {
  assert.equal(normalizeWebsiteUrl('javascript:alert(1)'), '');
  assert.equal(normalizeWebsiteUrl('data:text/html,hi'), '');
  assert.equal(normalizeWebsiteUrl('examplecafe.in'), 'https://examplecafe.in/');
  assert.equal(normalizeWebsiteUrl('https://desimuchads.in/menu'), 'https://desimuchads.in/menu');
});

test('validateLeadSearchInput validates area, GPS bounds, and radius clamping', () => {
  const missingBoth = validateLeadSearchInput({ query: 'cafe' });
  assert.ok(missingBoth.error);

  const badGps = validateLeadSearchInput({ lat: 120, lng: 72 });
  assert.ok(badGps.error);

  const goodGps = validateLeadSearchInput({
    query: 'cafes',
    lat: 19.0596,
    lng: 72.8295,
    radiusMeters: 99999,
    phoneOnly: true,
  });
  assert.equal(goodGps.error, undefined);
  assert.equal(goodGps.valid?.radiusMeters, 15000);
  assert.equal(goodGps.valid?.phoneOnly, true);
});

test('buildOverpassQuery includes fast indexed category tags and escaped regex for custom queries', () => {
  const ql = buildOverpassQuery({
    lat: 19.0596,
    lng: 72.8295,
    radiusMeters: 2000,
    query: 'cafe',
    phoneOnly: false,
    phoneQuery: '',
  });
  assert.ok(ql.includes('around:2000,19.0596,72.8295'));
  assert.ok(ql.includes('["amenity"~"cafe|ice_cream",i]'));

  const customQl = buildOverpassQuery({
    lat: 19.0596,
    lng: 72.8295,
    radiusMeters: 2000,
    query: 'Blue Tokai',
    phoneOnly: false,
    phoneQuery: '',
  });
  assert.ok(customQl.includes('["name"~"blue tokai",i]'));

  const phoneQl = buildOverpassQuery({
    lat: 19.0596,
    lng: 72.8295,
    radiusMeters: 2000,
    query: '9820',
    phoneOnly: false,
    phoneQuery: '',
  });
  assert.ok(phoneQl.includes('["contact:phone"]["name"]'));
});

test('parseOverpassElements and filterAndSortLeads prioritize phone leads and filter by phone digits', () => {
  const elements = [
    {
      type: 'node',
      id: 1,
      lat: 19.0605,
      lon: 72.8301,
      tags: { name: 'Roast Coffee Co', amenity: 'cafe', 'addr:street': 'Pali Hill' },
    },
    {
      type: 'way',
      id: 2,
      center: { lat: 19.065, lon: 72.835 },
      tags: {
        name: 'Bandra Brew House',
        amenity: 'cafe',
        phone: '+91 98201 12345',
        website: 'bandrabrew.in',
      },
    },
    {
      type: 'node',
      id: 3,
      lat: 19.061,
      lon: 72.831,
      tags: {
        name: 'Chai Studio',
        amenity: 'cafe',
        'contact:mobile': '+91 99110 88899',
      },
    },
  ];

  const leads = parseOverpassElements(elements, 19.0596, 72.8295);
  assert.equal(leads.length, 3);
  assert.ok(haversineMeters(19.0596, 72.8295, 19.0605, 72.8301) < 300);

  const ranked = filterAndSortLeads(leads, { phoneOnly: false, phoneFilter: '' });
  // Closer phone lead (Chai Studio) comes first, then farther phone lead (Bandra Brew), then no-phone lead
  assert.equal(ranked[0].name, 'Chai Studio');
  assert.equal(ranked[1].name, 'Bandra Brew House');
  assert.equal(ranked[2].name, 'Roast Coffee Co');

  const phoneFiltered = filterAndSortLeads(leads, { phoneOnly: true, phoneFilter: '98201' });
  assert.equal(phoneFiltered.length, 1);
  assert.equal(phoneFiltered[0].name, 'Bandra Brew House');
  assert.equal(phoneFiltered[0].website, 'https://bandrabrew.in/');
});

test('handleLeadSearchRequest exposes live 15/min rateLimit metadata cleanly', async () => {
  const { handleLeadSearchRequest, RATE_LIMIT_MAX_PER_MIN } = await import('./leadSearch');
  assert.equal(RATE_LIMIT_MAX_PER_MIN, 15);
  const res = await handleLeadSearchRequest({ query: 'cafe' }, '198.51.100.88');
  assert.equal(res.status, 400);
  const rl = res.body.rateLimit as {
    limit: number;
    remaining: number;
    windowSeconds: number;
  };
  assert.equal(rl.limit, 15);
  assert.equal(rl.remaining, 15);
  assert.equal(rl.windowSeconds, 60);
});
