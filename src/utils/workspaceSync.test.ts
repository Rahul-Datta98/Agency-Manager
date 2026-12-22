import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTeamInviteMessage,
  buildWhatsAppInviteUrl,
  classifySyncError,
  DESI_MUCHADS_SHARED_WORKSPACE_ID,
  detectAccessPermissionChange,
  PRIMARY_ADMIN_EMAIL,
  resolveEffectiveWorkspacePermissions,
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
  allowedSections: ['home', 'crm', 'calendar', 'deliverables'],
  status: 'active',
  agencyName: 'Desi Muchads',
};

const REVOKED_HQ_MEMBERSHIP: WorkspaceAccess = {
  ...HQ_MEMBERSHIP,
  status: 'revoked',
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

test('resolveTargetWorkspaceOwnerId applies Admin RBAC membership (including revoked) for desi_muchads_hq', () => {
  const activeRes = resolveTargetWorkspaceOwnerId({
    currentUserUid: 'member_123',
    memberships: [HQ_MEMBERSHIP],
  });
  assert.equal(activeRes.targetOwnerId, DESI_MUCHADS_SHARED_WORKSPACE_ID);
  assert.equal(activeRes.matchedMembership?.role, 'account_manager');

  const revokedRes = resolveTargetWorkspaceOwnerId({
    currentUserUid: 'member_123',
    memberships: [REVOKED_HQ_MEMBERSHIP],
  });
  assert.equal(revokedRes.targetOwnerId, DESI_MUCHADS_SHARED_WORKSPACE_ID);
  assert.equal(revokedRes.matchedMembership?.status, 'revoked');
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

test('resolveTargetWorkspaceOwnerId auto-selects invited personal/secondary workspace when no HQ membership exists', () => {
  const coOwnerPersonalInvite: WorkspaceAccess = {
    id: 'primary_owner_uid_99__coowner@desimuchads.com',
    ownerId: 'primary_owner_uid_99',
    memberEmail: 'coowner@desimuchads.com',
    memberName: 'Co-Owner',
    role: 'owner',
    assignedClientIds: [],
    status: 'invited',
    agencyName: 'Desi Muchads',
  };

  const result = resolveTargetWorkspaceOwnerId({
    currentUserUid: 'coowner_uid_123',
    memberships: [coOwnerPersonalInvite],
  });

  assert.equal(result.targetOwnerId, 'primary_owner_uid_99');
  assert.equal(result.matchedMembership?.role, 'owner');
  assert.equal(result.matchedMembership?.status, 'invited');

  const perms = resolveEffectiveWorkspacePermissions({
    isFirebaseSignedIn: true,
    userUid: 'coowner_uid_123',
    userEmail: 'coowner@desimuchads.com',
    activeWorkspaceOwnerId: result.targetOwnerId,
    activeMembership: result.matchedMembership,
    unlockedAdminMode: false,
    hasAdminSession: false,
  });
  assert.equal(perms.isAccessPending, false);
  assert.equal(perms.isRevoked, false);
  assert.equal(perms.canManageTeam, true);
  assert.equal(perms.canEditFinance, true);
  assert.equal(perms.canEditOperations, true);
  assert.equal(perms.effectiveRole, 'owner');
});

test('resolveEffectiveWorkspacePermissions matches Firestore rules 1:1 for admin, co-owner, member, client, and revoked user', () => {
  const primaryAdmin = resolveEffectiveWorkspacePermissions({
    isFirebaseSignedIn: true,
    userUid: 'uid_admin',
    userEmail: PRIMARY_ADMIN_EMAIL,
    activeWorkspaceOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
    activeMembership: null,
    unlockedAdminMode: false,
    hasAdminSession: false,
  });
  assert.equal(primaryAdmin.canManageTeam, true);
  assert.equal(primaryAdmin.canEditFinance, true);
  assert.equal(primaryAdmin.canEditOperations, true);
  assert.equal(primaryAdmin.effectiveRole, 'owner');

  const uninvitedUser = resolveEffectiveWorkspacePermissions({
    isFirebaseSignedIn: true,
    userUid: 'uid_member',
    userEmail: 'newmember@gmail.com',
    activeWorkspaceOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
    activeMembership: null,
    unlockedAdminMode: false,
    hasAdminSession: false,
  });
  assert.equal(uninvitedUser.isAccessPending, true);
  assert.equal(uninvitedUser.canManageTeam, false);
  assert.equal(uninvitedUser.canEditFinance, false);
  assert.equal(uninvitedUser.canEditOperations, false);
  assert.equal(uninvitedUser.effectiveRole, 'client_viewer');

  const coOwner = resolveEffectiveWorkspacePermissions({
    isFirebaseSignedIn: true,
    userUid: 'uid_coowner',
    userEmail: 'cofounder@desimuchads.com',
    activeWorkspaceOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
    activeMembership: { ...HQ_MEMBERSHIP, role: 'owner' },
    unlockedAdminMode: false,
    hasAdminSession: false,
  });
  assert.equal(coOwner.canManageTeam, true);
  assert.equal(coOwner.effectiveRole, 'owner');

  const creative = resolveEffectiveWorkspacePermissions({
    isFirebaseSignedIn: true,
    userUid: 'uid_creative',
    userEmail: 'designer@desimuchads.com',
    activeWorkspaceOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
    activeMembership: { ...HQ_MEMBERSHIP, role: 'creative_media' },
    unlockedAdminMode: false,
    hasAdminSession: false,
  });
  assert.equal(creative.canManageTeam, false);
  assert.equal(creative.canEditFinance, false);
  assert.equal(creative.canEditOperations, true);

  const clientViewer = resolveEffectiveWorkspacePermissions({
    isFirebaseSignedIn: true,
    userUid: 'uid_client',
    userEmail: 'brand@client.in',
    activeWorkspaceOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
    activeMembership: { ...HQ_MEMBERSHIP, role: 'client_viewer', assignedClientIds: ['cli_1'] },
    unlockedAdminMode: false,
    hasAdminSession: false,
  });
  assert.equal(clientViewer.canManageTeam, false);
  assert.equal(clientViewer.canEditOperations, false);
  assert.equal(clientViewer.canEditFinance, false);
  assert.equal(clientViewer.isRevoked, false);

  const revoked = resolveEffectiveWorkspacePermissions({
    isFirebaseSignedIn: true,
    userUid: 'uid_revoked',
    userEmail: 'team@desimuchads.com',
    activeWorkspaceOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
    activeMembership: REVOKED_HQ_MEMBERSHIP,
    unlockedAdminMode: false,
    hasAdminSession: false,
  });
  assert.equal(revoked.isRevoked, true);
  assert.equal(revoked.canManageTeam, false);
  assert.equal(revoked.canEditOperations, false);
  assert.equal(revoked.canEditFinance, false);
});

test('detectAccessPermissionChange detects live revocation, restoration, role change, section change, and client scope change', () => {
  const revoked = detectAccessPermissionChange(HQ_MEMBERSHIP, REVOKED_HQ_MEMBERSHIP);
  assert.equal(revoked.changed, true);
  assert.equal(revoked.kind, 'revoked');

  const restored = detectAccessPermissionChange(REVOKED_HQ_MEMBERSHIP, HQ_MEMBERSHIP);
  assert.equal(restored.changed, true);
  assert.equal(restored.kind, 'restored');

  const roleChanged = detectAccessPermissionChange(HQ_MEMBERSHIP, {
    ...HQ_MEMBERSHIP,
    role: 'owner',
  });
  assert.equal(roleChanged.changed, true);
  assert.equal(roleChanged.kind, 'role_changed');

  const sectionsChanged = detectAccessPermissionChange(HQ_MEMBERSHIP, {
    ...HQ_MEMBERSHIP,
    allowedSections: ['home', 'crm', 'finance'],
  });
  assert.equal(sectionsChanged.changed, true);
  assert.equal(sectionsChanged.kind, 'sections_changed');

  const clientsChanged = detectAccessPermissionChange(HQ_MEMBERSHIP, {
    ...HQ_MEMBERSHIP,
    assignedClientIds: ['cli_101'],
  });
  assert.equal(clientsChanged.changed, true);
  assert.equal(clientsChanged.kind, 'clients_changed');

  const unchanged = detectAccessPermissionChange(HQ_MEMBERSHIP, {
    ...HQ_MEMBERSHIP,
    allowedSections: ['deliverables', 'calendar', 'crm', 'home'],
  });
  assert.equal(unchanged.changed, false);
});

test('buildTeamInviteMessage and buildWhatsAppInviteUrl build ready-to-share team invite links', () => {
  const msg = buildTeamInviteMessage({
    memberName: 'Priya',
    memberEmail: 'priya@desimuchads.com',
    agencyName: 'Desi Muchads',
    roleLabel: 'Account Manager',
    sectionCount: 8,
    inviteUrl: 'https://example.com/?workspace=desi_muchads_hq',
  });
  assert.match(msg, /Priya/);
  assert.match(msg, /Google or Email/);
  assert.match(msg, /https:\/\/example\.com\/\?workspace=desi_muchads_hq/);

  const wa = buildWhatsAppInviteUrl(msg);
  assert.ok(wa.startsWith('https://wa.me/?text='));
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

  const syncReadPerm = classifySyncError(
    new Error('FirebaseError: Missing or insufficient permissions.'),
    true,
    'Sync failed',
    { operation: 'sync', area: 'followUpReminders' },
  );
  assert.equal(syncReadPerm.kind, 'permission_denied');
  assert.match(syncReadPerm.message, /couldn't read Follow-Up Reminders/i);
  assert.doesNotMatch(syncReadPerm.message, /rejected this save/i);

  const offline = classifySyncError(
    new Error('Failed to get document because the client is offline.'),
    true,
  );
  assert.equal(offline.kind, 'offline');
});

test('resolveEffectiveWorkspacePermissions grants immediate access for both invited and active co-owners, managers, and employees on shared HQ', () => {
  const statuses: Array<'invited' | 'active'> = ['invited', 'active'];
  for (const status of statuses) {
    const ownerPerms = resolveEffectiveWorkspacePermissions({
      isFirebaseSignedIn: true,
      userUid: 'uid_coowner_2',
      userEmail: 'partner@desimuchads.com',
      activeWorkspaceOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
      activeMembership: { ...HQ_MEMBERSHIP, role: 'owner', status },
      unlockedAdminMode: false,
      hasAdminSession: false,
    });
    assert.equal(ownerPerms.isAccessPending, false);
    assert.equal(ownerPerms.isRevoked, false);
    assert.equal(ownerPerms.effectiveRole, 'owner');
    assert.equal(ownerPerms.canManageTeam, true);
    assert.equal(ownerPerms.canEditFinance, true);
    assert.equal(ownerPerms.canEditOperations, true);

    const managerPerms = resolveEffectiveWorkspacePermissions({
      isFirebaseSignedIn: true,
      userUid: 'uid_mgr_2',
      userEmail: 'mgr@desimuchads.com',
      activeWorkspaceOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
      activeMembership: { ...HQ_MEMBERSHIP, role: 'account_manager', status },
      unlockedAdminMode: false,
      hasAdminSession: false,
    });
    assert.equal(managerPerms.isAccessPending, false);
    assert.equal(managerPerms.effectiveRole, 'creative_media');
    assert.equal(managerPerms.canManageTeam, false);
    assert.equal(managerPerms.canEditFinance, false);
    assert.equal(managerPerms.canEditOperations, true);

    const employeePerms = resolveEffectiveWorkspacePermissions({
      isFirebaseSignedIn: true,
      userUid: 'uid_emp_2',
      userEmail: 'emp@desimuchads.com',
      activeWorkspaceOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
      activeMembership: { ...HQ_MEMBERSHIP, role: 'creative_media', status },
      unlockedAdminMode: false,
      hasAdminSession: false,
    });
    assert.equal(employeePerms.isAccessPending, false);
    assert.equal(employeePerms.effectiveRole, 'creative_media');
    assert.equal(employeePerms.canManageTeam, false);
    assert.equal(employeePerms.canEditFinance, false);
    assert.equal(employeePerms.canEditOperations, true);
  }
});
