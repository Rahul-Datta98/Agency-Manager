import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifySyncError,
  DESI_MUCHADS_SHARED_WORKSPACE_ID,
  resolveTargetWorkspaceOwnerId,
  shouldOfferLocalMerge,
} from './workspaceSync';
import type { WorkspaceAccess } from '../types/erp';

const HQ_MEMBERSHIP: WorkspaceAccess = {
  id: 'desi_muchads_hq__team@desimuchads.com',
  ownerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
  memberEmail: 'team@desimuchads.com',
  memberName: 'Rohan',
  role: 'account_manager',
  assignedClientIds: [],
  status: 'active',
  agencyName: 'Desi Muchads',
};

const EXTERNAL_WORKSPACE: WorkspaceAccess = {
  id: 'owner_xyz__team@desimuchads.com',
  ownerId: 'owner_xyz',
  memberEmail: 'team@desimuchads.com',
  memberName: 'Rohan',
  role: 'creative_media',
  assignedClientIds: [],
  status: 'active',
  agencyName: 'Partner Studio',
};

test('resolveTargetWorkspaceOwnerId defaults any Google or Email account to shared desi_muchads_hq workspace', () => {
  const result = resolveTargetWorkspaceOwnerId({
    currentUserUid: 'mobile_user_123',
    memberships: [],
  });

  assert.equal(result.targetOwnerId, DESI_MUCHADS_SHARED_WORKSPACE_ID);
  assert.equal(result.matchedMembership, null);
  assert.equal(result.missingInviteWarning, false);
});

test('resolveTargetWorkspaceOwnerId applies Admin RBAC membership when present for desi_muchads_hq', () => {
  const result = resolveTargetWorkspaceOwnerId({
    currentUserUid: 'member_123',
    memberships: [HQ_MEMBERSHIP],
  });

  assert.equal(result.targetOwnerId, DESI_MUCHADS_SHARED_WORKSPACE_ID);
  assert.equal(result.matchedMembership?.role, 'account_manager');
  assert.equal(result.missingInviteWarning, false);
});

test('resolveTargetWorkspaceOwnerId respects explicit switch to personal or invited workspace', () => {
  const personal = resolveTargetWorkspaceOwnerId({
    currentUserUid: 'member_123',
    explicitWorkspaceOwnerId: 'member_123',
    memberships: [HQ_MEMBERSHIP, EXTERNAL_WORKSPACE],
  });
  assert.equal(personal.targetOwnerId, 'member_123');
  assert.equal(personal.matchedMembership, null);

  const external = resolveTargetWorkspaceOwnerId({
    currentUserUid: 'member_123',
    explicitWorkspaceOwnerId: 'owner_xyz',
    memberships: [HQ_MEMBERSHIP, EXTERNAL_WORKSPACE],
  });
  assert.equal(external.targetOwnerId, 'owner_xyz');
  assert.equal(external.matchedMembership?.role, 'creative_media');
});

test('resolveTargetWorkspaceOwnerId falls back to shared HQ with warning when invite URL is unauthorized', () => {
  const result = resolveTargetWorkspaceOwnerId({
    currentUserUid: 'member_123',
    invitedWorkspaceIdFromUrl: 'unknown_owner',
    memberships: [HQ_MEMBERSHIP],
  });

  assert.equal(result.targetOwnerId, DESI_MUCHADS_SHARED_WORKSPACE_ID);
  assert.equal(result.missingInviteWarning, true);
});

test('shouldOfferLocalMerge offers upload into shared HQ whenever local records exist and user can edit', () => {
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

  const offline = classifySyncError(
    new Error('Failed to get document because the client is offline.'),
    true,
  );
  assert.equal(offline.kind, 'offline');
});
