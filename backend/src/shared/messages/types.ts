import type { MESSAGE_STATUSES } from '@/shared/core/constants';

export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export interface MessageJob {
  readonly messageId: string;
  readonly status: MessageStatus;
  readonly to: string;
  readonly leadName?: string | undefined;
  readonly apiKeyId: string;
  readonly text?: string | undefined;
  readonly textPreview?: string | undefined;
  readonly idempotencyKey?: string | undefined;
  readonly endpointId?: string | undefined;
  readonly variantId?: string | undefined;
  readonly strategy?: string | undefined;
  readonly origin?: string | undefined;
  readonly requestId?: string | undefined;
  readonly requestReceivedAt?: string | undefined;
  readonly requestPayloadBytes?: number | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
  readonly attempts: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly providerMessageId?: string | undefined;
  readonly errorCode?: string | undefined;
  readonly errorMessage?: string | undefined;
  readonly sendStartedAt?: string | undefined;
  readonly acceptedAt?: string | undefined;
  readonly serverAckAt?: string | undefined;
  readonly deliveredAt?: string | undefined;
  readonly readAt?: string | undefined;
  readonly lastAckAt?: string | undefined;
  readonly ttl?: number | undefined;
}

export interface CreateQueuedJobInput {
  readonly messageId: string;
  readonly apiKeyId: string;
  readonly to: string;
  readonly leadName?: string;
  readonly text: string;
  readonly createdAt: string;
  readonly ttl: number;
  readonly idempotencyKey?: string;
  readonly endpointId?: string;
  readonly variantId?: string;
  readonly strategy?: string;
  readonly origin?: string;
  readonly requestId?: string;
  readonly requestReceivedAt?: string;
  readonly requestPayloadBytes?: number;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface JobError {
  readonly code: string;
  readonly message: string;
}

export interface JobListQuery {
  readonly status: MessageStatus;
  readonly limit: number;
  readonly cursor?: string | undefined;
}

export interface JobStatusUpdatedQuery {
  readonly status: MessageStatus;
  readonly limit: number;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly cursor?: string | undefined;
}

export interface JobListResult {
  readonly items: readonly MessageJob[];
  readonly nextCursor?: string;
}

export interface SendMessagePayload {
  readonly to: string;
  readonly text: string;
  readonly idempotencyKey?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface QueuePayload {
  readonly messageId: string;
}
