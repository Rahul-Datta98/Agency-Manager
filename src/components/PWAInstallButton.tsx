import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, PlusSquare, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { DESI_MUCHADS_LOGO } from './LoginView';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { canInstall, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (canInstall) {
      const accepted = await install();
      if (!accepted) setShowGuide(true);
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] font-extrabold text-[#14121E] shadow-[2px_2px_0_#14121E] transition-transform hover:-translate-y-0.5 shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3.5 py-2 text-xs'
        }`}
        title="Install Desi Muchads app on iOS, Android, or Desktop"
      >
        {isIOS ? <Share className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
        <span>{compact ? 'App' : isIOS ? 'Add to Home Screen' : 'Install App'}</span>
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
            className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#14121E]/70 backdrop-blur-xs p-0 sm:p-4"
          >
            <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 shadow-[8px_8px_0_#14121E] text-[#14121E]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl border-2 border-[#14121E] bg-[#14121E] flex items-center justify-center p-2 shadow-[3px_3px_0_#D7FF40] shrink-0">
                  <img
                    src={DESI_MUCHADS_LOGO}
                    alt="Desi Muchads App Icon"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <h3 className="font-display text-lg font-extrabold text-[#14121E]">
                    Install Desi Muchads App
                  </h3>
                  <p className="text-xs text-[#5B586B]">
                    Full-screen mobile app with instant Firebase sync &amp; offline mode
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

            <div className="mt-4 space-y-3">
              {/* iOS Safari Home Screen Shortcut Guide */}
              <div className="rounded-xl border-2 border-[#14121E] bg-[#EEF2FF] p-3.5 space-y-2">
                <div className="flex items-center gap-2 font-display text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                  <Share className="w-4 h-4 text-[#6D28D9]" />
                  iPhone &amp; iPad (Safari Shortcut)
                </div>
                <ol className="space-y-1.5 text-xs text-[#14121E] list-decimal list-inside">
                  <li>
                    Open this link in <strong>Safari</strong> on your iPhone or iPad.
                  </li>
                  <li>
                    Tap the <strong>Share</strong> icon (square with upward arrow) in the bottom bar.
                  </li>
                  <li>
                    Scroll down and tap{' '}
                    <span className="inline-flex items-center gap-1 font-extrabold">
                      <PlusSquare className="w-3.5 h-3.5 inline" /> Add to Home Screen
                    </span>
                    , then tap <strong>Add</strong>.
                  </li>
                </ol>
              </div>

              {/* Android & Desktop Guide */}
              <div className="rounded-xl border-2 border-[#14121E] bg-[#F5F2EB] p-3.5 space-y-1.5">
                <div className="flex items-center gap-2 font-display text-xs font-extrabold uppercase tracking-wider text-[#14121E]">
                  <Smartphone className="w-4 h-4 text-[#0D9488]" />
                  Android (Chrome) &amp; Desktop
                </div>
                <p className="text-xs text-[#5B586B]">
                  Tap the browser menu (<strong>⋮</strong>) and choose{' '}
                  <strong>Install app</strong> or <strong>Add to Home screen</strong>. On desktop
                  Chrome/Edge, click the install icon in the address bar.
                </p>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              {canInstall && (
                <button
                  type="button"
                  onClick={() => void install()}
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
                Got it
              </button>
            </div>
            </div>
          </div>,
          document.body,
        )}
    </>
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
      <WifiOff className="h-4 w-4" />
      <span>Offline Mode — Changes sync to Firebase automatically when back online</span>
    </div>
  );
}
