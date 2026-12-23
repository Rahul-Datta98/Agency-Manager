import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeCustomizerPopover } from './ThemeCustomizerPopover';
import { isValidEmailAddress } from '../utils/erpCalculations';
import {
  ACTIVATION_ALLOWED_DEPARTMENTS,
  DEFAULT_ACTIVATION_DEPARTMENT,
  deriveEmployeeIdCode,
  getPasswordStrength,
  validateEmployeeSignupInputs,
} from '../utils/employeeActivation';
import { FIREBASE_PROJECT_ID } from '../lib/firebase';
import type { Department } from '../types/erp';
import type { UiAccentPreset, UiStudioTheme, UiThemeMode } from '../utils/studioPreferences';

export const DESI_MUCHADS_LOGO = '/assets/aistudio/logo_no_bg_46299b13.png';

export interface AdminSessionInfo {
  token: string;
  username: string;
  expiresAt: string;
  authMode?: 'server' | 'firebase_owner';
}

interface LoginViewProps {
  invitedWorkspaceId?: string | null;
  themeMode?: UiThemeMode;
  uiTheme?: UiStudioTheme;
  accentPreset?: UiAccentPreset;
  onChangeThemeMode?: (mode: UiThemeMode) => void;
  onChangeAccentPreset?: (accent: UiAccentPreset) => void;
  onGoogleSignIn: () => Promise<void>;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailRegister: (
    name: string,
    email: string,
    password: string,
    meta?: { phone?: string; department?: Department; employeeCode?: string },
  ) => Promise<void>;
  onPasswordReset: (email: string) => Promise<void>;
}

