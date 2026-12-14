import { describe, expect, it, vi } from 'vitest';
import {
  ENDPOINT_WEBHOOK_EVENT_DELIVERED,
  WEBHOOK_OUTBOX_FAILED_PK,
  WEBHOOK_OUTBOX_PK,
} from '@/shared/core/constants';
import { MemoryEndpointRepository } from '@/shared/endpoints/memory-repository';
import { EndpointService } from '@/shared/endpoints/service';
import type { EndpointRecord } from '@/shared/endpoints/types';
import { createWebhookOutboxReconcilerHandler } from '@/functions/webhook-outbox-reconciler';
import type { MessageJob } from '@/shared/messages/types';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';
import type { WebhookQueue } from '@/shared/webhooks/queue';
import { WebhookService } from '@/shared/webhooks/service';

const NOW = Date.parse('2026-12-15T12:00:00.000Z');
const ENDPOINT_ID = 'endpoint-1';
const WEBHOOK_ID = 'webhook-1';
const OCCURRED_AT = '2026-12-15T11:00:00.000Z';

function endpoint(): EndpointRecord {
  return {
    endpointId: ENDPOINT_ID,
    slug: 'leads',
    name: 'Leads',
    enabled: true,
    authMode: 'token',
    authTokenHash: 'hash',
    authTokenPrefix: 'ep_test',
    rateLimitPerMinute: 60,
    requiredPaths: [],
    mapping: { to: 'body.phone', text: 'Olá' },
    webhooks: [
      {
        webhookId: WEBHOOK_ID,
        url: 'https://example.com/automations/a1',
        secret: 'super-secret-value-1234',
        enabled: true,
        events: [ENDPOINT_WEBHOOK_EVENT_DELIVERED],
        includeText: false,
        includeRecipient: true,
      },
    ],
    conditions: [],
    createdAt: OCCURRED_AT,
    updatedAt: OCCURRED_AT,
    createdBy: 'admin',
  };
}

function job(messageId = 'message-1'): MessageJob {
  return {
    messageId,
    status: 'DELIVERED',
    to: '+5511999999999',
    apiKeyId: 'key-1',
    text: 'Olá',
    textPreview: 'Olá',
    attempts: 1,
    createdAt: OCCURRED_AT,
    updatedAt: OCCURRED_AT,
    endpointId: ENDPOINT_ID,
    providerMessageId: 'provider-1',
    metadata: { cardId: 'card-1' },
  };
}

async function buildEndpoints(): Promise<EndpointService> {
  const repository = new MemoryEndpointRepository();
  await repository.create(endpoint());
  return new EndpointService(repository, new MemoryStateRepository());
}

