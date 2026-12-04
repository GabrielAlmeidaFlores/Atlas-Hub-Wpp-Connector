import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
}

export interface SegmentedControlProps<T extends string> {
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly options: readonly SegmentedOption<T>[];
  readonly className?: string;
  readonly ariaLabel?: string;
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  className,
  ariaLabel,
}: SegmentedControlProps<T>): ReactNode {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn('flex gap-1 rounded-[6px] bg-muted p-1', className)}
    >
      {options.map((option) => {
        const isActive = option.value === value;
        const optionClass = isActive
          ? 'bg-card text-navy shadow-xs'
          : 'text-muted-foreground hover:text-foreground';
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isActive}
            className={cn('rounded-[4px] px-2.5 py-1 text-xs font-medium', optionClass)}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
