import { describe, expect, it, vi } from 'vitest';
import type { APIGatewayProxyEvent } from 'aws-lambda';
import { CONNECTION_STATUS_PAIRED } from '@/shared/core/constants';
import { ConnectionService } from '@/shared/connection/connection-service';
import { MemoryEndpointRepository } from '@/shared/endpoints/memory-repository';
import { EndpointService } from '@/shared/endpoints/service';
import { MemoryJobRepository } from '@/shared/messages/memory-job-repository';
import { findContactRouteEndpointId } from '@/shared/messages/contact-routes';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';
import { SendPolicyService } from '@/worker/state/send-policy';
import { createWebhookIngestHandler } from '@/functions/webhook-ingest';

const WHATSAPP_FIELD = '51bcf3d8-8ed3-43b6-bc72-e50a85677b3a';
const CONSENT_FIELD = '235cd9c3-0cd4-4c62-acd5-96342c779ccc';

function event(token: string): APIGatewayProxyEvent {
  return {
    httpMethod: 'POST',
    resource: '/hooks/{slug}',
    path: '/hooks/leads',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    multiValueHeaders: {},
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    pathParameters: { slug: 'leads' },
    stageVariables: null,
    body: JSON.stringify({
      event: 'CARD_CREATED',
      deliveryId: 'delivery-1',
      card: {
        title: 'Renato',
        fields: {
          [WHATSAPP_FIELD]: { value: '+5515997582881' },
          [CONSENT_FIELD]: { value: true },
        },
      },
    }),
    isBase64Encoded: false,
    requestContext: {} as APIGatewayProxyEvent['requestContext'],
  };
}

async function setup(): Promise<{
  readonly handler: ReturnType<typeof createWebhookIngestHandler>;
  readonly token: string;
  readonly jobs: MemoryJobRepository;
  readonly state: MemoryStateRepository;
  readonly endpointId: string;
}> {
  const endpointRepository = new MemoryEndpointRepository();
  const state = new MemoryStateRepository();
  const endpoints = new EndpointService(endpointRepository, state);
  const created = await endpoints.create(
    {
      slug: 'leads',
      name: 'Leads',
      requiredPaths: [`body.card.fields.${WHATSAPP_FIELD}.value`],
      mapping: {
        to: `body.card.fields.${WHATSAPP_FIELD}.value`,
        text: 'Olá, {{body.card.title}}!',
        idempotencyKey: 'body.deliveryId',
      },
      conditions: [
        { path: `body.card.fields.${CONSENT_FIELD}.value`, operator: 'equals', value: true },
      ],
    },
    { userId: 'admin' },
  );
  const jobs = new MemoryJobRepository();
  const connections = new ConnectionService(state);
  await connections.setStatus(CONNECTION_STATUS_PAIRED);
  return {
    handler: createWebhookIngestHandler({
      endpoints,
      jobs,
      queue: { publish: vi.fn().mockResolvedValue(undefined) },
      connections,
      policy: new SendPolicyService(state),
      state,
      now: () => 1_000,
    }),
    token: created.token,
    jobs,
    state,
    endpointId: created.endpoint.endpointId,
  };
}

