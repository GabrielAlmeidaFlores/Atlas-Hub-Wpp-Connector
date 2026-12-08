import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button, type ButtonSize, type ButtonVariant } from '@/components/ui/button';

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'aria-label'
> {
  readonly label: string;
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly isLoading?: boolean;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    label,
    variant = 'ghost',
    size = 'icon',
    className,
    isLoading = false,
    children,
    ...props
  },
  ref,
): ReactNode {
  return (
    <Button
      ref={ref}
      aria-label={label}
      title={label}
      variant={variant}
      size={size}
      isLoading={isLoading}
      className={cn('shrink-0', className)}
      {...props}
    >
      {isLoading ? null : children}
    </Button>
  );
});
