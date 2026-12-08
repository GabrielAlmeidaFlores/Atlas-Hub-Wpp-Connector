import type { APIGatewayProxyEvent } from 'aws-lambda';
import { describe, expect, it, vi } from 'vitest';
import { createAdminWorkerHealthHandler } from '@/functions/admin-worker-health';
import type { WorkerHealthService } from '@/shared/worker-health/service';
import type { WorkerHealthResponse } from '@/shared/worker-health/types';

const RESPONSE: WorkerHealthResponse = {
  window: {
    hours: 5,
    from: '2026-12-08T08:00:00.000Z',
    to: '2026-12-08T13:00:00.000Z',
  },
  status: 'HEALTHY',
  summary: 'Todos os checks passaram.',
  generatedAt: '2026-12-08T13:00:00.000Z',
  stale: false,
  checks: [],
  metrics: {
    available: true,
    invocations: 1,
    errors: 0,
    throttles: 0,
    successRate: 100,
    hasTraffic: true,
    retries: 0,
    failedJobs: 0,
    avgDurationMs: 100,
    maxDurationMs: 100,
    buckets: [],
  },
  queue: {
    available: true,
    visible: 0,
    inFlight: 0,
    delayed: 0,
    oldestMessageAgeSeconds: 0,
  },
  dlq: {
    outbound: { available: true, visible: 0, inFlight: 0 },
    webhook: { available: true, visible: 0, inFlight: 0 },
  },
  failedJobs: [],
  stuckJobs: [],
  recentDlq: [],
  recentDlqAvailable: true,
  failedJobsTruncated: false,
  stuckJobsTruncated: false,
  alarms: [],
  connection: { available: true, status: 'PAIRED' },
};

function buildEvent(overrides: Record<string, unknown> = {}): APIGatewayProxyEvent {
  return {
    resource: '/admin/worker-health',
    path: '/admin/worker-health',
    httpMethod: 'GET',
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

describe('adminWorkerHealth handler', () => {
  it('returns the worker health response', async () => {
    const getHealth = vi.fn().mockResolvedValue(RESPONSE);
    const handler = createAdminWorkerHealthHandler({
      service: { getHealth } as unknown as WorkerHealthService,
    });

    const result = await handler(buildEvent({ queryStringParameters: { hours: '5' } }));

    expect(result.statusCode).toBe(200);
    expect(getHealth).toHaveBeenCalledWith(5);
  });

  it('rejects an invalid hours value', async () => {
    const getHealth = vi.fn().mockResolvedValue(RESPONSE);
    const handler = createAdminWorkerHealthHandler({
      service: { getHealth } as unknown as WorkerHealthService,
    });

    const result = await handler(buildEvent({ queryStringParameters: { hours: '0' } }));

    expect(result.statusCode).toBe(400);
    expect(getHealth).not.toHaveBeenCalled();
  });

  it('rejects a request without an authorizer', async () => {
    const getHealth = vi.fn().mockResolvedValue(RESPONSE);
    const handler = createAdminWorkerHealthHandler({
      service: { getHealth } as unknown as WorkerHealthService,
    });

    const result = await handler(buildEvent({ requestContext: {} }));

    expect(result.statusCode).toBe(403);
    expect(getHealth).not.toHaveBeenCalled();
  });
});