describe('webhook outbox', () => {
  it('persists failed publish and reconciles with identical payload', async () => {
    const state = new MemoryStateRepository();
    const endpoints = await buildEndpoints();
    const failingPublish = vi.fn().mockRejectedValue(new Error('sqs unavailable'));
    const failingQueue = { publish: failingPublish } as unknown as WebhookQueue;
    const service = new WebhookService(endpoints, failingQueue, () => NOW, state);

    await service.dispatch(job(), ENDPOINT_WEBHOOK_EVENT_DELIVERED);

    const pending = await state.listByPk(WEBHOOK_OUTBOX_PK);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.value['status']).toBe('PENDING');

    const publish = vi.fn().mockResolvedValue(undefined);
    const queue = { publish } as unknown as WebhookQueue;
    const reconcile = createWebhookOutboxReconcilerHandler({
      state,
      queue,
      now: () => NOW + 60_000,
    });

    const result = await reconcile();

    expect(result).toEqual({ due: 1, published: 1, failed: 0 });
    expect(publish).toHaveBeenCalledTimes(1);
    const published = publish.mock.calls[0]?.[0] as {
      readonly deliveryId?: string;
      readonly event?: string;
      readonly payload?: { readonly message?: { readonly metadata?: unknown } };
    };
    expect(published.deliveryId).toBe(
      `message-1:${ENDPOINT_WEBHOOK_EVENT_DELIVERED}:${WEBHOOK_ID}`,
    );
    expect(published.event).toBe(ENDPOINT_WEBHOOK_EVENT_DELIVERED);
    expect(published.payload?.message?.metadata).toEqual({ cardId: 'card-1' });
    await expect(state.listByPk(WEBHOOK_OUTBOX_PK)).resolves.toHaveLength(0);
  });

  it('marks the outbox item FAILED after max attempts', async () => {
    const state = new MemoryStateRepository();
    const endpoints = await buildEndpoints();
    const failingPublish = vi.fn().mockRejectedValue(new Error('sqs unavailable'));
    const failingQueue = { publish: failingPublish } as unknown as WebhookQueue;
    const service = new WebhookService(endpoints, failingQueue, () => NOW, state);
    await service.dispatch(job(), ENDPOINT_WEBHOOK_EVENT_DELIVERED);

    const reconcile = createWebhookOutboxReconcilerHandler({
      state,
      queue: failingQueue,
      now: () => NOW + 60_000,
      config: {
        maxAttempts: 1,
        retryBaseSeconds: 30,
        retryMaxSeconds: 3600,
        batchLimit: 10,
        maxPages: 1,
        persistMaxAttempts: 1,
        persistRetryBaseMs: 0,
      },
    });
    const result = await reconcile();
    expect(result.failed).toBe(1);
    await expect(state.listByPk(WEBHOOK_OUTBOX_PK)).resolves.toHaveLength(0);
    const items = await state.listByPk(WEBHOOK_OUTBOX_FAILED_PK);
    expect(items[0]?.value['status']).toBe('FAILED');
  });

  it('retries transient outbox persistence failures', async () => {
    const state = new MemoryStateRepository();
    const endpoints = await buildEndpoints();
    const putSpy = vi
      .spyOn(state, 'putIfAbsent')
      .mockRejectedValueOnce(new Error('dynamodb throttled'));
    const publish = vi.fn().mockResolvedValue(undefined);
    const queue = { publish } as unknown as WebhookQueue;
    const service = new WebhookService(endpoints, queue, () => NOW, state, {
      maxAttempts: 20,
      retryBaseSeconds: 30,
      retryMaxSeconds: 3600,
      batchLimit: 100,
      maxPages: 10,
      persistMaxAttempts: 2,
      persistRetryBaseMs: 0,
    });

    await service.dispatch(job(), ENDPOINT_WEBHOOK_EVENT_DELIVERED);

    expect(putSpy).toHaveBeenCalledTimes(2);
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('throws when outbox cannot be persisted after retries', async () => {
    const state = new MemoryStateRepository();
    const endpoints = await buildEndpoints();
    vi.spyOn(state, 'putIfAbsent').mockRejectedValue(new Error('dynamodb down'));
    const publish = vi.fn().mockResolvedValue(undefined);
    const queue = { publish } as unknown as WebhookQueue;
    const service = new WebhookService(endpoints, queue, () => NOW, state, {
      maxAttempts: 20,
      retryBaseSeconds: 30,
      retryMaxSeconds: 3600,
      batchLimit: 100,
      maxPages: 10,
      persistMaxAttempts: 2,
      persistRetryBaseMs: 0,
    });

    await expect(service.dispatch(job(), ENDPOINT_WEBHOOK_EVENT_DELIVERED)).rejects.toThrow(
      'dynamodb down',
    );
    expect(publish).not.toHaveBeenCalled();
  });

  it('processes due outbox records in batches ordered by nextAttemptAt', async () => {
    const state = new MemoryStateRepository();
    const endpoints = await buildEndpoints();
    const failingQueue = {
      publish: vi.fn().mockRejectedValue(new Error('sqs unavailable')),
    } as unknown as WebhookQueue;
    let current = NOW;
    const service = new WebhookService(endpoints, failingQueue, () => current, state);
    await service.dispatch(job('message-1'), ENDPOINT_WEBHOOK_EVENT_DELIVERED);
    current += 1_000;
    await service.dispatch(job('message-2'), ENDPOINT_WEBHOOK_EVENT_DELIVERED);

    const publish = vi.fn().mockResolvedValue(undefined);
    const queue = { publish } as unknown as WebhookQueue;
    const reconcile = createWebhookOutboxReconcilerHandler({
      state,
      queue,
      now: () => NOW + 600_000,
      config: {
        maxAttempts: 20,
        retryBaseSeconds: 30,
        retryMaxSeconds: 3600,
        batchLimit: 1,
        maxPages: 1,
        persistMaxAttempts: 1,
        persistRetryBaseMs: 0,
      },
    });

    const first = await reconcile();
    expect(first).toEqual({ due: 1, published: 1, failed: 0 });
    const second = await reconcile();
    expect(second).toEqual({ due: 1, published: 1, failed: 0 });
    expect(publish).toHaveBeenCalledTimes(2);
  });
});
