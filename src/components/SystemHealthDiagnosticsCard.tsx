import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  Database,
  Download,
  ExternalLink,
  Globe,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  clearDiagnosticErrors,
  FIREBASE_AUTH_DOMAIN,
  FIREBASE_CONFIG_SOURCE,
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  getDiagnosticErrors,
  runWorkspaceConnectionTest,
  subscribeDiagnosticErrors,
  type LiveConnectionTestResult,
} from '../lib/firebase';
import {
  buildRedactedDiagnosticReport,
  type DiagnosticErrorEntry,
} from '../utils/diagnostics';

interface HealthApiPayload {
  serverOk: boolean;
  runtime: 'vercel' | 'local';
  timestamp: string;
  geminiConfigured: boolean;
  adminConfigured: boolean;
  notificationsConfigured: boolean;
}

interface SystemHealthDiagnosticsCardProps {
  workspaceOwnerId: string;
  isAuthenticated: boolean;
  userEmail: string | null;
  emailVerified: boolean | null;
  resolvedRole: string;
  onExportFullBackup: () => Promise<void> | void;
}

type StatusTone = 'green' | 'yellow' | 'red';

const TONE_BADGE: Record<StatusTone, string> = {
  green: 'border-[#14121E] bg-[#DCFCE7] text-[#166534]',
  yellow: 'border-[#14121E] bg-[#FEF3C7] text-[#92400E]',
  red: 'border-[#E11D48] bg-[#FFE4E6] text-[#9F1239]',
};

const TONE_LABEL: Record<StatusTone, string> = {
  green: 'Healthy',
  yellow: 'Attention',
  red: 'Action Needed',
};

function isHostnameAuthorizedLikely(hostname: string, authDomain: string): boolean {
  const cleanHost = hostname.trim().toLowerCase();
  const cleanAuth = authDomain.trim().toLowerCase();
  if (!cleanHost) return false;
  if (cleanHost === 'localhost' || cleanHost === '127.0.0.1') return true;
  if (!cleanAuth) return false;
  return cleanHost === cleanAuth || cleanHost.endsWith(`.${cleanAuth}`);
}

