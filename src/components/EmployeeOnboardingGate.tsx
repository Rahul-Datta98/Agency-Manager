import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { Department, EmployeeActivationRecord } from '../types/erp';
import {
  ACTIVATION_ALLOWED_DEPARTMENTS,
  buildOnboardingChecklist,
  deriveEmployeeIdCode,
  getAuthCredentialBadgeText,
} from '../utils/employeeActivation';

interface EmployeeOnboardingGateProps {
  mode: 'verify_email' | 'pending_approval';
  userUid: string;
  userEmail: string;
  userName: string;
  emailVerified: boolean;
  activation: EmployeeActivationRecord | null;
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

export function EmployeeOnboardingGate({
  mode,
  userUid,
  userEmail,
  userName,
  emailVerified,
  activation,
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
  const [savingDetails, setSavingDetails] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  useEffect(() => {
    if (!activation) return;
    if (activation.fullName) setFullName(activation.fullName);
    if (activation.phone) setPhone(activation.phone);
    if (activation.department) setDepartment(activation.department);
  }, [activation]);

  const checklist = buildOnboardingChecklist({
    accountCreated: true,
    emailVerified,
    profileConfirmed: Boolean(activation?.onboardingCompleted),
    isApproved: activation?.status === 'approved',
  });

  const handleCopyEmployeeId = async () => {
    try {
      await navigator.clipboard.writeText(employeeCode);
    } catch {
      // ignore clipboard fallback
    }
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 2000);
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
      await onSaveOnboardingDetails({
        fullName: fullName.trim(),
        phone: phone.trim(),
        department,
        onboardingCompleted: true,
      });
      setSavedFeedback(true);
      window.setTimeout(() => setSavedFeedback(false), 3000);
    } catch (err) {
      setDetailsError(
        err instanceof Error ? err.message : 'Could not save onboarding details right now.',
      );
    } finally {
      setSavingDetails(false);
    }
  };

  const authBadge = getAuthCredentialBadgeText({
    authProvider: activation?.authProvider ?? 'password',
    passwordSet: activation?.passwordSet ?? true,
  });

  return (
    <main
      className="flex-1 px-4 py-8 sm:py-12 max-w-3xl w-full mx-auto space-y-5"
      data-testid={mode === 'verify_email' ? 'verify-email-screen' : 'access-pending-screen'}
    >
      <div className="studio-card p-5 sm:p-8 bg-white space-y-6">
        {/* Status Pill & Header */}
        <div className="space-y-3">
          {syncErrorMode ? (
            <div className="inline-flex items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] px-3 py-1.5 text-xs font-extrabold text-[#9F1239]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Could Not Verify Workspace Access</span>
            </div>
          ) : mode === 'verify_email' ? (
            <div className="inline-flex items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#FEF3C7] px-3 py-1.5 text-xs font-extrabold text-[#92400E]">
              <Mail className="w-4 h-4 shrink-0" />
              <span>New Employee Onboarding · Verify Email to Activate</span>
            </div>
          ) : activation?.status === 'rejected' ? (
            <div className="inline-flex items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] px-3 py-1.5 text-xs font-extrabold text-[#9F1239]">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Activation Request Declined — Contact Admin</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E]">
              <Clock className="w-4 h-4 shrink-0" />
              <span>Employee ID Registered · Waiting for Admin Activation</span>
            </div>
          )}

          <div className="space-y-1.5">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#14121E] leading-tight">
              {syncErrorMode
                ? 'Unable to reach Firebase permissions'
                : mode === 'verify_email'
                  ? 'Welcome to Desi Muchads! Verify your email to finish onboarding'
                  : 'Your Employee ID is sent to Admin for activation'}
            </h1>
            <p className="text-sm text-[#5B586B] leading-relaxed">
              {syncErrorMode ? (
                <>
                  Signed in as <strong className="text-[#14121E]">{userEmail}</strong>, but Firebase
                  returned an error:{' '}
                  <span className="text-[#9F1239] font-semibold">
                    {authError || 'Temporary network or permission sync error.'}
                  </span>
                </>
              ) : mode === 'verify_email' ? (
                <>
                  Your account (<strong className="text-[#14121E]">{userEmail}</strong>) and Employee
                  ID are registered. Click the verification link in your inbox, confirm your contact
                  details below, and the Admin can activate your workspace right away.
                </>
              ) : (
                <>
                  You are signed in as <strong className="text-[#14121E]">{userEmail}</strong>. Your
                  Employee ID is now visible in <em>Admin Panel → Team &amp; Role Access</em>. As
                  soon as the Owner clicks Approve, tap <strong>Re-check Access</strong> below.
                </>
              )}
            </p>
          </div>
        </div>

        {/* Assigned Employee ID Card */}
        <div className="rounded-2xl border-2 border-[#14121E] bg-[#14121E] text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[4px_4px_0_#D7FF40]">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#D7FF40]">
              <BadgeCheck className="w-3.5 h-3.5" />
              Assigned Employee ID
            </div>
            <div className="font-mono text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              {employeeCode}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-white/80">
              <span className="truncate">{userEmail}</span>
              <span className="rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-bold text-[#D7FF40]">
                {authBadge}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyEmployeeId()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#D7FF40] bg-[#D7FF40] px-4 py-2.5 min-h-[42px] text-xs font-extrabold text-[#14121E] hover:brightness-95 transition shrink-0"
          >
            {copiedId ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copiedId ? 'Copied ID' : 'Copy Employee ID'}
          </button>
        </div>

