import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { ApiKeyRepository } from '@/shared/api-keys/repository';
import type { ApiKeyRecord } from '@/shared/api-keys/types';
import { API_KEYS_OWNER_CREATED_AT_INDEX } from '@/shared/core/constants';
import { API_KEYS_TABLE_NAME } from '@/shared/core/env';
import { getDocumentClient } from '@/shared/db/client';

const OWNER_INDEX_CONDITION = '#ownerId = :ownerId';
const OWNER_NAME = '#ownerId';
const OWNER_VALUE = ':ownerId';
const USED_AT_VALUE = ':usedAt';
const REVOKED_AT_VALUE = ':revokedAt';
const UPDATE_USED_AT = 'SET lastUsedAt = :usedAt';
const UPDATE_REVOKED_AT = 'SET revokedAt = :revokedAt';
const EXISTING_AND_NOT_REVOKED = 'attribute_exists(tokenHash) AND attribute_not_exists(revokedAt)';
const EXISTING_TOKEN = 'attribute_exists(tokenHash)';

function toApiKeyRecord(item: Record<string, unknown>): ApiKeyRecord {
  return item as unknown as ApiKeyRecord;
}

export class DynamoApiKeyRepository implements ApiKeyRepository {
  private readonly documentClient = getDocumentClient();

  async put(record: ApiKeyRecord): Promise<void> {
    await this.documentClient.send(
      new PutCommand({
        TableName: API_KEYS_TABLE_NAME,
        Item: record,
      }),
    );
  }

  async getByHash(tokenHash: string): Promise<ApiKeyRecord | null> {
    const result = await this.documentClient.send(
      new GetCommand({
        TableName: API_KEYS_TABLE_NAME,
        Key: { tokenHash },
      }),
    );
    const item = result.Item;
    const hasItem = item !== undefined;
    const isItemMissing = !hasItem;
    if (isItemMissing) {
      return null;
    }
    return toApiKeyRecord(item as Record<string, unknown>);
  }

  async listByOwner(ownerId: string): Promise<readonly ApiKeyRecord[]> {
    const items: ApiKeyRecord[] = [];
    let startKey: Record<string, unknown> | undefined;
    let hasMore = true;
    while (hasMore) {
      const result = await this.documentClient.send(
        new QueryCommand({
          TableName: API_KEYS_TABLE_NAME,
          IndexName: API_KEYS_OWNER_CREATED_AT_INDEX,
          KeyConditionExpression: OWNER_INDEX_CONDITION,
          ExpressionAttributeNames: { [OWNER_NAME]: 'ownerId' },
          ExpressionAttributeValues: { [OWNER_VALUE]: ownerId },
          ScanIndexForward: false,
          ...(startKey === undefined ? {} : { ExclusiveStartKey: startKey }),
        }),
      );
      const pageItems = result.Items ?? [];
      for (const item of pageItems) {
        items.push(toApiKeyRecord(item as Record<string, unknown>));
      }
      startKey = result.LastEvaluatedKey as Record<string, unknown> | undefined;
      hasMore = startKey !== undefined;
    }
    return items;
  }

  async markUsed(tokenHash: string, usedAt: string): Promise<void> {
    await this.documentClient.send(
      new UpdateCommand({
        TableName: API_KEYS_TABLE_NAME,
        Key: { tokenHash },
        UpdateExpression: UPDATE_USED_AT,
        ConditionExpression: EXISTING_AND_NOT_REVOKED,
        ExpressionAttributeValues: { [USED_AT_VALUE]: usedAt },
      }),
    );
  }

  async revoke(tokenHash: string, revokedAt: string): Promise<void> {
    await this.documentClient.send(
      new UpdateCommand({
        TableName: API_KEYS_TABLE_NAME,
        Key: { tokenHash },
        UpdateExpression: UPDATE_REVOKED_AT,
        ConditionExpression: EXISTING_TOKEN,
        ExpressionAttributeValues: { [REVOKED_AT_VALUE]: revokedAt },
      }),
    );
  }
}
