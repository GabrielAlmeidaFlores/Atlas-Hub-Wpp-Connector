import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ENDPOINT_WEBHOOK_EVENT_FAILED,
  ENDPOINT_WEBHOOK_EVENT_SENT,
  ENDPOINT_WEBHOOK_HEADER_INTERNAL_EVENT,
  MESSAGE_STATUS_FAILED,
  MESSAGE_STATUS_SENT,
  MESSAGE_ORIGIN_WEBHOOK,
  WEBHOOK_LEAD_NAME_FALLBACK,
} from '@/shared/core/constants';
import { MemoryEndpointRepository } from '@/shared/endpoints/memory-repository';
import { EndpointService } from '@/shared/endpoints/service';
import type { EndpointRecord, EndpointWebhook } from '@/shared/endpoints/types';
import type { MessageJob } from '@/shared/messages/types';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';
import { buildWebhookPayload } from '@/shared/webhooks/payload';
import type { WebhookQueue } from '@/shared/webhooks/queue';
import { WebhookService } from '@/shared/webhooks/service';
import { sendWebhook } from '@/shared/webhooks/worker';

const ENDPOINT_ID = 'endpoint-1';
const WEBHOOK_ID = 'webhook-1';
const DELIVERY_ID = 'delivery-1';
const SECRET = 'super-secret-value-1234';
const OCCURRED_AT = '2026-12-07T12:00:00.000Z';

function webhook(overrides: Partial<EndpointWebhook> = {}): EndpointWebhook {
  return {
    webhookId: WEBHOOK_ID,
    url: 'https://example.com/webhooks/wpp',
    secret: SECRET,
    enabled: true,
    events: [ENDPOINT_WEBHOOK_EVENT_SENT],
    includeText: false,
    includeRecipient: false,
    ...overrides,
  };
}

function endpoint(webhooks: readonly EndpointWebhook[]): EndpointRecord {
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
    webhooks,
    conditions: [],
    createdAt: OCCURRED_AT,
    updatedAt: OCCURRED_AT,
    createdBy: 'admin',
  };
}

function job(overrides: Partial<MessageJob> = {}): MessageJob {
  return {
    messageId: 'message-1',
    status: MESSAGE_STATUS_SENT,
    to: '+5511999999999',
    leadName: 'Renato',
    apiKeyId: 'key-1',
    text: 'Mensagem de teste',
    attempts: 1,
    createdAt: OCCURRED_AT,
    updatedAt: OCCURRED_AT,
    endpointId: ENDPOINT_ID,
    ...overrides,
  };
}

