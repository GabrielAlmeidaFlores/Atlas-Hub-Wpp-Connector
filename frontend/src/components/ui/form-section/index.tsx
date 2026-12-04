import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface FormSectionProps {
  readonly title: string;
  readonly action?: ReactNode;
  readonly className?: string;
  readonly children: ReactNode;
}

export function FormSection({ title, action, className, children }: FormSectionProps): ReactNode {
  return (
    <section className={cn('space-y-3 rounded-[8px] border border-border p-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="form-label">{title}</span>
        {action}
      </div>
      {children}
    </section>
  );
}
