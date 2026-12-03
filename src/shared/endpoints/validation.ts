import { z } from 'zod';
import {
  EMPTY_STRING,
  ENDPOINT_FORBIDDEN_HEADER_PATHS,
  ENDPOINT_MAX_CONDITIONS,
  ENDPOINT_MAX_REQUIRED_PATHS,
  ENDPOINT_NAME_MAX_LENGTH,
  ENDPOINT_NAME_MIN_LENGTH,
  ENDPOINT_OPERATOR_EQUALS,
  ENDPOINT_OPERATOR_NOT_EQUALS,
  ENDPOINT_OPERATORS,
  ENDPOINT_PATH_MAX_LENGTH,
  ENDPOINT_PATH_PATTERN,
  ENDPOINT_PATH_ROOT_HEADERS,
  ENDPOINT_PATH_SEPARATOR,
  ENDPOINT_RATE_LIMIT_DEFAULT_PER_MINUTE,
  ENDPOINT_RATE_LIMIT_MAX_PER_MINUTE,
  ENDPOINT_RATE_LIMIT_MIN_PER_MINUTE,
  ENDPOINT_RESERVED_SLUGS,
  ENDPOINT_SLUG_PATTERN,
  ENDPOINT_TEXT_MAX_LENGTH,
} from '@/shared/core/constants';
import type { EndpointCondition } from '@/shared/endpoints/types';

const INVALID_PATH = 'Caminho inválido';
const FORBIDDEN_HEADER = 'Header não permitido';
const INVALID_SLUG = 'Slug inválido';
const RESERVED_SLUG = 'Slug reservado';
const VALUE_REQUIRED = 'Informe o valor';
const VALUE_UNEXPECTED = 'Este operador não aceita valor';
const EMPTY_UPDATE = 'Informe ao menos um campo';
const VALUE_FIELD = 'value';
const ZOD_CUSTOM_ISSUE = 'custom';

function isReservedSlug(value: string): boolean {
  return ENDPOINT_RESERVED_SLUGS.includes(value as (typeof ENDPOINT_RESERVED_SLUGS)[number]);
}

function isAllowedSlug(value: string): boolean {
  const isReserved = isReservedSlug(value);
  const isAllowed = !isReserved;
  return isAllowed;
}

function isForbiddenHeaderPath(value: string): boolean {
  const [root, header] = value.split(ENDPOINT_PATH_SEPARATOR);
  const isHeaderRoot = root === ENDPOINT_PATH_ROOT_HEADERS;
  const isNotHeaderRoot = !isHeaderRoot;
  if (isNotHeaderRoot) return false;
  const headerName = header ?? EMPTY_STRING;
  return ENDPOINT_FORBIDDEN_HEADER_PATHS.includes(
    headerName as (typeof ENDPOINT_FORBIDDEN_HEADER_PATHS)[number],
  );
}

function isAllowedPath(value: string): boolean {
  const isForbidden = isForbiddenHeaderPath(value);
  const isAllowed = !isForbidden;
  return isAllowed;
}

function validateCondition(condition: EndpointCondition, ctx: z.RefinementCtx): void {
  const requiresValue =
    condition.operator === ENDPOINT_OPERATOR_EQUALS ||
    condition.operator === ENDPOINT_OPERATOR_NOT_EQUALS;
  const hasValue = condition.value !== undefined;
  const isValueMissing = requiresValue && !hasValue;
  const isValueUnexpected = !requiresValue && hasValue;
  if (isValueMissing) {
    ctx.addIssue({ code: ZOD_CUSTOM_ISSUE, path: [VALUE_FIELD], message: VALUE_REQUIRED });
  }
  if (isValueUnexpected) {
    ctx.addIssue({ code: ZOD_CUSTOM_ISSUE, path: [VALUE_FIELD], message: VALUE_UNEXPECTED });
  }
}

function hasUpdateField(value: Record<string, unknown>): boolean {
  const hasFields = Object.keys(value).length > 0;
  return hasFields;
}

const endpointPathSchema = z
  .string()
  .trim()
  .min(1)
  .max(ENDPOINT_PATH_MAX_LENGTH)
  .regex(ENDPOINT_PATH_PATTERN, INVALID_PATH)
  .refine(isAllowedPath, FORBIDDEN_HEADER);

const endpointConditionSchema = z
  .object({
    path: endpointPathSchema,
    operator: z.enum(ENDPOINT_OPERATORS),
    value: z.union([z.string(), z.number(), z.boolean()]).optional(),
  })
  .strict()
  .superRefine(validateCondition);

const endpointMappingSchema = z
  .object({
    to: endpointPathSchema,
    text: z.string().trim().min(1).max(ENDPOINT_TEXT_MAX_LENGTH),
    idempotencyKey: endpointPathSchema.optional(),
  })
  .strict();

export const endpointCreateSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .regex(ENDPOINT_SLUG_PATTERN, INVALID_SLUG)
      .refine(isAllowedSlug, RESERVED_SLUG),
    name: z.string().trim().min(ENDPOINT_NAME_MIN_LENGTH).max(ENDPOINT_NAME_MAX_LENGTH),
    enabled: z.boolean().optional().default(true),
    rateLimitPerMinute: z
      .number()
      .int()
      .min(ENDPOINT_RATE_LIMIT_MIN_PER_MINUTE)
      .max(ENDPOINT_RATE_LIMIT_MAX_PER_MINUTE)
      .optional()
      .default(ENDPOINT_RATE_LIMIT_DEFAULT_PER_MINUTE),
    requiredPaths: z
      .array(endpointPathSchema)
      .max(ENDPOINT_MAX_REQUIRED_PATHS)
      .optional()
      .default([]),
    mapping: endpointMappingSchema,
    conditions: z
      .array(endpointConditionSchema)
      .max(ENDPOINT_MAX_CONDITIONS)
      .optional()
      .default([]),
  })
  .strict();

export const endpointUpdateSchema = z
  .object({
    name: z.string().trim().min(ENDPOINT_NAME_MIN_LENGTH).max(ENDPOINT_NAME_MAX_LENGTH).optional(),
    enabled: z.boolean().optional(),
    rateLimitPerMinute: z
      .number()
      .int()
      .min(ENDPOINT_RATE_LIMIT_MIN_PER_MINUTE)
      .max(ENDPOINT_RATE_LIMIT_MAX_PER_MINUTE)
      .optional(),
    requiredPaths: z.array(endpointPathSchema).max(ENDPOINT_MAX_REQUIRED_PATHS).optional(),
    mapping: endpointMappingSchema.optional(),
    conditions: z.array(endpointConditionSchema).max(ENDPOINT_MAX_CONDITIONS).optional(),
  })
  .strict()
  .refine(hasUpdateField, EMPTY_UPDATE);

export const endpointTestSchema = z
  .object({
    payload: z.record(z.string(), z.unknown()),
  })
  .strict();

export type EndpointCreatePayload = z.infer<typeof endpointCreateSchema>;
export type EndpointUpdatePayload = z.infer<typeof endpointUpdateSchema>;
export type EndpointTestPayload = z.infer<typeof endpointTestSchema>;
