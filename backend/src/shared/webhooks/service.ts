import { createLogger } from '@/shared/core/logger';
import { ENDPOINT_WEBHOOK_EVENT_SENT, MESSAGE_ORIGIN_WEBHOOK } from '@/shared/core/constants';
import type { EndpointService } from '@/shared/endpoints/service';
import type { EndpointWebhook, EndpointWebhookEvent } from '@/shared/endpoints/types';
import type { MessageJob } from '@/shared/messages/types';
import { buildWebhookPayload } from '@/shared/webhooks/payload';
import type { WebhookQueue } from '@/shared/webhooks/queue';
import { sendWebhook } from '@/shared/webhooks/worker';
import type { WebhookQueueMessage, WebhookSendResult } from '@/shared/webhooks/types';

const WEBHOOK_NAME = 'webhookService';
const WEBHOOK_ENQUEUE_FAILED = 'Falha ao enfileirar webhook';
const WEBHOOK_ENDPOINT_LOAD_FAILED = 'Falha ao carregar endpoint do webhook';
const WEBHOOK_TEST_TO = '+5511999999999';
const WEBHOOK_TEST_TEXT = 'Mensagem de teste do webhook';
const WEBHOOK_TEST_API_KEY = 'webhook-test';
const WEBHOOK_TEST_PROVIDER_ID = 'webhook-test-provider';
const WEBHOOK_TEST_MESSAGE_PREFIX = 'webhook-test-';
const DELIVERY_SEPARATOR = ':';
const TEST_DELIVERY_PREFIX = 'webhook-test';

const log = createLogger(WEBHOOK_NAME);

export class WebhookService {
  constructor(
    private readonly endpoints: EndpointService,
    private readonly queue: WebhookQueue,
    private readonly now: () => number = Date.now,
  ) {}

  async dispatch(job: MessageJob, event: EndpointWebhookEvent): Promise<void> {
    const endpointId = job.endpointId;
    const hasEndpointId = endpointId !== undefined;
    const hasNoEndpointId = !hasEndpointId;
    if (hasNoEndpointId) return;
    const isWebhookJob = job.origin === MESSAGE_ORIGIN_WEBHOOK;
    if (isWebhookJob) return;
    let endpoint;
    try {
      endpoint = await this.endpoints.getById(endpointId);
    } catch (error) {
      const isError = error instanceof Error;
      log.warn(WEBHOOK_ENDPOINT_LOAD_FAILED, {
        endpointId,
        error: isError ? error.message : String(error),
      });
      return;
    }
    const webhooks = endpoint.webhooks ?? [];
    const occurredAt = new Date(this.now()).toISOString();
    for (const webhook of webhooks) {
      const isEnabled = webhook.enabled;
      const handlesEvent = webhook.events.includes(event);
      const shouldSend = isEnabled && handlesEvent;
      const isSkipped = !shouldSend;
      if (isSkipped) continue;
      const deliveryId = `${job.messageId}${DELIVERY_SEPARATOR}${event}${DELIVERY_SEPARATOR}${webhook.webhookId}`;
      const payload = buildWebhookPayload({
        endpoint,
        job,
        event,
        deliveryId,
        occurredAt,
        includeText: webhook.includeText,
        includeRecipient: webhook.includeRecipient,
      });
      const message: WebhookQueueMessage = {
        deliveryId,
        endpointId: endpoint.endpointId,
        webhookId: webhook.webhookId,
        event,
        payload,
      };
      try {
        await this.queue.publish(message);
      } catch (error) {
        const isError = error instanceof Error;
        log.warn(WEBHOOK_ENQUEUE_FAILED, {
          endpointId: endpoint.endpointId,
          webhookId: webhook.webhookId,
          error: isError ? error.message : String(error),
        });
      }
    }
  }

  async test(
    endpoint: { readonly endpointId: string; readonly slug: string; readonly name: string },
    webhook: EndpointWebhook,
  ): Promise<WebhookSendResult> {
    const nowIso = new Date(this.now()).toISOString();
    const job: MessageJob = {
      messageId: `${WEBHOOK_TEST_MESSAGE_PREFIX}${webhook.webhookId}`,
      status: 'SENT',
      to: WEBHOOK_TEST_TO,
      apiKeyId: WEBHOOK_TEST_API_KEY,
      text: WEBHOOK_TEST_TEXT,
      attempts: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
      endpointId: endpoint.endpointId,
      providerMessageId: WEBHOOK_TEST_PROVIDER_ID,
    };
    const deliveryId = `${TEST_DELIVERY_PREFIX}${DELIVERY_SEPARATOR}${webhook.webhookId}`;
    const payload = buildWebhookPayload({
      endpoint,
      job,
      event: ENDPOINT_WEBHOOK_EVENT_SENT,
      deliveryId,
      occurredAt: nowIso,
      includeText: webhook.includeText,
      includeRecipient: webhook.includeRecipient,
    });
    return sendWebhook(webhook, payload);
  }
}
