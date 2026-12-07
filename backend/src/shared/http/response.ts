import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import {
  CODE_CONFLICT,
  CODE_FORBIDDEN,
  CODE_GONE,
  CODE_INTERNAL_ERROR,
  CODE_NOT_FOUND,
  CODE_TOO_MANY_REQUESTS,
  CODE_UNAUTHENTICATED,
  CODE_VALIDATION_ERROR,
  CONTENT_TYPE_JSON,
  CORS_ALLOW_CREDENTIALS,
  CORS_ALLOW_HEADERS,
  CORS_ALLOW_METHODS,
  CORS_ORIGIN_ANY,
  CORS_ORIGIN_HEADER,
  CORS_ORIGIN_HEADER_CAPITALIZED,
  CSV_SEPARATOR,
  EMPTY_STRING,
  ERROR_BAD_REQUEST,
  ERROR_CONFLICT,
  ERROR_FORBIDDEN,
  ERROR_GONE,
  ERROR_INTERNAL_SERVER,
  ERROR_NOT_FOUND,
  ERROR_SERVICE_UNAVAILABLE,
  ERROR_TOO_MANY_REQUESTS,
  ERROR_UNAUTHORIZED,
  HTTP_ACCEPTED,
  HTTP_BAD_GATEWAY,
  HTTP_BAD_REQUEST,
  HTTP_CONFLICT,
  HTTP_CREATED,
  HTTP_FORBIDDEN,
  HTTP_GONE,
  HTTP_INTERNAL_SERVER_ERROR,
  HTTP_NOT_FOUND,
  HTTP_OK,
  HTTP_SERVICE_UNAVAILABLE,
  HTTP_TOO_MANY_REQUESTS,
  HTTP_UNAUTHORIZED,
  MESSAGE_INTERNAL_ERROR,
  MESSAGE_INVALID_SIGNATURE,
} from '@/shared/core/constants';
import { CORS_ORIGINS } from '@/shared/core/env';
import type { ApiErrorCode, ApiFieldError } from '@/shared/core/types';

const trimOrigin = (origin: string): string => origin.trim();

export function getCorsHeaders(event: APIGatewayProxyEvent): Record<string, string> {
  const isAnyOrigin = CORS_ORIGINS === CORS_ORIGIN_ANY;
  if (isAnyOrigin) {
    return {
      'Access-Control-Allow-Origin': CORS_ORIGIN_ANY,
      'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS,
      'Access-Control-Allow-Methods': CORS_ALLOW_METHODS,
    };
  }
  const allowed = CORS_ORIGINS.split(CSV_SEPARATOR).map(trimOrigin);
  const requestOrigin =
    event.headers[CORS_ORIGIN_HEADER] ??
    event.headers[CORS_ORIGIN_HEADER_CAPITALIZED] ??
    EMPTY_STRING;
  const isOriginAllowed = allowed.includes(requestOrigin);
  const fallbackOrigin = allowed[0] ?? EMPTY_STRING;
  const origin = isOriginAllowed ? requestOrigin : fallbackOrigin;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': CORS_ALLOW_CREDENTIALS,
    'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS,
    'Access-Control-Allow-Methods': CORS_ALLOW_METHODS,
  };
}

function build(
  statusCode: number,
  body: unknown,
  event: APIGatewayProxyEvent,
): APIGatewayProxyResult {
  return {
    statusCode,
    headers: { 'Content-Type': CONTENT_TYPE_JSON, ...getCorsHeaders(event) },
    body: JSON.stringify(body),
  };
}

export function ok(event: APIGatewayProxyEvent, body: unknown): APIGatewayProxyResult {
  return build(HTTP_OK, body, event);
}

export function created(event: APIGatewayProxyEvent, body: unknown): APIGatewayProxyResult {
  return build(HTTP_CREATED, body, event);
}

export function accepted(event: APIGatewayProxyEvent, body: unknown): APIGatewayProxyResult {
  return build(HTTP_ACCEPTED, body, event);
}

export function badRequest(
  event: APIGatewayProxyEvent,
  message: string,
  fields: readonly ApiFieldError[] = [],
): APIGatewayProxyResult {
  const code: ApiErrorCode = CODE_VALIDATION_ERROR;
  const hasNoFields = fields.length === 0;
  return build(
    HTTP_BAD_REQUEST,
    {
      code,
      error: ERROR_BAD_REQUEST,
      message,
      ...(hasNoFields ? {} : { fields }),
    },
    event,
  );
}

export function unauthorized(event: APIGatewayProxyEvent): APIGatewayProxyResult {
  return build(
    HTTP_UNAUTHORIZED,
    {
      code: CODE_UNAUTHENTICATED,
      error: ERROR_UNAUTHORIZED,
      message: MESSAGE_INVALID_SIGNATURE,
    },
    event,
  );
}

export function forbidden(event: APIGatewayProxyEvent, message: string): APIGatewayProxyResult {
  return build(HTTP_FORBIDDEN, { code: CODE_FORBIDDEN, error: ERROR_FORBIDDEN, message }, event);
}

export function notFound(event: APIGatewayProxyEvent, message: string): APIGatewayProxyResult {
  return build(HTTP_NOT_FOUND, { code: CODE_NOT_FOUND, error: ERROR_NOT_FOUND, message }, event);
}

export function conflict(event: APIGatewayProxyEvent, message: string): APIGatewayProxyResult {
  return build(HTTP_CONFLICT, { code: CODE_CONFLICT, error: ERROR_CONFLICT, message }, event);
}

export function gone(event: APIGatewayProxyEvent, message: string): APIGatewayProxyResult {
  return build(HTTP_GONE, { code: CODE_GONE, error: ERROR_GONE, message }, event);
}

export function serverError(
  event: APIGatewayProxyEvent,
  message: string = MESSAGE_INTERNAL_ERROR,
): APIGatewayProxyResult {
  return build(
    HTTP_INTERNAL_SERVER_ERROR,
    { code: CODE_INTERNAL_ERROR, error: ERROR_INTERNAL_SERVER, message },
    event,
  );
}

export function badGateway(event: APIGatewayProxyEvent, body: unknown): APIGatewayProxyResult {
  return build(HTTP_BAD_GATEWAY, body, event);
}

export function tooManyRequests(
  event: APIGatewayProxyEvent,
  message: string,
  retryAfterSeconds?: number,
): APIGatewayProxyResult {
  const hasRetryAfter = retryAfterSeconds !== undefined;
  return build(
    HTTP_TOO_MANY_REQUESTS,
    {
      code: CODE_TOO_MANY_REQUESTS,
      error: ERROR_TOO_MANY_REQUESTS,
      message,
      ...(hasRetryAfter ? { retryAfterSeconds } : {}),
    },
    event,
  );
}

export function serviceUnavailable(
  event: APIGatewayProxyEvent,
  message: string,
): APIGatewayProxyResult {
  return build(
    HTTP_SERVICE_UNAVAILABLE,
    {
      code: CODE_INTERNAL_ERROR,
      error: ERROR_SERVICE_UNAVAILABLE,
      message,
    },
    event,
  );
}
