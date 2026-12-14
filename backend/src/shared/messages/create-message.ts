import { ulid } from 'ulid';
import {
  MESSAGE_INITIAL_ATTEMPTS,
  MESSAGE_STATUS_QUEUED,
  MESSAGE_TTL_SECONDS,
  MILLISECONDS_PER_SECOND,
} from '@/shared/core/constants';
import type { JobRepository } from '@/shared/messages/job-repository';
import type { CreateQueuedJobInput, MessageJob } from '@/shared/messages/types';
import type { OutboundQueue } from '@/shared/queue/outbound-queue';

const QUEUE_PUBLISH_FAILED_CODE = 'QUEUE_PUBLISH_FAILED';
const QUEUE_PUBLISH_FAILED_MESSAGE = 'Falha ao publicar na fila';

export interface EnqueueMessageInput {
  readonly jobs: JobRepository;
  readonly queue: Pick<OutboundQueue, 'publish'>;
  readonly apiKeyId: string;
  readonly to: string;
  readonly leadName?: string | undefined;
  readonly text: string;
  readonly idempotencyKey?: string | undefined;
  readonly endpointId?: string | undefined;
  readonly variantId?: string | undefined;
  readonly strategy?: string | undefined;
  readonly origin?: string | undefined;
  readonly requestId?: string | undefined;
  readonly requestReceivedAt?: string | undefined;
  readonly requestPayloadBytes?: number | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
  readonly now?: number;
}

export interface EnqueuedMessage {
  readonly job: MessageJob;
  readonly duplicate: boolean;
}

export class MessageQueueError extends Error {
  constructor(message = QUEUE_PUBLISH_FAILED_MESSAGE) {
    super(message);
    this.name = 'MessageQueueError';
  }
}

export async function enqueueMessage(input: EnqueueMessageInput): Promise<EnqueuedMessage> {
  const now = input.now ?? Date.now();
  const messageId = ulid(now);
  const createdAt = new Date(now).toISOString();
  const ttl = Math.floor(now / MILLISECONDS_PER_SECOND) + MESSAGE_TTL_SECONDS;
  const idempotencyKey = input.idempotencyKey;
  const hasIdempotencyKey = idempotencyKey !== undefined;
  const leadName = input.leadName;
  const hasLeadName = leadName !== undefined;
  const endpointId = input.endpointId;
  const hasEndpointId = endpointId !== undefined;
  const variantId = input.variantId;
  const hasVariantId = variantId !== undefined;
  const strategy = input.strategy;
  const hasStrategy = strategy !== undefined;
  const origin = input.origin;
  const hasOrigin = origin !== undefined;
  const requestId = input.requestId;
  const hasRequestId = requestId !== undefined;
  const requestReceivedAt = input.requestReceivedAt;
  const hasRequestReceivedAt = requestReceivedAt !== undefined;
  const requestPayloadBytes = input.requestPayloadBytes;
  const hasRequestPayloadBytes = requestPayloadBytes !== undefined;
  const metadata = input.metadata;
  const hasMetadata = metadata !== undefined;
  const jobInput: CreateQueuedJobInput = {
    messageId,
    apiKeyId: input.apiKeyId,
    to: input.to,
    ...(hasLeadName ? { leadName } : {}),
    text: input.text,
    createdAt,
    ttl,
    ...(hasIdempotencyKey ? { idempotencyKey } : {}),
    ...(hasEndpointId ? { endpointId } : {}),
    ...(hasVariantId ? { variantId } : {}),
    ...(hasStrategy ? { strategy } : {}),
    ...(hasOrigin ? { origin } : {}),
    ...(hasRequestId ? { requestId } : {}),
    ...(hasRequestReceivedAt ? { requestReceivedAt } : {}),
    ...(hasRequestPayloadBytes ? { requestPayloadBytes } : {}),
    ...(hasMetadata ? { metadata } : {}),
  };
  const job = await input.jobs.createQueued(jobInput);
  const isDuplicate = job.messageId !== messageId;
  if (isDuplicate) {
    return { job, duplicate: true };
  }
  const isPublishRequired =
    job.status === MESSAGE_STATUS_QUEUED && job.attempts === MESSAGE_INITIAL_ATTEMPTS;
  const isPublishNotRequired = !isPublishRequired;
  if (isPublishNotRequired) {
    return { job, duplicate: false };
  }
  try {
    await input.queue.publish(job.messageId, job.attempts);
    return { job, duplicate: false };
  } catch (error) {
    await input.jobs.markFailed(
      job.messageId,
      { code: QUEUE_PUBLISH_FAILED_CODE, message: QUEUE_PUBLISH_FAILED_MESSAGE },
      new Date(now).toISOString(),
    );
    if (hasIdempotencyKey) {
      await input.jobs.deleteIdempotency(input.apiKeyId, idempotencyKey);
    }
    const isQueueError = error instanceof MessageQueueError;
    if (isQueueError) throw error;
    throw new MessageQueueError();
  }
}
