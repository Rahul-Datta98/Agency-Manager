import type { Campaign, Client, CurrencyCode, DeliverableTask } from '../types/erp';
import type { UnifiedApprovalItem } from './agencyOpsSuite';
import { computeCampaignMetrics, formatCurrency, formatCurrencyExact } from './erpCalculations';

export function normalizeWhatsAppDigits(rawPhone: string | undefined): string {
  const digits = String(rawPhone || '').replace(/[^\d]/g, '');
  if (digits.length < 8) return '';
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `91${digits}`;
  }
  return digits;
}

export function buildWhatsAppNudgeUrl(message: string, phone?: string): string {
  const digits = normalizeWhatsAppDigits(phone);
  const encoded = encodeURIComponent((message || '').trim());
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildApprovalNudgeMessage(
  item: UnifiedApprovalItem,
  currency: CurrencyCode,
): string {
  const amtText =
    item.amount !== undefined ? ` (${formatCurrencyExact(item.amount, currency)})` : '';
  switch (item.kind) {
    case 'leave':
      return `Hi team — quick reminder to review leave request: ${item.title}${item.dateLabel ? ` (${item.dateLabel})` : ''}. Please approve or reply so we can update the roster.`;
    case 'expense':
      return `Hi — quick nudge to review expense claim: ${item.title}${amtText}. ${item.subtitle || ''} Reply once approved so payout stays on track.`;
    case 'quote_discount':
      return `Hi — quick approval needed for quote discount: ${item.title}${amtText}. Let me know if we're good to send this to the client today!`;
    case 'vendor_bill':
      return `Hi — due vendor bill ready to post: ${item.title}${amtText} (${item.dateLabel || 'due'}). Please confirm once cleared.`;
    case 'scope_review':
      return `Hi — deliverable ready for your quick sign-off: ${item.title}. ${item.subtitle || ''} Let us know if approved or if you'd like any edits!`;
    default:
      return `Hi — quick reminder to review: ${item.title}${amtText}.`;
  }
}

export function buildCampaignStatusNudge(
  campaign: Campaign,
  client: Client | undefined,
  currency: CurrencyCode,
  agencyName = 'Desi Muchads',
): { message: string; whatsappUrl: string } {
  const m = computeCampaignMetrics(campaign);
  const greetingName = client?.contactName?.trim() || client?.name || campaign.clientName || 'there';
  const lines = [
    `Hi ${greetingName}! Quick update on "${campaign.name}" (${campaign.channel} · ${campaign.status.toUpperCase()}):`,
    `• Spend: ${formatCurrency(campaign.spent, currency)} / ${formatCurrency(campaign.budget, currency)} budget`,
    `• Results: ${campaign.conversions.toLocaleString('en-IN')} conversions · ${m.roas.toFixed(2)}x ROAS`,
    m.cpa > 0 ? `• Cost per Result: ${formatCurrency(m.cpa, currency)}` : '',
    `Reply if you'd like us to adjust budget or creatives. — ${agencyName}`,
  ].filter(Boolean);
  const message = lines.join('\n');
  return {
    message,
    whatsappUrl: buildWhatsAppNudgeUrl(message, client?.contactPhone),
  };
}

export function buildProofingClientNudge(
  task: DeliverableTask,
  client: Client | undefined,
  unresolvedCount: number,
  summaryText: string,
): { message: string; whatsappUrl: string } {
  const greetingName = client?.contactName?.trim() || task.clientName || 'there';
  const statusLine =
    unresolvedCount > 0
      ? `There ${unresolvedCount === 1 ? 'is 1 open review note' : `are ${unresolvedCount} open review notes`} we're wrapping up:`
      : 'All timestamped review notes are resolved and ready for your final approval!';
  const message = [
    `Hi ${greetingName}! Update on "${task.title}":`,
    statusLine,
    unresolvedCount > 0 ? summaryText : '',
    'Reply "Approved" if everything looks good to go live!',
  ]
    .filter(Boolean)
    .join('\n\n');
  return {
    message,
    whatsappUrl: buildWhatsAppNudgeUrl(message, client?.contactPhone),
  };
}
