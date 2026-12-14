import { WEBHOOK_OUTBOX_STATUS_FAILED } from '@/shared/core/constants';
import { createLogger } from '@/shared/core/logger';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';
import type { StateRepository } from '@/shared/state/state-repository';
import {
  DEFAULT_WEBHOOK_OUTBOX_CONFIG,
  listDueOutboxRecords,
  markOutboxPublished,
  recordOutboxFailure,
  toWebhookQueueMessage,
} from '@/shared/webhooks/outbox';
import type { WebhookOutboxConfig } from '@/shared/webhooks/outbox';
import { WebhookQueue } from '@/shared/webhooks/queue';

const OUTBOX_RECONCILER_NAME = 'webhookOutboxReconciler';
const OUTBOX_FAILED_EVENT = 'outbox_failed';
const OUTBOX_PUBLISHED_EVENT = 'outbox_published';
const OUTBOX_DELETE_FAILED_EVENT = 'outbox_published_delete_failed';
const OUTBOX_ERROR_EVENT = 'outbox_reconciler_error';
const log = createLogger(OUTBOX_RECONCILER_NAME);

export interface WebhookOutboxReconcilerDependencies {
  readonly state: StateRepository;
  readonly queue: Pick<WebhookQueue, 'publish'>;
  readonly now?: () => number;
  readonly config?: WebhookOutboxConfig;
}

export interface WebhookOutboxReconcilerResult {
  readonly due: number;
  readonly published: number;
  readonly failed: number;
}

export function createWebhookOutboxReconcilerHandler(
  dependencies: WebhookOutboxReconcilerDependencies,
): () => Promise<WebhookOutboxReconcilerResult> {
  const now = dependencies.now ?? Date.now;
  const config = dependencies.config ?? DEFAULT_WEBHOOK_OUTBOX_CONFIG;
  return async (): Promise<WebhookOutboxReconcilerResult> => {
    const nowMs = now();
    const records = await listDueOutboxRecords(dependencies.state, config, nowMs);
    let published = 0;
    let failed = 0;
    for (const record of records) {
      try {
        await dependencies.queue.publish(toWebhookQueueMessage(record));
      } catch (error) {
        const updated = await recordOutboxFailure(dependencies.state, record, error, config, now());
        const isFailed = updated.status === WEBHOOK_OUTBOX_STATUS_FAILED;
        if (isFailed) {
          failed += 1;
          log.error(OUTBOX_FAILED_EVENT, {
            deliveryId: record.deliveryId,
            attempts: updated.attempts,
          });
        } else {
          log.warn(OUTBOX_ERROR_EVENT, {
            deliveryId: record.deliveryId,
            attempts: updated.attempts,
          });
        }
        continue;
      }
      try {
        await markOutboxPublished(dependencies.state, record);
        log.info(OUTBOX_PUBLISHED_EVENT, { deliveryId: record.deliveryId });
      } catch (error) {
        const isError = error instanceof Error;
        log.warn(OUTBOX_DELETE_FAILED_EVENT, {
          deliveryId: record.deliveryId,
          error: isError ? error.message : String(error),
        });
      }
      published += 1;
    }
    return { due: records.length, published, failed };
  };
}

export const handler = createWebhookOutboxReconcilerHandler({
  state: new DynamoStateRepository(),
  queue: WebhookQueue.create(),
});
