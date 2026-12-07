import { z } from 'zod';
import {
  EMPTY_STRING,
  ENDPOINT_ENV_KEY_PATTERN,
  ENDPOINT_ENV_MAX,
  ENDPOINT_ENV_VALUE_MAX_LENGTH,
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
  ENDPOINT_SELECTION_DEFAULT_TIMEZONE,
  ENDPOINT_SELECTION_STRATEGIES,
  ENDPOINT_SELECTION_STRATEGY_TIME_WINDOW,
  ENDPOINT_SLUG_PATTERN,
  ENDPOINT_TEXT_MAX_LENGTH,
  ENDPOINT_VARIANT_DAY_MAX,
  ENDPOINT_VARIANT_DAY_MIN,
  ENDPOINT_VARIANT_DEFAULT_WEIGHT,
  ENDPOINT_VARIANT_ID_MAX_LENGTH,
  ENDPOINT_VARIANT_ID_PATTERN,
  ENDPOINT_VARIANT_MAX,
  ENDPOINT_VARIANT_SCHEDULE_PATTERN,
  ENDPOINT_VARIANT_WEIGHT_MAX,
  ENDPOINT_VARIANT_WEIGHT_MIN,
} from '@/shared/core/constants';
import type { EndpointCondition, EndpointVariant } from '@/shared/endpoints/types';

const INVALID_PATH = 'Caminho inválido';
const FORBIDDEN_HEADER = 'Header não permitido';
const INVALID_SLUG = 'Slug inválido';
const RESERVED_SLUG = 'Slug reservado';
const VALUE_REQUIRED = 'Informe o valor';
const VALUE_UNEXPECTED = 'Este operador não aceita valor';
const EMPTY_UPDATE = 'Informe ao menos um campo';
const VALUE_FIELD = 'value';
const ZOD_CUSTOM_ISSUE = 'custom';
const FIELD_TEXT = 'text';
const FIELD_SELECTION = 'selection';
const FIELD_VARIANTS = 'variants';
const FIELD_VARIANT_ID = 'variantId';
const FIELD_FALLBACK_VARIANT_ID = 'fallbackVariantId';
const FIELD_DAYS = 'days';
const FIELD_TIMEZONE = 'timezone';
const FIELD_END = 'end';
const TIME_SEPARATOR = ':';
const MINUTES_PER_HOUR = 60;
const TIMEZONE_CHECK_LOCALE = 'en-US';
const MAPPING_TEXT_OR_VARIANTS = 'Informe text ou variants';
const MAPPING_TEXT_AND_VARIANTS = 'Use text ou variants, não ambos';
const SELECTION_REQUIRED = 'selection é obrigatório com variants';
const SELECTION_UNEXPECTED = 'selection só é permitido com variants';
const VARIANT_ID_DUPLICATED = 'ID de variante duplicado';
const VARIANT_ENABLED_REQUIRED = 'Informe ao menos uma variante ativa';
const SCHEDULE_DAYS_DUPLICATED = 'Dias duplicados';
const SCHEDULE_RANGE_INVALID = 'Horário final deve ser maior que o inicial';
const TIMEZONE_INVALID = 'Timezone inválida';
const FALLBACK_REQUIRED = 'time_window exige fallbackVariantId';
const FALLBACK_INVALID = 'fallbackVariantId inválido';
const FALLBACK_UNEXPECTED = 'fallbackVariantId só é permitido com time_window';
const TIME_WINDOW_SCHEDULE_REQUIRED = 'time_window exige ao menos uma variante com schedule';
const ENV_KEY_INVALID = 'Chave de variável inválida';
const ENV_VALUE_TOO_LONG = 'Valor da variável muito longo';
const ENV_LIMIT_EXCEEDED = 'Limite de variáveis excedido';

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

