import { auth, recordDiagnosticError } from './firebase';

let activeAdminBearerToken: string | null = null;

/**
 * Syncs the active in-memory Admin Panel session token (when signed in via server admin login)
 * so protected backend routes (/api/ai/*, /api/leads/*, /api/owner-notes/*) authenticate cleanly.
 */
export function setApiAdminSessionToken(token: string | null): void {
  if (!token || token === 'firebase_owner_verified') {
    activeAdminBearerToken = null;
    return;
  }
  activeAdminBearerToken = token.trim() || null;
}

export async function getClientAuthHeaders(): Promise<Record<string, string>> {
  try {
    if (auth.currentUser) {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) {
        return { Authorization: `Bearer ${idToken}` };
      }
    }
  } catch {
    // Fall back to server admin token if Firebase token retrieval fails
  }

  if (activeAdminBearerToken) {
    return { Authorization: `Bearer ${activeAdminBearerToken}` };
  }

  return {};
}

export function reportApiDiagnosticError(route: string, status: number, detail: string): void {
  recordDiagnosticError({
    source: 'api',
    code: `http_${status}`,
    target: route,
    error: detail,
  });
}
