import type {
  CalendarEvent,
  DeliverableTask,
  Department,
  EmployeeActivationRecord,
  EmployeeAuthProvider,
  EmployeeProfile,
  NavSection,
  WorkspaceRole,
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
export const ONBOARDING_EXTRAS_STORAGE_PREFIX = 'dm_onboard_extras_v1:';
export const WELCOME_TOUR_SEEN_PREFIX = 'dm_welcome_tour_seen_v1:';

export type AvatarToneId = 'violet' | 'teal' | 'coral' | 'lime' | 'cobalt' | 'slate';

export interface AvatarTonePreset {
  id: AvatarToneId;
  label: string;
  bg: string;
  fg: string;
  stripe: string;
}

export const AVATAR_TONE_PRESETS: AvatarTonePreset[] = [
  { id: 'violet', label: 'Studio Violet', bg: '#7C3AED', fg: '#FFFFFF', stripe: '#A78BFA' },
  { id: 'teal', label: 'Agency Teal', bg: '#0F766E', fg: '#FFFFFF', stripe: '#2DD4BF' },
  { id: 'coral', label: 'Flame Coral', bg: '#EA580C', fg: '#FFFFFF', stripe: '#FB923C' },
  { id: 'lime', label: 'Electric Lime', bg: '#C8FF2E', fg: '#14121E', stripe: '#A3E635' },
  { id: 'cobalt', label: 'Cobalt Blue', bg: '#1D4ED8', fg: '#FFFFFF', stripe: '#60A5FA' },
  { id: 'slate', label: 'Obsidian Ink', bg: '#14121E', fg: '#D7FF40', stripe: '#475569' },
];

export function getAvatarTonePreset(tone?: string): AvatarTonePreset {
  return AVATAR_TONE_PRESETS.find((t) => t.id === tone) ?? AVATAR_TONE_PRESETS[0];
}

export function getInitials(name: string | undefined | null): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'DM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export interface DepartmentPermissionTemplate {
  department: Department;
  label: string;
  summary: string;
  sections: NavSection[];
  previewModules: string[];
  accentHex: string;
}

export const DEPARTMENT_PERMISSION_TEMPLATES: Record<string, DepartmentPermissionTemplate> = {
  Creative: {
    department: 'Creative',
    label: 'Creative & Production',
    summary: 'Projects, shoot call sheets, calendar, team chat, time tracking & HR.',
    sections: ['deliverables', 'calendar', 'discuss', 'time', 'hr', 'knowledge'],
    previewModules: ['Projects & Call Sheets', 'Content Calendar', 'Team Discuss', 'Bio Time In/Out', 'SOP Playbooks'],
    accentHex: '#7C3AED',
  },
  'Paid Media': {
    department: 'Paid Media',
    label: 'Paid Media & Performance',
    summary: 'Campaigns, analytics, deliverables, calendar, time tracking & HR.',
    sections: ['campaigns', 'overview', 'deliverables', 'calendar', 'discuss', 'time', 'hr'],
    previewModules: ['Ad Campaigns', 'Dashboards & BI', 'Creative Requests', 'Bio Time In/Out', 'Team Discuss'],
    accentHex: '#EA580C',
  },
  'Account Mgmt': {
    department: 'Account Mgmt',
    label: 'Account Management & CRM',
    summary: 'CRM & leads, client portal, helpdesk, deliverables, calendar, time & HR.',
    sections: ['crm', 'portal', 'deliverables', 'calendar', 'discuss', 'helpdesk', 'time', 'hr'],
    previewModules: ['CRM & Call Logs', 'Client Portal', 'Deliverables', 'Helpdesk SLA', 'Bio Time In/Out'],
    accentHex: '#0F766E',
  },
  Strategy: {
    department: 'Strategy',
    label: 'Brand Strategy & Content',
    summary: 'Dashboards, CRM, campaigns, deliverables, SOPs, calendar & HR.',
    sections: ['overview', 'crm', 'campaigns', 'deliverables', 'calendar', 'discuss', 'knowledge', 'time', 'hr'],
    previewModules: ['Strategy BI', 'Client Briefs', 'Campaign Plans', 'SOP Knowledge', 'Bio Time In/Out'],
    accentHex: '#1D4ED8',
  },
  Analytics: {
    department: 'Analytics',
    label: 'Analytics & Reporting',
    summary: 'Dashboards & BI, campaigns, deliverables, time tracking & HR.',
    sections: ['overview', 'campaigns', 'deliverables', 'calendar', 'discuss', 'time', 'hr'],
    previewModules: ['Dashboards & BI', 'Ad Attribution', 'Client Reports', 'Bio Time In/Out', 'Team Discuss'],
    accentHex: '#0284C7',
  },
  Development: {
    department: 'Development',
    label: 'Web & Tech Development',
    summary: 'Deliverables, helpdesk tickets, SOPs, calendar, time tracking & HR.',
    sections: ['deliverables', 'helpdesk', 'knowledge', 'calendar', 'discuss', 'time', 'hr'],
    previewModules: ['Sprint Tasks', 'Helpdesk Tickets', 'Tech Docs & SOPs', 'Bio Time In/Out', 'Team Discuss'],
    accentHex: '#4F46E5',
  },
};

