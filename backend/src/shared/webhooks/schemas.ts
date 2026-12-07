import { z } from 'zod';
import { ENDPOINT_WEBHOOK_EVENTS } from '@/shared/core/constants';

export const webhookQueueMessageSchema = z
  .object({
    deliveryId: z.string().min(1),
    endpointId: z.string().min(1),
    webhookId: z.string().min(1),
    event: z.enum(ENDPOINT_WEBHOOK_EVENTS),
    payload: z.record(z.string(), z.unknown()),
  })
  .strict();
