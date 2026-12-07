import {
  SEND_POLICY_COUNTER_DAY_MS,
  SEND_POLICY_COUNTER_DAY_TTL_SECONDS,
  SEND_POLICY_COUNTER_HOUR_MS,
  SEND_POLICY_COUNTER_HOUR_TTL_SECONDS,
  SEND_POLICY_COUNTER_MINUTE_MS,
  SEND_POLICY_COUNTER_MINUTE_TTL_SECONDS,
  SEND_POLICY_MAX_PER_DAY,
  SEND_POLICY_MAX_PER_HOUR,
  SEND_POLICY_MAX_PER_MINUTE,
  SEND_POLICY_PK,
  SEND_POLICY_RAMP_DAY_1,
  SEND_POLICY_RAMP_DAY_2,
  SEND_POLICY_RAMP_DAY_3,
  SEND_POLICY_RAMP_DAY_4_PLUS,
  SEND_POLICY_WARMUP_COLD_MS,
  SEND_POLICY_WARMUP_RECONNECT_MS,
} from '@/shared/core/constants';
import type { ConnectionSnapshot } from '@/shared/connection/types';
import type { StateRepository } from '@/shared/state/state-repository';
import type { CounterKey, CounterReservation } from '@/shared/state/types';
import { SEND_POLICY_ENABLED, SEND_POLICY_SHADOW } from '@/shared/core/env';

export type SendPolicyBlockReason = 'WARMUP' | 'QUOTA_MINUTE' | 'QUOTA_HOUR' | 'QUOTA_DAY';

export interface SendPolicyLimits {
  readonly warmupColdMs: number;
  readonly warmupReconnectMs: number;
  readonly rampDay1: number;
  readonly rampDay2: number;
  readonly rampDay3: number;
  readonly rampDay4Plus: number;
  readonly maxPerMinute: number;
  readonly maxPerHour: number;
  readonly maxPerDay: number;
}

export interface SendPolicyDecision {
  readonly allowed: boolean;
  readonly shadow: boolean;
  readonly wouldBlock: boolean;
  readonly reason?: SendPolicyBlockReason;
  readonly retryAfterSeconds?: number;
  readonly reservation?: readonly CounterKey[];
}

export const DEFAULT_SEND_POLICY_LIMITS: SendPolicyLimits = {
  warmupColdMs: SEND_POLICY_WARMUP_COLD_MS,
  warmupReconnectMs: SEND_POLICY_WARMUP_RECONNECT_MS,
  rampDay1: SEND_POLICY_RAMP_DAY_1,
  rampDay2: SEND_POLICY_RAMP_DAY_2,
  rampDay3: SEND_POLICY_RAMP_DAY_3,
  rampDay4Plus: SEND_POLICY_RAMP_DAY_4_PLUS,
  maxPerMinute: SEND_POLICY_MAX_PER_MINUTE,
  maxPerHour: SEND_POLICY_MAX_PER_HOUR,
  maxPerDay: SEND_POLICY_MAX_PER_DAY,
};

const MINUTE_INDEX_FIELD = 'quota:minute:';
const HOUR_INDEX_FIELD = 'quota:hour:';
const DAY_INDEX_FIELD = 'quota:day:';
const MILLISECONDS_PER_SECOND = 1_000;
const ONE = 1;
const TWO = 2;
const ZERO = 0;
const SEND_POLICY_REASON_WARMUP = 'WARMUP';
const SEND_POLICY_REASON_QUOTA_MINUTE = 'QUOTA_MINUTE';
const SEND_POLICY_REASON_QUOTA_HOUR = 'QUOTA_HOUR';
const SEND_POLICY_REASON_QUOTA_DAY = 'QUOTA_DAY';

interface PeriodBucket {
  readonly key: CounterKey;
  readonly countLimit: number;
  readonly ttlSeconds: number;
  readonly endMs: number;
  readonly reason: SendPolicyBlockReason;
}

