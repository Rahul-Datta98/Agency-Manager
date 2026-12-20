import React from 'react';
import { FolderLock, Receipt, Share2, UserPlus, X } from 'lucide-react';
import type { SharedPayload } from '../utils/agencyOpsSuite';

interface ShareTargetBannerProps {
  payload: SharedPayload | null;
  onDismiss: () => void;
  onRouteToLead: (payload: SharedPayload) => void;
  onRouteToExpense: (payload: SharedPayload) => void;
  onRouteToVault: (payload: SharedPayload) => void;
}

export function ShareTargetBanner({
  payload,
  onDismiss,
  onRouteToLead,
  onRouteToExpense,
  onRouteToVault,
}: ShareTargetBannerProps) {
  if (!payload) return null;

  return (
    <div
      role="region"
      aria-label="Shared item received"
      className="mb-4 rounded-2xl border-2 border-[#14121E] bg-[#D7FF40] p-3.5 text-[#14121E] shadow-[4px_4px_0_#14121E] space-y-2.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Share2 className="w-4 h-4 shrink-0" />
          <div className="font-display text-xs sm:text-sm font-black">
            Received from Mobile Share Sheet — Save to Desi Muchads ERP
          </div>
        </div>
        <button
          type="button"
          aria-label="Dismiss shared item"
          onClick={onDismiss}
          className="rounded-lg border border-[#14121E] bg-white p-1 text-[#14121E]"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="rounded-xl border border-[#14121E]/30 bg-white/90 px-3 py-2 text-xs text-[#14121E] whitespace-pre-wrap break-words max-h-24 overflow-y-auto">
        {payload.combined}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onRouteToLead(payload)}
          className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-white px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:bg-[#14121E] hover:text-[#D7FF40] transition"
        >
          <UserPlus className="w-3.5 h-3.5" />
          New Lead
        </button>
        <button
          type="button"
          onClick={() => onRouteToExpense(payload)}
          className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-white px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:bg-[#14121E] hover:text-[#D7FF40] transition"
        >
          <Receipt className="w-3.5 h-3.5" />
          Expense Claim
        </button>
        <button
          type="button"
          onClick={() => onRouteToVault(payload)}
          className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-white px-3 py-1.5 text-xs font-extrabold text-[#14121E] hover:bg-[#14121E] hover:text-[#D7FF40] transition"
        >
          <FolderLock className="w-3.5 h-3.5" />
          File Vault Link
        </button>
      </div>
    </div>
  );
}
