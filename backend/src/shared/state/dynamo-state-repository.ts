import {
  ConditionalCheckFailedException,
  TransactionCanceledException,
} from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type { TransactWriteItem } from '@aws-sdk/lib-dynamodb';
import {
  MILLISECONDS_PER_SECOND,
  STATE_ATTRIBUTE_CREATED_AT,
  STATE_ATTRIBUTE_EXPIRES_AT,
  STATE_ATTRIBUTE_OWNER_ID,
  STATE_ATTRIBUTE_PK,
  STATE_ATTRIBUTE_SK,
  STATE_ATTRIBUTE_TTL,
  TYPEOF_NUMBER,
} from '@/shared/core/constants';
import { STATE_TABLE_NAME } from '@/shared/core/env';
import { getDocumentClient } from '@/shared/db/client';
import type { StateRepository } from '@/shared/state/state-repository';
import type {
  AcquireLockInput,
  CounterKey,
  CounterReservation,
  CounterReservationResult,
  StateIndexQuery,
  StateRecord,
} from '@/shared/state/types';

const PUT_IF_ABSENT_CONDITION = 'attribute_not_exists(pk)';
const LOCK_ACQUIRE_CONDITION = 'attribute_not_exists(pk) OR expiresAt < :now';
const LOCK_RELEASE_CONDITION = 'ownerId = :ownerId';
const NOW_VALUE = ':now';
const OWNER_VALUE = ':ownerId';
const PK_VALUE = ':pk';
const PK_NAME = '#pk';
const PK_CONDITION = '#pk = :pk';
const INVALID_STATE_ITEM = 'Item de state inválido';
const COUNTER_ATTRIBUTE = 'count';
const COUNTER_NAME = '#count';
const TTL_NAME = '#ttl';
const COUNTER_VALUE = ':one';
const COUNTER_DECREMENT_VALUE = ':minusOne';
const RELEASE_COUNTER_EXPRESSION = `ADD ${COUNTER_NAME} ${COUNTER_DECREMENT_VALUE}`;
const RELEASE_COUNTER_CONDITION = `${COUNTER_NAME} = :expectedCount`;
const TTL_VALUE = ':ttl';
const INCREMENT_EXPRESSION = `SET ${TTL_NAME} = ${TTL_VALUE} ADD ${COUNTER_NAME} ${COUNTER_VALUE}`;
const RESERVE_COUNTER_CONDITION = `attribute_not_exists(${COUNTER_NAME}) OR ${COUNTER_NAME} < :limit`;
const LIMIT_VALUE = ':limit';
const RELEASE_COUNTER_EXISTS_CONDITION = `attribute_exists(${COUNTER_NAME})`;
const STATE_LIST_DEFAULT_LIMIT = 50;

function toStateRecordFromUnknown(item: unknown): StateRecord {
  return toStateRecord(item as Record<string, unknown>);
}

function toStateRecord(item: Record<string, unknown>): StateRecord {
  const {
    [STATE_ATTRIBUTE_PK]: pk,
    [STATE_ATTRIBUTE_SK]: sk,
    [STATE_ATTRIBUTE_TTL]: ttl,
    ...value
  } = item;
  const isValid = typeof pk === 'string' && typeof sk === 'string';
  const isInvalid = !isValid;
  if (isInvalid) {
    throw new Error(INVALID_STATE_ITEM);
  }
  const ttlValue: number | null = typeof ttl === TYPEOF_NUMBER ? Number(ttl) : null;
  const hasTtl = ttlValue !== null;
  const resolvedTtl = ttlValue ?? 0;
  return {
    pk,
    sk,
    value,
    ...(hasTtl ? { ttl: resolvedTtl } : {}),
  };
}

function toReserveCounterItem(entry: CounterReservation): TransactWriteItem {
  return {
    Update: {
      TableName: STATE_TABLE_NAME,
      Key: {
        [STATE_ATTRIBUTE_PK]: entry.pk,
        [STATE_ATTRIBUTE_SK]: entry.sk,
      },
      UpdateExpression: INCREMENT_EXPRESSION,
      ConditionExpression: RESERVE_COUNTER_CONDITION,
      ExpressionAttributeNames: {
        [COUNTER_NAME]: COUNTER_ATTRIBUTE,
        [TTL_NAME]: STATE_ATTRIBUTE_TTL,
      },
      ExpressionAttributeValues: {
        [COUNTER_VALUE]: 1,
        [LIMIT_VALUE]: entry.limit,
        [TTL_VALUE]: Math.floor(Date.now() / MILLISECONDS_PER_SECOND) + entry.ttlSeconds,
      },
    },
  };
}

function toReleaseCounterItem(entry: CounterKey): TransactWriteItem {
  return {
    Update: {
      TableName: STATE_TABLE_NAME,
      Key: {
        [STATE_ATTRIBUTE_PK]: entry.pk,
        [STATE_ATTRIBUTE_SK]: entry.sk,
      },
      UpdateExpression: RELEASE_COUNTER_EXPRESSION,
      ConditionExpression: RELEASE_COUNTER_EXISTS_CONDITION,
      ExpressionAttributeNames: {
        [COUNTER_NAME]: COUNTER_ATTRIBUTE,
      },
      ExpressionAttributeValues: {
        [COUNTER_DECREMENT_VALUE]: -1,
      },
    },
  };
}

