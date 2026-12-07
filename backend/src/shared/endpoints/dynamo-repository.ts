import {
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  ENDPOINT_PK_PREFIX,
  ENDPOINT_REQUEST_TTL_SECONDS,
  ENDPOINT_SK,
  ENDPOINT_SLUG_PK_PREFIX,
  ENDPOINT_SLUG_SK,
  BASE64_ENCODING,
  MILLISECONDS_PER_SECOND,
  UTF8_ENCODING,
} from '@/shared/core/constants';
import { ENDPOINTS_TABLE_NAME, ENDPOINT_REQUESTS_TABLE_NAME } from '@/shared/core/env';
import { getDocumentClient } from '@/shared/db/client';
import { EndpointExistsError } from '@/shared/endpoints/errors';
import type {
  EndpointRecord,
  EndpointRepository,
  EndpointRequestPage,
  EndpointRequestRecord,
} from '@/shared/endpoints/types';

const PK_FIELD = 'pk';
const SK_FIELD = 'sk';
const ENDPOINT_ID_FIELD = 'endpointId';
const SLUG_FIELD = 'slug';
const REQUEST_ID_FIELD = 'requestId';
const ENDPOINT_LIST_CONDITION = '#sk = :sk';
const SK_NAME = '#sk';
const PK_NOT_EXISTS_CONDITION = 'attribute_not_exists(pk)';
const PK_EXISTS_CONDITION = 'attribute_exists(pk)';
const SLUG_LOOKUP_PK = (slug: string): string => `${ENDPOINT_SLUG_PK_PREFIX}${slug}`;
const ENDPOINT_PK = (endpointId: string): string => `${ENDPOINT_PK_PREFIX}${endpointId}`;

function endpointKey(endpointId: string): Record<string, string> {
  return { [PK_FIELD]: ENDPOINT_PK(endpointId), [SK_FIELD]: ENDPOINT_SK };
}

function slugKey(slug: string): Record<string, string> {
  return { [PK_FIELD]: SLUG_LOOKUP_PK(slug), [SK_FIELD]: ENDPOINT_SLUG_SK };
}

function requestTtl(): number {
  return Math.floor(Date.now() / MILLISECONDS_PER_SECOND) + ENDPOINT_REQUEST_TTL_SECONDS;
}

function isEndpointField([key]: [string, unknown]): boolean {
  const isPk = key === PK_FIELD;
  const isSk = key === SK_FIELD;
  const isStorageKey = isPk || isSk;
  const isEndpointValue = !isStorageKey;
  return isEndpointValue;
}

function toEndpoint(item: Record<string, unknown>): EndpointRecord {
  return Object.fromEntries(
    Object.entries(item).filter(isEndpointField),
  ) as unknown as EndpointRecord;
}

function toRequest(item: Record<string, unknown>): EndpointRequestRecord {
  return item as unknown as EndpointRequestRecord;
}

function encodeCursor(key: Record<string, unknown> | undefined): string | undefined {
  const hasKey = key !== undefined;
  const isKeyMissing = !hasKey;
  if (isKeyMissing) return undefined;
  return Buffer.from(JSON.stringify(key), UTF8_ENCODING).toString(BASE64_ENCODING);
}

function decodeCursor(cursor: string | undefined): Record<string, unknown> | undefined {
  const hasCursor = cursor !== undefined && cursor.length > 0;
  const isCursorMissing = !hasCursor;
  if (isCursorMissing) return undefined;
  return JSON.parse(Buffer.from(cursor, BASE64_ENCODING).toString(UTF8_ENCODING)) as Record<
    string,
    unknown
  >;
}

export class DynamoEndpointRepository implements EndpointRepository {
  private readonly documentClient = getDocumentClient();

