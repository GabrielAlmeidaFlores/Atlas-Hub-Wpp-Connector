import type { APIGatewayProxyEvent } from 'aws-lambda';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAdminEndpointsHandler } from '@/functions/admin-endpoints';
import { AuditService } from '@/shared/audit/service';
import { MemoryAuditRepository } from '@/shared/audit/memory-repository';
import { EndpointService } from '@/shared/endpoints/service';
import { MemoryEndpointRepository } from '@/shared/endpoints/memory-repository';
import { MemoryJobRepository } from '@/shared/messages/memory-job-repository';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';
import { WebhookService } from '@/shared/webhooks/service';
import type { WebhookQueue } from '@/shared/webhooks/queue';

function buildEvent(body: unknown): APIGatewayProxyEvent {
  return {
    resource: '/admin/endpoints/{slug}/test',
    path: '/admin/endpoints/leads/test',
    httpMethod: 'POST',
    headers: {},
    body: JSON.stringify(body),
    pathParameters: { slug: 'leads' },
    queryStringParameters: null,
    requestContext: {
      authorizer: {
        authType: 'cognito',
        userId: 'admin-1',
        email: 'admin@atlas.local',
        groups: 'ADMIN_MASTER',
      },
    },
  } as unknown as APIGatewayProxyEvent;
}

interface Harness {
  readonly handler: ReturnType<typeof createAdminEndpointsHandler>;
  readonly state: MemoryStateRepository;
  readonly endpointId: string;
  readonly endpoints: EndpointService;
  readonly jobs: MemoryJobRepository;
}

function buildWebhookTestEvent(): APIGatewayProxyEvent {
  return {
    resource: '/admin/endpoints/{slug}/webhooks/{webhookId}/test',
    path: '/admin/endpoints/leads/webhooks/w1/test',
    httpMethod: 'POST',
    headers: {},
    body: null,
    pathParameters: { slug: 'leads', webhookId: 'w1' },
    queryStringParameters: null,
    requestContext: {
      authorizer: {
        authType: 'cognito',
        userId: 'admin-1',
        email: 'admin@atlas.local',
        groups: 'ADMIN_MASTER',
      },
    },
  } as unknown as APIGatewayProxyEvent;
}

function buildGetEndpointEvent(): APIGatewayProxyEvent {
  return {
    resource: '/admin/endpoints/{slug}',
    path: '/admin/endpoints/leads',
    httpMethod: 'GET',
    headers: {},
    body: null,
    pathParameters: { slug: 'leads' },
    queryStringParameters: null,
    requestContext: {
      authorizer: {
        authType: 'cognito',
        userId: 'admin-1',
        email: 'admin@atlas.local',
        groups: 'ADMIN_MASTER',
      },
    },
  } as unknown as APIGatewayProxyEvent;
}

function buildRequestEvent(): APIGatewayProxyEvent {
  return {
    resource: '/admin/endpoints/{slug}/requests',
    path: '/admin/endpoints/leads/requests',
    httpMethod: 'GET',
    headers: {},
    body: null,
    pathParameters: { slug: 'leads' },
    queryStringParameters: { limit: '10' },
    requestContext: {
      authorizer: {
        authType: 'cognito',
        userId: 'admin-1',
        email: 'admin@atlas.local',
        groups: 'ADMIN_MASTER',
      },
    },
  } as unknown as APIGatewayProxyEvent;
}

