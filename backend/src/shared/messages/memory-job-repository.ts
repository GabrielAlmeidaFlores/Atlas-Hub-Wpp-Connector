import {
  EMPTY_STRING,
  KEY_SEPARATOR,
  MESSAGE_ATTEMPTS_INCREMENT,
  MESSAGE_INITIAL_ATTEMPTS,
  MESSAGE_STATUS_ACCEPTED,
  MESSAGE_STATUS_DELIVERED,
  MESSAGE_STATUS_DELIVERY_UNKNOWN,
  MESSAGE_STATUS_FAILED,
  MESSAGE_STATUS_INVALID_RECIPIENT,
  MESSAGE_STATUS_PROCESSING,
  MESSAGE_STATUS_QUEUED,
  MESSAGE_STATUS_READ,
  MESSAGE_STATUS_RETRYING,
  MESSAGE_STATUS_SENDING,
  MESSAGE_STATUS_SENT,
  MESSAGE_STATUS_SERVER_ACK,
  MESSAGE_STATUS_UNKNOWN,
  TEXT_PREVIEW_LENGTH,
} from '@/shared/core/constants';
import type { JobRepository } from '@/shared/messages/job-repository';
import type {
  CreateQueuedJobInput,
  JobError,
  JobListQuery,
  JobListResult,
  JobStatusUpdatedQuery,
  MessageJob,
  MessageStatus,
} from '@/shared/messages/types';

const JOB_ALREADY_EXISTS = 'Job já existe';

function idempotencyMapKey(apiKeyId: string, idempotencyKey: string): string {
  return `${apiKeyId}${KEY_SEPARATOR}${idempotencyKey}`;
}

function byCreatedAtDescending(first: MessageJob, second: MessageJob): number {
  return second.createdAt.localeCompare(first.createdAt);
}

function byUpdatedAtDescending(first: MessageJob, second: MessageJob): number {
  return second.updatedAt.localeCompare(first.updatedAt);
}

function findIndexByMessageId(items: readonly MessageJob[], messageId: string): number {
  let index = 0;
  const initialIndexInBounds = index < items.length;
  let hasItemsRemaining = initialIndexInBounds;
  while (hasItemsRemaining) {
    const candidate = items[index];
    const isMatch = candidate?.messageId === messageId;
    if (isMatch) {
      return index;
    }
    index += 1;
    hasItemsRemaining = index < items.length;
  }
  return -1;
}

function omitText(job: MessageJob): MessageJob {
  const record: Record<string, unknown> = { ...job };
  delete record['text'];
  return record as unknown as MessageJob;
}

function omitTextPreview(job: MessageJob): MessageJob {
  const record: Record<string, unknown> = { ...job };
  delete record['textPreview'];
  return record as unknown as MessageJob;
}

function omitErrorFields(job: MessageJob): MessageJob {
  const record: Record<string, unknown> = { ...job };
  delete record['errorCode'];
  delete record['errorMessage'];
  return record as unknown as MessageJob;
}

function canAcceptServerAck(status: MessageStatus): boolean {
  const isAccepted = status === MESSAGE_STATUS_ACCEPTED;
  const isSent = status === MESSAGE_STATUS_SENT;
  const canApply = isAccepted || isSent;
  return canApply;
}

function canAcceptDelivered(status: MessageStatus): boolean {
  const isServerAck = status === MESSAGE_STATUS_SERVER_ACK;
  const isDeliveryUnknown = status === MESSAGE_STATUS_DELIVERY_UNKNOWN;
  const canApply = canAcceptServerAck(status) || isServerAck || isDeliveryUnknown;
  return canApply;
}

function canAcceptRead(status: MessageStatus): boolean {
  const isDelivered = status === MESSAGE_STATUS_DELIVERED;
  const canApply = canAcceptDelivered(status) || isDelivered;
  return canApply;
}

function canAcceptDeliveryFailure(status: MessageStatus): boolean {
  const isServerAck = status === MESSAGE_STATUS_SERVER_ACK;
  const canApply = canAcceptServerAck(status) || isServerAck;
  return canApply;
}

function canAcceptDeliveryUnknown(status: MessageStatus): boolean {
  const isAccepted = status === MESSAGE_STATUS_ACCEPTED;
  const isServerAck = status === MESSAGE_STATUS_SERVER_ACK;
  const canApply = isAccepted || isServerAck;
  return canApply;
}

export class MemoryJobRepository implements JobRepository {
  private readonly jobs = new Map<string, MessageJob>();
  private readonly idempotency = new Map<string, string>();

