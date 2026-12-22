import { useCallback, useEffect, useState } from 'react';
import {
  CALL_SESSION_EVENT,
  CALL_TIMER_STORAGE_KEY,
  computeElapsedSeconds,
  loadActiveCallSession,
  saveActiveCallSession,
  startActiveCallSession,
  type ActiveCallSession,
} from '../utils/callTimerUtils';

/**
 * Tracks any phone call started from a `tel:` link anywhere in the app.
 * Automatically persists start timestamp in `localStorage` and pops open the
 * post-call log card when the user returns to the app (`visibilitychange` / `focus`).
 */
export function useCallTimer(enabled = true) {
  const [activeSession, setActiveSession] = useState<ActiveCallSession | null>(() =>
    enabled ? loadActiveCallSession() : null,
  );
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(() => {
    const initial = enabled ? loadActiveCallSession() : null;
    return computeElapsedSeconds(initial, Date.now());
  });
  const [returnedPromptOpen, setReturnedPromptOpen] = useState(false);
  const [frozenDurationSeconds, setFrozenDurationSeconds] = useState<number | null>(null);

  const syncFromStorage = useCallback(() => {
    const loaded = loadActiveCallSession();
    setActiveSession(loaded);
    if (!loaded) {
      setReturnedPromptOpen(false);
      setFrozenDurationSeconds(null);
      setElapsedSeconds(0);
    } else {
      setElapsedSeconds(computeElapsedSeconds(loaded, Date.now()));
    }
  }, []);

  // Sync across tabs & internal custom events
  useEffect(() => {
    if (!enabled) return;
    const onCustom = (ev: Event) => {
      const detail = (ev as CustomEvent<ActiveCallSession | null>).detail;
      setActiveSession(detail ?? null);
      if (!detail) {
        setReturnedPromptOpen(false);
        setFrozenDurationSeconds(null);
        setElapsedSeconds(0);
      } else {
        setFrozenDurationSeconds(null);
        setReturnedPromptOpen(false);
        setElapsedSeconds(computeElapsedSeconds(detail, Date.now()));
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === CALL_TIMER_STORAGE_KEY) {
        syncFromStorage();
      }
    };
    window.addEventListener(CALL_SESSION_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CALL_SESSION_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, [enabled, syncFromStorage]);

  // Global delegated fallback so ANY `a[href^="tel:"]` link starts the timer automatically
  useEffect(() => {
    if (!enabled) return;
    const onDocClick = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      const anchor = target?.closest?.('a[href^="tel:"]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const rawHref = anchor.getAttribute('href') || '';
      const phone = decodeURIComponent(rawHref.replace(/^tel:/i, '')).trim();
      if (!phone) return;
      // Delay slightly so any explicit rich onClick handler on the button wins first
      window.setTimeout(() => {
        const current = loadActiveCallSession();
        if (current && Date.now() - current.startedAtMs < 1500) {
          return;
        }
        startActiveCallSession({
          businessName: anchor.dataset.callBusiness || anchor.title || phone,
          contactName: anchor.dataset.callContact || '',
          phone,
          reminderId: anchor.dataset.callReminderId || undefined,
          leadId: anchor.dataset.callLeadId || undefined,
          clientId: anchor.dataset.callClientId || undefined,
          source: 'other',
        });
      }, 0);
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [enabled]);

  // Live 1s elapsed timer while call session is active and not yet frozen
  useEffect(() => {
    if (!enabled || !activeSession || frozenDurationSeconds !== null) return;
    setElapsedSeconds(computeElapsedSeconds(activeSession, Date.now()));
    const id = window.setInterval(() => {
      setElapsedSeconds(computeElapsedSeconds(activeSession, Date.now()));
    }, 1000);
    return () => window.clearInterval(id);
  }, [enabled, activeSession, frozenDurationSeconds]);

  // Auto-open post-call prompt when user returns from native dialer app
  useEffect(() => {
    if (!enabled || !activeSession || returnedPromptOpen) return;
    const handleReturn = () => {
      if (document.hidden) return;
      const secs = computeElapsedSeconds(activeSession, Date.now());
      if (secs >= 2) {
        setFrozenDurationSeconds((prev) => (prev !== null ? prev : secs));
        setElapsedSeconds(secs);
        setReturnedPromptOpen(true);
      }
    };
    document.addEventListener('visibilitychange', handleReturn);
    window.addEventListener('focus', handleReturn);
    return () => {
      document.removeEventListener('visibilitychange', handleReturn);
      window.removeEventListener('focus', handleReturn);
    };
  }, [enabled, activeSession, returnedPromptOpen]);

  const dismissCallSession = useCallback(() => {
    saveActiveCallSession(null);
    setActiveSession(null);
    setReturnedPromptOpen(false);
    setFrozenDurationSeconds(null);
    setElapsedSeconds(0);
  }, []);

  const minimizePrompt = useCallback(() => {
    setReturnedPromptOpen(false);
    setFrozenDurationSeconds(null);
  }, []);

  const openPromptNow = useCallback(() => {
    if (!activeSession) return;
    const secs = computeElapsedSeconds(activeSession, Date.now());
    setFrozenDurationSeconds(secs);
    setElapsedSeconds(secs);
    setReturnedPromptOpen(true);
  }, [activeSession]);

  const updateDurationManually = useCallback((nextSeconds: number) => {
    const clamped = Math.max(0, Math.min(24 * 3600, Math.floor(nextSeconds)));
    setFrozenDurationSeconds(clamped);
    setElapsedSeconds(clamped);
  }, []);

  return {
    activeSession,
    elapsedSeconds: frozenDurationSeconds ?? elapsedSeconds,
    returnedPromptOpen,
    dismissCallSession,
    minimizePrompt,
    openPromptNow,
    updateDurationManually,
  };
}
