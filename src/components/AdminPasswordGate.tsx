import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { DESI_MUCHADS_LOGO, type AdminSessionInfo } from './LoginView';

interface AuthStatusPayload {
  adminUsername: string;
  adminConfigured: boolean;
  configuredViaEnv: boolean;
  needsSetup: boolean;
  rateLimitMaxAttempts: number;
  lockoutMinutes: number;
  activeSessions: number;
}

interface AdminPasswordGateProps {
  agencyName: string;
  isFirebaseOwnerVerified?: boolean;
  firebaseEmail?: string | null;
  onUnlocked: (session: AdminSessionInfo) => void;
  onReturnHome: () => void;
}

export function AdminPasswordGate({
  agencyName,
  isFirebaseOwnerVerified = false,
  firebaseEmail = null,
  onUnlocked,
  onReturnHome,
}: AdminPasswordGateProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusPayload | null>(null);

  const [username, setUsername] = useState('admin_muchads');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState<number | null>(null);

  const loadAuthStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const res = await fetch('/api/auth/status', { cache: 'no-store' });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        throw new Error('Could not reach the server authentication service.');
      }
      const data = (await res.json()) as AuthStatusPayload;
      setAuthStatus(data);
      if (data.adminUsername) {
        setUsername(data.adminUsername);
      }
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Unable to check Admin Panel lock status.',
      );
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const handleUnlockWithVerifiedFirebase = useCallback(() => {
    if (!isFirebaseOwnerVerified) return;
    onUnlocked({
      token: 'firebase_owner_verified',
      username: (firebaseEmail || 'Verified Owner').trim(),
      expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString(),
      authMode: 'firebase_owner',
    });
  }, [isFirebaseOwnerVerified, firebaseEmail, onUnlocked]);

  useEffect(() => {
    void loadAuthStatus();
  }, [loadAuthStatus]);

  useEffect(() => {
    if (lockoutSeconds === null || lockoutSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setLockoutSeconds((prev) => (prev && prev > 1 ? prev - 1 : null));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutSeconds]);

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser) {
      setFormError('Enter your Admin ID.');
      return;
    }
    if (password.length < 8) {
      setFormError('Choose an Admin password of at least 8 characters.');
      return;
    }
    if (password.length > 128) {
      setFormError('Admin password cannot exceed 128 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setFormError('Passwords do not match. Re-enter both fields.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/admin-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        expiresAt?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.token || !data.expiresAt || !data.username) {
        setFormError(data.error || 'Could not initialize Admin Panel password.');
        if (res.status === 403) {
          void loadAuthStatus();
        }
        return;
      }
      setPassword('');
      setConfirmPassword('');
      onUnlocked({
        token: data.token,
        expiresAt: data.expiresAt,
        username: data.username,
        authMode: 'server',
      });
    } catch {
      setFormError('Network error while setting up Admin Panel password. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser || !password) {
      setFormError('Enter your Admin ID and password to unlock the Admin Panel.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/admin-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        expiresAt?: string;
        username?: string;
        error?: string;
        needsSetup?: boolean;
        retryAfterSec?: number;
      };

      if (res.status === 409 && data.needsSetup) {
        setFormError(null);
        setPassword('');
        await loadAuthStatus();
        return;
      }

      if (!res.ok || !data.token || !data.expiresAt || !data.username) {
        if (res.status === 429 && typeof data.retryAfterSec === 'number') {
          setLockoutSeconds(data.retryAfterSec);
        }
        setFormError(data.error || 'Invalid Admin ID or password.');
        return;
      }

      setPassword('');
      setLockoutSeconds(null);
      onUnlocked({
        token: data.token,
        expiresAt: data.expiresAt,
        username: data.username,
        authMode: 'server',
      });
    } catch {
      setFormError('Network error while verifying Admin password. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const isSetupMode = Boolean(authStatus?.needsSetup);

  return (
    <div className="min-h-[calc(100vh-11rem)] flex items-center justify-center py-6">
      <div className="w-full max-w-xl rounded-[24px] border-2 border-[#14121E] bg-white shadow-[6px_6px_0_#14121E] overflow-hidden">
        {/* Top Dark Header */}
        <div className="bg-[#14121E] text-white p-5 sm:p-6 border-b-2 border-[#14121E]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="h-12 w-12 rounded-2xl border-2 border-[#D7FF40] bg-white p-1.5 flex items-center justify-center shrink-0">
                <img
                  src={DESI_MUCHADS_LOGO}
                  alt={agencyName}
                  className="h-full w-full object-contain"
                />
              </div>
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#D7FF40]">
                  <Lock className="w-3.5 h-3.5" />
                  Admin Panel Password Protection
                </div>
                <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                  {isSetupMode ? 'Create Admin Panel Password' : 'Admin Panel Locked'}
                </h1>
              </div>
            </div>
            <button
              type="button"
              onClick={onReturnHome}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-white/20 transition shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
          </div>

          <p className="mt-3 text-xs text-white/75 leading-relaxed">
            {isSetupMode
              ? 'Protect User Access controls, Automations, Employee Database, and Follow-Up Alerts with a dedicated server-verified Admin Panel password. Your CRM data stays completely safe.'
              : 'Enter your Admin Panel password to unlock User Access, Automations, Employee Database, and Follow-Up Alerts. Your ERP workspace remains active in the background.'}
          </p>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5">
          {statusLoading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
              <RefreshCw className="w-6 h-6 animate-spin text-[#6D28D9]" />
              <p className="text-xs font-bold text-[#5B586B]">
                Checking Admin Panel protection status...
              </p>
            </div>
          ) : statusError ? (
            <div className="space-y-4">
              <div className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] p-4 flex items-start gap-2.5 text-xs text-[#9F1239]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-extrabold">Security Service Unavailable</div>
                  <p className="mt-0.5">{statusError}</p>
                </div>
              </div>

              {isFirebaseOwnerVerified && (
                <div className="rounded-xl border-2 border-[#0F766E] bg-[#CCFBF1] p-4 space-y-2.5">
                  <div className="flex items-start gap-2.5 text-xs text-[#115E59]">
                    <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#0F766E]" />
                    <div>
                      <div className="font-extrabold text-[#14121E]">
                        Verified Firebase Owner Detected ({firebaseEmail || 'Owner'})
                      </div>
                      <p className="mt-0.5">
                        Your Firebase owner session is verified by Google/Firebase Auth. Unlock the
                        Admin Panel directly below to manage User Access, Employee Database,
                        Automations, and Follow-Up Alerts.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleUnlockWithVerifiedFirebase}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-3 text-sm font-extrabold text-[#14121E] shadow-[3px_3px_0_#14121E] hover:brightness-95 transition"
                  >
                    <Unlock className="w-4 h-4" />
                    Unlock with Verified Firebase Owner
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadAuthStatus()}
                  className="studio-btn-primary px-4 py-2 text-xs"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry Check
                </button>
                <button
                  type="button"
                  onClick={onReturnHome}
                  className="studio-btn-outline px-4 py-2 text-xs"
                >
                  Return to Workspace
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {isFirebaseOwnerVerified && (
                <div className="rounded-xl border-2 border-[#14121E] bg-[#CCFBF1] p-4 space-y-2.5 shadow-[3px_3px_0_#14121E]">
                  <div className="flex items-start gap-2.5 text-xs text-[#115E59]">
                    <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#0F766E]" />
                    <div>
                      <div className="font-extrabold text-[#14121E]">
                        Verified Firebase Owner ({firebaseEmail || 'Owner'})
                      </div>
                      <p className="mt-0.5">
                        Your owner account is already verified via Firebase Auth. Unlock Admin Panel
                        directly below without entering the <code className="font-mono">admin_muchads</code> password.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleUnlockWithVerifiedFirebase}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-2.5 text-sm font-extrabold text-[#14121E] shadow-[3px_3px_0_#14121E] hover:brightness-95 transition"
                  >
                    <Unlock className="w-4 h-4" />
                    Unlock Admin Panel as Verified Owner
                  </button>
                </div>
              )}

            <form
              onSubmit={isSetupMode ? handleSetupSubmit : handleUnlockSubmit}
              className="space-y-4"
            >
              {isSetupMode && (
                <div className="rounded-xl border-2 border-[#14121E] bg-[#FEF9C3] p-3.5 text-xs text-[#14121E] flex items-start gap-2.5">
                  <KeyRound className="w-4 h-4 shrink-0 mt-0.5 text-[#854D0E]" />
                  <div>
                    <div className="font-extrabold">One-Time Admin Password Setup</div>
                    <p className="mt-0.5 text-[#5B586B]">
                      No Admin password is set yet. Create one below (minimum 8 characters) to lock
                      the Admin Panel immediately.
                    </p>
                  </div>
                </div>
              )}

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="admin-gate-username"
                    className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E]"
                  >
                    Admin ID
                  </label>
                  {authStatus?.adminUsername && (
                    <span className="rounded border border-[#14121E] bg-[#D7FF40] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#14121E]">
                      Active ID: {authStatus.adminUsername}
                    </span>
                  )}
                </div>
                <input
                  id="admin-gate-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-3.5 py-2.5 text-sm font-bold font-mono text-[#14121E] focus:outline-none focus:ring-2 focus:ring-[#6D28D9]"
                  required
                />
                {authStatus?.configuredViaEnv && (
                  <p className="mt-1 text-[11px] text-[#5B586B]">
                    Using <code className="font-mono font-bold">ADMIN_USERNAME</code> &amp;{' '}
                    <code className="font-mono font-bold">ADMIN_PASSWORD</code> from{' '}
                    <strong>Settings → Secrets</strong>.
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="admin-gate-password"
                  className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E] mb-1.5"
                >
                  {isSetupMode ? 'New Admin Password' : 'Admin Password'}
                </label>
                <div className="relative">
                  <input
                    id="admin-gate-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                    autoFocus
                    placeholder={
                      isSetupMode ? 'At least 8 characters (letters, numbers, symbols)' : 'Enter Admin Panel password'
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#14121E] bg-white px-3.5 py-2.5 pr-11 text-sm font-bold text-[#14121E] focus:outline-none focus:ring-2 focus:ring-[#6D28D9]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#5B586B] hover:text-[#14121E]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {isSetupMode && (
                <div>
                  <label
                    htmlFor="admin-gate-confirm-password"
                    className="block text-[11px] font-extrabold uppercase tracking-wider text-[#14121E] mb-1.5"
                  >
                    Confirm Admin Password
                  </label>
                  <input
                    id="admin-gate-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Re-enter your new Admin password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#14121E] bg-white px-3.5 py-2.5 text-sm font-bold text-[#14121E] focus:outline-none focus:ring-2 focus:ring-[#6D28D9]"
                    required
                  />
                </div>
              )}

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] px-3.5 py-2.5 text-xs font-bold text-[#9F1239] flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div>{formError}</div>
                    {lockoutSeconds !== null && lockoutSeconds > 0 && (
                      <div className="mt-1 font-mono text-[11px]">
                        Retry available in {Math.floor(lockoutSeconds / 60)}m{' '}
                        {lockoutSeconds % 60}s
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={submitting || (lockoutSeconds !== null && lockoutSeconds > 0)}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-3 text-sm font-extrabold text-[#14121E] shadow-[3px_3px_0_#14121E] hover:brightness-95 active:translate-y-0.5 transition disabled:opacity-60"
                >
                  {isSetupMode ? <ShieldCheck className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                  {submitting
                    ? isSetupMode
                      ? 'Saving Password...'
                      : 'Verifying...'
                    : isSetupMode
                      ? 'Set Password & Unlock Admin Panel'
                      : 'Unlock Admin Panel'}
                </button>
                <button
                  type="button"
                  onClick={onReturnHome}
                  className="studio-btn-outline px-4 py-3 text-xs font-extrabold"
                >
                  Return to Workspace
                </button>
              </div>

              <div className="pt-3 border-t border-[#14121E]/15 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5B586B]">
                <span className="inline-flex items-center gap-1 font-bold text-[#0F766E]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Server-verified · {authStatus?.rateLimitMaxAttempts ?? 5} tries /{' '}
                  {authStatus?.lockoutMinutes ?? 15}m lock
                </span>
                <span>
                  {authStatus?.configuredViaEnv
                    ? 'Managed via server secret'
                    : 'Session stored in memory only'}
                </span>
              </div>

            </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
