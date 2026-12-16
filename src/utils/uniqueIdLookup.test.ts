import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDataset } from '../data/demoSeed';
import {
  deriveFallbackUniqueCode,
  findOwnerDossierByQuery,
  generateUniqueRecordCode,
  getEffectiveUniqueCode,
} from './uniqueIdLookup';

describe('Unique ID generation and Owner Dossier Lookup', () => {
  it('generates deterministic fallback codes for legacy records without uniqueCode', () => {
    const codeA = deriveFallbackUniqueCode('CL', 'cli_legacy_101');
    const codeB = deriveFallbackUniqueCode('CL', 'cli_legacy_101');
    const dealCode = deriveFallbackUniqueCode('PL', 'deal_legacy_202');

    assert.equal(codeA, codeB);
    assert.match(codeA, /^DM-CL-\d{4}$/);
    assert.match(dealCode, /^DM-PL-\d{4}$/);
    assert.equal(
      getEffectiveUniqueCode('CL', { id: 'cli_1', uniqueCode: 'dm-cl-8842' }),
      'DM-CL-8842',
    );
  });

  it('avoids collisions when generating fresh unique IDs', () => {
    const existing = new Set<string>(['DM-CL-1000', 'DM-CL-1001']);
    const generated = generateUniqueRecordCode('CL', existing);
    assert.match(generated, /^DM-CL-\d{4,5}$/);
    assert.ok(!existing.has(generated));
  });

  it('resolves complete Owner dossier with linked quotes, invoices, campaigns, tasks, reminders, and hours', () => {
    const dataset = createEmptyDataset('test_ws');
    dataset.clients = [
      {
        id: 'cli_1',
        ownerId: 'test_ws',
        uniqueCode: 'DM-CL-4512',
        name: 'Bombay Roasters',
        industry: 'F&B',
        monthlyRetainer: 75000,
        retainerHours: 40,
        billingCycle: 'monthly',
        status: 'active',
        health: 'healthy',
        accountManager: 'Rohan',
        contactName: 'Neha Verma',
        contactEmail: 'neha@bombayroasters.in',
        contactPhone: '+91 98200 11223',
        renewalDate: '2027-01-15',
        notes: 'Specialty coffee brand with 5 cafes.',
      },
    ];
    dataset.deals = [
      {
        id: 'deal_1',
        ownerId: 'test_ws',
        uniqueCode: 'DM-PL-7721',
        title: 'Q1 Performance + Reels Retainer',
        companyName: 'Bombay Roasters',
        contactName: 'Neha Verma',
        contactEmail: 'neha@bombayroasters.in',
        stage: 'won',
        value: 75000,
        probability: 100,
        expectedCloseDate: '2026-12-20',
        serviceLines: ['Creative Studio', 'Paid Social'],
        notes: 'Won Q1 retainer',
      },
    ];
    dataset.invoices = [
      {
        id: 'inv_1',
        ownerId: 'test_ws',
        invoiceNumber: 'INV-1001',
        clientId: 'cli_1',
        clientName: 'Bombay Roasters',
        issueDate: '2026-12-01',
        dueDate: '2026-12-10',
        retainerFee: 75000,
        projectFee: 0,
        mediaPassThrough: 0,
        taxRate: 18,
        totalAmount: 88500,
        status: 'paid',
        lineSummary: ['Monthly Retainer'],
        notes: '',
      },
    ];
    dataset.tasks = [
      {
        id: 'task_1',
        ownerId: 'test_ws',
        clientId: 'cli_1',
        clientName: 'Bombay Roasters',
        campaignId: '',
        title: 'Launch Monsoon Brew Reels',
        deliverableType: 'Video Asset',
        assignee: 'Ananya',
        status: 'in_production',
        dueDate: '2026-12-22',
        priority: 'high',
        estimatedHours: 8,
        assetUrl: '',
        notes: '',
      },
    ];
    dataset.timeEntries = [
      {
        id: 'te_1',
        ownerId: 'test_ws',
        clientId: 'cli_1',
        clientName: 'Bombay Roasters',
        memberId: 'mem_1',
        memberName: 'Ananya',
        taskTitle: 'Editing Reels',
        hours: 6.5,
        billable: true,
        hourlyRate: 2500,
        costRate: 900,
        date: '2026-12-15',
        notes: '',
      },
    ];
    dataset.followUpReminders = [
      {
        id: 'rem_1',
        ownerId: 'test_ws',
        leadId: '',
        clientId: 'cli_1',
        businessName: 'Bombay Roasters',
        contactName: 'Neha Verma',
        phone: '+91 98200 11223',
        followUpDate: '2026-12-18',
        followUpTime: '11:30',
        clientRemarks: 'Reviewing Q1 budget on Friday morning.',
        nextAction: 'Send final media plan',
        assignedTo: 'Rohan',
        createdBy: 'Owner',
        priority: 'urgent',
        status: 'upcoming',
        notifyAdmin: true,
      },
    ];

    const byClientCode = findOwnerDossierByQuery('DM-CL-4512', dataset);
    assert.equal(byClientCode.length, 1);
    assert.equal(byClientCode[0].primaryCode, 'DM-CL-4512');
    assert.equal(byClientCode[0].client?.name, 'Bombay Roasters');
    assert.equal(byClientCode[0].deals.length, 1);
    assert.equal(byClientCode[0].invoices.length, 1);
    assert.equal(byClientCode[0].tasks.length, 1);
    assert.equal(byClientCode[0].reminders.length, 1);
    assert.equal(byClientCode[0].totalCollected, 88500);
    assert.equal(byClientCode[0].totalLoggedHours, 6.5);

    const byDealCode = findOwnerDossierByQuery('dm-pl-7721', dataset);
    assert.equal(byDealCode.length, 1);
    assert.equal(byDealCode[0].primaryCode, 'DM-PL-7721');
    assert.equal(byDealCode[0].client?.id, 'cli_1');
  });
});
