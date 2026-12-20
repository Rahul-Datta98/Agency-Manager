import { useCallback, useEffect, useRef, useState } from 'react';
import {
  classifyMicError,
  getAudioConstraints,
  isMobileUserAgent,
  loadMicBannerDismissed,
  loadMicGrantedOnce,
  normalizePermissionState,
  saveMicBannerDismissed,
  saveMicGrantedOnce,
  type MicPermissionState,
} from '../utils/micPermission';

export interface MicPermissionController {
  permission: MicPermissionState;
  checking: boolean;
  requesting: boolean;
  error: string | null;
  isMobile: boolean;
  inSecureContext: boolean;
  bannerDismissed: boolean;
  requestPermission: () => Promise<boolean>;
  dismissBanner: () => void;
  resetBanner: () => void;
  clearError: () => void;
  refreshPermission: () => Promise<MicPermissionState>;
}

const MIC_STATUS_CHANGED_EVENT = 'desimuchads-mic-permission-changed';

function broadcastMicState(state: MicPermissionState): void {
  try {
    window.dispatchEvent(new CustomEvent<MicPermissionState>(MIC_STATUS_CHANGED_EVENT, { detail: state }));
  } catch {
    // ignore event dispatch errors
  }
}

export function useMicPermission(): MicPermissionController {
  const [permission, setPermission] = useState<MicPermissionState>(() => {
    if (typeof window === 'undefined') return 'prompt';
    if (!window.isSecureContext) return 'unsupported';
    if (!navigator.mediaDevices?.getUserMedia) return 'unsupported';
    return loadMicGrantedOnce() ? 'granted' : 'prompt';
  });
  const [checking, setChecking] = useState(true);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(() =>
    typeof window === 'undefined' ? false : loadMicBannerDismissed(),
  );
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window === 'undefined'
      ? false
      : isMobileUserAgent(navigator.userAgent, navigator.maxTouchPoints || 0, window.innerWidth),
  );
  const permStatusRef = useRef<PermissionStatus | null>(null);

  const inSecureContext = typeof window !== 'undefined' ? window.isSecureContext : true;

  const refreshPermission = useCallback(async (): Promise<MicPermissionState> => {
    if (typeof window === 'undefined') return 'prompt';
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setPermission('unsupported');
      setChecking(false);
      return 'unsupported';
    }

    if (navigator.permissions?.query) {
      try {
        const status = await navigator.permissions.query({
          name: 'microphone' as PermissionName,
        });
        const next = normalizePermissionState(status.state);
        setPermission(next);
        if (next === 'granted') {
          saveMicGrantedOnce();
          setError(null);
        }
        if (permStatusRef.current) {
          permStatusRef.current.onchange = null;
        }
        permStatusRef.current = status;
        status.onchange = () => {
          const updated = normalizePermissionState(status.state);
          setPermission(updated);
          if (updated === 'granted') {
            saveMicGrantedOnce();
            setError(null);
          }
          broadcastMicState(updated);
        };
        setChecking(false);
        return next;
      } catch {
        // Safari/iOS may reject Permissions API query for 'microphone'; fall back cleanly.
      }
    }

    const fallback: MicPermissionState = loadMicGrantedOnce() ? 'granted' : 'prompt';
    setPermission(fallback);
    setChecking(false);
    return fallback;
  }, []);

  useEffect(() => {
    void refreshPermission();

    const onResize = () => {
      setIsMobile(
        isMobileUserAgent(navigator.userAgent, navigator.maxTouchPoints || 0, window.innerWidth),
      );
    };
    const onExternalState = (ev: Event) => {
      const detail = (ev as CustomEvent<MicPermissionState>).detail;
      if (detail) {
        setPermission(detail);
        if (detail === 'granted') setError(null);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshPermission();
      }
    };

    window.addEventListener('resize', onResize);
    window.addEventListener(MIC_STATUS_CHANGED_EVENT, onExternalState);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener(MIC_STATUS_CHANGED_EVENT, onExternalState);
      document.removeEventListener('visibilitychange', onVisibility);
      if (permStatusRef.current) {
        permStatusRef.current.onchange = null;
      }
    };
  }, [refreshPermission]);

  const requestPermission = useCallback(async (): Promise<boolean> => {
    setError(null);
    if (typeof window === 'undefined' || !window.isSecureContext) {
      const msg = 'Microphone access requires a secure HTTPS connection.';
      setPermission('unsupported');
      setError(msg);
      return false;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      const msg = 'Microphone recording is not supported on this browser.';
      setPermission('unsupported');
      setError(msg);
      return false;
    }

    setRequesting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: getAudioConstraints() });
      // Release hardware immediately so mobile mic indicator turns off until active recording.
      stream.getTracks().forEach((track) => track.stop());
      setPermission('granted');
      saveMicGrantedOnce();
      setError(null);
      broadcastMicState('granted');
      return true;
    } catch (err) {
      const classified = classifyMicError(err, navigator.userAgent);
      setPermission(classified.state);
      setError(classified.message);
      broadcastMicState(classified.state);
      return false;
    } finally {
      setRequesting(false);
    }
  }, []);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
    saveMicBannerDismissed(true);
  }, []);

  const resetBanner = useCallback(() => {
    setBannerDismissed(false);
    saveMicBannerDismissed(false);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    permission,
    checking,
    requesting,
    error,
    isMobile,
    inSecureContext,
    bannerDismissed,
    requestPermission,
    dismissBanner,
    resetBanner,
    clearError,
    refreshPermission,
  };
}
