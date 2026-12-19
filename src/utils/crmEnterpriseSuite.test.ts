import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMergedLeadRecord,
  buildPlanReminders,
  classifyChatterEntry,
  computeDealActivityBadges,
  computeFunnelReport,
  computeLostReasonBreakdown,
  computeSalesGamification,
  DEFAULT_ASSIGNMENT_RULES,
  encodeLostReasonNote,
  encodeQuoteESignNote,
  encodeUtmTagNote,
  enrichLeadFromDomainOrEmail,
  findLeadDuplicateClusters,
  parseInboundEmailToLead,
  parseLostReasonFromNote,
  parseQuoteESignFromNote,
  parseUtmFromNote,
  parseUtmFromUrlOrText,
  predictDealProbability,
  suggestLeadAssignee,
} from './crmEnterpriseSuite';
import type { ChatterLog, Deal, FollowUpReminder, LeadContact, LeaveRequest, TeamMember } from '../types/erp';

const TODAY = '2026-12-19';

const sampleDeal: Deal = {
  id: 'd1',
  ownerId: 'ws',
  title: 'Reels Retainer',
  companyName: 'Chai Craft Cafe',
  contactName: 'Ritu Verma',
  contactEmail: 'ritu@chaicraft.in',
  stage: 'proposal',
  value: 45000,
  probability: 55,
  expectedCloseDate: '2026-12-28',
  serviceLines: ['Paid Social', 'Creative Studio'],
  notes: '',
};

const baseLead: LeadContact = {
  id: 'l1',
  ownerId: 'ws',
  businessName: 'Chai Craft Cafe',
  contactPerson: 'Ritu Verma',
  phone: '+91 98765 43210',
  email: 'ritu@chaicraft.in',
  area: 'Salt Lake',
  category: 'Cafe',
  source: 'Instagram / DM',
  generatedBy: 'Aarav',
  status: 'new',
  followUpDate: '',
  estimatedValue: 40000,
  website: '',
  notes: '',
};

