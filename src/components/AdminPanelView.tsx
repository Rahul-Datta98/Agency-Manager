import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  Cloud,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  NavSection,
  WorkspaceRole,
  WorkspaceRoleType,
} from '../types/erp';
import { ALL_ASSIGNABLE_SECTIONS, WORKSPACE_ROLES } from '../types/erp';
import {
  buildGmailComposeUrl,
  buildTeamInviteUrl,
  generateSafeId,
  getDefaultSectionsForRole,
  isValidEmailAddress,
  normalizeEmail,
} from '../utils/erpCalculations';
import { DESI_MUCHADS_LOGO, type AdminSessionInfo } from './LoginView';

interface SecurityAuditResponse {
  adminUsername: string;
  configuredViaEnv: boolean;
  activeSessions: number;
  activeLockouts: number;
  sessionEpoch: number;
  rateLimitPolicy: {
    maxLoginAttempts: number;
    lockoutMinutes: number;
    apiRequestsPerMinute: number;
  };
  events: {
    id: string;
    timestamp: string;
    event: string;
    actor: string;
    ipMasked: string;
    detail: string;
  }[];
}

interface AdminPanelViewProps {
  ownerId: string;
  agencyName: string;
  isFirebaseAuthenticated: boolean;
  firebaseEmail: string | null;
  adminSession: AdminSessionInfo | null;
  workspaceRoles: WorkspaceRole[];
  localPendingCount: number;
  syncingLocal: boolean;
  onCreateRole: (role: WorkspaceRole) => void;
  onUpdateRole: (id: string, patch: Partial<WorkspaceRole>) => void;
  onDeleteRole: (id: string) => void;
  onConnectFirebase: () => Promise<void>;
  onSyncLocalToCloud: () => Promise<void>;
  onRevokeAllAdminSessions: () => Promise<void>;
  onLockAndSignOut: () => Promise<void>;
}

