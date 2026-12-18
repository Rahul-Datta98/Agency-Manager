import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Invoice, Quotation } from '../types/erp';
import {
  buildInvoiceWhatsAppReminderUrl,
  buildQuotationWhatsAppUrl,
  buildUpiPaymentUri,
  computeGstBreakdown,
  computeInvoiceBalance,
  parseInvoicePaymentLogs,
  serializeInvoicePaymentLog,
} from './invoiceUtils';

const baseInvoice: Invoice = {
  id: 'inv_1',
  ownerId: 'desi_muchads_hq',
  invoiceNumber: 'DM-2026-001',
  clientId: 'cli_1',
  clientName: 'Spice Villa',
  issueDate: '2026-12-01',
  dueDate: '2026-12-15',
  retainerFee: 50000,
  projectFee: 10000,
  mediaPassThrough: 5000,
  taxRate: 18,
  totalAmount: 75800,
  status: 'sent',
  lineSummary: ['Monthly Retainer'],
  notes: '',
};

describe('invoiceUtils', () => {
  it('serializes and parses compact payment logs safely without pipes breaking fields', () => {
    const line = serializeInvoicePaymentLog({
      date: '2026-12-10',
      amount: 25000.5,
      method: 'UPI',
      reference: 'UTR|998877',
      recordedBy: 'Dev',
    });
    assert.ok(!line.includes('UTR|998877'));
    const parsed = parseInvoicePaymentLogs([line, '', 'invalid']);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].date, '2026-12-10');
    assert.equal(parsed[0].amount, 25000.5);
    assert.equal(parsed[0].method, 'UPI');
    assert.equal(parsed[0].reference, 'UTR/998877');
    assert.equal(parsed[0].recordedBy, 'Dev');
  });

  it('computes partial payment balances and full settlement states', () => {
    const partial = computeInvoiceBalance({
      ...baseInvoice,
      paymentLogs: ['2026-12-05|25000|UPI|UTR1|Dev'],
    });
    assert.equal(partial.paidAmount, 25000);
    assert.equal(partial.balanceDue, 50800);
    assert.equal(partial.isPartiallyPaid, true);
    assert.equal(partial.isFullySettled, false);

    const settled = computeInvoiceBalance({
      ...baseInvoice,
      paymentLogs: [
        '2026-12-05|25000|UPI|UTR1|Dev',
        '2026-12-12|50800|Bank Transfer|NEFT2|Dev',
      ],
    });
    assert.equal(settled.balanceDue, 0);
    assert.equal(settled.isPartiallyPaid, false);
    assert.equal(settled.isFullySettled, true);

    const legacyPaid = computeInvoiceBalance({ ...baseInvoice, status: 'paid' });
    assert.equal(legacyPaid.paidAmount, 75800);
    assert.equal(legacyPaid.balanceDue, 0);
    assert.equal(legacyPaid.isFullySettled, true);
  });

  it('computes CGST/SGST and IGST breakdowns on taxable value excluding pass-through', () => {
    const intra = computeGstBreakdown({ ...baseInvoice, gstMode: 'cgst_sgst' });
    assert.equal(intra.taxableValue, 60000);
    assert.equal(intra.passThrough, 5000);
    assert.equal(intra.totalTax, 10800);
    assert.equal(intra.cgstRate, 9);
    assert.equal(intra.sgstRate, 9);
    assert.equal(intra.cgstAmount, 5400);
    assert.equal(intra.sgstAmount, 5400);
    assert.equal(intra.igstAmount, 0);

    const inter = computeGstBreakdown({ ...baseInvoice, gstMode: 'igst' });
    assert.equal(inter.igstRate, 18);
    assert.equal(inter.igstAmount, 10800);
    assert.equal(inter.cgstAmount, 0);
    assert.equal(inter.sgstAmount, 0);
  });

  it('builds valid UPI payment URIs and rejects invalid VPAs', () => {
    assert.equal(
      buildUpiPaymentUri({ upiId: 'not-a-upi', payeeName: 'DM', amount: 100, invoiceNumber: '1' }),
      null,
    );
    const uri = buildUpiPaymentUri({
      upiId: 'desimuchads@okaxis',
      payeeName: 'Desi Muchads',
      amount: 50800,
      invoiceNumber: 'DM-2026-001',
    });
    assert.ok(uri?.startsWith('upi://pay?'));
    assert.ok(uri?.includes('pa=desimuchads%40okaxis'));
    assert.ok(uri?.includes('am=50800.00'));
    assert.ok(uri?.includes('cu=INR'));
  });

  it('builds WhatsApp share URLs for proposals and invoice reminders', () => {
    const quote: Quotation = {
      id: 'q1',
      ownerId: 'ws',
      quoteNumber: 'QT-101',
      clientId: 'cli_1',
      clientName: 'Chai Express',
      title: 'Monthly Social + Reels',
      status: 'sent',
      retainerAmount: 40000,
      setupFee: 5000,
      discountPct: 0,
      taxRate: 18,
      totalAmount: 53100,
      validUntil: '2026-12-30',
      lineItems: ['12 Reels', 'Meta Ads'],
      notes: '',
    };
    const qUrl = buildQuotationWhatsAppUrl('+91 98765 43210', quote, 'Desi Muchads', 'INR');
    assert.ok(qUrl.startsWith('https://wa.me/919876543210?text='));
    assert.match(decodeURIComponent(qUrl), /QT-101/);
    assert.match(decodeURIComponent(qUrl), /12 Reels/);

    const rUrl = buildInvoiceWhatsAppReminderUrl(
      '9876543210',
      { ...baseInvoice, paymentLogs: ['2026-12-05|25000|UPI|U1|Dev'] },
      'Desi Muchads',
      'dm@upi',
      'INR',
    );
    assert.ok(rUrl.startsWith('https://wa.me/919876543210?text='));
    assert.match(decodeURIComponent(rUrl), /dm@upi/);
    assert.match(decodeURIComponent(rUrl), /Balance Due/);
  });
});
