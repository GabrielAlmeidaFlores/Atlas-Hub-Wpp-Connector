import { isIP } from 'node:net';
import { z } from 'zod';
import {
  EMPTY_STRING,
  ENDPOINT_ENV_KEY_PATTERN,
  ENDPOINT_ENV_MAX,
  ENDPOINT_ENV_MAX_DEPTH,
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
  ENDPOINT_MAX_WEBHOOKS,
  ENDPOINT_WEBHOOK_EVENTS,
  ENDPOINT_WEBHOOK_FIELD_EVENTS,
  ENDPOINT_WEBHOOK_FIELD_URL,
  ENDPOINT_WEBHOOK_SECRET_MAX_LENGTH,
  ENDPOINT_WEBHOOK_SECRET_MIN_LENGTH,
  ENDPOINT_WEBHOOK_URL_MAX_LENGTH,
} from '@/shared/core/constants';
import { IS_LOCAL } from '@/shared/core/env';
import type {
  EndpointCondition,
  EndpointEnvValue,
  EndpointVariant,
} from '@/shared/endpoints/types';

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
const ENV_VALUE_INVALID = 'Valor de variável inválido';
const WEBHOOK_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const WEBHOOK_ID_INVALID = 'ID de webhook inválido';
const WEBHOOK_URL_INVALID = 'URL de webhook inválida';
const WEBHOOK_SECRET_INVALID = 'Secret de webhook inválido';
const WEBHOOK_EVENTS_INVALID = 'Eventos de webhook inválidos';
const WEBHOOK_DUPLICATED = 'Webhook duplicado';
const WEBHOOK_LIMIT_EXCEEDED = 'Limite de webhooks excedido';
const LOCAL_WEBHOOK_HOSTS = ['localhost', '127.0.0.1', '::1'];
const IPV6_LOOPBACK = '::1';
const IPV6_UNSPECIFIED = '::';
const IPV6_LINK_LOCAL_PREFIX = 'fe80:';
const IPV6_UNIQUE_LOCAL_PREFIXES = ['fc', 'fd'];
const IPV6_MAPPED_PREFIX = '::ffff:';
const IP_VERSION_IPV4 = 4;
const PRIVATE_IP_PREFIXES = [
  '0.',
  '10.',
  '127.',
  '192.168.',
  '169.254.',
  '172.16.',
  '172.17.',
  '172.18.',
  '172.19.',
  '172.20.',
  '172.21.',
  '172.22.',
  '172.23.',
  '172.24.',
  '172.25.',
  '172.26.',
  '172.27.',
  '172.28.',
  '172.29.',
  '172.30.',
  '172.31.',
];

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

