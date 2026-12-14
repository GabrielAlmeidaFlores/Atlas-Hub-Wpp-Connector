import {
  CreateTableCommand,
  DescribeTableCommand,
  DescribeTimeToLiveCommand,
  ResourceNotFoundException,
  UpdateTimeToLiveCommand,
  waitUntilTableExists,
  type CreateTableCommandInput,
} from '@aws-sdk/client-dynamodb';
import {
  CreateQueueCommand,
  GetQueueAttributesCommand,
  GetQueueUrlCommand,
  QueueDoesNotExist,
  SetQueueAttributesCommand,
  type QueueAttributeName,
} from '@aws-sdk/client-sqs';
import {
  API_KEYS_OWNER_CREATED_AT_INDEX,
  AUDIT_ACTOR_CREATED_AT_INDEX,
  DYNAMODB_BILLING_MODE,
  DYNAMODB_TTL_ATTRIBUTE,
  DYNAMODB_WAIT_MAX_SECONDS,
  DLQ_QUEUE_PREFIX,
  JOBS_PROVIDER_MESSAGE_ID_INDEX,
  JOBS_STATUS_CREATED_AT_INDEX,
  JOBS_STATUS_UPDATED_AT_INDEX,
  OUTBOUND_QUEUE_PREFIX,
  SQS_CONTENT_DEDUP_ATTRIBUTE,
  SQS_FALSE,
  SQS_FIFO_ATTRIBUTE,
  SQS_MAX_RECEIVE_COUNT,
  SQS_MESSAGE_RETENTION_SECONDS,
  SQS_QUEUE_ARN_ATTRIBUTE,
  SQS_REDRIVE_ATTRIBUTE,
  SQS_RETENTION_ATTRIBUTE,
  SQS_TRUE,
  SQS_VISIBILITY_ATTRIBUTE,
  SQS_VISIBILITY_TIMEOUT_SECONDS,
  WEBHOOK_DLQ_QUEUE_PREFIX,
  WEBHOOK_MAX_RECEIVE_COUNT,
  WEBHOOK_OUTBOX_INDEX_NAME,
  WEBHOOK_OUTBOX_PARTITION_ATTRIBUTE,
  WEBHOOK_OUTBOX_RANGE_ATTRIBUTE,
  WEBHOOK_QUEUE_PREFIX,
} from '@/shared/core/constants';
import {
  API_KEYS_TABLE_NAME,
  AUDIT_TABLE_NAME,
  DLQ_URL,
  ENDPOINT_REQUESTS_TABLE_NAME,
  ENDPOINTS_TABLE_NAME,
  JOBS_TABLE_NAME,
  OUTBOUND_QUEUE_URL,
  STATE_TABLE_NAME,
  WEBHOOK_DLQ_URL,
  WEBHOOK_QUEUE_URL,
  queueName,
} from '@/shared/core/env';
import { getDynamoDbClient } from '@/shared/db/client';
import { getSqsClient } from '@/shared/queue/client';

const ATTR_MESSAGE_ID = 'messageId';
const ATTR_STATUS = 'status';
const ATTR_CREATED_AT = 'createdAt';
const ATTR_UPDATED_AT = 'updatedAt';
const ATTR_PROVIDER_MESSAGE_ID = 'providerMessageId';
const ATTR_PK = 'pk';
const ATTR_SK = 'sk';
const ATTR_TOKEN_HASH = 'tokenHash';
const ATTR_OWNER_ID = 'ownerId';
const ATTR_AUDIT_ID = 'auditId';
const ATTR_ACTOR_ID = 'actorId';
const ATTR_ENDPOINT_ID = 'endpointId';
const ATTR_REQUEST_ID = 'requestId';
const ATTR_TYPE_STRING = 'S';
const KEY_TYPE_HASH = 'HASH';
const KEY_TYPE_RANGE = 'RANGE';
const PROJECTION_ALL = 'ALL';
const READY_MESSAGE = 'Infraestrutura local criada/validada.';
const ERROR_MESSAGE = 'Falha ao preparar a infraestrutura local.';
const QUEUE_URL_MISSING = 'A fila foi criada sem QueueUrl.';
const DLQ_ARN_MISSING = 'A DLQ não retornou QueueArn.';
const TTL_STATUS_ENABLED = 'ENABLED';

