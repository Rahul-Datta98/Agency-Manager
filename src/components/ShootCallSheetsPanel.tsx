import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckSquare,
  Clapperboard,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  Square,
  Trash2,
} from 'lucide-react';
import {
  buildCallSheetSummaryText,
  loadOpsStore,
  saveOpsStore,
  type ShootCallSheet,
} from '../utils/agencyOpsSuite';
import { generateSafeId } from '../utils/erpCalculations';
import { getTodayIsoLocal } from '../utils/recurringExpenses';

interface ShootCallSheetsPanelProps {
  ownerId: string;
  agencyName: string;
  clientNames: string[];
}

export function ShootCallSheetsPanel({
  ownerId,
  agencyName,
  clientNames,
}: ShootCallSheetsPanelProps) {
  const [sheets, setSheets] = useState<ShootCallSheet[]>(() =>
    loadOpsStore<ShootCallSheet[]>('call_sheets', ownerId, []),
  );
  const [selectedId, setSelectedId] = useState<string>('');
  const [creating, setCreating] = useState(false);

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

  const waUrl = active
    ? `https://wa.me/?text=${encodeURIComponent(buildCallSheetSummaryText(active, agencyName))}`
    : '#';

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
              Offline-ready mobile sheets with call time, Maps pin, tap-to-call crew, shot list, and packing checklist.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[var(--studio-accent)] px-3.5 py-2 text-xs font-extrabold text-[var(--studio-accent-fg)] shadow-[2px_2px_0_#14121E]"
        >
          <Plus className="w-4 h-4" />
          {creating ? 'Close Form' : 'New Call Sheet'}
        </button>
      </div>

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
              className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-1.5 text-xs font-extrabold text-[#14121E]"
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
            Create a mobile-friendly shoot sheet once — it stays saved offline on this device for basement/location shoots.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4">
          <div className="space-y-2">
            {sheets.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedId(s.id)}
                className={`w-full text-left rounded-xl border-2 border-[#14121E] p-3 transition ${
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
                <div className="flex flex-wrap items-center gap-2 no-print">
                  {active.mapsUrl && (
                    <a
                      href={active.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#E0E7FF] px-3 py-1.5 text-xs font-extrabold text-[#1E3A8A]"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      Maps
                    </a>
                  )}
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl border-2 border-[#14121E] bg-[#25D366] px-3 py-1.5 text-xs font-extrabold text-[#14121E]"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="studio-btn-outline px-3 py-1.5 text-xs"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <button
                    type="button"
                    aria-label="Delete call sheet"
                    onClick={() => handleDeleteSheet(active.id)}
                    className="rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] p-1.5 text-[#9F1239]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Crew Roster */}
              <div className="space-y-2">
                <h5 className="font-display text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                  Crew Roll Call ({active.crew.length})
                </h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {active.crew.map((c) => (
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
                        {c.phone && (
                          <a
                            href={`tel:${c.phone}`}
                            aria-label={`Call ${c.name}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-[#D7FF40] px-2 py-1 text-[10px] font-extrabold text-[#14121E]"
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
                  ))}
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
                    className="rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E]"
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
                    {active.shotList.map((item) => (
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
                    ))}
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
