import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Spinner } from '@/components/ui/spinner';

export interface NavButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly icon?: ReactNode;
  readonly tone?: 'default' | 'danger';
  readonly isLoading?: boolean;
  readonly children: ReactNode;
}

export function NavButton({
  icon,
  tone = 'default',
  className,
  children,
  type = 'button',
  isLoading = false,
  disabled,
  ...props
}: NavButtonProps): ReactNode {
  const isDisabled = disabled === true || isLoading;
  return (
    <button
      type={type}
      disabled={isDisabled}
      className={cn(
        'nav-item w-full',
        tone === 'danger' &&
          'text-destructive hover:bg-status-danger-subtle hover:text-destructive',
        className,
      )}
      {...props}
    >
      {isLoading ? <Spinner size="sm" className="border-white/30 border-t-current" /> : icon}
      {children}
    </button>
  );
}
