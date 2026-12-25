import type { WorkspaceAccess, WorkspaceRoleType } from '../types/erp';

export const DESI_MUCHADS_SHARED_WORKSPACE_ID = 'desi_muchads_hq';
export const PRIMARY_ADMIN_EMAIL = 'ddatt280@gmail.com';

export type CloudSyncState =
  | 'local_only'
  | 'unverified_email'
  | 'connecting'
  | 'live'
  | 'saving'
  | 'offline_cached'
  | 'error';

export interface WorkspaceResolutionInput {
  currentUserUid: string;
  explicitWorkspaceOwnerId?: string;
  invitedWorkspaceIdFromUrl?: string | null;
  savedWorkspaceOwnerId?: string | null;
  currentActiveWorkspaceOwnerId?: string | null;
  memberships: WorkspaceAccess[];
}

export interface WorkspaceResolutionResult {
  targetOwnerId: string;
  matchedMembership: WorkspaceAccess | null;
  missingInviteWarning: boolean;
}

/**
 * Resolves the active Firebase workspace for any signed-in Google or Email account.
 * Defaults everyone to the shared Desi Muchads HQ workspace (`desi_muchads_hq`) so
 * clients and records added on Mobile immediately sync live to PC regardless of which
 * Google or Email account is signed in on each device.
 */
export function resolveTargetWorkspaceOwnerId(
  input: WorkspaceResolutionInput,
): WorkspaceResolutionResult {
  const {
    currentUserUid,
    explicitWorkspaceOwnerId,
    invitedWorkspaceIdFromUrl,
    savedWorkspaceOwnerId,
    currentActiveWorkspaceOwnerId,
    memberships,
  } = input;

  const findActiveMembership = (id: string | null | undefined) =>
    id
      ? memberships.find((w) => w.ownerId === id && w.status !== 'revoked') ?? null
      : null;

  const findAnyMembership = (id: string | null | undefined) =>
    id ? memberships.find((w) => w.ownerId === id) ?? null : null;

  // 1. Explicit workspace switch by the user always wins
  if (explicitWorkspaceOwnerId) {
    if (explicitWorkspaceOwnerId === DESI_MUCHADS_SHARED_WORKSPACE_ID) {
      return {
        targetOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
        matchedMembership: findAnyMembership(DESI_MUCHADS_SHARED_WORKSPACE_ID),
        missingInviteWarning: false,
      };
    }
    if (explicitWorkspaceOwnerId === currentUserUid) {
      return {
        targetOwnerId: currentUserUid,
        matchedMembership: null,
        missingInviteWarning: false,
      };
    }
    const matched = findActiveMembership(explicitWorkspaceOwnerId);
    if (matched) {
      return {
        targetOwnerId: matched.ownerId,
        matchedMembership: matched,
        missingInviteWarning: false,
      };
    }
  }

  // 2. Invite URL (?workspace=<ownerId>)
  if (invitedWorkspaceIdFromUrl) {
    if (invitedWorkspaceIdFromUrl === DESI_MUCHADS_SHARED_WORKSPACE_ID) {
      return {
        targetOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
        matchedMembership: findAnyMembership(DESI_MUCHADS_SHARED_WORKSPACE_ID),
        missingInviteWarning: false,
      };
    }
    if (invitedWorkspaceIdFromUrl === currentUserUid) {
      return {
        targetOwnerId: currentUserUid,
        matchedMembership: null,
        missingInviteWarning: false,
      };
    }
    const matched = findActiveMembership(invitedWorkspaceIdFromUrl);
    if (matched) {
      return {
        targetOwnerId: matched.ownerId,
        matchedMembership: matched,
        missingInviteWarning: false,
      };
    }
    return {
      targetOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
      matchedMembership: findAnyMembership(DESI_MUCHADS_SHARED_WORKSPACE_ID),
      missingInviteWarning: true,
    };
  }

  // 3. Respect an already-selected active or saved workspace (shared HQ, personal, or invited)
  const activeOrSaved = currentActiveWorkspaceOwnerId ?? savedWorkspaceOwnerId;
  if (activeOrSaved) {
    if (activeOrSaved === DESI_MUCHADS_SHARED_WORKSPACE_ID) {
      return {
        targetOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
        matchedMembership: findAnyMembership(DESI_MUCHADS_SHARED_WORKSPACE_ID),
        missingInviteWarning: false,
      };
    }
    if (activeOrSaved === currentUserUid) {
      return {
        targetOwnerId: currentUserUid,
        matchedMembership: null,
        missingInviteWarning: false,
      };
    }
    const matched = findActiveMembership(activeOrSaved);
    if (matched) {
      return {
        targetOwnerId: matched.ownerId,
        matchedMembership: matched,
        missingInviteWarning: false,
      };
    }
  }

  // 4. Default to shared Desi Muchads HQ if authorized (or empty/admin), otherwise fall back
  //    to any active/invited shared workspace so owners invited under a personal UID aren't stranded.
  const hqMembership = findAnyMembership(DESI_MUCHADS_SHARED_WORKSPACE_ID);
  if (hqMembership) {
    return {
      targetOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
      matchedMembership: hqMembership,
      missingInviteWarning: false,
    };
  }

  const firstActiveMembership = memberships.find((w) => w.status !== 'revoked');
  if (firstActiveMembership) {
    return {
      targetOwnerId: firstActiveMembership.ownerId,
      matchedMembership: firstActiveMembership,
      missingInviteWarning: false,
    };
  }

  return {
    targetOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
    matchedMembership: null,
    missingInviteWarning: false,
  };
}

