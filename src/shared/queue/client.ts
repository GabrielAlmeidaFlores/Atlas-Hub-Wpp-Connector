import { SQSClient, type SQSClientConfig } from '@aws-sdk/client-sqs';
import {
  AWS_ACCESS_KEY_ID,
  AWS_REGION,
  AWS_SECRET_ACCESS_KEY,
  IS_LOCAL,
  SQS_ENDPOINT,
} from '@/shared/core/env';
import { SQS_MAX_ATTEMPTS } from '@/shared/core/constants';

function buildSqsClientConfig(): SQSClientConfig {
  const config: SQSClientConfig = {
    region: AWS_REGION,
    maxAttempts: SQS_MAX_ATTEMPTS,
  };
  const hasEndpoint = SQS_ENDPOINT.length > 0;
  if (hasEndpoint) {
    config.endpoint = SQS_ENDPOINT;
  }
  if (IS_LOCAL) {
    config.credentials = {
      accessKeyId: AWS_ACCESS_KEY_ID,
      secretAccessKey: AWS_SECRET_ACCESS_KEY,
    };
  }
  return config;
}

let sqsClient: SQSClient | undefined;

export function getSqsClient(): SQSClient {
  const client = sqsClient ?? new SQSClient(buildSqsClientConfig());
  sqsClient = client;
  return client;
}
