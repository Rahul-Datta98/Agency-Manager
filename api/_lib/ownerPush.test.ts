import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getOwnerPushProviderStatus,
  handleOwnerPushRequest,
  isSafePublicWebhookUrl,
  normalizeE164Phone,
} from './ownerPush.ts';

test('normalizeE164Phone handles Indian 10-digit numbers, leading 0, and international numbers', () => {
  assert.equal(normalizeE164Phone('9820111223'), '+919820111223');
  assert.equal(normalizeE164Phone('098201 11223'), '+919820111223');
  assert.equal(normalizeE164Phone('+91 98201-11223'), '+919820111223');
  assert.equal(normalizeE164Phone('+14155550199'), '+14155550199');
  assert.equal(normalizeE164Phone('12345'), null);
});

test('isSafePublicWebhookUrl blocks SSRF private/loopback/metadata targets', () => {
  assert.equal(isSafePublicWebhookUrl('http://localhost:8080/hook'), false);
  assert.equal(isSafePublicWebhookUrl('http://127.0.0.1/hook'), false);
  assert.equal(isSafePublicWebhookUrl('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafePublicWebhookUrl('http://192.168.1.50/hook'), false);
  assert.equal(isSafePublicWebhookUrl('https://hooks.slack.com/services/T000/B000/XXX'), true);
});

test('handleOwnerPushRequest validates payload and builds queued + waLink receipts for create & update triggers', async () => {
  const invalid = await handleOwnerPushRequest({ trigger: 'created', note: {} });
  assert.equal(invalid.status, 400);

  const res = await handleOwnerPushRequest({
    trigger: 'updated',
    agencyName: 'Desi Muchads',
    note: {
      id: 'own_123',
      title: 'Client Escalation Approved',
      details: 'Move ₹40,000 ad spend to Meta Reels.',
      severity: 'urgent',
      priorityLevel: 'p1_critical',
      category: 'Urgent Work',
      status: 'acknowledged',
      createdBy: 'Devbrat',
      handledBy: 'Co-Owner',
    },
    targets: [
      {
        ownerName: 'Devbrat',
        phoneNumber: '9820111223',
        channel: 'sms_whatsapp',
        minPriority: 'all',
        enabled: true,
      },
      {
        ownerName: 'Silent Owner',
        phoneNumber: '9820199887',
        channel: 'whatsapp',
        minPriority: 'all',
        enabled: false,
      },
    ],
  });

  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.trigger, 'updated');
  assert.equal(res.body.priorityLevel, 'p1_critical');

  const results = res.body.results as Array<{
    ownerName: string;
    phoneNumber: string;
    status: string;
    waLink?: string;
  }>;
  assert.equal(results.length, 2);
  assert.equal(results[0].phoneNumber, '+919820111223');
  assert.ok(results[0].waLink?.startsWith('https://wa.me/919820111223?text='));
  assert.equal(results[1].status, 'skipped');

  const status = getOwnerPushProviderStatus();
  assert.equal(typeof status.smsConfigured, 'boolean');
  assert.equal(typeof status.whatsappConfigured, 'boolean');
  assert.equal(typeof status.webhookConfigured, 'boolean');
});
