import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildAppNotifications } from './notificationUtils';

describe('notificationUtils', () => {
  const sampleBase = {
    todayIso: '2026-12-18',
    clientMessages: [
      {
        id: 'm1',
        ownerId: 'ws',
        clientId: 'c1',
        clientName: 'Spice Villa',
        senderEmail: 'rohan@spicevilla.in',
        senderRole: 'client' as const,
        senderName: 'Rohan',
        message: 'Can we swap the audio track?',
        sentAtIso: '2026-12-18T10:00:00.000Z',
      },
      {
        id: 'm2',
        ownerId: 'ws',
        clientId: 'c1',
        clientName: 'Spice Villa',
        senderEmail: 'dev@desimuchads.in',
        senderRole: 'agency' as const,
        senderName: 'Dev',
        message: 'Sure, updating now.',
        sentAtIso: '2026-12-18T10:05:00.000Z',
      },
    ],
    tasks: [
      {
        id: 't1',
        ownerId: 'ws',
        clientId: 'c1',
        clientName: 'Spice Villa',
        campaignId: '',
        title: 'Menu Launch Reel',
        deliverableType: 'Video Asset' as const,
        status: 'in_production' as const,
        priority: 'high' as const,
        assignee: 'Aarav',
        dueDate: '2026-12-20',
        estimatedHours: 4,
        assetUrl: '',
        notes: '',
        revisionNote: 'Make logo bigger at end frame',
      },
      {
        id: 't2',
        ownerId: 'ws',
        clientId: 'c1',
        clientName: 'Spice Villa',
        campaignId: '',
        title: 'Story Pack',
        deliverableType: 'Ad Creative' as const,
        status: 'client_review' as const,
        priority: 'medium' as const,
        assignee: 'Neha',
        dueDate: '2026-12-19',
        estimatedHours: 2,
        assetUrl: '',
        notes: '',
      },
    ],
    leadContacts: [],
    followUpReminders: [
      {
        id: 'f1',
        ownerId: 'ws',
        leadId: '',
        clientId: '',
        businessName: 'Cafe Roast',
        contactName: 'Karan',
        phone: '9999999999',
        followUpDate: '2026-12-17',
        followUpTime: '11:00',
        clientRemarks: '',
        nextAction: '',
        priority: 'urgent' as const,
        status: 'upcoming' as const,
        assignedTo: 'Dev',
        createdBy: 'Dev',
        notifyAdmin: true,
      },
    ],
    invoices: [
      {
        id: 'i1',
        ownerId: 'ws',
        invoiceNumber: 'DM-101',
        clientId: 'c1',
        clientName: 'Spice Villa',
        issueDate: '2026-12-01',
        dueDate: '2026-12-10',
        retainerFee: 40000,
        projectFee: 0,
        mediaPassThrough: 0,
        taxRate: 18,
        totalAmount: 47200,
        status: 'overdue' as const,
        lineSummary: ['Monthly Retainer'],
        notes: '',
      },
    ],
  };

  it('includes client replies, revisions, overdue follow-ups, and overdue invoices for Owners', () => {
    const items = buildAppNotifications({
      ...sampleBase,
      isClientViewer: false,
      canSeeFinance: true,
    });
    const kinds = items.map((i) => i.kind);
    assert.ok(kinds.includes('client_chat'));
    assert.ok(kinds.includes('deliverable_revision'));
    assert.ok(kinds.includes('follow_up_due'));
    assert.ok(kinds.includes('invoice_overdue'));
    assert.equal(items[0].severity, 'urgent');
  });

  it('hides finance and internal follow-ups from client viewers and shows approvals & agency chat', () => {
    const items = buildAppNotifications({
      ...sampleBase,
      isClientViewer: true,
      canSeeFinance: false,
    });
    const kinds = items.map((i) => i.kind);
    assert.ok(kinds.includes('client_chat'));
    assert.ok(kinds.includes('deliverable_review'));
    assert.ok(!kinds.includes('invoice_overdue'));
    assert.ok(!kinds.includes('follow_up_due'));
    assert.ok(items.some((i) => i.title.includes('Dev')));
  });
});