export function getDepartmentPermissionTemplate(department: string | undefined): DepartmentPermissionTemplate {
  const normalized = sanitizeDepartment(department);
  return DEPARTMENT_PERMISSION_TEMPLATES[normalized] ?? DEPARTMENT_PERMISSION_TEMPLATES['Account Mgmt'];
}

export function resolveSectionsForActivation(
  role: WorkspaceRoleType,
  department: string | undefined,
  useDepartmentTemplate = true,
): NavSection[] {
  if (role === 'owner') {
    return [
      'copilot',
      'overview',
      'calendar',
      'discuss',
      'crm',
      'sales',
      'campaigns',
      'deliverables',
      'time',
      'finance',
      'hr',
      'helpdesk',
      'knowledge',
      'portal',
      'settings',
    ];
  }
  if (role === 'client_viewer') {
    return ['portal', 'deliverables', 'helpdesk'];
  }
  if (useDepartmentTemplate) {
    return getDepartmentPermissionTemplate(department).sections;
  }
  return ['crm', 'discuss', 'time', 'calendar', 'hr'];
}

export interface EmployeeOnboardingExtras {
  preferredName: string;
  skills: string;
  emergencyContact: string;
  avatarTone: AvatarToneId;
  handbookAcceptedAt: string | null;
  bioReady: boolean;
}

export const DEFAULT_ONBOARDING_EXTRAS: EmployeeOnboardingExtras = {
  preferredName: '',
  skills: '',
  emergencyContact: '',
  avatarTone: 'violet',
  handbookAcceptedAt: null,
  bioReady: false,
};

export function loadOnboardingExtras(email: string): EmployeeOnboardingExtras {
  if (typeof window === 'undefined') return { ...DEFAULT_ONBOARDING_EXTRAS };
  const key = `${ONBOARDING_EXTRAS_STORAGE_PREFIX}${email.trim().toLowerCase()}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { ...DEFAULT_ONBOARDING_EXTRAS };
    const parsed = JSON.parse(raw) as Partial<EmployeeOnboardingExtras>;
    return {
      preferredName: String(parsed.preferredName ?? '').slice(0, 60),
      skills: String(parsed.skills ?? '').slice(0, 180),
      emergencyContact: String(parsed.emergencyContact ?? '').slice(0, 80),
      avatarTone: AVATAR_TONE_PRESETS.some((t) => t.id === parsed.avatarTone)
        ? (parsed.avatarTone as AvatarToneId)
        : 'violet',
      handbookAcceptedAt:
        typeof parsed.handbookAcceptedAt === 'string' && parsed.handbookAcceptedAt
          ? parsed.handbookAcceptedAt
          : null,
      bioReady: Boolean(parsed.bioReady),
    };
  } catch {
    return { ...DEFAULT_ONBOARDING_EXTRAS };
  }
}

export function saveOnboardingExtras(email: string, extras: EmployeeOnboardingExtras): void {
  if (typeof window === 'undefined') return;
  const key = `${ONBOARDING_EXTRAS_STORAGE_PREFIX}${email.trim().toLowerCase()}`;
  try {
    window.localStorage.setItem(key, JSON.stringify(extras));
  } catch {
    // ignore storage quota errors
  }
}

export function hasSeenWelcomeTour(email: string): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(`${WELCOME_TOUR_SEEN_PREFIX}${email.trim().toLowerCase()}`) === '1';
  } catch {
    return true;
  }
}

export function markWelcomeTourSeen(email: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${WELCOME_TOUR_SEEN_PREFIX}${email.trim().toLowerCase()}`, '1');
  } catch {
    // ignore storage errors
  }
}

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
    return (trimmed === 'Account Management' ? 'Account Mgmt' : trimmed) as Department;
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
  id: 'account' | 'verify_email' | 'profile' | 'biometric' | 'handbook' | 'admin_approval';
  label: string;
  description: string;
  done: boolean;
  active: boolean;
  optional?: boolean;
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

