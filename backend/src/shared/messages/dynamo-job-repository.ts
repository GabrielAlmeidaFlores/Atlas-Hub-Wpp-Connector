import {
  ConditionalCheckFailedException,
  TransactionCanceledException,
} from '@aws-sdk/client-dynamodb';
import {
  BatchGetCommand,
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  BASE64_ENCODING,
  EMPTY_STRING,
  IDEMPOTENCY_STATE_PK,
  JOBS_PROVIDER_MESSAGE_ID_INDEX,
  JOBS_STATUS_CREATED_AT_INDEX,
  JOBS_STATUS_UPDATED_AT_INDEX,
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
  STATE_ATTRIBUTE_CREATED_AT,
  STATE_ATTRIBUTE_PK,
  STATE_ATTRIBUTE_SK,
  STATE_ATTRIBUTE_TTL,
  TEXT_PREVIEW_LENGTH,
  UTF8_ENCODING,
} from '@/shared/core/constants';
import { JOBS_TABLE_NAME, STATE_TABLE_NAME } from '@/shared/core/env';
import { getDocumentClient } from '@/shared/db/client';
import type { JobRepository } from '@/shared/messages/job-repository';
import { messageJobSchema } from '@/shared/messages/schemas';
import type {
  CreateQueuedJobInput,
  JobError,
  JobListQuery,
  JobListResult,
  JobStatusUpdatedQuery,
  MessageJob,
} from '@/shared/messages/types';