describe('webhookIngest', () => {
  it('creates a queued message for a valid Atlas Hub payload', async () => {
    const { handler, token, jobs, state, endpointId } = await setup();
    const response = await handler(event(token));
    expect(response.statusCode).toBe(202);
    const body = JSON.parse(response.body) as { messageId: string; status: string };
    expect(body.status).toBe('QUEUED');
    const job = await jobs.findById(body.messageId);
    expect(job?.to).toBe('+5515997582881');
    expect(job?.text).toBe('Olá, Renato!');
    await expect(findContactRouteEndpointId(state, '+5515997582881')).resolves.toBe(endpointId);
  });

  it('rejects an invalid endpoint token', async () => {
    const { handler } = await setup();
    const response = await handler(event('ep_invalid'));
    expect(response.statusCode).toBe(401);
  });

  it('returns duplicate for the same delivery id', async () => {
    const { handler, token } = await setup();
    const first = await handler(event(token));
    const second = await handler(event(token));
    expect(first.statusCode).toBe(202);
    expect(second.statusCode).toBe(202);
    const firstBody = JSON.parse(first.body) as { messageId: string };
    const secondBody = JSON.parse(second.body) as { messageId: string; duplicate?: boolean };
    expect(secondBody.messageId).toBe(firstBody.messageId);
    expect(secondBody.duplicate).toBe(true);
  });

  it('does not advance round robin when WhatsApp is unpaired', async () => {
    const state = new MemoryStateRepository();
    const endpoints = new EndpointService(new MemoryEndpointRepository(), state);
    const created = await endpoints.create(
      {
        slug: 'leads',
        name: 'Leads',
        requiredPaths: [`body.card.fields.${WHATSAPP_FIELD}.value`],
        mapping: {
          to: `body.card.fields.${WHATSAPP_FIELD}.value`,
          variants: [
            { variantId: 'a', text: 'Olá, {{body.card.title}}!' },
            { variantId: 'b', text: 'Oi, {{body.card.title}}!' },
          ],
          selection: { strategy: 'round_robin' },
          idempotencyKey: 'body.deliveryId',
        },
        conditions: [
          { path: `body.card.fields.${CONSENT_FIELD}.value`, operator: 'equals', value: true },
        ],
      },
      { userId: 'admin' },
    );
    const connections = new ConnectionService(state);
    const handler = createWebhookIngestHandler({
      endpoints,
      jobs: new MemoryJobRepository(),
      queue: { publish: vi.fn().mockResolvedValue(undefined) },
      connections,
      policy: new SendPolicyService(state),
      now: () => 1_000,
    });

    const response = await handler(event(created.token));

    expect(response.statusCode).toBe(409);
    const counter = await state.get(
      `ENDPOINT_VARIANT_COUNTER#${created.endpoint.endpointId}`,
      'counter',
    );
    expect(counter).toBeNull();
  });

  it('stores the selected variant in the job', async () => {
    const endpointRepository = new MemoryEndpointRepository();
    const state = new MemoryStateRepository();
    const endpoints = new EndpointService(endpointRepository, state);
    const created = await endpoints.create(
      {
        slug: 'leads',
        name: 'Leads Variants',
        requiredPaths: [`body.card.fields.${WHATSAPP_FIELD}.value`],
        mapping: {
          to: `body.card.fields.${WHATSAPP_FIELD}.value`,
          variants: [
            { variantId: 'a', text: 'Olá, {{body.card.title}}!', weight: 1 },
            { variantId: 'b', text: 'Oi, {{body.card.title}}!', weight: 1 },
          ],
          selection: { strategy: 'fixed' },
          idempotencyKey: 'body.deliveryId',
        },
        conditions: [
          { path: `body.card.fields.${CONSENT_FIELD}.value`, operator: 'equals', value: true },
        ],
      },
      { userId: 'admin' },
    );
    const jobs = new MemoryJobRepository();
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const handler = createWebhookIngestHandler({
      endpoints,
      jobs,
      queue: { publish: vi.fn().mockResolvedValue(undefined) },
      connections,
      policy: new SendPolicyService(state),
      now: () => 1_000,
    });

    const response = await handler(event(created.token));
    expect(response.statusCode).toBe(202);
    const body = JSON.parse(response.body) as { messageId: string };
    const job = await jobs.findById(body.messageId);
    expect(job?.variantId).toBe('a');
    expect(job?.strategy).toBe('fixed');
    expect(job?.endpointId).toBe(created.endpoint.endpointId);
    expect(job?.text).toBe('Olá, Renato!');
  });

  it('releases the round-robin reservation when the queue publish fails', async () => {
    const state = new MemoryStateRepository();
    const endpoints = new EndpointService(new MemoryEndpointRepository(), state);
    const created = await endpoints.create(
      {
        slug: 'leads',
        name: 'Leads Round Robin',
        requiredPaths: [`body.card.fields.${WHATSAPP_FIELD}.value`],
        mapping: {
          to: `body.card.fields.${WHATSAPP_FIELD}.value`,
          variants: [
            { variantId: 'a', text: 'Olá, {{body.card.title}}!' },
            { variantId: 'b', text: 'Oi, {{body.card.title}}!' },
          ],
          selection: { strategy: 'round_robin' },
          idempotencyKey: 'body.deliveryId',
        },
        conditions: [
          { path: `body.card.fields.${CONSENT_FIELD}.value`, operator: 'equals', value: true },
        ],
      },
      { userId: 'admin' },
    );
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const handler = createWebhookIngestHandler({
      endpoints,
      jobs: new MemoryJobRepository(),
      queue: { publish: vi.fn().mockRejectedValue(new Error('queue down')) },
      connections,
      policy: new SendPolicyService(state),
      now: () => 1_000,
    });

    const response = await handler(event(created.token));

    expect(response.statusCode).toBe(503);
    const counter = await state.get(
      `ENDPOINT_VARIANT_COUNTER#${created.endpoint.endpointId}`,
      'counter',
    );
    expect(counter).toBeNull();
  });

  it('does not consume a round-robin slot for duplicate requests', async () => {
    const state = new MemoryStateRepository();
    const endpoints = new EndpointService(new MemoryEndpointRepository(), state);
    const created = await endpoints.create(
      {
        slug: 'leads',
        name: 'Leads Round Robin',
        requiredPaths: [`body.card.fields.${WHATSAPP_FIELD}.value`],
        mapping: {
          to: `body.card.fields.${WHATSAPP_FIELD}.value`,
          variants: [
            { variantId: 'a', text: 'Olá, {{body.card.title}}!' },
            { variantId: 'b', text: 'Oi, {{body.card.title}}!' },
          ],
          selection: { strategy: 'round_robin' },
          idempotencyKey: 'body.deliveryId',
        },
        conditions: [
          { path: `body.card.fields.${CONSENT_FIELD}.value`, operator: 'equals', value: true },
        ],
      },
      { userId: 'admin' },
    );
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const handler = createWebhookIngestHandler({
      endpoints,
      jobs: new MemoryJobRepository(),
      queue: { publish: vi.fn().mockResolvedValue(undefined) },
      connections,
      policy: new SendPolicyService(state),
      now: () => 1_000,
    });

    const first = await handler(event(created.token));
    const second = await handler(event(created.token));

    expect(first.statusCode).toBe(202);
    expect(second.statusCode).toBe(202);
    const counter = await state.get(
      `ENDPOINT_VARIANT_COUNTER#${created.endpoint.endpointId}`,
      'counter',
    );
    expect(counter?.value['count']).toBe(1);
  });
});
