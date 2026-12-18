import type { GstTaxMode, Invoice, InvoicePaymentEntry, Quotation } from '../types/erp';
import { formatCurrencyExact, sanitizeText } from './erpCalculations';
import { normalizeLeadWhatsappDigits } from './leadSheetUtils';

export const DEFAULT_HSN_SAC = '998314'; // Marketing / Advertising Services SAC code
export const PAYMENT_METHODS = ['UPI', 'Bank Transfer', 'Cash', 'Cheque', 'Card'] as const;

export function parseInvoicePaymentLogs(logs?: string[]): InvoicePaymentEntry[] {
  if (!Array.isArray(logs) || logs.length === 0) return [];
  const entries: InvoicePaymentEntry[] = [];
  logs.forEach((raw, idx) => {
    if (typeof raw !== 'string' || !raw.trim()) return;
    const parts = raw.split('|');
    const date = (parts[0] ?? '').trim();
    const amount = Number(parts[1]);
    const method = (parts[2] ?? 'UPI').trim() || 'UPI';
    const reference = (parts[3] ?? '').trim();
    const recordedBy = (parts[4] ?? '').trim();
    if (!Number.isFinite(amount) || amount <= 0) return;
    entries.push({
      id: `pay_${idx}_${date}_${Math.round(amount * 100)}`,
      date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
      amount: Math.round(amount * 100) / 100,
      method,
      reference,
      recordedBy,
    });
  });
  return entries;
}

export function serializeInvoicePaymentLog(entry: Omit<InvoicePaymentEntry, 'id'>): string {
  const clean = (s: string, max: number) => sanitizeText(s, max).replace(/\|/g, '/');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(entry.date)
    ? entry.date
    : new Date().toISOString().slice(0, 10);
  const amount = Math.max(0, Math.round(entry.amount * 100) / 100);
  const method = clean(entry.method || 'UPI', 24);
  const reference = clean(entry.reference || '', 60);
  const recordedBy = clean(entry.recordedBy || 'Owner', 40);
  return `${date}|${amount}|${method}|${reference}|${recordedBy}`.slice(0, 240);
}

export function computeInvoiceBalance(invoice: Invoice): {
  payments: InvoicePaymentEntry[];
  paidAmount: number;
  balanceDue: number;
  isPartiallyPaid: boolean;
  isFullySettled: boolean;
} {
  const payments = parseInvoicePaymentLogs(invoice.paymentLogs);
  const loggedPaid = Math.round(payments.reduce((s, p) => s + p.amount, 0) * 100) / 100;
  const paidAmount =
    invoice.status === 'paid' && loggedPaid === 0 ? invoice.totalAmount : loggedPaid;
  const balanceDue = Math.max(0, Math.round((invoice.totalAmount - paidAmount) * 100) / 100);
  return {
    payments,
    paidAmount,
    balanceDue,
    isPartiallyPaid: paidAmount > 0 && balanceDue > 0 && invoice.status !== 'void',
    isFullySettled: invoice.status === 'paid' || (invoice.totalAmount > 0 && balanceDue <= 0.01),
  };
}

export function computeGstBreakdown(
  invoice: Pick<Invoice, 'retainerFee' | 'projectFee' | 'mediaPassThrough' | 'taxRate' | 'gstMode'>,
): {
  taxableValue: number;
  passThrough: number;
  taxRate: number;
  totalTax: number;
  cgstRate: number;
  sgstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  mode: GstTaxMode;
} {
  const taxableValue = Math.max(0, invoice.retainerFee + invoice.projectFee);
  const passThrough = Math.max(0, invoice.mediaPassThrough);
  const taxRate = Math.max(0, invoice.taxRate);
  const totalTax = Math.round(((taxableValue * taxRate) / 100) * 100) / 100;
  const mode: GstTaxMode = invoice.gstMode === 'igst' ? 'igst' : 'cgst_sgst';
  const halfRate = Math.round((taxRate / 2) * 100) / 100;
  const cgstAmount = mode === 'cgst_sgst' ? Math.round((totalTax / 2) * 100) / 100 : 0;
  const sgstAmount = mode === 'cgst_sgst' ? Math.round((totalTax - cgstAmount) * 100) / 100 : 0;
  return {
    taxableValue,
    passThrough,
    taxRate,
    totalTax,
    cgstRate: mode === 'cgst_sgst' ? halfRate : 0,
    sgstRate: mode === 'cgst_sgst' ? halfRate : 0,
    cgstAmount,
    sgstAmount,
    igstRate: mode === 'igst' ? taxRate : 0,
    igstAmount: mode === 'igst' ? totalTax : 0,
    mode,
  };
}

