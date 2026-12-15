import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  assessPwaPlatform,
  buildAndroidChromeIntentUrl,
  buildCleanInstallUrl,
  type PwaPlatformAssessment,
} from '../utils/pwaPlatform';

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type PwaInstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

declare global {
  interface Window {
    __deferredPWAInstallPrompt?: BeforeInstallPromptEvent | null;
  }
  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent;
  }
}

function detectIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true ||
      document.referrer.startsWith('android-app://')
    );
  } catch {
    return false;
  }
}

function detectInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export interface UsePWAInstallResult {
  canInstall: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isIOSSafari: boolean;
  isInAppBrowser: boolean;
  inIframe: boolean;
  isSecureContext: boolean;
  assessment: PwaPlatformAssessment;
  installUrl: string;
  chromeIntentUrl: string;
  swReady: boolean;
  manifestReady: boolean;
  installing: boolean;
  install: () => Promise<PwaInstallOutcome>;
}

export function usePWAInstall(): UsePWAInstallResult {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window === 'undefined') return null;
    return window.__deferredPWAInstallPrompt ?? null;
  });
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectIsStandalone());
  const [installing, setInstalling] = useState(false);
  const [swReady, setSwReady] = useState(false);
  const [manifestReady, setManifestReady] = useState(false);

  const inIframe = useMemo(() => detectInIframe(), []);
  const isSecureContext =
    typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true;

  const installUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/';
    return buildCleanInstallUrl(window.location.href);
  }, []);

  const chromeIntentUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/';
    return buildAndroidChromeIntentUrl(installUrl);
  }, [installUrl]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (window.__deferredPWAInstallPrompt) {
      setDeferredPrompt(window.__deferredPWAInstallPrompt);
    }

    const onBeforeInstall = (e: BeforeInstallPromptEvent) => {
      e.preventDefault();
      window.__deferredPWAInstallPrompt = e;
      setDeferredPrompt(e);
    };

    const onEarlyPromptReady = () => {
      if (window.__deferredPWAInstallPrompt) {
        setDeferredPrompt(window.__deferredPWAInstallPrompt);
      }
    };

    const onInstalled = () => {
      window.__deferredPWAInstallPrompt = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('pwa-install-prompt-ready', onEarlyPromptReady);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('pwa-app-installed', onInstalled);

    const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
    const onDisplayModeChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    };
    mediaQuery?.addEventListener?.('change', onDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('pwa-install-prompt-ready', onEarlyPromptReady);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('pwa-app-installed', onInstalled);
      mediaQuery?.removeEventListener?.('change', onDisplayModeChange);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;

    const checkReadiness = async () => {
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (!cancelled && reg) {
            setSwReady(true);
          } else {
            navigator.serviceWorker.ready
              .then(() => {
                if (!cancelled) setSwReady(true);
              })
              .catch(() => {
                // ignore SW readiness errors in restricted browsers
              });
          }
        }
      } catch {
        // ignore
      }

      try {
        const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
        const manifestHref = manifestLink?.getAttribute('href') || '/manifest.webmanifest';
        const res = await fetch(manifestHref, {
          cache: 'no-store',
          credentials: 'include',
        });
        if (res.ok) {
          const json = (await res.json()) as { name?: string; icons?: unknown[] };
          if (
            !cancelled &&
            Boolean(json?.name) &&
            Array.isArray(json?.icons) &&
            json.icons.length > 0
          ) {
            setManifestReady(true);
          }
        }
      } catch {
        // ignore network/offline fetch failures
      }
    };

    void checkReadiness();
    return () => {
      cancelled = true;
    };
  }, []);

  const hasPromptAvailable = Boolean(
    deferredPrompt ?? (typeof window !== 'undefined' ? window.__deferredPWAInstallPrompt : null),
  );

  const assessment = useMemo<PwaPlatformAssessment>(() => {
    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
    return assessPwaPlatform({
      userAgent,
      maxTouchPoints,
      isStandalone: isInstalled,
      inIframe,
      hasInstallPrompt: hasPromptAvailable,
      isSecureContext,
    });
  }, [isInstalled, inIframe, hasPromptAvailable, isSecureContext]);

  const install = useCallback(async (): Promise<PwaInstallOutcome> => {
    const promptEvent =
      deferredPrompt ??
      (typeof window !== 'undefined' ? window.__deferredPWAInstallPrompt : null) ??
      null;
    if (!promptEvent) return 'unavailable';
    setInstalling(true);
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        if (typeof window !== 'undefined') {
          window.__deferredPWAInstallPrompt = null;
        }
        setDeferredPrompt(null);
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    } finally {
      setInstalling(false);
    }
  }, [deferredPrompt]);

  return {
    canInstall: hasPromptAvailable && !inIframe,
    isInstalled,
    isIOS: assessment.isIOS,
    isAndroid: assessment.isAndroid,
    isIOSSafari: assessment.isIOSSafari,
    isInAppBrowser: assessment.isInAppBrowser,
    inIframe,
    isSecureContext,
    assessment,
    installUrl,
    chromeIntentUrl,
    swReady,
    manifestReady,
    installing,
    install,
  };
}

