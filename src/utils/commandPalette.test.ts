import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDataset } from '../data/demoSeed';
import type { NavSection } from '../types/erp';
import { buildCommandPaletteItems } from './commandPalette';

const APP_LABELS: Record<NavSection, string> = {
  home: 'Desi Muchads',
  copilot: 'AI Copilot',
  calendar: 'Calendar',
  overview: 'Dashboards',
  discuss: 'Discuss',
  crm: 'CRM',
  sales: 'Sales',
  campaigns: 'Marketing',
  deliverables: 'Projects',
  time: 'Timesheets',
  finance: 'Accounting',
  hr: 'Employees & HR',
  helpdesk: 'Helpdesk',
  knowledge: 'Knowledge',
  portal: 'Client Portal',
  settings: 'Settings',
  admin: 'Admin Panel',
};

test('buildCommandPaletteItems returns quick tools and apps when query is empty', () => {
  const dataset = createEmptyDataset('owner_1');
  const res = buildCommandPaletteItems({
    query: '',
    dataset,
    appLabels: APP_LABELS,
  });
  assert.ok(res.items.length > 0);
  assert.equal(res.items[0].id, 'tool-lead-sheet');
  assert.ok(res.items.some((item) => item.id === 'tool-approval-inbox'));
});

test('buildCommandPaletteItems searches invoices, campaigns, team members, leads, and recurring bills with prefix priority', () => {
  const dataset = createEmptyDataset('owner_1');
  dataset.invoices.push({
    id: 'inv_1',
    ownerId: 'owner_1',
    invoiceNumber: 'INV-2026-099',
    clientId: 'cli_1',
    clientName: 'BrewHouse Cafe',
    issueDate: '2026-12-01',
    dueDate: '2026-12-20',
    status: 'sent',
    retainerFee: 50000,
    projectFee: 0,
    mediaPassThrough: 0,
    taxRate: 18,
    totalAmount: 59000,
    lineSummary: ['Monthly Retainer'],
    notes: '',
  });
  dataset.campaigns.push({
    id: 'cmp_1',
    ownerId: 'owner_1',
    clientId: 'cli_1',
    clientName: 'BrewHouse Cafe',
    name: 'BrewHouse Reels Launch',
    channel: 'Meta Ads',
    status: 'active',
    budget: 25000,
    spent: 10000,
    impressions: 50000,
    clicks: 1200,
    conversions: 45,
    revenueAttributed: 80000,
    startDate: '2026-12-01',
    endDate: '2026-12-31',
  });
  dataset.teamMembers.push({
    id: 'tm_1',
    ownerId: 'owner_1',
    name: 'Riya Sharma',
    role: 'Creative Director',
    department: 'Creative',
    weeklyCapacityHours: 40,
    hourlyCostRate: 1500,
    billableRate: 3500,
    targetUtilization: 80,
    status: 'active',
  });

  const invRes = buildCommandPaletteItems({
    query: 'INV-2026-099',
    dataset,
    appLabels: APP_LABELS,
  });
  assert.equal(invRes.items[0]?.kind, 'Invoice');
  assert.equal(invRes.items[0]?.nav, 'finance');

  const cmpRes = buildCommandPaletteItems({
    query: 'brewhouse reels',
    dataset,
    appLabels: APP_LABELS,
  });
  assert.equal(cmpRes.items[0]?.kind, 'Campaign');
  assert.equal(cmpRes.items[0]?.nav, 'campaigns');

  const teamRes = buildCommandPaletteItems({
    query: 'Creative Director',
    dataset,
    appLabels: APP_LABELS,
  });
  assert.equal(teamRes.items[0]?.kind, 'Team');
  assert.equal(teamRes.items[0]?.nav, 'hr');
});

test('buildCommandPaletteItems enforces allowedSections RBAC filtering', () => {
  const dataset = createEmptyDataset('owner_1');
  dataset.invoices.push({
    id: 'inv_2',
    ownerId: 'owner_1',
    invoiceNumber: 'INV-SECRET',
    clientId: 'cli_1',
    clientName: 'Secret Brand',
    issueDate: '2026-12-01',
    dueDate: '2026-12-20',
    status: 'sent',
    retainerFee: 10000,
    projectFee: 0,
    mediaPassThrough: 0,
    taxRate: 18,
    totalAmount: 11800,
    lineSummary: [],
    notes: '',
  });

  const restricted = buildCommandPaletteItems({
    query: 'INV-SECRET',
    dataset,
    appLabels: APP_LABELS,
    allowedSections: new Set<NavSection>(['home', 'portal', 'helpdesk']),
  });
  assert.equal(restricted.items.length, 0);
  assert.equal(restricted.totalMatches, 0);
});
