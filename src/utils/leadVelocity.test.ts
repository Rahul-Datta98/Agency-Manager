import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignUnassignedLeadsBalanced,
  buildWhatsappMessageUrl,
  countUnassignedLeads,
  mergeAiScoreIntoLeadUpdate,
} from './leadVelocity';
import type { LeadContact } from '../types/erp';

function makeLead(overrides: Partial<LeadContact>): LeadContact {
  return {
    id: 'l_1',
    ownerId: 'u1',
    businessName: 'Brand',
    contactPerson: 'Owner',
    phone: '9876543210',
    email: '',
    area: 'Mumbai',
    category: 'Cafe',
    source: 'Cold Call',
    generatedBy: '',
    status: 'new',
    followUpDate: '',
    estimatedValue: 25000,
    website: '',
    notes: '',
    ...overrides,
  };
}

test('assignUnassignedLeadsBalanced balances active leads across reps without overwriting assigned leads', () => {
  const leads: LeadContact[] = [
    makeLead({ id: 'l1', generatedBy: 'Aarav', status: 'new' }),
    makeLead({ id: 'l2', generatedBy: 'Aarav', status: 'follow_up' }),
    makeLead({ id: 'l3', generatedBy: '', status: 'new' }),
    makeLead({ id: 'l4', generatedBy: '', status: 'qualified' }),
    makeLead({ id: 'l5', generatedBy: '', status: 'converted' }),
  ];

  assert.equal(countUnassignedLeads(leads), 2);
  const res = assignUnassignedLeadsBalanced(leads, ['Aarav', 'Neha']);
  assert.equal(res.updates.length, 2);
  // Neha had 0 while Aarav had 2, so both unassigned active leads go to Neha to balance load
  assert.equal(res.updates[0].assignedTo, 'Neha');
  assert.equal(res.updates[1].assignedTo, 'Neha');
  assert.equal(res.countsByRep.Neha, 2);
});

test('buildWhatsappMessageUrl normalizes Indian 10-digit numbers and encodes message', () => {
  const url = buildWhatsappMessageUrl('98765-43210', 'Hi! Quick Reels audit idea.');
  assert.equal(
    url,
    'https://wa.me/919876543210?text=Hi!%20Quick%20Reels%20audit%20idea.',
  );
  assert.equal(buildWhatsappMessageUrl('123', 'short'), null);
});

test('mergeAiScoreIntoLeadUpdate prefixes AI badge cleanly without duplicating prior tags', () => {
  const lead = makeLead({
    notes: '[AI WARM 55/100] Old note\nOwner met last Tuesday',
    pitchAngle: 'Old pitch',
  });
  const updated = mergeAiScoreIntoLeadUpdate(lead, {
    leadId: 'l_1',
    score: 91,
    tier: 'hot',
    urgencyReason: 'Expanding second location this quarter.',
    recommendedPitch: 'Launch local footfall Meta Ads + 12 Reels pack.',
  });
  assert.equal(updated.pitchAngle, 'Launch local footfall Meta Ads + 12 Reels pack.');
  assert.equal(updated.notes.includes('[AI HOT 91/100]'), true);
  assert.equal(updated.notes.includes('[AI WARM 55/100]'), false);
  assert.equal(updated.notes.includes('Owner met last Tuesday'), true);
});
