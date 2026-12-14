import { z } from 'zod';
import {
  IDEMPOTENCY_KEY_MAX_LENGTH,
  IDEMPOTENCY_KEY_MIN_LENGTH,
  METADATA_FORBIDDEN_KEYS,
  METADATA_MAX_BYTES,
  METADATA_MAX_DEPTH,
  MESSAGE_ID_MIN_LENGTH,
  MESSAGE_INITIAL_ATTEMPTS,
  MESSAGE_STATUSES,
  MESSAGE_TEXT_MAX_LENGTH,
  MESSAGE_TEXT_MIN_LENGTH,
  TYPEOF_BOOLEAN,
  TYPEOF_NUMBER,
  TYPEOF_STRING,
  VALIDATION_MESSAGE_IDEMPOTENCY_KEY,
  VALIDATION_MESSAGE_MESSAGE_ID,
  VALIDATION_MESSAGE_METADATA,
  VALIDATION_MESSAGE_TEXT,
  VALIDATION_MESSAGE_TO,
} from '@/shared/core/constants';

const E164_PATTERN = /^\+[1-9]\d{7,14}$/;
const ZOD_CUSTOM_ISSUE = 'custom';
const FORBIDDEN_KEY_SET = new Set<string>(METADATA_FORBIDDEN_KEYS);
const TYPEOF_OBJECT = 'object';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  const isObject = typeof value === TYPEOF_OBJECT;
  const isNotNull = value !== null;
  const isArray = Array.isArray(value);
  const isNotArray = !isArray;
  const isValid = isObject && isNotNull && isNotArray;
  return isValid;
}

function isPrimitiveMetadataValue(value: unknown): boolean {
  const isNull = value === null;
  if (isNull) return true;
  const isString = typeof value === TYPEOF_STRING;
  const isBoolean = typeof value === TYPEOF_BOOLEAN;
  const isNumber = typeof value === TYPEOF_NUMBER;
  const isFiniteNumber = isNumber && Number.isFinite(value);
  const isPrimitive = isString || isBoolean || isFiniteNumber;
  return isPrimitive;
}

function hasValidMetadataShape(value: unknown, depth: number): boolean {
  const isPrimitive = isPrimitiveMetadataValue(value);
  if (isPrimitive) return true;
  const isMaxDepth = depth >= METADATA_MAX_DEPTH;
  if (isMaxDepth) return false;
  const isArray = Array.isArray(value);
  if (isArray) {
    let isValid = true;
    for (const item of value) {
      const isItemValid = hasValidMetadataShape(item, depth + 1);
      const isItemInvalid = !isItemValid;
      if (isItemInvalid) {
        isValid = false;
        break;
      }
    }
    return isValid;
  }
  const isObject = isPlainObject(value);
  const isNotObject = !isObject;
  if (isNotObject) return false;
  let isValid = true;
  for (const [key, entry] of Object.entries(value)) {
    const normalizedKey = key.trim().toLowerCase();
    const isForbidden = FORBIDDEN_KEY_SET.has(normalizedKey);
    if (isForbidden) {
      isValid = false;
      break;
    }
    const isValidEntry = hasValidMetadataShape(entry, depth + 1);
    const isInvalidEntry = !isValidEntry;
    if (isInvalidEntry) {
      isValid = false;
      break;
    }
  }
  return isValid;
}

function validateMetadata(value: Record<string, unknown>, ctx: z.RefinementCtx): void {
  const depthOk = hasValidMetadataShape(value, 0);
  const bytes = Buffer.byteLength(JSON.stringify(value), 'utf8');
  const sizeOk = bytes <= METADATA_MAX_BYTES;
  const isValid = depthOk && sizeOk;
  const isInvalid = !isValid;
  if (isInvalid) {
    ctx.addIssue({
      code: ZOD_CUSTOM_ISSUE,
      path: [],
      message: VALIDATION_MESSAGE_METADATA,
    });
  }
}

export const metadataSchema = z.record(z.string(), z.unknown()).superRefine(validateMetadata);

export const sendMessageSchema = z
  .object({
    to: z.string().trim().regex(E164_PATTERN, VALIDATION_MESSAGE_TO),
    text: z
      .string()
      .trim()
      .min(MESSAGE_TEXT_MIN_LENGTH, VALIDATION_MESSAGE_TEXT)
      .max(MESSAGE_TEXT_MAX_LENGTH, VALIDATION_MESSAGE_TEXT),
    idempotencyKey: z
      .string()
      .trim()
      .min(IDEMPOTENCY_KEY_MIN_LENGTH, VALIDATION_MESSAGE_IDEMPOTENCY_KEY)
      .max(IDEMPOTENCY_KEY_MAX_LENGTH, VALIDATION_MESSAGE_IDEMPOTENCY_KEY)
      .optional(),
    metadata: metadataSchema.optional(),
  })
  .strict();

export const queuePayloadSchema = z
  .object({
    messageId: z.string().min(MESSAGE_ID_MIN_LENGTH, VALIDATION_MESSAGE_MESSAGE_ID),
  })
  .strict();

export const messageJobSchema = z
  .object({
    messageId: z.string().min(MESSAGE_ID_MIN_LENGTH, VALIDATION_MESSAGE_MESSAGE_ID),
    status: z.enum(MESSAGE_STATUSES),
    to: z.string().min(MESSAGE_ID_MIN_LENGTH, VALIDATION_MESSAGE_TO),
    apiKeyId: z.string().min(MESSAGE_ID_MIN_LENGTH, VALIDATION_MESSAGE_MESSAGE_ID),
    text: z.string().optional(),
    textPreview: z.string().optional(),
    idempotencyKey: z.string().optional(),
    endpointId: z.string().optional(),
    variantId: z.string().optional(),
    strategy: z.string().optional(),
    origin: z.enum(['endpoint', 'webhook']).optional(),
    requestId: z.string().optional(),
    requestReceivedAt: z.string().optional(),
    requestPayloadBytes: z.number().int().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    attempts: z.number().int().min(MESSAGE_INITIAL_ATTEMPTS),
    createdAt: z.string(),
    updatedAt: z.string(),
    providerMessageId: z.string().optional(),
    errorCode: z.string().optional(),
    errorMessage: z.string().optional(),
    sendStartedAt: z.string().optional(),
    acceptedAt: z.string().optional(),
    serverAckAt: z.string().optional(),
    deliveredAt: z.string().optional(),
    readAt: z.string().optional(),
    lastAckAt: z.string().optional(),
    ttl: z.number().int().optional(),
  })
  .loose();

export type SendMessagePayloadInput = z.infer<typeof sendMessageSchema>;
export type QueuePayloadInput = z.infer<typeof queuePayloadSchema>;
export type MessageJobRecord = z.infer<typeof messageJobSchema>;