export function buildFullLaunchChecklist(params: {
  accountCreated: boolean;
  emailVerified: boolean;
  profileConfirmed: boolean;
  bioReady: boolean;
  handbookAccepted: boolean;
  isApproved: boolean;
}): { steps: OnboardingChecklistStep[]; completedCount: number; percent: number } {
  const rawSteps = [
    {
      id: 'account' as const,
      label: 'Account & Employee ID',
      description: 'Registered credentials & unique DM-EMP code.',
      done: params.accountCreated,
    },
    {
      id: 'verify_email' as const,
      label: 'Work Email Verified',
      description: 'Auto-detected when you return from your inbox.',
      done: params.emailVerified,
    },
    {
      id: 'profile' as const,
      label: 'Profile & Department',
      description: 'WhatsApp number, department & emergency contact.',
      done: params.profileConfirmed,
    },
    {
      id: 'biometric' as const,
      label: 'Mobile Bio Check-In',
      description: 'Optional Face ID / Fingerprint setup for Time In.',
      done: params.bioReady,
      optional: true,
    },
    {
      id: 'handbook' as const,
      label: 'Agency Handbook Sign-Off',
      description: 'Acknowledge shift timings & client confidentiality.',
      done: params.handbookAccepted,
    },
    {
      id: 'admin_approval' as const,
      label: 'Live Workspace Launch',
      description: 'Unlocks automatically once Owner clicks Approve.',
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
  department?: string;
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
    params.department ? `Department: ${params.department}` : '',
    `Registered Email: ${params.email}`,
    `Role: ${params.roleLabel}`,
    '',
    'Day-1 Checklist:',
    '1. Open the workspace link and check your assigned modules',
    '2. Complete your first Time In (Bio Check-In supported on phone)',
    '3. Review your welcome calendar check-in & starter tasks',
    '',
    signInMethodLine,
    params.appUrl ? `Workspace Link: ${params.appUrl}` : '',
  ]
    .filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''))
    .join('\n');
}

