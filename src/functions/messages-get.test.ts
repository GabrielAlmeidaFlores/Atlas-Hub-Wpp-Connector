import type { APIGatewayProxyEvent } from 'aws-lambda';
import { describe, expect, it } from 'vitest';
import { createMessagesGetHandler } from '@/functions/messages-get';
import { MemoryJobRepository } from '@/shared/messages/memory-job-repository';

const API_KEY_ID = 'key-1';
const MESSAGE_ID = '01JTESTGET';

function buildEvent(tokenId: string, messageId: string | undefined): APIGatewayProxyEvent {
  return {
    httpMethod: 'GET',
    resource: '/messages/{id}',
    path: `/messages/${messageId ?? ''}`,
    headers: {},
    body: null,
    pathParameters: messageId === undefined ? null : { id: messageId },
    queryStringParameters: null,
    requestContext: {
      authorizer: { authType: 'token', tokenId, permission: 'read' },
    },
  } as unknown as APIGatewayProxyEvent;
}

describe('messagesGet handler', () => {
  it('returns a job owned by the API key', async () => {
    const jobs = new MemoryJobRepository();
    await jobs.createQueued({
      messageId: MESSAGE_ID,
      apiKeyId: API_KEY_ID,
      to: '+5511999999999',
      text: 'Olá',
      createdAt: '2026-12-02T18:00:00.000Z',
      ttl: 2_592_000,
    });
    const handler = createMessagesGetHandler({ jobs });

    const result = await handler(buildEvent(API_KEY_ID, MESSAGE_ID));

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body) as Record<string, unknown>;
    expect(body['messageId']).toBe(MESSAGE_ID);
    expect(body['status']).toBe('QUEUED');
    expect(body['text']).toBeUndefined();
  });

  it('hides jobs from other API keys', async () => {
    const jobs = new MemoryJobRepository();
    await jobs.createQueued({
      messageId: MESSAGE_ID,
      apiKeyId: 'other-key',
      to: '+5511999999999',
      text: 'Olá',
      createdAt: '2026-12-02T18:00:00.000Z',
      ttl: 2_592_000,
    });
    const handler = createMessagesGetHandler({ jobs });

    const result = await handler(buildEvent(API_KEY_ID, MESSAGE_ID));

    expect(result.statusCode).toBe(404);
  });

  it('returns 404 for an unknown message', async () => {
    const jobs = new MemoryJobRepository();
    const handler = createMessagesGetHandler({ jobs });

    const result = await handler(buildEvent(API_KEY_ID, MESSAGE_ID));

    expect(result.statusCode).toBe(404);
  });
});
