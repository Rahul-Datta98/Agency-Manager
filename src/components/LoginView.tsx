import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  Unlock,
  UserPlus,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { isValidEmailAddress } from '../utils/erpCalculations';
import { FIREBASE_PROJECT_ID } from '../lib/firebase';

export const DESI_MUCHADS_LOGO = '/assets/aistudio/logo_no_bg_46299b13.png';

interface AuthStatusInfo {
  adminUsername: string;
  adminConfigured: boolean;
  configuredViaEnv: boolean;
  needsSetup: boolean;
  rateLimitMaxAttempts: number;
  lockoutMinutes: number;
}

export interface AdminSessionInfo {
  token: string;
  username: string;
  expiresAt: string;
  authMode?: 'server' | 'firebase_owner';
}

interface LoginViewProps {
  invitedWorkspaceId?: string | null;
  onGoogleSignIn: () => Promise<void>;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailRegister: (name: string, email: string, password: string) => Promise<void>;
  onPasswordReset: (email: string) => Promise<void>;
  onAdminAuthenticated: (session: AdminSessionInfo) => void;
  onEnterUnlockedAdmin: (target?: 'admin' | 'home') => void;
}

export function LoginView({
  invitedWorkspaceId,
  onGoogleSignIn,
  onEmailSignIn,
  onEmailRegister,
  onPasswordReset,
  onAdminAuthenticated,
  onEnterUnlockedAdmin,
}: LoginViewProps) {
  const [activeTab, setActiveTab] = useState<'email' | 'admin'>('email');
  const [emailMode, setEmailMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [showPasswordVault, setShowPasswordVault] = useState(false);

  // Team / Client Email Auth state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailProviderDisabled, setEmailProviderDisabled] = useState(false);
  const [emailSuccess, setEmailSuccess] = useState<string | null>(null);

  // Admin Panel Auth state
  const [authStatus, setAuthStatus] = useState<AuthStatusInfo | null>(null);
  const [adminUsername, setAdminUsername] = useState('admin_muchads');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/status', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return null;
        return (await res.json()) as AuthStatusInfo;
      })
      .then((data: AuthStatusInfo | null) => {
        if (!active || !data) return;
        setAuthStatus(data);
        if (data.adminUsername) setAdminUsername(data.adminUsername);
      })
      .catch(() => {
        // Fallback when server auth API is temporarily unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setLockoutSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutSeconds]);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError(null);
    setEmailProviderDisabled(false);
    setEmailSuccess(null);

    if (!isValidEmailAddress(email)) {
      setEmailError('Please enter a valid work email address.');
      return;
    }

    if (emailMode === 'reset') {
      setEmailLoading(true);
      try {
        await onPasswordReset(email);
        setEmailSuccess('Password reset link sent to your email. Check your inbox and spam folder.');
      } catch (err) {
        setEmailError(formatFirebaseAuthError(err));
      } finally {
        setEmailLoading(false);
      }
      return;
    }

    if (password.length < 6) {
      setEmailError('Password must be at least 6 characters.');
      return;
    }
    if (emailMode === 'signup' && fullName.trim().length < 2) {
      setEmailError('Please enter your full name.');
      return;
    }

    setEmailLoading(true);
    try {
      if (emailMode === 'signup') {
        await onEmailRegister(fullName, email, password);
      } else {
        await onEmailSignIn(email, password);
      }
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      if (msg.toLowerCase().includes('sign-in method') || msg.toLowerCase().includes('operation-not-allowed')) {
        setEmailProviderDisabled(true);
      }
      setEmailError(msg);
    } finally {
      setEmailLoading(false);
    }
  };

  const handleGoogleClick = async () => {
    setEmailError(null);
    setEmailSuccess(null);
    setEmailLoading(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setEmailError(formatFirebaseAuthError(err));
    } finally {
      setEmailLoading(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutSeconds > 0) return;
    setAdminError(null);

    const isSetup = authStatus?.needsSetup === true;
    if (isSetup) {
      if (adminPassword.length < 8) {
        setAdminError('Admin password must be at least 8 characters for strong breach protection.');
        return;
      }
      if (adminPassword !== adminConfirmPassword) {
        setAdminError('Passwords do not match.');
        return;
      }
    } else if (!adminPassword) {
      setAdminError('Enter your Admin password to unlock the panel.');
      return;
    }

    setAdminLoading(true);
    try {
      const endpoint = isSetup ? '/api/auth/admin-setup' : '/api/auth/admin-login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: adminUsername.trim(),
          password: adminPassword,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        token?: string;
        username?: string;
        expiresAt?: string;
        error?: string;
        retryAfterSec?: number;
        needsSetup?: boolean;
      };

      if (!res.ok) {
        if (payload.needsSetup) {
          setAuthStatus((prev) =>
            prev ? { ...prev, needsSetup: true, adminConfigured: false } : prev,
          );
        }
        if (typeof payload.retryAfterSec === 'number' && payload.retryAfterSec > 0) {
          setLockoutSeconds(payload.retryAfterSec);
        }
        setAdminError(payload.error || 'Authentication failed. Check your credentials.');
        return;
      }

      if (payload.token && payload.username && payload.expiresAt) {
        setAdminPassword('');
        setAdminConfirmPassword('');
        onAdminAuthenticated({
          token: payload.token,
          username: payload.username,
          expiresAt: payload.expiresAt,
          authMode: 'server',
        });
      } else {
        setAdminError('Unexpected server response. Please try again.');
      }
    } catch {
      setAdminError('Could not reach the authentication server. Please retry.');
    } finally {
      setAdminLoading(false);
    }
  };

  return (
    <div className="min-h-screen studio-grid-bg flex flex-col justify-between text-[#14121E] px-3.5 py-4 sm:px-6 sm:py-8">
      {/* Top Bar with Brand & Mobile Install Shortcut */}
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 sm:h-11 sm:w-11 rounded-2xl border-2 border-[#14121E] bg-[#14121E] flex items-center justify-center p-1.5 shadow-[3px_3px_0_#D7FF40] shrink-0">
            <img
              src={DESI_MUCHADS_LOGO}
              alt="Desi Muchads logo"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="font-display text-base sm:text-lg font-extrabold tracking-tight text-[#14121E] truncate">
              Desi Muchads
            </div>
            <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#5B586B] truncate">
              <span className="sm:hidden">Agency ERP · INR</span>
              <span className="hidden sm:inline">Agency ERP · INR · Firebase Sync</span>
            </div>
          </div>
        </div>

        <PWAInstallButton />
      </header>

      {/* Main Centered Login Card */}
      <main className="max-w-5xl w-full mx-auto my-4 sm:my-8 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-center">
        {/* Left Brand & Security Showcase */}
        <div className="lg:col-span-6 space-y-3.5 sm:space-y-5">
          <div className="inline-flex items-center gap-2 text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.12em] text-[#6D28D9]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Hardened Workspace Access · Live Firebase Sync</span>
          </div>

          <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[#14121E] leading-[1.06]">
            Desi Muchads <span className="text-[#6D28D9]">Command OS</span>
          </h1>

          <p className="text-xs sm:text-base text-[#5B586B] max-w-lg leading-relaxed">
            Run CRM, upload lead datasheets with 1-click direct calling, follow-up call reminders,
            employee performance tracking, INR (₹) accounting, and client portals in one real-time workspace.
          </p>

          {/* Mobile Compact Capability Strip */}
          <div className="sm:hidden flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 text-[11px] font-extrabold text-[#14121E]">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#14121E] bg-white px-2.5 py-1.5 shrink-0">
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#FF5C35]" />
              1-Click Dial &amp; Leads
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#14121E] bg-white px-2.5 py-1.5 shrink-0">
              <CalendarDays className="w-3.5 h-3.5 text-[#0D9488]" />
              Calendar &amp; INR P&amp;L
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#14121E] bg-white px-2.5 py-1.5 shrink-0">
              <Lock className="w-3.5 h-3.5 text-[#6D28D9]" />
              15-Module RBAC
            </span>
          </div>

          <div className="hidden sm:grid grid-cols-2 gap-3 pt-1">
            <div className="studio-card-sm p-3.5 bg-white">
              <div className="flex items-center gap-2 font-display text-xs font-extrabold text-[#14121E]">
                <Lock className="w-4 h-4 text-[#6D28D9] shrink-0" />
                15-Module Access Control
              </div>
              <p className="text-xs text-[#5B586B] mt-1 leading-relaxed">
                Admin grants each team email exact module access and manages private employee records.
              </p>
            </div>

            <div className="studio-card-sm p-3.5 bg-white">
              <div className="flex items-center gap-2 font-display text-xs font-extrabold text-[#14121E]">
                <FileSpreadsheet className="w-4 h-4 text-[#FF5C35] shrink-0" />
                Lead Datasheet &amp; 1-Click Call
              </div>
              <p className="text-xs text-[#5B586B] mt-1 leading-relaxed">
                Upload lead CSV sheets, dial leads in one click, and schedule timed follow-up call alerts.
              </p>
            </div>

            <div className="studio-card-sm p-3.5 bg-white">
              <div className="flex items-center gap-2 font-display text-xs font-extrabold text-[#14121E]">
                <CalendarDays className="w-4 h-4 text-[#0D9488] shrink-0" />
                Studio Calendar &amp; INR P&amp;L
              </div>
              <p className="text-xs text-[#5B586B] mt-1 leading-relaxed">
                Schedule posts, shoots, GST invoices, and monthly recurring SaaS &amp; retainer payouts.
              </p>
            </div>

            <div className="studio-card-sm p-3.5 bg-white">
              <div className="flex items-center gap-2 font-display text-xs font-extrabold text-[#14121E]">
                <ShieldCheck className="w-4 h-4 text-[#14121E] shrink-0" />
                Brute-Force &amp; Breach Shield
              </div>
              <p className="text-xs text-[#5B586B] mt-1 leading-relaxed">
                Server-side scrypt hashing, rate-limit lockout, signed tokens &amp; Firestore RBAC.
              </p>
            </div>
          </div>

          {invitedWorkspaceId && (
            <div className="rounded-2xl border-2 border-[#14121E] bg-[#EEF2FF] p-4 shadow-[4px_4px_0_#14121E]">
              <div className="flex items-center gap-2 font-display text-sm font-extrabold text-[#14121E]">
                <Sparkles className="w-4 h-4 text-[#6D28D9]" />
                Team Workspace Invite Detected
              </div>
              <p className="text-xs text-[#5B586B] mt-1">
                Sign in with the invited email address or Google account below to unlock your
                assigned Desi Muchads sections automatically.
              </p>
            </div>
          )}
        </div>

        {/* Right Interactive Auth Card */}
        <div className="lg:col-span-6">
          <div className="studio-card p-4 sm:p-7 bg-[#FFFDF8]">
            {/* Mode Switcher Tabs */}
            <div
              role="tablist"
              aria-label="Sign in method"
              className="grid grid-cols-2 gap-1.5 p-1 rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] mb-4 sm:mb-5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'email'}
                onClick={() => {
                  setActiveTab('email');
                  setAdminError(null);
                }}
                className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 min-h-[42px] text-xs font-extrabold transition ${
                  activeTab === 'email'
                    ? 'bg-[#14121E] text-[#D7FF40] shadow-sm'
                    : 'text-[#14121E] hover:bg-white'
                }`}
              >
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">Team Login</span>
                <span className="hidden sm:inline">Team &amp; Email Login</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'admin'}
                onClick={() => {
                  setActiveTab('admin');
                  setEmailError(null);
                }}
                className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 min-h-[42px] text-xs font-extrabold transition ${
                  activeTab === 'admin'
                    ? 'bg-[#14121E] text-[#D7FF40] shadow-sm'
                    : 'text-[#14121E] hover:bg-white'
                }`}
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Admin Login</span>
              </button>
            </div>

            {activeTab === 'email' ? (
              <div className="space-y-3.5 sm:space-y-4">
                {/* Sign In vs Create Email Account Sub-Switcher */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg border border-[#14121E]/25 bg-[#F5F2EB] p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEmailMode('signin');
                        setEmailError(null);
                        setEmailProviderDisabled(false);
                        setEmailSuccess(null);
                      }}
                      className={`rounded-md px-3 py-1.5 min-h-[34px] text-xs font-extrabold transition ${
                        emailMode === 'signin'
                          ? 'bg-[#14121E] text-white'
                          : 'text-[#5B586B] hover:text-[#14121E]'
                      }`}
                    >
                      Email Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEmailMode('signup');
                        setEmailError(null);
                        setEmailProviderDisabled(false);
                        setEmailSuccess(null);
                      }}
                      className={`rounded-md px-3 py-1.5 min-h-[34px] text-xs font-extrabold transition ${
                        emailMode === 'signup'
                          ? 'bg-[#14121E] text-white'
                          : 'text-[#5B586B] hover:text-[#14121E]'
                      }`}
                    >
                      Create Account
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEnterUnlockedAdmin('home')}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 min-h-[34px] text-xs font-extrabold text-[#0F766E] hover:bg-[#ECFDF5] transition"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Enter Unlocked
                  </button>
                </div>

                {emailError && (
                  <div
                    role="alert"
                    className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] p-3 text-xs font-bold text-[#9F1239] space-y-2"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{emailError}</span>
                    </div>
                    {emailProviderDisabled && (
                      <a
                        href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#14121E] bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition"
                      >
                        Enable Email/Password in Firebase Console
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}

                {emailSuccess && (
                  <div
                    role="status"
                    className="rounded-xl border-2 border-[#0D9488] bg-[#CCFBF1] p-3 text-xs font-bold text-[#0F766E] flex items-start gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{emailSuccess}</span>
                  </div>
                )}

                <form onSubmit={handleEmailSubmit} className="space-y-3.5" noValidate>
                  {emailMode === 'signup' && (
                    <div>
                      <label htmlFor="login-fullname" className="block text-xs font-bold text-[#14121E] mb-1">
                        Full Name
                      </label>
                      <input
                        id="login-fullname"
                        type="text"
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Aarav Sharma"
                        className="studio-input"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="login-email" className="block text-xs font-bold text-[#14121E] mb-1">
                      Work Email Address
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@desimuchads.com"
                      className="studio-input"
                    />
                  </div>

                  {emailMode !== 'reset' && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="login-password" className="block text-xs font-bold text-[#14121E]">
                          Password
                        </label>
                        {emailMode === 'signin' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEmailMode('reset');
                              setEmailError(null);
                              setEmailSuccess(null);
                            }}
                            className="text-[11px] font-bold text-[#6D28D9] hover:underline"
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          id="login-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete={emailMode === 'signup' ? 'new-password' : 'current-password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="studio-input pr-11"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#5B586B] hover:text-[#14121E]"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={emailLoading}
                    className="studio-btn-primary w-full justify-center py-3 text-sm disabled:opacity-60"
                  >
                    {emailMode === 'signup' ? (
                      <>
                        <UserPlus className="w-4 h-4" />
                        {emailLoading ? 'Creating account...' : 'Create Email Account'}
                      </>
                    ) : emailMode === 'reset' ? (
                      <>
                        <Mail className="w-4 h-4" />
                        {emailLoading ? 'Sending link...' : 'Send Password Reset Email'}
                      </>
                    ) : (
                      <>
                        <ArrowRight className="w-4 h-4" />
                        {emailLoading ? 'Signing in...' : 'Sign In with Email'}
                      </>
                    )}
                  </button>
                </form>

                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t-2 border-[#14121E]/15" />
                  <span className="mx-3 text-[11px] font-extrabold uppercase tracking-wider text-[#5B586B]">
                    Or instant Google sync
                  </span>
                  <div className="flex-grow border-t-2 border-[#14121E]/15" />
                </div>

                {/* 1-Click Google Firebase Cloud Sign-In */}
                <button
                  type="button"
                  disabled={emailLoading}
                  onClick={() => void handleGoogleClick()}
                  className="w-full flex items-center justify-center gap-2.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-2.5 text-sm font-extrabold text-[#14121E] shadow-[3px_3px_0_#14121E] hover:-translate-y-0.5 transition disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">Continue with Google</span>
                  <span className="hidden sm:inline">Continue with Google (Direct Firebase Sync)</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-display text-xs font-extrabold text-[#14121E] uppercase tracking-wider">
                      <Lock className="w-3.5 h-3.5 text-[#6D28D9]" />
                      Admin Panel Password Gate
                    </span>
                    <span className="rounded border border-[#14121E] bg-[#D7FF40] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#14121E]">
                      ID: {authStatus?.adminUsername || 'admin_muchads'}
                    </span>
                  </div>
                  <p className="text-xs text-[#5B586B] leading-relaxed">
                    {authStatus?.needsSetup
                      ? 'Set your Admin Panel password below (min 8 chars) to lock and enter the Admin Panel.'
                      : authStatus?.configuredViaEnv
                        ? 'Enter your Admin ID and server Admin password (managed via Settings → Secrets).'
                        : 'Sign in with your Admin ID and password to unlock Admin Panel & security audit logs.'}
                  </p>
                  <p className="text-[11px] font-bold text-[#6D28D9] pt-1">
                    Note for Co-Owners &amp; Team: To view shared Desi Muchads HQ Firebase records, sign in via{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('email');
                        setAdminError(null);
                      }}
                      className="underline font-extrabold hover:text-[#14121E]"
                    >
                      Team &amp; Email Login (Google or Email)
                    </button>
                    .
                  </p>
                </div>

                <form onSubmit={handleAdminSubmit} className="space-y-3" noValidate>
                  {adminError && (
                    <div
                      role="alert"
                      className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] p-3 text-xs font-bold text-[#9F1239] flex items-start gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <p>{adminError}</p>
                        {lockoutSeconds > 0 && (
                          <p className="font-mono mt-1">
                            Retry available in {Math.floor(lockoutSeconds / 60)}m{' '}
                            {lockoutSeconds % 60}s
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  <div>
                    <label htmlFor="admin-id" className="block text-xs font-bold text-[#14121E] mb-1">
                      Admin ID
                    </label>
                    <input
                      id="admin-id"
                      type="text"
                      autoComplete="username"
                      value={adminUsername}
                      onChange={(e) => setAdminUsername(e.target.value)}
                      placeholder={authStatus?.adminUsername || 'admin_muchads'}
                      className="studio-input font-mono"
                    />
                  </div>

                  <div>
                    <label htmlFor="admin-pass" className="block text-xs font-bold text-[#14121E] mb-1">
                      {authStatus?.needsSetup ? 'Set Admin Password (min 8 chars)' : 'Admin Password'}
                    </label>
                    <div className="relative">
                      <input
                        id="admin-pass"
                        type={showAdminPassword ? 'text' : 'password'}
                        autoComplete={authStatus?.needsSetup ? 'new-password' : 'current-password'}
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        placeholder="Enter admin password"
                        className="studio-input pr-11"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminPassword((v) => !v)}
                        aria-label={showAdminPassword ? 'Hide admin password' : 'Show admin password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#5B586B] hover:text-[#14121E]"
                      >
                        {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {authStatus?.needsSetup && (
                    <div>
                      <label
                        htmlFor="admin-pass-confirm"
                        className="block text-xs font-bold text-[#14121E] mb-1"
                      >
                        Confirm Admin Password
                      </label>
                      <input
                        id="admin-pass-confirm"
                        type={showAdminPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={adminConfirmPassword}
                        onChange={(e) => setAdminConfirmPassword(e.target.value)}
                        placeholder="Re-enter admin password"
                        className="studio-input"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={adminLoading || lockoutSeconds > 0}
                    className="studio-btn-primary w-full justify-center py-3 text-xs sm:text-sm disabled:opacity-60"
                  >
                    <KeyRound className="w-4 h-4" />
                    {adminLoading
                      ? 'Verifying...'
                      : authStatus?.needsSetup
                        ? 'Set Admin Password & Enter'
                        : 'Unlock Admin Panel'}
                  </button>
                </form>

                <div className="pt-2 border-t border-[#14121E]/15">
                  <button
                    type="button"
                    onClick={() => onEnterUnlockedAdmin('home')}
                    className="studio-btn-outline w-full justify-center py-2.5 text-xs"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Open Local CRM Workspace (Admin stays password-protected)
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Clean Footer */}
      <footer className="max-w-5xl w-full mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#5B586B]">
        <span>© {new Date().getFullYear()} Desi Muchads · Production Agency OS</span>
        <span>Default Currency: INR (₹) · Offline PWA Ready</span>
      </footer>
    </div>
  );
}

function formatFirebaseAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is not enabled yet in Firebase Console. Use "Continue with Google" or enable Email/Password under Firebase Console → Authentication → Sign-in method.';
  }
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
    return 'Invalid email or password. Double-check your credentials or reset your password.';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Switch to Sign In instead.';
  }
  if (raw.includes('auth/too-many-requests')) {
    return 'Too many failed attempts. Please wait a few minutes before trying again.';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in popup was closed before completing.';
  }
  if (raw.includes('auth/unauthorized-domain')) {
    return 'Add this domain under Firebase Console → Authentication → Settings → Authorized domains.';
  }
  return raw.replace(/^Firebase:\s*/i, '').slice(0, 180) || 'Authentication failed. Please try again.';
}
