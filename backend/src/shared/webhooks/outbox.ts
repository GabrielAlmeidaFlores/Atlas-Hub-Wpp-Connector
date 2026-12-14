import {
  MILLISECONDS_PER_SECOND,
  WEBHOOK_OUTBOX_FAILED_PK,
  WEBHOOK_OUTBOX_INDEX_NAME,
  WEBHOOK_OUTBOX_PARTITION_ATTRIBUTE,
  WEBHOOK_OUTBOX_PERSIST_MAX_ATTEMPTS,
  WEBHOOK_OUTBOX_PERSIST_RETRY_BASE_MS,
  WEBHOOK_OUTBOX_PK,
  WEBHOOK_OUTBOX_RANGE_ATTRIBUTE,
  WEBHOOK_OUTBOX_STATUS_FAILED,
  WEBHOOK_OUTBOX_STATUS_PENDING,
  WEBHOOK_OUTBOX_TTL_SECONDS,
} from '@/shared/core/constants';
import {
  WEBHOOK_OUTBOX_BATCH_LIMIT as ENV_BATCH_LIMIT,
  WEBHOOK_OUTBOX_MAX_ATTEMPTS as ENV_MAX_ATTEMPTS,
  WEBHOOK_OUTBOX_MAX_PAGES as ENV_MAX_PAGES,
  WEBHOOK_OUTBOX_RETRY_BASE_SECONDS as ENV_RETRY_BASE_SECONDS,
  WEBHOOK_OUTBOX_RETRY_MAX_SECONDS as ENV_RETRY_MAX_SECONDS,
} from '@/shared/core/env';
import type { EndpointWebhookEvent } from '@/shared/endpoints/types';
import type { StateRepository } from '@/shared/state/state-repository';
import { sleep } from '@/shared/core/sleep';
import type { StateRecord } from '@/shared/state/types';
import type { EndpointWebhookPayload, WebhookQueueMessage } from '@/shared/webhooks/types';

const FIELD_DELIVERY_ID = 'deliveryId';
const FIELD_ENDPOINT_ID = 'endpointId';
const FIELD_WEBHOOK_ID = 'webhookId';
const FIELD_EVENT = 'event';
const FIELD_PAYLOAD = 'payload';
const FIELD_STATUS = 'status';
const FIELD_ATTEMPTS = 'attempts';
const FIELD_NEXT_ATTEMPT_AT = 'nextAttemptAt';
const FIELD_LAST_ERROR = 'lastError';
const FIELD_FAILED_AT = 'failedAt';
const FIELD_CREATED_AT = 'createdAt';
const FIELD_UPDATED_AT = 'updatedAt';
const ERROR_MESSAGE_LIMIT = 500;

export interface WebhookOutboxRecord {
  readonly deliveryId: string;
  readonly endpointId: string;
  readonly webhookId: string;
  readonly event: EndpointWebhookEvent;
  readonly payload: EndpointWebhookPayload;
  readonly status: string;
  readonly attempts: number;
  readonly nextAttemptAt: string;
  readonly lastError?: string;
  readonly failedAt?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface WebhookOutboxConfig {
  readonly maxAttempts: number;
  readonly retryBaseSeconds: number;
  readonly retryMaxSeconds: number;
  readonly batchLimit: number;
  readonly maxPages: number;
  readonly persistMaxAttempts: number;
  readonly persistRetryBaseMs: number;
}

export const DEFAULT_WEBHOOK_OUTBOX_CONFIG: WebhookOutboxConfig = {
  maxAttempts: ENV_MAX_ATTEMPTS,
  retryBaseSeconds: ENV_RETRY_BASE_SECONDS,
  retryMaxSeconds: ENV_RETRY_MAX_SECONDS,
  batchLimit: ENV_BATCH_LIMIT,
  maxPages: ENV_MAX_PAGES,
  persistMaxAttempts: WEBHOOK_OUTBOX_PERSIST_MAX_ATTEMPTS,
  persistRetryBaseMs: WEBHOOK_OUTBOX_PERSIST_RETRY_BASE_MS,
};

export class WebhookOutboxPersistError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WebhookOutboxPersistError';
  }
}

function nowIso(nowMs: number): string {
  return new Date(nowMs).toISOString();
}

function ttlSeconds(nowMs: number): number {
  return Math.floor(nowMs / MILLISECONDS_PER_SECOND) + WEBHOOK_OUTBOX_TTL_SECONDS;
}

