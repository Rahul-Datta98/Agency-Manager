import React, { useEffect, useState } from 'react';
import {
  CheckSquare,
  ClipboardList,
  LogOut,
  Plus,
  Square,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { RecruitmentCandidate, TeamMember } from '../types/erp';
import {
  createDefaultOffboardingChecklist,
  createDefaultOnboardingChecklist,
  loadOpsStore,
  saveOpsStore,
  type LifecycleChecklist,
} from '../utils/agencyOpsSuite';
import { getTodayIsoLocal } from '../utils/recurringExpenses';

interface OnboardingChecklistsPanelProps {
  ownerId: string;
  teamMembers: TeamMember[];
  recruitmentCandidates?: RecruitmentCandidate[];
}

export function OnboardingChecklistsPanel({
  ownerId,
  teamMembers,
  recruitmentCandidates = [],
}: OnboardingChecklistsPanelProps) {
  const [checklists, setChecklists] = useState<LifecycleChecklist[]>(() =>
    loadOpsStore<LifecycleChecklist[]>('checklists', ownerId, []),
  );
  const [personName, setPersonName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [kind, setKind] = useState<'onboarding' | 'offboarding'>('onboarding');

  useEffect(() => {
    saveOpsStore('checklists', ownerId, checklists);
  }, [ownerId, checklists]);

  const hiredCandidates = recruitmentCandidates.filter(
    (c) =>
      c.stage === 'hired' &&
      !checklists.some(
        (cl) =>
          cl.personName.toLowerCase() === c.fullName.toLowerCase() &&
          cl.kind === 'onboarding',
      ),
  );

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!personName.trim()) return;
    const today = getTodayIsoLocal();
    const cl =
      kind === 'onboarding'
        ? createDefaultOnboardingChecklist(personName.trim(), roleTitle.trim() || 'Team Member', today)
        : createDefaultOffboardingChecklist(personName.trim(), roleTitle.trim() || 'Team Member', today);
    setChecklists((prev) => [cl, ...prev]);
    setPersonName('');
    setRoleTitle('');
  };

  const toggleItem = (listId: string, itemId: string) => {
    setChecklists((prev) =>
      prev.map((cl) =>
        cl.id === listId
          ? {
              ...cl,
              items: cl.items.map((it) => (it.id === itemId ? { ...it, done: !it.done } : it)),
            }
          : cl,
      ),
    );
  };

  return (
    <div className="space-y-4">
      <div className="studio-card bg-white p-4 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="h-10 w-10 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] text-[#14121E] flex items-center justify-center shrink-0">
            <ClipboardList className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-extrabold text-[#14121E]">
              Onboarding &amp; Offboarding Checklists
            </h3>
            <p className="text-xs text-[#5B586B]">
              Day-1 setup (NDA, access, gear, payroll) and exit checklists (handover, gear returned, access revoked, F&amp;F slip).
            </p>
          </div>
        </div>

        {/* Auto-suggested from hired candidates */}
        {hiredCandidates.length > 0 && (
          <div className="rounded-xl border-2 border-[#0D9488] bg-[#F0FDFA] p-3 space-y-2">
            <div className="text-[11px] font-extrabold text-[#0F766E]">
              Recently Hired — Generate Day-1 Onboarding Checklist in 1 Tap:
            </div>
            <div className="flex flex-wrap gap-2">
              {hiredCandidates.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() =>
                    setChecklists((prev) => [
                      createDefaultOnboardingChecklist(
                        c.fullName,
                        c.roleTitle || 'Team Member',
                        getTodayIsoLocal(),
                      ),
                      ...prev,
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E]"
                >
                  <UserPlus className="w-3 h-3" />
                  Onboard {c.fullName}
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_150px_auto] gap-2">
          <input
            type="text"
            required
            list="lc-members"
            value={personName}
            onChange={(e) => setPersonName(e.target.value)}
            placeholder="Employee Name"
            className="studio-input text-xs"
          />
          <datalist id="lc-members">
            {teamMembers.map((m) => (
              <option key={m.id} value={m.name} />
            ))}
          </datalist>
          <input
            type="text"
            value={roleTitle}
            onChange={(e) => setRoleTitle(e.target.value)}
            placeholder="Role (e.g. Video Editor)"
            className="studio-input text-xs"
          />
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as 'onboarding' | 'offboarding')}
            className="studio-input text-xs"
          >
            <option value="onboarding">Day-1 Onboarding</option>
            <option value="offboarding">Exit Offboarding</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-xl border-2 border-[#14121E] bg-[var(--studio-accent)] px-4 py-2 text-xs font-extrabold text-[var(--studio-accent-fg)]"
          >
            <Plus className="w-3.5 h-3.5" />
            Create
          </button>
        </form>
      </div>

      {checklists.length === 0 ? (
        <div className="studio-card bg-white p-8 text-center text-xs text-[#5B586B]">
          No active onboarding or exit checklists yet. Create one above to track day-1 gear, NDA, and access steps.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {checklists.map((cl) => {
            const doneCount = cl.items.filter((i) => i.done).length;
            const pct = cl.items.length > 0 ? Math.round((doneCount / cl.items.length) * 100) : 0;
            return (
              <div key={cl.id} className="studio-card bg-white p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border border-[#14121E] px-2 py-0.5 text-[10px] font-black uppercase ${
                          cl.kind === 'onboarding'
                            ? 'bg-[#CCFBF1] text-[#0F766E]'
                            : 'bg-[#FFE4E6] text-[#9F1239]'
                        }`}
                      >
                        {cl.kind === 'onboarding' ? (
                          <UserPlus className="w-3 h-3" />
                        ) : (
                          <LogOut className="w-3 h-3" />
                        )}
                        {cl.kind}
                      </span>
                      <span className="text-[10px] font-mono text-[#5B586B]">{cl.effectiveDate}</span>
                    </div>
                    <h4 className="font-display text-sm font-extrabold text-[#14121E] mt-1">
                      {cl.personName}{' '}
                      <span className="font-normal text-[#5B586B]">· {cl.roleTitle}</span>
                    </h4>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete checklist for ${cl.personName}`}
                    onClick={() => setChecklists((prev) => prev.filter((x) => x.id !== cl.id))}
                    className="rounded-lg border border-[#14121E] bg-[#FFE4E6] p-1 text-[#9F1239]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] font-extrabold text-[#5B586B]">
                    <span>Progress</span>
                    <span>
                      {doneCount}/{cl.items.length} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F5F2EB] border border-[#14121E]/20 overflow-hidden">
                    <div
                      className="h-full bg-[#0D9488] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  {cl.items.map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => toggleItem(cl.id, it.id)}
                      className={`w-full text-left flex items-center gap-2 text-xs rounded-lg px-2 py-1.5 transition ${
                        it.done ? 'bg-[#F0FDFA] line-through opacity-70' : 'hover:bg-[#FFFBF4]'
                      }`}
                    >
                      {it.done ? (
                        <CheckSquare className="w-4 h-4 text-[#0F766E] shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-[#5B586B] shrink-0" />
                      )}
                      <span className="flex-1 text-[#14121E] font-medium">{it.label}</span>
                      <span className="text-[10px] font-bold text-[#5B586B] shrink-0">
                        {it.category}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