type TableDefinition = CreateTableCommandInput & { readonly TableName: string };

const dynamo = getDynamoDbClient();
const sqs = getSqsClient();

async function tableExists(tableName: string): Promise<boolean> {
  try {
    await dynamo.send(new DescribeTableCommand({ TableName: tableName }));
    return true;
  } catch (error) {
    const isMissing = error instanceof ResourceNotFoundException;
    if (isMissing) {
      return false;
    }
    throw error;
  }
}

async function enableTtl(tableName: string): Promise<void> {
  const current = await dynamo.send(new DescribeTimeToLiveCommand({ TableName: tableName }));
  const status = current.TimeToLiveDescription?.TimeToLiveStatus;
  const isEnabled = status === TTL_STATUS_ENABLED;
  if (isEnabled) {
    return;
  }
  await dynamo.send(
    new UpdateTimeToLiveCommand({
      TableName: tableName,
      TimeToLiveSpecification: { Enabled: true, AttributeName: DYNAMODB_TTL_ATTRIBUTE },
    }),
  );
}

async function createTableIfMissing(input: TableDefinition): Promise<void> {
  const exists = await tableExists(input.TableName);
  if (exists) {
    return;
  }
  await dynamo.send(new CreateTableCommand(input));
  await waitUntilTableExists(
    { client: dynamo, maxWaitTime: DYNAMODB_WAIT_MAX_SECONDS },
    { TableName: input.TableName },
  );
}

const jobsTable: TableDefinition = {
  TableName: JOBS_TABLE_NAME,
  BillingMode: DYNAMODB_BILLING_MODE,
  AttributeDefinitions: [
    { AttributeName: ATTR_MESSAGE_ID, AttributeType: ATTR_TYPE_STRING },
    { AttributeName: ATTR_STATUS, AttributeType: ATTR_TYPE_STRING },
    { AttributeName: ATTR_CREATED_AT, AttributeType: ATTR_TYPE_STRING },
    { AttributeName: ATTR_UPDATED_AT, AttributeType: ATTR_TYPE_STRING },
    { AttributeName: ATTR_PROVIDER_MESSAGE_ID, AttributeType: ATTR_TYPE_STRING },
  ],
  KeySchema: [{ AttributeName: ATTR_MESSAGE_ID, KeyType: KEY_TYPE_HASH }],
  GlobalSecondaryIndexes: [
    {
      IndexName: JOBS_STATUS_CREATED_AT_INDEX,
      KeySchema: [
        { AttributeName: ATTR_STATUS, KeyType: KEY_TYPE_HASH },
        { AttributeName: ATTR_CREATED_AT, KeyType: KEY_TYPE_RANGE },
      ],
      Projection: { ProjectionType: PROJECTION_ALL },
    },
    {
      IndexName: JOBS_STATUS_UPDATED_AT_INDEX,
      KeySchema: [
        { AttributeName: ATTR_STATUS, KeyType: KEY_TYPE_HASH },
        { AttributeName: ATTR_UPDATED_AT, KeyType: KEY_TYPE_RANGE },
      ],
      Projection: { ProjectionType: PROJECTION_ALL },
    },
    {
      IndexName: JOBS_PROVIDER_MESSAGE_ID_INDEX,
      KeySchema: [{ AttributeName: ATTR_PROVIDER_MESSAGE_ID, KeyType: KEY_TYPE_HASH }],
      Projection: { ProjectionType: PROJECTION_ALL },
    },
  ],
};

const stateTable: TableDefinition = {
  TableName: STATE_TABLE_NAME,
  BillingMode: DYNAMODB_BILLING_MODE,
  AttributeDefinitions: [
    { AttributeName: ATTR_PK, AttributeType: ATTR_TYPE_STRING },
    { AttributeName: ATTR_SK, AttributeType: ATTR_TYPE_STRING },
    { AttributeName: WEBHOOK_OUTBOX_PARTITION_ATTRIBUTE, AttributeType: ATTR_TYPE_STRING },
    { AttributeName: WEBHOOK_OUTBOX_RANGE_ATTRIBUTE, AttributeType: ATTR_TYPE_STRING },
  ],
  KeySchema: [
    { AttributeName: ATTR_PK, KeyType: KEY_TYPE_HASH },
    { AttributeName: ATTR_SK, KeyType: KEY_TYPE_RANGE },
  ],
  GlobalSecondaryIndexes: [
    {
      IndexName: WEBHOOK_OUTBOX_INDEX_NAME,
      KeySchema: [
        { AttributeName: WEBHOOK_OUTBOX_PARTITION_ATTRIBUTE, KeyType: KEY_TYPE_HASH },
        { AttributeName: WEBHOOK_OUTBOX_RANGE_ATTRIBUTE, KeyType: KEY_TYPE_RANGE },
      ],
      Projection: { ProjectionType: PROJECTION_ALL },
    },
  ],
};

