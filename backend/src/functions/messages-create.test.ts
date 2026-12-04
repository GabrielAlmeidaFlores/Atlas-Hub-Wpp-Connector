import type { APIGatewayProxyEvent } from 'aws-lambda';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMessagesCreateHandler } from '@/functions/messages-create';
import { CONNECTION_STATUS_PAIRED } from '@/shared/core/constants';
import { ConnectionService } from '@/shared/connection/connection-service';
import { MemoryJobRepository } from '@/shared/messages/memory-job-repository';
import type { OutboundQueue } from '@/shared/queue/outbound-queue';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';

const API_KEY_ID = 'key-1';
const publish = vi.fn().mockResolvedValue(undefined);
const queue = { publish } as unknown as OutboundQueue;

function buildEvent(overrides: Record<string, unknown> = {}): APIGatewayProxyEvent {
  return {
    httpMethod: 'POST',
    resource: '/messages',
    path: '/messages',
    headers: {},
    body: JSON.stringify({ to: '+5511999999999', text: 'Olá' }),
    pathParameters: null,
    queryStringParameters: null,
    requestContext: {
      authorizer: { authType: 'token', tokenId: API_KEY_ID, permission: 'write' },
    },
    ...overrides,
  } as unknown as APIGatewayProxyEvent;
}

describe('messagesCreate handler', () => {
  beforeEach(() => {
    publish.mockClear();
  });

  it('enqueues a message when WhatsApp is paired', async () => {
    const jobs = new MemoryJobRepository();
    const connections = new ConnectionService(new MemoryStateRepository());
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const handler = createMessagesCreateHandler({ jobs, queue, connections });

    const result = await handler(buildEvent());

    expect(result.statusCode).toBe(202);
    const body = JSON.parse(result.body) as Record<string, unknown>;
    expect(body['status']).toBe('QUEUED');
    const job = await jobs.findById(String(body['messageId']));
    expect(job?.apiKeyId).toBe(API_KEY_ID);
    expect(publish).toHaveBeenCalledWith(body['messageId'], 0);
  });

  it('rejects when WhatsApp is not paired', async () => {
    const jobs = new MemoryJobRepository();
    const connections = new ConnectionService(new MemoryStateRepository());
    const handler = createMessagesCreateHandler({ jobs, queue, connections });

    const result = await handler(buildEvent());

    expect(result.statusCode).toBe(409);
    expect(publish).not.toHaveBeenCalled();
  });

  it('rejects invalid payloads', async () => {
    const jobs = new MemoryJobRepository();
    const connections = new ConnectionService(new MemoryStateRepository());
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const handler = createMessagesCreateHandler({ jobs, queue, connections });

    const result = await handler(
      buildEvent({ body: JSON.stringify({ to: '11999999999', text: '' }) }),
    );

    expect(result.statusCode).toBe(400);
  });

  it('rejects missing API key context', async () => {
    const jobs = new MemoryJobRepository();
    const connections = new ConnectionService(new MemoryStateRepository());
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const handler = createMessagesCreateHandler({ jobs, queue, connections });

    const result = await handler(buildEvent({ requestContext: { authorizer: {} } }));

    expect(result.statusCode).toBe(401);
  });
});
