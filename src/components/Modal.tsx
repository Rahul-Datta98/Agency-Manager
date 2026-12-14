import React, { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidthClass?: string;
  children: React.ReactNode;
}

let activeModalLocks = 0;
let previousBodyOverflow: string | null = null;

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  maxWidthClass = 'max-w-xl',
  children,
}: ModalProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    // Ref-counted body scroll lock prevents background scroll bleed on mobile
    if (typeof document !== 'undefined') {
      if (activeModalLocks === 0) {
        previousBodyOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
      }
      activeModalLocks += 1;
    }

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (typeof document !== 'undefined') {
        activeModalLocks = Math.max(0, activeModalLocks - 1);
        if (activeModalLocks === 0) {
          document.body.style.overflow = previousBodyOverflow ?? '';
          previousBodyOverflow = null;
        }
      }
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-[#14121E]/65 p-0 sm:p-4 overflow-y-auto backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidthClass} bg-white border-2 border-[#14121E] rounded-t-3xl sm:rounded-2xl shadow-[6px_6px_0_#14121E] sm:my-8 overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b-2 border-[#14121E] bg-[var(--studio-soft)]">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-display text-base sm:text-lg font-extrabold tracking-tight text-[#14121E]"
            >
              {title}
            </h2>
            {subtitle && <p className="text-xs font-medium text-[#58546B] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 border-[#14121E] bg-white text-[#14121E] shadow-[2px_2px_0_#14121E] hover:bg-[var(--studio-pop)] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 max-h-[82dvh] overflow-y-auto bg-white">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
