import type { MESSAGE_STATUSES } from '@/shared/core/constants';

export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export interface MessageJob {
  readonly messageId: string;
  readonly status: MessageStatus;
  readonly to: string;
  readonly apiKeyId: string;
  readonly text?: string | undefined;
  readonly idempotencyKey?: string | undefined;
  readonly endpointId?: string | undefined;
  readonly variantId?: string | undefined;
  readonly strategy?: string | undefined;
  readonly attempts: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly providerMessageId?: string | undefined;
  readonly errorCode?: string | undefined;
  readonly errorMessage?: string | undefined;
  readonly sendStartedAt?: string | undefined;
  readonly ttl?: number | undefined;
}

export interface CreateQueuedJobInput {
  readonly messageId: string;
  readonly apiKeyId: string;
  readonly to: string;
  readonly text: string;
  readonly createdAt: string;
  readonly ttl: number;
  readonly idempotencyKey?: string;
  readonly endpointId?: string;
  readonly variantId?: string;
  readonly strategy?: string;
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

export interface JobListResult {
  readonly items: readonly MessageJob[];
  readonly nextCursor?: string;
}

export interface SendMessagePayload {
  readonly to: string;
  readonly text: string;
  readonly idempotencyKey?: string;
}

export interface QueuePayload {
  readonly messageId: string;
}
