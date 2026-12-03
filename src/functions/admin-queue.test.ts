import type { APIGatewayProxyEvent } from 'aws-lambda';
import { describe, expect, it, vi } from 'vitest';
import { createAdminQueueHandler } from '@/functions/admin-queue';
import { MemoryJobRepository } from '@/shared/messages/memory-job-repository';
import type { OutboundQueue } from '@/shared/queue/outbound-queue';

const API_KEY_ID = 'key-1';

function buildEvent(resource: string): APIGatewayProxyEvent {
  return {
    resource,
    path: resource,
    httpMethod: 'GET',
    headers: {},
    body: null,
    pathParameters: null,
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

async function createJob(jobs: MemoryJobRepository, messageId: string): Promise<void> {
  await jobs.createQueued({
    messageId,
    apiKeyId: API_KEY_ID,
    to: '+5511999999999',
    text: 'Mensagem de fila',
    createdAt: '2026-12-02T18:00:00.000Z',
    ttl: 2_592_000,
  });
}

describe('adminQueue handler', () => {
  it('returns queue counts and job previews', async () => {
    const jobs = new MemoryJobRepository();
    await createJob(jobs, '01JQ');
    const queue = {
      getCounts: vi.fn().mockResolvedValue({ visible: 1, inFlight: 0, delayed: 0 }),
      getDlqCounts: vi.fn().mockResolvedValue({ visible: 0, inFlight: 0, delayed: 0 }),
      peekDlq: vi.fn().mockResolvedValue([]),
    } as unknown as OutboundQueue;
    const handler = createAdminQueueHandler({ jobs, queue });

    const result = await handler(buildEvent('/admin/queue'));

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body) as {
      counts: { visible: number };
      messages: Record<string, unknown>[];
    };
    expect(body.counts.visible).toBe(1);
    expect(body.messages[0]?.['textPreview']).toBe('Mensagem de fila');
    expect(body.messages[0]?.['to']).toBe('***9999');
  });

  it('returns DLQ messages joined with jobs', async () => {
    const jobs = new MemoryJobRepository();
    await createJob(jobs, '01JDLQ');
    const queue = {
      getCounts: vi.fn(),
      getDlqCounts: vi.fn().mockResolvedValue({ visible: 1, inFlight: 0, delayed: 0 }),
      peekDlq: vi.fn().mockResolvedValue([
        {
          messageId: '01JDLQ',
          sqsMessageId: 'sqs-1',
          approximateReceiveCount: 3,
        },
      ]),
    } as unknown as OutboundQueue;
    const handler = createAdminQueueHandler({ jobs, queue });

    const result = await handler(buildEvent('/admin/dlq'));

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body) as {
      counts: { visible: number };
      messages: Record<string, unknown>[];
    };
    expect(body.counts.visible).toBe(1);
    expect(body.messages[0]?.['messageId']).toBe('01JDLQ');
    expect(body.messages[0]?.['status']).toBe('QUEUED');
  });
});
