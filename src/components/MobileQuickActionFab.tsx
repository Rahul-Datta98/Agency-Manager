import React, { useEffect, useState } from 'react';
import { Clock, LogOut, MessageSquare, Mic, PhoneCall, Plus, X } from 'lucide-react';

interface MobileQuickActionFabProps {
  isClockedIn: boolean;
  clockBusy?: boolean;
  onQuickClockToggle: () => Promise<void> | void;
  onOpenVoiceNotes: () => void;
  onOpenLeadSheet: () => void;
  onOpenDiscuss: () => void;
}

export function MobileQuickActionFab({
  isClockedIn,
  clockBusy = false,
  onQuickClockToggle,
  onOpenVoiceNotes,
  onOpenLeadSheet,
  onOpenDiscuss,
}: MobileQuickActionFabProps) {
  const [open, setOpen] = useState(false);
  const [fabPulse, setFabPulse] = useState<'in' | 'out' | null>(null);

  useEffect(() => {
    if (!fabPulse) return;
    const t = window.setTimeout(() => setFabPulse(null), 1800);
    return () => window.clearTimeout(t);
  }, [fabPulse]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const runAction = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <div className="md:hidden fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-40 flex flex-col items-end gap-2">
      {open && (
        <div
          role="menu"
          aria-label="Mobile quick actions"
          className="flex flex-col items-end gap-2 animate-in fade-in slide-in-from-bottom-2 duration-150"
        >
          <button
            type="button"
            role="menuitem"
            disabled={clockBusy}
            onClick={() =>
              runAction(async () => {
                const nextKind: 'in' | 'out' = isClockedIn ? 'out' : 'in';
                await onQuickClockToggle();
                setFabPulse(nextKind);
              })
            }
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border-2 border-[#14121E] px-4 py-2 text-xs font-extrabold shadow-[3px_3px_0_#14121E] disabled:opacity-60 ${
              isClockedIn
                ? 'bg-[#FFE4E6] text-[#9F1239]'
                : 'bg-[#D7FF40] text-[#14121E]'
            }`}
          >
            {isClockedIn ? <LogOut className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
            <span>{isClockedIn ? 'Time Out Now' : 'Time In Now'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onOpenVoiceNotes)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#7C3AED] px-4 py-2 text-xs font-extrabold text-white shadow-[3px_3px_0_#14121E]"
          >
            <Mic className="w-4 h-4" />
            <span>Voice Note · Follow-Up</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onOpenLeadSheet)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border-2 border-[#14121E] bg-white px-4 py-2 text-xs font-extrabold text-[#14121E] shadow-[3px_3px_0_#14121E]"
          >
            <PhoneCall className="w-4 h-4 text-[#0D9488]" />
            <span>Lead Sheet</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onOpenDiscuss)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border-2 border-[#14121E] bg-white px-4 py-2 text-xs font-extrabold text-[#14121E] shadow-[3px_3px_0_#14121E]"
          >
            <MessageSquare className="w-4 h-4 text-[#FF5C35]" />
            <span>Team Discuss</span>
          </button>
        </div>
      )}

      <button
        type="button"
        aria-label={open ? 'Close quick actions' : 'Open quick actions'}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        className={`relative h-14 w-14 rounded-2xl border-2 border-[#14121E] flex items-center justify-center shadow-[4px_4px_0_#14121E] active:translate-y-0.5 transition ${
          open ? 'bg-[#14121E] text-[#D7FF40]' : 'bg-[#C2410C] text-white'
        } ${isClockedIn && !open ? 'ring-2 ring-[#D7FF40] ring-offset-2 ring-offset-[#14121E]/20' : ''} ${
          fabPulse === 'in'
            ? 'studio-clock-pulse-in'
            : fabPulse === 'out'
              ? 'studio-clock-pulse-out'
              : ''
        }`}
      >
        {isClockedIn && !open && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full border-2 border-[#14121E] bg-[#D7FF40]"
          />
        )}
        {open ? <X className="w-6 h-6" /> : <Plus className="w-6 h-6" />}
      </button>
    </div>
  );
}
