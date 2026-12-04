import { randomInt as cryptoRandomInt } from 'node:crypto';
import {
  EMPTY_STRING,
  ENDPOINT_SELECTION_DEFAULT_TIMEZONE,
  ENDPOINT_SELECTION_STRATEGY_FIXED,
  ENDPOINT_SELECTION_STRATEGY_RANDOM,
  ENDPOINT_SELECTION_STRATEGY_ROUND_ROBIN,
  ENDPOINT_SELECTION_STRATEGY_TIME_WINDOW,
  ENDPOINT_SELECTION_STRATEGY_WEIGHTED,
  ENDPOINT_VARIANT_COUNTER_PK_PREFIX,
  ENDPOINT_VARIANT_COUNTER_SK,
  ENDPOINT_VARIANT_COUNTER_TTL_SECONDS,
  ENDPOINT_VARIANT_DEFAULT_WEIGHT,
  ENDPOINT_VARIANT_NO_ENABLED,
  ENDPOINT_VARIANT_NO_MATCHING,
  ENDPOINT_VARIANT_SELECTION_MISSING,
} from '@/shared/core/constants';
import type {
  EndpointMapping,
  EndpointSelectionStrategy,
  EndpointVariant,
  EndpointVariantReservation,
  EndpointVariantSchedule,
} from '@/shared/endpoints/types';
import type { StateRepository } from '@/shared/state/state-repository';

const TIMEZONE_LOCALE = 'en-CA';
const HOUR_CYCLE = 'h23' as const;
const MINUTES_PER_HOUR = 60;
const TIME_SEPARATOR = ':';
const DATE_TIME_FORMAT_OPTIONS: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: HOUR_CYCLE,
  weekday: 'short',
};
const WEEKDAY_MAP: Readonly<Record<string, number>> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};
const DEFAULT_RANDOM_INT = (min: number, max: number): number => cryptoRandomInt(min, max + 1);

export interface VariantSelectionDependencies {
  readonly state: StateRepository;
  readonly randomInt?: (min: number, max: number) => number;
  readonly preview?: boolean;
}

export interface SelectedEndpointVariant {
  readonly variant: EndpointVariant | null;
  readonly strategy: EndpointSelectionStrategy;
  readonly reservation?: EndpointVariantReservation;
}

export interface ZonedTimeParts {
  readonly day: number;
  readonly minutes: number;
}

export class EndpointVariantSelectionError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'EndpointVariantSelectionError';
  }
}

function isEnabledVariant(variant: EndpointVariant): boolean {
  const isDisabled = variant.enabled === false;
  const isEnabled = !isDisabled;
  return isEnabled;
}

function pickVariant(
  variants: readonly EndpointVariant[],
  randomInt: (min: number, max: number) => number,
): EndpointVariant {
  const index = randomInt(0, variants.length - 1);
  const variant = variants[index];
  const hasVariant = variant !== undefined;
  if (hasVariant) {
    return variant;
  }
  const first = variants[0];
  const isFirstMissing = first === undefined;
  if (isFirstMissing) {
    throw new EndpointVariantSelectionError(ENDPOINT_VARIANT_NO_ENABLED);
  }
  return first;
}

function totalWeight(variants: readonly EndpointVariant[]): number {
  let total = 0;
  for (const variant of variants) {
    total += variant.weight ?? ENDPOINT_VARIANT_DEFAULT_WEIGHT;
  }
  return total;
}

function weightedPick(
  variants: readonly EndpointVariant[],
  randomInt: (min: number, max: number) => number,
): EndpointVariant {
  const total = totalWeight(variants);
  const isInvalid = total <= 0;
  if (isInvalid) {
    throw new EndpointVariantSelectionError(ENDPOINT_VARIANT_NO_ENABLED);
  }
  const target = randomInt(1, total);
  let cumulative = 0;
  for (const variant of variants) {
    cumulative += variant.weight ?? ENDPOINT_VARIANT_DEFAULT_WEIGHT;
    const isHit = target <= cumulative;
    if (isHit) {
      return variant;
    }
  }
  return pickVariant(variants, randomInt);
}

function parseTime(value: string): number {
  const [hoursText, minutesText] = value.split(TIME_SEPARATOR);
  const hours = Number(hoursText ?? EMPTY_STRING);
  const minutes = Number(minutesText ?? EMPTY_STRING);
  return hours * MINUTES_PER_HOUR + minutes;
}

export function matchesSchedule(schedule: EndpointVariantSchedule, parts: ZonedTimeParts): boolean {
  const hasDay = schedule.days.includes(parts.day);
  const start = parseTime(schedule.start);
  const end = parseTime(schedule.end);
  const isWithin = parts.minutes >= start && parts.minutes < end;
  const matches = hasDay && isWithin;
  return matches;
}

export function resolveTimezoneParts(nowIso: string, timezone: string): ZonedTimeParts {
  const formatter = new Intl.DateTimeFormat(TIMEZONE_LOCALE, {
    ...DATE_TIME_FORMAT_OPTIONS,
    timeZone: timezone,
  });
  const parts = formatter.formatToParts(new Date(nowIso));
  const values: Record<string, string> = {};
  for (const part of parts) {
    values[part.type] = part.value;
  }
  const weekday = values['weekday'] ?? EMPTY_STRING;
  const hour = Number(values['hour'] ?? EMPTY_STRING);
  const minute = Number(values['minute'] ?? EMPTY_STRING);
  const day = WEEKDAY_MAP[weekday] ?? 0;
  return { day, minutes: hour * MINUTES_PER_HOUR + minute };
}

