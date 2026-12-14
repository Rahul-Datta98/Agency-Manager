import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  maxWidthClass = 'max-w-xl',
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14121E]/60 p-2 sm:p-4 overflow-y-auto backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidthClass} bg-white border-2 border-[#14121E] rounded-2xl shadow-[6px_6px_0_#14121E] my-2 sm:my-8 overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b-2 border-[#14121E] bg-[var(--studio-soft)]">
          <div className="min-w-0">
            <h2
              id="modal-title"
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
        <div className="p-4 sm:p-6 max-h-[80dvh] overflow-y-auto bg-white">{children}</div>
      </div>
    </div>
  );
}
