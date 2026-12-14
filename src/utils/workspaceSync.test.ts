import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifySyncError,
  resolveTargetWorkspaceOwnerId,
  shouldOfferLocalMerge,
} from './workspaceSync';
import type { WorkspaceAccess } from '../types/erp';

const SHARED_WORKSPACE: WorkspaceAccess = {
  id: 'owner_abc__team@desimuchads.com',
  ownerId: 'owner_abc',
  memberEmail: 'team@desimuchads.com',
  memberName: 'Rohan',
  role: 'account_manager',
  assignedClientIds: [],
  status: 'active',
  agencyName: 'Desi Muchads',
};

test('resolveTargetWorkspaceOwnerId auto-joins shared team workspace when no workspace was saved yet', () => {
  const result = resolveTargetWorkspaceOwnerId({
    currentUserUid: 'member_123',
    otherWorkspaces: [SHARED_WORKSPACE],
  });

  assert.equal(result.targetOwnerId, 'owner_abc');
  assert.equal(result.matchedMembership?.ownerId, 'owner_abc');
  assert.equal(result.missingInviteWarning, false);
});

test('resolveTargetWorkspaceOwnerId respects explicit switch back to personal workspace', () => {
  const result = resolveTargetWorkspaceOwnerId({
    currentUserUid: 'member_123',
    explicitWorkspaceOwnerId: 'member_123',
    otherWorkspaces: [SHARED_WORKSPACE],
  });

  assert.equal(result.targetOwnerId, 'member_123');
  assert.equal(result.matchedMembership, null);
  assert.equal(result.missingInviteWarning, false);
});

test('resolveTargetWorkspaceOwnerId honors saved workspace choice across mobile & PC reloads', () => {
  const result = resolveTargetWorkspaceOwnerId({
    currentUserUid: 'member_123',
    savedWorkspaceOwnerId: 'owner_abc',
    otherWorkspaces: [SHARED_WORKSPACE],
  });

  assert.equal(result.targetOwnerId, 'owner_abc');
  assert.equal(result.matchedMembership?.memberName, 'Rohan');
});

test('resolveTargetWorkspaceOwnerId warns if invited URL workspace is not authorized', () => {
  const result = resolveTargetWorkspaceOwnerId({
    currentUserUid: 'member_123',
    invitedWorkspaceIdFromUrl: 'unknown_owner',
    otherWorkspaces: [SHARED_WORKSPACE],
  });

  assert.equal(result.targetOwnerId, 'member_123');
  assert.equal(result.missingInviteWarning, true);
});

test('shouldOfferLocalMerge offers upload whenever local records exist on own workspace', () => {
  assert.equal(shouldOfferLocalMerge(3, true), true);
  assert.equal(shouldOfferLocalMerge(0, true), false);
  assert.equal(shouldOfferLocalMerge(3, false), false);
});

test('classifySyncError distinguishes unverified email from role permissions and offline state', () => {
  const unverified = classifySyncError(
    new Error('FirebaseError: Missing or insufficient permissions.'),
    false,
  );
  assert.equal(unverified.kind, 'unverified_email');
  assert.match(unverified.message, /Verify your email/i);

  const verifiedPerm = classifySyncError(
    new Error('FirebaseError: Missing or insufficient permissions.'),
    true,
  );
  assert.equal(verifiedPerm.kind, 'permission_denied');

  const offline = classifySyncError(new Error('Failed to get document because the client is offline.'), true);
  assert.equal(offline.kind, 'offline');
});