  async createQueued(input: CreateQueuedJobInput): Promise<MessageJob> {
    const idempotencyKey = input.idempotencyKey ?? EMPTY_STRING;
    const hasIdempotencyKey = idempotencyKey.length > 0;
    if (hasIdempotencyKey) {
      const existingMessageId = this.idempotency.get(
        idempotencyMapKey(input.apiKeyId, idempotencyKey),
      );
      const hasExistingMessageId = existingMessageId !== undefined;
      if (hasExistingMessageId) {
        const existing = await this.findById(existingMessageId);
        const hasExistingJob = existing !== null;
        if (hasExistingJob) {
          return existing;
        }
      }
    }

    const exists = this.jobs.has(input.messageId);
    if (exists) {
      throw new Error(JOB_ALREADY_EXISTS);
    }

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
    const job: MessageJob = {
      messageId: input.messageId,
      status: MESSAGE_STATUS_QUEUED,
      to: input.to,
      ...(hasLeadName ? { leadName } : {}),
      apiKeyId: input.apiKeyId,
      text: input.text,
      textPreview: input.text.slice(0, TEXT_PREVIEW_LENGTH),
      attempts: MESSAGE_INITIAL_ATTEMPTS,
      createdAt: input.createdAt,
      updatedAt: input.createdAt,
      ttl: input.ttl,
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
    this.jobs.set(job.messageId, job);
    if (hasIdempotencyKey) {
      this.idempotency.set(idempotencyMapKey(input.apiKeyId, idempotencyKey), job.messageId);
    }
    return job;
  }

  findById(messageId: string): Promise<MessageJob | null> {
    return Promise.resolve(this.jobs.get(messageId) ?? null);
  }

  findMany(messageIds: readonly string[]): Promise<readonly MessageJob[]> {
    const jobs = messageIds.flatMap(this.jobsFor);
    return Promise.resolve(jobs);
  }

  findByProviderMessageId(providerMessageId: string): Promise<MessageJob | null> {
    for (const candidate of this.jobs.values()) {
      const isMatch = candidate.providerMessageId === providerMessageId;
      if (isMatch) {
        return Promise.resolve(candidate);
      }
    }
    return Promise.resolve(null);
  }

  private readonly jobsFor = (messageId: string): readonly MessageJob[] => {
    const job = this.jobs.get(messageId);
    const isMissing = job === undefined;
    return isMissing ? [] : [job];
  };

  deleteIdempotency(apiKeyId: string, idempotencyKey: string): Promise<void> {
    this.idempotency.delete(idempotencyMapKey(apiKeyId, idempotencyKey));
    return Promise.resolve();
  }

  findByIdempotencyKey(apiKeyId: string, idempotencyKey: string): Promise<MessageJob | null> {
    const messageId = this.idempotency.get(idempotencyMapKey(apiKeyId, idempotencyKey));
    const resolvedMessageId = messageId ?? EMPTY_STRING;
    const hasMessageId = resolvedMessageId.length > 0;
    const isMessageIdMissing = !hasMessageId;
    if (isMessageIdMissing) {
      return Promise.resolve(null);
    }
    return this.findById(resolvedMessageId);
  }

  markProcessing(messageId: string, updatedAt: string): Promise<void> {
    const job = this.requireJob(messageId);
    this.jobs.set(messageId, {
      ...job,
      status: MESSAGE_STATUS_PROCESSING,
      updatedAt,
      attempts: job.attempts + MESSAGE_ATTEMPTS_INCREMENT,
    });
    return Promise.resolve();
  }

  markSending(messageId: string, updatedAt: string): Promise<void> {
    const job = this.requireJob(messageId);
    this.jobs.set(messageId, {
      ...job,
      status: MESSAGE_STATUS_SENDING,
      updatedAt,
      sendStartedAt: updatedAt,
    });
    return Promise.resolve();
  }

  markAccepted(messageId: string, providerMessageId: string, updatedAt: string): Promise<void> {
    const job = this.requireJob(messageId);
    this.jobs.set(messageId, {
      ...omitErrorFields(omitText(job)),
      status: MESSAGE_STATUS_ACCEPTED,
      updatedAt,
      providerMessageId,
      acceptedAt: updatedAt,
      lastAckAt: updatedAt,
    });
    return Promise.resolve();
  }

  markServerAck(messageId: string, updatedAt: string): Promise<boolean> {
    const job = this.requireJob(messageId);
    const canApply = canAcceptServerAck(job.status);
    const isStale = !canApply;
    if (isStale) {
      return Promise.resolve(false);
    }
    this.jobs.set(messageId, {
      ...job,
      status: MESSAGE_STATUS_SERVER_ACK,
      updatedAt,
      serverAckAt: updatedAt,
      lastAckAt: updatedAt,
    });
    return Promise.resolve(true);
  }

  markDelivered(messageId: string, updatedAt: string): Promise<boolean> {
    const job = this.requireJob(messageId);
    const canApply = canAcceptDelivered(job.status);
    const isStale = !canApply;
    if (isStale) {
      return Promise.resolve(false);
    }
    this.jobs.set(messageId, {
      ...omitErrorFields(omitTextPreview(job)),
      status: MESSAGE_STATUS_DELIVERED,
      updatedAt,
      deliveredAt: job.deliveredAt ?? updatedAt,
      lastAckAt: updatedAt,
    });
    return Promise.resolve(true);
  }

  markRead(messageId: string, updatedAt: string): Promise<boolean> {
    const job = this.requireJob(messageId);
    const canApply = canAcceptRead(job.status);
    const isStale = !canApply;
    if (isStale) {
      return Promise.resolve(false);
    }
    this.jobs.set(messageId, {
      ...omitErrorFields(omitTextPreview(job)),
      status: MESSAGE_STATUS_READ,
      updatedAt,
      deliveredAt: job.deliveredAt ?? updatedAt,
      readAt: updatedAt,
      lastAckAt: updatedAt,
    });
    return Promise.resolve(true);
  }

  markInvalidRecipient(messageId: string, error: JobError, updatedAt: string): Promise<void> {
    const job = this.requireJob(messageId);
    this.jobs.set(messageId, {
      ...job,
      status: MESSAGE_STATUS_INVALID_RECIPIENT,
      updatedAt,
      errorCode: error.code,
      errorMessage: error.message,
    });
    return Promise.resolve();
  }

  markDeliveryFailed(messageId: string, error: JobError, updatedAt: string): Promise<boolean> {
    const job = this.requireJob(messageId);
    const canApply = canAcceptDeliveryFailure(job.status);
    const isStale = !canApply;
    if (isStale) {
      return Promise.resolve(false);
    }
    this.jobs.set(messageId, {
      ...omitTextPreview(job),
      status: MESSAGE_STATUS_FAILED,
      updatedAt,
      errorCode: error.code,
      errorMessage: error.message,
      lastAckAt: updatedAt,
    });
    return Promise.resolve(true);
  }

  markDeliveryUnknown(messageId: string, error: JobError, updatedAt: string): Promise<boolean> {
    const job = this.requireJob(messageId);
    const canApply = canAcceptDeliveryUnknown(job.status);
    const isStale = !canApply;
    if (isStale) {
      return Promise.resolve(false);
    }
    this.jobs.set(messageId, {
      ...omitTextPreview(job),
      status: MESSAGE_STATUS_DELIVERY_UNKNOWN,
      updatedAt,
      errorCode: error.code,
      errorMessage: error.message,
    });
    return Promise.resolve(true);
  }

  markGroupSent(messageId: string, updatedAt: string): Promise<boolean> {
    const job = this.requireJob(messageId);
    const canApply = canAcceptDeliveryUnknown(job.status);
    const isStale = !canApply;
    if (isStale) {
      return Promise.resolve(false);
    }
    this.jobs.set(messageId, {
      ...omitErrorFields(job),
      status: MESSAGE_STATUS_SENT,
      updatedAt,
    });
    return Promise.resolve(true);
  }

  markSent(messageId: string, providerMessageId: string, updatedAt: string): Promise<void> {
    const job = this.requireJob(messageId);
    const idempotencyKey = job.idempotencyKey;
    const hasIdempotencyKey = idempotencyKey !== undefined;
    const ttl = job.ttl;
    const hasTtl = ttl !== undefined;
    const metadata = job.metadata;
    const hasMetadata = metadata !== undefined;
    this.jobs.set(messageId, {
      messageId: job.messageId,
      status: MESSAGE_STATUS_SENT,
      to: job.to,
      apiKeyId: job.apiKeyId,
      attempts: job.attempts,
      createdAt: job.createdAt,
      updatedAt,
      providerMessageId,
      ...(hasIdempotencyKey ? { idempotencyKey } : {}),
      ...(hasTtl ? { ttl } : {}),
      ...(hasMetadata ? { metadata } : {}),
    });
    return Promise.resolve();
  }

  markRetrying(messageId: string, error: JobError, updatedAt: string): Promise<void> {
    const job = this.requireJob(messageId);
    this.jobs.set(messageId, {
      ...job,
      status: MESSAGE_STATUS_RETRYING,
      updatedAt,
      errorCode: error.code,
      errorMessage: error.message,
    });
    return Promise.resolve();
  }

  markFailed(messageId: string, error: JobError, updatedAt: string): Promise<void> {
    const job = this.requireJob(messageId);
    this.jobs.set(messageId, {
      ...job,
      status: MESSAGE_STATUS_FAILED,
      updatedAt,
      errorCode: error.code,
      errorMessage: error.message,
    });
    return Promise.resolve();
  }

  markUnknown(messageId: string, updatedAt: string): Promise<void> {
    const job = this.requireJob(messageId);
    this.jobs.set(messageId, {
      ...job,
      status: MESSAGE_STATUS_UNKNOWN,
      updatedAt,
    });
    return Promise.resolve();
  }

  markQueued(messageId: string, updatedAt: string): Promise<void> {
    const job = this.requireJob(messageId);
    const idempotencyKey = job.idempotencyKey;
    const hasIdempotencyKey = idempotencyKey !== undefined;
    const ttl = job.ttl;
    const hasTtl = ttl !== undefined;
    const metadata = job.metadata;
    const hasMetadata = metadata !== undefined;
    this.jobs.set(messageId, {
      messageId: job.messageId,
      status: MESSAGE_STATUS_QUEUED,
      to: job.to,
      apiKeyId: job.apiKeyId,
      text: job.text,
      attempts: job.attempts,
      createdAt: job.createdAt,
      updatedAt,
      ...(hasIdempotencyKey ? { idempotencyKey } : {}),
      ...(hasTtl ? { ttl } : {}),
      ...(hasMetadata ? { metadata } : {}),
    });
    return Promise.resolve();
  }

  listByStatus(query: JobListQuery): Promise<JobListResult> {
    const matchesStatus = (candidate: MessageJob): boolean => {
      const isMatch = candidate.status === query.status;
      return isMatch;
    };
    const filtered = [...this.jobs.values()].filter(matchesStatus).sort(byCreatedAtDescending);
    const cursor = query.cursor;
    const hasCursor = cursor !== undefined && cursor.length > 0;
    const matchesCursor = (candidate: MessageJob): boolean => {
      const isMatch = candidate.messageId === cursor;
      return isMatch;
    };
    const cursorIndex = hasCursor ? filtered.findIndex(matchesCursor) : -1;
    const startIndex = cursorIndex + 1;
    const items = filtered.slice(startIndex, startIndex + query.limit);
    const lastItem = items[items.length - 1];
    const hasMore = startIndex + query.limit < filtered.length;
    const nextCursor = hasMore ? lastItem?.messageId : undefined;
    const resolvedNextCursor = nextCursor ?? EMPTY_STRING;
    const hasNextCursor = resolvedNextCursor.length > 0;
    return Promise.resolve({
      items,
      ...(hasNextCursor ? { nextCursor: resolvedNextCursor } : {}),
    });
  }

  listByStatusUpdatedAt(query: JobStatusUpdatedQuery): Promise<JobListResult> {
    const from = query.from;
    const to = query.to;
    const hasFrom = from !== undefined;
    const hasTo = to !== undefined;
    const matchesStatus = (candidate: MessageJob): boolean => {
      const isMatch = candidate.status === query.status;
      return isMatch;
    };
    const matchesRange = (candidate: MessageJob): boolean => {
      const isAfterFrom = !hasFrom || candidate.updatedAt >= from;
      const isBeforeTo = !hasTo || candidate.updatedAt <= to;
      const isInRange = isAfterFrom && isBeforeTo;
      return isInRange;
    };
    const filtered = [...this.jobs.values()]
      .filter(matchesStatus)
      .filter(matchesRange)
      .sort(byUpdatedAtDescending);
    const cursor = query.cursor;
    const hasCursor = cursor !== undefined && cursor.length > 0;
    const cursorIndex = hasCursor ? findIndexByMessageId(filtered, cursor) : -1;
    const startIndex = cursorIndex + 1;
    const items = filtered.slice(startIndex, startIndex + query.limit);
    const lastItem = items[items.length - 1];
    const hasMore = startIndex + query.limit < filtered.length;
    const nextCursor = hasMore ? lastItem?.messageId : undefined;
    const resolvedNextCursor = nextCursor ?? EMPTY_STRING;
    const hasNextCursor = resolvedNextCursor.length > 0;
    return Promise.resolve({
      items,
      ...(hasNextCursor ? { nextCursor: resolvedNextCursor } : {}),
    });
  }

  private requireJob(messageId: string): MessageJob {
    const job = this.jobs.get(messageId);
    const hasJob = job !== undefined;
    const isJobMissing = !hasJob;
    if (isJobMissing) {
      throw new Error(`Job não encontrado: ${messageId}`);
    }
    return job;
  }
}
