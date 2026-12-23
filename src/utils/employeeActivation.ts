import type {
  Department,
  EmployeeActivationRecord,
  EmployeeAuthProvider,
  WorkspaceRoleType,
} from '../types/erp';

export const ACTIVATION_ALLOWED_DEPARTMENTS: Department[] = [
  'Strategy',
  'Paid Media',
  'Creative',
  'Account Mgmt',
  'Analytics',
  'Development',
];

export const DEFAULT_ACTIVATION_DEPARTMENT: Department = 'Account Mgmt';
export const PENDING_ACTIVATION_STORAGE_KEY = 'dm_pending_employee_activation_v1';

/**
 * Generates a deterministic Employee ID code (`DM-EMP-XXXX`) from a stable seed
 * such as Firebase UID or normalized email, matching the repo's DM-CL / DM-PL convention.
 */
export function deriveEmployeeIdCode(seed: string): string {
  const clean = (seed || 'dm-emp').trim().toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i += 1) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = 1000 + (Math.abs(hash) % 9000);
  return `DM-EMP-${num}`;
}

/**
 * Generates a collision-safe Employee ID (`DM-EMP-XXXX`).
 * When `seed` is provided and unused, returns the deterministic code for that user.
 */
export function generateEmployeeIdCode(
  existingCodes: Iterable<string> = [],
  seed?: string,
): string {
  const taken = new Set<string>();
  for (const code of existingCodes) {
    if (code) taken.add(code.trim().toUpperCase());
  }

  if (seed && seed.trim()) {
    const derived = deriveEmployeeIdCode(seed);
    if (!taken.has(derived)) return derived;
  }

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const num = Math.floor(1000 + Math.random() * 9000);
    const candidate = `DM-EMP-${num}`;
    if (!taken.has(candidate)) return candidate;
  }

  const tail = String(Date.now()).slice(-5);
  return `DM-EMP-${tail}`;
}

export function normalizeEmployeeCode(raw: string | undefined, fallbackSeed: string): string {
  const cleaned = (raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 40);
  if (cleaned.length >= 3) return cleaned;
  return deriveEmployeeIdCode(fallbackSeed);
}

export function sanitizeDepartment(raw: string | undefined): Department {
  const trimmed = (raw ?? '').trim();
  const validSet = new Set<string>([...ACTIVATION_ALLOWED_DEPARTMENTS, 'Account Management']);
  if (validSet.has(trimmed)) {
    return trimmed as Department;
  }
  return DEFAULT_ACTIVATION_DEPARTMENT;
}

export interface PasswordStrengthInfo {
  score: 0 | 1 | 2 | 3;
  label: 'Too short' | 'Weak' | 'Good' | 'Strong';
}

export function getPasswordStrength(password: string): PasswordStrengthInfo {
  const len = password.length;
  if (len === 0 || len < 6) {
    return { score: 0, label: 'Too short' };
  }
  let points = 0;
  if (len >= 8) points += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) points += 1;
  if (/\d/.test(password)) points += 1;
  if (/[^A-Za-z0-9]/.test(password)) points += 1;

  if (points >= 3 && len >= 8) {
    return { score: 3, label: 'Strong' };
  }
  if (points >= 2) {
    return { score: 2, label: 'Good' };
  }
  return { score: 1, label: 'Weak' };
}

export interface SignupValidationResult {
  valid: boolean;
  error?: string;
}

