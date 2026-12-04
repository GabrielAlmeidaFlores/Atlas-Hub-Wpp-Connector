import type { z } from 'zod';
import {
  MESSAGE_BODY_FIELD,
  MESSAGE_DEFAULT_VALIDATION,
  MESSAGE_JSON_INVALID,
  PATH_SEPARATOR,
  TYPEOF_STRING,
  VALIDATION_ERROR_NAME,
} from '@/shared/core/constants';
import type { ApiFieldError } from '@/shared/core/types';

const stringifyPathSegment = (segment: unknown): string => String(segment);

export class ValidationError extends Error {
  readonly fields: readonly ApiFieldError[];

  constructor(fields: readonly ApiFieldError[]) {
    const defaultMessage = fields[0]?.message ?? MESSAGE_DEFAULT_VALIDATION;
    super(defaultMessage);
    this.name = VALIDATION_ERROR_NAME;
    this.fields = fields;
  }
}

function toFieldError(issue: z.core.$ZodIssue): ApiFieldError {
  const joinedPath = issue.path.map(stringifyPathSegment).join(PATH_SEPARATOR);
  const hasPath = joinedPath.length > 0;
  const field = hasPath ? joinedPath : MESSAGE_BODY_FIELD;
  return { field, message: issue.message };
}

function parseBody(body: string | null): unknown {
  const isEmptyBody = body === null || body.length === 0;
  if (isEmptyBody) {
    return {};
  }
  const isStringBody = typeof body === TYPEOF_STRING;
  if (isStringBody) {
    try {
      return JSON.parse(body) as unknown;
    } catch {
      throw new ValidationError([{ field: MESSAGE_BODY_FIELD, message: MESSAGE_JSON_INVALID }]);
    }
  }
  return {};
}

export function parseJsonBody<T>(body: string | null, schema: z.ZodType<T>): T {
  const parsed = parseBody(body);
  const result = schema.safeParse(parsed);
  const hasFailed = !result.success;
  if (hasFailed) {
    throw new ValidationError(result.error.issues.map(toFieldError));
  }
  return result.data;
}
