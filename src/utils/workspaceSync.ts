import type { WorkspaceAccess } from '../types/erp';

export const DESI_MUCHADS_SHARED_WORKSPACE_ID = 'desi_muchads_hq';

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

  const findMembership = (id: string | null | undefined) =>
    id
      ? memberships.find((w) => w.ownerId === id && w.status !== 'revoked') ?? null
      : null;

  // 1. Explicit workspace switch by the user always wins
  if (explicitWorkspaceOwnerId) {
    if (explicitWorkspaceOwnerId === DESI_MUCHADS_SHARED_WORKSPACE_ID) {
      return {
        targetOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
        matchedMembership: findMembership(DESI_MUCHADS_SHARED_WORKSPACE_ID),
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
    const matched = findMembership(explicitWorkspaceOwnerId);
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
        matchedMembership: findMembership(DESI_MUCHADS_SHARED_WORKSPACE_ID),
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
    const matched = findMembership(invitedWorkspaceIdFromUrl);
    if (matched) {
      return {
        targetOwnerId: matched.ownerId,
        matchedMembership: matched,
        missingInviteWarning: false,
      };
    }
    return {
      targetOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
      matchedMembership: findMembership(DESI_MUCHADS_SHARED_WORKSPACE_ID),
      missingInviteWarning: true,
    };
  }

  // 3. Respect an already-selected active or saved workspace (shared HQ, personal, or invited)
  const activeOrSaved = currentActiveWorkspaceOwnerId ?? savedWorkspaceOwnerId;
  if (activeOrSaved) {
    if (activeOrSaved === DESI_MUCHADS_SHARED_WORKSPACE_ID) {
      return {
        targetOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
        matchedMembership: findMembership(DESI_MUCHADS_SHARED_WORKSPACE_ID),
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
    const matched = findMembership(activeOrSaved);
    if (matched) {
      return {
        targetOwnerId: matched.ownerId,
        matchedMembership: matched,
        missingInviteWarning: false,
      };
    }
  }

  // 4. Default EVERY signed-in Google or Email account to the shared Desi Muchads HQ workspace
  return {
    targetOwnerId: DESI_MUCHADS_SHARED_WORKSPACE_ID,
    matchedMembership: findMembership(DESI_MUCHADS_SHARED_WORKSPACE_ID),
    missingInviteWarning: false,
  };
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

export function classifySyncError(
  err: unknown,
  emailVerified: boolean,
  fallbackMessage = 'Could not sync change to Firebase. Check your internet connection and retry.',
): SyncErrorClassification {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();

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
    return {
      kind: 'permission_denied',
      message:
        'Firebase rejected this save due to workspace permissions. Make sure your account has edit access in Desi Muchads Admin Panel.',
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
