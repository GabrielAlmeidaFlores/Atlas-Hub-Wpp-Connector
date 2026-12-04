import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface ToggleChipProps {
  readonly active: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
  readonly ariaLabel?: string;
}

export function ToggleChip({ active, onClick, children, ariaLabel }: ToggleChipProps): ReactNode {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={ariaLabel}
      className={cn(
        'badge transition-colors',
        active
          ? 'border-navy-200 bg-navy-50 text-navy'
          : 'border-border bg-muted text-muted-foreground hover:text-foreground',
      )}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
