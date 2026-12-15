import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface MetricTileProps {
  readonly label: string;
  readonly value: ReactNode;
  readonly footer?: ReactNode;
  readonly className?: string;
}

export function MetricTile({ label, value, footer, className }: MetricTileProps): ReactNode {
  return (
    <div className={cn('rounded-md border border-border bg-card p-3', className)}>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold text-foreground">{value}</p>
      {footer !== undefined ? <div className="mt-1">{footer}</div> : null}
    </div>
  );
}
