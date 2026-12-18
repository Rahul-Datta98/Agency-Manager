import { isSafePublicWebhookUrl } from './ownerPush.ts';
import { checkGeneralApiRateLimit } from './securityAuth.ts';

export type InviteRole = 'owner' | 'manager' | 'member';

export interface TeamInviteProviderStatus {
  resendConfigured: boolean;
  fromEmailConfigured: boolean;
  webhookConfigured: boolean;
  anyConfigured: boolean;
}

export interface TeamInviteRequestResult {
  status: number;
  body: Record<string, unknown>;
}

const VALID_ROLES = new Set<InviteRole>(['owner', 'manager', 'member']);

function cleanStr(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

export function isValidEmailAddress(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 160) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function getTeamInviteProviderStatus(): TeamInviteProviderStatus {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (process.env.INVITE_FROM_EMAIL || '').trim();
  const webhookUrl = (process.env.TEAM_INVITE_WEBHOOK_URL || '').trim();

  const resendConfigured = Boolean(resendKey && fromEmail);
  const webhookConfigured = isSafePublicWebhookUrl(webhookUrl);

  return {
    resendConfigured,
    fromEmailConfigured: Boolean(fromEmail),
    webhookConfigured,
    anyConfigured: resendConfigured || webhookConfigured,
  };
}

export function buildWorkspaceInviteUrl(rawAppUrl: string, workspaceOwnerId: string): string {
  const fallbackBase = (process.env.APP_URL || '').trim() || 'https://desimuchads.vercel.app';
  const candidate = (rawAppUrl || '').trim() || fallbackBase;
  let baseUrl: URL;
  try {
    baseUrl = new URL(candidate);
    if (baseUrl.protocol !== 'https:' && baseUrl.protocol !== 'http:') {
      baseUrl = new URL(fallbackBase);
    }
  } catch {
    baseUrl = new URL(fallbackBase);
  }
  baseUrl.hash = '';
  baseUrl.search = '';
  if (workspaceOwnerId.trim()) {
    baseUrl.searchParams.set('workspace', workspaceOwnerId.trim());
  }
  return baseUrl.toString();
}

function getRoleLabel(role: InviteRole): string {
  if (role === 'owner') return 'Co-Owner (Full ERP + Finance + Admin)';
  if (role === 'manager') return 'Manager (Operations + Leads + HR)';
  return 'Team Member (Assigned Tasks + Personal Portal)';
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildTeamInviteContent(params: {
  email: string;
  name: string;
  role: InviteRole;
  agencyName: string;
  workspaceOwnerId: string;
  appUrl: string;
  inviterName: string;
}): {
  workspaceUrl: string;
  subject: string;
  textBody: string;
  htmlBody: string;
} {
  const agencyName = cleanStr(params.agencyName, 100) || 'Desi Muchads';
  const name = cleanStr(params.name, 100) || params.email.split('@')[0] || 'Team Member';
  const inviter = cleanStr(params.inviterName, 100) || 'Workspace Owner';
  const roleLabel = getRoleLabel(params.role);
  const workspaceUrl = buildWorkspaceInviteUrl(params.appUrl, params.workspaceOwnerId);

  const subject = `You're invited to ${agencyName} ERP (${params.role === 'owner' ? 'Co-Owner' : params.role === 'manager' ? 'Manager' : 'Member'})`;
  const textBody = [
    `Hi ${name},`,
    '',
    `${inviter} has granted you live access to the ${agencyName} Agency ERP workspace.`,
    `Assigned Role: ${roleLabel}`,
    '',
    'How to open your workspace:',
    `1. Open this direct invite link: ${workspaceUrl}`,
    `2. Click "Sign in with Google" using this exact email: ${params.email}`,
    '3. You will be routed directly into the shared agency workspace.',
    '',
    `Workspace Owner UID: ${params.workspaceOwnerId}`,
  ].join('\n');

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; background: #0f172a; color: #f8fafc; border-radius: 14px;">
      <div style="font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #fb923c; margin-bottom: 8px;">${escapeHtml(agencyName)} · Workspace Invite</div>
      <h1 style="font-size: 20px; margin: 0 0 12px; color: #ffffff;">Welcome aboard, ${escapeHtml(name)}</h1>
      <p style="font-size: 14px; line-height: 1.55; color: #cbd5e1; margin: 0 0 16px;">
        <strong>${escapeHtml(inviter)}</strong> granted you access to <strong>${escapeHtml(agencyName)} ERP</strong> as <strong>${escapeHtml(roleLabel)}</strong>.
      </p>
      <div style="margin: 20px 0;">
        <a href="${escapeHtml(workspaceUrl)}" style="display: inline-block; padding: 12px 20px; background: #f97316; color: #ffffff; text-decoration: none; border-radius: 10px; font-weight: 700; font-size: 14px;">
          Open ${escapeHtml(agencyName)} Workspace
        </a>
      </div>
      <p style="font-size: 13px; line-height: 1.5; color: #94a3b8; margin: 0 0 10px;">
        Sign in with Google using <strong>${escapeHtml(params.email)}</strong>. If your browser doesn't open the button, paste this URL:
      </p>
      <p style="font-size: 12px; word-break: break-all; color: #38bdf8; margin: 0;">${escapeHtml(workspaceUrl)}</p>
    </div>
  `.trim();

  return { workspaceUrl, subject, textBody, htmlBody };
}

export async function handleSendTeamInviteRequest(
  rawBody: unknown,
  clientIp = 'unknown',
  injectedFetch?: typeof fetch,
): Promise<TeamInviteRequestResult> {
  const rl = checkGeneralApiRateLimit(`team-invite:${clientIp || 'unknown'}`);
  if (!rl.allowed) {
    return {
      status: 429,
      body: {
        error: `Too many team invite requests. Retry in ${rl.retryAfterSec}s.`,
      },
    };
  }

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { status: 400, body: { error: 'Invalid team invite payload.' } };
  }

  const body = rawBody as Record<string, unknown>;
  const recipientEmail = cleanStr(body.email, 160).toLowerCase();
  if (!isValidEmailAddress(recipientEmail)) {
    return { status: 400, body: { error: 'Valid recipient email address is required.' } };
  }

  const workspaceOwnerId = cleanStr(body.workspaceOwnerId, 128);
  if (!workspaceOwnerId) {
    return { status: 400, body: { error: 'Workspace Owner ID is required to generate an invite link.' } };
  }

  const role: InviteRole = VALID_ROLES.has(body.role as InviteRole)
    ? (body.role as InviteRole)
    : 'member';
  const name = cleanStr(body.name, 100);
  const agencyName = cleanStr(body.agencyName, 100) || 'Desi Muchads';
  const appUrl = cleanStr(body.appUrl, 300);
  const inviterName = cleanStr(body.inviterName, 100) || 'Workspace Owner';

  const content = buildTeamInviteContent({
    email: recipientEmail,
    name,
    role,
    agencyName,
    workspaceOwnerId,
    appUrl,
    inviterName,
  });

  const providerStatus = getTeamInviteProviderStatus();
  const fetchFn = injectedFetch || fetch;

  if (providerStatus.resendConfigured) {
    const resendKey = (process.env.RESEND_API_KEY || '').trim();
    const fromEmail = (process.env.INVITE_FROM_EMAIL || '').trim();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const resp = await fetchFn('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [recipientEmail],
          subject: content.subject,
          text: content.textBody,
          html: content.htmlBody,
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const errPayload = await resp.text().catch(() => '');
        return {
          status: 502,
          body: {
            ok: false,
            sent: false,
            providerConfigured: true,
            provider: 'resend',
            error: `Resend rejected invite email (HTTP ${resp.status})${errPayload ? `: ${errPayload.slice(0, 180)}` : '.'}`,
          },
        };
      }

      const data = (await resp.json().catch(() => ({}))) as { id?: string };
      return {
        status: 200,
        body: {
          ok: true,
          sent: true,
          providerConfigured: true,
          provider: 'resend',
          messageId: data.id || null,
          recipientEmail,
          workspaceUrl: content.workspaceUrl,
          detail: `Automated invite email sent to ${recipientEmail} via Resend.`,
        },
      };
    } catch (err) {
      return {
        status: 502,
        body: {
          ok: false,
          sent: false,
          providerConfigured: true,
          provider: 'resend',
          error: err instanceof Error ? err.message : 'Resend invite request failed.',
        },
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  if (providerStatus.webhookConfigured) {
    const webhookUrl = (process.env.TEAM_INVITE_WEBHOOK_URL || '').trim();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const resp = await fetchFn(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'team_workspace_invite',
          recipientEmail,
          recipientName: name || recipientEmail.split('@')[0],
          role,
          agencyName,
          workspaceOwnerId,
          workspaceUrl: content.workspaceUrl,
          subject: content.subject,
          textBody: content.textBody,
          htmlBody: content.htmlBody,
          dispatchedAt: new Date().toISOString(),
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        return {
          status: 502,
          body: {
            ok: false,
            sent: false,
            providerConfigured: true,
            provider: 'webhook',
            error: `Invite webhook returned HTTP ${resp.status}.`,
          },
        };
      }

      return {
        status: 200,
        body: {
          ok: true,
          sent: true,
          providerConfigured: true,
          provider: 'webhook',
          recipientEmail,
          workspaceUrl: content.workspaceUrl,
          detail: `Automated invite dispatched for ${recipientEmail} via webhook.`,
        },
      };
    } catch (err) {
      return {
        status: 502,
        body: {
          ok: false,
          sent: false,
          providerConfigured: true,
          provider: 'webhook',
          error: err instanceof Error ? err.message : 'Invite webhook request failed.',
        },
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  return {
    status: 200,
    body: {
      ok: true,
      sent: false,
      providerConfigured: false,
      provider: 'none',
      recipientEmail,
      workspaceUrl: content.workspaceUrl,
      fallbackSubject: content.subject,
      fallbackBody: content.textBody,
      detail:
        'No automated email provider is configured on the server (set RESEND_API_KEY + INVITE_FROM_EMAIL or TEAM_INVITE_WEBHOOK_URL). Use the generated invite email draft or share the workspace link manually.',
    },
  };
}
