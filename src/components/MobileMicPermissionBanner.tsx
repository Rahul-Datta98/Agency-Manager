import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Mic, X } from 'lucide-react';
import { useMicPermission } from '../hooks/useMicPermission';
import { shouldShowMobileMicBanner } from '../utils/micPermission';

interface MobileMicPermissionBannerProps {
  onGranted?: () => void;
}

export function MobileMicPermissionBanner({ onGranted }: MobileMicPermissionBannerProps) {
  const {
    permission,
    checking,
    requesting,
    error,
    isMobile,
    inSecureContext,
    bannerDismissed,
    requestPermission,
    dismissBanner,
  } = useMicPermission();
  const [justGranted, setJustGranted] = useState(false);

  useEffect(() => {
    if (!justGranted) return;
    const t = window.setTimeout(() => setJustGranted(false), 3200);
    return () => window.clearTimeout(t);
  }, [justGranted]);

  const showPrompt = shouldShowMobileMicBanner({
    permission,
    isMobile,
    dismissed: bannerDismissed,
    inSecureContext,
  });

  if (checking && !error && !justGranted) return null;

  if (justGranted) {
    return (
      <div
        role="status"
        className="fixed bottom-36 left-3 right-3 z-40 md:hidden rounded-2xl border-2 border-[#14121E] bg-[#CCFBF1] px-3.5 py-2.5 text-[#0F766E] shadow-[4px_4px_0_#14121E] flex items-center gap-2"
      >
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        <span className="text-xs font-extrabold">Microphone enabled. You can now input voice notes directly.</span>
      </div>
    );
  }

  if (!showPrompt && !(isMobile && error && !bannerDismissed)) {
    return null;
  }

  const handleAllow = async () => {
    const ok = await requestPermission();
    if (ok) {
      setJustGranted(true);
      onGranted?.();
    }
  };

  return (
    <div
      role="region"
      aria-label="Enable microphone for voice input"
      className="fixed bottom-36 left-3 right-3 z-40 md:hidden rounded-2xl border-2 border-[#14121E] bg-[#FFFBF4] p-3.5 shadow-[4px_4px_0_#14121E] space-y-2.5"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="h-9 w-9 shrink-0 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] flex items-center justify-center text-[#14121E]">
            <Mic className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-[#14121E] leading-tight">
              Enable Microphone for Voice Input
            </p>
            <p className="text-[11px] font-semibold text-[#5B586B] mt-0.5 leading-snug">
              Allow mic access so you can record call notes and dictate directly on your phone.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={dismissBanner}
          aria-label="Dismiss microphone prompt"
          className="h-7 w-7 shrink-0 rounded-lg border border-[#14121E]/25 bg-white text-[#14121E] flex items-center justify-center hover:bg-[#F5F2EB]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[#E11D48] bg-[#FFE4E6] px-2.5 py-1.5 text-[11px] font-bold text-[#9F1239] flex items-start gap-1.5"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={requesting}
          onClick={() => void handleAllow()}
          className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#7C3AED] px-3.5 py-2 text-xs font-extrabold text-white shadow-[2px_2px_0_#14121E] active:translate-y-0.5 disabled:opacity-60"
        >
          {requesting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Mic className="h-4 w-4" />
          )}
          <span>{requesting ? 'Requesting Access...' : 'Allow Microphone'}</span>
        </button>
        <button
          type="button"
          onClick={dismissBanner}
          className="min-h-[42px] rounded-xl border-2 border-[#14121E] bg-white px-3.5 py-2 text-xs font-extrabold text-[#14121E] hover:bg-[#F5F2EB]"
        >
          Not Now
        </button>
      </div>
    </div>
  );
}
