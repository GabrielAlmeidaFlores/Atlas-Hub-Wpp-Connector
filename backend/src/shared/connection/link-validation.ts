import { z } from 'zod';
import {
  CONNECT_LINK_DEFAULT_EXPIRATION_HOURS,
  CONNECT_LINK_ID_PATTERN,
  CONNECT_LINK_MAX_EXPIRATION_HOURS,
  CONNECT_LINK_MIN_EXPIRATION_HOURS,
} from '@/shared/core/constants';

export const connectLinkCreateSchema = z
  .object({
    expiresInHours: z
      .number()
      .int()
      .min(CONNECT_LINK_MIN_EXPIRATION_HOURS)
      .max(CONNECT_LINK_MAX_EXPIRATION_HOURS)
      .default(CONNECT_LINK_DEFAULT_EXPIRATION_HOURS),
  })
  .strict();

export const connectLinkIdSchema = z.string().regex(CONNECT_LINK_ID_PATTERN);

export type ConnectLinkCreateInput = z.infer<typeof connectLinkCreateSchema>;
