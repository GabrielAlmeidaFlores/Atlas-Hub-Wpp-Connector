import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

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
    <div className="flex flex-col gap-3 rounded-lg border border-border border-l-4 border-l-border bg-card p-5 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_6px_16px_rgb(15_23_42/0.06)]">
      <div className="flex items-start justify-between gap-3">
        <Skeleton className="h-3.5 w-20" />
        {withIcon && <Skeleton className="h-4 w-4 rounded-sm" />}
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
        'overflow-hidden rounded-lg border border-border bg-card',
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

export function SkeletonFilterBar(): ReactNode {
  return (
    <div className="filter-bar">
      <div className="flex flex-wrap items-end gap-4 px-5 py-4">
        {[0, 1, 2].map((item) => (
          <div key={item} className="flex flex-col gap-1.5">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-9 w-32" />
          </div>
        ))}
      </div>
    </div>
  );
}

export interface SkeletonCardProps {
  readonly lines?: number | undefined;
  readonly className?: string;
}

export function SkeletonCard({ lines = 3, className }: SkeletonCardProps): ReactNode {
  const lineItems = Array.from({ length: lines }, (_, index) => index);
  return (
    <div className={cn('card p-5', className)}>
      <Skeleton className="h-5 w-40" />
      {lineItems.map((line) => (
        <Skeleton key={line} className={cn('mt-3 h-3', line === lines - 1 ? 'w-3/5' : 'w-full')} />
      ))}
    </div>
  );
}

export interface SkeletonPageProps {
  readonly showHeader?: boolean;
  readonly headerAction?: boolean;
  readonly contentClassName?: string;
  readonly stats?: number;
  readonly statsClassName?: string;
  readonly statsWithIcon?: boolean;
  readonly statsWithSublabel?: boolean;
  readonly toolbar?: boolean;
  readonly table?: SkeletonTableProps | false;
  readonly sections?: number;
  readonly cards?:
    | {
        readonly count?: number;
        readonly className?: string;
        readonly lines?: number | undefined;
      }
    | false;
  readonly children?: ReactNode;
}

export function SkeletonPage({
  showHeader = true,
  headerAction = true,
  contentClassName = 'page-content space-y-5',
  stats = 0,
  statsClassName = 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4',
  statsWithIcon = true,
  statsWithSublabel = true,
  toolbar = false,
  table = false,
  sections = 0,
  cards = false,
  children,
}: SkeletonPageProps): ReactNode {
  const sectionItems = Array.from({ length: sections }, (_, index) => index);
  const cardItems = Array.from({ length: cards ? (cards.count ?? 3) : 0 }, (_, index) => index);
  return (
    <div className="animate-in">
      {showHeader && (
        <div className="page-header">
          <div className="page-rail flex items-center justify-between gap-4 py-5">
            <div>
              <Skeleton className="mb-2 h-4 w-36 sm:w-48" />
              <Skeleton className="hidden h-3 w-48 sm:block sm:w-64" />
            </div>
            {headerAction && <Skeleton className="h-9 w-28 sm:w-32" />}
          </div>
        </div>
      )}
      <div className={contentClassName}>
        {children ?? (
          <>
            {stats > 0 && (
              <SkeletonStats
                count={stats}
                className={statsClassName}
                withIcon={statsWithIcon}
                withSublabel={statsWithSublabel}
              />
            )}
            {toolbar && <SkeletonFilterBar />}
            {table !== false && <SkeletonTable {...table} />}
            {cards !== false && (
              <div className={cn('grid gap-4', cards.className)}>
                {cardItems.map((item) => (
                  <SkeletonCard key={item} lines={cards.lines} />
                ))}
              </div>
            )}
            {sectionItems.map((section) => (
              <SkeletonTable key={section} rows={3} columns={5} />
            ))}
          </>
        )}
      </div>
    </div>
  );
}