function sanitizeError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.slice(0, ERROR_MESSAGE_LIMIT);
}

export function calculateOutboxBackoffSeconds(
  attempts: number,
  config: Pick<WebhookOutboxConfig, 'retryBaseSeconds' | 'retryMaxSeconds'>,
): number {
  const exponent = Math.max(0, attempts - 1);
  const delay = config.retryBaseSeconds * 2 ** exponent;
  return Math.min(delay, config.retryMaxSeconds);
}

function outboxPk(status: string): string {
  const isFailed = status === WEBHOOK_OUTBOX_STATUS_FAILED;
  return isFailed ? WEBHOOK_OUTBOX_FAILED_PK : WEBHOOK_OUTBOX_PK;
}

export function toOutboxStateRecord(record: WebhookOutboxRecord, nowMs: number): StateRecord {
  const hasLastError = record.lastError !== undefined;
  const hasFailedAt = record.failedAt !== undefined;
  return {
    pk: outboxPk(record.status),
    sk: record.deliveryId,
    ttl: ttlSeconds(nowMs),
    value: {
      [FIELD_DELIVERY_ID]: record.deliveryId,
      [FIELD_ENDPOINT_ID]: record.endpointId,
      [FIELD_WEBHOOK_ID]: record.webhookId,
      [FIELD_EVENT]: record.event,
      [FIELD_PAYLOAD]: record.payload,
      [FIELD_STATUS]: record.status,
      [WEBHOOK_OUTBOX_PARTITION_ATTRIBUTE]: record.status,
      [WEBHOOK_OUTBOX_RANGE_ATTRIBUTE]: record.nextAttemptAt,
      [FIELD_ATTEMPTS]: record.attempts,
      [FIELD_NEXT_ATTEMPT_AT]: record.nextAttemptAt,
      ...(hasLastError ? { [FIELD_LAST_ERROR]: record.lastError } : {}),
      ...(hasFailedAt ? { [FIELD_FAILED_AT]: record.failedAt } : {}),
      [FIELD_CREATED_AT]: record.createdAt,
      [FIELD_UPDATED_AT]: record.updatedAt,
    },
  };
}

export function fromOutboxStateRecord(record: StateRecord): WebhookOutboxRecord | null {
  const value = record.value;
  const deliveryId = value[FIELD_DELIVERY_ID];
  const endpointId = value[FIELD_ENDPOINT_ID];
  const webhookId = value[FIELD_WEBHOOK_ID];
  const event = value[FIELD_EVENT];
  const payload = value[FIELD_PAYLOAD];
  const status = value[FIELD_STATUS];
  const attempts = value[FIELD_ATTEMPTS];
  const nextAttemptAt = value[FIELD_NEXT_ATTEMPT_AT];
  const createdAt = value[FIELD_CREATED_AT];
  const updatedAt = value[FIELD_UPDATED_AT];
  const deliveryIdValid = typeof deliveryId === 'string';
  const endpointIdValid = typeof endpointId === 'string';
  const webhookIdValid = typeof webhookId === 'string';
  const eventValid = typeof event === 'string';
  const payloadIsObject = typeof payload === 'object';
  const payloadIsNotNull = payload !== null;
  const payloadValid = payloadIsObject && payloadIsNotNull;
  const statusValid = typeof status === 'string';
  const attemptsValid = typeof attempts === 'number';
  const nextAttemptAtValid = typeof nextAttemptAt === 'string';
  const createdAtValid = typeof createdAt === 'string';
  const updatedAtValid = typeof updatedAt === 'string';
  const isValid =
    deliveryIdValid &&
    endpointIdValid &&
    webhookIdValid &&
    eventValid &&
    payloadValid &&
    statusValid &&
    attemptsValid &&
    nextAttemptAtValid &&
    createdAtValid &&
    updatedAtValid;
  const isInvalid = !isValid;
  if (isInvalid) return null;
  const lastError = value[FIELD_LAST_ERROR];
  const failedAt = value[FIELD_FAILED_AT];
  const hasLastError = typeof lastError === 'string';
  const hasFailedAt = typeof failedAt === 'string';
  return {
    deliveryId,
    endpointId,
    webhookId,
    event: event as EndpointWebhookEvent,
    payload: payload as EndpointWebhookPayload,
    status,
    attempts,
    nextAttemptAt,
    ...(hasLastError ? { lastError } : {}),
    ...(hasFailedAt ? { failedAt } : {}),
    createdAt,
    updatedAt,
  };
}