export const SystemHealthDiagnosticsCard: React.FC<SystemHealthDiagnosticsCardProps> = ({
  workspaceOwnerId,
  isAuthenticated,
  userEmail,
  emailVerified,
  resolvedRole,
  onExportFullBackup,
}) => {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
  const [health, setHealth] = useState<HealthApiPayload | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);

  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState<LiveConnectionTestResult | null>(null);

  const [errors, setErrors] = useState<DiagnosticErrorEntry[]>(() => getDiagnosticErrors());
  const [copiedReport, setCopiedReport] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);

  useEffect(() => {
    setErrors(getDiagnosticErrors());
    return subscribeDiagnosticErrors(() => {
      setErrors(getDiagnosticErrors());
    });
  }, []);

  const fetchHealth = useCallback(async () => {
    setLoadingHealth(true);
    setHealthError(null);
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as HealthApiPayload | null;
      if (!res.ok || !data || typeof data.serverOk !== 'boolean') {
        throw new Error(`HTTP ${res.status}`);
      }
      setHealth(data);
    } catch (err) {
      setHealth(null);
      setHealthError(err instanceof Error ? err.message : 'Unable to reach /api/health');
    } finally {
      setLoadingHealth(false);
    }
  }, []);

  useEffect(() => {
    void fetchHealth();
  }, [fetchHealth]);

  const handleRunConnectionTest = async () => {
    setTestingConn(true);
    try {
      const result = await runWorkspaceConnectionTest(workspaceOwnerId);
      setConnResult(result);
    } finally {
      setTestingConn(false);
    }
  };

  const domainMatched = isHostnameAuthorizedLikely(hostname, FIREBASE_AUTH_DOMAIN);

  const handleCopyReport = async () => {
    const report = buildRedactedDiagnosticReport({
      configSource: FIREBASE_CONFIG_SOURCE,
      projectId: FIREBASE_PROJECT_ID,
      databaseId: FIRESTORE_DATABASE_ID,
      hostname,
      authDomain: FIREBASE_AUTH_DOMAIN,
      domainAuthorizedMatch: domainMatched,
      emailVerified: isAuthenticated ? Boolean(emailVerified) : null,
      resolvedRole,
      healthStatus: health
        ? {
            reachable: health.serverOk,
            runtime: health.runtime,
            geminiConfigured: health.geminiConfigured,
            adminConfigured: health.adminConfigured,
            notificationsConfigured: health.notificationsConfigured,
          }
        : { reachable: false },
      connectionTestResult: connResult
        ? {
            testedAt: connResult.testedAt,
            ok: connResult.ok,
            code: connResult.translatedError?.code,
            latencyMs: connResult.latencyMs,
            fix: connResult.translatedError?.fix,
          }
        : null,
      errors,
    });

    try {
      await navigator.clipboard.writeText(report);
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 2500);
    } catch {
      // ignore clipboard permission blocks
    }
  };

  const handleExportBackup = async () => {
    setExportingBackup(true);
    try {
      await onExportFullBackup();
    } finally {
      setExportingBackup(false);
    }
  };

  // Status tones
  const card1Tone: StatusTone = !FIREBASE_PROJECT_ID
    ? 'red'
    : FIREBASE_CONFIG_SOURCE === 'Vercel Env Vars'
      ? 'green'
      : 'yellow';

  const card2Tone: StatusTone = !isAuthenticated
    ? 'yellow'
    : !emailVerified
      ? 'red'
      : !domainMatched
        ? 'yellow'
        : 'green';

  const card3Tone: StatusTone =
    healthError || !health?.serverOk
      ? 'red'
      : health.geminiConfigured && health.adminConfigured
        ? 'green'
        : 'yellow';

  const card4Tone: StatusTone = !connResult
    ? 'yellow'
    : connResult.ok
      ? 'green'
      : 'red';

  const card5Tone: StatusTone =
    errors.length === 0 ? 'green' : errors.some((e) => e.code === 'permission-denied') ? 'red' : 'yellow';

  return (
    <div className="studio-card p-5 space-y-5 lg:col-span-2" data-testid="system-health-diagnostics">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#14121E]/15 pb-3.5">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#6D28D9]">
            <Activity className="w-3.5 h-3.5" />
            <span>Owner-Only Diagnostics &amp; Disaster Recovery</span>
          </div>
          <h2 className="font-display text-lg font-extrabold text-[#14121E] mt-0.5">
            System Health &amp; Diagnostics
          </h2>
          <p className="text-xs text-[#5B586B]">
            Verify Firebase config overrides, Authorized Domains, Vercel API secrets, composite indexes, and export full workspace backups.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchHealth()}
            disabled={loadingHealth}
            className="studio-btn-outline px-3 py-1.5 text-xs disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingHealth ? 'animate-spin' : ''}`} />
            Refresh Health
          </button>
          <button
            type="button"
            onClick={() => void handleExportBackup()}
            disabled={exportingBackup}
            className="studio-btn-primary px-3.5 py-1.5 text-xs disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingBackup ? 'Exporting...' : 'Export Workspace Backup (JSON)'}
          </button>
        </div>
      </div>

      {/* 5 Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* 1) Firebase Config & Database */}
        <section className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#14121E]">
              <Database className="w-4 h-4 text-[#7C3AED]" />
              1. Firebase Config &amp; Database
            </span>
            <span className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase ${TONE_BADGE[card1Tone]}`}>
              {FIREBASE_CONFIG_SOURCE === 'Vercel Env Vars' ? 'Env Active' : 'Bundled JSON'}
            </span>
          </div>
          <dl className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#5B586B] font-semibold">Active Source</dt>
              <dd className="font-mono font-extrabold text-[#14121E]">{FIREBASE_CONFIG_SOURCE}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#5B586B] font-semibold">Project ID</dt>
              <dd className="font-mono font-bold text-[#14121E] truncate max-w-[175px]" title={FIREBASE_PROJECT_ID}>
                {FIREBASE_PROJECT_ID || 'Unset'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#5B586B] font-semibold">Firestore DB ID</dt>
              <dd className="font-mono font-bold text-[#14121E] truncate max-w-[175px]" title={FIRESTORE_DATABASE_ID}>
                {FIRESTORE_DATABASE_ID}
              </dd>
            </div>
          </dl>
          <p className="text-[11px] text-[#5B586B]">
            {FIREBASE_CONFIG_SOURCE === 'Vercel Env Vars'
              ? 'Using VITE_FIREBASE_* environment variables (zero-code project migration ready).'
              : 'Using firebase-applet-config.json defaults. Set VITE_FIREBASE_* in Vercel to override.'}
          </p>
        </section>

        {/* 2) Auth, Domain & Role */}
        <section className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#14121E]">
              <Globe className="w-4 h-4 text-[#0D9488]" />
              2. Auth, Domain &amp; Role
            </span>
            <span className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase ${TONE_BADGE[card2Tone]}`}>
              {TONE_LABEL[card2Tone]}
            </span>
          </div>
          <dl className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#5B586B] font-semibold">Live Hostname</dt>
              <dd className="font-mono font-extrabold text-[#14121E] truncate max-w-[170px]">{hostname}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#5B586B] font-semibold">Auth Domain</dt>
              <dd className="font-mono font-bold text-[#14121E] truncate max-w-[170px]">{FIREBASE_AUTH_DOMAIN}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#5B586B] font-semibold">Signed-In Email</dt>
              <dd className="font-mono font-bold text-[#14121E] truncate max-w-[170px]">
                {isAuthenticated ? userEmail || 'Unknown' : 'Signed out'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#5B586B] font-semibold">Verified / Role</dt>
              <dd className="font-bold text-[#14121E]">
                {isAuthenticated ? (emailVerified ? 'Verified' : 'Unverified') : 'Local'} · {resolvedRole}
              </dd>
            </div>
          </dl>
          {!domainMatched && (
            <div className="rounded-lg border border-[#D97706] bg-[#FEF3C7] px-2.5 py-1.5 text-[11px] font-bold text-[#92400E]">
              Ensure &ldquo;{hostname}&rdquo; is added in Firebase Console → Authentication → Settings → Authorized domains.
            </div>
          )}
        </section>

        {/* 3) Server API & Secrets */}
        <section className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#14121E]">
              <Server className="w-4 h-4 text-[#FF5C35]" />
              3. Server API &amp; Secrets
            </span>
            <span className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase ${TONE_BADGE[card3Tone]}`}>
              {healthError ? 'API Down' : health ? health.runtime.toUpperCase() : 'Checking'}
            </span>
          </div>

          {healthError ? (
            <div className="rounded-xl border border-[#E11D48] bg-[#FFE4E6] p-2.5 text-[11px] font-bold text-[#9F1239]">
              /api/health check failed ({healthError}). Confirm vercel.json routes /api/* to api/index.ts.
            </div>
          ) : (
            <dl className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#5B586B] font-semibold">GEMINI_API_KEY</dt>
                <dd className="font-extrabold">
                  {health?.geminiConfigured ? (
                    <span className="text-[#166534]">Configured</span>
                  ) : (
                    <span className="text-[#92400E]">Unset in Env</span>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#5B586B] font-semibold">ADMIN_USERNAME &amp; PASS</dt>
                <dd className="font-extrabold">
                  {health?.adminConfigured ? (
                    <span className="text-[#166534]">Configured</span>
                  ) : (
                    <span className="text-[#9F1239]">Unset in Env</span>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#5B586B] font-semibold">Phone Push (Twilio/Webhook)</dt>
                <dd className="font-extrabold">
                  {health?.notificationsConfigured ? (
                    <span className="text-[#166534]">Configured</span>
                  ) : (
                    <span className="text-[#92400E]">Unset (Browser Push Active)</span>
                  )}
                </dd>
              </div>
            </dl>
          )}
          <p className="text-[11px] text-[#5B586B]">
            Reports server boolean readiness only — raw secret keys never leave the server.
          </p>
        </section>

        {/* 4) Live Firestore & Index Tester */}
        <section className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-3 md:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#14121E]">
              <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
              4. Live Firestore &amp; Index Tester
            </span>
            <span className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase ${TONE_BADGE[card4Tone]}`}>
              {!connResult ? 'Idle' : connResult.ok ? 'Passed' : 'Failed'}
            </span>
          </div>

          <button
            type="button"
            disabled={testingConn}
            onClick={() => void handleRunConnectionTest()}
            className="studio-btn-primary w-full justify-center px-3.5 py-2 text-xs disabled:opacity-60"
          >
            {testingConn ? 'Testing workspaceSettings...' : 'Run Connection Test'}
          </button>

          {connResult ? (
            connResult.ok ? (
              <div className="rounded-xl border border-[#16A34A] bg-[#DCFCE7] p-2.5 text-[11px] font-bold text-[#166534] flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  Read `workspaceSettings/{workspaceOwnerId}` succeeded in {connResult.latencyMs}ms (
                  {connResult.exists ? 'doc present' : 'doc ready'}).
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-[#E11D48] bg-[#FFE4E6] p-2.5 text-[11px] space-y-1.5 text-[#9F1239]">
                <div className="font-extrabold flex items-center gap-1.5">
                  <XCircle className="w-4 h-4 shrink-0" />
                  <span>{connResult.translatedError?.title ?? 'Connection test failed'}</span>
                </div>
                <p className="font-medium">{connResult.translatedError?.fix}</p>
                {connResult.translatedError?.indexUrl && (
                  <a
                    href={connResult.translatedError.indexUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-extrabold underline text-[#7C3AED]"
                  >
                    Create Missing Index in Firebase Console
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )
          ) : (
            <p className="text-[11px] text-[#5B586B]">
              Tests live read access on <code className="font-mono">workspaceSettings/{workspaceOwnerId}</code> and translates permission or index errors.
            </p>
          )}
        </section>

        {/* 5) Error Log & Safe Backup */}
        <section className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-3 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#D97706]" />
              <span className="text-xs font-extrabold text-[#14121E]">
                5. Error Log &amp; Safe Backup ({errors.length}/15 recent)
              </span>
              <span className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase ${TONE_BADGE[card5Tone]}`}>
                {errors.length === 0 ? 'Clean' : `${errors.length} Logged`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopyReport()}
                className="studio-btn-outline px-2.5 py-1 text-[11px]"
              >
                <ClipboardCopy className="w-3 h-3" />
                {copiedReport ? 'Copied Redacted Report' : 'Copy Diagnostic Report'}
              </button>
              {errors.length > 0 && (
                <button
                  type="button"
                  onClick={clearDiagnosticErrors}
                  className="studio-btn-outline px-2.5 py-1 text-[11px]"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear Log
                </button>
              )}
            </div>
          </div>

          {errors.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#14121E]/25 bg-[#FAF8F2] px-3.5 py-4 text-xs font-medium text-[#5B586B]">
              No Firebase or /api/* errors captured in this browser session. Tokens, keys, and emails are automatically scrubbed from diagnostic reports.
            </div>
          ) : (
            <div className="max-h-48 overflow-y-auto divide-y divide-[#14121E]/10 rounded-xl border-2 border-[#14121E]/20 bg-white">
              {errors.map((err) => (
                <div key={err.id} className="px-3 py-2 text-[11px] space-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-extrabold text-[#9F1239]">
                      [{err.source.toUpperCase()}] {err.code} · {err.target}
                    </span>
                    <span className="font-mono text-[10px] text-[#5B586B]">
                      {new Date(err.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-[#14121E] font-medium break-words">{err.message}</p>
                  {err.indexUrl && (
                    <a
                      href={err.indexUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-extrabold text-[#6D28D9] underline"
                    >
                      Open Firebase Index Creation URL
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