export function validateEmployeeSignupInputs(input: {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
}): SignupValidationResult {
  const name = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;
  const phone = (input.phone ?? '').trim();

  if (name.length < 2) {
    return { valid: false, error: 'Please enter your full name (at least 2 characters).' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { valid: false, error: 'Please enter a valid work email address.' };
  }
  if (password.length < 6) {
    return { valid: false, error: 'Password must be at least 6 characters long.' };
  }
  if (phone && phone.replace(/\D/g, '').length < 7) {
    return { valid: false, error: 'Please enter a valid phone/WhatsApp number or leave it blank.' };
  }
  return { valid: true };
}

export interface BuildActivationInput {
  ownerId: string;
  uid: string;
  employeeCode?: string;
  fullName: string;
  email: string;
  phone?: string;
  department?: string;
  authProvider: EmployeeAuthProvider;
  emailVerified: boolean;
  onboardingCompleted?: boolean;
}

/**
 * Builds a strictly safe EmployeeActivationRecord payload with zero secrets.
 * Passwords remain exclusively inside Firebase Auth and are never copied here.
 */
export function buildSafeActivationPayload(
  input: BuildActivationInput,
): Omit<EmployeeActivationRecord, 'createdAtMs' | 'updatedAtMs'> {
  const emailLower = input.email.trim().toLowerCase().slice(0, 160);
  const uidClean = input.uid.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const ownerClean = input.ownerId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const employeeCode = normalizeEmployeeCode(input.employeeCode, uidClean || emailLower);

  return {
    ownerId: ownerClean || 'desi_muchads_hq',
    uid: uidClean,
    employeeCode,
    fullName: (input.fullName.trim() || emailLower.split('@')[0] || 'New Employee').slice(0, 120),
    email: emailLower,
    phone: (input.phone ?? '').trim().slice(0, 40),
    department: sanitizeDepartment(input.department),
    authProvider: input.authProvider,
    passwordSet: input.authProvider === 'password',
    emailVerified: Boolean(input.emailVerified),
    onboardingCompleted: Boolean(input.onboardingCompleted),
    status: 'pending_approval',
    assignedRole: '',
    adminNote: '',
  };
}

export interface OnboardingChecklistStep {
  id: 'account' | 'verify_email' | 'profile' | 'admin_approval';
  label: string;
  description: string;
  done: boolean;
  active: boolean;
}

export function buildOnboardingChecklist(params: {
  accountCreated: boolean;
  emailVerified: boolean;
  profileConfirmed: boolean;
  isApproved: boolean;
}): { steps: OnboardingChecklistStep[]; completedCount: number; percent: number } {
  const rawSteps = [
    {
      id: 'account' as const,
      label: 'Account & Employee ID Registered',
      description: 'Your login email, auth credentials, and Employee ID are created.',
      done: params.accountCreated,
    },
    {
      id: 'verify_email' as const,
      label: 'Verify Work Email',
      description: 'Click the verification link in your inbox (automatic for Google Sign-In).',
      done: params.emailVerified,
    },
    {
      id: 'profile' as const,
      label: 'Confirm Onboarding Contact Details',
      description: 'Verify your WhatsApp phone number and department for the Admin roster.',
      done: params.profileConfirmed,
    },
    {
      id: 'admin_approval' as const,
      label: 'Admin Panel Activation',
      description: 'Owner activates your Employee ID and assigns your workspace sections.',
      done: params.isApproved,
    },
  ];

  const firstPendingIndex = rawSteps.findIndex((s) => !s.done);
  const steps: OnboardingChecklistStep[] = rawSteps.map((s, idx) => ({
    ...s,
    active: idx === firstPendingIndex,
  }));
  const completedCount = steps.filter((s) => s.done).length;
  const percent = Math.round((completedCount / steps.length) * 100);
  return { steps, completedCount, percent };
}

export function getAuthCredentialBadgeText(record: {
  authProvider: EmployeeAuthProvider;
  passwordSet: boolean;
}): string {
  if (record.authProvider === 'password' && record.passwordSet) {
    return 'Email + Password Set (Protected)';
  }
  if (record.authProvider === 'google') {
    return 'Google Sign-In (Verified OAuth)';
  }
  return 'Firebase Auth Account';
}

export function buildActivationWelcomeMessage(params: {
  fullName: string;
  employeeCode: string;
  email: string;
  agencyName: string;
  roleLabel: string;
  appUrl: string;
  authProvider: EmployeeAuthProvider;
}): string {
  const signInMethodLine =
    params.authProvider === 'password'
      ? `Sign in with your registered email (${params.email}) and the password you set during signup. If you ever forget it, ask Admin for a reset link or tap "Forgot password?".`
      : `Sign in with Google using ${params.email}.`;

  return [
    `Hi ${params.fullName},`,
    '',
    `Welcome to ${params.agencyName}! Your Employee ID is active.`,
    `Employee ID: ${params.employeeCode}`,
    `Registered Email: ${params.email}`,
    `Role: ${params.roleLabel}`,
    '',
    signInMethodLine,
    params.appUrl ? `Workspace Link: ${params.appUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildActivationWhatsAppUrl(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const encoded = encodeURIComponent(message);
  if (digits.length >= 10) {
    const normalized = digits.length === 10 ? `91${digits}` : digits;
    return `https://wa.me/${normalized}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

export function formatAssignedRoleLabel(role: WorkspaceRoleType | ''): string {
  if (role === 'owner') return 'Owner / Co-Owner';
  if (role === 'account_manager') return 'Manager (Legacy)';
  if (role === 'creative_media') return 'Employee';
  if (role === 'client_viewer') return 'Client Viewer';
  return 'Pending Role';
}
