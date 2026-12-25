import React, { useMemo, useState } from 'react';
import { BadgeCheck, Check, Copy, Download } from 'lucide-react';
import {
  buildIdBadgeMatrix,
  getAvatarTonePreset,
  getInitials,
  type AvatarToneId,
} from '../utils/employeeActivation';
import type { Department, EmployeeAuthProvider } from '../types/erp';

interface EmployeeIdBadgeCardProps {
  employeeCode: string;
  fullName: string;
  preferredName?: string;
  email: string;
  department: Department;
  authProvider: EmployeeAuthProvider;
  statusLabel: 'Pending Approval' | 'Email Verified' | 'Active Employee' | 'Declined';
  avatarTone?: AvatarToneId;
  skills?: string;
  agencyName?: string;
  onCopied?: () => void;
}

export function EmployeeIdBadgeCard({
  employeeCode,
  fullName,
  preferredName,
  email,
  department,
  authProvider,
  statusLabel,
  avatarTone = 'violet',
  skills = '',
  agencyName = 'Desi Muchads',
  onCopied,
}: EmployeeIdBadgeCardProps) {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const tone = getAvatarTonePreset(avatarTone);
  const displayName = (preferredName?.trim() || fullName?.trim() || 'New Team Member').slice(0, 48);
  const initials = getInitials(displayName);
  const matrix = useMemo(() => buildIdBadgeMatrix(employeeCode, 9), [employeeCode]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(employeeCode);
    } catch {
      // ignore clipboard fallback
    }
    setCopied(true);
    onCopied?.();
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadPng = () => {
    if (typeof document === 'undefined') return;
    setDownloading(true);
    try {
      const width = 880;
      const height = 520;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Dark studio card backdrop
      ctx.fillStyle = '#14121E';
      ctx.fillRect(0, 0, width, height);

      // Department top stripe
      ctx.fillStyle = tone.bg;
      ctx.fillRect(0, 0, width, 18);

      // Subtle lime bottom accent line
      ctx.fillStyle = '#C8FF2E';
      ctx.fillRect(0, height - 10, width, 10);

      // Outer border
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, width - 4, height - 4);

      // Brand wordmark
      ctx.fillStyle = '#C8FF2E';
      ctx.font = '800 22px system-ui, -apple-system, sans-serif';
      ctx.fillText(agencyName.toUpperCase(), 48, 72);

      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.font = '600 18px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${department}  ·  ${statusLabel}`, 48, 104);

      // Initials Avatar circle
      ctx.fillStyle = tone.bg;
      ctx.beginPath();
      ctx.arc(108, 210, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#C8FF2E';
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.fillStyle = tone.fg;
      ctx.font = '800 42px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initials, 108, 212);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      // Employee name & email
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 38px system-ui, -apple-system, sans-serif';
      ctx.fillText(displayName.slice(0, 26), 192, 206);

      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.font = '500 22px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(email.slice(0, 34), 192, 242);

      // Employee ID block
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(48, 318, 560, 128);
      ctx.strokeStyle = 'rgba(200,255,46,0.5)';
      ctx.lineWidth = 2;
      ctx.strokeRect(48, 318, 560, 128);

      ctx.fillStyle = '#C8FF2E';
      ctx.font = '700 16px system-ui, -apple-system, sans-serif';
      ctx.fillText('ASSIGNED EMPLOYEE ID', 74, 356);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 48px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(employeeCode, 74, 416);

      // Matrix QR-style identifier on right
      const qrSize = 156;
      const qrX = width - 48 - qrSize;
      const qrY = 290;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(qrX - 10, qrY - 10, qrSize + 20, qrSize + 20);
      const cell = qrSize / matrix.length;
      ctx.fillStyle = '#14121E';
      for (let r = 0; r < matrix.length; r += 1) {
        for (let c = 0; c < matrix[r].length; c += 1) {
          if (matrix[r][c]) {
            ctx.fillRect(
              Math.floor(qrX + c * cell),
              Math.floor(qrY + r * cell),
              Math.ceil(cell),
              Math.ceil(cell),
            );
          }
        }
      }

      const authLine = authProvider === 'google' ? 'Google OAuth' : 'Email + Password';
      ctx.fillStyle = 'rgba(255,255,255,0.58)';
      ctx.font = '600 15px system-ui, -apple-system, sans-serif';
      ctx.fillText(`Verified via Firebase · ${authLine}`, 48, 484);

      const url = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = url;
      link.download = `${employeeCode.toLowerCase()}-agency-pass.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      window.setTimeout(() => setDownloading(false), 300);
    }
  };

  return (
    <div className="rounded-2xl border-2 border-[#14121E] bg-[#14121E] text-white overflow-hidden shadow-[5px_5px_0_var(--studio-pop)]">
      {/* Department color bar */}
      <div className="h-2.5 w-full" style={{ backgroundColor: tone.bg }} />

      <div className="p-4 sm:p-5 space-y-4">
        {/* Card header */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase text-[#C8FF2E]">
              <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{agencyName} Pass</span>
            </div>
            <div className="text-xs text-white/70 truncate">
              {department} · {statusLabel}
            </div>
          </div>

          <div
            className="h-11 w-11 rounded-xl border-2 border-[#C8FF2E] flex items-center justify-center font-display text-sm font-extrabold shrink-0"
            style={{ backgroundColor: tone.bg, color: tone.fg }}
            aria-hidden="true"
          >
            {initials}
          </div>
        </div>

        {/* Name & Email */}
        <div className="space-y-0.5 min-w-0">
          <div className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white truncate">
            {displayName}
          </div>
          <div className="font-mono text-xs text-white/75 truncate">{email}</div>
          {skills.trim() && (
            <div className="text-[11px] text-[#C8FF2E]/90 truncate pt-0.5">{skills.trim()}</div>
          )}
        </div>

        {/* Employee ID + deterministic matrix badge */}
        <div className="flex items-end justify-between gap-3 pt-2 border-t border-white/15">
          <div className="space-y-1 min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-white/60">
              Assigned Employee ID
            </div>
            <div className="font-mono text-xl sm:text-2xl font-extrabold tabular-nums text-white tracking-tight">
              {employeeCode}
            </div>
            <div className="text-[11px] text-white/65">
              {authProvider === 'google' ? 'Google Sign-In' : 'Email + Password (Protected)'}
            </div>
          </div>

          <div
            className="rounded-lg bg-white p-1.5 shrink-0"
            title={`Visual pass identifier for ${employeeCode}`}
            aria-label={`Pass code pattern for ${employeeCode}`}
          >
            <svg width="54" height="54" viewBox="0 0 9 9" className="block" shapeRendering="crispEdges">
              {matrix.map((row, r) =>
                row.map((on, c) =>
                  on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#14121E" /> : null,
                ),
              )}
            </svg>
          </div>
        </div>

        {/* Pass actions */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#C8FF2E] bg-[#C8FF2E] px-3 py-2 min-h-[40px] text-xs font-extrabold text-[#14121E] hover:brightness-95 transition whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
            {copied ? 'Copied ID' : 'Copy ID'}
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadPng}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2 min-h-[40px] text-xs font-bold text-white hover:bg-white/20 transition whitespace-nowrap disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            {downloading ? 'Saving...' : 'Save Pass'}
          </button>
        </div>
      </div>
    </div>
  );
}
