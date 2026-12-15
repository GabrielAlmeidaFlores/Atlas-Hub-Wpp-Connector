import type { ReactNode, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const MAX_HEIGHT_CLASS = {
  sm: 'max-h-48',
  md: 'max-h-80',
  lg: 'max-h-[55vh]',
  none: '',
} as const;

export interface CodeBlockProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly maxHeight?: keyof typeof MAX_HEIGHT_CLASS;
}

export function CodeBlock({ children, className, maxHeight = 'none' }: CodeBlockProps): ReactNode {
  return (
    <pre
      className={cn(
        'overflow-auto rounded-md border border-border bg-muted/30 p-3 font-mono text-xs leading-relaxed text-foreground',
        MAX_HEIGHT_CLASS[maxHeight],
        className,
      )}
    >
      {children}
    </pre>
  );
}

export interface CodeInlineProps {
  readonly children: ReactNode;
  readonly className?: string;
}

export function CodeInline({ children, className }: CodeInlineProps): ReactNode {
  return (
    <code
      className={cn(
        'rounded-sm border border-border bg-muted/40 px-1 py-0.5 font-mono text-[11px] text-foreground',
        className,
      )}
    >
      {children}
    </code>
  );
}

export interface CodeTextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  readonly invalid?: boolean;
}

export function CodeTextarea({
  className,
  invalid = false,
  ...props
}: CodeTextareaProps): ReactNode {
  return (
    <textarea
      className={cn(
        'min-h-[55vh] w-full resize-y rounded-md border border-border bg-navy-dark p-4 font-mono text-[11px] leading-relaxed text-white outline-none',
        'focus:border-navy focus-visible:ring-2 focus-visible:ring-navy/20',
        invalid && 'field-error',
        className,
      )}
      {...props}
    />
  );
}
