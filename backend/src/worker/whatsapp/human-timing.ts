export type RandomInt = (min: number, max: number) => number;

export interface HumanTimingConfig {
  readonly wpmMean: number;
  readonly wpmStdDev: number;
  readonly wpmMin: number;
  readonly wpmMax: number;
  readonly charsPerWord: number;
  readonly minTypingMs: number;
  readonly maxTotalMs: number;
  readonly minComposingSegmentMs: number;
  readonly presenceRefreshMs: number;
  readonly maxPauseCount: number;
  readonly pauseMinMs: number;
  readonly pauseMaxMs: number;
  readonly readDelayMedianMs: number;
  readonly readDelaySigma: number;
  readonly readDelayMinMs: number;
  readonly readDelayMaxMs: number;
  readonly longReadChance: number;
  readonly longReadMinMs: number;
  readonly longReadMaxMs: number;
  readonly cooldownMedianMs: number;
  readonly cooldownSigma: number;
  readonly cooldownMinMs: number;
  readonly cooldownMaxMs: number;
  readonly longBreakEvery: number;
  readonly longBreakMinMs: number;
  readonly longBreakMaxMs: number;
}

export const TIMING_PRESENCE_COMPOSING = 'composing';
export const TIMING_PRESENCE_PAUSED = 'paused';

export interface TimingSegment {
  readonly presence: typeof TIMING_PRESENCE_COMPOSING | typeof TIMING_PRESENCE_PAUSED;
  readonly durationMs: number;
}

export interface TimingPlan {
  readonly segments: readonly TimingSegment[];
  readonly typingDurationMs: number;
  readonly totalDurationMs: number;
  readonly wpm: number;
  readonly pauseCount: number;
}

const UNIT_MAX = 1_000_000;
const UNIT_MIN = 0;
const UNIT_HALF = 0.5;
const LONG_TEXT_LIMIT = 80;
const MEDIUM_TEXT_LIMIT = 200;
const LARGE_TEXT_LIMIT = 400;
const MINUS_ONE = -1;
const ONE = 1;
const TWO = 2;
const ZERO = 0;
const MAX_PAUSE_PROBABILITY = 0.4;
const MILLISECONDS_PER_SECOND = 1_000;
const SECONDS_PER_MINUTE = 60;

export const DEFAULT_HUMAN_TIMING_CONFIG: HumanTimingConfig = {
  wpmMean: 45,
  wpmStdDev: 12,
  wpmMin: 25,
  wpmMax: 70,
  charsPerWord: 5,
  minTypingMs: 800,
  maxTotalMs: 180_000,
  minComposingSegmentMs: 500,
  presenceRefreshMs: 8_000,
  maxPauseCount: 3,
  pauseMinMs: 800,
  pauseMaxMs: 4_000,
  readDelayMedianMs: 5_000,
  readDelaySigma: 0.6,
  readDelayMinMs: 2_000,
  readDelayMaxMs: 30_000,
  longReadChance: 0.05,
  longReadMinMs: 30_000,
  longReadMaxMs: 120_000,
  cooldownMedianMs: 90_000,
  cooldownSigma: 0.45,
  cooldownMinMs: 45_000,
  cooldownMaxMs: 300_000,
  longBreakEvery: 20,
  longBreakMinMs: 300_000,
  longBreakMaxMs: 900_000,
};

function isMoreThanOne(value: number): boolean {
  const isMore = value > ONE;
  return isMore;
}

function isPositive(value: number): boolean {
  const isAboveZero = value > ZERO;
  return isAboveZero;
}

function sumDurations(values: readonly number[]): number {
  let total = ZERO;
  for (const value of values) {
    total += value;
  }
  return total;
}

function sumSegmentDurations(segments: readonly TimingSegment[]): number {
  let total = ZERO;
  for (const segment of segments) {
    total += segment.durationMs;
  }
  return total;
}

function clamp(value: number, min: number, max: number): number {
  const isBelow = value < min;
  if (isBelow) return min;
  const isAbove = value > max;
  if (isAbove) return max;
  return value;
}

function sampleUnit(randomInt: RandomInt): number {
  const value = randomInt(UNIT_MIN, UNIT_MAX);
  return value / UNIT_MAX;
}

