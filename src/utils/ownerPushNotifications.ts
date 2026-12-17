import type {
  OwnerNote,
  OwnerPhoneTarget,
  OwnerPushDispatchLog,
} from '../types/erp';
import {
  buildOwnerPushMessage,
  getOwnerPriorityMeta,
  normalizeOwnerPhoneNumber,
  resolveOwnerNotePriority,
} from './ownerNotes';
import { getClientAuthHeaders, reportApiDiagnosticError } from '../lib/apiClient';

export type AppNotificationPermissionState = NotificationPermission | 'unsupported';

export function getAppNotificationPermission(): AppNotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestAppNotificationPermission(): Promise<AppNotificationPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

export async function sendAppPushNotification(input: {
  title: string;
  body: string;
  tag: string;
  requireInteraction?: boolean;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  const options: NotificationOptions = {
    body: input.body.slice(0, 220),
    tag: input.tag,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    requireInteraction: Boolean(input.requireInteraction),
    data: { url: '/?section=home' },
  };

  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker?.ready) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 900)),
      ]);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(input.title, options);
        return true;
      }
    }
  } catch {
    // Fallback cleanly to standard window Notification
  }

  try {
    const notif = new Notification(input.title, options);
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus restriction
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

export function buildWhatsappShareUrl(phoneNumber: string, message: string): string {
  const { digits } = normalizeOwnerPhoneNumber(phoneNumber);
  if (!digits) return '';
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export interface DispatchPushStatusInfo {
  smsConfigured: boolean;
  whatsappConfigured: boolean;
  webhookConfigured: boolean;
}

export async function fetchOwnerPushProviderStatus(): Promise<DispatchPushStatusInfo> {
  try {
    const authHeaders = await getClientAuthHeaders();
    const res = await fetch('/api/owner-notes/push-status', {
      method: 'GET',
      cache: 'no-store',
      headers: { ...authHeaders },
    });
    if (!res.ok) {
      return { smsConfigured: false, whatsappConfigured: false, webhookConfigured: false };
    }
    const data = (await res.json()) as Partial<DispatchPushStatusInfo>;
    return {
      smsConfigured: Boolean(data.smsConfigured),
      whatsappConfigured: Boolean(data.whatsappConfigured),
      webhookConfigured: Boolean(data.webhookConfigured),
    };
  } catch {
    return { smsConfigured: false, whatsappConfigured: false, webhookConfigured: false };
  }
}

export async function dispatchOwnerNotePushNotifications(input: {
  note: OwnerNote;
  trigger: 'created' | 'updated';
  targets: OwnerPhoneTarget[];
  agencyName?: string;
}): Promise<OwnerPushDispatchLog> {
  const priorityLevel = resolveOwnerNotePriority(input.note);
  const priorityMeta = getOwnerPriorityMeta(priorityLevel);
  const bodyText = buildOwnerPushMessage(input.note, input.trigger);

  // 1. OS / PWA App Notification (when browser permission is granted)
  const appTitle = `${priorityMeta.code} ${
    input.note.severity === 'urgent' ? 'Urgent' : 'Important'
  } Note ${input.trigger === 'created' ? 'Created' : 'Updated'}`;
  const appNotified = await sendAppPushNotification({
    title: `${input.agencyName || 'Desi Muchads'} · ${appTitle}`,
    body: bodyText,
    tag: `owner-note-${input.note.id}`,
    requireInteraction: priorityLevel === 'p1_critical' || input.note.severity === 'urgent',
  });

  // 2. Server-side Phone Push Notification dispatch (SMS / WhatsApp / Webhook + queued receipt)
  try {
    const authHeaders = await getClientAuthHeaders();
    const res = await fetch('/api/owner-notes/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        trigger: input.trigger,
        agencyName: input.agencyName || 'Desi Muchads',
        note: {
          id: input.note.id,
          title: input.note.title,
          details: input.note.details,
          severity: input.note.severity,
          priorityLevel,
          category: input.note.category,
          status: input.note.status,
          createdBy: input.note.createdBy,
          handledBy: input.note.handledBy,
          pushNotifyOnCreate: input.note.pushNotifyOnCreate,
          pushNotifyOnUpdate: input.note.pushNotifyOnUpdate,
        },
        targets: input.targets.map((t) => ({
          ownerName: t.ownerName,
          phoneNumber: t.phoneNumber,
          channel: t.channel,
          minPriority: t.minPriority,
          enabled: t.enabled,
        })),
      }),
    });
    if (!res.ok) {
      reportApiDiagnosticError('/api/owner-notes/push', res.status, `Push failed (${res.status})`);
    }

    if (res.ok) {
      const payload = (await res.json()) as {
        mode?: string;
        deliveredCount?: number;
        queuedCount?: number;
        dispatchedAt?: string;
        results?: OwnerPushDispatchLog['recipients'];
      };
      return {
        id: `push_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        noteId: input.note.id,
        noteTitle: input.note.title,
        trigger: input.trigger,
        priorityLevel,
        severity: input.note.severity,
        appNotified,
        deliveredCount: Number(payload.deliveredCount ?? 0),
        queuedCount: Number(payload.queuedCount ?? 0),
        mode: String(payload.mode ?? 'app_and_queued'),
        dispatchedAt: String(payload.dispatchedAt ?? new Date().toISOString()),
        recipients: Array.isArray(payload.results) ? payload.results : [],
      };
    }
  } catch {
    // Graceful client fallback if offline or API temporarily unreachable
  }

  return {
    id: `push_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    noteId: input.note.id,
    noteTitle: input.note.title,
    trigger: input.trigger,
    priorityLevel,
    severity: input.note.severity,
    appNotified,
    deliveredCount: 0,
    queuedCount: input.targets.filter((t) => t.enabled).length,
    mode: appNotified ? 'app_only_offline' : 'queued_local',
    dispatchedAt: new Date().toISOString(),
    recipients: input.targets
      .filter((t) => t.enabled)
      .map((t) => ({
        ownerName: t.ownerName,
        phoneNumber: t.phoneNumber,
        channel: t.channel,
        status: 'queued',
        provider: 'local_fallback',
        detail: 'Queued locally (server unreachable); use 1-tap WhatsApp or retry online.',
        waLink: buildWhatsappShareUrl(t.phoneNumber, bodyText),
      })),
  };
}
