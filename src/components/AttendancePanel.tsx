import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Clock,
  Copy,
  Download,
  Fingerprint,
  LogIn,
  LogOut,
  MapPin,
  QrCode,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { ConfirmDeleteButton, useCanDelete } from './ConfirmDeleteButton';
import type { AttendanceLog } from '../types/erp';
import {
  formatHoursLabel,
  getActiveShiftElapsedLabel,
  getActiveShiftForUser,
  getLocalDateString,
  getLocalTimeString,
  summarizeAttendanceByMember,
} from '../utils/attendanceUtils';
import {
  checkOfficeGeofence,
  computeDailyOfficeQrToken,
  DEFAULT_OFFICE_GEOFENCE,
  loadOpsStore,
  saveOpsStore,
  verifyDailyOfficeQrToken,
  type OfficeGeofenceConfig,
} from '../utils/agencyOpsSuite';
import {
  checkWebAuthnSupport,
  enrollBiometricPasskey,
  formatBiometricCheckInNote,
  formatBiometricError,
  loadBiometricCredential,
  removeBiometricCredential,
  verifyBiometricPasskey,
  type BiometricCredentialRecord,
  type WebAuthnSupportInfo,
} from '../utils/webAuthnBiometric';

interface AttendancePanelProps {
  logs: AttendanceLog[];
  viewerEmail: string;
  viewerName: string;
  isOwnerView: boolean;
  onClockIn: (notes: string) => void | Promise<void>;
  onClockOut: (logId: string, notes: string) => void | Promise<void>;
  onDeleteLog?: (logId: string) => void | Promise<void>;
  compact?: boolean;
  ownerId?: string;
}