async function setup(strategy: 'fixed' | 'round_robin' = 'fixed'): Promise<Harness> {
  const state = new MemoryStateRepository();
  const endpoints = new EndpointService(new MemoryEndpointRepository(), state);
  const jobs = new MemoryJobRepository();
  const created = await endpoints.create(
    {
      slug: 'leads',
      name: 'Leads',
      requiredPaths: ['body.phone'],
      mapping: {
        to: 'body.phone',
        variants: [
          { variantId: 'a', text: 'Olá, {{body.name}}!' },
          { variantId: 'b', text: 'Oi, {{body.name}}!' },
        ],
        selection: { strategy },
      },
    },
    { userId: 'admin' },
  );
  return {
    handler: createAdminEndpointsHandler({
      endpoints,
      jobs,
      audit: new AuditService(new MemoryAuditRepository()),
      webhooks: new WebhookService(endpoints, { publish: vi.fn() } as unknown as WebhookQueue),
    }),
    state,
    endpointId: created.endpoint.endpointId,
    endpoints,
    jobs,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('adminEndpoints test route', () => {
  it('returns the selected variant and rendered text', async () => {
    const { handler } = await setup();
    const response = await handler(
      buildEvent({
        payload: { phone: '+5515997582881', name: 'Renato' },
        now: '2026-12-03T12:00:00.000Z',
      }),
    );

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body) as Record<string, unknown>;
    expect(body['matched']).toBe(true);
    expect(body['variantId']).toBe('a');
    expect(body['strategy']).toBe('fixed');
    expect(body['text']).toBe('Olá, Renato!');
  });

  it('rejects an invalid simulated time', async () => {
    const { handler } = await setup();
    const response = await handler(
      buildEvent({
        payload: { phone: '+5515997582881', name: 'Renato' },
        now: 'not-a-date',
      }),
    );
    expect(response.statusCode).toBe(400);
  });

  it('returns detailed request history with message metadata', async () => {
    const { handler, endpoints, jobs, endpointId } = await setup();
    const job = await jobs.createQueued({
      messageId: '01TESTMESSAGE0000000000000',
      apiKeyId: 'key-1',
      to: '+5515997582881',
      text: 'Olá, Renato!',
      createdAt: '2026-12-03T12:00:00.000Z',
      ttl: 123,
      endpointId,
      variantId: 'a',
      strategy: 'fixed',
    });
    await endpoints.recordRequest({
      endpointId,
      endpointSlug: 'leads',
      requestId: '01TESTREQUEST000000000000',
      requestStatus: 'QUEUED',
      httpStatus: 202,
      messageId: job.messageId,
      text: 'Olá, Renato!',
      receivedAt: '2026-12-03T12:00:00.000Z',
      durationMs: 120,
      payloadHash: 'hash',
      payloadBytes: 42,
      ttl: 123,
    });

    const response = await handler(buildRequestEvent());

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body) as { items: Record<string, unknown>[] };
    expect(body.items[0]).toMatchObject({
      requestId: '01TESTREQUEST000000000000',
      messageStatus: 'QUEUED',
      to: '***2881',
      text: 'Olá, Renato!',
      textPreview: 'Olá, Renato!',
      textLength: 12,
      variantId: 'a',
      strategy: 'fixed',
      attempts: 0,
    });
  });

  it('does not advance the round-robin counter on dry-run', async () => {
    const { handler, state, endpointId } = await setup('round_robin');
    const response = await handler(
      buildEvent({
        payload: { phone: '+5515997582881', name: 'Renato' },
        now: '2026-12-03T12:00:00.000Z',
      }),
    );

    expect(response.statusCode).toBe(200);
    const counter = await state.get(`ENDPOINT_VARIANT_COUNTER#${endpointId}`, 'counter');
    expect(counter).toBeNull();
  });

  it('masks webhook secrets in endpoint responses', async () => {
    const { handler, endpoints } = await setup();
    await endpoints.update('leads', {
      webhooks: [
        {
          webhookId: 'w1',
          url: 'https://example.com/hook',
          secret: '1234567890123456',
          events: ['message.sent'],
        },
      ],
    });

    const response = await handler(buildGetEndpointEvent());

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body) as {
      endpoint: { webhooks: readonly Record<string, unknown>[] };
    };
    expect(body.endpoint.webhooks[0]?.['secret']).toBeUndefined();
    expect(body.endpoint.webhooks[0]?.['hasSecret']).toBe(true);
  });

  it('tests a webhook and returns the destination status', async () => {
    const { handler, endpoints } = await setup();
    await endpoints.update('leads', {
      webhooks: [
        {
          webhookId: 'w1',
          url: 'https://example.com/hook',
          secret: '1234567890123456',
          events: ['message.sent'],
        },
      ],
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 204 }));

    const response = await handler(buildWebhookTestEvent());

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body) as Record<string, unknown>;
    expect(body['ok']).toBe(true);
    expect(body['httpStatus']).toBe(204);
  });

  it('returns 502 when the webhook destination fails', async () => {
    const { handler, endpoints } = await setup();
    await endpoints.update('leads', {
      webhooks: [
        {
          webhookId: 'w1',
          url: 'https://example.com/hook',
          secret: '1234567890123456',
          events: ['message.sent'],
        },
      ],
    });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));

    const response = await handler(buildWebhookTestEvent());

    expect(response.statusCode).toBe(502);
    const body = JSON.parse(response.body) as Record<string, unknown>;
    expect(body['ok']).toBe(false);
  });
});
