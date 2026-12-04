import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type AlertTone = 'error' | 'warning' | 'info' | 'success' | 'navy';

const TONE_CLASSES: Record<AlertTone, string> = {
  error: 'alert-error',
  warning: 'alert-warn',
  info: 'alert-info',
  success: 'alert-success',
  navy: 'alert-navy',
};

export interface AlertProps {
  readonly tone?: AlertTone;
  readonly title?: string;
  readonly className?: string;
  readonly children: ReactNode;
}

export function Alert({ tone = 'error', title, className, children }: AlertProps): ReactNode {
  return (
    <div className={cn('alert', TONE_CLASSES[tone], className)} role="alert">
      <div className="min-w-0 space-y-1">
        {title !== undefined && <p className="text-xs font-semibold">{title}</p>}
        <div className="text-xs">{children}</div>
      </div>
    </div>
  );
}
