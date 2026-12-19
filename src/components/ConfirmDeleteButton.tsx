import React, { createContext, useContext, useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';

const DeletePermissionContext = createContext<boolean>(true);

export function DeletePermissionProvider({
  canDelete,
  children,
}: {
  canDelete: boolean;
  children: React.ReactNode;
}) {
  return (
    <DeletePermissionContext.Provider value={canDelete}>
      {children}
    </DeletePermissionContext.Provider>
  );
}

export function useCanDelete(): boolean {
  return useContext(DeletePermissionContext);
}

interface ConfirmDeleteButtonProps {
  onConfirm: () => void | Promise<void>;
  ariaLabel: string;
  label?: string;
  confirmLabel?: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
  disabled?: boolean;
}

/**
 * Safe 2-click inline delete button (never uses window.confirm).
 * Strictly visible only to Admin & Owners via DeletePermissionProvider.
 * First click arms a compact "Confirm?" control that auto-cancels after 4.5s.
 */
export function ConfirmDeleteButton({
  onConfirm,
  ariaLabel,
  label,
  confirmLabel = 'Confirm?',
  size = 'sm',
  className = '',
  disabled = false,
}: ConfirmDeleteButtonProps) {
  const canDelete = useCanDelete();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 4500);
    return () => window.clearTimeout(timer);
  }, [armed]);

  if (!canDelete) return null;

  const iconSize = size === 'xs' ? 'w-3 h-3' : size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const padClass =
    size === 'xs'
      ? 'p-1 text-[10px]'
      : size === 'md'
        ? 'px-3 py-1.5 text-xs'
        : label
          ? 'px-2.5 py-1 text-xs'
          : 'p-1.5 text-[11px]';

  if (armed) {
    return (
      <span
        className="inline-flex items-center gap-1"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          disabled={busy}
          aria-label={`Confirm ${ariaLabel}`}
          onClick={async (e) => {
            e.stopPropagation();
            setBusy(true);
            try {
              await onConfirm();
            } finally {
              setBusy(false);
              setArmed(false);
            }
          }}
          className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14121E] bg-[#E11D48] px-2 py-1 text-[11px] font-extrabold text-white shadow-[2px_2px_0_#14121E] hover:brightness-95 transition whitespace-nowrap disabled:opacity-60"
        >
          <Trash2 className="w-3 h-3" />
          <span>{busy ? '...' : confirmLabel}</span>
        </button>
        <button
          type="button"
          aria-label="Cancel delete"
          onClick={(e) => {
            e.stopPropagation();
            setArmed(false);
          }}
          className="inline-flex items-center justify-center rounded-lg border-2 border-[#14121E] bg-white p-1 text-[#14121E] hover:bg-[#F5F2EB] transition"
        >
          <X className="w-3 h-3" />
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={ariaLabel}
      title={ariaLabel}
      onClick={(e) => {
        e.stopPropagation();
        setArmed(true);
      }}
      className={`inline-flex items-center justify-center gap-1 rounded-lg border-2 border-[#14121E] bg-white font-bold text-[#14121E] hover:bg-[#E11D48] hover:text-white transition disabled:opacity-50 ${padClass} ${className}`}
    >
      <Trash2 className={iconSize} />
      {label && <span>{label}</span>}
    </button>
  );
}
