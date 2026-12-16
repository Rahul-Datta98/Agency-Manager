import net from 'net';

export type OwnerPushPriority = 'p1_critical' | 'p2_high' | 'p3_normal' | 'p4_low';
export type OwnerPushSeverity = 'urgent' | 'minor';
export type OwnerPushTrigger = 'created' | 'updated';
export type OwnerPushChannel = 'sms_whatsapp' | 'sms' | 'whatsapp' | 'webhook';

export interface OwnerPushTargetInput {
  ownerName: string;
  phoneNumber: string;
  channel: OwnerPushChannel;
  minPriority: 'all' | 'p1_p2_urgent';
  enabled: boolean;
}

export interface OwnerPushNoteInput {
  id: string;
  title: string;
  details?: string;
  severity: OwnerPushSeverity;
  priorityLevel?: OwnerPushPriority;
  category?: string;
  status?: string;
  createdBy?: string;
  handledBy?: string;
  pushNotifyOnCreate?: boolean;
  pushNotifyOnUpdate?: boolean;
}

export interface OwnerPushRecipientReceipt {
  ownerName: string;
  phoneNumber: string;
  channel: OwnerPushChannel;
  status: 'delivered' | 'queued' | 'skipped' | 'failed';
  provider: string;
  detail: string;
  waLink?: string;
}

export interface OwnerPushHandlerResult {
  status: number;
  body: Record<string, unknown>;
}

const VALID_PRIORITIES = new Set<OwnerPushPriority>([
  'p1_critical',
  'p2_high',
  'p3_normal',
  'p4_low',
]);
const VALID_CHANNELS = new Set<OwnerPushChannel>(['sms_whatsapp', 'sms', 'whatsapp', 'webhook']);

function resolvePriority(note: OwnerPushNoteInput): OwnerPushPriority {
  if (note.priorityLevel && VALID_PRIORITIES.has(note.priorityLevel)) {
    return note.priorityLevel;
  }
  return note.severity === 'urgent' ? 'p1_critical' : 'p3_normal';
}

function getPriorityCode(level: OwnerPushPriority): string {
  switch (level) {
    case 'p1_critical':
      return 'P1';
    case 'p2_high':
      return 'P2';
    case 'p3_normal':
      return 'P3';
    case 'p4_low':
      return 'P4';
  }
}

export function normalizeE164Phone(raw: unknown): string | null {
  const str = String(raw ?? '').trim().replace(/[\s\-().]/g, '');
  if (!str) return null;
  let candidate = str.startsWith('00') ? `+${str.slice(2)}` : str;
  if (!candidate.startsWith('+')) {
    const digits = candidate.replace(/\D/g, '');
    if (/^[6-9]\d{9}$/.test(digits)) {
      candidate = `+91${digits}`;
    } else if (/^0[6-9]\d{9}$/.test(digits)) {
      candidate = `+91${digits.slice(1)}`;
    } else if (/^\d{8,15}$/.test(digits)) {
      candidate = `+${digits}`;
    } else {
      return null;
    }
  }
  return /^\+[1-9]\d{7,14}$/.test(candidate) ? candidate : null;
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '').toLowerCase();
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean === '::1' || clean === '::') return true;
    if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) return true;
  }
  return false;
}

