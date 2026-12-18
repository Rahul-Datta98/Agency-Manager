import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWorkspaceInviteUrl,
  getTeamInviteProviderStatus,
  handleSendTeamInviteRequest,
} from './teamInvite';
import { __resetSecurityAuthForTests } from './securityAuth';

test('buildWorkspaceInviteUrl appends workspace query param and strips unsafe schemes', () => {
  const safe = buildWorkspaceInviteUrl('https://erp.desimuchads.in/dashboard#tab', 'owner_abc123');
  assert.equal(safe, 'https://erp.desimuchads.in/dashboard?workspace=owner_abc123');

  const blocked = buildWorkspaceInviteUrl('javascript:alert(1)', 'owner_abc123');
  assert.equal(blocked.startsWith('https://'), true);
  assert.equal(blocked.includes('workspace=owner_abc123'), true);
});

test('handleSendTeamInviteRequest returns sent:false and real fallback draft when no provider is configured', async () => {
  __resetSecurityAuthForTests();
  const prevResend = process.env.RESEND_API_KEY;
  const prevFrom = process.env.INVITE_FROM_EMAIL;
  const prevWebhook = process.env.TEAM_INVITE_WEBHOOK_URL;
  delete process.env.RESEND_API_KEY;
  delete process.env.INVITE_FROM_EMAIL;
  delete process.env.TEAM_INVITE_WEBHOOK_URL;

  try {
    const status = getTeamInviteProviderStatus();
    assert.equal(status.anyConfigured, false);

    const res = await handleSendTeamInviteRequest(
      {
        email: 'employee@desimuchads.in',
        name: 'Aarav',
        role: 'member',
        agencyName: 'Desi Muchads',
        workspaceOwnerId: 'uid_owner_1',
        appUrl: 'https://erp.desimuchads.in',
      },
      '198.51.100.10',
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.sent, false);
    assert.equal(res.body.providerConfigured, false);
    assert.equal(res.body.provider, 'none');
    assert.equal(
      res.body.workspaceUrl,
      'https://erp.desimuchads.in/?workspace=uid_owner_1',
    );
    assert.equal(typeof res.body.fallbackSubject, 'string');
    assert.equal(typeof res.body.fallbackBody, 'string');
  } finally {
    if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
    if (prevFrom !== undefined) process.env.INVITE_FROM_EMAIL = prevFrom;
    if (prevWebhook !== undefined) process.env.TEAM_INVITE_WEBHOOK_URL = prevWebhook;
  }
});

test('handleSendTeamInviteRequest delivers via Resend API when configured and validates bad inputs', async () => {
  __resetSecurityAuthForTests();
  const prevResend = process.env.RESEND_API_KEY;
  const prevFrom = process.env.INVITE_FROM_EMAIL;
  process.env.RESEND_API_KEY = 're_test_key_123';
  process.env.INVITE_FROM_EMAIL = 'ERP <noreply@desimuchads.in>';

  try {
    const badEmail = await handleSendTeamInviteRequest(
      { email: 'not-an-email', workspaceOwnerId: 'uid_owner_1' },
      '198.51.100.11',
    );
    assert.equal(badEmail.status, 400);

    let capturedAuth = '';
    let capturedBody = '';
    const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      capturedAuth = String((init?.headers as Record<string, string>)?.Authorization || '');
      capturedBody = String(init?.body || '');
      return new Response(JSON.stringify({ id: 'email_999' }), { status: 200 });
    }) as typeof fetch;

    const okRes = await handleSendTeamInviteRequest(
      {
        email: 'partner@desimuchads.in',
        name: 'Rohan',
        role: 'owner',
        agencyName: 'Desi Muchads',
        workspaceOwnerId: 'uid_owner_1',
        appUrl: 'https://erp.desimuchads.in',
      },
      '198.51.100.11',
      mockFetch,
    );

    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.sent, true);
    assert.equal(okRes.body.provider, 'resend');
    assert.equal(okRes.body.messageId, 'email_999');
    assert.equal(capturedAuth, 'Bearer re_test_key_123');
    assert.equal(capturedBody.includes('partner@desimuchads.in'), true);
    assert.equal(capturedBody.includes('?workspace=uid_owner_1'), true);
  } finally {
    if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
    else delete process.env.RESEND_API_KEY;
    if (prevFrom !== undefined) process.env.INVITE_FROM_EMAIL = prevFrom;
    else delete process.env.INVITE_FROM_EMAIL;
  }
});
