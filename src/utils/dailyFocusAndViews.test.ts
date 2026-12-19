import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNpsWhatsAppInviteUrl,
  buildPersonalizedTemplate,
  computeEodSummary,
  computeMorningFocus,
  formatEodWhatsAppText,
  sanitizeCommsBroadcast,
  sanitizeLeadRoutingRule,
  sanitizeNpsSurvey,
  sanitizeRecruitmentCandidate,
  upsertSavedLeadFilter,
} from './dailyFocusAndViews';

describe('dailyFocusAndViews', () => {
  it('sanitizes all 4 new cloud-synced records within Firestore rule bounds', () => {
    const cand = sanitizeRecruitmentCandidate(
      {
        fullName: 'A'.repeat(200),
        roleTitle: 'Editor',
        department: 'Creative',
        expectedMonthlySalary: -500,
        stage: 'interview',
      },
      'desi_muchads_hq',
    );
    assert.equal(cand.fullName.length, 120);
    assert.equal(cand.expectedMonthlySalary, 0);
    assert.equal(cand.ownerId, 'desi_muchads_hq');
    assert.equal(cand.stage, 'interview');

    const bc = sanitizeCommsBroadcast(
      {
        channel: 'WhatsApp',
        audience: 'Active Clients',
        subject: '',
        body: 'Hi {{name}}',
        recipientCount: 15,
        status: 'sent',
      },
      'desi_muchads_hq',
      'Owner',
    );
    assert.equal(bc.subject, 'WhatsApp Campaign');
    assert.equal(bc.status, 'sent');
    assert.equal(bc.sentBy, 'Owner');

    const nps = sanitizeNpsSurvey({ clientName: 'Glow Spa', score: 99, feedback: 'Great reels' }, 'desi_muchads_hq', 'Rep');
    assert.equal(nps.score, 10);

    const rule = sanitizeLeadRoutingRule(
      { label: 'South Kolkata', matchField: 'area', matchValue: 'ballygunge', assigneeName: 'Riya', active: true },
      'desi_muchads_hq',
    );
    assert.equal(rule.matchField, 'area');
    assert.equal(rule.active, true);
  });

  it('computes Morning Focus buckets accurately for overdue, today, leave, and tickets', () => {
    const focus = computeMorningFocus({
      todayIso: '2026-12-19',
      reminders: [
        { id: 'r1', ownerId: 'w', leadId: '', clientId: '', businessName: 'Old', contactName: '', phone: '', clientRemarks: '', nextAction: 'Call', followUpDate: '2026-12-18', followUpTime: '10:00', priority: 'urgent', status: 'upcoming', assignedTo: '', createdBy: '', notifyAdmin: false },
        { id: 'r2', ownerId: 'w', leadId: '', clientId: '', businessName: 'Today', contactName: '', phone: '', clientRemarks: '', nextAction: 'Call', followUpDate: '2026-12-19', followUpTime: '11:00', priority: 'normal', status: 'upcoming', assignedTo: '', createdBy: '', notifyAdmin: false },
      ],
      tasks: [
        { id: 't1', ownerId: 'w', clientId: 'c1', clientName: 'Glow', campaignId: '', title: 'Edit Reel', deliverableType: 'Video Asset', assignee: 'A', status: 'in_production', dueDate: '2026-12-19', estimatedHours: 2, priority: 'high', revisionNote: '', assetUrl: '', notes: '' },
      ],
      tickets: [
        { id: 'tk1', ownerId: 'w', ticketNumber: 'T-01', clientId: 'c1', clientName: 'Glow', subject: 'Ad issue', category: 'Media Urgent', priority: 'high', stage: 'new', assignee: 'A', dueDate: '2026-12-19', notes: '' },
      ],
      leaveRequests: [
        { id: 'l1', ownerId: 'w', memberId: 'm1', memberName: 'Kabir', leaveType: 'Paid Time Off', startDate: '2026-12-18', endDate: '2026-12-20', days: 3, status: 'approved', notes: '' },
      ],
      attendanceLogs: [
        { id: 'a1', ownerId: 'w', userEmail: 'a@b.com', userName: 'A', date: '2026-12-19', timeIn: '09:30', timeOut: '', totalHours: 0, status: 'clocked_in', notes: '' },
      ],
    });
    assert.equal(focus.overdueReminders.length, 1);
    assert.equal(focus.todayReminders.length, 1);
    assert.equal(focus.dueTasksToday.length, 1);
    assert.equal(focus.openTickets.length, 1);
    assert.deepEqual(focus.onLeaveTodayNames, ['Kabir']);
    assert.equal(focus.clockedInCount, 1);
  });

  it('computes EOD Summary and formats clean WhatsApp share text', () => {
    const eod = computeEodSummary({
      todayIso: '2026-12-19',
      reminders: [
        { id: 'r1', ownerId: 'w', leadId: '', clientId: '', businessName: 'Cafe', contactName: '', phone: '', clientRemarks: '', nextAction: 'Call', followUpDate: '2026-12-19', followUpTime: '10:00', priority: 'normal', status: 'completed', assignedTo: '', createdBy: '', notifyAdmin: false },
      ],
      leadContacts: [],
      tasks: [
        { id: 't1', ownerId: 'w', clientId: 'c1', clientName: 'Cafe', campaignId: '', title: 'Poster', deliverableType: 'Ad Creative', assignee: 'A', status: 'approved', dueDate: '2026-12-19', estimatedHours: 1, priority: 'medium', revisionNote: '', assetUrl: '', notes: '' },
      ],
      invoices: [],
      tickets: [],
      attendanceLogs: [
        { id: 'a1', ownerId: 'w', userEmail: 'a@b.com', userName: 'A', date: '2026-12-19', timeIn: '09:30', timeOut: '18:30', totalHours: 9, status: 'clocked_out', notes: '' },
      ],
    });
    assert.equal(eod.callsCompleted, 1);
    assert.equal(eod.tasksCompleted, 1);
    assert.equal(eod.attendanceLoggedHours, 9);
    const text = formatEodWhatsAppText(eod, 'Desi Muchads', 'INR', 'Deb');
    assert.ok(text.includes('EOD Summary (2026-12-19)'));
    assert.ok(text.includes('Calls: 1 completed'));
  });

  it('upserts saved Lead Sheet filters deduplicating by name and personalizes templates', () => {
    const list1 = upsertSavedLeadFilter([], {
      name: 'Hot Reels',
      search: 'salon',
      statusFilter: 'qualified',
      sourceFilter: 'all',
      generatorFilter: 'all',
      sortByScore: true,
    });
    const list2 = upsertSavedLeadFilter(list1, {
      name: 'hot reels',
      search: 'clinic',
      statusFilter: 'follow_up',
      sourceFilter: 'all',
      generatorFilter: 'all',
      sortByScore: false,
    });
    assert.equal(list2.length, 1);
    assert.equal(list2[0].search, 'clinic');

    assert.equal(buildPersonalizedTemplate('Hi {{name}} from {{agency}}', 'Riya', 'Desi Muchads'), 'Hi Riya from Desi Muchads');
    assert.ok(buildNpsWhatsAppInviteUrl('9876543210', 'Bloom').startsWith('https://wa.me/919876543210?text='));
  });
});
