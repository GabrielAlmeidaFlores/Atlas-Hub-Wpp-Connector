import { describe, expect, it, vi } from 'vitest';
import { ENDPOINT_WEBHOOK_EVENT_RECEIVED } from '@/shared/core/constants';
import { MemoryEndpointRepository } from '@/shared/endpoints/memory-repository';
import { EndpointService } from '@/shared/endpoints/service';
import type { EndpointRecord, EndpointWebhook } from '@/shared/endpoints/types';
import { saveContactRoute } from '@/shared/messages/contact-routes';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';
import type { WebhookQueue } from '@/shared/webhooks/queue';
import { WebhookService } from '@/shared/webhooks/service';
import { processInboundMessages } from '@/shared/webhooks/inbound-service';
import type { InboundCaptureMessage } from '@/shared/webhooks/inbound-service';

const NOW = Date.parse('2026-12-15T12:00:00.000Z');
const ENDPOINT_ID = 'endpoint-1';
const WEBHOOK_ID = 'webhook-1';
const OCCURRED_AT = '2026-12-15T11:00:00.000Z';

function webhook(overrides: Partial<EndpointWebhook> = {}): EndpointWebhook {
  return {
    webhookId: WEBHOOK_ID,
    url: 'https://example.com/automations/a1',
    secret: 'super-secret-value-1234',
    enabled: true,
    events: [ENDPOINT_WEBHOOK_EVENT_RECEIVED],
    includeText: false,
    includeRecipient: true,
    ...overrides,
  };
}

function endpoint(webhooks: readonly EndpointWebhook[] = [webhook()]): EndpointRecord {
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

async function setup(overrides: EndpointWebhook = webhook()): Promise<{
  readonly state: MemoryStateRepository;
  readonly queue: WebhookQueue;
  readonly publish: ReturnType<typeof vi.fn>;
  readonly webhooks: WebhookService;
}> {
  const state = new MemoryStateRepository();
  const repository = new MemoryEndpointRepository();
  await repository.create(endpoint([overrides]));
  const endpoints = new EndpointService(repository, state);
  const publish = vi.fn().mockResolvedValue(undefined);
  const queue = { publish } as unknown as WebhookQueue;
  const webhooks = new WebhookService(endpoints, queue, () => NOW, state);
  await saveContactRoute(state, '+5515997752074', ENDPOINT_ID, NOW);
  return { state, queue, publish, webhooks };
}

function message(overrides: Partial<InboundCaptureMessage> = {}): InboundCaptureMessage {
  return {
    key: {
      id: 'provider-msg-1',
      remoteJid: '5515997752074@s.whatsapp.net',
      fromMe: false,
    },
    messageType: 'conversation',
    text: 'Oi, quero falar',
    messageTimestamp: OCCURRED_AT,
    ...overrides,
  };
}

describe('inbound message webhook', () => {
  it('dispatches message.received for an individual message from a routed contact', async () => {
    const { queue, publish, webhooks, state } = await setup();

    const processed = await processInboundMessages({ state, webhooks, now: () => NOW }, [
      message(),
    ]);

    expect(processed).toBe(1);
    expect(publish).toHaveBeenCalledTimes(1);
    const published = publish.mock.calls[0]?.[0] as {
      readonly deliveryId?: string;
      readonly event?: string;
      readonly endpointId?: string;
      readonly payload?: {
        readonly message?: {
          readonly from?: string;
          readonly fromJid?: string;
          readonly direction?: string;
          readonly textPreview?: string;
          readonly text?: string;
        };
      };
    };
    expect(published.deliveryId).toBe(
      `provider-msg-1:${ENDPOINT_WEBHOOK_EVENT_RECEIVED}:${WEBHOOK_ID}`,
    );
    expect(published.event).toBe(ENDPOINT_WEBHOOK_EVENT_RECEIVED);
    expect(published.endpointId).toBe(ENDPOINT_ID);
    expect(published.payload?.message).toMatchObject({
      from: '+5515997752074',
      fromJid: '5515997752074@s.whatsapp.net',
      direction: 'inbound',
      textPreview: 'Oi, quero falar',
    });
    expect(published.payload?.message?.text).toBeUndefined();
    expect(queue).toBeDefined();
  });

  it('deduplicates repeated provider message ids and honors includeText', async () => {
    const { state, publish, webhooks } = await setup(webhook({ includeText: true }));

    const first = await processInboundMessages({ state, webhooks, now: () => NOW }, [message()]);
    const second = await processInboundMessages({ state, webhooks, now: () => NOW }, [message()]);

    expect(first).toBe(1);
    expect(second).toBe(0);
    expect(publish).toHaveBeenCalledTimes(1);
    const published = publish.mock.calls[0]?.[0] as {
      readonly payload?: { readonly message?: { readonly text?: string } };
    };
    expect(published.payload?.message?.text).toBe('Oi, quero falar');
  });

  it('ignores fromMe, group chats, messages without route and webhook without event', async () => {
    const { state, publish, webhooks } = await setup();

    const processed = await processInboundMessages({ state, webhooks, now: () => NOW }, [
      message({ key: { id: 'own', remoteJid: '5515997752074@s.whatsapp.net', fromMe: true } }),
      message({
        key: { id: 'group', remoteJid: '120363410159607639@g.us', fromMe: false },
      }),
      message({
        key: { id: 'unknown', remoteJid: '5515997752000@s.whatsapp.net', fromMe: false },
      }),
      message({ key: { id: 'status', remoteJid: 'status@broadcast', fromMe: false } }),
    ]);

    expect(processed).toBe(0);
    expect(publish).not.toHaveBeenCalled();

    const noEvent = await setup(webhook({ events: ['message.delivered'] }));
    const dispatched = await processInboundMessages(
      { state: noEvent.state, webhooks: noEvent.webhooks, now: () => NOW },
      [message()],
    );
    expect(dispatched).toBe(1);
    expect(noEvent.publish).not.toHaveBeenCalled();
  });
});