function sampleNormal(randomInt: RandomInt, mean: number, stdDev: number): number {
  const firstUnit = sampleUnit(randomInt);
  const secondUnit = sampleUnit(randomInt);
  const safeFirst = firstUnit === ZERO ? Number.EPSILON : firstUnit;
  const magnitude = Math.sqrt(MINUS_ONE * TWO * Math.log(safeFirst));
  const angle = TWO * Math.PI * secondUnit;
  const normal = magnitude * Math.cos(angle);
  return mean + normal * stdDev;
}

function sampleLogNormal(
  randomInt: RandomInt,
  median: number,
  sigma: number,
  min: number,
  max: number,
): number {
  const normal = sampleNormal(randomInt, ZERO, ONE);
  const value = median * Math.exp(sigma * normal);
  return clamp(value, min, max);
}

function sampleWpm(randomInt: RandomInt, config: HumanTimingConfig): number {
  const sampled = sampleNormal(randomInt, config.wpmMean, config.wpmStdDev);
  return sampleRoundedClamp(sampled, config.wpmMin, config.wpmMax);
}

function sampleRoundedClamp(value: number, min: number, max: number): number {
  const rounded = Math.round(value);
  return clamp(rounded, min, max);
}

function samplePauseCount(
  textLength: number,
  randomInt: RandomInt,
  config: HumanTimingConfig,
): number {
  const isShort = textLength < LONG_TEXT_LIMIT;
  if (isShort) {
    return ZERO;
  }
  const isMedium = textLength < MEDIUM_TEXT_LIMIT;
  if (isMedium) {
    const unit = sampleUnit(randomInt);
    const isFirstHalf = unit < UNIT_HALF;
    return isFirstHalf ? ONE : ZERO;
  }
  const isLarge = textLength < LARGE_TEXT_LIMIT;
  if (isLarge) {
    const unit = sampleUnit(randomInt);
    const isFirstHalf = unit < UNIT_HALF;
    const extra = isFirstHalf ? ONE : ZERO;
    return Math.min(config.maxPauseCount, ONE + extra);
  }
  const unit = sampleUnit(randomInt);
  const isExtraPause = unit < MAX_PAUSE_PROBABILITY;
  const extra = isExtraPause ? ONE : ZERO;
  return Math.min(config.maxPauseCount, TWO + extra);
}

function splitComposingDuration(
  totalMs: number,
  parts: number,
  randomInt: RandomInt,
  config: HumanTimingConfig,
): readonly number[] {
  const totalMsInteger = Math.floor(totalMs);
  const maxParts = Math.max(ONE, Math.floor(totalMsInteger / config.minComposingSegmentMs));
  const effectiveParts = Math.min(parts, maxParts);
  const durations: number[] = [];
  let remainingMs = totalMsInteger;
  let remainingParts = effectiveParts;
  let hasMoreParts = isMoreThanOne(remainingParts);
  while (hasMoreParts) {
    const maxForPart = Math.floor(
      remainingMs - (remainingParts - ONE) * config.minComposingSegmentMs,
    );
    const part = randomInt(
      config.minComposingSegmentMs,
      Math.max(config.minComposingSegmentMs, maxForPart),
    );
    durations.push(part);
    remainingMs -= part;
    remainingParts -= ONE;
    hasMoreParts = isMoreThanOne(remainingParts);
  }
  durations.push(remainingMs);
  return durations;
}

function pushRefreshSegments(
  segments: TimingSegment[],
  durationMs: number,
  refreshMs: number,
): void {
  let remaining = durationMs;
  let hasRemaining = isPositive(remaining);
  while (hasRemaining) {
    const segmentDuration = Math.min(remaining, refreshMs);
    segments.push({ presence: TIMING_PRESENCE_COMPOSING, durationMs: segmentDuration });
    remaining -= segmentDuration;
    hasRemaining = isPositive(remaining);
  }
}