function services(webhooks: readonly EndpointWebhook[]): {
  readonly endpoints: EndpointService;
  readonly repository: MemoryEndpointRepository;
} {
  const repository = new MemoryEndpointRepository();
  void repository.create(endpoint(webhooks));
  return {
    endpoints: new EndpointService(repository, new MemoryStateRepository()),
    repository,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('webhook payload', () => {
  it('masks the recipient and hides text by default', () => {
    const payload = buildWebhookPayload({
      endpoint: { endpointId: ENDPOINT_ID, slug: 'leads', name: 'Leads' },
      job: job(),
      event: ENDPOINT_WEBHOOK_EVENT_SENT,
      deliveryId: DELIVERY_ID,
      occurredAt: OCCURRED_AT,
      includeText: false,
      includeRecipient: false,
    });
    expect(payload.deliveryId).toBe(DELIVERY_ID);
    expect(payload.event).toBe(ENDPOINT_WEBHOOK_EVENT_SENT);
    expect(payload.message.text).toBeUndefined();
    expect(payload.message.to).toBeUndefined();
    expect(payload.message.leadName).toBe('Renato');
    expect(payload.message.statusLabel).toBe(
      'Mensagem aceita pelo WhatsApp; aguardando confirmação de entrega',
    );
    expect(payload.message.sentAt).toBe(OCCURRED_AT);
  });

  it('includes text and recipient when requested', () => {
    const payload = buildWebhookPayload({
      endpoint: { endpointId: ENDPOINT_ID, slug: 'leads', name: 'Leads' },
      job: job({ status: MESSAGE_STATUS_FAILED, errorCode: 'SEND_ERROR' }),
      event: ENDPOINT_WEBHOOK_EVENT_FAILED,
      deliveryId: DELIVERY_ID,
      occurredAt: OCCURRED_AT,
      includeText: true,
      includeRecipient: true,
    });
    expect(payload.message.text).toBe('Mensagem de teste');
    expect(payload.message.to).toBe('+5511999999999');
    expect(payload.message.leadName).toBe('Renato');
    expect(payload.message.statusLabel).toBe('Falha no envio');
    expect(payload.message.sentAt).toBeUndefined();
    expect(payload.message.error).toEqual({ code: 'SEND_ERROR' });
  });

  it('includes job metadata and uses status-based labels', () => {
    const payload = buildWebhookPayload({
      endpoint: { endpointId: ENDPOINT_ID, slug: 'leads', name: 'Leads' },
      job: job({ status: 'DELIVERED', metadata: { cardId: 'card-1' } }),
      event: 'message.delivered',
      deliveryId: DELIVERY_ID,
      occurredAt: OCCURRED_AT,
      includeText: false,
      includeRecipient: true,
    });
    expect(payload.message.metadata).toEqual({ cardId: 'card-1' });
    expect(payload.message.statusLabel).toBe('Mensagem entregue ao destinatário');
  });

  it('uses a fallback lead name when the job has none', () => {
    const payload = buildWebhookPayload({
      endpoint: { endpointId: ENDPOINT_ID, slug: 'leads', name: 'Leads' },
      job: {
        messageId: 'message-2',
        status: MESSAGE_STATUS_SENT,
        to: '+5511999999999',
        apiKeyId: 'key-1',
        text: 'Mensagem de teste',
        attempts: 1,
        createdAt: OCCURRED_AT,
        updatedAt: OCCURRED_AT,
        endpointId: ENDPOINT_ID,
      },
      event: ENDPOINT_WEBHOOK_EVENT_SENT,
      deliveryId: DELIVERY_ID,
      occurredAt: OCCURRED_AT,
      includeText: false,
      includeRecipient: false,
    });
    expect(payload.message.leadName).toBe(WEBHOOK_LEAD_NAME_FALLBACK);
  });
});

describe('webhook delivery', () => {
  it('classifies 2xx as success and marks webhook origin', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ status: 204 });
    vi.stubGlobal('fetch', fetchMock);
    const result = await sendWebhook(webhook(), {
      event: ENDPOINT_WEBHOOK_EVENT_SENT,
      deliveryId: DELIVERY_ID,
      version: 1,
      occurredAt: OCCURRED_AT,
      source: { endpointId: ENDPOINT_ID, slug: 'leads', name: 'Leads' },
      message: {
        messageId: 'message-1',
        status: MESSAGE_STATUS_SENT,
        textPreview: 'Mensagem',
        attempts: 1,
      },
    });
    expect(result).toEqual({ outcome: 'success', httpStatus: 204 });
    const calls = fetchMock.mock.calls as unknown as readonly (readonly [
      string,
      { readonly headers: Readonly<Record<string, string>> },
    ])[];
    const headers = calls[0]?.[1].headers;
    expect(headers?.[ENDPOINT_WEBHOOK_HEADER_INTERNAL_EVENT]).toBe(ENDPOINT_WEBHOOK_EVENT_SENT);
    expect(headers?.['Authorization']).toBe(`Bearer ${SECRET}`);
  });

  it('retries on 409 and 5xx', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 409 }));
    const conflict = await sendWebhook(webhook(), {
      event: ENDPOINT_WEBHOOK_EVENT_SENT,
      deliveryId: DELIVERY_ID,
      version: 1,
      occurredAt: OCCURRED_AT,
      source: { endpointId: ENDPOINT_ID, slug: 'leads', name: 'Leads' },
      message: {
        messageId: 'message-1',
        status: MESSAGE_STATUS_SENT,
        textPreview: 'Mensagem',
        attempts: 1,
      },
    });
    expect(conflict.outcome).toBe('retry');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 500 }));
    const serverError = await sendWebhook(webhook(), {
      event: ENDPOINT_WEBHOOK_EVENT_SENT,
      deliveryId: DELIVERY_ID,
      version: 1,
      occurredAt: OCCURRED_AT,
      source: { endpointId: ENDPOINT_ID, slug: 'leads', name: 'Leads' },
      message: {
        messageId: 'message-1',
        status: MESSAGE_STATUS_SENT,
        textPreview: 'Mensagem',
        attempts: 1,
      },
    });
    expect(serverError.outcome).toBe('retry');
  });

  it('treats 409 IDEMPOTENCY_KEY_REUSED as permanent', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        status: 409,
        json: vi.fn().mockResolvedValue({ error: 'IDEMPOTENCY_KEY_REUSED' }),
      }),
    );
    const result = await sendWebhook(webhook(), {
      event: ENDPOINT_WEBHOOK_EVENT_SENT,
      deliveryId: DELIVERY_ID,
      version: 1,
      occurredAt: OCCURRED_AT,
      source: { endpointId: ENDPOINT_ID, slug: 'leads', name: 'Leads' },
      message: {
        messageId: 'message-1',
        status: MESSAGE_STATUS_SENT,
        textPreview: 'Mensagem',
        attempts: 1,
      },
    });
    expect(result.outcome).toBe('permanent');
  });

  it('treats other 4xx as permanent', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 400 }));
    const result = await sendWebhook(webhook(), {
      event: ENDPOINT_WEBHOOK_EVENT_SENT,
      deliveryId: DELIVERY_ID,
      version: 1,
      occurredAt: OCCURRED_AT,
      source: { endpointId: ENDPOINT_ID, slug: 'leads', name: 'Leads' },
      message: {
        messageId: 'message-1',
        status: MESSAGE_STATUS_SENT,
        textPreview: 'Mensagem',
        attempts: 1,
      },
    });
    expect(result.outcome).toBe('permanent');
  });
});

