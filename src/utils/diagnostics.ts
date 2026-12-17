export interface DiagnosticErrorEntry {
  id: string;
  timestamp: string;
  source: 'firebase' | 'api';
  code: string;
  target: string; // collection path or API route
  message: string;
  indexUrl?: string;
}

export interface TranslatedFirebaseError {
  code: string;
  title: string;
  fix: string;
  indexUrl?: string;
}

export const MAX_DIAGNOSTIC_ERRORS = 15;

const INDEX_URL_REGEX =
  /https:\/\/console\.firebase\.google\.com\/[^\s"'<>]+/i;

/**
 * Strips tokens, API keys, passwords, authorization headers, emails, and phone numbers
 * so diagnostic reports are safe to share or paste in support threads.
 */
export function sanitizeDiagnosticText(input: string): string {
  return String(input || '')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/AIza[0-9A-Za-z_-]{15,}/g, '[REDACTED_API_KEY]')
    .replace(/(sk|pk|rk)_[a-zA-Z0-9_-]{12,}/g, '[REDACTED_KEY]')
    .replace(/(eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/g, '[REDACTED_TOKEN]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[redacted-email]')
    .replace(/\+[1-9][0-9]{7,14}/g, '[redacted-phone]')
    .slice(0, 400);
}

export function extractFirebaseIndexUrl(rawError: unknown): string | undefined {
  const msg = rawError instanceof Error ? rawError.message : String(rawError ?? '');
  const match = INDEX_URL_REGEX.exec(msg);
  return match ? match[0].replace(/[),.;]+$/, '') : undefined;
}

export function extractFirebaseErrorCode(rawError: unknown): string {
  if (rawError && typeof rawError === 'object' && 'code' in rawError) {
    const code = (rawError as { code?: unknown }).code;
    if (typeof code === 'string' && code.trim()) return code.trim();
  }
  const msg = rawError instanceof Error ? rawError.message : String(rawError ?? '');
  const codeMatch = /\b(auth\/[a-z0-9-]+|permission-denied|failed-precondition|resource-exhausted|unavailable|unauthenticated|not-found)\b/i.exec(
    msg,
  );
  if (codeMatch) return codeMatch[1].toLowerCase();
  if (msg.toLowerCase().includes('missing or insufficient permissions')) {
    return 'permission-denied';
  }
  if (msg.toLowerCase().includes('requires an index')) {
    return 'failed-precondition';
  }
  if (msg.toLowerCase().includes('quota exceeded')) {
    return 'resource-exhausted';
  }
  if (msg.toLowerCase().includes('client is offline')) {
    return 'unavailable';
  }
  return 'unknown';
}

export function translateFirebaseError(
  rawError: unknown,
  context?: { hostname?: string; collection?: string },
): TranslatedFirebaseError {
  const code = extractFirebaseErrorCode(rawError);
  const indexUrl = extractFirebaseIndexUrl(rawError);
  const hostname = context?.hostname || 'this domain';
  const targetLabel = context?.collection || 'Firestore';

  if (code === 'permission-denied') {
    return {
      code,
      title: 'Workspace Access Not Authorized (permission-denied)',
      fix: `Verify that your signed-in email is added as Active/Invited in Admin Panel -> Team & Role Access for "${targetLabel}" (or signed in as primary owner/admin) and confirm your email address is verified.`,
      indexUrl,
    };
  }

  if (code === 'failed-precondition') {
    return {
      code,
      title: 'Missing Composite Firestore Index (failed-precondition)',
      fix: indexUrl
        ? 'Click the generated Firebase Index Creation link below or deploy firestore.indexes.json via Firebase CLI (`firebase deploy --only firestore:indexes`).'
        : 'Deploy `firestore.indexes.json` to your active Firebase database using `firebase deploy --only firestore:indexes`.',
      indexUrl,
    };
  }

  if (code === 'auth/unauthorized-domain') {
    return {
      code,
      title: 'Domain Not Authorized for Firebase Auth',
      fix: `Open Firebase Console -> Authentication -> Settings -> Authorized domains and add "${hostname}".`,
    };
  }

  if (code === 'resource-exhausted') {
    return {
      code,
      title: 'Firestore Daily Free-Tier Quota Exceeded',
      fix: 'Daily Spark read/write quota reset occurs at midnight Pacific time. Upgrade to Blaze or use lazy tab listeners & "Load More" pagination to conserve reads.',
    };
  }

  if (code === 'unavailable') {
    return {
      code,
      title: 'Network Offline or Firestore Database Unreachable',
      fix: 'Check internet connectivity and verify VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_DATABASE_ID point to an active Firestore database.',
    };
  }

  if (code === 'unauthenticated') {
    return {
      code,
      title: 'Sign-In Session Expired (unauthenticated)',
      fix: 'Sign out and sign back in with Google or verified Email/Password to refresh your Firebase ID token.',
    };
  }

  const rawMsg = rawError instanceof Error ? rawError.message : String(rawError ?? 'Unknown error');
  return {
    code,
    title: `Firebase Error (${code})`,
    fix: sanitizeDiagnosticText(rawMsg) || 'Inspect browser network tab and Firebase Console rules.',
    indexUrl,
  };
}

