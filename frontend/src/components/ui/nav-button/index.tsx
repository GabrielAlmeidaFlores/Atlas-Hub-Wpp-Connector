import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface NavButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly icon?: ReactNode;
  readonly tone?: 'default' | 'danger';
  readonly children: ReactNode;
}

export function NavButton({
  icon,
  tone = 'default',
  className,
  children,
  type = 'button',
  ...props
}: NavButtonProps): ReactNode {
  return (
    <button
      type={type}
      className={cn(
        'nav-item w-full',
        tone === 'danger' &&
          'text-destructive hover:bg-status-danger-subtle hover:text-destructive',
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}