describe('webhook dispatch', () => {
  it('publishes matching enabled webhooks with delivery idempotency', async () => {
    const publish = vi.fn().mockResolvedValue(undefined);
    const queue = { publish } as unknown as WebhookQueue;
    const { endpoints } = services([
      webhook(),
      webhook({ webhookId: 'webhook-disabled', enabled: false }),
      webhook({ webhookId: 'webhook-failed', events: [ENDPOINT_WEBHOOK_EVENT_FAILED] }),
    ]);
    const service = new WebhookService(endpoints, queue, () => Date.parse(OCCURRED_AT));

    await service.dispatch(job(), ENDPOINT_WEBHOOK_EVENT_SENT);

    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        deliveryId: `message-1:${ENDPOINT_WEBHOOK_EVENT_SENT}:${WEBHOOK_ID}`,
        endpointId: ENDPOINT_ID,
        webhookId: WEBHOOK_ID,
        event: ENDPOINT_WEBHOOK_EVENT_SENT,
      }),
    );
  });

  it('does not dispatch webhooks for webhook-originated messages', async () => {
    const publish = vi.fn().mockResolvedValue(undefined);
    const queue = { publish } as unknown as WebhookQueue;
    const { endpoints } = services([webhook()]);
    const service = new WebhookService(endpoints, queue, () => Date.parse(OCCURRED_AT));

    await service.dispatch(job({ origin: MESSAGE_ORIGIN_WEBHOOK }), ENDPOINT_WEBHOOK_EVENT_SENT);

    expect(publish).not.toHaveBeenCalled();
  });

  it('does not fail delivery when enqueueing fails', async () => {
    const publish = vi.fn().mockRejectedValue(new Error('queue offline'));
    const queue = { publish } as unknown as WebhookQueue;
    const { endpoints } = services([webhook()]);
    const service = new WebhookService(endpoints, queue, () => Date.parse(OCCURRED_AT));

    await expect(service.dispatch(job(), ENDPOINT_WEBHOOK_EVENT_SENT)).resolves.toBeUndefined();
  });
});
