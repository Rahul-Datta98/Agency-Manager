import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Cloud,
  ExternalLink,
  Plus,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { Modal } from './Modal';
import {
  DEPARTMENTS,
  type ApplicantStage,
  type Department,
  type RecruitmentCandidate,
  type TeamMember,
} from '../types/erp';
import { sanitizeRecruitmentCandidate } from '../utils/dailyFocusAndViews';

const STAGES: { value: ApplicantStage; label: string; tint: string }[] = [
  { value: 'applied', label: 'Applied', tint: 'bg-[#F5F2EB] text-[#14121E]' },
  { value: 'screening', label: 'Screening', tint: 'bg-[#DBEAFE] text-[#1D4ED8]' },
  { value: 'interview', label: 'Interview', tint: 'bg-[#EDE9FE] text-[#6D28D9]' },
  { value: 'offer', label: 'Offer Sent', tint: 'bg-[#FEF3C7] text-[#92400E]' },
  { value: 'hired', label: 'Hired', tint: 'bg-[#CCFBF1] text-[#0F766E]' },
  { value: 'rejected', label: 'Archived', tint: 'bg-[#FFE4E6] text-[#9F1239]' },
];

const LEGACY_STORAGE_PREFIX = 'dm_hr_recruitment_v1_';

function loadLegacyApplicants(ownerId: string): Array<Partial<RecruitmentCandidate>> {
  try {
    const raw = window.localStorage.getItem(`${LEGACY_STORAGE_PREFIX}${ownerId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

interface RecruitmentPipelinePanelProps {
  ownerId: string;
  canManage: boolean;
  canDelete: boolean;
  candidates: RecruitmentCandidate[];
  onCreateCandidate: (candidate: RecruitmentCandidate) => Promise<void>;
  onUpdateCandidate: (id: string, patch: Partial<RecruitmentCandidate>) => Promise<void>;
  onDeleteCandidate: (id: string) => Promise<void>;
  onHireToTeam: (member: Omit<TeamMember, 'id'>) => Promise<void>;
}

export function RecruitmentPipelinePanel({
  ownerId,
  canManage,
  canDelete,
  candidates,
  onCreateCandidate,
  onUpdateCandidate,
  onDeleteCandidate,
  onHireToTeam,
}: RecruitmentPipelinePanelProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [stageFilter, setStageFilter] = useState<ApplicantStage | 'all'>('all');
  const [hiringId, setHiringId] = useState<string | null>(null);
  const [migrating, setMigrating] = useState(false);
  const [legacyCount, setLegacyCount] = useState(() => loadLegacyApplicants(ownerId).length);

  const [form, setForm] = useState({
    fullName: '',
    roleTitle: '',
    department: 'Creative' as Department,
    email: '',
    phone: '',
    source: 'Instagram / Referral',
    expectedMonthlySalary: 30000,
    resumeUrl: '',
    stage: 'applied' as ApplicantStage,
    interviewNotes: '',
  });

  const visible = useMemo(
    () => (stageFilter === 'all' ? candidates : candidates.filter((a) => a.stage === stageFilter)),
    [candidates, stageFilter],
  );

  const handleMigrateLegacy = async () => {
    const legacy = loadLegacyApplicants(ownerId);
    if (legacy.length === 0) return;
    setMigrating(true);
    try {
      const existingNames = new Set(candidates.map((c) => c.fullName.trim().toLowerCase()));
      for (const item of legacy) {
        const name = String(item.fullName || '').trim();
        const role = String(item.roleTitle || '').trim();
        if (!name || !role || existingNames.has(name.toLowerCase())) continue;
        await onCreateCandidate(
          sanitizeRecruitmentCandidate(
            {
              ...item,
              fullName: name,
              roleTitle: role,
              createdAtIso:
                item.createdAtIso ||
                (item as { createdAt?: string }).createdAt ||
                new Date().toISOString().slice(0, 10),
            },
            ownerId,
          ),
        );
      }
      window.localStorage.removeItem(`${LEGACY_STORAGE_PREFIX}${ownerId}`);
      setLegacyCount(0);
    } finally {
      setMigrating(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim() || !form.roleTitle.trim()) return;
    const record = sanitizeRecruitmentCandidate(
      {
        ...form,
        createdAtIso: new Date().toISOString().slice(0, 10),
      },
      ownerId,
    );
    await onCreateCandidate(record);
    setForm({
      fullName: '',
      roleTitle: '',
      department: 'Creative',
      email: '',
      phone: '',
      source: 'Instagram / Referral',
      expectedMonthlySalary: 30000,
      resumeUrl: '',
      stage: 'applied',
      interviewNotes: '',
    });
    setModalOpen(false);
  };

  const handleStageChange = async (id: string, stage: ApplicantStage) => {
    await onUpdateCandidate(id, { stage });
  };

  const handleHire = async (app: RecruitmentCandidate) => {
    setHiringId(app.id);
    try {
      const hourlyCost = Math.max(100, Math.round((app.expectedMonthlySalary || 25000) / 160));
      await onHireToTeam({
        ownerId,
        name: app.fullName,
        role: app.roleTitle,
        department: app.department,
        weeklyCapacityHours: 40,
        hourlyCostRate: hourlyCost,
        billableRate: hourlyCost * 3,
        targetUtilization: 80,
        status: 'active',
      });
      await handleStageChange(app.id, 'hired');
    } finally {
      setHiringId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="studio-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-extrabold text-[#14121E] flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-[#7C3AED]" />
            Recruitment &amp; Hiring Pipeline
          </h2>
          <p className="text-xs text-[#5B586B] mt-0.5 flex flex-wrap items-center gap-1.5">
            <span>Synced live across Owners &amp; Admin</span>
            <span aria-hidden="true">·</span>
            <span>Hire approved candidates directly into your Team Roster</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-[#0F766E] font-semibold">
              <Cloud className="w-3 h-3" /> Cloud synced
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && legacyCount > 0 && (
            <button
              type="button"
              disabled={migrating}
              onClick={() => void handleMigrateLegacy()}
              className="studio-btn-outline px-3 py-2 text-xs disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              {migrating ? 'Syncing...' : `Sync ${legacyCount} Local Draft(s)`}
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="studio-btn-pop px-3.5 py-2 text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Candidate
            </button>
          )}
        </div>
      </div>

      {/* Stage Filter Strip */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setStageFilter('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
            stageFilter === 'all'
              ? 'bg-[#D7FF40] text-[#14121E] border-[#14121E]'
              : 'bg-white text-[#5B586B] border-[#14121E]/20'
          }`}
        >
          All ({candidates.length})
        </button>
        {STAGES.map((st) => (
          <button
            key={st.value}
            type="button"
            onClick={() => setStageFilter(st.value)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
              stageFilter === st.value
                ? 'bg-[#D7FF40] text-[#14121E] border-[#14121E]'
                : 'bg-white text-[#5B586B] border-[#14121E]/20'
            }`}
          >
            {st.label} ({candidates.filter((a) => a.stage === st.value).length})
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="studio-card p-8 text-center text-xs text-[#5B586B]">
          No candidates in this stage yet. Add a candidate to start your synced hiring pipeline.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {visible.map((app) => {
            const stMeta = STAGES.find((s) => s.value === app.stage) || STAGES[0];
            return (
              <div key={app.id} className="studio-card-sm p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-display text-sm font-extrabold text-[#14121E] truncate">
                      {app.fullName}
                    </div>
                    <div className="text-xs font-semibold text-[#6D28D9] truncate">
                      {app.roleTitle} · {app.department}
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${stMeta.tint}`}>
                    {stMeta.label}
                  </span>
                </div>

                <div className="text-xs text-[#5B586B] space-y-0.5">
                  <div>{app.email || 'No email'} · {app.phone || 'No phone'}</div>
                  <div>Source: {app.source} · Exp: ₹{app.expectedMonthlySalary.toLocaleString('en-IN')}/mo</div>
                  {app.interviewNotes && (
                    <div className="rounded-lg bg-[#F5F2EB] p-2 text-[11px] text-[#14121E] mt-1">
                      {app.interviewNotes}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#14121E]/10">
                  <select
                    aria-label={`Stage for ${app.fullName}`}
                    value={app.stage}
                    disabled={!canManage}
                    onChange={(e) => void handleStageChange(app.id, e.target.value as ApplicantStage)}
                    className="studio-input py-1 px-2 text-[11px] flex-1 min-w-[110px]"
                  >
                    {STAGES.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                  {app.resumeUrl && (
                    <a
                      href={app.resumeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="studio-btn-outline px-2 py-1 text-[11px]"
                    >
                      <ExternalLink className="w-3 h-3" /> CV
                    </a>
                  )}
                  {canManage && app.stage !== 'hired' && (
                    <button
                      type="button"
                      disabled={hiringId === app.id}
                      onClick={() => void handleHire(app)}
                      className="studio-btn-primary px-2.5 py-1 text-[11px]"
                    >
                      <UserCheck className="w-3 h-3" />
                      {hiringId === app.id ? 'Adding...' : 'Hire'}
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      aria-label={`Delete candidate ${app.fullName}`}
                      onClick={() => void onDeleteCandidate(app.id)}
                      className="p-1.5 rounded-lg text-[#9F1239] hover:bg-[#FFE4E6]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Hiring Candidate"
        subtitle="Synced live to Firestore for Owners & Admin — clicking Hire adds them to your Team Roster."
      >
        <form onSubmit={(e) => void handleAdd(e)} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              placeholder="Candidate Full Name"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="studio-input text-xs"
            />
            <input
              required
              placeholder="Role (e.g., Video Editor)"
              value={form.roleTitle}
              onChange={(e) => setForm({ ...form, roleTitle: e.target.value })}
              className="studio-input text-xs"
            />
            <select
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value as Department })}
              className="studio-input text-xs"
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              placeholder="Expected Salary / mo (₹)"
              value={form.expectedMonthlySalary}
              onChange={(e) => setForm({ ...form, expectedMonthlySalary: Number(e.target.value) || 0 })}
              className="studio-input text-xs"
            />
            <input
              type="email"
              placeholder="Email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="studio-input text-xs"
            />
            <input
              type="text"
              placeholder="Phone"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="studio-input text-xs"
            />
            <input
              type="text"
              placeholder="Source (LinkedIn / Referral / IG)"
              value={form.source}
              onChange={(e) => setForm({ ...form, source: e.target.value })}
              className="studio-input text-xs"
            />
            <input
              type="url"
              placeholder="Portfolio / Resume URL (optional)"
              value={form.resumeUrl}
              onChange={(e) => setForm({ ...form, resumeUrl: e.target.value })}
              className="studio-input text-xs"
            />
          </div>
          <textarea
            rows={2}
            placeholder="Screening / Interview notes..."
            value={form.interviewNotes}
            onChange={(e) => setForm({ ...form, interviewNotes: e.target.value })}
            className="studio-input text-xs"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="studio-btn-outline px-4 py-2 text-xs">
              Cancel
            </button>
            <button type="submit" className="studio-btn-primary px-4 py-2 text-xs">
              Add Candidate
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
