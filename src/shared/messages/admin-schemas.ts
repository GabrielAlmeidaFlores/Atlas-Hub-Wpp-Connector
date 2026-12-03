import { z } from 'zod';
import {
  ERROR_CODE_MAX_LENGTH,
  ERROR_MESSAGE_MAX_LENGTH,
  JOB_RESOLUTIONS,
  PROVIDER_MESSAGE_ID_MAX_LENGTH,
} from '@/shared/core/constants';

export const resolveJobSchema = z
  .object({
    resolution: z.enum(JOB_RESOLUTIONS),
    providerMessageId: z.string().trim().min(1).max(PROVIDER_MESSAGE_ID_MAX_LENGTH).optional(),
    errorCode: z.string().trim().min(1).max(ERROR_CODE_MAX_LENGTH).optional(),
    errorMessage: z.string().trim().min(1).max(ERROR_MESSAGE_MAX_LENGTH).optional(),
  })
  .strict();

export type ResolveJobPayload = z.infer<typeof resolveJobSchema>;
