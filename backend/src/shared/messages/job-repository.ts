import type {
  CreateQueuedJobInput,
  JobError,
  JobListQuery,
  JobListResult,
  JobStatusUpdatedQuery,
  MessageJob,
} from '@/shared/messages/types';

export interface JobRepository {
  createQueued(input: CreateQueuedJobInput): Promise<MessageJob>;
  findById(messageId: string): Promise<MessageJob | null>;
  findMany(messageIds: readonly string[]): Promise<readonly MessageJob[]>;
  findByProviderMessageId(providerMessageId: string): Promise<MessageJob | null>;
  findByIdempotencyKey(apiKeyId: string, idempotencyKey: string): Promise<MessageJob | null>;
  deleteIdempotency(apiKeyId: string, idempotencyKey: string): Promise<void>;
  markProcessing(messageId: string, updatedAt: string): Promise<void>;
  markSending(messageId: string, updatedAt: string): Promise<void>;
  markAccepted(messageId: string, providerMessageId: string, updatedAt: string): Promise<void>;
  markServerAck(messageId: string, updatedAt: string): Promise<boolean>;
  markDelivered(messageId: string, updatedAt: string): Promise<boolean>;
  markRead(messageId: string, updatedAt: string): Promise<boolean>;
  markInvalidRecipient(messageId: string, error: JobError, updatedAt: string): Promise<void>;
  markDeliveryFailed(messageId: string, error: JobError, updatedAt: string): Promise<boolean>;
  markDeliveryUnknown(messageId: string, error: JobError, updatedAt: string): Promise<boolean>;
  markGroupSent(messageId: string, updatedAt: string): Promise<boolean>;
  markSent(messageId: string, providerMessageId: string, updatedAt: string): Promise<void>;
  markRetrying(messageId: string, error: JobError, updatedAt: string): Promise<void>;
  markFailed(messageId: string, error: JobError, updatedAt: string): Promise<void>;
  markUnknown(messageId: string, updatedAt: string): Promise<void>;
  markQueued(messageId: string, updatedAt: string): Promise<void>;
  listByStatus(query: JobListQuery): Promise<JobListResult>;
  listByStatusUpdatedAt(query: JobStatusUpdatedQuery): Promise<JobListResult>;
}
