import test from 'node:test';
import assert from 'node:assert/strict';
import type { LeadContact } from '../types/erp';
import {
  buildAreaLeadSafeTelHref,
  buildCompactAreaLabel,
  buildGoogleMapsSearchUrl,
  buildLeadContactFromAreaLead,
  filterAreaLeadsLocally,
  findAreaLeadDuplicateIds,
  formatDistance,
  FREE_LEAD_SEARCH_LIMIT_PER_MIN,
  getSafeExternalHref,
  type AreaLeadItem,
} from './areaLeadFinder';

const SAMPLE_ITEM: AreaLeadItem = {
  id: 'osm_node_101',
  name: 'Roast Studio Cafe',
  category: 'Cafe',
  phone: '+91 98300 11223 / +91 33 4000 1122',
  whatsappDigits: '919830011223',
  email: 'hello@roaststudio.in',
  website: 'https://roaststudio.in/',
  address: 'Park Street, Kolkata',
  openingHours: 'Mo-Su 09:00-23:00',
  lat: 22.553,
  lng: 88.352,
  distanceMeters: 640,
  osmUrl: 'https://www.openstreetmap.org/node/101',
};

test('formatDistance and URL guards keep links strictly safe', () => {
  assert.equal(FREE_LEAD_SEARCH_LIMIT_PER_MIN, 15);
  assert.equal(formatDistance(420), '420 m');
  assert.equal(formatDistance(2350), '2.4 km');
  assert.equal(formatDistance(12400), '12 km');

  assert.equal(getSafeExternalHref('javascript:alert(1)'), '');
  assert.equal(getSafeExternalHref('data:text/html,x'), '');
  assert.equal(getSafeExternalHref('https://example.in/page'), 'https://example.in/page');
  assert.equal(buildAreaLeadSafeTelHref('+91 98300 11223 / +91 33 4000 1122'), 'tel:+919830011223');
  assert.equal(buildAreaLeadSafeTelHref('123'), '');

  const gmUrl = buildGoogleMapsSearchUrl('Roast Studio Cafe', 'Park Street, Kolkata');
  assert.ok(gmUrl.startsWith('https://www.google.com/maps/search/?api=1&query='));
  assert.ok(gmUrl.includes('Roast%20Studio%20Cafe'));
});

test('buildLeadContactFromAreaLead maps all fields cleanly with Area Lead Search source', () => {
  assert.equal(buildCompactAreaLabel('Park Street, Kolkata, West Bengal, India'), 'Park Street, Kolkata');
  const lead = buildLeadContactFromAreaLead(SAMPLE_ITEM, {
    ownerId: 'owner_1',
    currentUserName: 'Riya',
    todayIso: '2026-12-22',
    areaLabel: 'Park Street, Kolkata, India',
  });
  assert.equal(lead.source, 'Area Lead Search');
  assert.equal(lead.businessName, 'Roast Studio Cafe');
  assert.equal(lead.phone, '+91 98300 11223');
  assert.equal(lead.area, 'Park Street, Kolkata');
  assert.equal(lead.website, 'https://roaststudio.in/');
  assert.equal(lead.generatedBy, 'Riya');
  assert.ok(lead.companyAbout?.includes('Cafe'));
  assert.ok(lead.notes.includes('OpenStreetMap'));
});

test('findAreaLeadDuplicateIds and filterAreaLeadsLocally catch existing CRM duplicates', () => {
  const existing: LeadContact[] = [
    {
      id: 'existing_1',
      ownerId: 'owner_1',
      businessName: 'Roast Studio Cafe',
      contactPerson: '',
      phone: '9830011223',
      email: '',
      area: 'Kolkata',
      category: 'Cafe',
      source: 'Cold Call',
      generatedBy: 'Riya',
      status: 'new',
      followUpDate: '2026-12-22',
      estimatedValue: 0,
      website: '',
      notes: '',
    },
  ];
  const other: AreaLeadItem = {
    ...SAMPLE_ITEM,
    id: 'osm_node_202',
    name: 'Glow Salon',
    category: 'Salon',
    phone: '+91 90000 11111',
  };

  const dups = findAreaLeadDuplicateIds([SAMPLE_ITEM, other], existing);
  assert.equal(dups.has('osm_node_101'), true);
  assert.equal(dups.has('osm_node_202'), false);

  const filtered = filterAreaLeadsLocally([SAMPLE_ITEM, other], 'salon');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].name, 'Glow Salon');
});
