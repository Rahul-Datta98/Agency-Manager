import React from 'react';
import { ArrowRight, CalendarDays, Clock, Sparkles, UserCheck, X } from 'lucide-react';
import type { NavSection } from '../types/erp';

interface FirstLoginWelcomeModalProps {
  open: boolean;
  fullName: string;
  employeeCode: string;
  department: string;
  agencyName: string;
  onNavigate: (section: NavSection) => void;
  onClose: () => void;
}

export function FirstLoginWelcomeModal({
  open,
  fullName,
  employeeCode,
  department,
  agencyName,
  onNavigate,
  onClose,
}: FirstLoginWelcomeModalProps) {
  if (!open) return null;

  const firstName = (fullName || 'Team Member').trim().split(/\s+/)[0];

  const jump = (section: NavSection) => {
    onClose();
    onNavigate(section);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 studio-glass-bar flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-tour-title"
    >
      <div className="studio-card max-w-xl w-full p-5 sm:p-7 space-y-5 studio-onboard-reveal">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--studio-accent)]">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Workspace Activated · {employeeCode}</span>
            </div>
            <h2
              id="welcome-tour-title"
              className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--studio-ink)] leading-tight"
            >
              Welcome aboard, {firstName}!
            </h2>
            <p className="text-sm text-[var(--studio-muted)]">
              Your {department} modules inside {agencyName} are live. Here are your three Day-1 shortcuts:
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close welcome guide"
            className="rounded-lg border border-[var(--studio-border-soft)] p-2 text-[var(--studio-muted)] hover:text-[var(--studio-ink)] hover:bg-[var(--studio-well)] transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => jump('hr')}
            className="studio-card-sm p-3.5 text-left space-y-2 hover:border-[var(--studio-ink)] transition group"
          >
            <div className="h-9 w-9 rounded-xl bg-[#0D9488]/15 text-[#0D9488] flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
            <div className="text-xs font-extrabold text-[var(--studio-ink)]">1. Time In &amp; Bio Check</div>
            <p className="text-[11px] text-[var(--studio-muted)] leading-snug">
              Start your shift with Face ID / Fingerprint or standard Time In.
            </p>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--studio-teal)] group-hover:translate-x-0.5 transition-transform">
              Open HR <ArrowRight className="w-3 h-3" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => jump('deliverables')}
            className="studio-card-sm p-3.5 text-left space-y-2 hover:border-[var(--studio-ink)] transition group"
          >
            <div className="h-9 w-9 rounded-xl bg-[var(--studio-soft)] text-[var(--studio-accent)] flex items-center justify-center">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div className="text-xs font-extrabold text-[var(--studio-ink)]">2. Tasks &amp; Call Sheets</div>
            <p className="text-[11px] text-[var(--studio-muted)] leading-snug">
              View your Day-1 starter deliverables, shoot schedules &amp; handoffs.
            </p>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--studio-accent)] group-hover:translate-x-0.5 transition-transform">
              Open Projects <ArrowRight className="w-3 h-3" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => jump('crm')}
            className="studio-card-sm p-3.5 text-left space-y-2 hover:border-[var(--studio-ink)] transition group"
          >
            <div className="h-9 w-9 rounded-xl bg-[var(--studio-warm)] text-[#EA580C] flex items-center justify-center">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="text-xs font-extrabold text-[var(--studio-ink)]">3. CRM &amp; Daily Hub</div>
            <p className="text-[11px] text-[var(--studio-muted)] leading-snug">
              Track leads, timed call logs, and team discussions in one place.
            </p>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#EA580C] group-hover:translate-x-0.5 transition-transform">
              Open CRM <ArrowRight className="w-3 h-3" />
            </span>
          </button>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="studio-btn-primary px-5 py-2.5 min-h-[42px] text-xs"
          >
            Start Working
          </button>
        </div>
      </div>
    </div>
  );
}
