import { describe, expect, it } from 'vitest';
import { SEND_POLICY_COUNTER_MINUTE_MS, SEND_POLICY_PK } from '@/shared/core/constants';
import type { ConnectionSnapshot } from '@/shared/connection/types';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';
import {
  DEFAULT_SEND_POLICY_LIMITS,
  SendPolicyService,
  type SendPolicyLimits,
} from '@/worker/state/send-policy';

const NOW = Date.parse('2026-12-07T12:00:00.000Z');
const OLD_PAIRED_AT = new Date(NOW - 10 * 24 * 60 * 60 * 1_000).toISOString();

function limits(overrides: Partial<SendPolicyLimits> = {}): SendPolicyLimits {
  return {
    ...DEFAULT_SEND_POLICY_LIMITS,
    warmupColdMs: 0,
    warmupReconnectMs: 0,
    maxPerMinute: 100,
    maxPerHour: 100,
    maxPerDay: 100,
    ...overrides,
  };
}

function connection(overrides: Partial<ConnectionSnapshot> = {}): ConnectionSnapshot {
  return {
    status: 'PAIRED',
    pairedAt: OLD_PAIRED_AT,
    ...overrides,
  };
}

describe('SendPolicyService', () => {
  it('reserves quota and blocks a second send in the same minute', async () => {
    const state = new MemoryStateRepository();
    const policy = new SendPolicyService(state, limits({ maxPerMinute: 1 }), true, false);
    const first = await policy.reserve(connection(), NOW);
    expect(first.allowed).toBe(true);
    expect(first.reservation).toHaveLength(3);

    const second = await policy.reserve(connection(), NOW);
    expect(second.allowed).toBe(false);
    expect(second.reason).toBe('QUOTA_MINUTE');
    expect(second.retryAfterSeconds).toBeGreaterThan(0);

    await policy.release(first.reservation);
    const third = await policy.reserve(connection(), NOW);
    expect(third.allowed).toBe(true);
  });

  it('blocks during cold warm-up and reports retry time', async () => {
    const state = new MemoryStateRepository();
    const policy = new SendPolicyService(state, limits({ warmupColdMs: 60_000 }), true, false);
    const pairedAt = new Date(NOW - 1_000).toISOString();
    const decision = await policy.reserve(connection({ pairedAt }), NOW);
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('WARMUP');
    expect(decision.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('applies the daily ramp', async () => {
    const state = new MemoryStateRepository();
    const policy = new SendPolicyService(
      state,
      limits({ maxPerDay: 100, rampDay1: 1 }),
      true,
      false,
    );
    const pairedAt = new Date(NOW - 60_000).toISOString();
    const first = await policy.reserve(connection({ pairedAt }), NOW);
    expect(first.allowed).toBe(true);
    const second = await policy.reserve(connection({ pairedAt }), NOW);
    expect(second.allowed).toBe(false);
    expect(second.reason).toBe('QUOTA_DAY');
  });

  it('does not block in shadow mode but reports wouldBlock', async () => {
    const state = new MemoryStateRepository();
    const normal = new SendPolicyService(state, limits({ maxPerMinute: 1 }), true, false);
    await normal.reserve(connection(), NOW);
    const shadow = new SendPolicyService(state, limits({ maxPerMinute: 1 }), true, true);
    const decision = await shadow.reserve(connection(), NOW);
    expect(decision.allowed).toBe(true);
    expect(decision.shadow).toBe(true);
    expect(decision.wouldBlock).toBe(true);
    expect(decision.reason).toBe('QUOTA_MINUTE');
  });

  it('does nothing when the policy is disabled and shadow is off', async () => {
    const state = new MemoryStateRepository();
    const policy = new SendPolicyService(state, limits(), false, false);
    const decision = await policy.reserve(connection(), NOW);
    expect(decision.allowed).toBe(true);
    expect(decision.reservation).toBeUndefined();
    expect(decision.shadow).toBe(false);
  });

  it('evaluates and reports blocks when disabled but shadow is on', async () => {
    const state = new MemoryStateRepository();
    const policy = new SendPolicyService(state, limits({ warmupColdMs: 60_000 }), false, true);
    const pairedAt = new Date(NOW - 1_000).toISOString();
    const decision = await policy.reserve(connection({ pairedAt }), NOW);
    expect(decision.allowed).toBe(true);
    expect(decision.shadow).toBe(true);
    expect(decision.wouldBlock).toBe(true);
    expect(decision.reason).toBe('WARMUP');
  });

  it('exposes the minute bucket key for diagnostics', async () => {
    const state = new MemoryStateRepository();
    const policy = new SendPolicyService(state, limits({ maxPerMinute: 1 }), true, false);
    await policy.reserve(connection(), NOW);
    const minuteIndex = Math.floor(NOW / SEND_POLICY_COUNTER_MINUTE_MS);
    const record = await state.get(SEND_POLICY_PK, `quota:minute:${minuteIndex}`);
    expect(record?.value['count']).toBe(1);
  });
});
