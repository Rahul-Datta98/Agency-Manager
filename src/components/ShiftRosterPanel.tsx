import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, CalendarDays, Check, Plus, Trash2, X } from 'lucide-react';
import type { TeamMember } from '../types/erp';
import {
  loadOpsStore,
  ROSTER_DAYS,
  ROSTER_TEAMS,
  saveOpsStore,
  type ShiftEntry,
  type ShiftSlotType,
  type ShiftSwapRequest,
} from '../utils/agencyOpsSuite';
import { generateSafeId } from '../utils/erpCalculations';

interface ShiftRosterPanelProps {
  ownerId: string;
  teamMembers: TeamMember[];
  viewerName?: string;
  isOwnerView?: boolean;
}

const SLOT_STYLE: Record<ShiftSlotType, string> = {
  Day: 'bg-[#E0E7FF] text-[#1E3A8A]',
  Shoot: 'bg-[#D7FF40] text-[#14121E]',
  Weekend: 'bg-[#FEF3C7] text-[#92400E]',
  'Late Edit': 'bg-[#F3E8FF] text-[#6B21A8]',
  Off: 'bg-[#F5F2EB] text-[#5B586B]',
};

export function ShiftRosterPanel({
  ownerId,
  teamMembers,
  viewerName = 'Team Member',
  isOwnerView = true,
}: ShiftRosterPanelProps) {
  const [shifts, setShifts] = useState<ShiftEntry[]>(() =>
    loadOpsStore<ShiftEntry[]>('shift_roster', ownerId, []),
  );
  const [swaps, setSwaps] = useState<ShiftSwapRequest[]>(() =>
    loadOpsStore<ShiftSwapRequest[]>('shift_swaps', ownerId, []),
  );

  const [day, setDay] = useState<ShiftEntry['day']>('Mon');
  const [team, setTeam] = useState<ShiftEntry['team']>('Social');
  const [memberName, setMemberName] = useState(teamMembers[0]?.name || '');
  const [slot, setSlot] = useState<ShiftSlotType>('Day');

  const [swapShiftId, setSwapShiftId] = useState('');
  const [swapToMember, setSwapToMember] = useState('');
  const [swapReason, setSwapReason] = useState('');

  useEffect(() => {
    saveOpsStore('shift_roster', ownerId, shifts);
  }, [ownerId, shifts]);

  useEffect(() => {
    saveOpsStore('shift_swaps', ownerId, swaps);
  }, [ownerId, swaps]);

  const handleAddShift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim()) return;
    setShifts((prev) => [
      ...prev,
      { id: generateSafeId('shf'), day, team, memberName: memberName.trim(), slot },
    ]);
  };

  const handleRequestSwap = (e: React.FormEvent) => {
    e.preventDefault();
    const target = shifts.find((s) => s.id === swapShiftId);
    if (!target || !swapToMember.trim()) return;
    setSwaps((prev) => [
      {
        id: generateSafeId('swp'),
        shiftId: target.id,
        day: target.day,
        fromMember: target.memberName,
        toMember: swapToMember.trim(),
        reason: swapReason.trim() || `${viewerName} requested swap`,
        status: 'pending',
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    setSwapShiftId('');
    setSwapToMember('');
    setSwapReason('');
  };

  const handleSwapDecision = (swap: ShiftSwapRequest, decision: 'approved' | 'rejected') => {
    setSwaps((prev) => prev.map((s) => (s.id === swap.id ? { ...s, status: decision } : s)));
    if (decision === 'approved') {
      setShifts((prev) =>
        prev.map((sh) => (sh.id === swap.shiftId ? { ...sh, memberName: swap.toMember } : sh)),
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="studio-card bg-white p-4 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="h-10 w-10 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] text-[#14121E] flex items-center justify-center shrink-0">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-extrabold text-[#14121E]">
              Shift Roster &amp; Swap Requests
            </h3>
            <p className="text-xs text-[#5B586B]">
              Weekly duty grid for Social, Editing, Shoot &amp; Strategy teams covering weekends and late campaigns.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddShift} className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <select value={day} onChange={(e) => setDay(e.target.value as ShiftEntry['day'])} className="studio-input text-xs">
            {ROSTER_DAYS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select value={team} onChange={(e) => setTeam(e.target.value as ShiftEntry['team'])} className="studio-input text-xs">
            {ROSTER_TEAMS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            list="roster-members"
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
            placeholder="Member name"
            className="studio-input text-xs"
          />
          <datalist id="roster-members">
            {teamMembers.map((m) => (
              <option key={m.id} value={m.name} />
            ))}
          </datalist>
          <select value={slot} onChange={(e) => setSlot(e.target.value as ShiftSlotType)} className="studio-input text-xs">
            {(['Day', 'Shoot', 'Weekend', 'Late Edit', 'Off'] as ShiftSlotType[]).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 rounded-xl border-2 border-[#14121E] bg-[var(--studio-accent)] px-3 py-2 text-xs font-extrabold text-[var(--studio-accent-fg)]"
          >
            <Plus className="w-3.5 h-3.5" />
            Assign
          </button>
        </form>
      </div>

      {/* Weekly Duty Grid */}
      <div className="studio-card bg-white overflow-x-auto">
        <table className="w-full min-w-[680px] text-xs border-collapse">
          <thead>
            <tr className="bg-[#14121E] text-white uppercase text-[10px]">
              <th className="py-2 px-3 text-left">Team</th>
              {ROSTER_DAYS.map((d) => (
                <th key={d} className="py-2 px-2 text-center">
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#14121E]/15">
            {ROSTER_TEAMS.map((tm) => (
              <tr key={tm}>
                <td className="py-2.5 px-3 font-extrabold text-[#14121E] bg-[#FFFBF4] whitespace-nowrap">
                  {tm}
                </td>
                {ROSTER_DAYS.map((d) => {
                  const cellShifts = shifts.filter((s) => s.team === tm && s.day === d);
                  return (
                    <td key={d} className="p-1.5 align-top min-w-[90px]">
                      <div className="space-y-1">
                        {cellShifts.map((s) => (
                          <div
                            key={s.id}
                            className={`rounded-lg border border-[#14121E] px-1.5 py-1 text-[10px] font-bold flex items-center justify-between gap-1 ${SLOT_STYLE[s.slot]}`}
                          >
                            <span className="truncate" title={`${s.memberName} · ${s.slot}`}>
                              {s.memberName} ({s.slot})
                            </span>
                            <button
                              type="button"
                              aria-label={`Remove shift ${s.memberName}`}
                              onClick={() => setShifts((prev) => prev.filter((x) => x.id !== s.id))}
                              className="opacity-70 hover:opacity-100 shrink-0"
                            >
                              <Trash2 className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Shift Swap Requests */}
      <div className="studio-card bg-white p-4 space-y-3">
        <div className="flex items-center gap-2">
          <ArrowLeftRight className="w-4 h-4 text-[#6D28D9]" />
          <h4 className="font-display text-sm font-extrabold text-[#14121E]">
            Shift Swap Requests ({swaps.filter((s) => s.status === 'pending').length} pending)
          </h4>
        </div>

        {shifts.length > 0 && (
          <form onSubmit={handleRequestSwap} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1fr_auto] gap-2">
            <select
              required
              value={swapShiftId}
              onChange={(e) => setSwapShiftId(e.target.value)}
              className="studio-input text-xs"
            >
              <option value="">Choose assigned shift...</option>
              {shifts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.day} · {s.team} · {s.memberName} ({s.slot})
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              list="roster-members"
              value={swapToMember}
              onChange={(e) => setSwapToMember(e.target.value)}
              placeholder="Swap with teammate..."
              className="studio-input text-xs"
            />
            <input
              type="text"
              value={swapReason}
              onChange={(e) => setSwapReason(e.target.value)}
              placeholder="Reason (optional)"
              className="studio-input text-xs"
            />
            <button
              type="submit"
              className="rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-2 text-xs font-extrabold text-[#14121E]"
            >
              Request Swap
            </button>
          </form>
        )}

        {swaps.length > 0 && (
          <div className="space-y-2">
            {swaps.map((sw) => (
              <div
                key={sw.id}
                className="rounded-xl border border-[#14121E]/25 bg-[#FFFBF4] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <strong>{sw.day}</strong>: {sw.fromMember} → <strong>{sw.toMember}</strong>
                  <span className="text-[#5B586B]"> · {sw.reason}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {sw.status === 'pending' && isOwnerView ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSwapDecision(sw, 'approved')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-[#D7FF40] px-2.5 py-1 text-[10px] font-extrabold text-[#14121E]"
                      >
                        <Check className="w-3 h-3" />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSwapDecision(sw, 'rejected')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-[#FFE4E6] px-2.5 py-1 text-[10px] font-extrabold text-[#9F1239]"
                      >
                        <X className="w-3 h-3" />
                        Reject
                      </button>
                    </>
                  ) : (
                    <span
                      className={`rounded-md border border-[#14121E] px-2 py-0.5 text-[10px] font-black uppercase ${
                        sw.status === 'approved'
                          ? 'bg-[#CCFBF1] text-[#0F766E]'
                          : sw.status === 'rejected'
                            ? 'bg-[#FFE4E6] text-[#9F1239]'
                            : 'bg-[#FEF3C7] text-[#92400E]'
                      }`}
                    >
                      {sw.status}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
