import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface CardProps {
  readonly variant?: 'default' | 'navy';
  readonly className?: string;
  readonly children: ReactNode;
}

export function Card({ variant = 'default', className, children }: CardProps): ReactNode {
  const variantClass = variant === 'navy' ? 'card-navy text-white' : 'card';
  return <section className={cn(variantClass, className)}>{children}</section>;
}

export interface CardHeaderProps {
  readonly title: string;
  readonly description?: string;
  readonly icon?: LucideIcon;
  readonly action?: ReactNode;
  readonly className?: string;
}

export function CardHeader({
  title,
  description,
  icon: Icon,
  action,
  className,
}: CardHeaderProps): ReactNode {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-3', className)}>
      <div className="min-w-0 space-y-1">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          {Icon !== undefined && <Icon className="h-4 w-4 shrink-0 text-navy" />}
          {title}
        </h2>
        {description !== undefined && (
          <p className="text-xs text-muted-foreground">{description}</p>
        )}
      </div>
      {action !== undefined && <div className="shrink-0">{action}</div>}
    </div>
  );
}