export interface EffectivePermissionsInput {
  isFirebaseSignedIn: boolean;
  userUid: string | null;
  userEmail: string | null;
  activeWorkspaceOwnerId: string | null;
  activeMembership: WorkspaceAccess | null;
  unlockedAdminMode: boolean;
  hasAdminSession: boolean;
}

export interface EffectivePermissionsResult {
  isPrimaryAdmin: boolean;
  isOwnWorkspace: boolean;
  isSharedHq: boolean;
  isRevoked: boolean;
  isAccessPending: boolean;
  effectiveRole: WorkspaceRoleType;
  canManageTeam: boolean;
  canEditFinance: boolean;
  canEditOperations: boolean;
}

/**
 * Mirrors `firestore.rules` RBAC primitives 1:1 so UI controls never offer
 * mutations that Firestore would reject with PERMISSION_DENIED.
 * Access to any shared workspace (including `desi_muchads_hq`) strictly requires
 * ownership (`ownerId === userUid`), primary admin status, or an explicit active/invited
 * document in `workspaceAccess`.
 */
export function resolveEffectiveWorkspacePermissions(
  input: EffectivePermissionsInput,
): EffectivePermissionsResult {
  const {
    isFirebaseSignedIn,
    userUid,
    userEmail,
    activeWorkspaceOwnerId,
    activeMembership,
    unlockedAdminMode,
    hasAdminSession,
  } = input;

  if (!isFirebaseSignedIn) {
    return {
      isPrimaryAdmin: false,
      isOwnWorkspace: true,
      isSharedHq: false,
      isRevoked: false,
      isAccessPending: false,
      effectiveRole: 'owner',
      canManageTeam: unlockedAdminMode || hasAdminSession || true,
      canEditFinance: true,
      canEditOperations: true,
    };
  }

  const normalizedEmail = (userEmail ?? '').trim().toLowerCase();
  const targetOwnerId = activeWorkspaceOwnerId ?? DESI_MUCHADS_SHARED_WORKSPACE_ID;
  const isPrimaryAdmin = normalizedEmail === PRIMARY_ADMIN_EMAIL;
  const isOwnWorkspace = Boolean(userUid && targetOwnerId === userUid);
  const isSharedHq = targetOwnerId === DESI_MUCHADS_SHARED_WORKSPACE_ID;
  const isRevoked =
    !isPrimaryAdmin && !isOwnWorkspace && activeMembership?.status === 'revoked';

  if (isRevoked) {
    return {
      isPrimaryAdmin,
      isOwnWorkspace,
      isSharedHq,
      isRevoked: true,
      isAccessPending: false,
      effectiveRole: 'client_viewer',
      canManageTeam: false,
      canEditFinance: false,
      canEditOperations: false,
    };
  }

  const hasValidMembership = Boolean(
    activeMembership && (activeMembership.status === 'active' || activeMembership.status === 'invited'),
  );
  const isAccessPending = !isPrimaryAdmin && !isOwnWorkspace && !hasValidMembership;

  if (isAccessPending) {
    return {
      isPrimaryAdmin,
      isOwnWorkspace,
      isSharedHq,
      isRevoked: false,
      isAccessPending: true,
      effectiveRole: 'client_viewer',
      canManageTeam: false,
      canEditFinance: false,
      canEditOperations: false,
    };
  }

  const membershipRole = hasValidMembership ? activeMembership!.role : null;

  const canManageTeam =
    isPrimaryAdmin || isOwnWorkspace || membershipRole === 'owner';

  const canEditOperations =
    canManageTeam ||
    membershipRole === 'account_manager' ||
    membershipRole === 'creative_media';

  const canEditFinance = canManageTeam;

  const effectiveRole: WorkspaceRoleType = canManageTeam
    ? 'owner'
    : membershipRole === 'client_viewer'
      ? 'client_viewer'
      : membershipRole
        ? 'creative_media'
        : 'client_viewer';

  return {
    isPrimaryAdmin,
    isOwnWorkspace,
    isSharedHq,
    isRevoked: false,
    isAccessPending: false,
    effectiveRole,
    canManageTeam,
    canEditFinance,
    canEditOperations,
  };
}