export function isSafePublicWebhookUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    const isProd = process.env.NODE_ENV === 'production';
    if (parsed.protocol !== 'https:' && (isProd || parsed.protocol !== 'http:')) {
      return false;
    }
    const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost')
    ) {
      return false;
    }
    if (net.isIP(host) && isPrivateOrBlockedIp(host)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function getOwnerPushProviderStatus(): {
  smsConfigured: boolean;
  whatsappConfigured: boolean;
  webhookConfigured: boolean;
} {
  const sid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const token = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const fromSms = (process.env.TWILIO_FROM_NUMBER || '').trim();
  const fromWa = (process.env.TWILIO_WHATSAPP_FROM || '').trim();
  const webhook = (process.env.OWNER_PUSH_WEBHOOK_URL || '').trim();

  return {
    smsConfigured: Boolean(sid && token && fromSms),
    whatsappConfigured: Boolean(sid && token && fromWa),
    webhookConfigured: isSafePublicWebhookUrl(webhook),
  };
}

function buildPushMessageBody(
  agencyName: string,
  note: OwnerPushNoteInput,
  trigger: OwnerPushTrigger,
): string {
  const priority = resolvePriority(note);
  const code = getPriorityCode(priority);
  const sevLabel = note.severity === 'urgent' ? 'URGENT' : 'IMPORTANT';
  const actionLabel = trigger === 'created' ? 'CREATED' : 'UPDATED';
  const title = note.title.trim().slice(0, 160);
  const category = (note.category || 'Urgent Work').trim().slice(0, 60);
  const actor = (note.handledBy || note.createdBy || 'Owner').trim().slice(0, 80);
  const details = (note.details || '').trim().replace(/\s+/g, ' ').slice(0, 180);

  return `[${agencyName}] [${code} ${sevLabel} · ${actionLabel}] ${title} (${category} · ${actor})${details ? ` — ${details}` : ''}`;
}

async function sendViaTwilio(
  toNumber: string,
  body: string,
  asWhatsapp: boolean,
): Promise<{ ok: boolean; detail: string }> {
  const sid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const token = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const from = asWhatsapp
    ? (process.env.TWILIO_WHATSAPP_FROM || '').trim()
    : (process.env.TWILIO_FROM_NUMBER || '').trim();

  if (!sid || !token || !from) {
    return { ok: false, detail: 'Twilio credentials not configured' };
  }

  const formattedFrom = asWhatsapp && !from.startsWith('whatsapp:') ? `whatsapp:${from}` : from;
  const formattedTo = asWhatsapp ? `whatsapp:${toNumber}` : toNumber;

  const form = new URLSearchParams({
    To: formattedTo,
    From: formattedFrom,
    Body: body.slice(0, 1400),
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const auth = Buffer.from(`${sid}:${token}`).toString('base64');
    const resp = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        signal: controller.signal,
      },
    );
    if (!resp.ok) {
      return { ok: false, detail: `Twilio HTTP ${resp.status}` };
    }
    return { ok: true, detail: asWhatsapp ? 'Twilio WhatsApp accepted' : 'Twilio SMS accepted' };
  } catch (err) {
    return {
      ok: false,
      detail: err instanceof Error ? err.message : 'Twilio request failed',
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function sendViaWebhook(
  webhookUrl: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; detail: string }> {
  if (!isSafePublicWebhookUrl(webhookUrl)) {
    return { ok: false, detail: 'Webhook URL blocked by SSRF safety policy' };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!resp.ok) {
      return { ok: false, detail: `Webhook HTTP ${resp.status}` };
    }
    return { ok: true, detail: 'Webhook notified' };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : 'Webhook request failed' };
  } finally {
    clearTimeout(timeout);
  }
}

export async function handleOwnerPushRequest(
  rawBody: unknown,
  _clientIp = 'unknown',
): Promise<OwnerPushHandlerResult> {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { status: 400, body: { error: 'Invalid push payload.' } };
  }

  const body = rawBody as Record<string, unknown>;
  const trigger: OwnerPushTrigger = body.trigger === 'updated' ? 'updated' : 'created';
  const agencyName =
    typeof body.agencyName === 'string' && body.agencyName.trim()
      ? body.agencyName.trim().slice(0, 80)
      : 'Desi Muchads';

  const rawNote = body.note;
  if (!rawNote || typeof rawNote !== 'object' || Array.isArray(rawNote)) {
    return { status: 400, body: { error: 'Missing note payload.' } };
  }
  const noteObj = rawNote as Record<string, unknown>;
  const cleanTitle = typeof noteObj.title === 'string' ? noteObj.title.trim().slice(0, 160) : '';
  if (!cleanTitle) {
    return { status: 400, body: { error: 'Note title is required for push alerts.' } };
  }

  const note: OwnerPushNoteInput = {
    id: typeof noteObj.id === 'string' ? noteObj.id.slice(0, 80) : `own_${Date.now()}`,
    title: cleanTitle,
    details: typeof noteObj.details === 'string' ? noteObj.details.slice(0, 1200) : '',
    severity: noteObj.severity === 'minor' ? 'minor' : 'urgent',
    priorityLevel: VALID_PRIORITIES.has(noteObj.priorityLevel as OwnerPushPriority)
      ? (noteObj.priorityLevel as OwnerPushPriority)
      : undefined,
    category: typeof noteObj.category === 'string' ? noteObj.category.slice(0, 60) : 'Urgent Work',
    status: typeof noteObj.status === 'string' ? noteObj.status.slice(0, 32) : 'open',
    createdBy: typeof noteObj.createdBy === 'string' ? noteObj.createdBy.slice(0, 100) : 'Owner',
    handledBy: typeof noteObj.handledBy === 'string' ? noteObj.handledBy.slice(0, 100) : '',
    pushNotifyOnCreate: noteObj.pushNotifyOnCreate !== false,
    pushNotifyOnUpdate: noteObj.pushNotifyOnUpdate !== false,
  };

  const priorityLevel = resolvePriority(note);
  const message = buildPushMessageBody(agencyName, note, trigger);
  const rawTargets = Array.isArray(body.targets) ? body.targets.slice(0, 20) : [];

  const providerStatus = getOwnerPushProviderStatus();
  const webhookUrl = (process.env.OWNER_PUSH_WEBHOOK_URL || '').trim();
  const results: OwnerPushRecipientReceipt[] = [];
  let deliveredCount = 0;
  let queuedCount = 0;

  for (const rawTarget of rawTargets) {
    if (!rawTarget || typeof rawTarget !== 'object' || Array.isArray(rawTarget)) continue;
    const t = rawTarget as Record<string, unknown>;
    const ownerName =
      typeof t.ownerName === 'string' && t.ownerName.trim()
        ? t.ownerName.trim().slice(0, 100)
        : 'Owner';
    const e164 = normalizeE164Phone(t.phoneNumber);
    if (!e164) continue;

    const channel: OwnerPushChannel = VALID_CHANNELS.has(t.channel as OwnerPushChannel)
      ? (t.channel as OwnerPushChannel)
      : 'sms_whatsapp';
    const minPriority: 'all' | 'p1_p2_urgent' =
      t.minPriority === 'p1_p2_urgent' ? 'p1_p2_urgent' : 'all';
    const enabled = t.enabled !== false;

    const waDigits = e164.replace(/\D/g, '');
    const waLink = `https://wa.me/${waDigits}?text=${encodeURIComponent(message)}`;

    if (!enabled) {
      results.push({
        ownerName,
        phoneNumber: e164,
        channel,
        status: 'skipped',
        provider: 'disabled',
        detail: 'Phone push disabled for this Owner.',
      });
      continue;
    }

    if (
      (trigger === 'created' && note.pushNotifyOnCreate === false) ||
      (trigger === 'updated' && note.pushNotifyOnUpdate === false)
    ) {
      results.push({
        ownerName,
        phoneNumber: e164,
        channel,
        status: 'skipped',
        provider: 'note_rule',
        detail: `Push disabled on note ${trigger}.`,
      });
      continue;
    }

    if (
      minPriority === 'p1_p2_urgent' &&
      note.severity !== 'urgent' &&
      priorityLevel !== 'p1_critical' &&
      priorityLevel !== 'p2_high'
    ) {
      results.push({
        ownerName,
        phoneNumber: e164,
        channel,
        status: 'skipped',
        provider: 'priority_filter',
        detail: 'Skipped (Owner set to Urgent / P1–P2 only).',
      });
      continue;
    }

    let sent = false;
    let providerUsed = 'app_and_queued';
    let detail = 'App Push sent; add TWILIO_* or OWNER_PUSH_WEBHOOK_URL in .env for automatic carrier SMS/WhatsApp.';

    if ((channel === 'sms' || channel === 'sms_whatsapp') && providerStatus.smsConfigured) {
      const res = await sendViaTwilio(e164, message, false);
      if (res.ok) {
        sent = true;
        providerUsed = 'twilio_sms';
        detail = res.detail;
      } else {
        detail = res.detail;
      }
    }

    if (
      !sent &&
      (channel === 'whatsapp' || channel === 'sms_whatsapp') &&
      providerStatus.whatsappConfigured
    ) {
      const res = await sendViaTwilio(e164, message, true);
      if (res.ok) {
        sent = true;
        providerUsed = 'twilio_whatsapp';
        detail = res.detail;
      } else {
        detail = res.detail;
      }
    }

    if (!sent && providerStatus.webhookConfigured) {
      const res = await sendViaWebhook(webhookUrl, {
        event: 'owner_note_push',
        agencyName,
        trigger,
        priorityLevel,
        severity: note.severity,
        ownerName,
        phoneNumber: e164,
        channel,
        message,
        note,
        dispatchedAt: new Date().toISOString(),
      });
      if (res.ok) {
        sent = true;
        providerUsed = 'webhook';
        detail = res.detail;
      } else {
        detail = res.detail;
      }
    }

    if (sent) {
      deliveredCount += 1;
      results.push({
        ownerName,
        phoneNumber: e164,
        channel,
        status: 'delivered',
        provider: providerUsed,
        detail,
        waLink,
      });
    } else {
      queuedCount += 1;
      results.push({
        ownerName,
        phoneNumber: e164,
        channel,
        status: 'queued',
        provider: providerUsed,
        detail,
        waLink,
      });
    }
  }

  const mode =
    deliveredCount > 0
      ? results.find((r) => r.status === 'delivered')?.provider || 'delivered'
      : 'app_and_queued';

  return {
    status: 200,
    body: {
      ok: true,
      trigger,
      priorityLevel,
      message,
      mode,
      deliveredCount,
      queuedCount,
      providerStatus,
      dispatchedAt: new Date().toISOString(),
      results,
    },
  };
}
