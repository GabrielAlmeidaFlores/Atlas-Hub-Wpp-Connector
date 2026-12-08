import type { APIGatewayProxyEvent } from 'aws-lambda';
import { describe, expect, it, vi } from 'vitest';
import { createAdminJobsHandler } from '@/functions/admin-jobs';
import { AuditService } from '@/shared/audit/service';
import { MemoryAuditRepository } from '@/shared/audit/memory-repository';
import { MemoryJobRepository } from '@/shared/messages/memory-job-repository';
import type { OutboundQueue } from '@/shared/queue/outbound-queue';

const API_KEY_ID = 'key-1';

function buildEvent(
  resource: string,
  httpMethod: string,
  overrides: Record<string, unknown> = {},
): APIGatewayProxyEvent {
  return {
    resource,
    path: resource,
    httpMethod,
    headers: {},
    body: null,
    pathParameters: null,
    queryStringParameters: null,
    requestContext: {
      authorizer: {
        authType: 'cognito',
        userId: 'admin-1',
        email: 'admin@atlas.local',
        groups: 'ADMIN_MASTER',
      },
    },
    ...overrides,
  } as unknown as APIGatewayProxyEvent;
}

async function createJob(
  jobs: MemoryJobRepository,
  messageId: string,
  text = 'Olá',
): Promise<void> {
  await jobs.createQueued({
    messageId,
    apiKeyId: API_KEY_ID,
    to: '+5511999999999',
    text,
    createdAt: '2026-12-02T18:00:00.000Z',
    ttl: 2_592_000,
  });
}

describe('adminJobs handler', () => {
  it('lists jobs by status', async () => {
    const jobs = new MemoryJobRepository();
    await createJob(jobs, '01JA');
    await jobs.markFailed('01JA', { code: 'X', message: 'erro' }, '2026-12-02T18:01:00.000Z');
    const audit = new AuditService(new MemoryAuditRepository());
    const publish = vi.fn().mockResolvedValue(undefined);
    const handler = createAdminJobsHandler({
      jobs,
      queue: { publish } as unknown as OutboundQueue,
      audit,
    });

    const result = await handler(
      buildEvent('/admin/jobs', 'GET', {
        queryStringParameters: { status: 'FAILED', limit: '10' },
      }),
    );

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body) as { items: Record<string, unknown>[] };
    expect(body.items).toHaveLength(1);
    expect(body.items[0]?.['textPreview']).toBe('Olá');
  });

  it('lists all jobs when status is ALL', async () => {
    const jobs = new MemoryJobRepository();
    await jobs.createQueued({
      messageId: '01JA',
      apiKeyId: API_KEY_ID,
      to: '+5511999999999',
      text: 'Antigo',
      createdAt: '2026-12-02T18:00:00.000Z',
      ttl: 2_592_000,
    });
    await jobs.createQueued({
      messageId: '01JB',
      apiKeyId: API_KEY_ID,
      to: '+5511999999999',
      text: 'Novo',
      createdAt: '2026-12-02T19:00:00.000Z',
      ttl: 2_592_000,
    });
    await jobs.markFailed('01JA', { code: 'X', message: 'erro' }, '2026-12-02T18:01:00.000Z');
    const handler = createAdminJobsHandler({
      jobs,
      queue: { publish: vi.fn() } as unknown as OutboundQueue,
      audit: new AuditService(new MemoryAuditRepository()),
    });

    const result = await handler(
      buildEvent('/admin/jobs', 'GET', {
        queryStringParameters: { status: 'ALL', limit: '10' },
      }),
    );

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body) as { items: Record<string, unknown>[] };
    expect(body.items.map((item) => item['messageId'])).toEqual(['01JB', '01JA']);
  });

  it('includes variant metadata in the job view', async () => {
    const jobs = new MemoryJobRepository();
    await jobs.createQueued({
      messageId: '01JV',
      apiKeyId: API_KEY_ID,
      to: '+5511999999999',
      text: 'Olá',
      createdAt: '2026-12-02T18:00:00.000Z',
      ttl: 2_592_000,
      endpointId: 'endpoint-1',
      variantId: 'variant-a',
      strategy: 'weighted',
    });
    await jobs.markFailed('01JV', { code: 'X', message: 'erro' }, '2026-12-02T18:01:00.000Z');
    const handler = createAdminJobsHandler({
      jobs,
      queue: { publish: vi.fn() } as unknown as OutboundQueue,
      audit: new AuditService(new MemoryAuditRepository()),
    });

    const result = await handler(
      buildEvent('/admin/jobs', 'GET', {
        queryStringParameters: { status: 'FAILED', limit: '10' },
      }),
    );

    const body = JSON.parse(result.body) as { items: Record<string, unknown>[] };
    expect(body.items[0]?.['endpointId']).toBe('endpoint-1');
    expect(body.items[0]?.['variantId']).toBe('variant-a');
    expect(body.items[0]?.['strategy']).toBe('weighted');
  });

  it('requeues a failed job with a new delivery attempt', async () => {
    const jobs = new MemoryJobRepository();
    await createJob(jobs, '01JB');
    await jobs.markFailed('01JB', { code: 'X', message: 'erro' }, '2026-12-02T18:01:00.000Z');
    const publish = vi.fn().mockResolvedValue(undefined);
    const audit = new AuditService(new MemoryAuditRepository());
    const handler = createAdminJobsHandler({
      jobs,
      queue: { publish } as unknown as OutboundQueue,
      audit,
    });

    const result = await handler(
      buildEvent('/admin/jobs/{id}/requeue', 'POST', {
        pathParameters: { id: '01JB' },
      }),
    );

    expect(result.statusCode).toBe(202);
    expect(publish).toHaveBeenCalledWith('01JB', 1);
    await expect(jobs.findById('01JB')).resolves.toMatchObject({ status: 'QUEUED' });
  });

  it('reveals text and records audit', async () => {
    const jobs = new MemoryJobRepository();
    await createJob(jobs, '01JC', 'Mensagem secreta');
    const auditRepository = new MemoryAuditRepository();
    const audit = new AuditService(auditRepository);
    const handler = createAdminJobsHandler({
      jobs,
      queue: { publish: vi.fn() } as unknown as OutboundQueue,
      audit,
    });

    const result = await handler(
      buildEvent('/admin/jobs/{id}/reveal', 'POST', {
        pathParameters: { id: '01JC' },
      }),
    );

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body) as Record<string, unknown>;
    expect(body['text']).toBe('Mensagem secreta');
    await expect(auditRepository.list()).resolves.toHaveLength(1);
  });

  it('resolves an UNKNOWN job as FAILED', async () => {
    const jobs = new MemoryJobRepository();
    await createJob(jobs, '01JD');
    await jobs.markUnknown('01JD', '2026-12-02T18:01:00.000Z');
    const audit = new AuditService(new MemoryAuditRepository());
    const handler = createAdminJobsHandler({
      jobs,
      queue: { publish: vi.fn() } as unknown as OutboundQueue,
      audit,
    });

    const result = await handler(
      buildEvent('/admin/jobs/{id}/resolve', 'POST', {
        pathParameters: { id: '01JD' },
        body: JSON.stringify({
          resolution: 'FAILED',
          errorCode: 'MANUAL',
          errorMessage: 'Falha confirmada',
        }),
      }),
    );

    expect(result.statusCode).toBe(200);
    await expect(jobs.findById('01JD')).resolves.toMatchObject({ status: 'FAILED' });
  });
});
