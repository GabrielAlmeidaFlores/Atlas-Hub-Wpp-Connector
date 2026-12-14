import {
  DELIVERY_ACK_MAX_PAGES,
  DELIVERY_ACK_TIMEOUT_BATCH_LIMIT,
  DELIVERY_ACK_TIMEOUT_SECONDS,
  ENDPOINT_WEBHOOK_EVENT_FAILED,
  MESSAGE_ERROR_DELIVERY_UNKNOWN,
  MESSAGE_ERROR_DELIVERY_UNKNOWN_MESSAGE,
  MESSAGE_STATUS_ACCEPTED,
  MESSAGE_STATUS_DELIVERY_UNKNOWN,
  MESSAGE_STATUS_SERVER_ACK,
  WHATSAPP_GROUP_JID_SUFFIX,
} from '@/shared/core/constants';
import { createLogger } from '@/shared/core/logger';
import { DynamoEndpointRepository } from '@/shared/endpoints/dynamo-repository';
import { EndpointService } from '@/shared/endpoints/service';
import { DynamoJobRepository } from '@/shared/messages/dynamo-job-repository';
import type { JobRepository } from '@/shared/messages/job-repository';
import type { MessageJob, MessageStatus } from '@/shared/messages/types';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';
import { WebhookQueue } from '@/shared/webhooks/queue';
import { WebhookService } from '@/shared/webhooks/service';

const TIMEOUT_NAME = 'deliveryTimeout';
const TIMEOUT_WEBHOOK_FAILED = 'Falha ao disparar webhook de timeout';
const MILLISECONDS_PER_SECOND = 1_000;
const PENDING_STATUSES: readonly MessageStatus[] = [MESSAGE_STATUS_ACCEPTED, MESSAGE_STATUS_SERVER_ACK];

const log = createLogger(TIMEOUT_NAME);

export interface DeliveryTimeoutDependencies {
  readonly jobs: JobRepository;
  readonly now?: () => number;
  readonly webhooks?: WebhookService;
}

export interface DeliveryTimeoutResult {
  readonly expired: number;
}

function cutoffIso(nowMs: number): string {
  return new Date(nowMs - DELIVERY_ACK_TIMEOUT_SECONDS * MILLISECONDS_PER_SECOND).toISOString();
}

async function expireStatus(
  dependencies: DeliveryTimeoutDependencies,
  status: MessageStatus,
  nowMs: number,
): Promise<number> {
  const now = dependencies.now ?? Date.now;
  const to = cutoffIso(nowMs);
  let cursor: string | undefined;
  let expired = 0;
  let page = 0;
  const hasPagesRemaining = page < DELIVERY_ACK_MAX_PAGES;
  let shouldContinue = hasPagesRemaining;
  while (shouldContinue) {
    const result = await dependencies.jobs.listByStatusUpdatedAt({
      status,
      limit: DELIVERY_ACK_TIMEOUT_BATCH_LIMIT,
      to,
      ...(cursor === undefined ? {} : { cursor }),
    });
    const expiredAt = new Date(now()).toISOString();
    const error = {
      code: MESSAGE_ERROR_DELIVERY_UNKNOWN,
      message: MESSAGE_ERROR_DELIVERY_UNKNOWN_MESSAGE,
    };
    for (const job of result.items) {
      const isGroupJob = job.to.endsWith(WHATSAPP_GROUP_JID_SUFFIX);
      if (isGroupJob) {
        const groupApplied = await dependencies.jobs.markGroupSent(job.messageId, expiredAt);
        if (groupApplied) {
          expired += 1;
        }
        continue;
      }
      const applied = await dependencies.jobs.markDeliveryUnknown(job.messageId, error, expiredAt);
      const isNotApplied = !applied;
      if (isNotApplied) {
        continue;
      }
      expired += 1;
      const updatedJob: MessageJob = {
        ...job,
        status: MESSAGE_STATUS_DELIVERY_UNKNOWN,
        errorCode: error.code,
        errorMessage: error.message,
        updatedAt: expiredAt,
      };
      try {
        await dependencies.webhooks?.dispatch(updatedJob, ENDPOINT_WEBHOOK_EVENT_FAILED);
      } catch (dispatchError) {
        const isError = dispatchError instanceof Error;
        log.warn(TIMEOUT_WEBHOOK_FAILED, {
          messageId: job.messageId,
          error: isError ? dispatchError.message : String(dispatchError),
        });
      }
    }
    const nextCursor = result.nextCursor;
    const hasNext = nextCursor !== undefined && nextCursor.length > 0;
    const shouldStop = !hasNext;
    if (shouldStop) {
      break;
    }
    cursor = nextCursor;
    page += 1;
    shouldContinue = page < DELIVERY_ACK_MAX_PAGES;
  }
  return expired;
}

export async function runDeliveryTimeout(
  dependencies: DeliveryTimeoutDependencies,
): Promise<DeliveryTimeoutResult> {
  const now = dependencies.now ?? Date.now;
  const nowMs = now();
  let expired = 0;
  for (const status of PENDING_STATUSES) {
    expired += await expireStatus(dependencies, status, nowMs);
  }
  return { expired };
}

export function createDeliveryTimeoutHandler(
  dependencies: DeliveryTimeoutDependencies,
): () => Promise<DeliveryTimeoutResult> {
  return async (): Promise<DeliveryTimeoutResult> => runDeliveryTimeout(dependencies);
}

const stateRepository = new DynamoStateRepository();
const endpointService = new EndpointService(new DynamoEndpointRepository(), stateRepository);
const webhookService = new WebhookService(endpointService, WebhookQueue.create());

export const handler = createDeliveryTimeoutHandler({
  jobs: new DynamoJobRepository(),
  webhooks: webhookService,
});
