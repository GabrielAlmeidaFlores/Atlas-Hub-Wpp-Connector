export type ApiErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INTERNAL_ERROR'
  | 'TOO_MANY_REQUESTS';

export interface ApiFieldError {
  readonly field: string;
  readonly message: string;
}
