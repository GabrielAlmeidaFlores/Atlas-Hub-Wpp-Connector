import { createLogger } from '@/shared/core/logger';
import {
  ENDPOINT_WEBHOOK_EVENT_RECEIVED,
  ENDPOINT_WEBHOOK_EVENT_SENT,
  MESSAGE_ORIGIN_WEBHOOK,
  WEBHOOK_OUTBOX_STATUS_PENDING,
} from '@/shared/core/constants';
import type { EndpointService } from '@/shared/endpoints/service';
import type { EndpointWebhook, EndpointWebhookEvent } from '@/shared/endpoints/types';
import type { MessageJob } from '@/shared/messages/types';
import type { StateRepository } from '@/shared/state/state-repository';
import {
  createOutboxRecordWithRetry,
  DEFAULT_WEBHOOK_OUTBOX_CONFIG,
  markOutboxPublished,
  recordOutboxFailure,
  WebhookOutboxPersistError,
} from '@/shared/webhooks/outbox';
import type { WebhookOutboxConfig } from '@/shared/webhooks/outbox';
import { buildInboundWebhookPayload, buildWebhookPayload } from '@/shared/webhooks/payload';
import type { WebhookQueue } from '@/shared/webhooks/queue';
import { sendWebhook } from '@/shared/webhooks/worker';
import type {
  InboundWebhookMessage,
  WebhookQueueMessage,
  WebhookSendResult,
} from '@/shared/webhooks/types';

const WEBHOOK_NAME = 'webhookService';
const WEBHOOK_ENQUEUE_FAILED = 'Falha ao enfileirar webhook';
const WEBHOOK_OUTBOX_PERSIST_FAILED = 'Falha ao persistir webhook no outbox';
const WEBHOOK_OUTBOX_DELETE_FAILED = 'Falha ao remover webhook publicado do outbox';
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
    private readonly outbox?: StateRepository,
    private readonly outboxConfig: WebhookOutboxConfig = DEFAULT_WEBHOOK_OUTBOX_CONFIG,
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
      await this.publishMessageSafely(message);
    }
  }

  async dispatchInbound(endpointId: string, inbound: InboundWebhookMessage): Promise<void> {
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
    const isEndpointDisabled = !endpoint.enabled;
    if (isEndpointDisabled) return;
    const webhooks = endpoint.webhooks ?? [];
    for (const webhook of webhooks) {
      const isEnabled = webhook.enabled;
      const handlesEvent = webhook.events.includes(ENDPOINT_WEBHOOK_EVENT_RECEIVED);
      const shouldSend = isEnabled && handlesEvent;
      const isSkipped = !shouldSend;
      if (isSkipped) continue;
      const deliveryId = `${inbound.providerMessageId}${DELIVERY_SEPARATOR}${ENDPOINT_WEBHOOK_EVENT_RECEIVED}${DELIVERY_SEPARATOR}${webhook.webhookId}`;
      const payload = buildInboundWebhookPayload({
        endpoint: {
          endpointId: endpoint.endpointId,
          slug: endpoint.slug,
          name: endpoint.name,
        },
        inbound,
        deliveryId,
        includeText: webhook.includeText,
      });
      const message: WebhookQueueMessage = {
        deliveryId,
        endpointId: endpoint.endpointId,
        webhookId: webhook.webhookId,
        event: ENDPOINT_WEBHOOK_EVENT_RECEIVED,
        payload,
      };
      await this.publishMessageSafely(message);
    }
  }

  private async publishMessageSafely(message: WebhookQueueMessage): Promise<void> {
    try {
      await this.publishWithOutbox(message, this.now());
    } catch (error) {
      const isError = error instanceof Error;
      const logContext = {
        endpointId: message.endpointId,
        webhookId: message.webhookId,
        error: isError ? error.message : String(error),
      };
      const isPersist = error instanceof WebhookOutboxPersistError;
      if (isPersist) {
        log.error(WEBHOOK_OUTBOX_PERSIST_FAILED, logContext);
        throw error;
      }
      log.warn(WEBHOOK_ENQUEUE_FAILED, logContext);
    }
  }

  private async publishWithOutbox(message: WebhookQueueMessage, nowMs: number): Promise<void> {
    const state = this.outbox;
    const isOutboxMissing = state === undefined;
    if (isOutboxMissing) {
      await this.queue.publish(message);
      return;
    }
    const created = await createOutboxRecordWithRetry(state, message, nowMs, this.outboxConfig);
    const isDuplicateRecord = !created;
    if (isDuplicateRecord) {
      return;
    }
    const timestamp = new Date(nowMs).toISOString();
    const record = {
      deliveryId: message.deliveryId,
      endpointId: message.endpointId,
      webhookId: message.webhookId,
      event: message.event,
      payload: message.payload,
      status: WEBHOOK_OUTBOX_STATUS_PENDING,
      attempts: 0,
      nextAttemptAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    try {
      await this.queue.publish(message);
    } catch (error) {
      await recordOutboxFailure(state, record, error, this.outboxConfig, nowMs);
      throw error;
    }
    try {
      await markOutboxPublished(state, record);
    } catch (error) {
      const isError = error instanceof Error;
      log.warn(WEBHOOK_OUTBOX_DELETE_FAILED, {
        deliveryId: message.deliveryId,
        error: isError ? error.message : String(error),
      });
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
