import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, MessageCircle, Printer, QrCode, Receipt } from 'lucide-react';
import type { Client, CurrencyCode, Invoice } from '../types/erp';
import { formatCurrencyExact } from '../utils/erpCalculations';
import {
  buildInvoiceWhatsAppReminderUrl,
  buildUpiPaymentUri,
  computeGstBreakdown,
  computeInvoiceBalance,
  DEFAULT_HSN_SAC,
} from '../utils/invoiceUtils';
import { Modal } from './Modal';

export interface AgencyBillingMeta {
  gstin?: string;
  upiId?: string;
  bankDetails?: string;
  agencyAddress?: string;
  agencyPhone?: string;
}

interface InvoicePdfModalProps {
  invoice: Invoice | null;
  client: Client | undefined;
  agencyName: string;
  billingMeta: AgencyBillingMeta;
  currency: CurrencyCode;
  onClose: () => void;
  onRecordPaymentClick?: (invoice: Invoice) => void;
  onMarkPaidAndReceipt?: (invoice: Invoice) => Promise<void> | void;
}

export function InvoicePdfModal({
  invoice,
  client,
  agencyName,
  billingMeta,
  currency,
  onClose,
  onRecordPaymentClick,
  onMarkPaidAndReceipt,
}: InvoicePdfModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [docMode, setDocMode] = useState<'invoice' | 'receipt'>('invoice');
  const [markingPaid, setMarkingPaid] = useState(false);

  const balance = invoice ? computeInvoiceBalance(invoice) : null;
  const gst = invoice ? computeGstBreakdown(invoice) : null;
  const upiUri =
    invoice && balance && billingMeta.upiId
      ? buildUpiPaymentUri({
          upiId: billingMeta.upiId,
          payeeName: agencyName,
          amount: balance.balanceDue > 0 ? balance.balanceDue : invoice.totalAmount,
          invoiceNumber: invoice.invoiceNumber,
        })
      : null;

  useEffect(() => {
    let active = true;
    if (!upiUri) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(upiUri, { width: 168, margin: 1, color: { dark: '#14121E', light: '#FFFFFF' } })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [upiUri]);

  if (!invoice || !balance || !gst) return null;

  const waUrl = buildInvoiceWhatsAppReminderUrl(
    client?.contactPhone,
    invoice,
    agencyName,
    billingMeta.upiId,
    currency,
  );

  return (
    <Modal
      open={Boolean(invoice)}
      onClose={onClose}
      title={`${docMode === 'receipt' ? 'Payment Receipt' : 'Tax Invoice'} — ${invoice.invoiceNumber}`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="inline-flex rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-0.5">
            <button
              type="button"
              onClick={() => setDocMode('invoice')}
              className={`rounded-lg px-3 py-1 text-xs font-extrabold transition ${
                docMode === 'invoice'
                  ? 'bg-[#D7FF40] text-[#14121E]'
                  : 'text-[#5B586B] hover:text-[#14121E]'
              }`}
            >
              Tax Invoice
            </button>
            <button
              type="button"
              onClick={() => setDocMode('receipt')}
              className={`rounded-lg px-3 py-1 text-xs font-extrabold transition ${
                docMode === 'receipt'
                  ? 'bg-[#CCFBF1] text-[#0F766E]'
                  : 'text-[#5B586B] hover:text-[#14121E]'
              }`}
            >
              Payment Receipt
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {onMarkPaidAndReceipt && !balance.isFullySettled && invoice.status !== 'void' && (
              <button
                type="button"
                disabled={markingPaid}
                onClick={async () => {
                  setMarkingPaid(true);
                  try {
                    await onMarkPaidAndReceipt(invoice);
                    setDocMode('receipt');
                  } finally {
                    setMarkingPaid(false);
                  }
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E] shadow-[2px_2px_0_#14121E] disabled:opacity-60"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {markingPaid ? 'Updating...' : 'Mark Paid & Receipt'}
              </button>
            )}
            {onRecordPaymentClick && invoice.status !== 'paid' && invoice.status !== 'void' && (
              <button
                type="button"
                onClick={() => onRecordPaymentClick(invoice)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#0D9488] px-3 py-1.5 text-xs font-extrabold text-white"
              >
                <Receipt className="w-3.5 h-3.5" />
                Record Payment
              </button>
            )}
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Open WhatsApp reminder (save PDF first to attach)"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#25D366] px-3 py-1.5 text-xs font-extrabold text-[#14121E] shadow-[2px_2px_0_#14121E] hover:brightness-95 transition"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp Reminder
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="studio-btn-primary min-h-[40px] px-3.5 py-1.5 text-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              {docMode === 'receipt' ? 'Print Receipt PDF' : 'Print / Save GST PDF'}
            </button>
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center gap-1.5 rounded-lg border border-[#0F766E]/30 bg-[#CCFBF1]/60 px-2.5 py-1.5 text-[11px] font-bold text-[#0F766E]">
          <Printer className="w-3.5 h-3.5 shrink-0" />
          <span>
            Tip: Save/Print PDF first, then attach it in WhatsApp along with the pre-filled message.
          </span>
        </div>

        {/* Printable Tax Invoice / Payment Receipt Sheet */}
        <div className="rounded-2xl border-2 border-[#14121E] bg-white p-6 space-y-5 text-[#14121E]">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-[#14121E] pb-4">
            <div>
              <div
                className={`text-[10px] font-black uppercase tracking-widest ${
                  docMode === 'receipt' ? 'text-[#0F766E]' : 'text-[#6D3BFF]'
                }`}
              >
                {docMode === 'receipt' ? 'OFFICIAL PAYMENT RECEIPT' : 'TAX INVOICE'}
              </div>
              <h2 className="font-display text-2xl font-black text-[#14121E]">{agencyName}</h2>
              {billingMeta.agencyAddress && (
                <p className="text-xs text-[#5B586B] mt-0.5 whitespace-pre-line">
                  {billingMeta.agencyAddress}
                </p>
              )}
              <div className="text-[11px] font-mono text-[#14121E] mt-1 space-y-0.5">
                {billingMeta.gstin && <div>GSTIN: {billingMeta.gstin}</div>}
                {billingMeta.agencyPhone && <div>Phone: {billingMeta.agencyPhone}</div>}
                <div>SAC / HSN: {invoice.hsnSac || DEFAULT_HSN_SAC}</div>
              </div>
            </div>

            <div className="sm:text-right space-y-1">
              <div className="font-mono text-lg font-black text-[#14121E]">
                {invoice.invoiceNumber}
              </div>
              <div className="text-xs text-[#5B586B]">Issue Date: {invoice.issueDate}</div>
              <div className="text-xs font-bold text-[#14121E]">Due Date: {invoice.dueDate}</div>
              <div className="inline-block mt-1 rounded-md border border-[#14121E] bg-[#F5F2EB] px-2.5 py-0.5 text-[10px] font-black uppercase">
                {balance.isFullySettled
                  ? 'PAID'
                  : balance.isPartiallyPaid
                    ? 'PARTIAL'
                    : invoice.status.toUpperCase()}
              </div>
            </div>
          </div>

          {/* Bill To */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl border border-[#14121E]/15 bg-[#FFFBF4] p-3">
              <div className="text-[10px] font-black uppercase tracking-wider text-[#5B586B]">
                Bill To
              </div>
              <div className="font-display text-sm font-extrabold mt-0.5">{invoice.clientName}</div>
              {client?.contactName && <div>Attn: {client.contactName}</div>}
              {client?.billingAddress && (
                <div className="text-[#5B586B] mt-0.5">{client.billingAddress}</div>
              )}
              {client?.gstin && (
                <div className="font-mono font-bold mt-1">GSTIN: {client.gstin}</div>
              )}
              {client?.contactEmail && <div className="text-[#5B586B]">{client.contactEmail}</div>}
            </div>

            <div className="rounded-xl border border-[#14121E]/15 bg-[#FFFBF4] p-3">
              <div className="text-[10px] font-black uppercase tracking-wider text-[#5B586B]">
                Line Items / Scope
              </div>
              <ul className="mt-1 space-y-0.5 list-disc list-inside text-[#14121E]">
                {(invoice.lineSummary.length > 0
                  ? invoice.lineSummary
                  : ['Monthly Marketing & Creative Retainer']
                ).map((line, i) => (
                  <li key={`${line}_${i}`}>{line}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Breakdown Table */}
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#14121E] text-white uppercase text-[10px]">
                <th className="py-2 px-3 text-left">Description</th>
                <th className="py-2 px-3 text-center">SAC</th>
                <th className="py-2 px-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#14121E]/15">
              {invoice.retainerFee > 0 && (
                <tr>
                  <td className="py-2 px-3 font-semibold">Monthly Retainer Fee</td>
                  <td className="py-2 px-3 text-center font-mono">
                    {invoice.hsnSac || DEFAULT_HSN_SAC}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">
                    {formatCurrencyExact(invoice.retainerFee, currency)}
                  </td>
                </tr>
              )}
              {invoice.projectFee > 0 && (
                <tr>
                  <td className="py-2 px-3 font-semibold">Project / Production Fee</td>
                  <td className="py-2 px-3 text-center font-mono">
                    {invoice.hsnSac || DEFAULT_HSN_SAC}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">
                    {formatCurrencyExact(invoice.projectFee, currency)}
                  </td>
                </tr>
              )}
              {invoice.mediaPassThrough > 0 && (
                <tr>
                  <td className="py-2 px-3">Media Spend Pass-Through (Non-Taxable)</td>
                  <td className="py-2 px-3 text-center font-mono">—</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">
                    {formatCurrencyExact(invoice.mediaPassThrough, currency)}
                  </td>
                </tr>
              )}
              {gst.mode === 'cgst_sgst' ? (
                <>
                  <tr>
                    <td className="py-1.5 px-3 text-[#5B586B]">CGST ({gst.cgstRate}%)</td>
                    <td className="py-1.5 px-3" />
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                      {formatCurrencyExact(gst.cgstAmount, currency)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-[#5B586B]">SGST ({gst.sgstRate}%)</td>
                    <td className="py-1.5 px-3" />
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                      {formatCurrencyExact(gst.sgstAmount, currency)}
                    </td>
                  </tr>
                </>
              ) : (
                <tr>
                  <td className="py-1.5 px-3 text-[#5B586B]">IGST ({gst.igstRate}%)</td>
                  <td className="py-1.5 px-3" />
                  <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                    {formatCurrencyExact(gst.igstAmount, currency)}
                  </td>
                </tr>
              )}
              <tr className="bg-[#F5F2EB] font-extrabold text-sm">
                <td className="py-2.5 px-3" colSpan={2}>
                  Invoice Total
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                  {formatCurrencyExact(invoice.totalAmount, currency)}
                </td>
              </tr>
              {balance.paidAmount > 0 && (
                <>
                  <tr>
                    <td className="py-1.5 px-3 text-[#0F766E] font-bold" colSpan={2}>
                      Total Received
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono font-bold text-[#0F766E] tabular-nums">
                      - {formatCurrencyExact(balance.paidAmount, currency)}
                    </td>
                  </tr>
                  <tr className="bg-[#D7FF40] font-black text-sm">
                    <td className="py-2 px-3" colSpan={2}>
                      Balance Due
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {formatCurrencyExact(balance.balanceDue, currency)}
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>

          {/* Partial Payment Receipts */}
          {balance.payments.length > 0 && (
            <div className="rounded-xl border border-[#0D9488]/30 bg-[#F0FDFA] p-3">
              <div className="text-[10px] font-black uppercase tracking-wider text-[#0F766E] mb-1.5">
                Payment Receipts ({balance.payments.length})
              </div>
              <div className="space-y-1 text-[11px]">
                {balance.payments.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono">
                      {p.date} · {p.method}
                      {p.reference ? ` (${p.reference})` : ''}
                      {p.recordedBy ? ` · by ${p.recordedBy}` : ''}
                    </span>
                    <span className="font-mono font-extrabold text-[#0F766E]">
                      {formatCurrencyExact(p.amount, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* UPI QR + Bank Details */}
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-4 items-center border-t-2 border-[#14121E]/15 pt-4">
            <div className="text-xs space-y-1">
              <div className="font-extrabold uppercase text-[10px] tracking-wider text-[#5B586B]">
                Payment Details
              </div>
              {billingMeta.upiId ? (
                <div className="font-mono font-bold text-[#14121E]">UPI: {billingMeta.upiId}</div>
              ) : (
                <div className="text-[#9F1239] text-[11px] font-semibold">
                  Tip: Add your UPI ID &amp; GSTIN in Finance → Billing Setup to show a scannable QR code here.
                </div>
              )}
              {billingMeta.bankDetails && (
                <p className="text-[11px] text-[#5B586B] whitespace-pre-line">
                  {billingMeta.bankDetails}
                </p>
              )}
              {invoice.notes && (
                <p className="text-[11px] text-[#5B586B] italic pt-1">{invoice.notes}</p>
              )}
            </div>

            {qrDataUrl && (
              <div className="rounded-xl border-2 border-[#14121E] bg-white p-2 text-center shrink-0">
                <img
                  src={qrDataUrl}
                  alt={`UPI QR Code for ${invoice.invoiceNumber}`}
                  className="w-28 h-28 mx-auto"
                />
                <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-black text-[#14121E]">
                  <QrCode className="w-3 h-3" />
                  Scan to Pay UPI
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