export function LoginView({
  invitedWorkspaceId,
  themeMode = 'pop',
  uiTheme = 'pop',
  accentPreset = 'violet',
  onChangeThemeMode,
  onChangeAccentPreset,
  onGoogleSignIn,
  onEmailSignIn,
  onEmailRegister,
  onPasswordReset,
}: LoginViewProps) {
  const [emailMode, setEmailMode] = useState<'signin' | 'signup' | 'reset'>('signin');

  // Firebase Team / Owner / Client Auth state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [department, setDepartment] = useState<Department>(DEFAULT_ACTIVATION_DEPARTMENT);
  const [showPassword, setShowPassword] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailProviderDisabled, setEmailProviderDisabled] = useState(false);
  const [emailSuccess, setEmailSuccess] = useState<string | null>(null);

  const previewEmployeeCode =
    email.trim().length > 3 ? deriveEmployeeIdCode(email.trim().toLowerCase()) : 'DM-EMP-AUTO';
  const passwordStrength = getPasswordStrength(password);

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

    if (emailMode === 'signup') {
      const check = validateEmployeeSignupInputs({ fullName, email, password, phone });
      if (!check.valid) {
        setEmailError(check.error || 'Please review your registration details.');
        return;
      }
    } else if (password.length < 6) {
      setEmailError('Password must be at least 6 characters.');
      return;
    }

    setEmailLoading(true);
    try {
      if (emailMode === 'signup') {
        await onEmailRegister(fullName.trim(), email.trim().toLowerCase(), password, {
          phone: phone.trim(),
          department,
          employeeCode: deriveEmployeeIdCode(email.trim().toLowerCase()),
        });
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
    setEmailProviderDisabled(false);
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
              <span className="sm:hidden">Agency ERP · Firebase Auth</span>
              <span className="hidden sm:inline">Agency ERP · INR · Firebase Cloud Sync</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onChangeThemeMode && onChangeAccentPreset && (
            <ThemeCustomizerPopover
              themeMode={themeMode}
              effectiveTheme={uiTheme}
              accentPreset={accentPreset}
              onChangeThemeMode={onChangeThemeMode}
              onChangeAccentPreset={onChangeAccentPreset}
              variant="light-header"
            />
          )}
          <PWAInstallButton />
        </div>
      </header>

      {/* Main Centered Login Grid */}
      <main className="max-w-5xl w-full mx-auto my-5 sm:my-8 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-center">
        {/* Left Brand & 3-Profile Architecture Showcase */}
        <div className="order-2 lg:order-1 lg:col-span-6 space-y-3.5 sm:space-y-5">
          <div className="inline-flex items-center gap-2 text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.12em] text-[#6D28D9]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Verified Firebase Login Only</span>
          </div>

          <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[#14121E] leading-[1.06]">
            Desi Muchads <span className="text-[#6D28D9]">Command OS</span>
          </h1>

          <p className="text-xs sm:text-base text-[#5B586B] max-w-lg leading-relaxed">
            One secure sign-in for Owners, Employees, and Clients. Your assigned workspace opens automatically on PC and mobile.
          </p>

          {/* Compact 3-Profile Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            <div className="studio-card-sm p-3 bg-white">
              <div className="flex items-center gap-1.5 font-display text-xs font-extrabold text-[#14121E]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#6D28D9] shrink-0" />
                Owner
              </div>
              <p className="text-[11px] text-[#5B586B] mt-1 leading-snug">
                Sees every detail, input, invoice, attendance log &amp; team report.
              </p>
            </div>
            <div className="studio-card-sm p-3 bg-white">
              <div className="flex items-center gap-1.5 font-display text-xs font-extrabold text-[#14121E]">
                <Clock className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />
                Employee
              </div>
              <p className="text-[11px] text-[#5B586B] mt-1 leading-snug">
                Lead Sheet, Discussions, Time In / Out, Calendar &amp; Notes.
              </p>
            </div>
            <div className="studio-card-sm p-3 bg-white">
              <div className="flex items-center gap-1.5 font-display text-xs font-extrabold text-[#14121E]">
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#FF5C35] shrink-0" />
                Client
              </div>
              <p className="text-[11px] text-[#5B586B] mt-1 leading-snug">
                Only the assigned brand portal &amp; sections managed by Admin.
              </p>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-[11px] font-bold text-[#5B586B] pt-1">
            <CalendarDays className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />
            <span>The separate Admin Panel is strictly locked to verified Firebase Owner/Admin accounts.</span>
          </div>

          {invitedWorkspaceId && (
            <div className="rounded-2xl border-2 border-[#14121E] bg-[#EEF2FF] p-4 shadow-[4px_4px_0_#14121E]">
              <div className="flex items-center gap-2 font-display text-sm font-extrabold text-[#14121E]">
                <Sparkles className="w-4 h-4 text-[#6D28D9]" />
                Workspace Invite Detected
              </div>
              <p className="text-xs text-[#5B586B] mt-1">
                Sign in with your invited Google or email account below to load your assigned Desi Muchads role automatically.
              </p>
            </div>
          )}
        </div>

        {/* Right Firebase Auth Card */}
        <div className="order-1 lg:order-2 lg:col-span-6">
          <div className="studio-card p-4 sm:p-7 bg-[#FFFDF8] space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#6D28D9]">
                  <Lock className="w-3.5 h-3.5" />
                  Firebase Sign In
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#14121E] mt-0.5">
                  Access Your Workspace
                </h2>
              </div>
            </div>

            {/* Primary 1-Click Google Sign-In (Instant email_verified on PC & Mobile) */}
            <button
              type="button"
              disabled={emailLoading}
              onClick={() => void handleGoogleClick()}
              className="w-full flex items-center justify-center gap-2.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-3.5 min-h-[50px] text-sm font-extrabold text-[#14121E] shadow-[4px_4px_0_#14121E] hover:-translate-y-0.5 transition disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{emailLoading ? 'Connecting...' : 'Continue with Google'}</span>
            </button>
            <p className="text-[11px] font-semibold text-[#5B586B] text-center -mt-2">
              Recommended for Admins, Co-Owners &amp; Employees — instant verified login.
            </p>

            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t-2 border-[#14121E]/15" />
              <span className="mx-3 text-[11px] font-extrabold uppercase tracking-wider text-[#5B586B]">
                Or email &amp; password
              </span>
              <div className="flex-grow border-t-2 border-[#14121E]/15" />
            </div>

            {/* Sign In vs Create Email Account Sub-Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-[#14121E]/25 bg-[#F5F2EB] p-0.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => {
                    setEmailMode('signin');
                    setEmailError(null);
                    setEmailProviderDisabled(false);
                    setEmailSuccess(null);
                  }}
                  className={`flex-1 sm:flex-initial rounded-md px-3 py-1.5 min-h-[36px] text-xs font-extrabold transition ${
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
                  className={`flex-1 sm:flex-initial rounded-md px-3 py-1.5 min-h-[36px] text-xs font-extrabold transition ${
                    emailMode === 'signup'
                      ? 'bg-[#14121E] text-white'
                      : 'text-[#5B586B] hover:text-[#14121E]'
                  }`}
                >
                  Create Account
                </button>
              </div>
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

            <form onSubmit={handleEmailSubmit} className="space-y-3" noValidate>
              {emailMode === 'signup' && (
                <>
                  <div className="rounded-xl border-2 border-[#14121E] bg-[#D7FF40]/45 px-3 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#14121E]">
                        Auto Onboarding &amp; Employee ID
                      </div>
                      <div className="text-[11px] font-semibold text-[#14121E]/80 truncate">
                        Registered straight to Admin Panel on signup
                      </div>
                    </div>
                    <span className="rounded-lg border-2 border-[#14121E] bg-[#14121E] px-2.5 py-1 font-mono text-[11px] font-extrabold text-[#D7FF40] shrink-0">
                      {previewEmployeeCode}
                    </span>
                  </div>

                  <div>
                    <label htmlFor="login-fullname" className="block text-xs font-bold text-[#14121E] mb-1">
                      Full Name *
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
                </>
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
                  {emailMode === 'signup' && password.length > 0 && (
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <div className="flex-1 flex gap-1">
                        {[1, 2, 3].map((lvl) => (
                          <div
                            key={lvl}
                            className={`h-1.5 flex-1 rounded-full border border-[#14121E]/25 ${
                              passwordStrength.score >= lvl
                                ? passwordStrength.score === 3
                                  ? 'bg-[#0D9488]'
                                  : passwordStrength.score === 2
                                    ? 'bg-[#D7FF40]'
                                    : 'bg-[#F59E0B]'
                                : 'bg-[#F5F2EB]'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-[10px] font-extrabold text-[#5B586B] shrink-0">
                        {passwordStrength.label}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {emailMode === 'signup' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="login-phone" className="block text-xs font-bold text-[#14121E] mb-1">
                      Phone / WhatsApp (Optional)
                    </label>
                    <input
                      id="login-phone"
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="studio-input text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="login-dept" className="block text-xs font-bold text-[#14121E] mb-1">
                      Department
                    </label>
                    <select
                      id="login-dept"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value as Department)}
                      className="studio-input text-xs"
                    >
                      {ACTIVATION_ALLOWED_DEPARTMENTS.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={emailLoading}
                className="studio-btn-primary w-full justify-center py-3 min-h-[46px] text-sm disabled:opacity-60"
              >
                {emailMode === 'signup' ? (
                  <>
                    <UserPlus className="w-4 h-4" />
                    {emailLoading ? 'Registering Employee ID...' : 'Create Account & Start Onboarding'}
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

            <div className="rounded-xl border border-[#14121E]/20 bg-[#F5F2EB] px-3 py-2.5 text-[11px] font-semibold text-[#5B586B]">
              <strong className="text-[#14121E]">Separate Admin Panel:</strong> Accessible strictly after signing in above with a verified Firebase Admin or Owner account.
            </div>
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
  if (raw.includes('auth/popup-blocked')) {
    return 'Browser blocked the Google sign-in popup. Allow popups for this site and tap Continue with Google again.';
  }
  if (raw.includes('auth/unauthorized-domain')) {
    return 'Add this domain under Firebase Console → Authentication → Settings → Authorized domains.';
  }
  return raw.replace(/^Firebase:\s*/i, '').slice(0, 180) || 'Authentication failed. Please try again.';
}