function findVariant(
  variants: readonly EndpointVariant[],
  variantId: string | undefined,
): EndpointVariant | null {
  const hasId = variantId !== undefined;
  const isIdMissing = !hasId;
  if (isIdMissing) {
    return null;
  }
  for (const variant of variants) {
    const isMatch = variant.variantId === variantId;
    if (isMatch) {
      return variant;
    }
  }
  return null;
}

function scheduledVariants(
  variants: readonly EndpointVariant[],
  parts: ZonedTimeParts,
): readonly EndpointVariant[] {
  const result: EndpointVariant[] = [];
  for (const variant of variants) {
    const schedule = variant.schedule;
    const hasValue = schedule !== undefined;
    const isValueMissing = !hasValue;
    if (isValueMissing) {
      continue;
    }
    const isMatch = matchesSchedule(schedule, parts);
    if (isMatch) {
      result.push(variant);
    }
  }
  return result;
}

export async function selectEndpointVariant(
  mapping: EndpointMapping,
  endpointId: string,
  nowIso: string,
  dependencies: VariantSelectionDependencies,
): Promise<SelectedEndpointVariant> {
  const variants = mapping.variants;
  const hasVariants = variants !== undefined;
  const isVariantsMissing = !hasVariants;
  if (isVariantsMissing) {
    return { variant: null, strategy: ENDPOINT_SELECTION_STRATEGY_FIXED };
  }
  const selection = mapping.selection;
  const hasSelection = selection !== undefined;
  const isSelectionMissing = !hasSelection;
  if (isSelectionMissing) {
    throw new EndpointVariantSelectionError(ENDPOINT_VARIANT_SELECTION_MISSING);
  }
  const enabled = variants.filter(isEnabledVariant);
  const hasEnabled = enabled.length > 0;
  const isEnabledEmpty = !hasEnabled;
  if (isEnabledEmpty) {
    throw new EndpointVariantSelectionError(ENDPOINT_VARIANT_NO_ENABLED);
  }
  const randomInt = dependencies.randomInt ?? DEFAULT_RANDOM_INT;
  const strategy = selection.strategy;
  switch (strategy) {
    case ENDPOINT_SELECTION_STRATEGY_FIXED: {
      const first = enabled[0];
      const hasFirst = first !== undefined;
      if (hasFirst) {
        return { variant: first, strategy };
      }
      throw new EndpointVariantSelectionError(ENDPOINT_VARIANT_NO_ENABLED);
    }
    case ENDPOINT_SELECTION_STRATEGY_RANDOM:
      return { variant: pickVariant(enabled, randomInt), strategy };
    case ENDPOINT_SELECTION_STRATEGY_WEIGHTED:
      return { variant: weightedPick(enabled, randomInt), strategy };
    case ENDPOINT_SELECTION_STRATEGY_TIME_WINDOW: {
      const timezone = selection.timezone ?? ENDPOINT_SELECTION_DEFAULT_TIMEZONE;
      const parts = resolveTimezoneParts(nowIso, timezone);
      const matching = scheduledVariants(enabled, parts);
      const hasMatching = matching.length > 0;
      const isMatchingEmpty = !hasMatching;
      if (isMatchingEmpty) {
        const fallback = findVariant(enabled, selection.fallbackVariantId);
        const isFallbackMissing = fallback === null;
        if (isFallbackMissing) {
          throw new EndpointVariantSelectionError(ENDPOINT_VARIANT_NO_MATCHING);
        }
        return { variant: fallback, strategy };
      }
      return { variant: weightedPick(matching, randomInt), strategy };
    }
    case ENDPOINT_SELECTION_STRATEGY_ROUND_ROBIN: {
      const counterKey = `${ENDPOINT_VARIANT_COUNTER_PK_PREFIX}${endpointId}`;
      const isPreview = dependencies.preview === true;
      let count: number;
      if (isPreview) {
        const current = await dependencies.state.get(counterKey, ENDPOINT_VARIANT_COUNTER_SK);
        const currentCount = current?.value['count'];
        const hasCount = typeof currentCount === 'number';
        count = hasCount ? currentCount + 1 : 1;
      } else {
        count = await dependencies.state.incrementCounter(
          counterKey,
          ENDPOINT_VARIANT_COUNTER_SK,
          ENDPOINT_VARIANT_COUNTER_TTL_SECONDS,
        );
      }
      const index = (count - 1) % enabled.length;
      const variant = enabled[index];
      const hasVariant = variant !== undefined;
      if (hasVariant) {
        const reservation = isPreview
          ? {}
          : {
              reservation: {
                pk: counterKey,
                sk: ENDPOINT_VARIANT_COUNTER_SK,
                count,
              },
            };
        return { variant, strategy, ...reservation };
      }
      const first = enabled[0];
      const hasFirst = first !== undefined;
      if (hasFirst) {
        const reservation = isPreview
          ? {}
          : {
              reservation: {
                pk: counterKey,
                sk: ENDPOINT_VARIANT_COUNTER_SK,
                count,
              },
            };
        return { variant: first, strategy, ...reservation };
      }
      throw new EndpointVariantSelectionError(ENDPOINT_VARIANT_NO_ENABLED);
    }
  }
}