const apiKeysTable: TableDefinition = {
  TableName: API_KEYS_TABLE_NAME,
  BillingMode: DYNAMODB_BILLING_MODE,
  AttributeDefinitions: [
    { AttributeName: ATTR_TOKEN_HASH, AttributeType: ATTR_TYPE_STRING },
    { AttributeName: ATTR_OWNER_ID, AttributeType: ATTR_TYPE_STRING },
    { AttributeName: ATTR_CREATED_AT, AttributeType: ATTR_TYPE_STRING },
  ],
  KeySchema: [{ AttributeName: ATTR_TOKEN_HASH, KeyType: KEY_TYPE_HASH }],
  GlobalSecondaryIndexes: [
    {
      IndexName: API_KEYS_OWNER_CREATED_AT_INDEX,
      KeySchema: [
        { AttributeName: ATTR_OWNER_ID, KeyType: KEY_TYPE_HASH },
        { AttributeName: ATTR_CREATED_AT, KeyType: KEY_TYPE_RANGE },
      ],
      Projection: { ProjectionType: PROJECTION_ALL },
    },
  ],
};

const endpointsTable: TableDefinition = {
  TableName: ENDPOINTS_TABLE_NAME,
  BillingMode: DYNAMODB_BILLING_MODE,
  AttributeDefinitions: [
    { AttributeName: ATTR_PK, AttributeType: ATTR_TYPE_STRING },
    { AttributeName: ATTR_SK, AttributeType: ATTR_TYPE_STRING },
  ],
  KeySchema: [
    { AttributeName: ATTR_PK, KeyType: KEY_TYPE_HASH },
    { AttributeName: ATTR_SK, KeyType: KEY_TYPE_RANGE },
  ],
};

const endpointRequestsTable: TableDefinition = {
  TableName: ENDPOINT_REQUESTS_TABLE_NAME,
  BillingMode: DYNAMODB_BILLING_MODE,
  AttributeDefinitions: [
    { AttributeName: ATTR_ENDPOINT_ID, AttributeType: ATTR_TYPE_STRING },
    { AttributeName: ATTR_REQUEST_ID, AttributeType: ATTR_TYPE_STRING },
  ],
  KeySchema: [
    { AttributeName: ATTR_ENDPOINT_ID, KeyType: KEY_TYPE_HASH },
    { AttributeName: ATTR_REQUEST_ID, KeyType: KEY_TYPE_RANGE },
  ],
};

const auditTable: TableDefinition = {
  TableName: AUDIT_TABLE_NAME,
  BillingMode: DYNAMODB_BILLING_MODE,
  AttributeDefinitions: [
    { AttributeName: ATTR_AUDIT_ID, AttributeType: ATTR_TYPE_STRING },
    { AttributeName: ATTR_ACTOR_ID, AttributeType: ATTR_TYPE_STRING },
    { AttributeName: ATTR_CREATED_AT, AttributeType: ATTR_TYPE_STRING },
  ],
  KeySchema: [{ AttributeName: ATTR_AUDIT_ID, KeyType: KEY_TYPE_HASH }],
  GlobalSecondaryIndexes: [
    {
      IndexName: AUDIT_ACTOR_CREATED_AT_INDEX,
      KeySchema: [
        { AttributeName: ATTR_ACTOR_ID, KeyType: KEY_TYPE_HASH },
        { AttributeName: ATTR_CREATED_AT, KeyType: KEY_TYPE_RANGE },
      ],
      Projection: { ProjectionType: PROJECTION_ALL },
    },
  ],
};

async function findQueueUrl(name: string): Promise<string | undefined> {
  try {
    const result = await sqs.send(new GetQueueUrlCommand({ QueueName: name }));
    return result.QueueUrl;
  } catch (error) {
    const isMissing = error instanceof QueueDoesNotExist;
    if (isMissing) {
      return undefined;
    }
    throw error;
  }
}

