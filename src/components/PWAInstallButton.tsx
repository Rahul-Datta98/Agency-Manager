import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  showWhenInstalled?: boolean;
}

type GuideTab = 'android' | 'ios';

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to textarea fallback
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function PWAInstallButton({
  compact = false,
  showWhenInstalled = false,
}: PWAInstallButtonProps) {
  const {
    canInstall,
    isInstalled,
    isIOS,
    isAndroid,
    isIOSSafari,
    isInAppBrowser,
    inIframe,
    isSecureContext,
    assessment,
    installUrl,
    chromeIntentUrl,
    swReady,
    manifestReady,
    installing,
    install,
  } = usePWAInstall();

  const [showGuide, setShowGuide] = useState(false);
  const [activeTab, setActiveTab] = useState<GuideTab>(() => (isIOS ? 'ios' : 'android'));
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (showGuide) {
      setActiveTab(isIOS ? 'ios' : 'android');
    }
  }, [showGuide, isIOS]);

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuide]);

  if (isInstalled && !showWhenInstalled) return null;

  if (isInstalled && showWhenInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D1FAE5] px-3 py-1.5 text-xs font-extrabold text-[#065F46]">
        <CheckCircle2 className="h-3.5 w-3.5" />
        <span>Installed on Device</span>
      </span>
    );
  }

  const handleClick = async () => {
    // Directly invoke native Android / Desktop 1-tap WebAPK install prompt when available
    const outcome = await install();
    if (outcome === 'accepted' || outcome === 'dismissed') {
      return;
    }
    setShowGuide(true);
  };

  const handleCopyLink = async () => {
    const ok = await copyTextSafe(installUrl);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  const needsDirectBrowserBanner =
    inIframe ||
    isInAppBrowser ||
    (activeTab === 'ios' && isIOS && !isIOSSafari);

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={installing}
        data-testid="pwa-install-trigger"
        className={`inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] font-extrabold text-[#14121E] shadow-[2px_2px_0_#14121E] transition-transform hover:-translate-y-0.5 shrink-0 disabled:opacity-60 ${
          compact ? 'h-9 px-2 sm:px-2.5 text-[11px]' : 'px-3.5 py-2 text-xs'
        }`}
        title={canInstall ? 'Tap to install app directly' : assessment.headline}
      >
        {isIOS ? (
          <Share className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <Download className="h-3.5 w-3.5 shrink-0" />
        )}
        <span className={compact ? 'hidden sm:inline' : ''}>
          {installing ? 'Installing...' : compact ? assessment.compactLabel : assessment.buttonLabel}
        </span>
      </button>

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install Desi Muchads Mobile App"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowGuide(false);
            }}
            className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#14121E]/75 backdrop-blur-xs p-0 sm:p-4"
          >
            <div className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 shadow-[8px_8px_0_#14121E] text-[#14121E]">
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src="/apple-touch-icon.png"
                    alt="Desi Muchads App Icon"
                    className="h-12 w-12 rounded-2xl border-2 border-[#14121E] bg-[#14121E] object-cover shadow-[3px_3px_0_#D7FF40] shrink-0"
                  />
                  <div className="min-w-0">
                    <h3 className="font-display text-base sm:text-lg font-extrabold text-[#14121E] leading-tight">
                      Install Desi Muchads App
                    </h3>
                    <p className="text-xs text-[#5B586B] mt-0.5">
                      Native full-screen app for Android (WebAPK) &amp; iOS Home Screen
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install instructions"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#14121E] bg-white text-[#14121E] hover:bg-[#F5F2EB] shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Platform Tabs */}
              <div
                role="tablist"
                aria-label="Choose mobile platform"
                className="mt-4 grid grid-cols-2 gap-2 rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'android'}
                  onClick={() => setActiveTab('android')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold transition ${
                    activeTab === 'android'
                      ? 'bg-[#14121E] text-[#D7FF40] shadow-xs'
                      : 'text-[#14121E] hover:bg-white/70'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5 shrink-0" />
                  <span className="whitespace-nowrap">Android (APK)</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'ios'}
                  onClick={() => setActiveTab('ios')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold transition ${
                    activeTab === 'ios'
                      ? 'bg-[#14121E] text-[#D7FF40] shadow-xs'
                      : 'text-[#14121E] hover:bg-white/70'
                  }`}
                >
                  <Share className="h-3.5 w-3.5 shrink-0" />
                  <span className="whitespace-nowrap">iPhone / iPad</span>
                </button>
              </div>

              {/* In-App Browser / Iframe / Non-Safari Alert */}
              {needsDirectBrowserBanner && (
                <div className="mt-3 rounded-xl border-2 border-[#14121E] bg-[#FEF3C7] p-3 space-y-2">
                  <div className="flex items-start gap-2 text-xs font-bold text-[#92400E]">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#B45309]" />
                    <span>
                      {inIframe
                        ? `Preview frames block native app install prompts. Copy the direct link below and open it in ${
                            activeTab === 'ios' ? 'Safari' : 'Google Chrome'
                          } on your phone.`
                        : activeTab === 'ios'
                          ? 'iOS only allows adding Home Screen shortcuts from Safari. Copy the link below and open it in Safari.'
                          : 'In-app browsers (WhatsApp, Instagram, etc.) block Android app installation. Copy the link below and open it in Google Chrome.'}
                    </span>
                  </div>
                </div>
              )}

              {/* Android Tab Content */}
              {activeTab === 'android' && (
                <div className="mt-4 space-y-3">
                  {canInstall && (
                    <button
                      type="button"
                      disabled={installing}
                      onClick={async () => {
                        const outcome = await install();
                        if (outcome === 'accepted') setShowGuide(false);
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-3 text-sm font-extrabold text-[#14121E] shadow-[3px_3px_0_#14121E] hover:-translate-y-0.5 transition disabled:opacity-60"
                    >
                      <Download className="h-4 w-4" />
                      <span>{installing ? 'Opening Installer...' : 'Install Android App Now (1-Tap)'}</span>
                    </button>
                  )}

                  {!canInstall && isAndroid && (inIframe || isInAppBrowser) && (
                    <a
                      href={chromeIntentUrl}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-4 py-3 text-sm font-extrabold text-[#14121E] shadow-[3px_3px_0_#14121E] hover:-translate-y-0.5 transition"
                    >
                      <ExternalLink className="h-4 w-4" />
                      <span>Open Directly in Chrome to Install</span>
                    </a>
                  )}

                  <div className="rounded-xl border-2 border-[#14121E] bg-[#ECFDF5] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-xs font-extrabold uppercase tracking-wider text-[#065F46]">
                        Android Chrome App Install (WebAPK)
                      </span>
                      <span className="rounded-md border border-[#14121E] bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#065F46] whitespace-nowrap shrink-0">
                        WebAPK Ready
                      </span>
                    </div>
                    <ol className="space-y-2 text-xs text-[#14121E] list-decimal list-inside">
                      <li>
                        Open the direct app link below in <strong>Google Chrome</strong> on your Android phone.
                      </li>
                      <li>
                        Tap the Chrome menu button{' '}
                        <span className="inline-flex items-center rounded border border-[#14121E]/30 bg-white px-1 py-0.5 font-extrabold align-middle">
                          <MoreVertical className="h-3 w-3" />
                        </span>{' '}
                        at the top right.
                      </li>
                      <li>
                        Tap <strong>Install app</strong> (or <strong>Add to Home screen → Install</strong>), then confirm <strong>Install</strong>. Chrome packages a native Android WebAPK directly into your App Drawer with full-screen UI and long-press shortcuts (CRM, Calendar, Accounting).
                      </li>
                    </ol>
                  </div>

                  <div className="rounded-xl border-2 border-[#14121E]/25 bg-[#F5F2EB] p-3 text-[11px] text-[#5B586B] leading-relaxed">
                    <strong className="text-[#14121E]">Need a standalone signed .apk file?</strong>{' '}
                    This live URL includes a valid Web App Manifest, 512px maskable icon, and offline Service Worker, so you can also wrap it into a signed Android APK / Play Store bundle using PWABuilder or Bubblewrap with zero extra code.
                  </div>
                </div>
              )}

              {/* iOS Tab Content */}
              {activeTab === 'ios' && (
                <div className="mt-4 space-y-3">
                  {/* iPhone Home Screen Preview */}
                  <div className="flex items-center gap-3 rounded-xl border-2 border-[#14121E] bg-[#14121E] p-3 text-white">
                    <div className="flex flex-col items-center gap-1 shrink-0">
                      <img
                        src="/apple-touch-icon.png"
                        alt="iOS Home Screen Icon Preview"
                        className="h-12 w-12 rounded-[13px] border border-white/25 object-cover shadow-md"
                      />
                      <span className="text-[10px] font-semibold text-white/90">Desi Muchads</span>
                    </div>
                    <div className="min-w-0 text-xs text-white/85 space-y-1">
                      <div className="font-display font-extrabold text-[#D7FF40]">
                        Home Screen App Preview
                      </div>
                      <p className="text-[11px] leading-snug text-white/80">
                        Launches full-screen with no Safari bars, custom notch safe-area support, offline caching, and instant Firebase cloud sync.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border-2 border-[#14121E] bg-[#EEF2FF] p-3.5 space-y-2.5">
                    <div className="flex items-center gap-2 font-display text-xs font-extrabold uppercase tracking-wider text-[#3730A3]">
                      <Share className="h-4 w-4 text-[#6D28D9]" />
                      iPhone &amp; iPad Steps (Safari)
                    </div>
                    <ol className="space-y-2 text-xs text-[#14121E] list-decimal list-inside">
                      <li>
                        Open the direct app link below in <strong>Safari</strong> (iPhone or iPad).
                      </li>
                      <li>
                        Tap the{' '}
                        <span className="inline-flex items-center gap-0.5 rounded border border-[#14121E]/30 bg-white px-1.5 py-0.5 font-extrabold align-middle">
                          <Share className="h-3 w-3 text-[#2563EB]" /> Share
                        </span>{' '}
                        button in the bottom toolbar (or top-right toolbar on iPad).
                      </li>
                      <li>
                        Scroll down and tap{' '}
                        <span className="inline-flex items-center gap-1 rounded border border-[#14121E]/30 bg-white px-1.5 py-0.5 font-extrabold align-middle">
                          <PlusSquare className="h-3 w-3" /> Add to Home Screen
                        </span>
                        , then tap <strong>Add</strong> in the top-right corner.
                      </li>
                    </ol>
                  </div>
                </div>
              )}

              {/* Direct Install Link + 1-Tap Copy */}
              <div className="mt-4 rounded-xl border-2 border-[#14121E] bg-white p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#5B586B] inline-flex items-center gap-1">
                    <ExternalLink className="h-3 w-3" />
                    Direct Mobile Install Link
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyLink()}
                    className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#D7FF40] px-2.5 py-1 text-[11px] font-extrabold text-[#14121E] hover:brightness-95 transition"
                  >
                    {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copied ? 'Link Copied!' : 'Copy Link'}</span>
                  </button>
                </div>
                <div className="rounded-lg bg-[#F5F2EB] px-2.5 py-1.5 font-mono text-[11px] text-[#14121E] break-all select-all">
                  {installUrl}
                </div>
              </div>

              {/* Compact Readiness Row */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#14121E]/15 bg-[#F5F2EB] px-3 py-2 text-[11px]">
                <span className="inline-flex items-center gap-1 font-bold text-[#14121E]">
                  <CheckCircle2
                    className={`h-3.5 w-3.5 ${isSecureContext ? 'text-[#059669]' : 'text-[#D97706]'}`}
                  />
                  {isSecureContext ? 'HTTPS Ready' : 'HTTPS Needed'}
                </span>
                <span className="inline-flex items-center gap-1 font-bold text-[#14121E]">
                  <CheckCircle2
                    className={`h-3.5 w-3.5 ${manifestReady ? 'text-[#059669]' : 'text-[#9CA3AF]'}`}
                  />
                  {manifestReady ? 'App Manifest OK' : 'Checking Manifest'}
                </span>
                <span className="inline-flex items-center gap-1 font-bold text-[#14121E]">
                  <CheckCircle2
                    className={`h-3.5 w-3.5 ${swReady ? 'text-[#059669]' : 'text-[#9CA3AF]'}`}
                  />
                  {swReady ? 'Offline Engine Active' : 'Offline Ready on Load'}
                </span>
              </div>

              {/* Footer Actions */}
              <div className="mt-4 flex justify-end gap-2">
                {canInstall && activeTab === 'android' && (
                  <button
                    type="button"
                    disabled={installing}
                    onClick={async () => {
                      const outcome = await install();
                      if (outcome === 'accepted') setShowGuide(false);
                    }}
                    className="studio-btn-primary px-4 py-2 text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Install Now
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="studio-btn-outline px-4 py-2 text-xs"
                >
                  Done
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

/**
 * Floating 1-tap native Android WebAPK install bar shown automatically on Android
 * browsers as soon as `beforeinstallprompt` is ready.
 */
export function AndroidDirectInstallBanner() {
  const { canInstall, isInstalled, isAndroid, installing, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(false);

  if (dismissed || isInstalled || !canInstall || !isAndroid) return null;

  return (
    <div
      role="region"
      aria-label="Direct Android App Installer"
      data-testid="android-direct-install-banner"
      className="fixed bottom-20 md:bottom-4 left-3 right-3 sm:left-auto sm:right-4 sm:w-[380px] z-[55] rounded-2xl border-2 border-[#14121E] bg-[#14121E] p-3.5 text-white shadow-[5px_5px_0_#D7FF40]"
    >
      <div className="flex items-center gap-3">
        <img
          src="/pwa-192x192.png"
          alt="Desi Muchads"
          className="h-11 w-11 rounded-xl border-2 border-[#D7FF40] object-cover shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="font-display text-xs font-extrabold text-[#D7FF40] truncate">
            Install Desi Muchads App
          </p>
          <p className="text-[11px] text-white/80 leading-snug">
            1-tap Android app install — full-screen &amp; instant Firebase sync.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss install banner"
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/25 text-white/80 hover:bg-white/10 shrink-0"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="mt-2.5 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-white/70 hover:text-white"
        >
          Later
        </button>
        <button
          type="button"
          disabled={installing}
          onClick={async () => {
            const outcome = await install();
            if (outcome === 'accepted') setDismissed(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] px-3.5 py-1.5 text-xs font-extrabold text-[#14121E] hover:brightness-95 transition disabled:opacity-60"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{installing ? 'Installing...' : 'Install Now'}</span>
        </button>
      </div>
    </div>
  );
}

export function OfflineIndicator() {
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );

  useEffect(() => {
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);

    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (!isOffline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-4 left-3 right-3 sm:right-auto sm:left-4 z-50 flex items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#FFC226] px-3.5 py-2 text-xs font-bold text-[#14121E] shadow-[4px_4px_0_#14121E]"
    >
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>Offline Mode — Changes sync to Firebase automatically when back online</span>
    </div>
  );
}