function periodBuckets(nowMs: number, limits: SendPolicyLimits): readonly PeriodBucket[] {
  const minuteIndex = Math.floor(nowMs / SEND_POLICY_COUNTER_MINUTE_MS);
  const hourIndex = Math.floor(nowMs / SEND_POLICY_COUNTER_HOUR_MS);
  const dayIndex = Math.floor(nowMs / SEND_POLICY_COUNTER_DAY_MS);
  return [
    {
      key: { pk: SEND_POLICY_PK, sk: `${MINUTE_INDEX_FIELD}${minuteIndex}` },
      countLimit: limits.maxPerMinute,
      ttlSeconds: SEND_POLICY_COUNTER_MINUTE_TTL_SECONDS,
      endMs: (minuteIndex + ONE) * SEND_POLICY_COUNTER_MINUTE_MS,
      reason: SEND_POLICY_REASON_QUOTA_MINUTE,
    },
    {
      key: { pk: SEND_POLICY_PK, sk: `${HOUR_INDEX_FIELD}${hourIndex}` },
      countLimit: limits.maxPerHour,
      ttlSeconds: SEND_POLICY_COUNTER_HOUR_TTL_SECONDS,
      endMs: (hourIndex + ONE) * SEND_POLICY_COUNTER_HOUR_MS,
      reason: SEND_POLICY_REASON_QUOTA_HOUR,
    },
    {
      key: { pk: SEND_POLICY_PK, sk: `${DAY_INDEX_FIELD}${dayIndex}` },
      countLimit: limits.maxPerDay,
      ttlSeconds: SEND_POLICY_COUNTER_DAY_TTL_SECONDS,
      endMs: (dayIndex + ONE) * SEND_POLICY_COUNTER_DAY_MS,
      reason: SEND_POLICY_REASON_QUOTA_DAY,
    },
  ];
}

function parseTimestamp(value: string | undefined): number | undefined {
  const isMissing = value === undefined || value.length === 0;
  if (isMissing) {
    return undefined;
  }
  const parsed = Date.parse(value);
  const isValid = Number.isFinite(parsed);
  return isValid ? parsed : undefined;
}

function retryAfterSeconds(nowMs: number, endMs: number): number {
  const remainingMs = Math.max(ZERO, endMs - nowMs);
  return Math.ceil(remainingMs / MILLISECONDS_PER_SECOND);
}

function rampLimit(pairedAtMs: number, nowMs: number, limits: SendPolicyLimits): number {
  const elapsed = nowMs - pairedAtMs;
  const elapsedDays = Math.floor(elapsed / SEND_POLICY_COUNTER_DAY_MS);
  const isFirstDay = elapsedDays <= ZERO;
  if (isFirstDay) return limits.rampDay1;
  const isSecondDay = elapsedDays === ONE;
  if (isSecondDay) return limits.rampDay2;
  const isThirdDay = elapsedDays === TWO;
  if (isThirdDay) return limits.rampDay3;
  return limits.rampDay4Plus;
}

function buildReservation(bucket: PeriodBucket): CounterReservation {
  return {
    ...bucket.key,
    limit: bucket.countLimit,
    ttlSeconds: bucket.ttlSeconds,
  };
}

async function readCounter(state: StateRepository, key: CounterKey): Promise<number> {
  const record = await state.get(key.pk, key.sk);
  const isMissing = record === null;
  if (isMissing) return ZERO;
  const value = record.value['count'];
  const isNumber = typeof value === 'number';
  return isNumber ? value : ZERO;
}

export class SendPolicyService {
  constructor(
    private readonly state: StateRepository,
    private readonly limits: SendPolicyLimits = DEFAULT_SEND_POLICY_LIMITS,
    private readonly enabled: boolean = SEND_POLICY_ENABLED,
    private readonly shadow: boolean = SEND_POLICY_SHADOW,
  ) {}

