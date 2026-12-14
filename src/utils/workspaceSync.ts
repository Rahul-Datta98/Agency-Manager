import type { WorkspaceAccess } from '../types/erp';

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
  otherWorkspaces: WorkspaceAccess[];
}

export interface WorkspaceResolutionResult {
  targetOwnerId: string;
  matchedMembership: WorkspaceAccess | null;
  missingInviteWarning: boolean;
}

/**
 * Deterministically picks which Firebase workspace a signed-in user should view so
 * mobile and desktop devices stay on the same shared team workspace automatically.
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
    otherWorkspaces,
  } = input;

  const findOther = (id: string | null | undefined) =>
    id && id !== currentUserUid
      ? otherWorkspaces.find((w) => w.ownerId === id && w.status !== 'revoked') ?? null
      : null;

  // 1. Explicit workspace switch by the user always wins
  if (explicitWorkspaceOwnerId) {
    if (explicitWorkspaceOwnerId === currentUserUid) {
      return {
        targetOwnerId: currentUserUid,
        matchedMembership: null,
        missingInviteWarning: false,
      };
    }
    const matched = findOther(explicitWorkspaceOwnerId);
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
    if (invitedWorkspaceIdFromUrl === currentUserUid) {
      return {
        targetOwnerId: currentUserUid,
        matchedMembership: null,
        missingInviteWarning: false,
      };
    }
    const matched = findOther(invitedWorkspaceIdFromUrl);
    if (matched) {
      return {
        targetOwnerId: matched.ownerId,
        matchedMembership: matched,
        missingInviteWarning: false,
      };
    }
    return {
      targetOwnerId: currentUserUid,
      matchedMembership: null,
      missingInviteWarning: true,
    };
  }

  // 3. Current active workspace or last saved workspace for this user
  const activeOrSaved = currentActiveWorkspaceOwnerId ?? savedWorkspaceOwnerId;
  if (activeOrSaved) {
    if (activeOrSaved === currentUserUid) {
      return {
        targetOwnerId: currentUserUid,
        matchedMembership: null,
        missingInviteWarning: false,
      };
    }
    const matched = findOther(activeOrSaved);
    if (matched) {
      return {
        targetOwnerId: matched.ownerId,
        matchedMembership: matched,
        missingInviteWarning: false,
      };
    }
  }

  // 4. Auto-join the first active shared team workspace when invited so mobile & PC
  // team members immediately see the agency's live clients without hunting for a switcher.
  const firstActiveShared = otherWorkspaces.find((w) => w.status !== 'revoked') ?? null;
  if (firstActiveShared) {
    return {
      targetOwnerId: firstActiveShared.ownerId,
      matchedMembership: firstActiveShared,
      missingInviteWarning: false,
    };
  }

  return {
    targetOwnerId: currentUserUid,
    matchedMembership: null,
    missingInviteWarning: false,
  };
}

/**
 * Determines whether the user has unsynced local-only records that should be offered
 * for 1-click upload into Firebase — even if the cloud workspace already has records.
 */
export function shouldOfferLocalMerge(localRecordCount: number, isOwnWorkspace: boolean): boolean {
  return isOwnWorkspace && localRecordCount > 0;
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
        'Firebase rejected this save due to workspace permissions. Make sure you are signed into the authorized Desi Muchads account.',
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