export function toWebhookQueueMessage(record: WebhookOutboxRecord): WebhookQueueMessage {
  return {
    deliveryId: record.deliveryId,
    endpointId: record.endpointId,
    webhookId: record.webhookId,
    event: record.event,
    payload: record.payload,
  };
}

export async function createOutboxRecordWithRetry(
  state: StateRepository,
  message: WebhookQueueMessage,
  nowMs: number,
  config: Pick<WebhookOutboxConfig, 'persistMaxAttempts' | 'persistRetryBaseMs'>,
): Promise<boolean> {
  let attempt = 0;
  let lastError: unknown;
  let shouldContinue = true;
  while (shouldContinue) {
    attempt += 1;
    try {
      return await createOutboxRecord(state, message, nowMs);
    } catch (error) {
      lastError = error;
      const canRetry = attempt < config.persistMaxAttempts;
      const cannotRetry = !canRetry;
      if (cannotRetry) {
        shouldContinue = false;
      } else {
        const delay = config.persistRetryBaseMs * 2 ** (attempt - 1);
        await sleep(delay);
      }
    }
  }
  const messageText = lastError instanceof Error ? lastError.message : String(lastError);
  throw new WebhookOutboxPersistError(messageText);
}

export async function createOutboxRecord(
  state: StateRepository,
  message: WebhookQueueMessage,
  nowMs: number,
): Promise<boolean> {
  const timestamp = nowIso(nowMs);
  const record: WebhookOutboxRecord = {
    deliveryId: message.deliveryId,
    endpointId: message.endpointId,
    webhookId: message.webhookId,
    event: message.event,
    payload: message.payload,
    status: WEBHOOK_OUTBOX_STATUS_PENDING,
    attempts: 0,
    nextAttemptAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  return state.putIfAbsent(toOutboxStateRecord(record, nowMs));
}

export async function recordOutboxFailure(
  state: StateRepository,
  record: WebhookOutboxRecord,
  error: unknown,
  config: WebhookOutboxConfig,
  nowMs: number,
): Promise<WebhookOutboxRecord> {
  const attempts = record.attempts + 1;
  const failed = attempts >= config.maxAttempts;
  const timestamp = nowIso(nowMs);
  const nextMs = failed
    ? nowMs
    : nowMs + calculateOutboxBackoffSeconds(attempts, config) * MILLISECONDS_PER_SECOND;
  const updated: WebhookOutboxRecord = {
    ...record,
    status: failed ? WEBHOOK_OUTBOX_STATUS_FAILED : WEBHOOK_OUTBOX_STATUS_PENDING,
    attempts,
    nextAttemptAt: nowIso(nextMs),
    lastError: sanitizeError(error),
    ...(failed ? { failedAt: timestamp } : {}),
    updatedAt: timestamp,
  };
  if (failed) {
    await state.put(toOutboxStateRecord(updated, nowMs));
    await state.delete(WEBHOOK_OUTBOX_PK, record.deliveryId);
    return updated;
  }
  await state.put(toOutboxStateRecord(updated, nowMs));
  return updated;
}

export async function markOutboxPublished(
  state: StateRepository,
  record: WebhookOutboxRecord,
): Promise<void> {
  await state.delete(outboxPk(record.status), record.deliveryId);
}

function compareOutboxByNextAttempt(
  first: WebhookOutboxRecord,
  second: WebhookOutboxRecord,
): number {
  return first.nextAttemptAt.localeCompare(second.nextAttemptAt);
}

export async function listDueOutboxRecords(
  state: StateRepository,
  config: WebhookOutboxConfig,
  nowMs: number,
): Promise<readonly WebhookOutboxRecord[]> {
  const now = nowIso(nowMs);
  const records = await state.listByIndex({
    indexName: WEBHOOK_OUTBOX_INDEX_NAME,
    partitionAttribute: WEBHOOK_OUTBOX_PARTITION_ATTRIBUTE,
    partitionValue: WEBHOOK_OUTBOX_STATUS_PENDING,
    rangeAttribute: WEBHOOK_OUTBOX_RANGE_ATTRIBUTE,
    rangeMax: now,
    maxItems: config.batchLimit,
  });
  const due: WebhookOutboxRecord[] = [];
  for (const record of records) {
    const parsed = fromOutboxStateRecord(record);
    const isValid = parsed !== null;
    const isInvalid = !isValid;
    if (isInvalid) continue;
    due.push(parsed);
  }
  return [...due].sort(compareOutboxByNextAttempt);
}