describe('crmEnterpriseSuite', () => {
  it('encodes and parses structured lost reasons and builds breakdown', () => {
    const encoded = encodeLostReasonNote('Client liked deck', 'Lost to competitor', 'AgencyX', 'Will revisit Q2');
    const parsed = parseLostReasonFromNote(encoded);
    assert.equal(parsed?.reason, 'Lost to competitor');
    assert.equal(parsed?.competitor, 'AgencyX');
    assert.ok(parsed?.detail.includes('Will revisit Q2'));

    const breakdown = computeLostReasonBreakdown([
      { ...sampleDeal, id: 'l1', stage: 'lost', value: 30000, notes: encoded },
      { ...sampleDeal, id: 'l2', stage: 'lost', value: 50000, notes: encodeLostReasonNote('', 'Too expensive / Budget gap') },
    ]);
    assert.equal(breakdown.length, 2);
    assert.equal(breakdown[0].pct, 50);
  });

  it('computes activity badges, multi-step plan reminders, and AI probability', () => {
    const reminders: FollowUpReminder[] = [
      {
        id: 'r1',
        ownerId: 'ws',
        leadId: 'd1',
        clientId: '',
        businessName: 'Chai Craft Cafe',
        contactName: 'Ritu',
        phone: '',
        followUpDate: '2026-12-17',
        followUpTime: '11:00',
        clientRemarks: '',
        nextAction: 'Follow up quote',
        priority: 'urgent',
        status: 'upcoming',
        assignedTo: 'Aarav',
        createdBy: 'Aarav',
        notifyAdmin: true,
        callUpdates: [
          {
            id: 'c1',
            calledAt: '2026-12-16T10:00:00Z',
            loggedBy: 'Aarav',
            outcome: 'interested',
            spokenLanguage: 'hinglish',
            summaryText: 'Liked the 12 reels plan',
          },
        ],
      },
      {
        id: 'r2',
        ownerId: 'ws',
        leadId: 'd1',
        clientId: '',
        businessName: 'Chai Craft Cafe',
        contactName: 'Ritu',
        phone: '',
        followUpDate: TODAY,
        followUpTime: '15:00',
        clientRemarks: '',
        nextAction: 'Send revised pricing',
        priority: 'normal',
        status: 'upcoming',
        assignedTo: 'Aarav',
        createdBy: 'Aarav',
        notifyAdmin: false,
      },
    ];
    const badges = computeDealActivityBadges(sampleDeal, reminders, [], TODAY);
    assert.equal(badges.overdueCount, 1);
    assert.equal(badges.todayCount, 1);
    assert.equal(badges.totalOpen, 2);

    const plan = buildPlanReminders('proposal_followup', sampleDeal, 'ws', 'Aarav', 'Owner', TODAY);
    assert.equal(plan.length, 3);
    assert.equal(plan[0].followUpDate, '2026-12-20');

    const prob = predictDealProbability(sampleDeal, reminders, [], TODAY);
    assert.ok(prob.probability >= 5 && prob.probability <= 95);
    assert.ok(prob.reasons.length >= 2);
  });

  it('enriches corporate domains, detects duplicates, and merges without dropping notes', () => {
    const info = enrichLeadFromDomainOrEmail('founder@chaicraft.in', 'Chai Craft Cafe');
    assert.equal(info.isCorporate, true);
    assert.equal(info.industryGuess, 'Food & Hospitality');
    assert.ok(info.website.includes('chaicraft.in'));

    const gmail = enrichLeadFromDomainOrEmail('owner@gmail.com', 'Glow Dental Clinic');
    assert.equal(gmail.isCorporate, false);
    assert.equal(gmail.industryGuess, 'Healthcare & Clinics');

    const dup: LeadContact = {
      ...baseLead,
      id: 'l2',
      businessName: 'Chai Craft',
      phone: '9876543210',
      email: 'alt@chaicraft.in',
      estimatedValue: 60000,
      notes: 'Asked for Diwali offer',
    };
    const clusters = findLeadDuplicateClusters([baseLead, dup]);
    assert.equal(clusters.length, 1);
    assert.equal(clusters[0].reason, 'Same Phone');

    const merged = buildMergedLeadRecord(
      { ...baseLead, notes: 'Original note' },
      dup,
      { estimatedValue: 'secondary' },
    );
    assert.equal(merged.estimatedValue, 60000);
    assert.ok(merged.notes.includes('Original note'));
    assert.ok(merged.notes.includes('Asked for Diwali offer'));
  });

  it('routes leads via rules while skipping reps on approved leave', () => {
    const members: TeamMember[] = [
      { id: 'm1', ownerId: 'ws', name: 'Riya', role: 'Sales', department: 'Account Mgmt', weeklyCapacityHours: 40, hourlyCostRate: 300, billableRate: 900, targetUtilization: 80, status: 'active' },
      { id: 'm2', ownerId: 'ws', name: 'Kabir', role: 'Sales', department: 'Account Mgmt', weeklyCapacityHours: 40, hourlyCostRate: 300, billableRate: 900, targetUtilization: 80, status: 'active' },
    ];
    const leave: LeaveRequest[] = [
      { id: 'lv1', ownerId: 'ws', memberId: 'm1', memberName: 'Riya', leaveType: 'Paid Time Off', startDate: '2026-12-18', endDate: '2026-12-20', days: 3, status: 'approved', notes: '' },
    ];
    const rules = [
      ...DEFAULT_ASSIGNMENT_RULES.map((r) =>
        r.id === 'rule_food' ? { ...r, assigneeName: 'Riya' } : r,
      ),
    ];
    const routed = suggestLeadAssignee(baseLead, rules, members, leave, TODAY);
    assert.equal(routed.assignee, 'Kabir');
  });

  it('parses UTM links, inbound alias emails, E-Sign tags, chatter kinds, funnel, and gamification', () => {
    const utm = parseUtmFromUrlOrText('https://desimuchads.com?utm_source=instagram&utm_medium=paid_social&utm_campaign=winter_reels');
    assert.equal(utm?.source, 'instagram');
    const utmNote = encodeUtmTagNote('Good lead', utm!);
    assert.equal(parseUtmFromNote(utmNote)?.campaign, 'winter_reels');

    const inbound = parseInboundEmailToLead(
      'From: Neha Kapoor <neha@bloomsalon.in>\nTo: sales@desimuchads.com\nSubject: Inquiry for Reels & Ads\nCall me on 9876501234. Ref https://x.in?utm_source=meta&utm_medium=cpc&utm_campaign=salon',
    );
    assert.equal(inbound.email, 'neha@bloomsalon.in');
    assert.equal(inbound.phone, '9876501234');
    assert.equal(inbound.utm?.source, 'meta');

    const signed = encodeQuoteESignNote('Valid 15 days', {
      signerName: 'Neha Kapoor',
      signedAtIso: '2026-12-19T10:00:00Z',
      reference: 'ESIGN-991',
    });
    assert.equal(parseQuoteESignFromNote(signed)?.reference, 'ESIGN-991');

    const log: ChatterLog = {
      id: 'cl1',
      ownerId: 'ws',
      channel: 'record-note',
      recordType: 'deal',
      recordId: 'd1',
      recordTitle: 'Reels Retainer',
      author: 'Aarav',
      message: '[VOIP] Connected for 4m, client requested revised deck',
      logType: 'note',
      activityDueDate: '',
      done: false,
    };
    assert.equal(classifyChatterEntry(log), 'call');

    const funnel = computeFunnelReport([{ ...baseLead, notes: utmNote }], [sampleDeal], [], TODAY);
    assert.equal(funnel.unattendedLeads.length, 1);
    assert.equal(funnel.utmStats.length, 1);

    const board = computeSalesGamification([{ ...baseLead, status: 'converted' }], [], [], 20);
    assert.equal(board[0].name, 'Aarav');
    assert.ok(board[0].badges.includes('Closer'));
  });
});