function hasMaxEnvs(value: Record<string, unknown>): boolean {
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

function isJsonEnvValue(value: unknown, depth: number): boolean {
  const isNull = value === null;
  if (isNull) return true;
  const type = typeof value;
  const isString = type === 'string';
  if (isString) return true;
  const isBoolean = type === 'boolean';
  if (isBoolean) return true;
  const isNumber = type === 'number';
  if (isNumber) return Number.isFinite(value);
  const isArray = Array.isArray(value);
  const isObject = type === 'object';
  const isContainer = isArray || isObject;
  const isNotContainer = !isContainer;
  if (isNotContainer) return false;
  const isAtMaxDepth = depth >= ENDPOINT_ENV_MAX_DEPTH;
  if (isAtMaxDepth) return false;
  if (isArray) {
    for (const item of value) {
      const isValid = isJsonEnvValue(item, depth + 1);
      const isInvalid = !isValid;
      if (isInvalid) return false;
    }
    return true;
  }
  const record = value as Record<string, unknown>;
  for (const item of Object.values(record)) {
    const isValid = isJsonEnvValue(item, depth + 1);
    const isInvalid = !isValid;
    if (isInvalid) return false;
  }
  return true;
}

function validateEnvs(value: Record<string, unknown>, ctx: z.RefinementCtx): void {
  for (const [key, envValue] of Object.entries(value)) {
    const isValid = isJsonEnvValue(envValue, 1);
    const isInvalid = !isValid;
    if (isInvalid) {
      ctx.addIssue({ code: ZOD_CUSTOM_ISSUE, path: [key], message: ENV_VALUE_INVALID });
      continue;
    }
    const serialized = JSON.stringify(envValue);
    const isTooLong = serialized.length > ENDPOINT_ENV_VALUE_MAX_LENGTH;
    if (isTooLong) {
      ctx.addIssue({ code: ZOD_CUSTOM_ISSUE, path: [key], message: ENV_VALUE_TOO_LONG });
    }
  }
}

function toEndpointEnvs(value: Record<string, unknown>): Record<string, EndpointEnvValue> {
  return value as Record<string, EndpointEnvValue>;
}

function normalizeWebhookHostname(hostname: string): string {
  const normalized = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return normalized;
}

function isPrivateIpv6(hostname: string): boolean {
  const isIpv6 = hostname.includes(':');
  const isNotIpv6 = !isIpv6;
  if (isNotIpv6) return false;
  const isLoopback = hostname === IPV6_LOOPBACK;
  const isUnspecified = hostname === IPV6_UNSPECIFIED;
  const isLinkLocal = hostname.startsWith(IPV6_LINK_LOCAL_PREFIX);
  const matchesUniqueLocal = (prefix: string): boolean => hostname.startsWith(prefix);
  const isUniqueLocal = IPV6_UNIQUE_LOCAL_PREFIXES.some(matchesUniqueLocal);
  const isMapped = hostname.startsWith(IPV6_MAPPED_PREFIX);
  const isPrivate = isLoopback || isUnspecified || isLinkLocal || isUniqueLocal || isMapped;
  return isPrivate;
}

function isPrivateWebhookHost(hostname: string): boolean {
  const normalized = normalizeWebhookHostname(hostname);
  const isLocalHost = LOCAL_WEBHOOK_HOSTS.includes(normalized);
  if (isLocalHost) return true;
  const matchesPrefix = (prefix: string): boolean => normalized.startsWith(prefix);
  const ipVersion = isIP(normalized);
  const isIpv4 = ipVersion === IP_VERSION_IPV4;
  const isPrivateV4 = isIpv4 && PRIVATE_IP_PREFIXES.some(matchesPrefix);
  const isPrivateV6 = isPrivateIpv6(normalized);
  const isPrivate = isPrivateV4 || isPrivateV6;
  return isPrivate;
}

function isAllowedWebhookUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const isHttps = url.protocol === 'https:';
    const isLocalHttp =
      IS_LOCAL && url.protocol === 'http:' && LOCAL_WEBHOOK_HOSTS.includes(url.hostname);
    const isAllowedProtocol = isHttps || isLocalHttp;
    const isPrivate = isPrivateWebhookHost(url.hostname);
    const isPrivateAllowed = IS_LOCAL || !isPrivate;
    const isAllowed = isAllowedProtocol && isPrivateAllowed;
    return isAllowed;
  } catch {
    return false;
  }
}

function hasUniqueWebhookIds(value: readonly { readonly webhookId: string }[]): boolean {
  const toId = (item: { readonly webhookId: string }): string => item.webhookId;
  const ids = value.map(toId);
  const isUnique = new Set(ids).size === ids.length;
  return isUnique;
}

function hasUniqueWebhookUrls(value: readonly { readonly url: string }[]): boolean {
  const toUrl = (item: { readonly url: string }): string => item.url;
  const urls = value.map(toUrl);
  const isUnique = new Set(urls).size === urls.length;
  return isUnique;
}

function hasUniqueEvents(value: readonly string[]): boolean {
  const isUnique = new Set(value).size === value.length;
  return isUnique;
}

