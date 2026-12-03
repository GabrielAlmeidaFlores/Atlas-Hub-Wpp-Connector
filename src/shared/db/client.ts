import { DynamoDBClient, type DynamoDBClientConfig } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import {
  AWS_ACCESS_KEY_ID,
  AWS_REGION,
  AWS_SECRET_ACCESS_KEY,
  DYNAMODB_ENDPOINT,
  IS_LOCAL,
} from '@/shared/core/env';
import { DYNAMODB_MAX_ATTEMPTS } from '@/shared/core/constants';

function buildDynamoDbClientConfig(): DynamoDBClientConfig {
  const config: DynamoDBClientConfig = {
    region: AWS_REGION,
    maxAttempts: DYNAMODB_MAX_ATTEMPTS,
  };
  const hasEndpoint = DYNAMODB_ENDPOINT.length > 0;
  if (hasEndpoint) {
    config.endpoint = DYNAMODB_ENDPOINT;
  }
  if (IS_LOCAL) {
    config.credentials = {
      accessKeyId: AWS_ACCESS_KEY_ID,
      secretAccessKey: AWS_SECRET_ACCESS_KEY,
    };
  }
  return config;
}

let dynamoDbClient: DynamoDBClient | undefined;
let documentClient: DynamoDBDocumentClient | undefined;

export function getDynamoDbClient(): DynamoDBClient {
  const client = dynamoDbClient ?? new DynamoDBClient(buildDynamoDbClientConfig());
  dynamoDbClient = client;
  return client;
}

export function getDocumentClient(): DynamoDBDocumentClient {
  const client =
    documentClient ??
    DynamoDBDocumentClient.from(getDynamoDbClient(), {
      marshallOptions: { removeUndefinedValues: true },
    });
  documentClient = client;
  return client;
}