const JOB_CREATE_CONDITION = 'attribute_not_exists(messageId)';
const MAX_BATCH_GET_ATTEMPTS = 3;
const JOB_EXISTS_CONDITION = 'attribute_exists(messageId)';
const IDEMPOTENCY_CREATE_CONDITION = 'attribute_not_exists(pk) AND attribute_not_exists(sk)';
const STATUS_INDEX_CONDITION = '#status = :status';
const UPDATED_AT_NAME = '#updatedAt';
const UPDATED_AT_ATTRIBUTE = 'updatedAt';
const UPDATED_FROM_VALUE = ':updatedFrom';
const UPDATED_TO_VALUE = ':updatedTo';
const UPDATED_AT_CONDITION_GTE = `${STATUS_INDEX_CONDITION} AND ${UPDATED_AT_NAME} >= ${UPDATED_FROM_VALUE}`;
const UPDATED_AT_CONDITION_LTE = `${STATUS_INDEX_CONDITION} AND ${UPDATED_AT_NAME} <= ${UPDATED_TO_VALUE}`;
const UPDATED_AT_CONDITION_BETWEEN = `${STATUS_INDEX_CONDITION} AND ${UPDATED_AT_NAME} BETWEEN ${UPDATED_FROM_VALUE} AND ${UPDATED_TO_VALUE}`;
const STATUS_NAME = '#status';
const TEXT_NAME = '#text';
const STATUS_VALUE = ':status';
const UPDATED_VALUE = ':updatedAt';
const PROVIDER_VALUE = ':providerMessageId';
const ZERO_VALUE = ':zero';
const ONE_VALUE = ':one';
const ERROR_CODE_VALUE = ':errorCode';
const ERROR_MESSAGE_VALUE = ':errorMessage';
const STATUS_ATTRIBUTE = 'status';
const TEXT_ATTRIBUTE = 'text';
const TEXT_PREVIEW_ATTRIBUTE = 'textPreview';
const TEXT_PREVIEW_NAME = '#textPreview';
const ACK_ACCEPTED_VALUE = ':accepted';
const ACK_SENT_VALUE = ':sent';
const ACK_SERVER_VALUE = ':serverAck';
const ACK_DELIVERED_VALUE = ':delivered';
const CONDITION_SERVER_ACK = `${STATUS_NAME} IN (${ACK_ACCEPTED_VALUE}, ${ACK_SENT_VALUE})`;
const ACK_DELIVERY_UNKNOWN_VALUE = ':deliveryUnknown';
const CONDITION_DELIVERED = `${STATUS_NAME} IN (${ACK_ACCEPTED_VALUE}, ${ACK_SERVER_VALUE}, ${ACK_SENT_VALUE}, ${ACK_DELIVERY_UNKNOWN_VALUE})`;
const CONDITION_READ = `${STATUS_NAME} IN (${ACK_ACCEPTED_VALUE}, ${ACK_SERVER_VALUE}, ${ACK_DELIVERED_VALUE}, ${ACK_SENT_VALUE}, ${ACK_DELIVERY_UNKNOWN_VALUE})`;
const CONDITION_DELIVERY_FAILED = `${STATUS_NAME} IN (${ACK_ACCEPTED_VALUE}, ${ACK_SERVER_VALUE}, ${ACK_SENT_VALUE})`;
const CONDITION_DELIVERY_UNKNOWN = `${STATUS_NAME} IN (${ACK_ACCEPTED_VALUE}, ${ACK_SERVER_VALUE})`;
const UPDATE_PROCESSING = `SET ${STATUS_NAME} = ${STATUS_VALUE}, updatedAt = ${UPDATED_VALUE}, attempts = if_not_exists(attempts, ${ZERO_VALUE}) + ${ONE_VALUE}`;
const UPDATE_SENDING = `SET ${STATUS_NAME} = ${STATUS_VALUE}, updatedAt = ${UPDATED_VALUE}, sendStartedAt = ${UPDATED_VALUE}`;
const UPDATE_SENT = `SET ${STATUS_NAME} = ${STATUS_VALUE}, updatedAt = ${UPDATED_VALUE}, providerMessageId = ${PROVIDER_VALUE} REMOVE ${TEXT_NAME}, errorCode, errorMessage`;
const UPDATE_ACCEPTED = `SET ${STATUS_NAME} = ${STATUS_VALUE}, updatedAt = ${UPDATED_VALUE}, providerMessageId = ${PROVIDER_VALUE}, acceptedAt = ${UPDATED_VALUE}, lastAckAt = ${UPDATED_VALUE} REMOVE ${TEXT_NAME}, errorCode, errorMessage`;
const UPDATE_SERVER_ACK = `SET ${STATUS_NAME} = ${STATUS_VALUE}, updatedAt = ${UPDATED_VALUE}, serverAckAt = ${UPDATED_VALUE}, lastAckAt = ${UPDATED_VALUE}`;
const UPDATE_DELIVERED = `SET ${STATUS_NAME} = ${STATUS_VALUE}, updatedAt = ${UPDATED_VALUE}, deliveredAt = if_not_exists(deliveredAt, ${UPDATED_VALUE}), lastAckAt = ${UPDATED_VALUE} REMOVE ${TEXT_PREVIEW_NAME}, errorCode, errorMessage`;
const UPDATE_READ = `SET ${STATUS_NAME} = ${STATUS_VALUE}, updatedAt = ${UPDATED_VALUE}, deliveredAt = if_not_exists(deliveredAt, ${UPDATED_VALUE}), readAt = ${UPDATED_VALUE}, lastAckAt = ${UPDATED_VALUE} REMOVE ${TEXT_PREVIEW_NAME}, errorCode, errorMessage`;
const UPDATE_DELIVERY_FAILED = `SET ${STATUS_NAME} = ${STATUS_VALUE}, updatedAt = ${UPDATED_VALUE}, errorCode = ${ERROR_CODE_VALUE}, errorMessage = ${ERROR_MESSAGE_VALUE}, lastAckAt = ${UPDATED_VALUE} REMOVE ${TEXT_PREVIEW_NAME}`;
const UPDATE_DELIVERY_UNKNOWN = `SET ${STATUS_NAME} = ${STATUS_VALUE}, updatedAt = ${UPDATED_VALUE}, errorCode = ${ERROR_CODE_VALUE}, errorMessage = ${ERROR_MESSAGE_VALUE} REMOVE ${TEXT_PREVIEW_NAME}`;
const UPDATE_GROUP_SENT = `SET ${STATUS_NAME} = ${STATUS_VALUE}, updatedAt = ${UPDATED_VALUE} REMOVE errorCode, errorMessage`;
const UPDATE_ERROR = `SET ${STATUS_NAME} = ${STATUS_VALUE}, updatedAt = ${UPDATED_VALUE}, errorCode = ${ERROR_CODE_VALUE}, errorMessage = ${ERROR_MESSAGE_VALUE}`;
const UPDATE_UNKNOWN = `SET ${STATUS_NAME} = ${STATUS_VALUE}, updatedAt = ${UPDATED_VALUE}`;
const UPDATE_QUEUED = `SET ${STATUS_NAME} = ${STATUS_VALUE}, updatedAt = ${UPDATED_VALUE} REMOVE errorCode, errorMessage, sendStartedAt`;

