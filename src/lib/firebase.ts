import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import defaultFirebaseConfig from '../../firebase-applet-config.json';
import {
  extractFirebaseErrorCode,
  extractFirebaseIndexUrl,
  MAX_DIAGNOSTIC_ERRORS,
  resolveFirebaseConfigValues,
  sanitizeDiagnosticText,
  translateFirebaseError,
  type DiagnosticErrorEntry,
  type TranslatedFirebaseError,
} from '../utils/diagnostics';

const rawEnv = (import.meta.env ?? {}) as Record<string, string | undefined>;
const resolved = resolveFirebaseConfigValues(rawEnv, defaultFirebaseConfig);
const firebaseConfig = resolved.config;

const app = initializeApp(firebaseConfig);

function createPersistentDb(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
        experimentalAutoDetectLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createPersistentDb();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;
export const FIREBASE_AUTH_DOMAIN = firebaseConfig.authDomain;
export const FIREBASE_CONFIG_SOURCE = resolved.configSource;

// --- In-Memory Diagnostic Error Ring Buffer (Last 15 Errors, Redacted) ---
const diagnosticErrorBuffer: DiagnosticErrorEntry[] = [];
const diagnosticListeners = new Set<() => void>();

export function recordDiagnosticError(input: {
  source: 'firebase' | 'api';
  code: string;
  target: string;
  error: unknown;
}): void {
  const rawMessage =
    input.error instanceof Error ? input.error.message : String(input.error ?? 'Unknown error');
  const indexUrl = extractFirebaseIndexUrl(input.error);
  const entry: DiagnosticErrorEntry = {
    id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    source: input.source,
    code: input.code || extractFirebaseErrorCode(input.error),
    target: sanitizeDiagnosticText(input.target),
    message: sanitizeDiagnosticText(rawMessage),
    ...(indexUrl ? { indexUrl } : {}),
  };
  diagnosticErrorBuffer.unshift(entry);
  if (diagnosticErrorBuffer.length > MAX_DIAGNOSTIC_ERRORS) {
    diagnosticErrorBuffer.length = MAX_DIAGNOSTIC_ERRORS;
  }
  diagnosticListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore subscriber failure
    }
  });
}

export function getDiagnosticErrors(): DiagnosticErrorEntry[] {
  return [...diagnosticErrorBuffer];
}

export function clearDiagnosticErrors(): void {
  diagnosticErrorBuffer.length = 0;
  diagnosticListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore
    }
  });
}

export function subscribeDiagnosticErrors(cb: () => void): () => void {
  diagnosticListeners.add(cb);
  return () => {
    diagnosticListeners.delete(cb);
  };
}

export interface LiveConnectionTestResult {
  testedAt: string;
  ok: boolean;
  latencyMs: number;
  exists: boolean;
  translatedError?: TranslatedFirebaseError;
}

/**
 * Runs a safe read against `workspaceSettings/{workspaceOwnerId}` for Owner-only diagnostics
 * and translates any permission-denied, missing index, or domain mismatch errors into plain English.
 */
export async function runWorkspaceConnectionTest(
  workspaceOwnerId: string,
): Promise<LiveConnectionTestResult> {
  const started = Date.now();
  const targetRef = doc(db, 'workspaceSettings', workspaceOwnerId);
  const hostname = typeof window !== 'undefined' ? window.location.hostname : 'localhost';

  try {
    let snap;
    try {
      snap = await getDocFromServer(targetRef);
    } catch (serverErr) {
      const code = extractFirebaseErrorCode(serverErr);
      if (code === 'unavailable') {
        snap = await getDoc(targetRef);
      } else {
        throw serverErr;
      }
    }
    return {
      testedAt: new Date().toISOString(),
      ok: true,
      latencyMs: Math.max(1, Date.now() - started),
      exists: snap.exists(),
    };
  } catch (err) {
    const code = extractFirebaseErrorCode(err);
    recordDiagnosticError({
      source: 'firebase',
      code,
      target: `workspaceSettings/${workspaceOwnerId}`,
      error: err,
    });
    return {
      testedAt: new Date().toISOString(),
      ok: false,
      latencyMs: Math.max(1, Date.now() - started),
      exists: false,
      translatedError: translateFirebaseError(err, {
        hostname,
        collection: `workspaceSettings/${workspaceOwnerId}`,
      }),
    };
  }
}

export async function signInWithEmailPassword(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
}

export async function registerWithEmailPassword(name: string, email: string, password: string) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  if (name.trim()) {
    await updateProfile(cred.user, { displayName: name.trim().slice(0, 100) });
  }
  try {
    await sendEmailVerification(cred.user);
  } catch {
    // Non-fatal if verification email rate-limited
  }
  return cred;
}

export async function resendCurrentUserVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Sign in with your email first.');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function requestEmailPasswordReset(email: string) {
  return sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  recordDiagnosticError({
    source: 'firebase',
    code: extractFirebaseErrorCode(error),
    target: path ?? operationType,
    error,
  });
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      recordDiagnosticError({
        source: 'firebase',
        code: 'unavailable',
        target: 'test/connection',
        error,
      });
    }
  }
}

void testConnection();