export function AdminPanelView({
  ownerId,
  agencyName,
  isFirebaseAuthenticated,
  firebaseEmail,
  adminSession,
  workspaceRoles,
  localPendingCount,
  syncingLocal,
  onCreateRole,
  onUpdateRole,
  onDeleteRole,
  onConnectFirebase,
  onSyncLocalToCloud,
  onRevokeAllAdminSessions,
  onLockAndSignOut,
}: AdminPanelViewProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<WorkspaceRoleType>('account_manager');
  const [selectedSections, setSelectedSections] = useState<NavSection[]>(() =>
    getDefaultSectionsForRole('account_manager'),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  // Server security audit telemetry
  const [auditData, setAuditData] = useState<SecurityAuditResponse | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [revokingAll, setRevokingAll] = useState(false);

  const inviteUrl =
    typeof window !== 'undefined'
      ? buildTeamInviteUrl(window.location.origin, window.location.pathname, ownerId)
      : '';

  const fetchAudit = useCallback(async () => {
    if (!adminSession?.token) return;
    setAuditLoading(true);
    try {
      const res = await fetch('/api/auth/security-audit', {
        headers: { Authorization: `Bearer ${adminSession.token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as SecurityAuditResponse;
        setAuditData(data);
      }
    } catch {
      // Non-fatal
    } finally {
      setAuditLoading(false);
    }
  }, [adminSession?.token]);

  useEffect(() => {
    void fetchAudit();
  }, [fetchAudit]);

  const handleRolePresetChange = (nextRole: WorkspaceRoleType) => {
    setRole(nextRole);
    setSelectedSections(getDefaultSectionsForRole(nextRole));
  };

  const toggleNewUserSection = (secId: NavSection) => {
    setSelectedSections((prev) =>
      prev.includes(secId) ? prev.filter((s) => s !== secId) : [...prev, secId],
    );
  };

  const handleGrantUser = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanEmail = normalizeEmail(email);
    if (!cleanName) {
      setFormError('Enter the team member’s full name.');
      return;
    }
    if (!isValidEmailAddress(cleanEmail)) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (selectedSections.length === 0) {
      setFormError('Select at least one ERP section for this user.');
      return;
    }
    if (workspaceRoles.some((r) => normalizeEmail(r.email) === cleanEmail)) {
      setFormError('This email already has workspace access. Edit their sections below.');
      return;
    }

    const newRecord: WorkspaceRole = {
      id: generateSafeId('role'),
      ownerId,
      name: cleanName.slice(0, 120),
      email: cleanEmail,
      role,
      assignedClientIds: [],
      allowedSections: selectedSections,
      status: 'active',
    };
    onCreateRole(newRecord);
    setName('');
    setEmail('');
    setFormError(null);
    setExpandedUserId(newRecord.id);
  };

  const toggleExistingUserSection = (member: WorkspaceRole, secId: NavSection) => {
    const current =
      member.allowedSections && member.allowedSections.length > 0
        ? member.allowedSections
        : getDefaultSectionsForRole(member.role);
    const next = current.includes(secId)
      ? current.filter((s) => s !== secId)
      : [...current, secId];
    onUpdateRole(member.id, { allowedSections: next.length > 0 ? next : ['portal'] });
  };

  const handleCopyInviteLink = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleTriggerRevokeAll = async () => {
    setRevokingAll(true);
    try {
      await onRevokeAllAdminSessions();
    } finally {
      setRevokingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Branded Desi Muchads Admin Hero */}
      <div className="studio-card p-5 sm:p-6 bg-[#14121E] text-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-12 w-12 rounded-2xl border-2 border-[#D7FF40] bg-[#1D1A2B] flex items-center justify-center p-2 shrink-0">
              <img
                src={DESI_MUCHADS_LOGO}
                alt="Desi Muchads"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#D7FF40]">
                <KeyRound className="w-3.5 h-3.5" />
                Desi Muchads Admin Control Center
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white mt-0.5 truncate">
                Section Permissions &amp; Security Vault
              </h1>
              <p className="text-xs sm:text-sm text-white/75 mt-0.5">
                Signed in as{' '}
                <span className="font-mono text-[#D7FF40] font-bold">
                  {adminSession?.username || firebaseEmail || 'Owner'}
                </span>{' '}
                · Grant exact section access per email and monitor breach defenses.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyInviteLink()}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3.5 py-2 text-xs font-extrabold text-[#14121E] hover:brightness-95 transition"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink ? 'Invite Link Copied!' : 'Copy Team Invite Link'}
            </button>

            <button
              type="button"
              onClick={() => void onLockAndSignOut()}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-white/25 bg-white/10 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#E11D48] hover:border-[#E11D48] transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              Lock &amp; Sign Out
            </button>
          </div>
        </div>
      </div>

      {/* Firebase Direct Sync Banner for Admin Session */}
      {!isFirebaseAuthenticated ? (
        <div className="rounded-2xl border-2 border-[#14121E] bg-[#FEF3C7] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[4px_4px_0_#14121E]">
          <div className="flex items-start gap-2.5">
            <Cloud className="w-5 h-5 text-[#92400E] shrink-0 mt-0.5" />
            <div>
              <div className="font-display text-sm font-extrabold text-[#14121E]">
                Link Google Firebase to Sync Permissions &amp; ERP Records Across All Devices
              </div>
              <p className="text-xs text-[#78350F] mt-0.5">
                You unlocked the Admin Panel with <span className="font-mono font-bold">admin_muchads</span>.
                Connect Google Firebase once to push all team permissions and INR transactions directly to Firestore.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onConnectFirebase()}
            className="studio-btn-primary px-4 py-2 text-xs shrink-0"
          >
            <Cloud className="w-3.5 h-3.5" />
            Connect Firebase Cloud
          </button>
        </div>
      ) : localPendingCount > 0 ? (
        <div className="rounded-2xl border-2 border-[#14121E] bg-[#CCFBF1] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs font-bold text-[#0F766E]">
            {localPendingCount} local record(s) ready to push directly into Firebase Firestore ({firebaseEmail}).
          </div>
          <button
            type="button"
            disabled={syncingLocal}
            onClick={() => void onSyncLocalToCloud()}
            className="studio-btn-primary px-4 py-2 text-xs shrink-0"
          >
            <Cloud className="w-3.5 h-3.5" />
            {syncingLocal ? 'Syncing...' : 'Sync Now to Firebase'}
          </button>
        </div>
      ) : null}

      {/* Section 1: Grant User Email & Section-Level Access */}
      <div className="studio-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#6D28D9]">
              <Users className="w-3.5 h-3.5" />
              Granular Section Access Matrix
            </div>
            <h2 className="font-display text-xl font-extrabold text-[#14121E]">
              Assign Team Emails to Specific ERP Sections
            </h2>
          </div>
          <span className="text-xs font-bold text-[#5B586B]">
            {workspaceRoles.length} authorized email{workspaceRoles.length === 1 ? '' : 's'}
          </span>
        </div>

        <form
          onSubmit={handleGrantUser}
          className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 space-y-4"
          noValidate
        >
          {formError && (
            <div
              role="alert"
              className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] p-3 text-xs font-bold text-[#9F1239] flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-4">
              <label htmlFor="admin-user-name" className="block text-xs font-bold text-[#14121E] mb-1">
                Team Member Name *
              </label>
              <input
                id="admin-user-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Rohan Verma"
                className="studio-input"
              />
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="admin-user-email" className="block text-xs font-bold text-[#14121E] mb-1">
                Login Email Address *
              </label>
              <input
                id="admin-user-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="rohan@desimuchads.com"
                className="studio-input"
              />
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="admin-user-role" className="block text-xs font-bold text-[#14121E] mb-1">
                Base Role Preset
              </label>
              <select
                id="admin-user-role"
                value={role}
                onChange={(e) => handleRolePresetChange(e.target.value as WorkspaceRoleType)}
                className="studio-input"
              >
                {WORKSPACE_ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Section Checkboxes */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                Allowed Sections ({selectedSections.length} / {ALL_ASSIGNABLE_SECTIONS.length})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedSections(ALL_ASSIGNABLE_SECTIONS.map((s) => s.id))}
                  className="text-[11px] font-extrabold text-[#6D28D9] hover:underline"
                >
                  Select All
                </button>
                <span className="text-[#5B586B]">·</span>
                <button
                  type="button"
                  onClick={() => setSelectedSections(getDefaultSectionsForRole(role))}
                  className="text-[11px] font-extrabold text-[#14121E] hover:underline"
                >
                  Reset to Role Default
                </button>
                <span className="text-[#5B586B]">·</span>
                <button
                  type="button"
                  onClick={() => setSelectedSections(['portal'])}
                  className="text-[11px] font-extrabold text-[#5B586B] hover:underline"
                >
                  Client Portal Only
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {ALL_ASSIGNABLE_SECTIONS.map((sec) => {
                const checked = selectedSections.includes(sec.id);
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => toggleNewUserSection(sec.id)}
                    aria-pressed={checked}
                    className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-left text-xs font-bold transition ${
                      checked
                        ? 'border-[#14121E] bg-[#D7FF40] text-[#14121E] shadow-[2px_2px_0_#14121E]'
                        : 'border-[#14121E]/25 bg-white text-[#5B586B] hover:border-[#14121E]'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 shrink-0 text-[#14121E]" />
                    ) : (
                      <Square className="w-4 h-4 shrink-0 text-[#5B586B]" />
                    )}
                    <span className="truncate">{sec.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" className="studio-btn-primary px-5 py-2.5 text-xs">
              <UserPlus className="w-4 h-4" />
              Grant Section Access
            </button>
          </div>
        </form>

        {/* Authorized Team Members & Live Section Editor */}
        {workspaceRoles.length > 0 ? (
          <div className="space-y-3">
            {workspaceRoles.map((member) => {
              const memberSections =
                member.allowedSections && member.allowedSections.length > 0
                  ? member.allowedSections
                  : getDefaultSectionsForRole(member.role);
              const isExpanded = expandedUserId === member.id;
              const roleLabel =
                WORKSPACE_ROLES.find((r) => r.value === member.role)?.label ?? member.role;
              const gmailUrl = buildGmailComposeUrl(
                member.email,
                `Your ${agencyName} Workspace Access`,
                `Hi ${member.name},\n\nYour ${agencyName} account (${member.email}) has been granted access to ${memberSections.length} section(s).\n\nOpen the app and sign in with your email or Google account:\n${inviteUrl}\n\n— Desi Muchads Admin`,
              );

              return (
                <div
                  key={member.id}
                  className="rounded-2xl border-2 border-[#14121E] bg-white overflow-hidden"
                >
                  <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-extrabold text-[#14121E]">
                          {member.name}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded border border-[#14121E] ${
                            member.status === 'active'
                              ? 'bg-[#CCFBF1] text-[#0F766E]'
                              : member.status === 'invited'
                                ? 'bg-[#FEF3C7] text-[#92400E]'
                                : 'bg-[#FFE4E6] text-[#9F1239]'
                          }`}
                        >
                          {member.status}
                        </span>
                        <span className="text-[11px] font-bold text-[#6D28D9]">
                          {memberSections.length} sections
                        </span>
                      </div>
                      <div className="text-xs font-mono text-[#5B586B] truncate mt-0.5">
                        {member.email} · {roleLabel}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedUserId(isExpanded ? null : member.id)}
                        className={`rounded-xl border-2 border-[#14121E] px-3 py-1.5 text-xs font-extrabold transition ${
                          isExpanded
                            ? 'bg-[#14121E] text-[#D7FF40]'
                            : 'bg-[#F5F2EB] text-[#14121E] hover:bg-[#D7FF40]'
                        }`}
                      >
                        {isExpanded ? 'Hide Sections' : 'Edit Sections'}
                      </button>

                      <select
                        aria-label={`Role for ${member.name}`}
                        value={member.role}
                        onChange={(e) => {
                          const nextRole = e.target.value as WorkspaceRoleType;
                          onUpdateRole(member.id, {
                            role: nextRole,
                            allowedSections: getDefaultSectionsForRole(nextRole),
                          });
                        }}
                        className="studio-input !w-auto !py-1.5 !px-2.5 text-xs font-bold"
                      >
                        {WORKSPACE_ROLES.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>

                      <a
                        href={gmailUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="studio-btn-outline px-2.5 py-1.5 text-xs"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Email Invite
                      </a>

                      <button
                        type="button"
                        onClick={() =>
                          onUpdateRole(member.id, {
                            status: member.status === 'revoked' ? 'active' : 'revoked',
                          })
                        }
                        className="studio-btn-outline px-2.5 py-1.5 text-xs"
                      >
                        {member.status === 'revoked' ? 'Reactivate' : 'Revoke'}
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteRole(member.id)}
                        aria-label={`Remove ${member.name}`}
                        className="rounded-lg border-2 border-[#14121E] bg-white p-1.5 text-[#14121E] hover:bg-[#FFE4E6] hover:text-[#9F1239]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t-2 border-[#14121E] bg-[#FAF7F0] p-4 space-y-2.5">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#5B586B]">
                        Toggle exact sections visible to {member.email}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                        {ALL_ASSIGNABLE_SECTIONS.map((sec) => {
                          const enabled = memberSections.includes(sec.id);
                          return (
                            <button
                              key={sec.id}
                              type="button"
                              onClick={() => toggleExistingUserSection(member, sec.id)}
                              aria-pressed={enabled}
                              className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-left text-xs font-bold transition ${
                                enabled
                                  ? 'border-[#14121E] bg-[#D7FF40] text-[#14121E]'
                                  : 'border-[#14121E]/20 bg-white text-[#5B586B] hover:border-[#14121E]'
                              }`}
                            >
                              {enabled ? (
                                <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <Square className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span className="truncate">{sec.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border-2 border-dashed border-[#14121E]/25 bg-[#F5F2EB]/60 p-5 text-center text-xs text-[#5B586B]">
            No team emails configured yet. Add your first team member above and choose their exact allowed sections.
          </div>
        )}
      </div>

      {/* Section 2: Rate Limiting, Breach Defense & Live Audit Log */}
      <div className="studio-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0D9488]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Rate Limiting &amp; Data-Breach Defense
            </div>
            <h2 className="font-display text-xl font-extrabold text-[#14121E]">
              Server Authentication Shield &amp; Audit Trail
            </h2>
          </div>

          {adminSession && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={auditLoading}
                onClick={() => void fetchAudit()}
                className="studio-btn-outline px-3 py-1.5 text-xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${auditLoading ? 'animate-spin' : ''}`} />
                Refresh Audit
              </button>
              <button
                type="button"
                disabled={revokingAll}
                onClick={() => void handleTriggerRevokeAll()}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] px-3 py-1.5 text-xs font-extrabold text-[#9F1239] hover:bg-[#E11D48] hover:text-white transition"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                {revokingAll ? 'Revoking...' : 'Revoke All Admin Sessions'}
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="studio-card-sm p-3.5 bg-white">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
              Password Protection
            </div>
            <div className="font-display text-sm font-extrabold text-[#14121E] mt-1">
              Scrypt + Timing-Safe
            </div>
            <div className="text-[11px] text-[#0D9488] font-bold mt-0.5">
              {auditData?.configuredViaEnv
                ? 'Locked via Server Env Var'
                : 'Server-hashed one-time claim'}
            </div>
          </div>

          <div className="studio-card-sm p-3.5 bg-white">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
              Brute-Force Shield
            </div>
            <div className="font-display text-sm font-extrabold text-[#14121E] mt-1">
              {auditData?.rateLimitPolicy.maxLoginAttempts ?? 5} tries /{' '}
              {auditData?.rateLimitPolicy.lockoutMinutes ?? 15}m lock
            </div>
            <div className="text-[11px] text-[#5B586B] mt-0.5">
              Active lockouts: {auditData?.activeLockouts ?? 0}
            </div>
          </div>

          <div className="studio-card-sm p-3.5 bg-white">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
              API Rate Limit
            </div>
            <div className="font-display text-sm font-extrabold text-[#14121E] mt-1">
              {auditData?.rateLimitPolicy.apiRequestsPerMinute ?? 80} req / min
            </div>
            <div className="text-[11px] text-[#5B586B] mt-0.5">
              Enforced on all /api/* routes
            </div>
          </div>

          <div className="studio-card-sm p-3.5 bg-white">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
              Session Storage
            </div>
            <div className="font-display text-sm font-extrabold text-[#14121E] mt-1">
              In-Memory HMAC Token
            </div>
            <div className="text-[11px] text-[#0D9488] font-bold mt-0.5">
              Zero token exposure in localStorage
            </div>
          </div>
        </div>

        {auditData && auditData.events.length > 0 && (
          <div className="rounded-xl border-2 border-[#14121E] overflow-hidden bg-white">
            <div className="px-4 py-2.5 bg-[#F5F2EB] border-b-2 border-[#14121E] text-xs font-extrabold uppercase tracking-wider text-[#14121E] flex items-center gap-2">
              <Lock className="w-3.5 h-3.5" />
              Recent Authentication &amp; Rate-Limit Events
            </div>
            <div className="divide-y divide-[#14121E]/10 max-h-64 overflow-y-auto">
              {auditData.events.map((ev) => (
                <div
                  key={ev.id}
                  className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`font-mono text-[10px] font-extrabold px-2 py-0.5 rounded border border-[#14121E] ${
                        ev.event.includes('FAILED') || ev.event.includes('LOCKOUT')
                          ? 'bg-[#FFE4E6] text-[#9F1239]'
                          : 'bg-[#CCFBF1] text-[#0F766E]'
                      }`}
                    >
                      {ev.event}
                    </span>
                    <span className="font-bold text-[#14121E]">{ev.actor}</span>
                    <span className="text-[#5B586B]">{ev.detail}</span>
                  </div>
                  <div className="font-mono text-[11px] text-[#5B586B] shrink-0">
                    {ev.ipMasked} · {new Date(ev.timestamp).toLocaleTimeString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
