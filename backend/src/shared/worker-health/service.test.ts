import { describe, expect, it } from 'vitest';
import { MemoryJobRepository } from '@/shared/messages/memory-job-repository';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';
import type { WorkerHealthDependencies } from '@/shared/worker-health/service';
import { WorkerHealthService } from '@/shared/worker-health/service';
import type { WorkerMetricsSnapshot } from '@/shared/worker-health/metrics-provider';

const NOW = Date.parse('2026-12-08T13:00:00.000Z');
const FROM = '2026-12-08T12:00:00.000Z';

const METRICS: WorkerMetricsSnapshot = {
  invocations: 4,
  errors: 0,
  throttles: 0,
  avgDurationMs: 1_000,
  maxDurationMs: 2_000,
  buckets: [{ startAt: '2026-12-08T12:55:00.000Z', invocations: 4, errors: 0 }],
};

function buildDependencies(
  overrides: Partial<WorkerHealthDependencies> = {},
): WorkerHealthDependencies {
  return {
    jobs: new MemoryJobRepository(),
    state: new MemoryStateRepository(),
    connections: {
      getStatus: () => Promise.resolve({ status: 'PAIRED' }),
    } as unknown as WorkerHealthDependencies['connections'],
    metrics: {
      getMetrics: () => Promise.resolve(METRICS),
      getAlarms: () => Promise.resolve([]),
    },
    queues: {
      getCounts: () =>
        Promise.resolve({
          visible: 0,
          inFlight: 0,
          delayed: 0,
          oldestMessageAgeSeconds: 0,
        }),
      peek: () => Promise.resolve([]),
    },
    queueUrls: {
      outbound: 'outbound',
      outboundDlq: 'outbound-dlq',
      webhook: 'webhook',
      webhookDlq: 'webhook-dlq',
    },
    now: () => NOW,
    ...overrides,
  };
}

describe('WorkerHealthService', () => {
  it('includes failed jobs updated inside the window', async () => {
    const jobs = new MemoryJobRepository();
    await jobs.createQueued({
      messageId: '01JFAILED',
      apiKeyId: 'key-1',
      to: '+5511999999999',
      text: 'Olá',
      createdAt: FROM,
      ttl: 2_592_000,
    });
    await jobs.markFailed(
      '01JFAILED',
      { code: 'SEND_ERROR', message: 'falha' },
      '2026-12-08T12:30:00.000Z',
    );
    const service = new WorkerHealthService(buildDependencies({ jobs }));

    const result = await service.getHealth(5);

    expect(result.failedJobs).toHaveLength(1);
    expect(result.failedJobs[0]?.messageId).toBe('01JFAILED');
    expect(result.status).toBe('DEGRADED');
  });

  it('returns degraded instead of failing when metrics are unavailable', async () => {
    const jobs = new MemoryJobRepository();
    await jobs.createQueued({
      messageId: '01JFAILED',
      apiKeyId: 'key-1',
      to: '+5511999999999',
      text: 'Olá',
      createdAt: FROM,
      ttl: 2_592_000,
    });
    await jobs.markFailed(
      '01JFAILED',
      { code: 'SEND_ERROR', message: 'falha' },
      '2026-12-08T12:30:00.000Z',
    );
    const metrics = {
      getMetrics: () => Promise.reject(new Error('cloudwatch unavailable')),
      getAlarms: () => Promise.resolve([]),
    };
    const service = new WorkerHealthService(buildDependencies({ metrics, jobs }));

    const result = await service.getHealth(5);

    expect(result.status).toBe('DEGRADED');
    expect(result.checks.find((check) => check.id === 'lambda-errors')?.status).toBe('UNKNOWN');
    expect(result.metrics.failedJobs).toBe(1);
  });

  it('marks DLQ details unavailable when peek fails', async () => {
    const queues = {
      getCounts: () =>
        Promise.resolve({
          visible: 0,
          inFlight: 0,
          delayed: 0,
          oldestMessageAgeSeconds: 0,
        }),
      peek: () => Promise.reject(new Error('sqs unavailable')),
    };
    const service = new WorkerHealthService(buildDependencies({ queues }));

    const result = await service.getHealth(5);

    expect(result.recentDlqAvailable).toBe(false);
    expect(result.recentDlq).toHaveLength(0);
  });

  it('marks no traffic explicitly', async () => {
    const metrics = {
      getMetrics: () =>
        Promise.resolve({
          invocations: 0,
          errors: 0,
          throttles: 0,
          avgDurationMs: 0,
          maxDurationMs: 0,
          buckets: [],
        }),
      getAlarms: () => Promise.resolve([]),
    };
    const service = new WorkerHealthService(buildDependencies({ metrics }));

    const result = await service.getHealth(5);

    expect(result.metrics.hasTraffic).toBe(false);
    expect(result.metrics.successRate).toBe(0);
  });

  it('caches a successful response', async () => {
    const state = new MemoryStateRepository();
    const service = new WorkerHealthService(buildDependencies({ state }));

    const first = await service.getHealth(5);
    const second = await service.getHealth(5);

    expect(second.generatedAt).toBe(first.generatedAt);
  });
});
