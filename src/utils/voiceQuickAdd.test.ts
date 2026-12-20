import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseVoiceExpenseTranscript,
  parseVoiceFollowUpTranscript,
  parseVoiceTaskTranscript,
} from './voiceQuickAdd.ts';

describe('voiceQuickAdd parsers', () => {
  it('parses a spoken deliverable task with client, type, priority, due date, and hours', () => {
    const parsed = parseVoiceTaskTranscript(
      'Create urgent Video Asset reels for Roast Club due tomorrow 4 hours',
      '2026-12-20',
      ['Roast Club', 'Atlas Labs'],
    );
    assert.equal(parsed.clientName, 'Roast Club');
    assert.equal(parsed.deliverableType, 'Video Asset');
    assert.equal(parsed.priority, 'urgent');
    assert.equal(parsed.dueDate, '2026-12-21');
    assert.equal(parsed.estimatedHours, '4');
    assert.ok(parsed.title.length > 0);
  });

  it('parses a spoken expense with vendor, category, amount, date, and client', () => {
    const parsed = parseVoiceExpenseTranscript(
      'Figma Pro SaaS 3500 today for Roast Club',
      '2026-12-20',
      ['Roast Club'],
    );
    assert.equal(parsed.vendor, 'Figma Pro SaaS');
    assert.equal(parsed.category, 'MarTech SaaS');
    assert.equal(parsed.amount, '3500');
    assert.equal(parsed.date, '2026-12-20');
    assert.equal(parsed.clientName, 'Roast Club');
  });

  it('parses a spoken follow-up reminder with business, contact, phone, and date', () => {
    const parsed = parseVoiceFollowUpTranscript(
      'Follow up Roast Club, contact Riya Kapoor, phone 98765 43210, tomorrow regarding Reels deck',
      '2026-12-20',
    );
    assert.equal(parsed.businessName, 'Roast Club');
    assert.equal(parsed.contactName, 'Riya Kapoor');
    assert.equal(parsed.phone, '9876543210');
    assert.equal(parsed.followUpDate, '2026-12-21');
  });
});