  async reserve(connection: ConnectionSnapshot, nowMs: number): Promise<SendPolicyDecision> {
    const shouldEvaluate = this.enabled || this.shadow;
    const shouldSkip = !shouldEvaluate;
    if (shouldSkip) {
      return { allowed: true, shadow: false, wouldBlock: false };
    }

    const pairedAtMs = parseTimestamp(connection.pairedAt);
    const reconnectedAtMs = parseTimestamp(connection.reconnectedAt);
    const hasPairedAt = pairedAtMs !== undefined;
    if (hasPairedAt) {
      const warmupEndMs = pairedAtMs + this.limits.warmupColdMs;
      const isInColdWarmup = nowMs < warmupEndMs;
      if (isInColdWarmup) {
        return this.blockedDecision(
          SEND_POLICY_REASON_WARMUP,
          retryAfterSeconds(nowMs, warmupEndMs),
        );
      }
    }
    const hasReconnectedAt = reconnectedAtMs !== undefined;
    if (hasReconnectedAt) {
      const reconnectEndMs = reconnectedAtMs + this.limits.warmupReconnectMs;
      const isInReconnectWarmup = nowMs < reconnectEndMs;
      if (isInReconnectWarmup) {
        return this.blockedDecision(
          SEND_POLICY_REASON_WARMUP,
          retryAfterSeconds(nowMs, reconnectEndMs),
        );
      }
    }

    const dailyLimit = hasPairedAt
      ? rampLimit(pairedAtMs, nowMs, this.limits)
      : this.limits.maxPerDay;
    const buckets = periodBuckets(nowMs, this.limits);
    const applyDailyLimit = (bucket: PeriodBucket): PeriodBucket => {
      const isDaily = bucket.reason === SEND_POLICY_REASON_QUOTA_DAY;
      return isDaily ? { ...bucket, countLimit: dailyLimit } : bucket;
    };
    const effectiveBuckets = buckets.map(applyDailyLimit);

    const exceededBucket = await this.findExceededBucket(effectiveBuckets);
    const hasExceededBucket = exceededBucket !== undefined;
    if (hasExceededBucket) {
      return this.blockedDecision(
        exceededBucket.reason,
        retryAfterSeconds(nowMs, exceededBucket.endMs),
      );
    }

    const isShadow = this.shadow;
    if (isShadow) {
      return { allowed: true, shadow: true, wouldBlock: false };
    }

    const counters = effectiveBuckets.map(buildReservation);
    const result = await this.state.reserveCounters(counters);
    const isNotReserved = !result.reserved;
    if (isNotReserved) {
      const minuteBucket = effectiveBuckets[0];
      const hasMinuteBucket = minuteBucket !== undefined;
      const reason = hasMinuteBucket ? minuteBucket.reason : SEND_POLICY_REASON_QUOTA_MINUTE;
      const retry = hasMinuteBucket ? retryAfterSeconds(nowMs, minuteBucket.endMs) : ONE;
      return this.blockedDecision(reason, retry);
    }
    return {
      allowed: true,
      shadow: false,
      wouldBlock: false,
      reservation: counters.map(toCounterKey),
    };
  }

  async release(reservation: readonly CounterKey[] | undefined): Promise<void> {
    const hasReservation = reservation !== undefined && reservation.length > 0;
    const hasNoReservation = !hasReservation;
    if (hasNoReservation) {
      return;
    }
    await this.state.releaseCounters(reservation);
  }

  private async findExceededBucket(
    buckets: readonly PeriodBucket[],
  ): Promise<PeriodBucket | undefined> {
    for (const bucket of buckets) {
      const count = await readCounter(this.state, bucket.key);
      const isExceeded = count >= bucket.countLimit;
      if (isExceeded) return bucket;
    }
    return undefined;
  }

  private blockedDecision(reason: SendPolicyBlockReason, retry: number): SendPolicyDecision {
    if (this.shadow) {
      return {
        allowed: true,
        shadow: true,
        wouldBlock: true,
        reason,
        retryAfterSeconds: retry,
      };
    }
    return {
      allowed: false,
      shadow: false,
      wouldBlock: true,
      reason,
      retryAfterSeconds: retry,
    };
  }
}

function toCounterKey(entry: CounterReservation): CounterKey {
  return { pk: entry.pk, sk: entry.sk };
}
