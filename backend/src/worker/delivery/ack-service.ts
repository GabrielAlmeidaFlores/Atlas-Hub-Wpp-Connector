import { createLogger } from '@/shared/core/logger';
import { sleep } from '@/shared/core/sleep';
import {
  ACK_LOOKUP_MAX_ATTEMPTS,
  ACK_LOOKUP_RETRY_DELAY_MS,
  ENDPOINT_WEBHOOK_EVENT_DELIVERED,
  ENDPOINT_WEBHOOK_EVENT_FAILED,
  ENDPOINT_WEBHOOK_EVENT_READ,
  MESSAGE_ERROR_DELIVERY_FAILED,
  MESSAGE_ERROR_DELIVERY_FAILED_MESSAGE,
  MESSAGE_STATUS_ACCEPTED,
  MESSAGE_STATUS_DELIVERED,
  MESSAGE_STATUS_FAILED,
  MESSAGE_STATUS_INVALID_RECIPIENT,
  MESSAGE_STATUS_READ,
  MESSAGE_STATUS_SERVER_ACK,
  WHATSAPP_GROUP_JID_SUFFIX,
} from '@/shared/core/constants';
import type { JobRepository } from '@/shared/messages/job-repository';
import type { MessageJob, MessageStatus } from '@/shared/messages/types';
import {
  WHATSAPP_ACK_DELIVERY,
  WHATSAPP_ACK_ERROR,
  WHATSAPP_ACK_PENDING,
  WHATSAPP_ACK_PLAYED,
  WHATSAPP_ACK_READ,
  WHATSAPP_ACK_SERVER,
  type WhatsAppAckStatus,
  type WhatsAppMessageUpdate,
} from '@/providers/whatsapp/types';
import type { EndpointWebhookEvent } from '@/shared/endpoints/types';
import type { WebhookService } from '@/shared/webhooks/service';
import { clearPendingSend, resolvePendingSend } from '@/worker/delivery/pending-sends';

const ACK_NAME = 'deliveryAck';
const ACK_WEBHOOK_FAILED = 'Falha ao disparar webhook de ACK';
const DEFAULT_LOOKUP_RETRY_DELAYS: readonly number[] = new Array<number>(
  ACK_LOOKUP_MAX_ATTEMPTS,
).fill(ACK_LOOKUP_RETRY_DELAY_MS);

const log = createLogger(ACK_NAME);
const ACK_CHAINS = new Map<string, Promise<void>>();
const RESOLVED_ACK_CHAIN: Promise<void> = Promise.resolve();

function ignoreAckResult(): void {
  return;
}

const STATUS_RANK: Readonly<Record<MessageStatus, number>> = {
  QUEUED: 0,
  PROCESSING: 0,
  SENDING: 0,
  RETRYING: 0,
  UNKNOWN: 0,
  ACCEPTED: 1,
  SENT: 1,
  SERVER_ACK: 2,
  DELIVERY_UNKNOWN: 3,
  DELIVERED: 4,
  READ: 5,
  FAILED: 6,
  INVALID_RECIPIENT: 6,
};

export interface DeliveryAckDependencies {
  readonly jobs: JobRepository;
  readonly webhooks?: WebhookService;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly lookupRetryDelaysMs?: readonly number[];
}

interface AckTarget {
  readonly status: MessageStatus;
  readonly event: EndpointWebhookEvent | null;
  readonly errorCode?: string;
  readonly errorMessage?: string;
}

function resolveTarget(status: WhatsAppAckStatus | undefined): AckTarget | null {
  switch (status) {
    case WHATSAPP_ACK_PENDING:
      return { status: MESSAGE_STATUS_ACCEPTED, event: null };
    case WHATSAPP_ACK_SERVER:
      return { status: MESSAGE_STATUS_SERVER_ACK, event: null };
    case WHATSAPP_ACK_DELIVERY:
      return { status: MESSAGE_STATUS_DELIVERED, event: ENDPOINT_WEBHOOK_EVENT_DELIVERED };
    case WHATSAPP_ACK_READ:
    case WHATSAPP_ACK_PLAYED:
      return { status: MESSAGE_STATUS_READ, event: ENDPOINT_WEBHOOK_EVENT_READ };
    case WHATSAPP_ACK_ERROR:
      return {
        status: MESSAGE_STATUS_FAILED,
        event: ENDPOINT_WEBHOOK_EVENT_FAILED,
        errorCode: MESSAGE_ERROR_DELIVERY_FAILED,
        errorMessage: MESSAGE_ERROR_DELIVERY_FAILED_MESSAGE,
      };
    case undefined:
      return null;
    default:
      return null;
  }
}

