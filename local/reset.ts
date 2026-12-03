import { DeleteTableCommand, ResourceNotFoundException } from '@aws-sdk/client-dynamodb';
import { PurgeQueueCommand, QueueDoesNotExist } from '@aws-sdk/client-sqs';
import {
  API_KEYS_TABLE_NAME,
  AUDIT_TABLE_NAME,
  DLQ_URL,
  ENDPOINT_REQUESTS_TABLE_NAME,
  ENDPOINTS_TABLE_NAME,
  JOBS_TABLE_NAME,
  OUTBOUND_QUEUE_URL,
  STATE_TABLE_NAME,
} from '@/shared/core/env';
import { getDynamoDbClient } from '@/shared/db/client';
import { getSqsClient } from '@/shared/queue/client';

const RESET_MESSAGE = 'Tabelas removidas e filas esvaziadas.';
const ERROR_MESSAGE = 'Falha ao resetar a infraestrutura local.';

const tableNames = [
  JOBS_TABLE_NAME,
  STATE_TABLE_NAME,
  API_KEYS_TABLE_NAME,
  AUDIT_TABLE_NAME,
  ENDPOINTS_TABLE_NAME,
  ENDPOINT_REQUESTS_TABLE_NAME,
];
const queueUrls = [OUTBOUND_QUEUE_URL, DLQ_URL];

const dynamo = getDynamoDbClient();
const sqs = getSqsClient();

async function deleteTableIfExists(tableName: string): Promise<void> {
  try {
    await dynamo.send(new DeleteTableCommand({ TableName: tableName }));
  } catch (error) {
    const isMissing = error instanceof ResourceNotFoundException;
    if (isMissing) {
      return;
    }
    throw error;
  }
}

async function purgeQueueIfExists(queueUrl: string): Promise<void> {
  try {
    await sqs.send(new PurgeQueueCommand({ QueueUrl: queueUrl }));
  } catch (error) {
    const isMissing = error instanceof QueueDoesNotExist;
    if (isMissing) {
      return;
    }
    throw error;
  }
}

async function main(): Promise<void> {
  for (const tableName of tableNames) {
    await deleteTableIfExists(tableName);
  }
  for (const queueUrl of queueUrls) {
    const hasQueueUrl = queueUrl.length > 0;
    if (hasQueueUrl) {
      await purgeQueueIfExists(queueUrl);
    }
  }
  console.log(RESET_MESSAGE);
}

const handleError = (error: unknown): void => {
  const isError = error instanceof Error;
  const message = isError ? error.message : String(error);
  console.error(ERROR_MESSAGE, message);
  process.exitCode = 1;
};

void main().catch(handleError);
