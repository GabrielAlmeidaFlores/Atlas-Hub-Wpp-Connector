import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HUMAN_TIMING_CONFIG,
  TIMING_PRESENCE_COMPOSING,
  TIMING_PRESENCE_PAUSED,
  buildTimingPlan,
  sampleCooldown,
  sampleReadDelay,
  type RandomInt,
} from '@/worker/whatsapp/human-timing';

const SEED = 42;
const WPM_SAMPLES = 1_000;
const WPM_TOLERANCE = 2;

function seededRandom(seed: number): RandomInt {
  let state = seed;
  return (min: number, max: number): number => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return min + (state % (max - min + 1));
  };
}

describe('human timing', () => {
  it('builds a bounded plan with pauses for long messages', () => {
    const plan = buildTimingPlan(500, seededRandom(SEED));
    expect(plan.wpm).toBeGreaterThanOrEqual(DEFAULT_HUMAN_TIMING_CONFIG.wpmMin);
    expect(plan.wpm).toBeLessThanOrEqual(DEFAULT_HUMAN_TIMING_CONFIG.wpmMax);
    expect(plan.pauseCount).toBeGreaterThanOrEqual(2);
    expect(plan.pauseCount).toBeLessThanOrEqual(DEFAULT_HUMAN_TIMING_CONFIG.maxPauseCount);
    expect(plan.totalDurationMs).toBeLessThanOrEqual(DEFAULT_HUMAN_TIMING_CONFIG.maxTotalMs);
    const last = plan.segments.at(-1);
    expect(last?.presence).toBe(TIMING_PRESENCE_PAUSED);
    const composingDuration = plan.segments
      .filter((segment) => segment.presence === TIMING_PRESENCE_COMPOSING)
      .reduce((sum, segment) => sum + segment.durationMs, 0);
    expect(composingDuration).toBe(plan.typingDurationMs);
  });

  it('keeps the total duration under the configured cap', () => {
    const config = { ...DEFAULT_HUMAN_TIMING_CONFIG, maxTotalMs: 10_000 };
    const plan = buildTimingPlan(10_000, seededRandom(SEED), config);
    expect(plan.totalDurationMs).toBeLessThanOrEqual(config.maxTotalMs);
  });

  it('samples WPM around the configured mean', () => {
    const randomInt = seededRandom(SEED);
    let total = 0;
    for (let index = 0; index < WPM_SAMPLES; index += 1) {
      total += buildTimingPlan(100, randomInt).wpm;
    }
    const average = total / WPM_SAMPLES;
    expect(average).toBeGreaterThanOrEqual(45 - WPM_TOLERANCE);
    expect(average).toBeLessThanOrEqual(45 + WPM_TOLERANCE);
  });

  it('samples read delays and long cooldown breaks in range', () => {
    const randomInt = seededRandom(SEED);
    const readDelay = sampleReadDelay(randomInt);
    expect(readDelay).toBeGreaterThanOrEqual(DEFAULT_HUMAN_TIMING_CONFIG.readDelayMinMs);
    expect(readDelay).toBeLessThanOrEqual(DEFAULT_HUMAN_TIMING_CONFIG.longReadMaxMs);
    const cooldown = sampleCooldown(randomInt, DEFAULT_HUMAN_TIMING_CONFIG.longBreakEvery);
    expect(cooldown).toBeGreaterThanOrEqual(DEFAULT_HUMAN_TIMING_CONFIG.longBreakMinMs);
    expect(cooldown).toBeLessThanOrEqual(DEFAULT_HUMAN_TIMING_CONFIG.longBreakMaxMs);
  });

  it('passes only safe integer bounds to randomInt', () => {
    const bounds: { readonly min: number; readonly max: number }[] = [];
    const randomInt: RandomInt = (min, max) => {
      bounds.push({ min, max });
      return min;
    };
    const plan = buildTimingPlan(100, randomInt);
    expect(bounds.length).toBeGreaterThan(0);
    for (const bound of bounds) {
      expect(Number.isSafeInteger(bound.min)).toBe(true);
      expect(Number.isSafeInteger(bound.max)).toBe(true);
    }
    for (const segment of plan.segments) {
      expect(Number.isSafeInteger(segment.durationMs)).toBe(true);
    }
  });
});
