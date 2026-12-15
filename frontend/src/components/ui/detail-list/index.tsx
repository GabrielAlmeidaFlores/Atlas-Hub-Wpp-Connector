import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface DetailListProps {
  readonly children: ReactNode;
  readonly className?: string;
}

export function DetailList({ children, className }: DetailListProps): ReactNode {
  return <div className={cn('divide-y divide-border', className)}>{children}</div>;
}

export interface DetailRowProps {
  readonly label: string;
  readonly value: ReactNode;
  readonly mono?: boolean;
}

export function DetailRow({ label, value, mono = false }: DetailRowProps): ReactNode {
  return (
    <div className="grid grid-cols-[130px_minmax(0,1fr)] gap-3 py-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={cn('break-all font-medium text-foreground', mono && 'font-mono text-xs')}>
        {value}
      </span>
    </div>
  );
}
