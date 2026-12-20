import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Client, Deal, Invoice, LeadContact } from '../types/erp.ts';
import {
  composeStructuredDealNotes,
  findDuplicateLeadMatch,
  normalizeWhatsAppDigits,
  parseStructuredDealNotes,
  resolveDealClientSnapshot,
} from './dealClientSnapshot.ts';

describe('dealClientSnapshot helpers', () => {
  it('parses and composes structured deal metadata notes cleanly', () => {
    const composed = composeStructuredDealNotes({
      source: 'Instagram Inbound',
      generatedBy: 'Aarav',
      phone: '+91 98765 43210',
      area: 'Bandra, Mumbai',
      category: 'Cafe & Hospitality',
      website: 'roastclub.in',
      companyAbout: 'Specialty coffee chain with 3 outlets',
      pitchAngle: 'Monthly Reels + Meta Ads',
      freeNotes: 'Prefers morning calls',
    });

    const parsed = parseStructuredDealNotes(composed);
    assert.equal(parsed.source, 'Instagram Inbound');
    assert.equal(parsed.generatedBy, 'Aarav');
    assert.equal(parsed.phone, '+91 98765 43210');
    assert.equal(parsed.area, 'Bandra, Mumbai');
    assert.equal(parsed.category, 'Cafe & Hospitality');
    assert.equal(parsed.website, 'roastclub.in');
    assert.equal(parsed.companyAbout, 'Specialty coffee chain with 3 outlets');
    assert.equal(parsed.pitchAngle, 'Monthly Reels + Meta Ads');
    assert.equal(parsed.freeNotes, 'Prefers morning calls');
  });

  it('resolves complete 360 client and lead snapshot onto a deal', () => {
    const deal: Deal = {
      id: 'deal_1',
      ownerId: 'owner_1',
      title: 'Q1 Growth Retainer',
      companyName: 'Roast Club',
      contactName: 'Riya Kapoor',
      contactEmail: '',
      stage: 'proposal',
      value: 45000,
      probability: 60,
      expectedCloseDate: '2026-12-23',
      serviceLines: ['Paid Social'],
      notes: 'Source: Referral / Partner | Area: Mumbai | Pitch: 12 Reels/mo',
    };
    const client: Client = {
      id: 'cli_1',
      ownerId: 'owner_1',
      name: 'Roast Club',
      industry: 'Food & Beverage',
      contactName: 'Riya Kapoor',
      contactEmail: 'riya@roastclub.in',
      contactPhone: '9876543210',
      website: 'https://roastclub.in',
      gstin: '27AABCU9603R1ZM',
      billingAddress: 'Hill Road, Bandra West',
      tags: ['Retainer', 'VIP'],
      status: 'active',
      health: 'healthy',
      monthlyRetainer: 35000,
      retainerHours: 40,
      billingCycle: 'monthly',
      accountManager: 'Kabir',
      renewalDate: '2027-03-01',
      notes: 'Strong ROAS account',
    };
    const lead: LeadContact = {
      id: 'lead_1',
      ownerId: 'owner_1',
      businessName: 'Roast Club',
      contactPerson: 'Riya Kapoor',
      phone: '9876543210',
      email: 'riya@roastclub.in',
      area: 'Bandra, Mumbai',
      category: 'Cafe',
      source: 'Referral / Partner',
      generatedBy: 'Sneha',
      status: 'qualified',
      followUpDate: '2026-12-21',
      estimatedValue: 45000,
      website: 'roastclub.in',
      notes: 'Requested Diwali campaign deck',
    };
    const inv: Invoice = {
      id: 'inv_1',
      ownerId: 'owner_1',
      clientId: 'cli_1',
      clientName: 'Roast Club',
      invoiceNumber: 'INV-101',
      issueDate: '2026-12-01',
      dueDate: '2026-12-10',
      status: 'overdue',
      retainerFee: 35000,
      projectFee: 0,
      mediaPassThrough: 0,
      taxRate: 18,
      totalAmount: 41300,
      lineSummary: ['Monthly Retainer'],
      notes: '',
    };

    const snap = resolveDealClientSnapshot({
      deal,
      clients: [client],
      leadContacts: [lead],
      invoices: [inv],
      todayIso: '2026-12-20',
    });

    assert.equal(snap.phone, '9876543210');
    assert.equal(snap.email, 'riya@roastclub.in');
    assert.equal(snap.gstin, '27AABCU9603R1ZM');
    assert.equal(snap.area, 'Mumbai');
    assert.equal(snap.category, 'Food & Beverage');
    assert.equal(snap.generatedBy, 'Sneha');
    assert.equal(snap.followUpDate, '2026-12-21');
    assert.equal(snap.overdueInvoiceCount, 1);
    assert.equal(snap.openInvoiceTotal, 41300);
    assert.equal(snap.isCloseSoon, true);
    assert.equal(snap.isCloseOverdue, false);
    assert.match(snap.whatsappHref, /^https:\/\/wa\.me\/919876543210\?text=/);
  });

  it('normalizes 10-digit Indian WhatsApp numbers cleanly', () => {
    assert.equal(normalizeWhatsAppDigits('98765 43210'), '919876543210');
    assert.equal(normalizeWhatsAppDigits('+91 98765-43210'), '919876543210');
    assert.equal(normalizeWhatsAppDigits(''), '');
  });

  it('detects duplicate lead entries by name or phone', () => {
    const leads: LeadContact[] = [
      {
        id: 'l1',
        ownerId: 'o1',
        businessName: 'Studio Bloom',
        contactPerson: 'Maya',
        phone: '+91 98200 11223',
        email: '',
        area: 'Pune',
        category: 'Fashion',
        source: 'Cold Call',
        generatedBy: 'Sam',
        status: 'new',
        followUpDate: '',
        estimatedValue: 30000,
        website: '',
        notes: '',
      },
    ];
    assert.equal(findDuplicateLeadMatch(leads, 'Another Co', '9820011223')?.id, 'l1');
    assert.equal(findDuplicateLeadMatch(leads, 'studio bloom', '')?.id, 'l1');
    assert.equal(findDuplicateLeadMatch(leads, 'Fresh Brand', '9111111111'), null);
  });
});
