import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface SkeletonProps {
  readonly className?: string;
}

export function Skeleton({ className }: SkeletonProps): ReactNode {
  return <div className={cn('skeleton shimmer-bg', className)} />;
}

export interface SkeletonStatCardProps {
  readonly withIcon?: boolean | undefined;
  readonly withSublabel?: boolean | undefined;
}

export function SkeletonStatCard({
  withIcon = true,
  withSublabel = true,
}: SkeletonStatCardProps): ReactNode {
  return (
    <div className="flex flex-col gap-3 rounded-[8px] border border-border border-l-4 border-l-border bg-card p-5 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_6px_16px_rgb(15_23_42/0.06)]">
      <div className="flex items-start justify-between gap-3">
        <Skeleton className="h-3.5 w-20" />
        {withIcon && <Skeleton className="h-4 w-4 rounded-[4px]" />}
      </div>
      <Skeleton className="h-6 w-14" />
      {withSublabel && <Skeleton className="h-3.5 w-24" />}
    </div>
  );
}

export interface SkeletonStatsProps extends SkeletonStatCardProps {
  readonly count?: number;
  readonly className?: string;
}

export function SkeletonStats({
  count = 4,
  className,
  withIcon,
  withSublabel,
}: SkeletonStatsProps): ReactNode {
  const items = Array.from({ length: count }, (_, index) => index);
  return (
    <div className={cn('grid gap-5', className)}>
      {items.map((item) => (
        <SkeletonStatCard key={item} withIcon={withIcon} withSublabel={withSublabel} />
      ))}
    </div>
  );
}

const COLUMN_WIDTHS = ['w-24', 'w-20', 'w-16', 'w-24', 'w-20', 'w-16', 'w-16'] as const;

export interface SkeletonTableProps {
  readonly rows?: number;
  readonly columns?: number;
  readonly minWidth?: number;
  readonly footer?: boolean;
  readonly className?: string;
}

export function SkeletonTable({
  rows = 5,
  columns = 6,
  minWidth = 600,
  footer = true,
  className,
}: SkeletonTableProps): ReactNode {
  const rowItems = Array.from({ length: rows }, (_, index) => index);
  const columnItems = Array.from({ length: columns }, (_, index) => index);
  return (
    <div
      className={cn(
        'overflow-hidden rounded-[8px] border border-border bg-card',
        'shadow-[0_1px_2px_rgb(15_23_42/0.04),0_6px_16px_rgb(15_23_42/0.05)]',
        className,
      )}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm" style={{ minWidth }}>
          <thead>
            <tr className="border-b border-border bg-muted/70">
              {columnItems.map((column) => (
                <th key={column} className="px-5 py-3.5 text-left">
                  <Skeleton className="h-5 w-16" />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rowItems.map((row) => (
              <tr key={row} className="border-b border-border last:border-0">
                {columnItems.map((column) => (
                  <td key={column} className="px-5 py-3.5">
                    <Skeleton className={cn('h-4', COLUMN_WIDTHS[column % COLUMN_WIDTHS.length])} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer && (
        <div className="border-t border-border px-5 py-2.5">
          <Skeleton className="h-2.5 w-16" />
        </div>
      )}
    </div>
  );
}