async function ensureQueue(name: string): Promise<string> {
  const existingUrl = await findQueueUrl(name);
  const hasExistingUrl = existingUrl !== undefined;
  if (hasExistingUrl) {
    return existingUrl;
  }
  const result = await sqs.send(
    new CreateQueueCommand({
      QueueName: name,
      Attributes: {
        [SQS_FIFO_ATTRIBUTE]: SQS_TRUE,
        [SQS_CONTENT_DEDUP_ATTRIBUTE]: SQS_FALSE,
        [SQS_VISIBILITY_ATTRIBUTE]: String(SQS_VISIBILITY_TIMEOUT_SECONDS),
        [SQS_RETENTION_ATTRIBUTE]: String(SQS_MESSAGE_RETENTION_SECONDS),
      },
    }),
  );
  const queueUrl = result.QueueUrl;
  const isQueueUrlMissing = queueUrl === undefined;
  if (isQueueUrlMissing) {
    throw new Error(QUEUE_URL_MISSING);
  }
  return queueUrl;
}

async function configureRedrive(
  outboundUrl: string,
  dlqUrl: string,
  maxReceiveCount: number = SQS_MAX_RECEIVE_COUNT,
): Promise<void> {
  const attributesResult = await sqs.send(
    new GetQueueAttributesCommand({
      QueueUrl: dlqUrl,
      AttributeNames: [SQS_QUEUE_ARN_ATTRIBUTE as QueueAttributeName],
    }),
  );
  const queueArn = attributesResult.Attributes?.[SQS_QUEUE_ARN_ATTRIBUTE];
  const isQueueArnMissing = queueArn === undefined;
  if (isQueueArnMissing) {
    throw new Error(DLQ_ARN_MISSING);
  }
  const redrivePolicy = JSON.stringify({
    deadLetterTargetArn: queueArn,
    maxReceiveCount,
  });
  await sqs.send(
    new SetQueueAttributesCommand({
      QueueUrl: outboundUrl,
      Attributes: { [SQS_REDRIVE_ATTRIBUTE]: redrivePolicy },
    }),
  );
}

async function main(): Promise<void> {
  await createTableIfMissing(jobsTable);
  await createTableIfMissing(stateTable);
  await createTableIfMissing(apiKeysTable);
  await createTableIfMissing(auditTable);
  await createTableIfMissing(endpointsTable);
  await createTableIfMissing(endpointRequestsTable);
  await enableTtl(JOBS_TABLE_NAME);
  await enableTtl(STATE_TABLE_NAME);
  await enableTtl(AUDIT_TABLE_NAME);
  await enableTtl(ENDPOINT_REQUESTS_TABLE_NAME);

  const createdOutboundUrl = await ensureQueue(queueName(OUTBOUND_QUEUE_PREFIX));
  const createdDlqUrl = await ensureQueue(queueName(DLQ_QUEUE_PREFIX));
  const outboundUrl = OUTBOUND_QUEUE_URL.length > 0 ? OUTBOUND_QUEUE_URL : createdOutboundUrl;
  const dlqUrl = DLQ_URL.length > 0 ? DLQ_URL : createdDlqUrl;
  await configureRedrive(outboundUrl, dlqUrl);

  const createdWebhookUrl = await ensureQueue(queueName(WEBHOOK_QUEUE_PREFIX));
  const createdWebhookDlqUrl = await ensureQueue(queueName(WEBHOOK_DLQ_QUEUE_PREFIX));
  const webhookUrl = WEBHOOK_QUEUE_URL.length > 0 ? WEBHOOK_QUEUE_URL : createdWebhookUrl;
  const webhookDlqUrl = WEBHOOK_DLQ_URL.length > 0 ? WEBHOOK_DLQ_URL : createdWebhookDlqUrl;
  await configureRedrive(webhookUrl, webhookDlqUrl, WEBHOOK_MAX_RECEIVE_COUNT);

  console.log(READY_MESSAGE);
}

const handleError = (error: unknown): void => {
  const isError = error instanceof Error;
  const message = isError ? error.message : String(error);
  console.error(ERROR_MESSAGE, message);
  process.exitCode = 1;
};

void main().catch(handleError);
