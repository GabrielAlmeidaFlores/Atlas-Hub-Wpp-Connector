import { z } from 'zod';
import {
  IDEMPOTENCY_KEY_MAX_LENGTH,
  IDEMPOTENCY_KEY_MIN_LENGTH,
  MESSAGE_ID_MIN_LENGTH,
  MESSAGE_INITIAL_ATTEMPTS,
  MESSAGE_STATUSES,
  MESSAGE_TEXT_MAX_LENGTH,
  MESSAGE_TEXT_MIN_LENGTH,
  VALIDATION_MESSAGE_IDEMPOTENCY_KEY,
  VALIDATION_MESSAGE_MESSAGE_ID,
  VALIDATION_MESSAGE_TEXT,
  VALIDATION_MESSAGE_TO,
} from '@/shared/core/constants';

const E164_PATTERN = /^\+[1-9]\d{7,14}$/;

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