function buildIdempotencySk(apiKeyId: string, idempotencyKey: string): string {
  return `${apiKeyId}${KEY_SEPARATOR}${idempotencyKey}`;
}

function buildJobItem(input: CreateQueuedJobInput): Record<string, unknown> {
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
  return {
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
}

function toMessageJob(item: Record<string, unknown>): MessageJob {
  return messageJobSchema.parse(item);
}

function encodeCursor(key: Record<string, unknown> | undefined): string | undefined {
  const isKeyMissing = key === undefined;
  if (isKeyMissing) {
    return undefined;
  }
  return Buffer.from(JSON.stringify(key), UTF8_ENCODING).toString(BASE64_ENCODING);
}

function toJobKey(messageId: string): { readonly messageId: string } {
  return { messageId };
}

function toJobKeyFromUnknown(item: Record<string, unknown>): { readonly messageId: string } {
  const messageId = item['messageId'];
  return { messageId: String(messageId) };
}

function toJob(item: Record<string, unknown>): MessageJob {
  return toMessageJob(item);
}

function decodeCursor(cursor: string | undefined): Record<string, unknown> | undefined {
  const hasCursor = cursor !== undefined && cursor.length > 0;
  const isCursorMissing = !hasCursor;
  if (isCursorMissing) {
    return undefined;
  }
  const decoded = Buffer.from(cursor, BASE64_ENCODING).toString(UTF8_ENCODING);
  return JSON.parse(decoded) as Record<string, unknown>;
}

export class DynamoJobRepository implements JobRepository {
  private readonly documentClient = getDocumentClient();

  async createQueued(input: CreateQueuedJobInput): Promise<MessageJob> {
    const item = buildJobItem(input);
    const idempotencyKey = input.idempotencyKey;
    const hasIdempotencyKey = idempotencyKey !== undefined;
    const isIdempotencyKeyMissing = !hasIdempotencyKey;

    if (isIdempotencyKeyMissing) {
      await this.documentClient.send(
        new PutCommand({
          TableName: JOBS_TABLE_NAME,
          Item: item,
          ConditionExpression: JOB_CREATE_CONDITION,
        }),
      );
      return toMessageJob(item);
    }

    const idempotencyItem = {
      [STATE_ATTRIBUTE_PK]: IDEMPOTENCY_STATE_PK,
      [STATE_ATTRIBUTE_SK]: buildIdempotencySk(input.apiKeyId, idempotencyKey),
      messageId: input.messageId,
      [STATE_ATTRIBUTE_CREATED_AT]: input.createdAt,
      [STATE_ATTRIBUTE_TTL]: input.ttl,
    };

    try {
      await this.documentClient.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: STATE_TABLE_NAME,
                Item: idempotencyItem,
                ConditionExpression: IDEMPOTENCY_CREATE_CONDITION,
              },
            },
            {
              Put: {
                TableName: JOBS_TABLE_NAME,
                Item: item,
                ConditionExpression: JOB_CREATE_CONDITION,
              },
            },
          ],
        }),
      );
      return toMessageJob(item);
    } catch (error) {
      const isCanceled = error instanceof TransactionCanceledException;
      const isNotCanceled = !isCanceled;
      if (isNotCanceled) {
        throw error;
      }
      const existing = await this.findByIdempotencyKey(input.apiKeyId, idempotencyKey);
      const hasExisting = existing !== null;
      const isExistingMissing = !hasExisting;
      if (isExistingMissing) {
        throw error;
      }
      return existing;
    }
  }

  async deleteIdempotency(apiKeyId: string, idempotencyKey: string): Promise<void> {
    await this.documentClient.send(
      new DeleteCommand({
        TableName: STATE_TABLE_NAME,
        Key: {
          [STATE_ATTRIBUTE_PK]: IDEMPOTENCY_STATE_PK,
          [STATE_ATTRIBUTE_SK]: buildIdempotencySk(apiKeyId, idempotencyKey),
        },
      }),
    );
  }

  async findMany(messageIds: readonly string[]): Promise<readonly MessageJob[]> {
    const uniqueIds = [...new Set(messageIds)];
    const isMissing = uniqueIds.length === 0;
    if (isMissing) return [];
    const items = new Map<string, MessageJob>();
    let pendingKeys = uniqueIds.map(toJobKey);
    let attempts = 0;
    const hasInitialKeys = pendingKeys.length > 0;
    let shouldFetch = hasInitialKeys;
    while (shouldFetch) {
      const result = await this.documentClient.send(
        new BatchGetCommand({
          RequestItems: {
            [JOBS_TABLE_NAME]: {
              Keys: pendingKeys,
            },
          },
        }),
      );
      const batchItems = result.Responses?.[JOBS_TABLE_NAME] ?? [];
      for (const item of batchItems) {
        const job = toJob(item as Record<string, unknown>);
        items.set(job.messageId, job);
      }
      const unprocessed = result.UnprocessedKeys?.[JOBS_TABLE_NAME]?.Keys ?? [];
      pendingKeys = unprocessed.map(toJobKeyFromUnknown);
      attempts += 1;
      const hasPendingKeys = pendingKeys.length > 0;
      const hasAttemptsRemaining = attempts < MAX_BATCH_GET_ATTEMPTS;
      shouldFetch = hasPendingKeys && hasAttemptsRemaining;
    }
    return [...items.values()];
  }

  async findByProviderMessageId(providerMessageId: string): Promise<MessageJob | null> {
    const result = await this.documentClient.send(
      new QueryCommand({
        TableName: JOBS_TABLE_NAME,
        IndexName: JOBS_PROVIDER_MESSAGE_ID_INDEX,
        KeyConditionExpression: 'providerMessageId = :providerMessageId',
        ExpressionAttributeValues: { ':providerMessageId': providerMessageId },
        Limit: 1,
      }),
    );
    const item = result.Items?.[0];
    const hasItem = item !== undefined;
    const isItemMissing = !hasItem;
    if (isItemMissing) {
      return null;
    }
    return toMessageJob(item as Record<string, unknown>);
  }

  async findById(messageId: string): Promise<MessageJob | null> {
    const result = await this.documentClient.send(
      new GetCommand({
        TableName: JOBS_TABLE_NAME,
        Key: { messageId },
      }),
    );
    const item = result.Item;
    const hasItem = item !== undefined;
    const isItemMissing = !hasItem;
    if (isItemMissing) {
      return null;
    }
    return toMessageJob(item as Record<string, unknown>);
  }

  async findByIdempotencyKey(apiKeyId: string, idempotencyKey: string): Promise<MessageJob | null> {
    const result = await this.documentClient.send(
      new GetCommand({
        TableName: STATE_TABLE_NAME,
        Key: {
          [STATE_ATTRIBUTE_PK]: IDEMPOTENCY_STATE_PK,
          [STATE_ATTRIBUTE_SK]: buildIdempotencySk(apiKeyId, idempotencyKey),
        },
      }),
    );
    const item = result.Item;
    const hasItem = item !== undefined;
    const isItemMissing = !hasItem;
    if (isItemMissing) {
      return null;
    }
    const record = item as Record<string, unknown>;
    const messageId = record['messageId'];
    const hasMessageId = typeof messageId === 'string' && messageId.length > 0;
    const isMessageIdMissing = !hasMessageId;
    if (isMessageIdMissing) {
      return null;
    }
    return this.findById(messageId);
  }

  async markProcessing(messageId: string, updatedAt: string): Promise<void> {
    await this.updateJob(
      messageId,
      UPDATE_PROCESSING,
      { [STATUS_NAME]: STATUS_ATTRIBUTE },
      {
        [STATUS_VALUE]: MESSAGE_STATUS_PROCESSING,
        [UPDATED_VALUE]: updatedAt,
        [ZERO_VALUE]: MESSAGE_INITIAL_ATTEMPTS,
        [ONE_VALUE]: MESSAGE_ATTEMPTS_INCREMENT,
      },
    );
  }

  async markSending(messageId: string, updatedAt: string): Promise<void> {
    await this.updateJob(
      messageId,
      UPDATE_SENDING,
      { [STATUS_NAME]: STATUS_ATTRIBUTE },
      {
        [STATUS_VALUE]: MESSAGE_STATUS_SENDING,
        [UPDATED_VALUE]: updatedAt,
      },
    );
  }

  async markAccepted(
    messageId: string,
    providerMessageId: string,
    updatedAt: string,
  ): Promise<void> {
    await this.updateJob(
      messageId,
      UPDATE_ACCEPTED,
      {
        [STATUS_NAME]: STATUS_ATTRIBUTE,
        [TEXT_NAME]: TEXT_ATTRIBUTE,
      },
      {
        [STATUS_VALUE]: MESSAGE_STATUS_ACCEPTED,
        [UPDATED_VALUE]: updatedAt,
        [PROVIDER_VALUE]: providerMessageId,
      },
    );
  }

  async markServerAck(messageId: string, updatedAt: string): Promise<boolean> {
    return this.updateJob(
      messageId,
      UPDATE_SERVER_ACK,
      { [STATUS_NAME]: STATUS_ATTRIBUTE },
      {
        [STATUS_VALUE]: MESSAGE_STATUS_SERVER_ACK,
        [UPDATED_VALUE]: updatedAt,
      },
      CONDITION_SERVER_ACK,
      { [STATUS_NAME]: STATUS_ATTRIBUTE },
      {
        [ACK_ACCEPTED_VALUE]: MESSAGE_STATUS_ACCEPTED,
        [ACK_SENT_VALUE]: MESSAGE_STATUS_SENT,
      },
    );
  }

  async markDelivered(messageId: string, updatedAt: string): Promise<boolean> {
    return this.updateJob(
      messageId,
      UPDATE_DELIVERED,
      {
        [STATUS_NAME]: STATUS_ATTRIBUTE,
        [TEXT_PREVIEW_NAME]: TEXT_PREVIEW_ATTRIBUTE,
      },
      {
        [STATUS_VALUE]: MESSAGE_STATUS_DELIVERED,
        [UPDATED_VALUE]: updatedAt,
      },
      CONDITION_DELIVERED,
      { [STATUS_NAME]: STATUS_ATTRIBUTE },
      {
        [ACK_ACCEPTED_VALUE]: MESSAGE_STATUS_ACCEPTED,
        [ACK_SERVER_VALUE]: MESSAGE_STATUS_SERVER_ACK,
        [ACK_SENT_VALUE]: MESSAGE_STATUS_SENT,
        [ACK_DELIVERY_UNKNOWN_VALUE]: MESSAGE_STATUS_DELIVERY_UNKNOWN,
      },
    );
  }

  async markRead(messageId: string, updatedAt: string): Promise<boolean> {
    return this.updateJob(
      messageId,
      UPDATE_READ,
      {
        [STATUS_NAME]: STATUS_ATTRIBUTE,
        [TEXT_PREVIEW_NAME]: TEXT_PREVIEW_ATTRIBUTE,
      },
      {
        [STATUS_VALUE]: MESSAGE_STATUS_READ,
        [UPDATED_VALUE]: updatedAt,
      },
      CONDITION_READ,
      { [STATUS_NAME]: STATUS_ATTRIBUTE },
      {
        [ACK_ACCEPTED_VALUE]: MESSAGE_STATUS_ACCEPTED,
        [ACK_SERVER_VALUE]: MESSAGE_STATUS_SERVER_ACK,
        [ACK_DELIVERED_VALUE]: MESSAGE_STATUS_DELIVERED,
        [ACK_SENT_VALUE]: MESSAGE_STATUS_SENT,
        [ACK_DELIVERY_UNKNOWN_VALUE]: MESSAGE_STATUS_DELIVERY_UNKNOWN,
      },
    );
  }

  async markInvalidRecipient(messageId: string, error: JobError, updatedAt: string): Promise<void> {
    await this.updateError(messageId, error, updatedAt, MESSAGE_STATUS_INVALID_RECIPIENT);
  }

  async markDeliveryFailed(
    messageId: string,
    error: JobError,
    updatedAt: string,
  ): Promise<boolean> {
    return this.updateJob(
      messageId,
      UPDATE_DELIVERY_FAILED,
      {
        [STATUS_NAME]: STATUS_ATTRIBUTE,
        [TEXT_PREVIEW_NAME]: TEXT_PREVIEW_ATTRIBUTE,
      },
      {
        [STATUS_VALUE]: MESSAGE_STATUS_FAILED,
        [UPDATED_VALUE]: updatedAt,
        [ERROR_CODE_VALUE]: error.code,
        [ERROR_MESSAGE_VALUE]: error.message,
      },
      CONDITION_DELIVERY_FAILED,
      { [STATUS_NAME]: STATUS_ATTRIBUTE },
      {
        [ACK_ACCEPTED_VALUE]: MESSAGE_STATUS_ACCEPTED,
        [ACK_SERVER_VALUE]: MESSAGE_STATUS_SERVER_ACK,
        [ACK_SENT_VALUE]: MESSAGE_STATUS_SENT,
      },
    );
  }

  async markDeliveryUnknown(
    messageId: string,
    error: JobError,
    updatedAt: string,
  ): Promise<boolean> {
    return this.updateJob(
      messageId,
      UPDATE_DELIVERY_UNKNOWN,
      {
        [STATUS_NAME]: STATUS_ATTRIBUTE,
        [TEXT_PREVIEW_NAME]: TEXT_PREVIEW_ATTRIBUTE,
      },
      {
        [STATUS_VALUE]: MESSAGE_STATUS_DELIVERY_UNKNOWN,
        [UPDATED_VALUE]: updatedAt,
        [ERROR_CODE_VALUE]: error.code,
        [ERROR_MESSAGE_VALUE]: error.message,
      },
      CONDITION_DELIVERY_UNKNOWN,
      { [STATUS_NAME]: STATUS_ATTRIBUTE },
      {
        [ACK_ACCEPTED_VALUE]: MESSAGE_STATUS_ACCEPTED,
        [ACK_SERVER_VALUE]: MESSAGE_STATUS_SERVER_ACK,
      },
    );
  }

  async markGroupSent(messageId: string, updatedAt: string): Promise<boolean> {
    return this.updateJob(
      messageId,
      UPDATE_GROUP_SENT,
      { [STATUS_NAME]: STATUS_ATTRIBUTE },
      {
        [STATUS_VALUE]: MESSAGE_STATUS_SENT,
        [UPDATED_VALUE]: updatedAt,
      },
      CONDITION_DELIVERY_UNKNOWN,
      { [STATUS_NAME]: STATUS_ATTRIBUTE },
      {
        [ACK_ACCEPTED_VALUE]: MESSAGE_STATUS_ACCEPTED,
        [ACK_SERVER_VALUE]: MESSAGE_STATUS_SERVER_ACK,
      },
    );
  }

  async markSent(messageId: string, providerMessageId: string, updatedAt: string): Promise<void> {
    await this.updateJob(
      messageId,
      UPDATE_SENT,
      {
        [STATUS_NAME]: STATUS_ATTRIBUTE,
        [TEXT_NAME]: TEXT_ATTRIBUTE,
      },
      {
        [STATUS_VALUE]: MESSAGE_STATUS_SENT,
        [UPDATED_VALUE]: updatedAt,
        [PROVIDER_VALUE]: providerMessageId,
      },
    );
  }

  async markRetrying(messageId: string, error: JobError, updatedAt: string): Promise<void> {
    await this.updateError(messageId, error, updatedAt, MESSAGE_STATUS_RETRYING);
  }

  async markFailed(messageId: string, error: JobError, updatedAt: string): Promise<void> {
    await this.updateError(messageId, error, updatedAt, MESSAGE_STATUS_FAILED);
  }

  async markUnknown(messageId: string, updatedAt: string): Promise<void> {
    await this.updateJob(
      messageId,
      UPDATE_UNKNOWN,
      { [STATUS_NAME]: STATUS_ATTRIBUTE },
      {
        [STATUS_VALUE]: MESSAGE_STATUS_UNKNOWN,
        [UPDATED_VALUE]: updatedAt,
      },
    );
  }

  async markQueued(messageId: string, updatedAt: string): Promise<void> {
    await this.updateJob(
      messageId,
      UPDATE_QUEUED,
      { [STATUS_NAME]: STATUS_ATTRIBUTE },
      {
        [STATUS_VALUE]: MESSAGE_STATUS_QUEUED,
        [UPDATED_VALUE]: updatedAt,
      },
    );
  }

  async listByStatus(query: JobListQuery): Promise<JobListResult> {
    const cursor = decodeCursor(query.cursor);
    const result = await this.documentClient.send(
      new QueryCommand({
        TableName: JOBS_TABLE_NAME,
        IndexName: JOBS_STATUS_CREATED_AT_INDEX,
        KeyConditionExpression: STATUS_INDEX_CONDITION,
        ExpressionAttributeNames: { [STATUS_NAME]: STATUS_ATTRIBUTE },
        ExpressionAttributeValues: { [STATUS_VALUE]: query.status },
        Limit: query.limit,
        ScanIndexForward: false,
        ...(cursor === undefined ? {} : { ExclusiveStartKey: cursor }),
      }),
    );
    const rawItems = result.Items ?? [];
    const items = rawItems.map(toMessageJob);
    const nextCursor = encodeCursor(result.LastEvaluatedKey as Record<string, unknown> | undefined);
    const resolvedNextCursor = nextCursor ?? EMPTY_STRING;
    const hasNextCursor = resolvedNextCursor.length > 0;
    return {
      items,
      ...(hasNextCursor ? { nextCursor: resolvedNextCursor } : {}),
    };
  }

  async listByStatusUpdatedAt(query: JobStatusUpdatedQuery): Promise<JobListResult> {
    const from = query.from;
    const to = query.to;
    const hasFrom = from !== undefined;
    const hasTo = to !== undefined;
    const names: Record<string, string> = { [STATUS_NAME]: STATUS_ATTRIBUTE };
    const values: Record<string, unknown> = { [STATUS_VALUE]: query.status };
    if (hasFrom) {
      names[UPDATED_AT_NAME] = UPDATED_AT_ATTRIBUTE;
      values[UPDATED_FROM_VALUE] = from;
    }
    if (hasTo) {
      names[UPDATED_AT_NAME] = UPDATED_AT_ATTRIBUTE;
      values[UPDATED_TO_VALUE] = to;
    }
    const hasRange = hasFrom && hasTo;
    const hasOnlyFrom = hasFrom && !hasTo;
    const hasOnlyTo = hasTo && !hasFrom;
    const keyCondition = hasRange
      ? UPDATED_AT_CONDITION_BETWEEN
      : hasOnlyFrom
        ? UPDATED_AT_CONDITION_GTE
        : hasOnlyTo
          ? UPDATED_AT_CONDITION_LTE
          : STATUS_INDEX_CONDITION;
    const cursor = decodeCursor(query.cursor);
    const result = await this.documentClient.send(
      new QueryCommand({
        TableName: JOBS_TABLE_NAME,
        IndexName: JOBS_STATUS_UPDATED_AT_INDEX,
        KeyConditionExpression: keyCondition,
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        Limit: query.limit,
        ScanIndexForward: false,
        ...(cursor === undefined ? {} : { ExclusiveStartKey: cursor }),
      }),
    );
    const rawItems = result.Items ?? [];
    const items = rawItems.map(toMessageJob);
    const nextCursor = encodeCursor(result.LastEvaluatedKey as Record<string, unknown> | undefined);
    const resolvedNextCursor = nextCursor ?? EMPTY_STRING;
    const hasNextCursor = resolvedNextCursor.length > 0;
    return {
      items,
      ...(hasNextCursor ? { nextCursor: resolvedNextCursor } : {}),
    };
  }

  private async updateError(
    messageId: string,
    error: JobError,
    updatedAt: string,
    status: MessageJob['status'],
  ): Promise<boolean> {
    return this.updateJob(
      messageId,
      UPDATE_ERROR,
      { [STATUS_NAME]: STATUS_ATTRIBUTE },
      {
        [STATUS_VALUE]: status,
        [UPDATED_VALUE]: updatedAt,
        [ERROR_CODE_VALUE]: error.code,
        [ERROR_MESSAGE_VALUE]: error.message,
      },
    );
  }

  private async updateJob(
    messageId: string,
    updateExpression: string,
    names: Record<string, string>,
    values: Record<string, unknown>,
    conditionExpression: string = JOB_EXISTS_CONDITION,
    conditionNames: Record<string, string> = {},
    conditionValues: Record<string, unknown> = {},
  ): Promise<boolean> {
    try {
      await this.documentClient.send(
        new UpdateCommand({
          TableName: JOBS_TABLE_NAME,
          Key: { messageId },
          UpdateExpression: updateExpression,
          ConditionExpression: conditionExpression,
          ExpressionAttributeNames: { ...names, ...conditionNames },
          ExpressionAttributeValues: { ...values, ...conditionValues },
        }),
      );
      return true;
    } catch (error) {
      const isConditionalFailure = error instanceof ConditionalCheckFailedException;
      if (isConditionalFailure) {
        return false;
      }
      throw error;
    }
  }
}
