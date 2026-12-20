import React, { useEffect, useState } from 'react';
import { CloudOff, RefreshCw } from 'lucide-react';
import type { OfflineQueuedAction } from '../utils/agencyOpsSuite';

interface OfflineQueueBadgeProps {
  queue: OfflineQueuedAction[];
  syncing?: boolean;
  onSyncNow: () => void;
}

export function OfflineQueueBadge({ queue, syncing = false, onSyncNow }: OfflineQueueBadgeProps) {
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onUp = () => {
      setOnline(true);
      if (queue.length > 0) onSyncNow();
    };
    const onDown = () => setOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, [queue.length, onSyncNow]);

  if (online && queue.length === 0) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 left-4 z-40 inline-flex items-center gap-2 rounded-xl border-2 border-[#14121E] bg-[#FEF3C7] px-3 py-2 text-xs font-extrabold text-[#14121E] shadow-[3px_3px_0_#14121E]"
    >
      <CloudOff className="w-4 h-4 text-[#92400E] shrink-0" />
      <span>
        {!online ? 'Offline mode' : 'Pending sync'}
        {queue.length > 0 ? ` · ${queue.length} queued` : ''}
      </span>
      {online && queue.length > 0 && (
        <button
          type="button"
          disabled={syncing}
          onClick={onSyncNow}
          className="inline-flex items-center gap-1 rounded-lg border border-[#14121E] bg-[#D7FF40] px-2 py-0.5 text-[10px] font-black text-[#14121E]"
        >
          <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
          Sync Now
        </button>
      )}
    </div>
  );
}
