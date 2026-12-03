import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

interface SkeletonProps {
  readonly className?: string;
}

export function Skeleton({ className }: SkeletonProps): ReactNode {
  return <div className={cn('skeleton shimmer-bg', className)} />;
}

export function SkeletonCard(): ReactNode {
  return (
    <div className="kpi-cell">
      <Skeleton className="mb-3 h-3.5 w-20 sm:w-24" />
      <Skeleton className="h-7 w-14 sm:h-8 sm:w-16" />
    </div>
  );
}

export function SkeletonRow(): ReactNode {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <Skeleton className="h-4 w-32 sm:w-48" />
      <Skeleton className="hidden h-4 w-20 sm:block sm:w-24" />
      <Skeleton className="hidden h-4 w-16 sm:block sm:w-20" />
      <Skeleton className="ml-auto h-6 w-16 sm:w-20" />
    </div>
  );
}

export function SkeletonStats({
  count = 4,
  className,
}: {
  readonly count?: number;
  readonly className?: string;
}): ReactNode {
  const items = Array.from({ length: count }, (_, index) => index);
  return (
    <div className={cn('grid gap-5', className)}>
      {items.map((item) => (
        <SkeletonCard key={item} />
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 5 }: { readonly rows?: number }): ReactNode {
  const items = Array.from({ length: rows }, (_, index) => index);
  return (
    <div className="card overflow-hidden">
      {items.map((item) => (
        <div key={item} className="border-b border-border last:border-0">
          <SkeletonRow />
        </div>
      ))}
    </div>
  );
}

export function SkeletonPage(): ReactNode {
  return (
    <div className="animate-in">
      <div className="page-header">
        <div className="page-rail flex items-center justify-between gap-4 py-5">
          <div>
            <Skeleton className="mb-2 h-4 w-36 sm:w-48" />
            <Skeleton className="hidden h-3 w-48 sm:block sm:w-64" />
          </div>
          <Skeleton className="h-9 w-28 sm:w-32" />
        </div>
      </div>
      <div className="page-content space-y-5">
        <div className="kpi-strip grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
        <div className="card overflow-hidden">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="border-b border-border last:border-0">
              <SkeletonRow />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
