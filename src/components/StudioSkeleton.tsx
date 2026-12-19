import React from 'react';

interface StudioTableSkeletonProps {
  rows?: number;
  cols?: number;
  ariaLabel?: string;
}

/**
 * Geometry-matched shimmering skeleton rows for high-density ERP tables.
 */
export function StudioTableSkeleton({
  rows = 5,
  cols = 5,
  ariaLabel = 'Loading table data',
}: StudioTableSkeletonProps) {
  return (
    <div role="status" aria-label={ariaLabel} className="w-full space-y-2 p-4">
      <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {Array.from({ length: cols }).map((_, idx) => (
          <div key={`h-${idx}`} className="studio-skeleton h-4 w-3/4" />
        ))}
      </div>
      <div className="space-y-2.5 pt-2">
        {Array.from({ length: rows }).map((_, rIdx) => (
          <div
            key={`r-${rIdx}`}
            className="grid gap-3 py-1.5 border-b border-[var(--studio-border-soft)]"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: cols }).map((__, cIdx) => (
              <div
                key={`c-${rIdx}-${cIdx}`}
                className={`studio-skeleton h-4 ${cIdx === 0 ? 'w-11/12' : cIdx === cols - 1 ? 'w-1/2 ml-auto' : 'w-4/5'}`}
              />
            ))}
          </div>
        ))}
      </div>
      <span className="sr-only">{ariaLabel}</span>
    </div>
  );
}

interface StudioCardGridSkeletonProps {
  count?: number;
  ariaLabel?: string;
}

/**
 * Geometry-matched card grid skeleton used during workspace boot and lazy tab loads.
 */
export function StudioCardGridSkeleton({
  count = 4,
  ariaLabel = 'Loading workspace cards',
}: StudioCardGridSkeletonProps) {
  return (
    <div
      role="status"
      aria-label={ariaLabel}
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 w-full"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="studio-card-sm p-4 space-y-3">
          <div className="studio-skeleton h-3 w-1/2" />
          <div className="studio-skeleton h-7 w-2/3" />
          <div className="studio-skeleton h-3 w-4/5" />
        </div>
      ))}
      <span className="sr-only">{ariaLabel}</span>
    </div>
  );
}

interface StudioEmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

/**
 * Clean, single-elevation empty state with plain language copy and one primary CTA.
 */
export function StudioEmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: StudioEmptyStateProps) {
  return (
    <div className="studio-card-flat px-6 py-10 text-center space-y-2.5">
      <h3 className="font-display text-sm font-bold text-[#14121E]">{title}</h3>
      <p className="text-xs text-[#5B586B] max-w-md mx-auto leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <div className="pt-1.5">
          <button type="button" onClick={onAction} className="studio-btn-primary px-4 py-2 text-xs">
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );
}
