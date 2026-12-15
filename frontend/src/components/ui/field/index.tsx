import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export interface FieldProps {
  readonly label?: string;
  readonly htmlFor?: string;
  readonly hint?: string;
  readonly error?: string;
  readonly required?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required = false,
  className,
  children,
}: FieldProps): ReactNode {
  const hasError = error !== undefined && error.length > 0;
  const hasHint = hint !== undefined && hint.length > 0;
  const hintId = htmlFor !== undefined ? `${htmlFor}-hint` : undefined;
  const errorId = htmlFor !== undefined ? `${htmlFor}-error` : undefined;
  return (
    <div className={cn('form-group', hasError && 'form-group-error', className)}>
      {label !== undefined && (
        <label className="form-label" htmlFor={htmlFor}>
          {label}
          {required && <span className="ml-0.5 text-destructive">*</span>}
        </label>
      )}
      {children}
      {hasError ? (
        <p className="form-error" id={errorId}>
          {error}
        </p>
      ) : hasHint ? (
        <p className="form-hint" id={hintId}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  readonly invalid?: boolean;
  readonly describedBy?: string;
}

export function Input({
  className,
  invalid = false,
  describedBy,
  ...props
}: InputProps): ReactNode {
  return (
    <input
      className={cn('field', invalid && 'field-error', className)}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      {...props}
    />
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  readonly invalid?: boolean;
  readonly describedBy?: string;
}

export function Textarea({
  className,
  invalid = false,
  describedBy,
  ...props
}: TextareaProps): ReactNode {
  return (
    <textarea
      className={cn('field', invalid && 'field-error', className)}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      {...props}
    />
  );
}
