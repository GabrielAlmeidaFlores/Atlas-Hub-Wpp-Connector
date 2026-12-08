import { describe, expect, it } from 'vitest';
import { evaluateWorkerHealth } from '@/shared/worker-health/health-rules';
import type { WorkerHealthRuleInput } from '@/shared/worker-health/types';

function buildInput(overrides: Partial<WorkerHealthRuleInput> = {}): WorkerHealthRuleInput {
  return {
    metricsAvailable: true,
    invocations: 10,
    errors: 0,
    throttles: 0,
    queueAvailable: true,
    oldestMessageAgeSeconds: 0,
    failedJobsAvailable: true,
    failedJobsCount: 0,
    stuckJobsAvailable: true,
    stuckJobsCount: 0,
    stuckMaxAgeMs: 0,
    outboundDlqVisible: 0,
    webhookDlqVisible: 0,
    outboundDlqAvailable: true,
    webhookDlqAvailable: true,
    alarmsAvailable: true,
    alarms: [{ name: 'atlas-hub-wpp-connector-worker-errors-prod', state: 'OK' }],
    connectionAvailable: true,
    connectionStatus: 'PAIRED',
    ...overrides,
  };
}

describe('worker health rules', () => {
  it('reports healthy when all checks pass', () => {
    const result = evaluateWorkerHealth(buildInput());
    expect(result.status).toBe('HEALTHY');
    expect(result.checks.every((check) => check.status === 'PASS')).toBe(true);
  });

  it('reports critical when the DLQ has messages', () => {
    const result = evaluateWorkerHealth(buildInput({ outboundDlqVisible: 1 }));
    expect(result.status).toBe('CRITICAL');
    expect(result.checks.find((check) => check.id === 'dlq')?.status).toBe('FAIL');
  });

  it('reports degraded when metrics are unavailable', () => {
    const result = evaluateWorkerHealth(buildInput({ metricsAvailable: false }));
    expect(result.status).toBe('DEGRADED');
    expect(result.checks.find((check) => check.id === 'lambda-errors')?.status).toBe('UNKNOWN');
  });

  it('gives alarm state precedence over metric thresholds', () => {
    const result = evaluateWorkerHealth(
      buildInput({
        errors: 1,
        alarms: [
          {
            name: 'atlas-hub-wpp-connector-worker-errors-prod',
            state: 'ALARM',
          },
        ],
      }),
    );
    expect(result.status).toBe('CRITICAL');
    expect(result.checks.find((check) => check.id === 'alarms')?.status).toBe('FAIL');
  });

  it('reports critical for disconnected WhatsApp', () => {
    const result = evaluateWorkerHealth(buildInput({ connectionStatus: 'UNPAIRED' }));
    expect(result.status).toBe('CRITICAL');
    expect(result.checks.find((check) => check.id === 'connection')?.status).toBe('FAIL');
  });

  it('warns when an alarm has insufficient data', () => {
    const result = evaluateWorkerHealth(
      buildInput({
        alarms: [
          {
            name: 'atlas-hub-wpp-connector-worker-errors-prod',
            state: 'INSUFFICIENT_DATA',
          },
        ],
      }),
    );
    expect(result.status).toBe('DEGRADED');
    expect(result.checks.find((check) => check.id === 'alarms')?.status).toBe('WARN');
  });
});
