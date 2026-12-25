import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Fingerprint,
  HelpCircle,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type { Department, EmployeeActivationRecord } from '../types/erp';
import {
  ACTIVATION_ALLOWED_DEPARTMENTS,
  AVATAR_TONE_PRESETS,
  buildActivationWhatsAppUrl,
  buildEmployeePingAdminMessage,
  buildFullLaunchChecklist,
  deriveEmployeeIdCode,
  getDepartmentPermissionTemplate,
  loadOnboardingExtras,
  saveOnboardingExtras,
  type AvatarToneId,
  type EmployeeOnboardingExtras,
} from '../utils/employeeActivation';
import {
  checkWebAuthnSupport,
  enrollBiometricPasskey,
  formatBiometricError,
  loadBiometricCredential,
  type WebAuthnSupportInfo,
} from '../utils/webAuthnBiometric';
import { EmployeeIdBadgeCard } from './EmployeeIdBadgeCard';
import { PWAInstallButton } from './PWAInstallButton';

interface EmployeeOnboardingGateProps {
  mode: 'verify_email' | 'pending_approval';
  userUid: string;
  userEmail: string;
  userName: string;
  emailVerified: boolean;
  activation: EmployeeActivationRecord | null;
  agencyName?: string;
  adminPhone?: string;
  authError: string | null;
  syncErrorMode: boolean;
  checkingVerify: boolean;
  resendingVerify: boolean;
  onCheckVerification: () => Promise<void>;
  onResendVerification: () => Promise<void>;
  onSaveOnboardingDetails: (patch: {
    fullName: string;
    phone: string;
    department: Department;
    onboardingCompleted: boolean;
  }) => Promise<void>;
  onRecheckAccess: () => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  onOpenPersonalWorkspace: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

const CONFETTI_PIECES = [
  { tx: '-56px', ty: '-40px', rot: '-120deg', color: '#C8FF2E' },
  { tx: '48px', ty: '-48px', rot: '160deg', color: '#7C3AED' },
  { tx: '-24px', ty: '-64px', rot: '-90deg', color: '#0D9488' },
  { tx: '22px', ty: '-60px', rot: '110deg', color: '#FF5C35' },
  { tx: '-72px', ty: '-12px', rot: '-180deg', color: '#FACC15' },
  { tx: '70px', ty: '-16px', rot: '190deg', color: '#3B82F6' },
];

export function EmployeeOnboardingGate({
  mode,
  userUid,
  userEmail,
  userName,
  emailVerified,
  activation,
  agencyName = 'Desi Muchads',
  adminPhone = '',
  authError,
  syncErrorMode,
  checkingVerify,
  resendingVerify,
  onCheckVerification,
  onResendVerification,
  onSaveOnboardingDetails,
  onRecheckAccess,
  onGoogleSignIn,
  onOpenPersonalWorkspace,
  onSignOut,
}: EmployeeOnboardingGateProps) {
  const employeeCode = activation?.employeeCode || deriveEmployeeIdCode(userUid || userEmail);
  const [fullName, setFullName] = useState(activation?.fullName || userName || '');
  const [phone, setPhone] = useState(activation?.phone || '');
  const [department, setDepartment] = useState<Department>(
    activation?.department || 'Account Mgmt',
  );
  const [extras, setExtras] = useState<EmployeeOnboardingExtras>(() =>
    loadOnboardingExtras(userEmail),
  );
  const [savingDetails, setSavingDetails] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [faqOpen, setFaqOpen] = useState<'verify' | 'link' | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [showCelebrate, setShowCelebrate] = useState(false);
  const [bioSupport, setBioSupport] = useState<WebAuthnSupportInfo | null>(null);
  const [bioBusy, setBioBusy] = useState(false);
  const [bioNote, setBioNote] = useState<string | null>(null);
  const prevVerifiedRef = useRef(emailVerified);
  const lastAutoCheckRef = useRef(0);

  useEffect(() => {
    if (!activation) return;
    if (activation.fullName) setFullName(activation.fullName);
    if (activation.phone) setPhone(activation.phone);
    if (activation.department) setDepartment(activation.department);
  }, [activation]);

  // Load device-local extras & check WebAuthn biometric readiness
  useEffect(() => {
    if (!userEmail) return;
    const loaded = loadOnboardingExtras(userEmail);
    const cred = loadBiometricCredential(userEmail);
    setExtras({ ...loaded, bioReady: Boolean(cred) });
    void checkWebAuthnSupport().then(setBioSupport);
  }, [userEmail]);

  // Trigger celebratory burst when email transitions to verified
  useEffect(() => {
    if (!prevVerifiedRef.current && emailVerified) {
      setShowCelebrate(true);
      const timer = window.setTimeout(() => setShowCelebrate(false), 1100);
      prevVerifiedRef.current = emailVerified;
      return () => window.clearTimeout(timer);
    }
    prevVerifiedRef.current = emailVerified;
    return undefined;
  }, [emailVerified]);

  // Auto-recheck email verification on tab return / window focus (debounced)
  useEffect(() => {
    if (mode !== 'verify_email' || emailVerified) return undefined;
    const triggerCheck = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastAutoCheckRef.current < 8000 || checkingVerify) return;
      lastAutoCheckRef.current = now;
      void onCheckVerification();
    };
    window.addEventListener('focus', triggerCheck);
    document.addEventListener('visibilitychange', triggerCheck);
    return () => {
      window.removeEventListener('focus', triggerCheck);
      document.removeEventListener('visibilitychange', triggerCheck);
    };
  }, [mode, emailVerified, checkingVerify, onCheckVerification]);

  // Resend cooldown timer
  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  const deptTemplate = useMemo(
    () => getDepartmentPermissionTemplate(department),
    [department],
  );

  const checklist = useMemo(
    () =>
      buildFullLaunchChecklist({
        accountCreated: true,
        emailVerified,
        profileConfirmed: Boolean(activation?.onboardingCompleted),
        bioReady: extras.bioReady,
        handbookAccepted: Boolean(extras.handbookAcceptedAt),
        isApproved: activation?.status === 'approved',
      }),
    [emailVerified, activation?.onboardingCompleted, activation?.status, extras.bioReady, extras.handbookAcceptedAt],
  );

  const updateExtras = (patch: Partial<EmployeeOnboardingExtras>) => {
    setExtras((prev) => {
      const next = { ...prev, ...patch };
      if (userEmail) saveOnboardingExtras(userEmail, next);
      return next;
    });
  };

  const handleEnableBiometric = async () => {
    setBioNote(null);
    setBioBusy(true);
    try {
      await enrollBiometricPasskey({
        userEmail,
        displayName: fullName.trim() || userName || userEmail,
        portalLockEnabled: true,
      });
      updateExtras({ bioReady: true });
      setBioNote('Face ID / Fingerprint ready for mobile Bio Time In.');
    } catch (err) {
      setBioNote(formatBiometricError(err));
    } finally {
      setBioBusy(false);
    }
  };

  const handleResendClick = async () => {
    if (resendCooldown > 0) return;
    await onResendVerification();
    setResendCooldown(30);
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setDetailsError(null);
    if (fullName.trim().length < 2) {
      setDetailsError('Please enter your full name.');
      return;
    }
    setSavingDetails(true);
    setSavedFeedback(false);
    try {
      saveOnboardingExtras(userEmail, extras);
      await onSaveOnboardingDetails({
        fullName: fullName.trim(),
        phone: phone.trim(),
        department,
        onboardingCompleted: true,
      });
      setSavedFeedback(true);
      setShowCelebrate(true);
      window.setTimeout(() => setShowCelebrate(false), 900);
      window.setTimeout(() => setSavedFeedback(false), 2800);
    } catch (err) {
      setDetailsError(
        err instanceof Error ? err.message : 'Could not save onboarding details right now.',
      );
    } finally {
      setSavingDetails(false);
    }
  };

  const pingAdminMessage = buildEmployeePingAdminMessage({
    fullName: fullName.trim() || userName || userEmail,
    employeeCode,
    email: userEmail,
    department,
    emailVerified,
  });
  const pingAdminUrl = buildActivationWhatsAppUrl(adminPhone, pingAdminMessage);

  const badgeStatusLabel =
    activation?.status === 'rejected'
      ? 'Declined'
      : activation?.status === 'approved'
        ? 'Active Employee'
        : emailVerified
          ? 'Email Verified'
          : 'Pending Approval';

  return (
    <main
      className="flex-1 px-4 py-6 sm:py-10 pb-28 sm:pb-12 max-w-6xl w-full mx-auto studio-onboard-reveal"
      data-testid={mode === 'verify_email' ? 'verify-email-screen' : 'access-pending-screen'}
    >
      {/* Celebration burst overlay */}
      {showCelebrate && (
        <div
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center"
          aria-hidden="true"
        >
          <div className="relative flex items-center justify-center">
            <div className="h-24 w-24 rounded-full border-4 border-[#0D9488] studio-celebrate-ring" />
            {CONFETTI_PIECES.map((piece, idx) => (
              <span
                key={idx}
                className="absolute h-3 w-3 rounded-sm studio-confetti-dot"
                style={
                  {
                    backgroundColor: piece.color,
                    '--tx': piece.tx,
                    '--ty': piece.ty,
                    '--rot': piece.rot,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        </div>
      )}

      {/* Split Studio Welcome Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Left Column: Welcome Hero + Digital Pass + Role Preview + Install */}
        <div className="lg:col-span-5 space-y-4">
          <div className="studio-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--studio-muted)]">
              {syncErrorMode ? (
                <>
                  <AlertTriangle className="w-4 h-4 text-[#E11D48] shrink-0" />
                  <span className="text-[#E11D48]">Access Sync Interrupted</span>
                </>
              ) : mode === 'verify_email' ? (
                <>
                  <Mail className="w-4 h-4 text-[var(--studio-accent)] shrink-0" />
                  <span>Step 2 of 6 · Verify Email</span>
                </>
              ) : activation?.status === 'rejected' ? (
                <>
                  <Lock className="w-4 h-4 text-[#E11D48] shrink-0" />
                  <span className="text-[#E11D48]">Request Declined</span>
                </>
              ) : (
                <>
                  <Clock className="w-4 h-4 text-[var(--studio-teal)] shrink-0" />
                  <span>Live Listener Active · Auto-Unlocks on Approval</span>
                </>
              )}
            </div>

            <div className="space-y-2">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--studio-ink)] leading-[1.12]">
                {syncErrorMode
                  ? 'Could not reach workspace permissions'
                  : mode === 'verify_email'
                    ? `Welcome to ${agencyName}`
                    : activation?.status === 'rejected'
                      ? 'Activation request needs attention'
                      : 'Your pass is registered & live in Admin'}
              </h1>
              <p className="text-sm text-[var(--studio-muted)] leading-relaxed">
                {syncErrorMode ? (
                  <>
                    Signed in as <strong className="text-[var(--studio-ink)]">{userEmail}</strong>.{' '}
                    {authError || 'Temporary network or permission sync error.'}
                  </>
                ) : mode === 'verify_email' ? (
                  <>
                    Click the verification link sent to{' '}
                    <strong className="text-[var(--studio-ink)]">{userEmail}</strong>. Return to
                    this tab and we will advance your onboarding automatically.
                  </>
                ) : activation?.status === 'rejected' ? (
                  <>
                    Your request for <strong className="text-[var(--studio-ink)]">{userEmail}</strong>{' '}
                    was declined by Admin. Review the note below or message the Owner to re-activate.
                  </>
                ) : (
                  <>
                    Keep this tab open — your dashboard unlocks automatically the moment the Owner
                    clicks Approve for <strong className="text-[var(--studio-ink)]">{employeeCode}</strong>.
                  </>
                )}
              </p>
            </div>

            {/* Admin Decline Reason */}
            {activation?.status === 'rejected' && activation.adminNote && (
              <div className="rounded-xl border border-[#E11D48] bg-[#FFE4E6] px-3.5 py-3 text-xs text-[#9F1239] space-y-1">
                <div className="font-extrabold">Admin Note</div>
                <p className="leading-relaxed">{activation.adminNote}</p>
              </div>
            )}

            {/* Digital Employee ID Pass */}
            <EmployeeIdBadgeCard
              employeeCode={employeeCode}
              fullName={fullName || userName || 'Team Member'}
              preferredName={extras.preferredName}
              email={userEmail}
              department={department}
              authProvider={activation?.authProvider ?? 'password'}
              statusLabel={badgeStatusLabel}
              avatarTone={extras.avatarTone}
              skills={extras.skills}
              agencyName={agencyName}
            />

            {/* Ping Admin + Desktop Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={pingAdminUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--studio-border-soft)] bg-[var(--studio-well)] px-3.5 py-2.5 min-h-[42px] text-xs font-bold text-[var(--studio-ink)] hover:border-[var(--studio-ink)] transition whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 text-[var(--studio-teal)] shrink-0" />
                Ping Admin on WhatsApp
              </a>
              <PWAInstallButton />
            </div>
          </div>

          {/* Role Unlock Preview Strip */}
          <div className="studio-card-sm p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--studio-ink)]">
                <Sparkles className="w-3.5 h-3.5 text-[var(--studio-accent)] shrink-0" />
                Unlocks for {deptTemplate.label}
              </div>
              <span className="text-[11px] font-semibold text-[var(--studio-muted)] tabular-nums">
                {deptTemplate.sections.length} modules
              </span>
            </div>
            <p className="text-xs text-[var(--studio-muted)] leading-relaxed">
              {deptTemplate.summary}
            </p>
            <div className="text-xs font-medium text-[var(--studio-ink)] leading-relaxed">
              {deptTemplate.previewModules.join(' · ')}
            </div>
          </div>
        </div>

        {/* Right Column: 6-Step Launch Checklist + Profile & Biometric Setup + FAQ */}
        <div className="lg:col-span-7 space-y-4">
          {/* 6-Step Interactive Launch Progress */}
          <section className="studio-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[var(--studio-accent)] shrink-0" />
                <h2 className="font-display text-base sm:text-lg font-extrabold text-[var(--studio-ink)]">
                  Day-1 Launch Checklist
                </h2>
              </div>
              <span className="font-mono text-xs font-extrabold tabular-nums text-[var(--studio-teal)]">
                {checklist.completedCount}/{checklist.steps.length} · {checklist.percent}%
              </span>
            </div>

            <div className="h-2 w-full rounded-full bg-[var(--studio-well)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${checklist.percent}%`,
                  backgroundColor: 'var(--studio-teal)',
                }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {checklist.steps.map((step, idx) => (
                <div
                  key={step.id}
                  className={`rounded-xl border px-3 py-2.5 flex items-start gap-2.5 transition ${
                    step.done
                      ? 'border-[#0D9488]/60 bg-[#0D9488]/10'
                      : step.active
                        ? 'border-[var(--studio-accent)] bg-[var(--studio-soft)]'
                        : 'border-[var(--studio-border-soft)] bg-[var(--studio-surface)]'
                  }`}
                >
                  <div
                    className={`h-6 w-6 rounded-full flex items-center justify-center text-[11px] font-extrabold shrink-0 mt-0.5 ${
                      step.done
                        ? 'bg-[#0D9488] text-white'
                        : step.active
                          ? 'bg-[var(--studio-accent)] text-[var(--studio-accent-fg)]'
                          : 'bg-[var(--studio-well)] text-[var(--studio-muted)]'
                    }`}
                  >
                    {step.done ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--studio-ink)] leading-snug">
                      {step.label}
                      {step.optional && !step.done && (
                        <span className="ml-1 font-normal text-[var(--studio-muted)]">(Optional)</span>
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--studio-muted)] mt-0.5 leading-snug">
                      {step.description}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Profile, Avatar Tone, Biometrics & Handbook Form */}
          {activation?.status !== 'rejected' && (
            <form onSubmit={handleSaveDetails} className="studio-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base sm:text-lg font-extrabold text-[var(--studio-ink)]">
                    Complete Your Profile &amp; Pass
                  </h2>
                  <p className="text-xs text-[var(--studio-muted)] mt-0.5">
                    Contact info syncs live to Admin; badge theme and skills stay ready on this device.
                  </p>
                </div>
                {activation?.onboardingCompleted && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--studio-teal)]">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    Synced to Admin
                  </span>
                )}
              </div>

              {detailsError && (
                <div className="rounded-xl border border-[#E11D48] bg-[#FFE4E6] px-3 py-2 text-xs font-bold text-[#9F1239]">
                  {detailsError}
                </div>
              )}

              {/* Avatar Color Tone Picker */}
              <div className="flex flex-wrap items-center justify-between gap-3 py-2 border-y border-[var(--studio-border-soft)]">
                <span className="text-xs font-bold text-[var(--studio-ink)]">ID Pass Accent</span>
                <div className="flex items-center gap-2">
                  {AVATAR_TONE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      title={preset.label}
                      aria-label={`Select ${preset.label} pass color`}
                      onClick={() => updateExtras({ avatarTone: preset.id as AvatarToneId })}
                      className={`h-7 w-7 rounded-full border-2 transition ${
                        extras.avatarTone === preset.id
                          ? 'border-[var(--studio-ink)] scale-110'
                          : 'border-transparent opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: preset.bg }}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="onboard-name" className="block text-xs font-bold text-[var(--studio-ink)] mb-1">
                    Full Name *
                  </label>
                  <input
                    id="onboard-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="studio-input text-xs"
                    placeholder="Your full name"
                  />
                </div>
                <div>
                  <label htmlFor="onboard-pref" className="block text-xs font-bold text-[var(--studio-ink)] mb-1">
                    Preferred / Badge Name
                  </label>
                  <input
                    id="onboard-pref"
                    type="text"
                    value={extras.preferredName}
                    onChange={(e) => updateExtras({ preferredName: e.target.value })}
                    className="studio-input text-xs"
                    placeholder="Nickname or display name"
                  />
                </div>
                <div>
                  <label htmlFor="onboard-phone" className="block text-xs font-bold text-[var(--studio-ink)] mb-1">
                    Phone / WhatsApp
                  </label>
                  <input
                    id="onboard-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="studio-input text-xs"
                    placeholder="+91 98765 43210"
                  />
                </div>
                <div>
                  <label htmlFor="onboard-dept" className="block text-xs font-bold text-[var(--studio-ink)] mb-1">
                    Department
                  </label>
                  <select
                    id="onboard-dept"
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
                <div>
                  <label htmlFor="onboard-skills" className="block text-xs font-bold text-[var(--studio-ink)] mb-1">
                    Skills &amp; Tools
                  </label>
                  <input
                    id="onboard-skills"
                    type="text"
                    value={extras.skills}
                    onChange={(e) => updateExtras({ skills: e.target.value })}
                    className="studio-input text-xs"
                    placeholder="Premiere Pro, Meta Ads, Figma"
                  />
                </div>
                <div>
                  <label htmlFor="onboard-emergency" className="block text-xs font-bold text-[var(--studio-ink)] mb-1">
                    Emergency Contact
                  </label>
                  <input
                    id="onboard-emergency"
                    type="text"
                    value={extras.emergencyContact}
                    onChange={(e) => updateExtras({ emergencyContact: e.target.value })}
                    className="studio-input text-xs"
                    placeholder="Name · Phone number"
                  />
                </div>
              </div>

              {/* Quick Mobile Biometric Setup Row */}
              <div className="rounded-xl border border-[var(--studio-border-soft)] bg-[var(--studio-well)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Fingerprint className="w-5 h-5 text-[var(--studio-teal)] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--studio-ink)]">
                      {extras.bioReady
                        ? 'Biometric Check-In Enabled on This Device'
                        : 'Ready Your Phone for Bio Time In'}
                    </div>
                    <div className="text-[11px] text-[var(--studio-muted)] mt-0.5 leading-snug">
                      {bioNote ||
                        (bioSupport?.platformAvailable
                          ? 'Register Face ID, Touch ID, or Fingerprint for fast attendance verification.'
                          : bioSupport?.reason || 'Optional — works on HTTPS phones & laptops with biometric sensors.')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={bioBusy || !bioSupport?.supported}
                  onClick={() => void handleEnableBiometric()}
                  className="studio-btn-outline px-3 py-2 min-h-[38px] text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {bioBusy ? 'Verifying...' : extras.bioReady ? 'Re-register' : 'Enable Biometrics'}
                </button>
              </div>

              {/* Agency Handbook Acknowledgement */}
              <label className="flex items-start gap-2.5 rounded-xl border border-[var(--studio-border-soft)] p-3 cursor-pointer hover:bg-[var(--studio-well)]/60 transition">
                <input
                  type="checkbox"
                  checked={Boolean(extras.handbookAcceptedAt)}
                  onChange={(e) =>
                    updateExtras({
                      handbookAcceptedAt: e.target.checked ? new Date().toISOString() : null,
                    })
                  }
                  className="mt-0.5 h-4 w-4 accent-[#0D9488] shrink-0"
                />
                <span className="text-xs text-[var(--studio-ink)] leading-relaxed">
                  <strong>Agency Handbook Sign-Off:</strong> I understand shift Time In / Out
                  tracking, leave request rules, and strict client asset confidentiality.
                  {extras.handbookAcceptedAt && (
                    <span className="block text-[11px] font-semibold text-[var(--studio-teal)] mt-0.5">
                      Signed {new Date(extras.handbookAcceptedAt).toLocaleDateString()}
                    </span>
                  )}
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-[var(--studio-muted)]">
                  Passwords stay encrypted inside Firebase Auth — Admin never sees them.
                </span>
                <button
                  type="submit"
                  disabled={savingDetails}
                  className="studio-btn-primary px-4 py-2.5 min-h-[42px] text-xs disabled:opacity-60"
                >
                  {savingDetails ? (
                    'Saving...'
                  ) : savedFeedback ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Saved &amp; Ready
                    </>
                  ) : activation?.onboardingCompleted ? (
                    'Update Profile'
                  ) : (
                    'Save & Mark Ready'
                  )}
                </button>
              </div>
            </form>
          )}

          {/* Desktop Action Strip */}
          <div className="hidden sm:flex flex-wrap items-center gap-2.5">
            {mode === 'verify_email' ? (
              <>
                <button
                  type="button"
                  disabled={checkingVerify}
                  onClick={() => void onCheckVerification()}
                  className="studio-btn-primary px-4 py-2.5 min-h-[42px] text-xs"
                >
                  <RefreshCw className={`w-4 h-4 ${checkingVerify ? 'animate-spin' : ''}`} />
                  {checkingVerify ? 'Checking...' : 'Check Verification Now'}
                </button>
                <button
                  type="button"
                  disabled={resendingVerify || resendCooldown > 0}
                  onClick={() => void handleResendClick()}
                  className="studio-btn-outline px-4 py-2.5 min-h-[42px] text-xs disabled:opacity-60"
                >
                  {resendingVerify
                    ? 'Sending...'
                    : resendCooldown > 0
                      ? `Resend in ${resendCooldown}s`
                      : 'Resend Link'}
                </button>
                <button
                  type="button"
                  onClick={() => void onGoogleSignIn()}
                  className="studio-btn-pop px-4 py-2.5 min-h-[42px] text-xs"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Use Google Instead
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void onRecheckAccess()}
                  className="studio-btn-primary px-4 py-2.5 min-h-[42px] text-xs"
                >
                  <RefreshCw className="w-4 h-4" />
                  {syncErrorMode ? 'Retry Sync' : 'Re-check Approval'}
                </button>
                <button
                  type="button"
                  onClick={() => void onOpenPersonalWorkspace()}
                  className="studio-btn-outline px-4 py-2.5 min-h-[42px] text-xs"
                >
                  Open Personal Workspace
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="studio-btn-outline px-4 py-2.5 min-h-[42px] text-xs ml-auto"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>

          {/* Troubleshooting Accordion */}
          <section className="studio-card-sm divide-y divide-[var(--studio-border-soft)] overflow-hidden">
            <button
              type="button"
              onClick={() => setFaqOpen((v) => (v === 'verify' ? null : 'verify'))}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left text-xs font-bold text-[var(--studio-ink)] hover:bg-[var(--studio-well)]/60 transition"
            >
              <span className="inline-flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-[var(--studio-muted)] shrink-0" />
                Didn&apos;t receive the verification email?
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[var(--studio-muted)] transition-transform ${
                  faqOpen === 'verify' ? 'rotate-180' : ''
                }`}
              />
            </button>
            {faqOpen === 'verify' && (
              <div className="px-4 pb-3.5 text-xs text-[var(--studio-muted)] leading-relaxed">
                Check your Spam, Junk, or Promotions folder for a message from Firebase Auth. Wait
                for the resend timer, then tap <strong>Resend Link</strong>. For instant activation
                with no inbox step, tap <strong>Use Google Instead</strong>.
              </div>
            )}

            <button
              type="button"
              onClick={() => setFaqOpen((v) => (v === 'link' ? null : 'link'))}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left text-xs font-bold text-[var(--studio-ink)] hover:bg-[var(--studio-well)]/60 transition"
            >
              <span className="inline-flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-[var(--studio-muted)] shrink-0" />
                Why is login or biometrics blocked on this link?
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[var(--studio-muted)] transition-transform ${
                  faqOpen === 'link' ? 'rotate-180' : ''
                }`}
              />
            </button>
            {faqOpen === 'link' && (
              <div className="px-4 pb-3.5 text-xs text-[var(--studio-muted)] leading-relaxed">
                Always open the shared live HTTPS workspace link directly in Chrome or Safari (not
                inside an embedded preview frame or in-app browser). If a link shows a deployment
                protection screen, ask the Owner for the public share URL.
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Compact Sticky Mobile Action Bar */}
      <div className="sm:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--studio-border-soft)] bg-[var(--studio-surface)]/95 studio-glass-bar px-3 py-2.5 flex items-center gap-2">
        {mode === 'verify_email' ? (
          <button
            type="button"
            disabled={checkingVerify}
            onClick={() => void onCheckVerification()}
            className="studio-btn-primary flex-1 py-2.5 min-h-[44px] text-xs"
          >
            <RefreshCw className={`w-4 h-4 ${checkingVerify ? 'animate-spin' : ''}`} />
            {checkingVerify ? 'Checking...' : 'Check Verified'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void onRecheckAccess()}
            className="studio-btn-primary flex-1 py-2.5 min-h-[44px] text-xs"
          >
            <RefreshCw className="w-4 h-4" />
            {syncErrorMode ? 'Retry Sync' : 'Check Approval'}
          </button>
        )}
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="studio-btn-outline px-3.5 py-2.5 min-h-[44px] text-xs"
          aria-label="Sign out"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </main>
  );
}
