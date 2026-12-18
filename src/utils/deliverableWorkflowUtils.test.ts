import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DeliverableTask } from '../types/erp';
import {
  computeTeamWorkload,
  getChecklistProgress,
  isDeliverableOverdue,
  parseChecklistLogs,
  REEL_PIPELINE_STAGES,
  serializeChecklistLogs,
} from './deliverableWorkflowUtils';

const makeTask = (overrides: Partial<DeliverableTask>): DeliverableTask => ({
  id: 't1',
  ownerId: 'ws',
  clientId: 'c1',
  clientName: 'Client A',
  campaignId: '',
  title: 'Reel Shoot',
  deliverableType: 'Video Asset',
  status: 'in_production',
  priority: 'medium',
  assignee: 'Aarav',
  dueDate: '2026-12-20',
  estimatedHours: 6,
  assetUrl: '',
  notes: '',
  ...overrides,
});

describe('deliverableWorkflowUtils', () => {
  it('defines 5 reel pipeline stages in order', () => {
    assert.deepEqual(
      REEL_PIPELINE_STAGES.map((s) => s.status),
      ['briefing', 'in_production', 'client_review', 'approved', 'live'],
    );
  });

  it('serializes, parses, and summarizes checklist progress cleanly', () => {
    const serialized = serializeChecklistLogs([
      { id: '1', label: 'Write hook | A/B', done: true },
      { id: '2', label: 'Shoot vertical take', done: false },
      { id: '3', label: 'Color grade', done: true },
    ]);
    const parsed = parseChecklistLogs(serialized);
    assert.equal(parsed.length, 3);
    assert.equal(parsed[0].done, true);
    assert.equal(parsed[0].label, 'Write hook / A/B');
    assert.equal(parsed[1].done, false);

    assert.deepEqual(getChecklistProgress(serialized), { done: 2, total: 3, pct: 67 });
    assert.deepEqual(getChecklistProgress([]), { done: 0, total: 0, pct: 0 });
  });

  it('detects overdue deliverables only while unapproved/unposted', () => {
    assert.equal(isDeliverableOverdue(makeTask({ dueDate: '2026-12-10', status: 'in_production' }), '2026-12-18'), true);
    assert.equal(isDeliverableOverdue(makeTask({ dueDate: '2026-12-10', status: 'approved' }), '2026-12-18'), false);
    assert.equal(isDeliverableOverdue(makeTask({ dueDate: '2026-12-10', status: 'live' }), '2026-12-18'), false);
    assert.equal(isDeliverableOverdue(makeTask({ dueDate: '2026-12-18', status: 'briefing' }), '2026-12-18'), false);
  });

  it('computes team workload levels and sorts heaviest first', () => {
    const rows = computeTeamWorkload(
      [
        makeTask({ id: '1', assignee: 'Aarav', dueDate: '2026-12-10', estimatedHours: 10 }),
        makeTask({ id: '2', assignee: 'Aarav', dueDate: '2026-12-12', estimatedHours: 10, status: 'client_review' }),
        makeTask({ id: '3', assignee: 'Aarav', dueDate: '2026-12-22', estimatedHours: 8, status: 'approved' }),
        makeTask({ id: '4', assignee: 'Neha', dueDate: '2026-12-25', estimatedHours: 4 }),
      ],
      '2026-12-18',
    );
    assert.equal(rows[0].assignee, 'Aarav');
    assert.equal(rows[0].activeCount, 2);
    assert.equal(rows[0].reviewCount, 1);
    assert.equal(rows[0].overdueCount, 2);
    assert.equal(rows[0].completedCount, 1);
    assert.equal(rows[0].estimatedHours, 20);
    assert.equal(rows[0].loadLevel, 'heavy');
    assert.equal(rows[1].assignee, 'Neha');
    assert.equal(rows[1].loadLevel, 'light');
  });
});