export interface AccessPermissionChange {
  changed: boolean;
  kind:
    | 'none'
    | 'revoked'
    | 'restored'
    | 'role_changed'
    | 'sections_changed'
    | 'clients_changed'
    | 'granted'
    | 'removed';
  summary: string;
}

const ROLE_DISPLAY_LABELS: Record<WorkspaceRoleType, string> = {
  owner: 'Owner',
  account_manager: 'Employee',
  creative_media: 'Employee',
  client_viewer: 'Client',
};

function sameStringList(a?: string[], b?: string[]): boolean {
  const left = [...(a ?? [])].sort();
  const right = [...(b ?? [])].sort();
  if (left.length !== right.length) return false;
  return left.every((val, idx) => val === right[idx]);
}

/**
 * Compares previous vs incoming live `workspaceAccess` membership for the active workspace
 * so teammates immediately receive live updates and clear notifications when an admin edits access.
 */
export function detectAccessPermissionChange(
  prev: WorkspaceAccess | null,
  next: WorkspaceAccess | null,
): AccessPermissionChange {
  if (!prev && !next) {
    return { changed: false, kind: 'none', summary: '' };
  }

  if (!prev && next) {
    if (next.status === 'revoked') {
      return {
        changed: true,
        kind: 'revoked',
        summary: `Your access to ${next.agencyName} was suspended by an administrator.`,
      };
    }
    return {
      changed: true,
      kind: 'granted',
      summary: `Live access granted: ${ROLE_DISPLAY_LABELS[next.role]} in ${next.agencyName}.`,
    };
  }

  if (prev && !next) {
    return {
      changed: true,
      kind: 'removed',
      summary: `Your custom role assignment for ${prev.agencyName} was removed.`,
    };
  }

  // Both prev and next exist
  const p = prev!;
  const n = next!;

  if (p.status !== 'revoked' && n.status === 'revoked') {
    return {
      changed: true,
      kind: 'revoked',
      summary: `Your access to ${n.agencyName} was suspended live by an administrator.`,
    };
  }

  if (p.status === 'revoked' && n.status !== 'revoked') {
    return {
      changed: true,
      kind: 'restored',
      summary: `Your access to ${n.agencyName} was restored (${ROLE_DISPLAY_LABELS[n.role]}).`,
    };
  }

  if (p.role !== n.role) {
    return {
      changed: true,
      kind: 'role_changed',
      summary: `Role updated live: ${ROLE_DISPLAY_LABELS[p.role]} → ${ROLE_DISPLAY_LABELS[n.role]}.`,
    };
  }

  if (!sameStringList(p.allowedSections, n.allowedSections)) {
    const count = n.allowedSections?.length ?? 0;
    return {
      changed: true,
      kind: 'sections_changed',
      summary:
        count > 0
          ? `Your visible ERP sections were updated live (${count} section${count === 1 ? '' : 's'} enabled).`
          : 'Your visible ERP sections were reset to your role default.',
    };
  }

  if (!sameStringList(p.assignedClientIds, n.assignedClientIds)) {
    return {
      changed: true,
      kind: 'clients_changed',
      summary: `Your assigned client brands were updated live (${n.assignedClientIds.length} assigned).`,
    };
  }

  return { changed: false, kind: 'none', summary: '' };
}

export interface TeamInviteCopyInput {
  memberName: string;
  memberEmail: string;
  agencyName: string;
  roleLabel: string;
  sectionCount: number;
  inviteUrl: string;
}

