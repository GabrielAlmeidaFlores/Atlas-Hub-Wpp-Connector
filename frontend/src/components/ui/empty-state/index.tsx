import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly description?: string;
  readonly action?: ReactNode;
  readonly size?: 'sm' | 'md';
  readonly variant?: 'card' | 'plain';
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  size = 'md',
  variant = 'card',
}: EmptyStateProps): ReactNode {
  const isCompact = size === 'sm';
  const isPlain = variant === 'plain';
  return (
    <div
      className={cn(
        'animate-in flex flex-col items-center justify-center text-center',
        isCompact ? 'gap-4 px-5 py-10' : 'gap-6 px-8 py-24',
        isPlain ? 'bg-transparent' : 'empty-state',
      )}
    >
      <div
        className={cn(
          'flex items-center justify-center rounded-[8px] bg-navy-50',
          isCompact ? 'h-11 w-11' : 'h-14 w-14',
        )}
      >
        <Icon className={cn('text-navy', isCompact ? 'h-5 w-5' : 'h-7 w-7')} />
      </div>
      <h3 className="text-sm font-semibold tracking-normal text-foreground">{title}</h3>
      {description !== undefined && (
        <p className="max-w-sm text-xs text-muted-foreground">{description}</p>
      )}
      {action !== undefined && <div>{action}</div>}
    </div>
  );
}
