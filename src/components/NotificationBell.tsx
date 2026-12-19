import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Clock,
  FileWarning,
  MessageSquare,
  PhoneCall,
} from 'lucide-react';
import type { NavSection } from '../types/erp';
import {
  loadReadNotificationIds,
  saveReadNotificationIds,
  type AppNotificationItem,
  type AppNotificationKind,
} from '../utils/notificationUtils';

interface NotificationBellProps {
  items: AppNotificationItem[];
  onNavigate: (section: NavSection, clientId?: string) => void;
}

const KIND_ICON: Record<AppNotificationKind, React.FC<{ className?: string }>> = {
  client_chat: MessageSquare,
  deliverable_review: Clock,
  deliverable_revision: AlertTriangle,
  follow_up_due: PhoneCall,
  invoice_overdue: FileWarning,
};

const KIND_BADGE: Record<AppNotificationKind, string> = {
  client_chat: 'bg-[#EDE9FE] text-[#6D28D9]',
  deliverable_review: 'bg-[#FEF3C7] text-[#92400E]',
  deliverable_revision: 'bg-[#FFE4E6] text-[#9F1239]',
  follow_up_due: 'bg-[#E0F2FE] text-[#0369A1]',
  invoice_overdue: 'bg-[#FFE4E6] text-[#9F1239]',
};

export function NotificationBell({ items, onNavigate }: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(() => loadReadNotificationIds());
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    if (open) {
      document.addEventListener('mousedown', handleOutside);
      document.addEventListener('keydown', handleKey);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const unreadCount = useMemo(
    () => items.filter((item) => !readIds.has(item.id)).length,
    [items, readIds],
  );

  const markRead = (id: string) => {
    setReadIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      saveReadNotificationIds(next);
      return next;
    });
  };

  const markAllRead = () => {
    const next = new Set(readIds);
    items.forEach((it) => next.add(it.id));
    setReadIds(next);
    saveReadNotificationIds(next);
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Notifications (${unreadCount} unread)`}
        title="Live Alerts (Chats, Approvals, Follow-ups, Invoices)"
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/25 bg-white/10 text-white hover:bg-white/20 transition"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#C2410C] border border-[#14121E] text-[10px] font-black text-white flex items-center justify-center tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Live Alerts"
          className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-auto sm:mt-2 w-[calc(100vw-1.5rem)] max-w-sm sm:w-[360px] rounded-2xl border-2 border-[#14121E] bg-[#FFFDF8] text-[#14121E] shadow-[4px_4px_0_0_#14121E] z-50 overflow-hidden"
        >
          <div className="px-4 py-3 border-b-2 border-[#14121E] bg-[#14121E] text-white flex items-center justify-between gap-2">
            <div>
              <div className="font-display text-sm font-extrabold">Live Alerts</div>
              <div className="text-[10px] text-[#D7FF40] font-semibold">
                {unreadCount} unread · {items.length} active
              </div>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 rounded-lg border border-white/25 bg-white/10 px-2 py-1 text-[10px] font-bold text-white hover:bg-white/20"
              >
                <CheckCheck className="w-3 h-3" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-[360px] overflow-y-auto divide-y divide-[#14121E]/10">
            {items.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5B586B]">
                All caught up — no pending chats, revisions, follow-ups, or overdue invoices.
              </div>
            ) : (
              items.map((item) => {
                const Icon = KIND_ICON[item.kind];
                const isRead = readIds.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      markRead(item.id);
                      setOpen(false);
                      onNavigate(item.section, item.clientId);
                    }}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-[#FFF7E6] transition ${
                      isRead ? 'opacity-65 bg-white' : 'bg-[#FFFDF4]'
                    }`}
                  >
                    <span
                      className={`mt-0.5 p-1.5 rounded-lg border border-[#14121E]/20 shrink-0 ${KIND_BADGE[item.kind]}`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#14121E] leading-snug">
                          {item.title}
                        </span>
                        {!isRead && (
                          <span className="w-2 h-2 rounded-full bg-[#FF5C35] shrink-0 mt-1" />
                        )}
                      </div>
                      <p className="text-[11px] text-[#5B586B] mt-0.5 line-clamp-2">
                        {item.subtitle}
                      </p>
                      <div className="text-[10px] font-mono font-bold text-[#7C3AED] mt-1">
                        {item.dateLabel} · Open →
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
