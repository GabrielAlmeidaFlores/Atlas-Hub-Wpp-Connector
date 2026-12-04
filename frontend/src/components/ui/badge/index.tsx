import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'navy' | 'gold';

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'border-border bg-muted text-muted-foreground',
  success: 'border-status-success-border bg-status-success-subtle text-status-success',
  warning: 'border-status-warning-border bg-status-warning-subtle text-status-warning',
  danger: 'border-status-danger-border bg-status-danger-subtle text-status-danger',
  info: 'border-status-info-border bg-status-info-subtle text-status-info',
  navy: 'border-navy-200 bg-navy-50 text-navy',
  gold: 'border-gold/30 bg-gold-50 text-gold-dark',
};

export interface BadgeProps {
  readonly tone?: BadgeTone;
  readonly className?: string;
  readonly children: ReactNode;
}

export function Badge({ tone = 'neutral', className, children }: BadgeProps): ReactNode {
  return <span className={cn('badge', TONE_CLASSES[tone], className)}>{children}</span>;
}