export class DynamoStateRepository implements StateRepository {
  private readonly documentClient = getDocumentClient();

  async get(pk: string, sk: string): Promise<StateRecord | null> {
    const result = await this.documentClient.send(
      new GetCommand({
        TableName: STATE_TABLE_NAME,
        Key: { [STATE_ATTRIBUTE_PK]: pk, [STATE_ATTRIBUTE_SK]: sk },
      }),
    );
    const item = result.Item;
    const hasItem = item !== undefined;
    const isItemMissing = !hasItem;
    if (isItemMissing) {
      return null;
    }
    return toStateRecord(item as Record<string, unknown>);
  }

  async listByPk(pk: string, maxItems = STATE_LIST_DEFAULT_LIMIT): Promise<readonly StateRecord[]> {
    const records: StateRecord[] = [];
    let startKey: Record<string, unknown> | undefined;
    let shouldContinue = true;
    while (shouldContinue) {
      const result = await this.documentClient.send(
        new QueryCommand({
          TableName: STATE_TABLE_NAME,
          KeyConditionExpression: PK_CONDITION,
          ExpressionAttributeNames: { [PK_NAME]: STATE_ATTRIBUTE_PK },
          ExpressionAttributeValues: { [PK_VALUE]: pk },
          ...(startKey === undefined ? {} : { ExclusiveStartKey: startKey }),
        }),
      );
      const items = result.Items ?? [];
      for (const item of items) {
        const isFull = records.length >= maxItems;
        if (isFull) {
          break;
        }
        records.push(toStateRecord(item));
      }
      const isFull = records.length >= maxItems;
      const lastKey = result.LastEvaluatedKey;
      const hasMorePages = lastKey !== undefined;
      shouldContinue = !isFull && hasMorePages;
      startKey = lastKey;
    }
    return records;
  }

  async listByIndex(query: StateIndexQuery): Promise<readonly StateRecord[]> {
    const names = { [PK_NAME]: query.partitionAttribute, '#range': query.rangeAttribute };
    const values = { [PK_VALUE]: query.partitionValue, ':rangeMax': query.rangeMax };
    const keyCondition = `${PK_CONDITION} AND #range <= :rangeMax`;
    const result = await this.documentClient.send(
      new QueryCommand({
        TableName: STATE_TABLE_NAME,
        IndexName: query.indexName,
        KeyConditionExpression: keyCondition,
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        Limit: query.maxItems,
      }),
    );
    const items = result.Items ?? [];
    return items.map(toStateRecordFromUnknown);
  }

  async put(record: StateRecord): Promise<void> {
    const ttl = record.ttl;
    const hasTtl = ttl !== undefined;
    await this.documentClient.send(
      new PutCommand({
        TableName: STATE_TABLE_NAME,
        Item: {
          [STATE_ATTRIBUTE_PK]: record.pk,
          [STATE_ATTRIBUTE_SK]: record.sk,
          ...record.value,
          ...(hasTtl ? { [STATE_ATTRIBUTE_TTL]: ttl } : {}),
        },
      }),
    );
  }

