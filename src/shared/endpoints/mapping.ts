import {
  ENDPOINT_INVALID_PHONE,
  ENDPOINT_TEMPLATE_MISSING,
  ENDPOINT_TEXT_MAX_LENGTH,
  TYPEOF_STRING,
} from '@/shared/core/constants';
import { conditionsMatch } from '@/shared/endpoints/conditions';
import { normalizePhone } from '@/shared/endpoints/phone';
import { readPath } from '@/shared/endpoints/path';
import { renderTemplate } from '@/shared/endpoints/template';
import type {
  EndpointMappingResult,
  EndpointRecord,
  EndpointSource,
} from '@/shared/endpoints/types';

const TEXT_TOO_LONG = 'TEXT_TOO_LONG';

function scalarText(value: unknown): string | undefined {
  const isString = typeof value === TYPEOF_STRING;
  if (isString) return value as string;
  const isNumber = typeof value === 'number';
  if (isNumber) return String(value);
  const isBoolean = typeof value === 'boolean';
  if (isBoolean) return String(value);
  return undefined;
}

function missingTemplateError(path: string): string {
  return `${ENDPOINT_TEMPLATE_MISSING}:${path}`;
}

export function mapEndpointPayload(
  endpoint: EndpointRecord,
  source: EndpointSource,
): EndpointMappingResult {
  const matched = conditionsMatch(endpoint.conditions, source);
  const isNotMatched = !matched;
  if (isNotMatched) {
    return { matched: false, errors: [] };
  }
  const errors: string[] = [];
  for (const path of endpoint.requiredPaths) {
    const value = readPath(source, path);
    const isMissing = value === undefined || value === null;
    if (isMissing) errors.push(path);
  }
  const hasErrors = errors.length > 0;
  if (hasErrors) {
    return { matched: true, errors };
  }
  const toValue = readPath(source, endpoint.mapping.to);
  const phone = normalizePhone(toValue);
  const isInvalidPhone = phone === null;
  if (isInvalidPhone) {
    return { matched: true, errors: [ENDPOINT_INVALID_PHONE] };
  }
  const rendered = renderTemplate(endpoint.mapping.text, source);
  const hasMissingValues = rendered.missing.length > 0;
  if (hasMissingValues) {
    return {
      matched: true,
      errors: rendered.missing.map(missingTemplateError),
    };
  }
  const isTextTooLong = rendered.text.length > ENDPOINT_TEXT_MAX_LENGTH;
  if (isTextTooLong) {
    return { matched: true, errors: [TEXT_TOO_LONG] };
  }
  const idempotencyPath = endpoint.mapping.idempotencyKey;
  const idempotencyValue =
    idempotencyPath === undefined ? undefined : scalarText(readPath(source, idempotencyPath));
  const hasIdempotency = idempotencyValue !== undefined;
  return {
    matched: true,
    to: phone,
    text: rendered.text,
    ...(hasIdempotency ? { idempotencyKey: idempotencyValue } : {}),
    errors: [],
  };
}
