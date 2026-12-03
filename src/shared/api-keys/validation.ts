import { z } from 'zod';
import {
  API_KEY_DEFAULT_EXPIRATION_DAYS,
  API_KEY_EXPIRATION_MAX_DAYS,
  API_KEY_EXPIRATION_MIN_DAYS,
  API_KEY_NAME_MAX_LENGTH,
  API_KEY_NAME_MIN_LENGTH,
  API_KEY_PERMISSIONS,
  VALIDATION_MESSAGE_API_KEY_EXPIRATION,
  VALIDATION_MESSAGE_API_KEY_NAME,
  VALIDATION_MESSAGE_API_KEY_PERMISSION,
} from '@/shared/core/constants';

export const apiKeyCreateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(API_KEY_NAME_MIN_LENGTH, VALIDATION_MESSAGE_API_KEY_NAME)
      .max(API_KEY_NAME_MAX_LENGTH, VALIDATION_MESSAGE_API_KEY_NAME),
    permission: z.enum(API_KEY_PERMISSIONS, {
      error: VALIDATION_MESSAGE_API_KEY_PERMISSION,
    }),
    expiresInDays: z
      .number()
      .int(VALIDATION_MESSAGE_API_KEY_EXPIRATION)
      .min(API_KEY_EXPIRATION_MIN_DAYS, VALIDATION_MESSAGE_API_KEY_EXPIRATION)
      .max(API_KEY_EXPIRATION_MAX_DAYS, VALIDATION_MESSAGE_API_KEY_EXPIRATION)
      .nullable()
      .default(API_KEY_DEFAULT_EXPIRATION_DAYS),
  })
  .strict();

export type ApiKeyCreatePayload = z.infer<typeof apiKeyCreateSchema>;