        {/* 4-Step Day-1 Onboarding Progress */}
        <div className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
              <UserCheck className="w-4 h-4 text-[#6D28D9]" />
              Employee Activation Progress
            </div>
            <span className="font-mono text-xs font-extrabold text-[#0F766E]">
              {checklist.completedCount}/{checklist.steps.length} ({checklist.percent}%)
            </span>
          </div>

          <div className="h-2.5 w-full rounded-full border border-[#14121E] bg-[#F5F2EB] overflow-hidden">
            <div
              className="h-full bg-[#0D9488] transition-all duration-300"
              style={{ width: `${checklist.percent}%` }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            {checklist.steps.map((step, idx) => (
              <div
                key={step.id}
                className={`rounded-xl border-2 p-3 flex items-start gap-2.5 ${
                  step.done
                    ? 'border-[#0D9488] bg-[#CCFBF1]/60'
                    : step.active
                      ? 'border-[#14121E] bg-[#D7FF40]/35'
                      : 'border-[#14121E]/20 bg-white'
                }`}
              >
                <div
                  className={`h-6 w-6 rounded-full border-2 border-[#14121E] flex items-center justify-center text-[11px] font-extrabold shrink-0 ${
                    step.done
                      ? 'bg-[#0D9488] text-white'
                      : step.active
                        ? 'bg-[#D7FF40] text-[#14121E]'
                        : 'bg-[#F5F2EB] text-[#5B586B]'
                  }`}
                >
                  {step.done ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#14121E] leading-snug">
                    {step.label}
                  </div>
                  <div className="text-[11px] text-[#5B586B] mt-0.5 leading-snug">
                    {step.description}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Confirm Contact & Department Onboarding Form */}
        {activation?.status !== 'rejected' && (
          <form
            onSubmit={handleSaveDetails}
            className="rounded-2xl border-2 border-[#14121E] bg-[#F5F2EB]/60 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                Confirm Your Onboarding Profile
              </div>
              {activation?.onboardingCompleted && (
                <span className="inline-flex items-center gap-1 rounded-lg border border-[#0D9488] bg-[#CCFBF1] px-2 py-0.5 text-[10px] font-extrabold text-[#0F766E]">
                  <CheckCircle2 className="w-3 h-3" />
                  Synced to Admin
                </span>
              )}
            </div>

            {detailsError && (
              <div className="rounded-xl border border-[#E11D48] bg-[#FFE4E6] px-3 py-2 text-xs font-bold text-[#9F1239]">
                {detailsError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label
                  htmlFor="onboard-name"
                  className="block text-[11px] font-bold text-[#14121E] mb-1"
                >
                  Full Name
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
                <label
                  htmlFor="onboard-phone"
                  className="block text-[11px] font-bold text-[#14121E] mb-1"
                >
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
                <label
                  htmlFor="onboard-dept"
                  className="block text-[11px] font-bold text-[#14121E] mb-1"
                >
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
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-[#5B586B]">
                Passwords stay protected inside Firebase Auth — Admin never sees plain text passwords.
              </span>
              <button
                type="submit"
                disabled={savingDetails}
                className="studio-btn-outline px-3.5 py-2 min-h-[40px] text-xs font-extrabold disabled:opacity-60"
              >
                {savingDetails ? (
                  'Saving...'
                ) : savedFeedback ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#0F766E]" />
                    Saved &amp; Ready
                  </>
                ) : activation?.onboardingCompleted ? (
                  'Update Profile Info'
                ) : (
                  'Confirm & Mark Ready'
                )}
              </button>
            </div>
          </form>
        )}

        {/* Primary Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {mode === 'verify_email' ? (
            <>
              <button
                type="button"
                disabled={checkingVerify}
                onClick={() => void onCheckVerification()}
                className="studio-btn-primary px-4 py-2.5 min-h-[42px] text-xs"
              >
                <RefreshCw className={`w-4 h-4 ${checkingVerify ? 'animate-spin' : ''}`} />
                {checkingVerify ? 'Checking...' : 'I Verified — Unlock Workspace'}
              </button>
              <button
                type="button"
                disabled={resendingVerify}
                onClick={() => void onResendVerification()}
                className="studio-btn-outline px-4 py-2.5 min-h-[42px] text-xs"
              >
                {resendingVerify ? 'Sending...' : 'Resend Verification Link'}
              </button>
              <button
                type="button"
                onClick={() => void onGoogleSignIn()}
                className="studio-btn-pop px-4 py-2.5 min-h-[42px] text-xs"
              >
                <ShieldCheck className="w-4 h-4" />
                Use Google Sign-In Instead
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
                {syncErrorMode ? 'Retry Workspace Sync' : 'Re-check Approval Status'}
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
            className="studio-btn-outline px-4 py-2.5 min-h-[42px] text-xs"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>
    </main>
  );
}
