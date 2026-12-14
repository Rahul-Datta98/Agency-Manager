import { useEffect, useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { canInstall, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (canInstall) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#D7FF40] font-bold text-[#14121E] shadow-[2px_2px_0_#14121E] transition-transform hover:-translate-y-0.5 ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3.5 py-2 text-xs'
        }`}
        title="Install Meridian Studio ERP as an offline-ready desktop or mobile app"
      >
        <Download className="h-3.5 w-3.5" />
        <span>{compact ? 'Install' : 'Install App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => setShowIOSGuide((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#FFF5DF] font-bold text-[#14121E] shadow-[2px_2px_0_#14121E] ${
            compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3.5 py-2 text-xs'
          }`}
        >
          <Share className="h-3.5 w-3.5" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div className="absolute right-0 top-full z-50 mt-2 w-72 rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] p-4 shadow-[5px_5px_0_#14121E]">
            <div className="flex items-start justify-between gap-2">
              <p className="font-display text-sm font-bold text-[#14121E]">Add to Home Screen</p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="rounded-lg p-1 text-[#5E5874] hover:bg-[#F3EDE0]"
                aria-label="Close iOS install instructions"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-1.5 text-xs text-[#5E5874]">
              In Safari, tap the <strong>Share</strong> icon in the toolbar, then choose{' '}
              <strong>Add to Home Screen</strong> for full-screen offline agency access.
            </p>
          </div>
        )}
      </div>
    );
  }

  return null;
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
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#FFC226] px-3.5 py-2 text-xs font-bold text-[#14121E] shadow-[4px_4px_0_#14121E]"
    >
      <WifiOff className="h-4 w-4" />
      <span>Offline Mode — Changes sync automatically when reconnected</span>
    </div>
  );
}