  async putIfAbsent(record: StateRecord): Promise<boolean> {
    const ttl = record.ttl;
    const hasTtl = ttl !== undefined;
    try {
      await this.documentClient.send(
        new PutCommand({
          TableName: STATE_TABLE_NAME,
          Item: {
            [STATE_ATTRIBUTE_PK]: record.pk,
            [STATE_ATTRIBUTE_SK]: record.sk,
            ...record.value,
            ...(hasTtl ? { [STATE_ATTRIBUTE_TTL]: ttl } : {}),
          },
          ConditionExpression: PUT_IF_ABSENT_CONDITION,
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

  async delete(pk: string, sk: string): Promise<void> {
    await this.documentClient.send(
      new DeleteCommand({
        TableName: STATE_TABLE_NAME,
        Key: { [STATE_ATTRIBUTE_PK]: pk, [STATE_ATTRIBUTE_SK]: sk },
      }),
    );
  }

  async deleteByPk(pk: string): Promise<number> {
    let startKey: Record<string, unknown> | undefined;
    let deleted = 0;
    let hasMore = true;
    while (hasMore) {
      const result = await this.documentClient.send(
        new QueryCommand({
          TableName: STATE_TABLE_NAME,
          KeyConditionExpression: PK_CONDITION,
          ExpressionAttributeNames: { [PK_NAME]: STATE_ATTRIBUTE_PK },
          ExpressionAttributeValues: { [PK_VALUE]: pk },
          ...(startKey === undefined ? {} : { ExclusiveStartKey: startKey }),
        }),
      );
      const items = result.Items ?? [];
      for (const rawItem of items) {
        const item = rawItem as Record<string, unknown>;
        const sk = item[STATE_ATTRIBUTE_SK];
        const hasSk = typeof sk === 'string' && sk.length > 0;
        if (hasSk) {
          await this.documentClient.send(
            new DeleteCommand({
              TableName: STATE_TABLE_NAME,
              Key: { [STATE_ATTRIBUTE_PK]: pk, [STATE_ATTRIBUTE_SK]: sk },
            }),
          );
          deleted += 1;
        }
      }
      startKey = result.LastEvaluatedKey as Record<string, unknown> | undefined;
      hasMore = startKey !== undefined;
    }
    return deleted;
  }

  async acquireLock(input: AcquireLockInput): Promise<boolean> {
    try {
      await this.documentClient.send(
        new PutCommand({
          TableName: STATE_TABLE_NAME,
          Item: {
            [STATE_ATTRIBUTE_PK]: input.pk,
            [STATE_ATTRIBUTE_SK]: input.sk,
            [STATE_ATTRIBUTE_OWNER_ID]: input.ownerId,
            [STATE_ATTRIBUTE_CREATED_AT]: input.now,
            [STATE_ATTRIBUTE_EXPIRES_AT]: input.expiresAt,
          },
          ConditionExpression: LOCK_ACQUIRE_CONDITION,
          ExpressionAttributeValues: { [NOW_VALUE]: input.now },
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

  async incrementCounter(pk: string, sk: string, ttlSeconds: number): Promise<number> {
    const expiresAt = Math.floor(Date.now() / MILLISECONDS_PER_SECOND) + ttlSeconds;
    const result = await this.documentClient.send(
      new UpdateCommand({
        TableName: STATE_TABLE_NAME,
        Key: { [STATE_ATTRIBUTE_PK]: pk, [STATE_ATTRIBUTE_SK]: sk },
        UpdateExpression: INCREMENT_EXPRESSION,
        ExpressionAttributeNames: {
          [COUNTER_NAME]: COUNTER_ATTRIBUTE,
          [TTL_NAME]: STATE_ATTRIBUTE_TTL,
        },
        ExpressionAttributeValues: {
          [COUNTER_VALUE]: 1,
          [TTL_VALUE]: expiresAt,
        },
        ReturnValues: 'ALL_NEW',
      }),
    );
    const attributes = result.Attributes as Record<string, unknown> | undefined;
    const count = attributes?.[COUNTER_ATTRIBUTE];
    const isCountNumber = typeof count === TYPEOF_NUMBER;
    return isCountNumber ? Number(count) : 0;
  }

  async reserveCounters(entries: readonly CounterReservation[]): Promise<CounterReservationResult> {
    const hasNoEntries = entries.length === 0;
    if (hasNoEntries) {
      return { reserved: true };
    }
    const transactItems = entries.map(toReserveCounterItem);
    try {
      await this.documentClient.send(new TransactWriteCommand({ TransactItems: transactItems }));
      return { reserved: true };
    } catch (error) {
      const isCanceled = error instanceof TransactionCanceledException;
      if (isCanceled) {
        return { reserved: false };
      }
      throw error;
    }
  }

  async releaseCounters(entries: readonly CounterKey[]): Promise<void> {
    const hasNoEntries = entries.length === 0;
    if (hasNoEntries) {
      return;
    }
    const transactItems = entries.map(toReleaseCounterItem);
    try {
      await this.documentClient.send(new TransactWriteCommand({ TransactItems: transactItems }));
    } catch (error) {
      const isCanceled = error instanceof TransactionCanceledException;
      const shouldRethrow = !isCanceled;
      if (shouldRethrow) {
        throw error;
      }
    }
  }

  async releaseCounter(pk: string, sk: string, expectedCount: number): Promise<void> {
    try {
      await this.documentClient.send(
        new UpdateCommand({
          TableName: STATE_TABLE_NAME,
          Key: { [STATE_ATTRIBUTE_PK]: pk, [STATE_ATTRIBUTE_SK]: sk },
          UpdateExpression: RELEASE_COUNTER_EXPRESSION,
          ConditionExpression: RELEASE_COUNTER_CONDITION,
          ExpressionAttributeNames: { [COUNTER_NAME]: COUNTER_ATTRIBUTE },
          ExpressionAttributeValues: {
            [COUNTER_DECREMENT_VALUE]: -1,
            ':expectedCount': expectedCount,
          },
        }),
      );
    } catch (error) {
      const isConditionalFailure = error instanceof ConditionalCheckFailedException;
      if (isConditionalFailure) {
        return;
      }
      throw error;
    }
  }

  async releaseLock(pk: string, sk: string, ownerId: string): Promise<void> {
    try {
      await this.documentClient.send(
        new DeleteCommand({
          TableName: STATE_TABLE_NAME,
          Key: { [STATE_ATTRIBUTE_PK]: pk, [STATE_ATTRIBUTE_SK]: sk },
          ConditionExpression: LOCK_RELEASE_CONDITION,
          ExpressionAttributeValues: { [OWNER_VALUE]: ownerId },
        }),
      );
    } catch (error) {
      const isConditionalFailure = error instanceof ConditionalCheckFailedException;
      if (isConditionalFailure) {
        return;
      }
      throw error;
    }
  }
}
