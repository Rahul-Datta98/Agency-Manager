import test from 'node:test';
import assert from 'node:assert/strict';
import type { Campaign, Client, DeliverableTask } from '../types/erp';
import {
  buildApprovalNudgeMessage,
  buildCampaignStatusNudge,
  buildProofingClientNudge,
  buildWhatsAppNudgeUrl,
  normalizeWhatsAppDigits,
} from './whatsappNudge';

test('normalizeWhatsAppDigits and buildWhatsAppNudgeUrl handle Indian 10-digit phones and fallback URLs', () => {
  assert.equal(normalizeWhatsAppDigits('98300 11223'), '919830011223');
  assert.equal(normalizeWhatsAppDigits('+91 98300-11223'), '919830011223');
  assert.equal(normalizeWhatsAppDigits('12345'), '');

  const withPhone = buildWhatsAppNudgeUrl('Hello client', '9830011223');
  assert.ok(withPhone.startsWith('https://wa.me/919830011223?text=Hello%20client'));

  const withoutPhone = buildWhatsAppNudgeUrl('Hello team');
  assert.equal(withoutPhone, 'https://wa.me/?text=Hello%20team');
});

test('buildApprovalNudgeMessage generates clear tailored messages per approval kind', () => {
  const quoteMsg = buildApprovalNudgeMessage(
    {
      id: 'q1',
      sourceId: 'q1',
      kind: 'quote_discount',
      title: 'Q-2026-014 · Cafe Roast',
      subtitle: '15% discount requested',
      amount: 45000,
      dateLabel: 'Today',
      priority: 'high',
    },
    'INR',
  );
  assert.ok(quoteMsg.includes('discount'));
  assert.ok(quoteMsg.includes('Q-2026-014'));

  const scopeMsg = buildApprovalNudgeMessage(
    {
      id: 't1',
      sourceId: 't1',
      kind: 'scope_review',
      title: 'Diwali Launch Reel',
      subtitle: 'Cafe Roast',
      dateLabel: 'Today',
      priority: 'normal',
    },
    'INR',
  );
  assert.ok(scopeMsg.includes('sign-off'));
  assert.ok(scopeMsg.includes('Diwali Launch Reel'));
});

test('buildCampaignStatusNudge and buildProofingClientNudge build client-ready WhatsApp links', () => {
  const client = {
    id: 'c1',
    name: 'Cafe Roast',
    contactName: 'Ritu',
    contactPhone: '9876543210',
  } as Client;
  const campaign: Campaign = {
    id: 'cmp1',
    ownerId: 'o1',
    name: 'Winter Menu Reels',
    clientId: 'c1',
    clientName: 'Cafe Roast',
    channel: 'Meta Ads',
    status: 'active',
    budget: 50000,
    spent: 20000,
    impressions: 120000,
    clicks: 3000,
    conversions: 100,
    revenueAttributed: 80000,
    startDate: '2026-12-01',
    endDate: '2026-12-31',
  };

  const cmpNudge = buildCampaignStatusNudge(campaign, client, 'INR', 'Desi Muchads');
  assert.ok(cmpNudge.whatsappUrl.startsWith('https://wa.me/919876543210?text='));
  assert.ok(cmpNudge.message.includes('Winter Menu Reels'));
  assert.ok(cmpNudge.message.includes('4.00x ROAS'));

  const task = {
    id: 'tk1',
    title: 'Cafe Menu Reel v2',
    clientName: 'Cafe Roast',
  } as DeliverableTask;
  const proofNudge = buildProofingClientNudge(task, client, 0, '');
  assert.ok(proofNudge.message.includes('final approval'));
  assert.ok(proofNudge.whatsappUrl.includes('919876543210'));
});
