import type { SQSBatchItemFailure, SQSEvent, SQSRecord } from 'aws-lambda';
import { createLogger } from '@/shared/core/logger';
import { WEBHOOK_OUTCOME_RETRY } from '@/shared/core/constants';
import { EndpointService } from '@/shared/endpoints/service';
import { DynamoEndpointRepository } from '@/shared/endpoints/dynamo-repository';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';
import { webhookQueueMessageSchema } from '@/shared/webhooks/schemas';
import type { EndpointWebhookPayload, WebhookQueueMessage } from '@/shared/webhooks/types';
import { processWebhookMessage } from '@/shared/webhooks/worker';

const WEBHOOK_WORKER_NAME = 'webhookWorker';
const INVALID_WEBHOOK_PAYLOAD = 'Payload de webhook inválido';
const log = createLogger(WEBHOOK_WORKER_NAME);

export interface WebhookWorkerDependencies {
  readonly endpoints: EndpointService;
}

function failure(record: SQSRecord): SQSBatchItemFailure {
  return { itemIdentifier: record.messageId };
}

function parseMessage(body: string): WebhookQueueMessage | null {
  try {
    const parsed: unknown = JSON.parse(body);
    const result = webhookQueueMessageSchema.safeParse(parsed);
    const isInvalid = !result.success;
    if (isInvalid) return null;
    return {
      ...result.data,
      payload: result.data.payload as unknown as EndpointWebhookPayload,
    };
  } catch {
    return null;
  }
}

export function createWebhookWorkerHandler(
  dependencies: WebhookWorkerDependencies,
): (event: SQSEvent) => Promise<{ readonly batchItemFailures: readonly SQSBatchItemFailure[] }> {
  const handle = async (
    event: SQSEvent,
  ): Promise<{ readonly batchItemFailures: readonly SQSBatchItemFailure[] }> => {
    const failures: SQSBatchItemFailure[] = [];
    for (const record of event.Records) {
      const message = parseMessage(record.body);
      const isInvalid = message === null;
      if (isInvalid) {
        log.warn(INVALID_WEBHOOK_PAYLOAD, { sqsMessageId: record.messageId });
        continue;
      }
      const result = await processWebhookMessage(message, dependencies.endpoints);
      const shouldRetry = result.outcome === WEBHOOK_OUTCOME_RETRY;
      if (shouldRetry) {
        failures.push(failure(record));
      }
    }
    return { batchItemFailures: failures };
  };
  return handle;
}

export const handler = createWebhookWorkerHandler({
  endpoints: new EndpointService(new DynamoEndpointRepository(), new DynamoStateRepository()),
});