export function resolveFirebaseConfigValues(
  env: Record<string, string | undefined>,
  defaults: {
    projectId: string;
    appId: string;
    apiKey: string;
    authDomain: string;
    firestoreDatabaseId: string;
    storageBucket: string;
    messagingSenderId: string;
  },
): {
  config: typeof defaults;
  configSource: 'Vercel Env Vars' | 'firebase-applet-config.json';
} {
  const envProjectId = env.VITE_FIREBASE_PROJECT_ID?.trim();
  const hasProjectOverride = Boolean(envProjectId);

  const hasAnyEnvOverride = Boolean(
    envProjectId ||
      env.VITE_FIREBASE_API_KEY?.trim() ||
      env.VITE_FIREBASE_APP_ID?.trim() ||
      env.VITE_FIREBASE_AUTH_DOMAIN?.trim() ||
      env.VITE_FIREBASE_DATABASE_ID?.trim(),
  );

  // Requirement: use VITE_FIREBASE_DATABASE_ID (defaulting to "(default)") whenever VITE_FIREBASE_PROJECT_ID
  // is provided; fall back to firebase-applet-config.json's firestoreDatabaseId only when env override is unset.
  const firestoreDatabaseId = hasProjectOverride
    ? env.VITE_FIREBASE_DATABASE_ID?.trim() || '(default)'
    : env.VITE_FIREBASE_DATABASE_ID?.trim() || defaults.firestoreDatabaseId;

  return {
    config: {
      projectId: envProjectId || defaults.projectId,
      appId: env.VITE_FIREBASE_APP_ID?.trim() || defaults.appId,
      apiKey: env.VITE_FIREBASE_API_KEY?.trim() || defaults.apiKey,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || defaults.authDomain,
      firestoreDatabaseId,
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || defaults.storageBucket,
      messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || defaults.messagingSenderId,
    },
    configSource: hasAnyEnvOverride ? 'Vercel Env Vars' : 'firebase-applet-config.json',
  };
}

export interface DiagnosticReportInput {
  configSource: string;
  projectId: string;
  databaseId: string;
  hostname: string;
  authDomain: string;
  domainAuthorizedMatch: boolean;
  emailVerified: boolean | null;
  resolvedRole: string;
  healthStatus: {
    reachable: boolean;
    runtime?: string;
    geminiConfigured?: boolean;
    adminConfigured?: boolean;
    notificationsConfigured?: boolean;
  } | null;
  connectionTestResult: {
    testedAt: string;
    ok: boolean;
    code?: string;
    latencyMs?: number;
    fix?: string;
  } | null;
  errors: DiagnosticErrorEntry[];
}

export function buildRedactedDiagnosticReport(input: DiagnosticReportInput): string {
  const lines = [
    '=== Desi Muchads ERP — Redacted System Diagnostic Report ===',
    `Generated: ${new Date().toISOString()}`,
    `Config Source: ${input.configSource}`,
    `Firebase Project ID: ${input.projectId}`,
    `Firestore Database ID: ${input.databaseId}`,
    `Browser Hostname: ${input.hostname}`,
    `Configured authDomain: ${input.authDomain} (Matches host rule: ${input.domainAuthorizedMatch ? 'YES' : 'CHECK_AUTHORIZED_DOMAINS'})`,
    `Auth Email Verified: ${input.emailVerified === null ? 'Signed Out' : input.emailVerified ? 'Verified' : 'Unverified'}`,
    `Resolved Workspace Role: ${input.resolvedRole}`,
    '',
    '--- Backend /api/health Flags ---',
    input.healthStatus
      ? `Reachable: ${input.healthStatus.reachable} | Runtime: ${input.healthStatus.runtime ?? 'unknown'} | Gemini: ${Boolean(input.healthStatus.geminiConfigured)} | AdminEnv: ${Boolean(input.healthStatus.adminConfigured)} | Push: ${Boolean(input.healthStatus.notificationsConfigured)}`
      : 'Health check not run or failed.',
    '',
    '--- Live Firestore Connection Tester ---',
    input.connectionTestResult
      ? `Tested: ${input.connectionTestResult.testedAt} | OK: ${input.connectionTestResult.ok} | Latency: ${input.connectionTestResult.latencyMs ?? 0}ms | Code: ${input.connectionTestResult.code ?? 'none'}${input.connectionTestResult.fix ? ` | Fix: ${sanitizeDiagnosticText(input.connectionTestResult.fix)}` : ''}`
      : 'Not executed yet.',
    '',
    `--- Recent Errors (${input.errors.length}/${MAX_DIAGNOSTIC_ERRORS}) ---`,
  ];

  if (input.errors.length === 0) {
    lines.push('No Firebase or API errors recorded in this session.');
  } else {
    for (const err of input.errors.slice(0, MAX_DIAGNOSTIC_ERRORS)) {
      lines.push(
        `[${err.timestamp}] [${err.source.toUpperCase()}] (${err.code}) ${err.target}: ${sanitizeDiagnosticText(err.message)}`,
      );
    }
  }

  return sanitizeDiagnosticText(lines.join('\n')) ? lines.join('\n') : lines.join('\n');
}
