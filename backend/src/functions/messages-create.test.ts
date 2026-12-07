import type { APIGatewayProxyEvent } from 'aws-lambda';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMessagesCreateHandler } from '@/functions/messages-create';
import { CONNECTION_STATUS_PAIRED } from '@/shared/core/constants';
import { ConnectionService } from '@/shared/connection/connection-service';
import { MemoryJobRepository } from '@/shared/messages/memory-job-repository';
import type { OutboundQueue } from '@/shared/queue/outbound-queue';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';
import { DEFAULT_SEND_POLICY_LIMITS, SendPolicyService } from '@/worker/state/send-policy';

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
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const handler = createMessagesCreateHandler({
      jobs,
      queue,
      connections,
      policy: new SendPolicyService(state),
    });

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
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    const handler = createMessagesCreateHandler({
      jobs,
      queue,
      connections,
      policy: new SendPolicyService(state),
    });

    const result = await handler(buildEvent());

    expect(result.statusCode).toBe(409);
    expect(publish).not.toHaveBeenCalled();
  });

  it('rejects invalid payloads', async () => {
    const jobs = new MemoryJobRepository();
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const handler = createMessagesCreateHandler({
      jobs,
      queue,
      connections,
      policy: new SendPolicyService(state),
    });

    const result = await handler(
      buildEvent({ body: JSON.stringify({ to: '11999999999', text: '' }) }),
    );

    expect(result.statusCode).toBe(400);
  });

  it('returns 429 during connection warm-up', async () => {
    const jobs = new MemoryJobRepository();
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const handler = createMessagesCreateHandler({
      jobs,
      queue,
      connections,
      policy: new SendPolicyService(state, DEFAULT_SEND_POLICY_LIMITS, true, false),
    });

    const result = await handler(buildEvent());

    expect(result.statusCode).toBe(429);
    expect(publish).not.toHaveBeenCalled();
  });

  it('does not consume quota for an idempotent duplicate', async () => {
    const jobs = new MemoryJobRepository();
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    const oldPairedAt = new Date(Date.now() - 30 * 24 * 60 * 60 * 1_000).toISOString();
    await connections.setStatus(CONNECTION_STATUS_PAIRED, {
      pairedAt: oldPairedAt,
      reconnectedAt: oldPairedAt,
      warmupCompletedAt: oldPairedAt,
    });
    const policy = new SendPolicyService(
      state,
      { ...DEFAULT_SEND_POLICY_LIMITS, maxPerMinute: 1 },
      true,
      false,
    );
    const handler = createMessagesCreateHandler({ jobs, queue, connections, policy });
    const body = JSON.stringify({
      to: '+5511999999999',
      text: 'Olá',
      idempotencyKey: 'delivery-1',
    });

    const first = await handler(buildEvent({ body }));
    const second = await handler(buildEvent({ body }));
    const third = await handler(
      buildEvent({
        body: JSON.stringify({
          to: '+5511999999999',
          text: 'Outra mensagem',
          idempotencyKey: 'delivery-2',
        }),
      }),
    );

    expect(first.statusCode).toBe(202);
    expect(second.statusCode).toBe(202);
    expect(third.statusCode).toBe(429);
  });

  it('rejects missing API key context', async () => {
    const jobs = new MemoryJobRepository();
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const handler = createMessagesCreateHandler({
      jobs,
      queue,
      connections,
      policy: new SendPolicyService(state),
    });

    const result = await handler(buildEvent({ requestContext: { authorizer: {} } }));

    expect(result.statusCode).toBe(401);
  });
});