export function buildUpiPaymentUri(input: {
  upiId: string;
  payeeName: string;
  amount: number;
  invoiceNumber: string;
}): string | null {
  const pa = input.upiId.trim();
  if (!pa || !pa.includes('@')) return null;
  const params = new URLSearchParams({
    pa,
    pn: sanitizeText(input.payeeName, 60) || 'Desi Muchads',
    cu: 'INR',
    tn: sanitizeText(`Invoice ${input.invoiceNumber}`, 60),
  });
  if (input.amount > 0) {
    params.set('am', input.amount.toFixed(2));
  }
  return `upi://pay?${params.toString()}`;
}

export function buildQuotationWhatsAppUrl(
  phone: string | undefined,
  quote: Quotation,
  agencyName: string,
  currency: Parameters<typeof formatCurrencyExact>[1],
): string {
  const lines = [
    `*${agencyName} — Proposal ${quote.quoteNumber}*`,
    `Client: ${quote.clientName}`,
    `Scope: ${quote.title}`,
    '',
    ...(quote.lineItems.length > 0
      ? ['*Deliverables:*', ...quote.lineItems.slice(0, 6).map((li) => `• ${li}`), '']
      : []),
    ...(quote.retainerAmount > 0
      ? [`Monthly Retainer: ${formatCurrencyExact(quote.retainerAmount, currency)}`]
      : []),
    ...(quote.setupFee > 0
      ? [`One-Time Setup: ${formatCurrencyExact(quote.setupFee, currency)}`]
      : []),
    ...(quote.discountPct > 0 ? [`Discount: ${quote.discountPct}%`] : []),
    `GST / Tax: ${quote.taxRate}%`,
    `*Total Payable: ${formatCurrencyExact(quote.totalAmount, currency)}*`,
    ...(quote.validUntil ? [`Valid Until: ${quote.validUntil}`] : []),
    '',
    `Reply YES to confirm and kick off onboarding!`,
  ];
  const digits = normalizeLeadWhatsappDigits(phone ?? '');
  const encoded = encodeURIComponent(lines.join('\n'));
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildInvoiceWhatsAppReminderUrl(
  phone: string | undefined,
  invoice: Invoice,
  agencyName: string,
  upiId: string | undefined,
  currency: Parameters<typeof formatCurrencyExact>[1],
): string {
  const { balanceDue, paidAmount } = computeInvoiceBalance(invoice);
  const amountDue = balanceDue > 0 ? balanceDue : invoice.totalAmount;
  const lines = [
    `Hi ${invoice.clientName},`,
    `Friendly reminder from *${agencyName}* regarding Invoice *${invoice.invoiceNumber}* (Due ${invoice.dueDate}).`,
    ...(paidAmount > 0
      ? [
          `Total: ${formatCurrencyExact(invoice.totalAmount, currency)} · Received: ${formatCurrencyExact(paidAmount, currency)}`,
          `*Balance Due: ${formatCurrencyExact(amountDue, currency)}*`,
        ]
      : [`*Amount Due: ${formatCurrencyExact(amountDue, currency)}*`]),
    ...(upiId && upiId.includes('@') ? [`UPI ID: ${upiId}`] : []),
    'Please share the UTR / screenshot once paid. Thank you!',
  ];
  const digits = normalizeLeadWhatsappDigits(phone ?? '');
  const encoded = encodeURIComponent(lines.join('\n'));
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