  async create(record: EndpointRecord): Promise<void> {
    const item = {
      [PK_FIELD]: ENDPOINT_PK(record.endpointId),
      [SK_FIELD]: ENDPOINT_SK,
      ...record,
    };
    const slugItem = {
      [PK_FIELD]: SLUG_LOOKUP_PK(record.slug),
      [SK_FIELD]: ENDPOINT_SLUG_SK,
      [ENDPOINT_ID_FIELD]: record.endpointId,
    };
    try {
      await this.documentClient.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: ENDPOINTS_TABLE_NAME,
                Item: item,
                ConditionExpression: PK_NOT_EXISTS_CONDITION,
              },
            },
            {
              Put: {
                TableName: ENDPOINTS_TABLE_NAME,
                Item: slugItem,
                ConditionExpression: PK_NOT_EXISTS_CONDITION,
              },
            },
          ],
        }),
      );
    } catch (error) {
      const isCanceled = error instanceof TransactionCanceledException;
      if (isCanceled) throw new EndpointExistsError();
      throw error;
    }
  }

  async getBySlug(slug: string): Promise<EndpointRecord | null> {
    const slugResult = await this.documentClient.send(
      new GetCommand({ TableName: ENDPOINTS_TABLE_NAME, Key: slugKey(slug) }),
    );
    const slugItem = slugResult.Item;
    const hasSlugItem = slugItem !== undefined;
    const isSlugItemMissing = !hasSlugItem;
    if (isSlugItemMissing) return null;
    const endpointId: unknown = slugItem[ENDPOINT_ID_FIELD];
    const hasEndpointId = typeof endpointId === 'string' && endpointId.length > 0;
    const isEndpointIdMissing = !hasEndpointId;
    if (isEndpointIdMissing) return null;
    return this.getById(endpointId);
  }

  async getById(endpointId: string): Promise<EndpointRecord | null> {
    const result = await this.documentClient.send(
      new GetCommand({ TableName: ENDPOINTS_TABLE_NAME, Key: endpointKey(endpointId) }),
    );
    const item = result.Item as Record<string, unknown> | undefined;
    const hasItem = item !== undefined;
    return hasItem ? toEndpoint(item) : null;
  }

  async list(): Promise<readonly EndpointRecord[]> {
    const result = await this.documentClient.send(
      new ScanCommand({
        TableName: ENDPOINTS_TABLE_NAME,
        FilterExpression: ENDPOINT_LIST_CONDITION,
        ExpressionAttributeNames: { [SK_NAME]: SK_FIELD },
        ExpressionAttributeValues: { ':sk': ENDPOINT_SK },
      }),
    );
    const items = result.Items ?? [];
    return items.map(toEndpoint);
  }

  async update(record: EndpointRecord): Promise<EndpointRecord | null> {
    const result = await this.documentClient.send(
      new UpdateCommand({
        TableName: ENDPOINTS_TABLE_NAME,
        Key: endpointKey(record.endpointId),
        UpdateExpression:
          'SET #name = :name, #slug = :slug, #enabled = :enabled, #authMode = :authMode, #authTokenHash = :authTokenHash, #authTokenPrefix = :authTokenPrefix, #rateLimitPerMinute = :rateLimitPerMinute, #requiredPaths = :requiredPaths, #mapping = :mapping, #envs = :envs, #webhooks = :webhooks, #conditions = :conditions, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#name': 'name',
          '#slug': SLUG_FIELD,
          '#enabled': 'enabled',
          '#authMode': 'authMode',
          '#authTokenHash': 'authTokenHash',
          '#authTokenPrefix': 'authTokenPrefix',
          '#rateLimitPerMinute': 'rateLimitPerMinute',
          '#requiredPaths': 'requiredPaths',
          '#mapping': 'mapping',
          '#envs': 'envs',
          '#webhooks': 'webhooks',
          '#conditions': 'conditions',
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':name': record.name,
          ':slug': record.slug,
          ':enabled': record.enabled,
          ':authMode': record.authMode,
          ':authTokenHash': record.authTokenHash,
          ':authTokenPrefix': record.authTokenPrefix,
          ':rateLimitPerMinute': record.rateLimitPerMinute,
          ':requiredPaths': record.requiredPaths,
          ':mapping': record.mapping,
          ':envs': record.envs ?? {},
          ':webhooks': record.webhooks ?? [],
          ':conditions': record.conditions,
          ':updatedAt': record.updatedAt,
        },
        ConditionExpression: PK_EXISTS_CONDITION,
        ReturnValues: 'ALL_NEW',
      }),
    );
    const item = result.Attributes as Record<string, unknown> | undefined;
    const isItemMissing = item === undefined;
    return isItemMissing ? null : toEndpoint(item);
  }

  async delete(endpointId: string, slug: string): Promise<void> {
    await this.documentClient.send(
      new TransactWriteCommand({
        TransactItems: [
          { Delete: { TableName: ENDPOINTS_TABLE_NAME, Key: endpointKey(endpointId) } },
          { Delete: { TableName: ENDPOINTS_TABLE_NAME, Key: slugKey(slug) } },
        ],
      }),
    );
  }

  async putRequest(record: EndpointRequestRecord): Promise<void> {
    await this.documentClient.send(
      new PutCommand({
        TableName: ENDPOINT_REQUESTS_TABLE_NAME,
        Item: {
          ...record,
          [ENDPOINT_ID_FIELD]: record.endpointId,
          [REQUEST_ID_FIELD]: record.requestId,
          ttl: requestTtl(),
        },
      }),
    );
  }

  async listRequests(
    endpointId: string,
    limit: number,
    cursor?: string,
  ): Promise<EndpointRequestPage> {
    const startKey = decodeCursor(cursor);
    const hasStartKey = startKey !== undefined;
    const result = await this.documentClient.send(
      new QueryCommand({
        TableName: ENDPOINT_REQUESTS_TABLE_NAME,
        KeyConditionExpression: `${ENDPOINT_ID_FIELD} = :endpointId`,
        ExpressionAttributeValues: { ':endpointId': endpointId },
        ScanIndexForward: false,
        Limit: limit,
        ...(hasStartKey ? { ExclusiveStartKey: startKey } : {}),
      }),
    );
    const items = result.Items ?? [];
    const nextCursor = encodeCursor(result.LastEvaluatedKey as Record<string, unknown> | undefined);
    const hasNextCursor = nextCursor !== undefined;
    return {
      items: items.map(toRequest),
      ...(hasNextCursor ? { nextCursor } : {}),
    };
  }
}
