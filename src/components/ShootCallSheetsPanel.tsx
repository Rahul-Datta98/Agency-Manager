import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  CheckSquare,
  Clapperboard,
  Copy,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  Send,
  Share2,
  Square,
  Trash2,
} from 'lucide-react';
import type { Client, DeliverableTask, TeamMember } from '../types/erp';
import {
  buildCallSheetSummaryText,
  buildCallSheetTaskHandoff,
  buildCrewWhatsAppPingText,
  loadOpsStore,
  normalizeCrewWhatsAppPhone,
  saveOpsStore,
  type ShootCallSheet,
} from '../utils/agencyOpsSuite';
import { generateSafeId } from '../utils/erpCalculations';
import { getTodayIsoLocal } from '../utils/recurringExpenses';

interface ShootCallSheetsPanelProps {
  ownerId: string;
  agencyName: string;
  clientNames: string[];
  clients?: Client[];
  teamMembers?: TeamMember[];
  onCreateTask?: (task: DeliverableTask) => Promise<void>;
}

export function ShootCallSheetsPanel({
  ownerId,
  agencyName,
  clientNames,
  clients = [],
  teamMembers = [],
  onCreateTask,
}: ShootCallSheetsPanelProps) {
  const [sheets, setSheets] = useState<ShootCallSheet[]>(() =>
    loadOpsStore<ShootCallSheet[]>('call_sheets', ownerId, []),
  );
  const [selectedId, setSelectedId] = useState<string>('');
  const [creating, setCreating] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [handoffAssignee, setHandoffAssignee] = useState('');
  const [handedOffKeys, setHandedOffKeys] = useState<Record<string, boolean>>({});
  const [handoffBusyKey, setHandoffBusyKey] = useState<string | null>(null);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftClient, setDraftClient] = useState(clientNames[0] || '');
  const [draftDate, setDraftDate] = useState(() => getTodayIsoLocal());
  const [draftCallTime, setDraftCallTime] = useState('07:00');
  const [draftWrapTime, setDraftWrapTime] = useState('17:00');
  const [draftVenue, setDraftVenue] = useState('');
  const [draftMaps, setDraftMaps] = useState('');
  const [draftParking, setDraftParking] = useState('');

  const [crewName, setCrewName] = useState('');
  const [crewRole, setCrewRole] = useState('');
  const [crewPhone, setCrewPhone] = useState('');
  const [crewTime, setCrewTime] = useState('07:00');
  const [newShot, setNewShot] = useState('');
  const [newGear, setNewGear] = useState('');

  useEffect(() => {
    saveOpsStore('call_sheets', ownerId, sheets);
  }, [ownerId, sheets]);

  const active = sheets.find((s) => s.id === selectedId) ?? sheets[0] ?? null;

  const assigneeOptions = useMemo(() => {
    const names = new Set<string>();
    teamMembers.forEach((m) => {
      if (m.name?.trim()) names.add(m.name.trim());
    });
    active?.crew.forEach((c) => {
      if (c.name?.trim()) names.add(c.name.trim());
    });
    return Array.from(names);
  }, [teamMembers, active]);

  useEffect(() => {
    if (!handoffAssignee && assigneeOptions.length > 0) {
      setHandoffAssignee(assigneeOptions[0]);
    }
  }, [assigneeOptions, handoffAssignee]);

  const showTempFeedback = (msg: string) => {
    setShareFeedback(msg);
    window.setTimeout(() => {
      setShareFeedback((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const handleCreateSheet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim()) return;
    const sheet: ShootCallSheet = {
      id: generateSafeId('cs'),
      title: draftTitle.trim(),
      clientName: draftClient.trim() || 'Client Shoot',
      shootDate: draftDate,
      callTime: draftCallTime,
      wrapTime: draftWrapTime,
      venueName: draftVenue.trim() || 'TBD Venue',
      mapsUrl: draftMaps.trim(),
      parkingNotes: draftParking.trim(),
      crew: [],
      shotList: [
        { id: generateSafeId('sh'), label: 'Establishing / hero frame', done: false },
        { id: generateSafeId('sh'), label: 'B-roll product close-ups', done: false },
      ],
      packingList: [
        { id: generateSafeId('pk'), label: 'Primary camera + batteries + SD cards', done: false },
        { id: generateSafeId('pk'), label: 'Mic kit & lighting stand', done: false },
      ],
      updatedAt: new Date().toISOString(),
    };
    setSheets((prev) => [sheet, ...prev]);
    setSelectedId(sheet.id);
    setCreating(false);
    setDraftTitle('');
    setDraftVenue('');
    setDraftMaps('');
    setDraftParking('');
  };

  const updateActive = (fn: (s: ShootCallSheet) => ShootCallSheet) => {
    if (!active) return;
    setSheets((prev) =>
      prev.map((s) => (s.id === active.id ? { ...fn(s), updatedAt: new Date().toISOString() } : s)),
    );
  };

  const handleDeleteSheet = (id: string) => {
    setSheets((prev) => prev.filter((s) => s.id !== id));
    if (selectedId === id) setSelectedId('');
  };

  const summaryText = active ? buildCallSheetSummaryText(active, agencyName) : '';
  const waUrl = active ? `https://wa.me/?text=${encodeURIComponent(summaryText)}` : '#';

  const handleCopyShare = async () => {
    if (!active) return;
    try {
      await navigator.clipboard.writeText(summaryText);
      showTempFeedback('Call sheet copied — paste into WhatsApp or Slack.');
    } catch {
      showTempFeedback('Copy blocked — use WhatsApp or PDF.');
    }
  };

  const handleNativeShare = async () => {
    if (!active) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Call Sheet — ${active.title}`,
          text: summaryText,
        });
        showTempFeedback('Call sheet shared.');
        return;
      } catch {
        // User cancelled or share failed — fall back silently
      }
    }
    await handleCopyShare();
  };

  const handleHandoffToTask = async (shotId?: string, shotLabel?: string) => {
    if (!active || !onCreateTask) return;
    const key = shotId ? `shot:${active.id}:${shotId}` : `sheet:${active.id}`;
    setHandoffBusyKey(key);
    try {
      const task = buildCallSheetTaskHandoff({
        taskId: generateSafeId('tk'),
        ownerId,
        sheet: active,
        clients,
        assignee: handoffAssignee || assigneeOptions[0] || 'Production Team',
        shotLabel,
      });
      await onCreateTask(task);
      setHandedOffKeys((prev) => ({ ...prev, [key]: true }));
      showTempFeedback(
        shotLabel
          ? `Shot handed off to ${task.assignee} as a task.`
          : `Full shoot handed off to ${task.assignee} with ${task.checklistLogs?.length ?? 0} checklist items.`,
      );
    } catch {
      showTempFeedback('Could not create task right now.');
    } finally {
      setHandoffBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="studio-card bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-10 w-10 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] text-[#14121E] flex items-center justify-center shrink-0">
            <Clapperboard className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-extrabold text-[#14121E]">
              Shoot &amp; Production Call Sheets
            </h3>
            <p className="text-xs text-[#5B586B]">
              Mobile shoot sheets with live sharing, personal crew WA pings, and 1-tap task handoffs.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[var(--studio-accent)] px-3.5 py-2 text-xs font-extrabold text-[var(--studio-accent-fg)] shadow-[2px_2px_0_#14121E]"
        >
          <Plus className="w-4 h-4" />
          {creating ? 'Close Form' : 'New Call Sheet'}
        </button>
      </div>

      {shareFeedback && (
        <div
          role="status"
          className="rounded-xl border-2 border-[#0F766E] bg-[#CCFBF1] px-3.5 py-2 text-xs font-extrabold text-[#0F766E] flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" />
          <span>{shareFeedback}</span>
        </div>
      )}

      {creating && (
        <form onSubmit={handleCreateSheet} className="studio-card bg-white p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="Shoot Title (e.g. Festive Reel Day 1)"
              className="studio-input text-xs"
            />
            <input
              type="text"
              list="cs-clients"
              value={draftClient}
              onChange={(e) => setDraftClient(e.target.value)}
              placeholder="Client Name"
              className="studio-input text-xs"
            />
            <datalist id="cs-clients">
              {clientNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
            <input
              type="date"
              value={draftDate}
              onChange={(e) => setDraftDate(e.target.value)}
              className="studio-input text-xs font-mono"
            />
            <input
              type="time"
              value={draftCallTime}
              onChange={(e) => setDraftCallTime(e.target.value)}
              className="studio-input text-xs font-mono"
              aria-label="Call Time"
            />
            <input
              type="time"
              value={draftWrapTime}
              onChange={(e) => setDraftWrapTime(e.target.value)}
              className="studio-input text-xs font-mono"
              aria-label="Estimated Wrap Time"
            />
            <input
              type="text"
              value={draftVenue}
              onChange={(e) => setDraftVenue(e.target.value)}
              placeholder="Venue / Studio Name"
              className="studio-input text-xs"
            />
            <input
              type="url"
              value={draftMaps}
              onChange={(e) => setDraftMaps(e.target.value)}
              placeholder="Google Maps Link (https://...)"
              className="studio-input text-xs sm:col-span-2"
            />
            <input
              type="text"
              value={draftParking}
              onChange={(e) => setDraftParking(e.target.value)}
              placeholder="Parking / Entry instructions"
              className="studio-input text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="studio-btn-outline px-3 py-1.5 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-1.5 text-xs font-extrabold text-[#14121E]"
            >
              Create Call Sheet
            </button>
          </div>
        </form>
      )}

      {sheets.length === 0 ? (
        <div className="studio-card bg-white p-8 text-center space-y-2">
          <Camera className="w-8 h-8 mx-auto text-[#5B586B]" />
          <div className="font-display text-sm font-extrabold text-[#14121E]">
            No call sheets saved yet
          </div>
          <p className="text-xs text-[#5B586B]">
            Create a mobile-friendly shoot sheet once — share live with crew and hand off shots straight to your task board.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4">
          {/* Mobile horizontal sheet strip, desktop vertical sidebar */}
          <div className="flex lg:flex-col overflow-x-auto lg:overflow-visible gap-2 pb-1 lg:pb-0">
            {sheets.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedId(s.id)}
                className={`min-w-[200px] lg:min-w-0 w-full text-left rounded-xl border-2 border-[#14121E] p-3 transition shrink-0 ${
                  active?.id === s.id
                    ? 'bg-[#D7FF40] text-[#14121E] shadow-[3px_3px_0_#14121E]'
                    : 'bg-white text-[#14121E] hover:bg-[#FFFBF4]'
                }`}
              >
                <div className="font-display text-xs font-extrabold truncate">{s.title}</div>
                <div className="text-[11px] opacity-80 truncate">{s.clientName}</div>
                <div className="text-[10px] font-mono mt-1">
                  {s.shootDate} · Call {s.callTime}
                </div>
              </button>
            ))}
          </div>

          {active && (
            <div className="studio-card bg-white p-4 sm:p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-[#14121E]/15 pb-3">
                <div>
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#6D28D9]">
                    {active.clientName} · {active.shootDate}
                  </div>
                  <h4 className="font-display text-xl font-black text-[#14121E]">{active.title}</h4>
                  <div className="text-xs text-[#5B586B] mt-0.5 font-mono">
                    Call: {active.callTime} · Wrap: {active.wrapTime} · {active.venueName}
                  </div>
                  {active.parkingNotes && (
                    <div className="text-[11px] text-[#5B586B] mt-1">
                      Access: {active.parkingNotes}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 no-print">
                  {active.mapsUrl && (
                    <a
                      href={active.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#E0E7FF] px-3 py-1.5 text-xs font-extrabold text-[#1E3A8A]"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      Maps
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleNativeShare()}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E]"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Share
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyShare()}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-3 py-1.5 text-xs font-extrabold text-[#14121E]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </button>
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#25D366] px-3 py-1.5 text-xs font-extrabold text-[#14121E]"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Group WA
                  </a>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="studio-btn-outline min-h-[38px] px-3 py-1.5 text-xs"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <button
                    type="button"
                    aria-label="Delete call sheet"
                    onClick={() => handleDeleteSheet(active.id)}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] p-1.5 text-[#9F1239]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* 1-Click Task Handoff Strip */}
              {onCreateTask && (
                <div className="rounded-2xl border-2 border-[#14121E] bg-[#FFFDF7] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 no-print">
                  <div className="min-w-0">
                    <div className="text-[11px] font-black uppercase tracking-wider text-[#0F766E]">
                      Task Handoff to Production Board
                    </div>
                    <p className="text-[11px] text-[#5B586B]">
                      Pick an assignee to turn this shoot or any individual shot into a tracked deliverable task.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label="Task handoff assignee"
                      value={handoffAssignee}
                      onChange={(e) => setHandoffAssignee(e.target.value)}
                      className="studio-input text-xs py-1.5 min-w-[140px] w-auto"
                    >
                      {assigneeOptions.length === 0 ? (
                        <option value="Production Team">Production Team</option>
                      ) : (
                        assigneeOptions.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))
                      )}
                    </select>
                    <button
                      type="button"
                      disabled={handoffBusyKey === `sheet:${active.id}`}
                      onClick={() => void handleHandoffToTask()}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[#14121E] px-3 py-1.5 text-xs font-extrabold transition ${
                        handedOffKeys[`sheet:${active.id}`]
                          ? 'bg-[#CCFBF1] text-[#0F766E]'
                          : 'bg-[#14121E] text-[#D7FF40] hover:opacity-90'
                      }`}
                    >
                      {handedOffKeys[`sheet:${active.id}`] ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Handed Off
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          {handoffBusyKey === `sheet:${active.id}`
                            ? 'Sending...'
                            : 'Hand Off Shoot'}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Crew Roster */}
              <div className="space-y-2">
                <h5 className="font-display text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                  Crew Roll Call ({active.crew.length})
                </h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {active.crew.map((c) => {
                    const waDigits = normalizeCrewWhatsAppPhone(c.phone);
                    const crewWaHref = waDigits
                      ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
                          buildCrewWhatsAppPingText(active, c, agencyName),
                        )}`
                      : `https://wa.me/?text=${encodeURIComponent(
                          buildCrewWhatsAppPingText(active, c, agencyName),
                        )}`;
                    return (
                      <div
                        key={c.id}
                        className="rounded-xl border border-[#14121E]/25 bg-[#FFFBF4] px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-[#14121E] truncate">
                            {c.name} <span className="font-normal text-[#5B586B]">· {c.role}</span>
                          </div>
                          <div className="text-[10px] font-mono text-[#5B586B]">Call: {c.callTime}</div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <a
                            href={crewWaHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`WhatsApp ping ${c.name}`}
                            title={`Send personal call time to ${c.name} on WhatsApp`}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#14121E] bg-[#25D366] px-2 py-1 text-[10px] font-extrabold text-[#14121E]"
                          >
                            <MessageCircle className="w-3 h-3" />
                            Ping
                          </a>
                          {c.phone && (
                            <a
                              href={`tel:${c.phone}`}
                              aria-label={`Call ${c.name}`}
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#14121E] bg-[#D7FF40] px-2 py-1 text-[10px] font-extrabold text-[#14121E]"
                            >
                              <Phone className="w-3 h-3" />
                              Call
                            </a>
                          )}
                          <button
                            type="button"
                            aria-label={`Remove ${c.name}`}
                            onClick={() =>
                              updateActive((s) => ({ ...s, crew: s.crew.filter((x) => x.id !== c.id) }))
                            }
                            className="p-1 text-[#9F1239]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_80px_auto] gap-2 no-print">
                  <input
                    type="text"
                    value={crewName}
                    onChange={(e) => setCrewName(e.target.value)}
                    placeholder="Crew name"
                    className="studio-input text-xs"
                  />
                  <input
                    type="text"
                    value={crewRole}
                    onChange={(e) => setCrewRole(e.target.value)}
                    placeholder="Role (DOP, Light)"
                    className="studio-input text-xs"
                  />
                  <input
                    type="tel"
                    value={crewPhone}
                    onChange={(e) => setCrewPhone(e.target.value)}
                    placeholder="Phone"
                    className="studio-input text-xs"
                  />
                  <input
                    type="time"
                    value={crewTime}
                    onChange={(e) => setCrewTime(e.target.value)}
                    className="studio-input text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!crewName.trim()) return;
                      updateActive((s) => ({
                        ...s,
                        crew: [
                          ...s.crew,
                          {
                            id: generateSafeId('cr'),
                            name: crewName.trim(),
                            role: crewRole.trim() || 'Crew',
                            phone: crewPhone.trim(),
                            callTime: crewTime,
                          },
                        ],
                      }));
                      setCrewName('');
                      setCrewRole('');
                      setCrewPhone('');
                    }}
                    className="min-h-[38px] rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E]"
                  >
                    + Add
                  </button>
                </div>
              </div>

              {/* Shot List & Packing Gear */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <h5 className="font-display text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                    Shot List ({active.shotList.filter((x) => x.done).length}/{active.shotList.length})
                  </h5>
                  <div className="space-y-1.5">
                    {active.shotList.map((item) => {
                      const shotKey = `shot:${active.id}:${item.id}`;
                      const isSent = Boolean(handedOffKeys[shotKey]);
                      return (
                        <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              updateActive((s) => ({
                                ...s,
                                shotList: s.shotList.map((x) =>
                                  x.id === item.id ? { ...x, done: !x.done } : x,
                                ),
                              }))
                            }
                            className={`flex items-center gap-2 text-left flex-1 min-w-0 ${
                              item.done ? 'line-through opacity-60' : 'font-semibold text-[#14121E]'
                            }`}
                          >
                            {item.done ? (
                              <CheckSquare className="w-4 h-4 text-[#0F766E] shrink-0" />
                            ) : (
                              <Square className="w-4 h-4 text-[#5B586B] shrink-0" />
                            )}
                            <span className="truncate">{item.label}</span>
                          </button>
                          <div className="flex items-center gap-1 shrink-0 no-print">
                            {onCreateTask && (
                              <button
                                type="button"
                                disabled={handoffBusyKey === shotKey}
                                onClick={() => void handleHandoffToTask(item.id, item.label)}
                                title={`Send "${item.label}" to task board`}
                                className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold ${
                                  isSent
                                    ? 'border-[#0F766E] bg-[#CCFBF1] text-[#0F766E]'
                                    : 'border-[#14121E]/25 bg-[#F5F2EB] text-[#14121E] hover:bg-[#D7FF40]'
                                }`}
                              >
                                {isSent ? <Check className="w-2.5 h-2.5" /> : <Send className="w-2.5 h-2.5" />}
                                {isSent ? 'Sent' : 'Task'}
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label="Remove shot"
                              onClick={() =>
                                updateActive((s) => ({
                                  ...s,
                                  shotList: s.shotList.filter((x) => x.id !== item.id),
                                }))
                              }
                              className="text-[#9F1239] p-0.5"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex gap-1.5 no-print">
                    <input
                      type="text"
                      value={newShot}
                      onChange={(e) => setNewShot(e.target.value)}
                      placeholder="Add shot..."
                      className="studio-input text-xs flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newShot.trim()) return;
                        updateActive((s) => ({
                          ...s,
                          shotList: [
                            ...s.shotList,
                            { id: generateSafeId('sh'), label: newShot.trim(), done: false },
                          ],
                        }));
                        setNewShot('');
                      }}
                      className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-3 text-xs font-extrabold text-[#14121E]"
                    >
                      Add
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <h5 className="font-display text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                    Packing Checklist ({active.packingList.filter((x) => x.done).length}/{active.packingList.length})
                  </h5>
                  <div className="space-y-1.5">
                    {active.packingList.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            updateActive((s) => ({
                              ...s,
                              packingList: s.packingList.map((x) =>
                                x.id === item.id ? { ...x, done: !x.done } : x,
                              ),
                            }))
                          }
                          className={`flex items-center gap-2 text-left flex-1 ${
                            item.done ? 'line-through opacity-60' : 'font-semibold text-[#14121E]'
                          }`}
                        >
                          {item.done ? (
                            <CheckSquare className="w-4 h-4 text-[#0F766E] shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-[#5B586B] shrink-0" />
                          )}
                          {item.label}
                        </button>
                        <button
                          type="button"
                          aria-label="Remove gear"
                          onClick={() =>
                            updateActive((s) => ({
                              ...s,
                              packingList: s.packingList.filter((x) => x.id !== item.id),
                            }))
                          }
                          className="text-[#9F1239] p-0.5"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-1.5 no-print">
                    <input
                      type="text"
                      value={newGear}
                      onChange={(e) => setNewGear(e.target.value)}
                      placeholder="Add gear item..."
                      className="studio-input text-xs flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newGear.trim()) return;
                        updateActive((s) => ({
                          ...s,
                          packingList: [
                            ...s.packingList,
                            { id: generateSafeId('pk'), label: newGear.trim(), done: false },
                          ],
                        }));
                        setNewGear('');
                      }}
                      className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] px-3 text-xs font-extrabold text-[#14121E]"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