function isFinalFailure(status: MessageStatus): boolean {
  const isFailed = status === MESSAGE_STATUS_FAILED;
  const isInvalid = status === MESSAGE_STATUS_INVALID_RECIPIENT;
  const isFinal = isFailed || isInvalid;
  return isFinal;
}

async function findJobByProviderMessageId(
  dependencies: DeliveryAckDependencies,
  providerMessageId: string,
  nowMs: number,
): Promise<MessageJob | null> {
  const retryDelays = dependencies.lookupRetryDelaysMs ?? DEFAULT_LOOKUP_RETRY_DELAYS;
  const sleepFn = dependencies.sleep ?? sleep;
  const initialJob = await dependencies.jobs.findByProviderMessageId(providerMessageId);
  const hasInitialJob = initialJob !== null;
  if (hasInitialJob) {
    return initialJob;
  }
  const pendingMessageId = resolvePendingSend(providerMessageId, nowMs);
  const hasPendingMessageId = pendingMessageId !== undefined;
  const isUnknownMessage = !hasPendingMessageId;
  if (isUnknownMessage) {
    return null;
  }
  let job: MessageJob | null = null;
  let attempt = 0;
  let shouldRetry = true;
  while (shouldRetry) {
    const hasRetryAttempts = attempt < retryDelays.length;
    const isOutOfRetries = !hasRetryAttempts;
    if (isOutOfRetries) {
      break;
    }
    const delay = retryDelays[attempt] ?? 0;
    await sleepFn(delay);
    job = await dependencies.jobs.findByProviderMessageId(providerMessageId);
    const isJobMissing = job === null;
    if (isJobMissing) {
      const pendingJob = await dependencies.jobs.findById(pendingMessageId);
      const isPendingJobAccepted =
        pendingJob !== null && pendingJob.providerMessageId === providerMessageId;
      job = isPendingJobAccepted ? pendingJob : null;
    }
    attempt += 1;
    shouldRetry = job === null;
  }
  return job;
}

export async function applyMessageAck(
  dependencies: DeliveryAckDependencies,
  update: WhatsAppMessageUpdate,
): Promise<void> {
  const providerMessageId = update.key.id;
  const hasProviderMessageId = providerMessageId !== undefined && providerMessageId.length > 0;
  const isProviderMessageIdMissing = !hasProviderMessageId;
  if (isProviderMessageIdMissing) {
    await applyMessageAckInternal(dependencies, update);
    return;
  }
  const previous = ACK_CHAINS.get(providerMessageId) ?? RESOLVED_ACK_CHAIN;
  const task = async (): Promise<void> => {
    await previous;
    await applyMessageAckInternal(dependencies, update);
  };
  const run = task();
  const tail = run.then(ignoreAckResult, ignoreAckResult);
  ACK_CHAINS.set(providerMessageId, tail);
  try {
    await run;
  } finally {
    const current = ACK_CHAINS.get(providerMessageId);
    const isCurrent = current === tail;
    if (isCurrent) {
      ACK_CHAINS.delete(providerMessageId);
    }
  }
}

