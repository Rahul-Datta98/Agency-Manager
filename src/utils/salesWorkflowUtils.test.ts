import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FollowUpReminder, LeadContact } from '../types/erp';
import {
  buildCallOutcomeLeadPatch,
  buildDailySalesTargetsSummary,
  buildLeadConversionBundle,
  buildMergedLeadPatch,
  buildTemplatedWhatsAppUrl,
  CALL_OUTCOME_OPTIONS,
  computeNextCallSchedule,
  findDuplicateLeadGroups,
  WHATSAPP_FOLLOW_UP_TEMPLATES,
} from './salesWorkflowUtils';

describe('salesWorkflowUtils', () => {
  it('exposes 5 WhatsApp templates and builds encoded wa.me URLs', () => {
    assert.equal(WHATSAPP_FOLLOW_UP_TEMPLATES.length, 5);
    const url = buildTemplatedWhatsAppUrl('+91 98765-43210', 'visit_confirm', {
      contactName: 'Rohan',
      businessName: 'Spice Villa',
      agencyName: 'Desi Muchads',
      senderName: 'Dev',
      nextDate: '2026-12-20',
      nextTime: '11:30 AM',
    });
    assert.ok(url);
    assert.ok(url.startsWith('https://wa.me/919876543210?text='));
    const decoded = decodeURIComponent(url.split('?text=')[1]);
    assert.match(decoded, /Rohan/);
    assert.match(decoded, /Spice Villa/);
    assert.match(decoded, /2026-12-20/);
    assert.equal(
      buildTemplatedWhatsAppUrl('', 'intro_pitch', {
        contactName: 'A',
        businessName: 'B',
        agencyName: 'Desi Muchads',
        senderName: 'Dev',
      }),
      null,
    );
  });

  it('computes next call schedule dates cleanly across days', () => {
    const base = new Date(2026, 11, 18, 10, 0, 0);
    assert.deepEqual(computeNextCallSchedule(1, '11:00', base), {
      followUpDate: '2026-12-19',
      followUpTime: '11:00',
    });
    assert.deepEqual(computeNextCallSchedule(3, 'invalid', base), {
      followUpDate: '2026-12-21',
      followUpTime: '11:00',
    });
    assert.deepEqual(computeNextCallSchedule(7, '16:30', base), {
      followUpDate: '2026-12-25',
      followUpTime: '16:30',
    });
  });

  it('builds a full Client + Won Deal + 3 kickoff tasks bundle from a qualified lead', () => {
    const lead: LeadContact = {
      id: 'ld_1',
      ownerId: 'desi_muchads_hq',
      businessName: 'Chai Express',
      contactPerson: 'Meera',
      phone: '9876500000',
      email: 'meera@chaiexpress.in',
      area: 'Bandra',
      category: 'Cafe & QSR',
      source: 'Referral / Partner',
      generatedBy: 'Amit',
      status: 'qualified',
      followUpDate: '2026-12-18',
      estimatedValue: 45000,
      website: 'https://chaiexpress.in',
      companyAbout: 'Growing QSR chain',
      pitchAngle: 'Reels + Meta local ads',
      notes: 'Ready for Q1 kickoff',
    };
    const bundle = buildLeadConversionBundle({
      lead,
      ownerId: 'desi_muchads_hq',
      actorName: 'Dev',
      today: new Date(2026, 11, 18, 9, 0, 0),
    });
    assert.equal(bundle.client.name, 'Chai Express');
    assert.equal(bundle.client.monthlyRetainer, 45000);
    assert.equal(bundle.client.status, 'onboarding');
    assert.equal(bundle.deal.stage, 'won');
    assert.equal(bundle.deal.probability, 100);
    assert.equal(bundle.tasks.length, 3);
    assert.ok(bundle.tasks.every((t) => t.clientId === bundle.client.id));
  });

  it('ranks daily call and visit target leaderboard accurately', () => {
    const reminders: FollowUpReminder[] = [
      {
        id: 'r1',
        ownerId: 'ws',
        leadId: '',
        clientId: '',
        businessName: 'A',
        contactName: '',
        phone: '',
        followUpDate: '2026-12-18',
        followUpTime: '10:00',
        clientRemarks: '',
        nextAction: '',
        priority: 'normal',
        status: 'completed',
        visitStatus: 'visited_client',
        visitUpdatedAt: '2026-12-18T10:30:00.000Z',
        assignedTo: 'Priya',
        createdBy: 'Priya',
        notifyAdmin: true,
      },
      {
        id: 'r2',
        ownerId: 'ws',
        leadId: '',
        clientId: '',
        businessName: 'B',
        contactName: '',
        phone: '',
        followUpDate: '2026-12-18',
        followUpTime: '11:00',
        clientRemarks: '',
        nextAction: '',
        priority: 'normal',
        status: 'completed',
        visitStatus: 'on_visit',
        assignedTo: 'Kabir',
        createdBy: 'Kabir',
        notifyAdmin: false,
      },
    ];
    const rows = buildDailySalesTargetsSummary({
      reminders,
      leadContacts: [],
      todayIso: '2026-12-18',
      callTarget: 10,
      visitTarget: 2,
    });
    assert.equal(rows[0].repName, 'Priya');
    assert.equal(rows[0].callsToday, 1);
    assert.equal(rows[0].visitsCompleted, 1);
    assert.equal(rows[0].visitPct, 50);
    assert.equal(rows[1].repName, 'Kabir');
    assert.equal(rows[1].visitsActive, 1);
  });

  it('logs call outcomes with status updates, next follow-up date, and timestamped notes', () => {
    assert.equal(CALL_OUTCOME_OPTIONS.length, 5);
    const baseLead: LeadContact = {
      id: 'l1',
      ownerId: 'ws',
      businessName: 'Bistro Nine',
      contactPerson: 'Sam',
      phone: '9876543210',
      email: 'sam@bistronine.in',
      area: 'Indiranagar',
      category: 'Restaurant',
      source: 'Cold Call',
      generatedBy: 'Amit',
      status: 'new',
      followUpDate: '',
      estimatedValue: 30000,
      website: '',
      companyAbout: '',
      pitchAngle: '',
      notes: 'Initial scrape',
    };
    const patch = buildCallOutcomeLeadPatch(
      baseLead,
      'interested',
      'Priya',
      new Date(2026, 11, 18, 9, 0, 0),
    );
    assert.equal(patch.status, 'qualified');
    assert.equal(patch.followUpDate, '2026-12-19');
    assert.match(patch.notes ?? '', /2026-12-18 · Priya/);
    assert.match(patch.notes ?? '', /Initial scrape/);

    const wrong = buildCallOutcomeLeadPatch(baseLead, 'wrong_number', 'Priya', new Date(2026, 11, 18));
    assert.equal(wrong.status, 'not_interested');
    assert.equal(wrong.followUpDate, '');
  });

  it('detects duplicate leads across phone/email/business and merges keeping richest data', () => {
    const a: LeadContact = {
      id: 'ld_a',
      ownerId: 'ws',
      businessName: 'Bistro Nine',
      contactPerson: '',
      phone: '+91 98765-43210',
      email: '',
      area: 'Indiranagar',
      category: 'Cafe',
      source: 'Cold Call',
      generatedBy: 'Amit',
      status: 'new',
      followUpDate: '',
      estimatedValue: 20000,
      website: '',
      companyAbout: '',
      pitchAngle: '',
      notes: 'First note',
    };
    const b: LeadContact = {
      ...a,
      id: 'ld_b',
      contactPerson: 'Rohan',
      phone: '9876543210',
      email: 'rohan@bistronine.in',
      status: 'qualified',
      estimatedValue: 45000,
      notes: 'Interested in reels',
    };
    const c: LeadContact = {
      ...a,
      id: 'ld_c',
      businessName: 'Unique Studio',
      phone: '9123456789',
    };

    const groups = findDuplicateLeadGroups([a, b, c]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].reason, 'phone');
    assert.equal(groups[0].leads.length, 2);

    const merged = buildMergedLeadPatch(a, b);
    assert.equal(merged.contactPerson, 'Rohan');
    assert.equal(merged.email, 'rohan@bistronine.in');
    assert.equal(merged.status, 'qualified');
    assert.equal(merged.estimatedValue, 45000);
    assert.match(merged.notes ?? '', /First note/);
    assert.match(merged.notes ?? '', /Interested in reels/);
  });
});