function validateWebhooks(
  value: readonly {
    readonly webhookId: string;
    readonly url: string;
    readonly events: readonly string[];
  }[],
  ctx: z.RefinementCtx,
): void {
  const isOverLimit = value.length > ENDPOINT_MAX_WEBHOOKS;
  if (isOverLimit) {
    ctx.addIssue({ code: ZOD_CUSTOM_ISSUE, path: [], message: WEBHOOK_LIMIT_EXCEEDED });
  }
  const hasUniqueIds = hasUniqueWebhookIds(value);
  const hasDuplicatedId = !hasUniqueIds;
  const hasUniqueUrls = hasUniqueWebhookUrls(value);
  const hasDuplicatedUrl = !hasUniqueUrls;
  const isDuplicated = hasDuplicatedId || hasDuplicatedUrl;
  if (isDuplicated) {
    ctx.addIssue({ code: ZOD_CUSTOM_ISSUE, path: [], message: WEBHOOK_DUPLICATED });
  }
  for (const [index, webhook] of value.entries()) {
    const isUrlAllowed = isAllowedWebhookUrl(webhook.url);
    const isUrlInvalid = !isUrlAllowed;
    if (isUrlInvalid) {
      ctx.addIssue({
        code: ZOD_CUSTOM_ISSUE,
        path: [index, ENDPOINT_WEBHOOK_FIELD_URL],
        message: WEBHOOK_URL_INVALID,
      });
    }
    const hasUniqueEventList = hasUniqueEvents(webhook.events);
    const isEmptyEventList = webhook.events.length === 0;
    const isEventListInvalid = !hasUniqueEventList || isEmptyEventList;
    if (isEventListInvalid) {
      ctx.addIssue({
        code: ZOD_CUSTOM_ISSUE,
        path: [index, ENDPOINT_WEBHOOK_FIELD_EVENTS],
        message: WEBHOOK_EVENTS_INVALID,
      });
    }
  }
}

function validateWebhook(
  value: {
    readonly url: string;
    readonly events: readonly string[];
  },
  ctx: z.RefinementCtx,
): void {
  const isUrlAllowed = isAllowedWebhookUrl(value.url);
  const isUrlInvalid = !isUrlAllowed;
  if (isUrlInvalid) {
    ctx.addIssue({
      code: ZOD_CUSTOM_ISSUE,
      path: [ENDPOINT_WEBHOOK_FIELD_URL],
      message: WEBHOOK_URL_INVALID,
    });
  }
  const hasUniqueEventList = hasUniqueEvents(value.events);
  const isEventListInvalid = !hasUniqueEventList;
  if (isEventListInvalid) {
    ctx.addIssue({
      code: ZOD_CUSTOM_ISSUE,
      path: [ENDPOINT_WEBHOOK_FIELD_EVENTS],
      message: WEBHOOK_EVENTS_INVALID,
    });
  }
}

const endpointWebhookSchema = z
  .object({
    webhookId: z.string().regex(WEBHOOK_ID_PATTERN, WEBHOOK_ID_INVALID),
    url: z.string().trim().min(1).max(ENDPOINT_WEBHOOK_URL_MAX_LENGTH),
    secret: z
      .string()
      .min(ENDPOINT_WEBHOOK_SECRET_MIN_LENGTH, WEBHOOK_SECRET_INVALID)
      .max(ENDPOINT_WEBHOOK_SECRET_MAX_LENGTH, WEBHOOK_SECRET_INVALID)
      .optional(),
    enabled: z.boolean().optional(),
    events: z.array(z.enum(ENDPOINT_WEBHOOK_EVENTS)).min(1).max(ENDPOINT_WEBHOOK_EVENTS.length),
    includeText: z.boolean().optional(),
    includeRecipient: z.boolean().optional(),
  })
  .strict()
  .superRefine(validateWebhook);

const endpointWebhooksSchema = z
  .array(endpointWebhookSchema)
  .max(ENDPOINT_MAX_WEBHOOKS)
  .superRefine(validateWebhooks);

const endpointEnvsSchema = z
  .record(z.string().regex(ENDPOINT_ENV_KEY_PATTERN, ENV_KEY_INVALID), z.unknown())
  .refine(hasMaxEnvs, ENV_LIMIT_EXCEEDED)
  .superRefine(validateEnvs)
  .transform(toEndpointEnvs);

const endpointMappingBaseSchema = z
  .object({
    to: endpointPathSchema,
    leadName: endpointPathSchema.optional(),
    text: z.string().trim().min(1).max(ENDPOINT_TEXT_MAX_LENGTH).optional(),
    variants: z.array(endpointVariantSchema).min(1).max(ENDPOINT_VARIANT_MAX).optional(),
    selection: endpointSelectionSchema.optional(),
    idempotencyKey: endpointPathSchema.optional(),
    metadataPath: endpointPathSchema.optional(),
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
    webhooks: endpointWebhooksSchema.optional().default([]),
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
    webhooks: endpointWebhooksSchema.optional(),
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