async function applyMessageAckInternal(
  dependencies: DeliveryAckDependencies,
  update: WhatsAppMessageUpdate,
): Promise<void> {
  const providerMessageId = update.key.id;
  const hasProviderMessageId = providerMessageId !== undefined && providerMessageId.length > 0;
  const isProviderMessageIdMissing = !hasProviderMessageId;
  if (isProviderMessageIdMissing) {
    return;
  }
  const target = resolveTarget(update.status);
  const isTargetMissing = target === null;
  if (isTargetMissing) {
    return;
  }
  const now = dependencies.now ?? Date.now;
  const nowMs = now();
  const job = await findJobByProviderMessageId(dependencies, providerMessageId, nowMs);
  const isJobMissing = job === null;
  if (isJobMissing) {
    return;
  }
  const isGroupJob = job.to.endsWith(WHATSAPP_GROUP_JID_SUFFIX);
  const isDeliveryConfirmation =
    target.status === MESSAGE_STATUS_DELIVERED || target.status === MESSAGE_STATUS_READ;
  const shouldIgnoreGroupConfirmation = isGroupJob && isDeliveryConfirmation;
  if (shouldIgnoreGroupConfirmation) {
    return;
  }
  const targetRank = STATUS_RANK[target.status];
  const isStale = targetRank <= STATUS_RANK[job.status];
  const shouldIgnore = isFinalFailure(job.status) || isStale;
  if (shouldIgnore) {
    return;
  }

  const updatedAt = new Date(now()).toISOString();
  const isServerAck = target.status === MESSAGE_STATUS_SERVER_ACK;
  if (isServerAck) {
    await dependencies.jobs.markServerAck(job.messageId, updatedAt);
    return;
  }
  const isDelivered = target.status === MESSAGE_STATUS_DELIVERED;
  const wasDeliveryUnconfirmed = job.deliveredAt === undefined;
  if (isDelivered) {
    const applied = await dependencies.jobs.markDelivered(job.messageId, updatedAt);
    const isNotApplied = !applied;
    if (isNotApplied) {
      return;
    }
    clearPendingSend(providerMessageId);
  }
  const isRead = target.status === MESSAGE_STATUS_READ;
  if (isRead) {
    const applied = await dependencies.jobs.markRead(job.messageId, updatedAt);
    const isNotApplied = !applied;
    if (isNotApplied) {
      return;
    }
    clearPendingSend(providerMessageId);
  }
  const isFailed = target.status === MESSAGE_STATUS_FAILED;
  if (isFailed) {
    const applied = await dependencies.jobs.markDeliveryFailed(
      job.messageId,
      {
        code: target.errorCode ?? MESSAGE_ERROR_DELIVERY_FAILED,
        message: target.errorMessage ?? MESSAGE_ERROR_DELIVERY_FAILED_MESSAGE,
      },
      updatedAt,
    );
    const isNotApplied = !applied;
    if (isNotApplied) {
      return;
    }
    clearPendingSend(providerMessageId);
  }

  const event = target.event;
  const hasEvent = event !== null;
  const isEventMissing = !hasEvent;
  if (isEventMissing) {
    return;
  }
  const deliveredAt = job.deliveredAt ?? updatedAt;
  const isDeliveredOrRead = isDelivered || isRead;
  const updatedJob: MessageJob = {
    ...job,
    status: target.status,
    updatedAt,
    ...(isDeliveredOrRead ? { deliveredAt } : {}),
    ...(isRead ? { readAt: updatedAt } : {}),
    ...(target.errorCode === undefined ? {} : { errorCode: target.errorCode }),
    ...(target.errorMessage === undefined ? {} : { errorMessage: target.errorMessage }),
  };
  if (isDeliveredOrRead) {
    delete (updatedJob as { errorCode?: string }).errorCode;
    delete (updatedJob as { errorMessage?: string }).errorMessage;
  }
  const shouldDispatchDelivered = isDelivered || (isRead && wasDeliveryUnconfirmed);
  const dispatchSafely = async (
    targetJob: MessageJob,
    targetEvent: EndpointWebhookEvent,
  ): Promise<void> => {
    try {
      await dependencies.webhooks?.dispatch(targetJob, targetEvent);
    } catch (error) {
      const isError = error instanceof Error;
      log.warn(ACK_WEBHOOK_FAILED, {
        messageId: job.messageId,
        event: targetEvent,
        error: isError ? error.message : String(error),
      });
    }
  };
  if (shouldDispatchDelivered) {
    await dispatchSafely(updatedJob, ENDPOINT_WEBHOOK_EVENT_DELIVERED);
  }
  const isDeliveredEvent = event === ENDPOINT_WEBHOOK_EVENT_DELIVERED;
  const shouldSkipDeliveredDuplicate = isDeliveredEvent && shouldDispatchDelivered;
  if (shouldSkipDeliveredDuplicate) {
    return;
  }
  await dispatchSafely(updatedJob, event);
}