export function buildAdminVerifyNudgeMessage(params: {
  fullName: string;
  employeeCode: string;
  email: string;
  agencyName: string;
  appUrl: string;
}): string {
  return [
    `Hi ${params.fullName},`,
    '',
    `Quick reminder from ${params.agencyName} — your Employee ID (${params.employeeCode}) is almost ready!`,
    `Please click the verification link sent to ${params.email} (check Spam/Promotions too) or switch to "Continue with Google" so we can activate your account.`,
    params.appUrl ? `Link: ${params.appUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildEmployeePingAdminMessage(params: {
  fullName: string;
  employeeCode: string;
  email: string;
  department: string;
  emailVerified: boolean;
}): string {
  return [
    `Hi Admin, I just registered on Desi Muchads ERP!`,
    `Name: ${params.fullName}`,
    `Employee ID: ${params.employeeCode}`,
    `Email: ${params.email}`,
    `Department: ${params.department}`,
    `Email Verified: ${params.emailVerified ? 'Yes' : 'Pending'}`,
    `Please approve my access when you get a moment.`,
  ].join('\n');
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

export function isActivationStale(
  createdAtMs: number | undefined,
  nowMs = Date.now(),
  maxHours = 24,
): boolean {
  if (!createdAtMs || !Number.isFinite(createdAtMs)) return false;
  return nowMs - createdAtMs > maxHours * 60 * 60 * 1000;
}

export interface InviteMatchResult {
  matchedProfile: EmployeeProfile | null;
  matchedRole: WorkspaceRole | null;
  isMatched: boolean;
  label: string;
}

export function matchExistingEmployeeInvite(
  activation: Pick<EmployeeActivationRecord, 'email'>,
  employeeProfiles: EmployeeProfile[] = [],
  workspaceRoles: WorkspaceRole[] = [],
): InviteMatchResult {
  const target = activation.email.trim().toLowerCase();
  const matchedProfile =
    employeeProfiles.find((p) => (p.email || '').trim().toLowerCase() === target) ?? null;
  const matchedRole =
    workspaceRoles.find((r) => (r.email || '').trim().toLowerCase() === target) ?? null;

  if (matchedProfile && matchedRole) {
    return { matchedProfile, matchedRole, isMatched: true, label: 'Matched Employee & Invite' };
  }
  if (matchedProfile) {
    return { matchedProfile, matchedRole: null, isMatched: true, label: 'Matched Employee Roster' };
  }
  if (matchedRole) {
    return { matchedProfile: null, matchedRole, isMatched: true, label: 'Matched Team Invite' };
  }
  return { matchedProfile: null, matchedRole: null, isMatched: false, label: '' };
}

export function computeActivationReadiness(
  act: EmployeeActivationRecord,
  options?: { isMatched?: boolean },
): { readyCount: number; total: number; percent: number; flags: string[] } {
  const flags: string[] = [];
  let readyCount = 1; // account registered
  if (act.emailVerified) {
    readyCount += 1;
    flags.push('Verified');
  }
  if (act.phone && act.phone.replace(/\D/g, '').length >= 7) {
    readyCount += 1;
    flags.push('Phone');
  }
  if (act.onboardingCompleted) {
    readyCount += 1;
    flags.push('Profile ready');
  }
  if (options?.isMatched) {
    flags.push('Matched invite');
  }
  const total = 4;
  return {
    readyCount,
    total,
    percent: Math.round((readyCount / total) * 100),
    flags,
  };
}

export interface OnboardingAnalytics {
  pending: number;
  awaitingVerify: number;
  staleCount: number;
  approvedThisMonth: number;
  avgApprovalHours: number | null;
}

export function computeOnboardingAnalytics(
  activations: EmployeeActivationRecord[],
  nowMs = Date.now(),
): OnboardingAnalytics {
  const now = new Date(nowMs);
  const monthStartMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  let pending = 0;
  let awaitingVerify = 0;
  let staleCount = 0;
  let approvedThisMonth = 0;
  const approvalDurationsHours: number[] = [];

  for (const act of activations) {
    if (act.status === 'pending_approval') {
      pending += 1;
      if (!act.emailVerified) awaitingVerify += 1;
      if (isActivationStale(act.createdAtMs, nowMs)) staleCount += 1;
    }
    if (act.status === 'approved') {
      const approvedAt = act.updatedAtMs ?? act.createdAtMs ?? 0;
      if (approvedAt >= monthStartMs) approvedThisMonth += 1;
      if (act.createdAtMs && act.updatedAtMs && act.updatedAtMs >= act.createdAtMs) {
        approvalDurationsHours.push((act.updatedAtMs - act.createdAtMs) / (1000 * 60 * 60));
      }
    }
  }

  const avgApprovalHours =
    approvalDurationsHours.length > 0
      ? Math.round(
          (approvalDurationsHours.reduce((sum, v) => sum + v, 0) / approvalDurationsHours.length) *
            10,
        ) / 10
      : null;

  return { pending, awaitingVerify, staleCount, approvedThisMonth, avgApprovalHours };
}

export function buildEmployeeStarterKit(params: {
  ownerId: string;
  activation: EmployeeActivationRecord;
  todayIso: string;
  firstClient?: { id: string; name: string } | null;
  includeTasks?: boolean;
  idPrefix?: string;
}): { welcomeEvent: CalendarEvent; starterTasks: DeliverableTask[] } {
  const prefix = (params.idPrefix || `onb_${params.activation.uid.slice(0, 8)}_${Date.now().toString(36)}`)
    .replace(/[^a-zA-Z0-9_-]/g, '');
  const fullName = params.activation.fullName.trim().slice(0, 100) || 'New Employee';
  const empCode = params.activation.employeeCode;

  const welcomeEvent: CalendarEvent = {
    id: `ev_${prefix}`.slice(0, 64),
    ownerId: params.ownerId,
    title: `Day-1 Welcome & Setup · ${fullName} (${empCode})`.slice(0, 160),
    category: 'event',
    date: params.todayIso,
    startTime: '10:00',
    endTime: '10:30',
    platform: 'Internal',
    clientId: '',
    clientName: '',
    assignee: fullName,
    priority: 'medium',
    status: 'scheduled',
    location: 'Desi Muchads HQ / Google Meet',
    notes: `Auto-scheduled on approval for ${fullName} (${params.activation.department} · ${params.activation.email}). Cover tools, shift rules, and first deliverables.`,
  };

  const starterTasks: DeliverableTask[] = [];
  if (params.includeTasks && params.firstClient?.id) {
    const duePlusDays = (offset: number): string => {
      const base = new Date(`${params.todayIso}T09:00:00`);
      if (Number.isNaN(base.getTime())) return params.todayIso;
      base.setDate(base.getDate() + offset);
      return base.toISOString().slice(0, 10);
    };

    const defs: Array<{ suffix: string; title: string; due: number; hours: number; notes: string }> = [
      {
        suffix: 't1',
        title: `Onboarding: Complete profile & first Time In (${empCode})`,
        due: 0,
        hours: 0.5,
        notes: `Confirm WhatsApp, emergency contact, and try Bio Time In inside HR & Attendance.`,
      },
      {
        suffix: 't2',
        title: `Onboarding: Review agency playbook & ${params.activation.department} SOPs`,
        due: 1,
        hours: 1,
        notes: `Check Knowledge & SOPs plus client communication rules before starting live briefs.`,
      },
      {
        suffix: 't3',
        title: `Onboarding: Shadow first brief & confirm calendar schedule`,
        due: 2,
        hours: 1.5,
        notes: `Align with your manager on this week's assigned deliverables and shoot call sheets.`,
      },
    ];

    for (const def of defs) {
      starterTasks.push({
        id: `tsk_${prefix}_${def.suffix}`.slice(0, 64),
        ownerId: params.ownerId,
        clientId: params.firstClient.id,
        clientName: params.firstClient.name.slice(0, 120),
        campaignId: '',
        title: def.title.slice(0, 160),
        deliverableType: 'Strategy Deck',
        status: 'briefing',
        priority: 'medium',
        assignee: fullName,
        dueDate: duePlusDays(def.due),
        estimatedHours: def.hours,
        assetUrl: '',
        notes: def.notes,
      });
    }
  }

  return { welcomeEvent, starterTasks };
}

function csvCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildActivationsCsv(activations: EmployeeActivationRecord[]): string {
  const headers = [
    'Employee ID',
    'Full Name',
    'Email',
    'Phone',
    'Department',
    'Auth Method',
    'Email Verified',
    'Onboarding Ready',
    'Status',
    'Assigned Role',
    'Registered At',
    'Admin Note',
  ];
  const rows = activations.map((a) => [
    a.employeeCode,
    a.fullName,
    a.email,
    a.phone,
    a.department,
    a.authProvider === 'google' ? 'Google' : 'Email + Password',
    a.emailVerified ? 'Yes' : 'No',
    a.onboardingCompleted ? 'Yes' : 'No',
    a.status,
    formatAssignedRoleLabel(a.assignedRole),
    a.createdAtMs ? new Date(a.createdAtMs).toISOString() : '',
    a.adminNote,
  ]);
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
}

/**
 * Generates a deterministic 9x9 visual matrix for the Digital Employee ID card
 * with finder corners (purely visual identifier badge, zero external requests).
 */
export function buildIdBadgeMatrix(seed: string, size = 9): boolean[][] {
  const clean = (seed || 'DM-EMP-0000').toUpperCase();
  const grid: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  let h = 2166136261;
  for (let i = 0; i < clean.length; i += 1) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const nextBit = (salt: number): boolean => {
    h ^= salt + 0x9e3779b9;
    h = Math.imul(h, 16777619);
    return (Math.abs(h) & 1) === 1;
  };
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const inTopLeft = r < 3 && c < 3;
      const inTopRight = r < 3 && c >= size - 3;
      const inBottomLeft = r >= size - 3 && c < 3;
      if (inTopLeft || inTopRight || inBottomLeft) {
        const lr = r >= size - 3 ? r - (size - 3) : r;
        const lc = c >= size - 3 ? c - (size - 3) : c;
        grid[r][c] = lr === 0 || lr === 2 || lc === 0 || lc === 2 || (lr === 1 && lc === 1);
      } else {
        grid[r][c] = nextBit(r * 31 + c * 17 + clean.length);
      }
    }
  }
  return grid;
}