export function AttendancePanel({
  logs,
  viewerEmail,
  viewerName,
  isOwnerView,
  onClockIn,
  onClockOut,
  onDeleteLog,
  compact = false,
  ownerId = 'desi_muchads_hq',
}: AttendancePanelProps) {
  const canDelete = useCanDelete();
  const [noteText, setNoteText] = useState('');
  const [memberFilter, setMemberFilter] = useState('all');
  const [submitting, setSubmitting] = useState(false);
  const [nowTick, setNowTick] = useState(() => new Date());
  const [officeCfg, setOfficeCfg] = useState<OfficeGeofenceConfig>(() =>
    loadOpsStore<OfficeGeofenceConfig>('office_geo', ownerId, DEFAULT_OFFICE_GEOFENCE),
  );
  const [showQrPanel, setShowQrPanel] = useState(false);
  const [qrInput, setQrInput] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [checkingGps, setCheckingGps] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [bioSupport, setBioSupport] = useState<WebAuthnSupportInfo>({
    supported: false,
    platformAvailable: false,
  });
  const [bioCred, setBioCred] = useState<BiometricCredentialRecord | null>(() =>
    viewerEmail ? loadBiometricCredential(viewerEmail) : null,
  );
  const [bioBusy, setBioBusy] = useState(false);
  const [bioMsg, setBioMsg] = useState<{ kind: 'ok' | 'info'; text: string } | null>(null);
  const [punchFeedback, setPunchFeedback] = useState<{
    kind: 'in' | 'out';
    atTime: string;
    seq: number;
  } | null>(null);
  const punchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (punchTimerRef.current !== null) window.clearTimeout(punchTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setBioCred(viewerEmail ? loadBiometricCredential(viewerEmail) : null);
    void checkWebAuthnSupport().then((info) => {
      if (active) setBioSupport(info);
    });
    return () => {
      active = false;
    };
  }, [viewerEmail]);

  const triggerPunchFeedback = (kind: 'in' | 'out') => {
    if (punchTimerRef.current !== null) window.clearTimeout(punchTimerRef.current);
    setPunchFeedback({
      kind,
      atTime: getLocalTimeString(new Date()),
      seq: Date.now(),
    });
    punchTimerRef.current = window.setTimeout(() => {
      setPunchFeedback(null);
      punchTimerRef.current = null;
    }, 2600);
  };

  const SHIFT_NOTE_CHIPS = ['WFH', 'Studio Shoot', 'Client Visit', 'Sales Calls', 'Half Day'] as const;

  const todayIsoForQr = getLocalDateString(nowTick);
  const dailyToken = useMemo(
    () => computeDailyOfficeQrToken(ownerId, todayIsoForQr, officeCfg.qrSecret),
    [ownerId, todayIsoForQr, officeCfg.qrSecret],
  );

  useEffect(() => {
    saveOpsStore('office_geo', ownerId, officeCfg);
  }, [ownerId, officeCfg]);

  useEffect(() => {
    if (!showQrPanel) return;
    let active = true;
    QRCode.toDataURL(dailyToken, { width: 180, margin: 1, color: { dark: '#14121E', light: '#FFFFFF' } })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [showQrPanel, dailyToken]);

  const activeShift = useMemo(
    () => getActiveShiftForUser(logs, viewerEmail),
    [logs, viewerEmail],
  );

  // Update live elapsed clock once a minute while a shift is active
  useEffect(() => {
    if (!activeShift) return;
    const id = window.setInterval(() => setNowTick(new Date()), 30000);
    return () => window.clearInterval(id);
  }, [activeShift]);

  const sortedLogs = useMemo(() => {
    const cleanEmail = viewerEmail.trim().toLowerCase();
    const visible = isOwnerView
      ? logs
      : logs.filter((l) => l.userEmail.trim().toLowerCase() === cleanEmail);
    const filtered =
      isOwnerView && memberFilter !== 'all'
        ? visible.filter((l) => l.userEmail.trim().toLowerCase() === memberFilter)
        : visible;
    return [...filtered].sort((a, b) =>
      `${b.date} ${b.timeIn}`.localeCompare(`${a.date} ${a.timeIn}`),
    );
  }, [logs, viewerEmail, isOwnerView, memberFilter]);

  const summaries = useMemo(
    () => (isOwnerView ? summarizeAttendanceByMember(logs) : []),
    [isOwnerView, logs],
  );

  const todayStr = getLocalDateString(nowTick);
  const todayHours = useMemo(() => {
    const cleanEmail = viewerEmail.trim().toLowerCase();
    return logs
      .filter(
        (l) =>
          l.date === todayStr &&
          l.userEmail.trim().toLowerCase() === cleanEmail &&
          l.status === 'clocked_out',
      )
      .reduce((sum, l) => sum + (Number(l.totalHours) || 0), 0);
  }, [logs, todayStr, viewerEmail]);

  const handleClockInClick = async () => {
    if (submitting || activeShift) return;
    setSubmitting(true);
    try {
      await onClockIn(noteText.trim());
      setNoteText('');
      if (viewerEmail.trim()) triggerPunchFeedback('in');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClockOutClick = async () => {
    if (submitting || !activeShift) return;
    setSubmitting(true);
    try {
      await onClockOut(activeShift.id, noteText.trim() || activeShift.notes);
      setNoteText('');
      triggerPunchFeedback('out');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnableBiometric = async () => {
    if (bioBusy || !viewerEmail.trim()) return;
    setBioBusy(true);
    setBioMsg(null);
    try {
      const record = await enrollBiometricPasskey({
        userEmail: viewerEmail,
        displayName: viewerName || viewerEmail,
      });
      setBioCred(record);
      setBioMsg({
        kind: 'ok',
        text: `Biometric check-in enabled on ${record.deviceLabel}.`,
      });
    } catch (err) {
      setBioMsg({ kind: 'info', text: formatBiometricError(err) });
    } finally {
      setBioBusy(false);
    }
  };

  const handleBiometricPunch = async () => {
    if (bioBusy || submitting || !viewerEmail.trim()) return;
    setBioBusy(true);
    setBioMsg(null);
    try {
      const result = await verifyBiometricPasskey({ userEmail: viewerEmail });
      setBioCred(loadBiometricCredential(viewerEmail));
      const baseNote = activeShift ? noteText.trim() || activeShift.notes : noteText.trim();
      const verifiedNote = formatBiometricCheckInNote(baseNote, result.deviceLabel);
      setSubmitting(true);
      try {
        if (activeShift) {
          await onClockOut(activeShift.id, verifiedNote);
          setNoteText('');
          triggerPunchFeedback('out');
        } else {
          await onClockIn(verifiedNote);
          setNoteText('');
          triggerPunchFeedback('in');
        }
      } finally {
        setSubmitting(false);
      }
    } catch (err) {
      setBioMsg({ kind: 'info', text: formatBiometricError(err) });
    } finally {
      setBioBusy(false);
    }
  };

  const handleRemoveBiometric = () => {
    if (!viewerEmail.trim()) return;
    removeBiometricCredential(viewerEmail);
    setBioCred(null);
    setBioMsg({ kind: 'info', text: 'Biometric passkey removed from this device.' });
  };

  const handleExportCsv = () => {
    const rows = [
      ['Date', 'Employee', 'Email', 'Time In', 'Time Out', 'Hours', 'Status', 'Notes'],
      ...sortedLogs.map((l) => [
        l.date,
        l.userName,
        l.userEmail,
        l.timeIn,
        l.timeOut || '-',
        String(l.totalHours || 0),
        l.status === 'clocked_in' ? 'Clocked In' : 'Clocked Out',
        l.notes.replace(/"/g, '""'),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `desi-muchads-attendance-${todayStr}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Live Time In / Time Out Punch Card */}
      <div
        key={punchFeedback ? `punch-${punchFeedback.seq}` : 'punch-idle'}
        className={`studio-card p-4 sm:p-5 bg-white space-y-3 transition-colors duration-300 ${
          punchFeedback?.kind === 'in'
            ? 'studio-clock-pulse-in ring-2 ring-[#0F766E]'
            : punchFeedback?.kind === 'out'
              ? 'studio-clock-pulse-out ring-2 ring-[#E11D48]'
              : ''
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`relative h-11 w-11 rounded-2xl border-2 border-[#14121E] flex items-center justify-center shrink-0 transition-transform duration-300 ${
                punchFeedback?.kind === 'in'
                  ? 'bg-[#D7FF40] text-[#0F766E] scale-105'
                  : punchFeedback?.kind === 'out'
                    ? 'bg-[#FFE4E6] text-[#9F1239] scale-105'
                    : activeShift
                      ? 'bg-[#D7FF40] text-[#14121E]'
                      : 'bg-[#F5F2EB] text-[#5B586B]'
              }`}
            >
              {punchFeedback && (
                <span
                  aria-hidden="true"
                  className={`absolute inset-0 rounded-2xl animate-ping opacity-45 pointer-events-none ${
                    punchFeedback.kind === 'in' ? 'bg-[#0F766E]' : 'bg-[#E11D48]'
                  }`}
                />
              )}
              {punchFeedback ? (
                <Check className="relative w-5 h-5 stroke-[3]" />
              ) : (
                <Clock className="relative w-5 h-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-base sm:text-lg font-extrabold text-[#14121E]">
                  Attendance · Time In / Time Out
                </h3>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border border-[#14121E] px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                    activeShift
                      ? 'bg-[#CCFBF1] text-[#0F766E]'
                      : 'bg-[#F5F2EB] text-[#5B586B]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      activeShift ? 'bg-[#0F766E] animate-pulse' : 'bg-[#5B586B]'
                    }`}
                  />
                  {activeShift ? 'Clocked In' : 'Clocked Out'}
                </span>
              </div>
              <p className="text-xs text-[#5B586B] mt-0.5">
                {activeShift
                  ? `Started ${activeShift.date} at ${activeShift.timeIn} · Elapsed: ${getActiveShiftElapsedLabel(activeShift, nowTick)}`
                  : `${viewerName} · Completed today: ${formatHoursLabel(todayHours)}`}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {bioCred && (
              <button
                type="button"
                disabled={submitting || bioBusy}
                onClick={() => void handleBiometricPunch()}
                className={`inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#14121E] px-4 py-2.5 min-h-[44px] text-xs font-extrabold shadow-[3px_3px_0_#14121E] transition disabled:opacity-60 ${
                  activeShift
                    ? 'bg-[#14121E] text-[#FDA4AF] hover:bg-[#9F1239] hover:text-white'
                    : 'bg-[#0F766E] text-white hover:brightness-110'
                }`}
              >
                <Fingerprint className="w-4 h-4 shrink-0" />
                {bioBusy
                  ? 'Verifying...'
                  : activeShift
                    ? 'Bio Time Out'
                    : 'Bio Time In'}
              </button>
            )}
            {activeShift ? (
              <button
                type="button"
                disabled={submitting || bioBusy}
                onClick={() => void handleClockOutClick()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] px-4 py-2.5 min-h-[44px] text-xs font-extrabold text-[#9F1239] shadow-[3px_3px_0_#14121E] hover:bg-[#E11D48] hover:text-white transition disabled:opacity-60"
              >
                <LogOut className="w-4 h-4" />
                {submitting ? 'Saving...' : 'Time Out Now'}
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting || bioBusy}
                onClick={() => void handleClockInClick()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-2.5 min-h-[44px] text-xs font-extrabold text-[#14121E] shadow-[3px_3px_0_#14121E] hover:brightness-95 transition disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                {submitting ? 'Saving...' : 'Time In Now'}
              </button>
            )}
          </div>
        </div>

        {/* Biometric Passkey Setup & Status Row */}
        {viewerEmail.trim() && (bioCred || bioSupport.supported) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#14121E]/15 bg-[#FFFDF7] px-3 py-2 text-[11px]">
            <div className="flex items-center gap-2 min-w-0">
              <Fingerprint
                className={`w-4 h-4 shrink-0 ${bioCred ? 'text-[#0F766E]' : 'text-[#5B586B]'}`}
              />
              <span className="font-bold text-[#14121E] truncate">
                {bioCred
                  ? `Biometric Ready · ${bioCred.deviceLabel}`
                  : bioSupport.platformAvailable
                    ? 'Enable Face ID / Fingerprint for 1-tap verified check-ins'
                    : bioSupport.reason || 'Passkey biometrics optional on this device'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {bioCred ? (
                <button
                  type="button"
                  onClick={handleRemoveBiometric}
                  className="text-[11px] font-extrabold text-[#9F1239] hover:underline"
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  disabled={bioBusy}
                  onClick={() => void handleEnableBiometric()}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#14121E] bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition disabled:opacity-60"
                >
                  <Fingerprint className="w-3.5 h-3.5 text-[#0F766E]" />
                  {bioBusy ? 'Setting up...' : 'Enable Biometrics'}
                </button>
              )}
            </div>
          </div>
        )}

        {bioMsg && (
          <div
            role="status"
            className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold ${
              bioMsg.kind === 'ok'
                ? 'border-[#0F766E] bg-[#CCFBF1] text-[#0F766E]'
                : 'border-[#14121E]/20 bg-[#F5F2EB] text-[#14121E]'
            }`}
          >
            {bioMsg.text}
          </div>
        )}

        {punchFeedback && (
          <div
            role="status"
            aria-live="polite"
            className={`studio-toast-in flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-xs font-extrabold ${
              punchFeedback.kind === 'in'
                ? 'border-[#0F766E] bg-[#CCFBF1] text-[#0F766E]'
                : 'border-[#E11D48] bg-[#FFE4E6] text-[#9F1239]'
            }`}
          >
            <Check className="w-4 h-4 shrink-0 stroke-[2.5]" />
            <span>
              {punchFeedback.kind === 'in'
                ? `Successfully clocked in at ${punchFeedback.atTime}. Shift timer started.`
                : `Successfully clocked out at ${punchFeedback.atTime}. Hours saved to log.`}
            </span>
          </div>
        )}

        <input
          type="text"
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          placeholder={
            activeShift
              ? 'Optional wrap-up note before Time Out (e.g. Finished client calls)...'
              : 'Optional shift note before Time In (e.g. Morning lead follow-ups / WFH)...'
          }
          className="studio-input min-h-[40px] text-xs"
          maxLength={250}
        />

        {/* Quick one-tap shift note chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {SHIFT_NOTE_CHIPS.map((chip) => {
            const activeChip = noteText.toLowerCase().includes(chip.toLowerCase());
            return (
              <button
                key={chip}
                type="button"
                onClick={() =>
                  setNoteText((prev) => {
                    const trimmed = prev.trim();
                    if (trimmed.toLowerCase().includes(chip.toLowerCase())) {
                      return trimmed
                        .replace(new RegExp(`(^|\\s*·\\s*)${chip}(?=\\s*·\\s*|$)`, 'i'), '')
                        .replace(/^\s*·\s*|\s*·\s*$/g, '')
                        .trim();
                    }
                    return (trimmed ? `${trimmed} · ${chip}` : chip).slice(0, 250);
                  })
                }
                className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                  activeChip
                    ? 'border-[#14121E] bg-[#14121E] text-[#D7FF40]'
                    : 'border-[#14121E]/25 bg-[#FAF7F0] text-[#14121E] hover:bg-[#D7FF40]'
                }`}
              >
                {activeChip ? `✓ ${chip}` : `+ ${chip}`}
              </button>
            );
          })}
        </div>

        {/* Optional Zero-Cost GPS & Daily Rotating Office QR Controls */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={checkingGps || submitting || Boolean(activeShift)}
            onClick={() => {
              if (!navigator.geolocation) {
                setVerifyMsg('GPS not available on this browser.');
                return;
              }
              setCheckingGps(true);
              setVerifyMsg(null);
              navigator.geolocation.getCurrentPosition(
                (pos) => {
                  const res = checkOfficeGeofence(
                    { lat: pos.coords.latitude, lng: pos.coords.longitude },
                    officeCfg,
                  );
                  if (res.configured && res.distanceMeters !== null) {
                    const tag = res.withinRadius
                      ? `[GPS Verified · ${res.distanceMeters}m]`
                      : `[GPS Outside · ${res.distanceMeters}m]`;
                    setNoteText((prev) => `${tag} ${prev}`.trim().slice(0, 240));
                    setVerifyMsg(
                      res.withinRadius
                        ? `Within office radius (${res.distanceMeters}m away). Ready to Time In.`
                        : `Outside office radius (${res.distanceMeters}m > ${officeCfg.radiusMeters}m).`,
                    );
                  } else {
                    const tag = `[GPS ${pos.coords.latitude.toFixed(4)},${pos.coords.longitude.toFixed(4)}]`;
                    setNoteText((prev) => `${tag} ${prev}`.trim().slice(0, 240));
                    setVerifyMsg('Location attached to shift note. Owners can pin HQ coordinates below.');
                  }
                  setCheckingGps(false);
                },
                () => {
                  setVerifyMsg('Location permission denied — you can still Time In normally.');
                  setCheckingGps(false);
                },
                { timeout: 8000, enableHighAccuracy: true },
              );
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#14121E] bg-[#F5F2EB] px-3 py-1.5 text-[11px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition disabled:opacity-50"
          >
            <MapPin className="w-3.5 h-3.5" />
            {checkingGps ? 'Checking GPS...' : 'GPS Check-In'}
          </button>

          <button
            type="button"
            onClick={() => setShowQrPanel((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#14121E] bg-[#F5F2EB] px-3 py-1.5 text-[11px] font-extrabold text-[#14121E] hover:bg-[#D7FF40] transition"
          >
            <QrCode className="w-3.5 h-3.5" />
            {showQrPanel ? 'Hide Office QR' : 'Office QR Verify'}
          </button>

          <button
            type="button"
            onClick={async () => {
              const statusLine = activeShift
                ? `Clocked In since ${activeShift.timeIn} (${getActiveShiftElapsedLabel(activeShift, nowTick)})`
                : `Clocked Out · Completed ${formatHoursLabel(todayHours)}`;
              const shiftNote = (noteText.trim() || activeShift?.notes || '').trim();
              const summary = [
                `${viewerName} · ${todayStr}`,
                `Status: ${statusLine}`,
                shiftNote ? `Note: ${shiftNote}` : '',
              ]
                .filter(Boolean)
                .join('\n');
              try {
                await navigator.clipboard.writeText(summary);
                setCopiedSummary(true);
                window.setTimeout(() => setCopiedSummary(false), 1800);
              } catch {
                setVerifyMsg('Could not copy summary — clipboard blocked.');
              }
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#14121E] bg-white px-3 py-1.5 text-[11px] font-extrabold text-[#14121E] hover:bg-[#CCFBF1] transition"
          >
            {copiedSummary ? (
              <Check className="w-3.5 h-3.5 text-[#0F766E]" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedSummary ? 'Copied!' : 'Copy Summary'}
          </button>

          {verifyMsg && (
            <span className="text-[11px] font-bold text-[#0F766E] inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              {verifyMsg}
            </span>
          )}
        </div>

        {showQrPanel && (
          <div className="rounded-xl border-2 border-[#14121E] bg-[#FFFBF4] p-3.5 grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-4 items-center">
            {isOwnerView && qrDataUrl && (
              <div className="rounded-xl border-2 border-[#14121E] bg-white p-2 text-center">
                <img src={qrDataUrl} alt="Daily Office Check-In QR" className="w-28 h-28 mx-auto" />
                <div className="mt-1 font-mono text-[10px] font-black text-[#14121E]">
                  {dailyToken}
                </div>
              </div>
            )}
            <div className="space-y-2 text-xs">
              <div className="font-extrabold text-[#14121E]">
                {isOwnerView
                  ? `Daily Rotating Office QR (${todayIsoForQr})`
                  : 'Enter or scan today’s office QR code'}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="DM-QR-YYYYMMDD-XXXXXX"
                  className="studio-input text-xs font-mono flex-1 min-w-[180px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const ok = verifyDailyOfficeQrToken(
                      qrInput,
                      ownerId,
                      todayIsoForQr,
                      officeCfg.qrSecret,
                    );
                    if (ok) {
                      setNoteText((prev) => `[Office QR · ${todayIsoForQr}] ${prev}`.trim().slice(0, 240));
                      setVerifyMsg('Daily Office QR verified! Tap Time In Now.');
                    } else {
                      setVerifyMsg('QR token did not match today’s studio code.');
                    }
                  }}
                  className="rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3 py-1.5 text-xs font-extrabold text-[#14121E]"
                >
                  Verify Code
                </button>
              </div>
              {isOwnerView && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (!navigator.geolocation) return;
                      navigator.geolocation.getCurrentPosition((pos) => {
                        setOfficeCfg((prev) => ({
                          ...prev,
                          lat: pos.coords.latitude,
                          lng: pos.coords.longitude,
                        }));
                        setVerifyMsg(`HQ pinned at ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)} (${officeCfg.radiusMeters}m radius).`);
                      });
                    }}
                    className="text-[11px] font-extrabold text-[#6D28D9] underline"
                  >
                    Pin Current Location as Office HQ ({officeCfg.radiusMeters}m)
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Owner Team Summary Cards */}
      {isOwnerView && !compact && summaries.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-xs font-extrabold uppercase tracking-wider text-[#14121E] flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#6D28D9]" />
              Team Attendance Overview ({summaries.filter((s) => s.currentlyClockedIn).length} active now)
            </h4>
            <button
              type="button"
              onClick={handleExportCsv}
              className="studio-btn-outline px-3 py-1.5 text-[11px]"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {summaries.map((sum) => (
              <button
                key={sum.userEmail}
                type="button"
                onClick={() =>
                  setMemberFilter((prev) =>
                    prev === sum.userEmail.toLowerCase() ? 'all' : sum.userEmail.toLowerCase(),
                  )
                }
                className={`text-left rounded-xl border-2 border-[#14121E] p-3 transition ${
                  memberFilter === sum.userEmail.toLowerCase()
                    ? 'bg-[#D7FF40] shadow-[3px_3px_0_#14121E]'
                    : 'bg-white hover:bg-[#FFFBF4]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-xs font-extrabold text-[#14121E] truncate">
                    {sum.userName}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold border border-[#14121E] shrink-0 ${
                      sum.currentlyClockedIn
                        ? 'bg-[#CCFBF1] text-[#0F766E]'
                        : 'bg-[#F5F2EB] text-[#5B586B]'
                    }`}
                  >
                    {sum.currentlyClockedIn ? 'IN' : 'OUT'}
                  </span>
                </div>
                <div className="text-[11px] text-[#5B586B] mt-1">
                  {sum.shiftsCount} shift{sum.shiftsCount === 1 ? '' : 's'} ·{' '}
                  <strong className="text-[#14121E]">{formatHoursLabel(sum.totalHours)}</strong>
                </div>
                <div className="text-[10px] text-[#5B586B] mt-0.5">
                  Last: {sum.lastDate} ({sum.lastTimeIn} – {sum.lastTimeOut || 'Now'})
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Punch Log History Table */}
      <div className="studio-card overflow-hidden bg-white">
        <div className="px-4 py-2.5 bg-[#F5F2EB] border-b-2 border-[#14121E] flex flex-wrap items-center justify-between gap-2">
          <span className="font-display text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
            {isOwnerView ? 'All Team Time Logs' : 'My Time In / Time Out Log'} ({sortedLogs.length})
          </span>
          {isOwnerView && memberFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setMemberFilter('all')}
              className="text-[11px] font-extrabold text-[#6D28D9] underline"
            >
              Show Everyone
            </button>
          )}
        </div>

        {sortedLogs.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs font-semibold text-[#5B586B]">
            No attendance logs yet. Tap <strong>Time In Now</strong> above to start tracking.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FFFDF8] border-b border-[#14121E]/15 text-[10px] font-extrabold uppercase tracking-wider text-[#5B586B]">
                <tr>
                  <th className="px-3.5 py-2">Date</th>
                  {isOwnerView && <th className="px-3.5 py-2">Member</th>}
                  <th className="px-3.5 py-2">Time In</th>
                  <th className="px-3.5 py-2">Time Out</th>
                  <th className="px-3.5 py-2">Hours</th>
                  <th className="px-3.5 py-2">Notes</th>
                  {isOwnerView && canDelete && onDeleteLog && <th className="px-3.5 py-2 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#14121E]/10">
                {(compact ? sortedLogs.slice(0, 8) : sortedLogs.slice(0, 60)).map((log) => (
                  <tr key={log.id} className="hover:bg-[#FFFBF4]">
                    <td className="px-3.5 py-2.5 font-mono font-bold text-[#14121E] whitespace-nowrap">
                      {log.date}
                    </td>
                    {isOwnerView && (
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className="font-bold text-[#14121E]">{log.userName}</div>
                        <div className="text-[10px] text-[#5B586B]">{log.userEmail}</div>
                      </td>
                    )}
                    <td className="px-3.5 py-2.5 font-mono font-bold text-[#0F766E] whitespace-nowrap">
                      {log.timeIn}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono font-bold text-[#9F1239] whitespace-nowrap">
                      {log.timeOut || (
                        <span className="rounded bg-[#CCFBF1] px-1.5 py-0.5 text-[10px] text-[#0F766E]">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 font-bold text-[#14121E] whitespace-nowrap">
                      {log.status === 'clocked_in' ? '—' : formatHoursLabel(log.totalHours)}
                    </td>
                    <td className="px-3.5 py-2.5 text-[#5B586B] max-w-[200px] truncate">
                      {log.notes || '—'}
                    </td>
                    {isOwnerView && canDelete && onDeleteLog && (
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <ConfirmDeleteButton
                          ariaLabel={`Delete attendance log ${log.date}`}
                          onConfirm={() => onDeleteLog(log.id)}
                          size="xs"
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