function hasMaxEnvs(value: Record<string, string>): boolean {
  const count = Object.keys(value).length;
  const hasMax = count <= ENDPOINT_ENV_MAX;
  return hasMax;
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

function hasDuplicateDays(days: readonly number[]): boolean {
  const uniqueDays = new Set(days);
  const isDuplicated = uniqueDays.size !== days.length;
  return isDuplicated;
}

function timeToMinutes(value: string): number {
  const [hoursText, minutesText] = value.split(TIME_SEPARATOR);
  const hours = Number(hoursText ?? EMPTY_STRING);
  const minutes = Number(minutesText ?? EMPTY_STRING);
  return hours * MINUTES_PER_HOUR + minutes;
}

function isValidTimezone(value: string): boolean {
  try {
    const formatter = new Intl.DateTimeFormat(TIMEZONE_CHECK_LOCALE, { timeZone: value });
    formatter.format();
    return true;
  } catch {
    return false;
  }
}

function hasSchedule(variant: EndpointVariant): boolean {
  const schedule = variant.schedule;
  const hasValue = schedule !== undefined;
  return hasValue;
}

function isEnabledVariant(variant: EndpointVariant): boolean {
  const isDisabled = variant.enabled === false;
  const isEnabled = !isDisabled;
  return isEnabled;
}

function findVariant(
  variants: readonly EndpointVariant[],
  variantId: string,
): EndpointVariant | null {
  for (const variant of variants) {
    const isMatch = variant.variantId === variantId;
    if (isMatch) {
      return variant;
    }
  }
  return null;
}

function validateScheduleRange(
  value: { readonly start: string; readonly end: string },
  ctx: z.RefinementCtx,
): void {
  const startMinutes = timeToMinutes(value.start);
  const endMinutes = timeToMinutes(value.end);
  const isInvalidRange = startMinutes >= endMinutes;
  if (isInvalidRange) {
    ctx.addIssue({
      code: ZOD_CUSTOM_ISSUE,
      path: [FIELD_END],
      message: SCHEDULE_RANGE_INVALID,
    });
  }
}

function validateMapping(
  value: z.infer<typeof endpointMappingBaseSchema>,
  ctx: z.RefinementCtx,
): void {
  const hasText = value.text !== undefined;
  const hasVariants = value.variants !== undefined;
  const hasBoth = hasText && hasVariants;
  const hasNeither = !hasText && !hasVariants;
  if (hasBoth) {
    ctx.addIssue({
      code: ZOD_CUSTOM_ISSUE,
      path: [FIELD_TEXT],
      message: MAPPING_TEXT_AND_VARIANTS,
    });
  }
  if (hasNeither) {
    ctx.addIssue({ code: ZOD_CUSTOM_ISSUE, path: [FIELD_TEXT], message: MAPPING_TEXT_OR_VARIANTS });
  }
  const hasMappingModeConflict = hasBoth || hasNeither;
  if (hasMappingModeConflict) {
    return;
  }
  const selection = value.selection;
  const hasSelection = selection !== undefined;
  if (hasText) {
    if (hasSelection) {
      ctx.addIssue({
        code: ZOD_CUSTOM_ISSUE,
        path: [FIELD_SELECTION],
        message: SELECTION_UNEXPECTED,
      });
    }
    return;
  }
  const variants = value.variants ?? [];
  const isSelectionMissing = !hasSelection;
  if (isSelectionMissing) {
    ctx.addIssue({
      code: ZOD_CUSTOM_ISSUE,
      path: [FIELD_SELECTION],
      message: SELECTION_REQUIRED,
    });
    return;
  }
  const seenIds = new Set<string>();
  for (let index = 0; ; index += 1) {
    const isIndexInRange = index < variants.length;
    const isIndexOutOfRange = !isIndexInRange;
    if (isIndexOutOfRange) {
      break;
    }
    const variant = variants[index];
    const isVariantMissing = variant === undefined;
    if (isVariantMissing) {
      continue;
    }
    const isDuplicated = seenIds.has(variant.variantId);
    if (isDuplicated) {
      ctx.addIssue({
        code: ZOD_CUSTOM_ISSUE,
        path: [FIELD_VARIANTS, index, FIELD_VARIANT_ID],
        message: VARIANT_ID_DUPLICATED,
      });
    }
    seenIds.add(variant.variantId);
  }
  const hasEnabledVariant = variants.some(isEnabledVariant);
  const isEnabledMissing = !hasEnabledVariant;
  if (isEnabledMissing) {
    ctx.addIssue({
      code: ZOD_CUSTOM_ISSUE,
      path: [FIELD_VARIANTS],
      message: VARIANT_ENABLED_REQUIRED,
    });
  }
  const isTimeWindow = selection.strategy === ENDPOINT_SELECTION_STRATEGY_TIME_WINDOW;
  const fallbackVariantId = selection.fallbackVariantId;
  const hasFallback = fallbackVariantId !== undefined;
  if (isTimeWindow) {
    const hasScheduledVariant = variants.some(hasSchedule);
    const isScheduleMissing = !hasScheduledVariant;
    if (isScheduleMissing) {
      ctx.addIssue({
        code: ZOD_CUSTOM_ISSUE,
        path: [FIELD_VARIANTS],
        message: TIME_WINDOW_SCHEDULE_REQUIRED,
      });
    }
    const isFallbackMissing = !hasFallback;
    if (isFallbackMissing) {
      ctx.addIssue({
        code: ZOD_CUSTOM_ISSUE,
        path: [FIELD_SELECTION, FIELD_FALLBACK_VARIANT_ID],
        message: FALLBACK_REQUIRED,
      });
      return;
    }
    const fallback = findVariant(variants, fallbackVariantId);
    const isFallbackValid = fallback !== null && isEnabledVariant(fallback);
    const isFallbackInvalid = !isFallbackValid;
    if (isFallbackInvalid) {
      ctx.addIssue({
        code: ZOD_CUSTOM_ISSUE,
        path: [FIELD_SELECTION, FIELD_FALLBACK_VARIANT_ID],
        message: FALLBACK_INVALID,
      });
    }
    return;
  }
  if (hasFallback) {
    ctx.addIssue({
      code: ZOD_CUSTOM_ISSUE,
      path: [FIELD_SELECTION, FIELD_FALLBACK_VARIANT_ID],
      message: FALLBACK_UNEXPECTED,
    });
  }
}

function validateVariantSchedule(
  value: { readonly days: readonly number[]; readonly start: string; readonly end: string },
  ctx: z.RefinementCtx,
): void {
  const isDuplicated = hasDuplicateDays(value.days);
  if (isDuplicated) {
    ctx.addIssue({
      code: ZOD_CUSTOM_ISSUE,
      path: [FIELD_DAYS],
      message: SCHEDULE_DAYS_DUPLICATED,
    });
  }
  validateScheduleRange(value, ctx);
}

function validateSelection(value: { readonly timezone: string }, ctx: z.RefinementCtx): void {
  const isValid = isValidTimezone(value.timezone);
  const isInvalid = !isValid;
  if (isInvalid) {
    ctx.addIssue({
      code: ZOD_CUSTOM_ISSUE,
      path: [FIELD_TIMEZONE],
      message: TIMEZONE_INVALID,
    });
  }
}

const endpointVariantScheduleSchema = z
  .object({
    days: z
      .array(z.number().int().min(ENDPOINT_VARIANT_DAY_MIN).max(ENDPOINT_VARIANT_DAY_MAX))
      .min(1)
      .max(ENDPOINT_VARIANT_DAY_MAX),
    start: z.string().regex(ENDPOINT_VARIANT_SCHEDULE_PATTERN),
    end: z.string().regex(ENDPOINT_VARIANT_SCHEDULE_PATTERN),
  })
  .strict()
  .superRefine(validateVariantSchedule);

const endpointVariantSchema = z
  .object({
    variantId: z
      .string()
      .trim()
      .min(1)
      .max(ENDPOINT_VARIANT_ID_MAX_LENGTH)
      .regex(ENDPOINT_VARIANT_ID_PATTERN),
    text: z.string().trim().min(1).max(ENDPOINT_TEXT_MAX_LENGTH),
    weight: z
      .number()
      .int()
      .min(ENDPOINT_VARIANT_WEIGHT_MIN)
      .max(ENDPOINT_VARIANT_WEIGHT_MAX)
      .optional()
      .default(ENDPOINT_VARIANT_DEFAULT_WEIGHT),
    enabled: z.boolean().optional().default(true),
    schedule: endpointVariantScheduleSchema.optional(),
  })
  .strict();

const endpointSelectionSchema = z
  .object({
    strategy: z.enum(ENDPOINT_SELECTION_STRATEGIES),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .optional()
      .default(ENDPOINT_SELECTION_DEFAULT_TIMEZONE),
    fallbackVariantId: z
      .string()
      .trim()
      .min(1)
      .max(ENDPOINT_VARIANT_ID_MAX_LENGTH)
      .regex(ENDPOINT_VARIANT_ID_PATTERN)
      .optional(),
  })
  .strict()
  .superRefine(validateSelection);

const endpointEnvsSchema = z
  .record(
    z.string().regex(ENDPOINT_ENV_KEY_PATTERN, ENV_KEY_INVALID),
    z.string().max(ENDPOINT_ENV_VALUE_MAX_LENGTH, ENV_VALUE_TOO_LONG),
  )
  .refine(hasMaxEnvs, ENV_LIMIT_EXCEEDED);

const endpointMappingBaseSchema = z
  .object({
    to: endpointPathSchema,
    text: z.string().trim().min(1).max(ENDPOINT_TEXT_MAX_LENGTH).optional(),
    variants: z.array(endpointVariantSchema).min(1).max(ENDPOINT_VARIANT_MAX).optional(),
    selection: endpointSelectionSchema.optional(),
    idempotencyKey: endpointPathSchema.optional(),
  })
  .strict();

const endpointMappingSchema = endpointMappingBaseSchema.superRefine(validateMapping);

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
    envs: endpointEnvsSchema.optional().default({}),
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
    envs: endpointEnvsSchema.optional(),
    conditions: z.array(endpointConditionSchema).max(ENDPOINT_MAX_CONDITIONS).optional(),
  })
  .strict()
  .refine(hasUpdateField, EMPTY_UPDATE);

export const endpointTestSchema = z
  .object({
    payload: z.record(z.string(), z.unknown()),
    now: z.iso.datetime().optional(),
  })
  .strict();

export type EndpointCreatePayload = z.infer<typeof endpointCreateSchema>;
export type EndpointUpdatePayload = z.infer<typeof endpointUpdateSchema>;
export type EndpointTestPayload = z.infer<typeof endpointTestSchema>;