export function buildTeamInviteMessage(input: TeamInviteCopyInput): string {
  const safeName = input.memberName.trim() || 'there';
  return [
    `Hi ${safeName},`,
    '',
    `You've been granted ${input.roleLabel} access to ${input.agencyName} (${input.sectionCount} section${input.sectionCount === 1 ? '' : 's'} enabled, live Firebase sync).`,
    '',
    `Open the link below on Mobile or PC and sign in with Google or Email (${input.memberEmail}):`,
    input.inviteUrl,
    '',
    `— ${input.agencyName} Team`,
  ].join('\n');
}

export function buildWhatsAppInviteUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

/**
 * Determines whether the user has unsynced local-only records that should be offered
 * for 1-click upload into Firebase — works for both shared Desi Muchads HQ and personal workspaces.
 */
export function shouldOfferLocalMerge(localRecordCount: number, canEditWorkspace: boolean): boolean {
  return canEditWorkspace && localRecordCount > 0;
}

export interface SyncErrorClassification {
  kind: 'unverified_email' | 'permission_denied' | 'quota_exceeded' | 'offline' | 'unknown';
  message: string;
}

export type SyncErrorOperation = 'read' | 'write' | 'sync';

export interface SyncErrorContext {
  operation?: SyncErrorOperation;
  area?: string;
}

const AREA_LABELS: Record<string, string> = {
  owner_notes: 'Owner Notes',
  followUpReminders: 'Follow-Up Reminders',
  leadContacts: 'Lead Datasheet',
  timeEntries: 'Time Logs',
  recurringExpenses: 'Recurring Bills',
  employeeProfiles: 'Team Profiles',
  leaveRequests: 'Leave Requests',
  attendanceLogs: 'Attendance',
  creativeAssets: 'Creative Assets',
  mediaPlans: 'Media Plans',
  utmLinks: 'UTM Links',
  commsBroadcasts: 'Marketing Broadcasts',
  npsSurveys: 'NPS Surveys',
  knowledgeDocs: 'Knowledge Wiki',
  calendarEvents: 'Calendar',
  shiftRoster: 'Shift Roster',
  shootCallSheets: 'Shoot Call Sheets',
  leadRoutingRules: 'Lead Routing Rules',
  employeeLeadSubmissions: 'Lead Review Box',
};

export function formatSyncAreaLabel(rawPath: string | undefined): string {
  const clean = String(rawPath || '').trim();
  if (!clean) return 'this section';
  const segment = clean.split('/').filter(Boolean).pop() || clean;
  if (AREA_LABELS[segment]) return AREA_LABELS[segment];
  return segment
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function classifySyncError(
  err: unknown,
  emailVerified: boolean,
  fallbackMessage = 'Could not sync change to Firebase. Check your internet connection and retry.',
  context?: SyncErrorContext,
): SyncErrorClassification {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  const op: SyncErrorOperation = context?.operation ?? 'write';
  const areaLabel = context?.area ? formatSyncAreaLabel(context.area) : 'this section';

  if (lower.includes('quota exceeded') || lower.includes('resource-exhausted')) {
    return {
      kind: 'quota_exceeded',
      message: 'Firebase daily free-tier quota exceeded. Quota resets at midnight Pacific time.',
    };
  }

  if (
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission_denied') ||
    lower.includes('permission-denied')
  ) {
    if (!emailVerified) {
      return {
        kind: 'unverified_email',
        message:
          'Verify your email address first (click the verification link in your inbox, then tap "I Verified — Sync Now") or sign in with Google for instant Firebase sync.',
      };
    }
    if (op === 'read' || op === 'sync') {
      return {
        kind: 'permission_denied',
        message: `Live sync couldn't read ${areaLabel} due to workspace permissions. Your saved data is safe — ask an owner to confirm access in Admin Panel, or tap Retry Sync.`,
      };
    }
    return {
      kind: 'permission_denied',
      message: context?.area
        ? `Couldn't save changes to ${areaLabel} due to workspace permissions. Ask an owner to confirm edit access in Admin Panel, then retry.`
        : 'Firebase rejected this save due to workspace permissions. Make sure your account has edit access in Desi Muchads Admin Panel.',
    };
  }

  if (
    lower.includes('client is offline') ||
    lower.includes('unavailable') ||
    lower.includes('network') ||
    lower.includes('failed to get document')
  ) {
    return {
      kind: 'offline',
      message:
        'Device is offline or could not reach Firebase. Changes will sync automatically once your internet connection is restored.',
    };
  }

  return {
    kind: 'unknown',
    message: fallbackMessage,
  };
}