export function buildTimingPlan(
  textLength: number,
  randomInt: RandomInt,
  config: HumanTimingConfig = DEFAULT_HUMAN_TIMING_CONFIG,
): TimingPlan {
  const wpm = sampleWpm(randomInt, config);
  const charsPerSecond = (wpm * config.charsPerWord) / SECONDS_PER_MINUTE;
  const rawTypingMs = (textLength / charsPerSecond) * MILLISECONDS_PER_SECOND;
  const pauseCount = samplePauseCount(textLength, randomInt, config);
  const rawPauseDurations: number[] = [];
  let pauseIndex = ZERO;
  const startsPauseIndex = pauseIndex < pauseCount;
  let hasPauseIndex = startsPauseIndex;
  while (hasPauseIndex) {
    rawPauseDurations.push(
      sampleLogNormal(
        randomInt,
        (config.pauseMinMs + config.pauseMaxMs) / TWO,
        config.readDelaySigma,
        config.pauseMinMs,
        config.pauseMaxMs,
      ),
    );
    pauseIndex += ONE;
    const isBelowPauseCount = pauseIndex < pauseCount;
    hasPauseIndex = isBelowPauseCount;
  }
  const rawPauseTotalMs = sumDurations(rawPauseDurations);
  const maxPauseTotalMs = config.maxTotalMs - config.minTypingMs;
  const isPauseTotalTooLarge = rawPauseTotalMs > maxPauseTotalMs;
  const pauseScale = isPauseTotalTooLarge ? maxPauseTotalMs / rawPauseTotalMs : ONE;
  const scalePauseDuration = (duration: number): number =>
    Math.max(ZERO, Math.floor(duration * pauseScale));
  const pauseDurations = rawPauseDurations.map(scalePauseDuration);
  const pauseTotalMs = sumDurations(pauseDurations);
  const availableTypingMs = Math.max(config.minTypingMs, config.maxTotalMs - pauseTotalMs);
  const typingMs = Math.floor(clamp(rawTypingMs, config.minTypingMs, availableTypingMs));
  const composingParts = splitComposingDuration(typingMs, pauseCount + ONE, randomInt, config);
  const segments: TimingSegment[] = [];
  let composingDuration = ZERO;
  let composingIndex = ZERO;
  const startsComposingIndex = composingIndex < composingParts.length;
  let hasComposingIndex = startsComposingIndex;
  while (hasComposingIndex) {
    const part = composingParts[composingIndex] ?? ZERO;
    pushRefreshSegments(segments, part, config.presenceRefreshMs);
    composingDuration += part;
    const pause = pauseDurations[composingIndex];
    const hasPause = pause !== undefined;
    if (hasPause) {
      segments.push({ presence: TIMING_PRESENCE_PAUSED, durationMs: pause });
    }
    composingIndex += ONE;
    const isBelowComposingLength = composingIndex < composingParts.length;
    hasComposingIndex = isBelowComposingLength;
  }
  segments.push({ presence: TIMING_PRESENCE_PAUSED, durationMs: ZERO });
  const totalDurationMs = sumSegmentDurations(segments);
  return {
    segments,
    typingDurationMs: composingDuration,
    totalDurationMs,
    wpm,
    pauseCount,
  };
}

export function sampleReadDelay(
  randomInt: RandomInt,
  config: HumanTimingConfig = DEFAULT_HUMAN_TIMING_CONFIG,
): number {
  const isLongRead = sampleUnit(randomInt) < config.longReadChance;
  if (isLongRead) {
    return randomInt(config.longReadMinMs, config.longReadMaxMs);
  }
  return sampleLogNormal(
    randomInt,
    config.readDelayMedianMs,
    config.readDelaySigma,
    config.readDelayMinMs,
    config.readDelayMaxMs,
  );
}

export function sampleCooldown(
  randomInt: RandomInt,
  sentCount: number,
  config: HumanTimingConfig = DEFAULT_HUMAN_TIMING_CONFIG,
): number {
  const isLongBreak =
    config.longBreakEvery > 0 && sentCount > 0 && sentCount % config.longBreakEvery === 0;
  if (isLongBreak) {
    return randomInt(config.longBreakMinMs, config.longBreakMaxMs);
  }
  return sampleLogNormal(
    randomInt,
    config.cooldownMedianMs,
    config.cooldownSigma,
    config.cooldownMinMs,
    config.cooldownMaxMs,
  );
}
