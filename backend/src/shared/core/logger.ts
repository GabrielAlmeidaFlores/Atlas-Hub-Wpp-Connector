import type { Context } from 'aws-lambda';
import {
  LOG_LEVEL_DEBUG,
  LOG_LEVEL_ERROR,
  LOG_LEVEL_INFO,
  LOG_LEVEL_PRIORITY,
  LOG_LEVEL_WARN,
  LOG_LOCAL,
  LOG_UNKNOWN,
  NEW_LINE,
  TYPEOF_STRING,
} from '@/shared/core/constants';
import { LOG_LEVEL, STAGE } from '@/shared/core/env';

export type LogLevel =
  typeof LOG_LEVEL_DEBUG | typeof LOG_LEVEL_INFO | typeof LOG_LEVEL_WARN | typeof LOG_LEVEL_ERROR;

const LEVEL_ORDER: Record<LogLevel, number> = {
  DEBUG: LOG_LEVEL_PRIORITY.DEBUG,
  INFO: LOG_LEVEL_PRIORITY.INFO,
  WARN: LOG_LEVEL_PRIORITY.WARN,
  ERROR: LOG_LEVEL_PRIORITY.ERROR,
};

const trimLine = (line: string): string => line.trim();

function resolveLogLevel(value: string): LogLevel {
  const isDebug = value === LOG_LEVEL_DEBUG;
  if (isDebug) {
    return LOG_LEVEL_DEBUG;
  }
  const isInfo = value === LOG_LEVEL_INFO;
  if (isInfo) {
    return LOG_LEVEL_INFO;
  }
  const isWarn = value === LOG_LEVEL_WARN;
  if (isWarn) {
    return LOG_LEVEL_WARN;
  }
  const isError = value === LOG_LEVEL_ERROR;
  if (isError) {
    return LOG_LEVEL_ERROR;
  }
  return LOG_LEVEL_INFO;
}

const MIN_LEVEL: LogLevel = resolveLogLevel(LOG_LEVEL);

function shouldEmit(level: LogLevel): boolean {
  const isAtOrAboveMinimum = LEVEL_ORDER[level] >= LEVEL_ORDER[MIN_LEVEL];
  return isAtOrAboveMinimum;
}

function stringValue(value: unknown, fallback: string): string {
  const isValueString = typeof value === TYPEOF_STRING;
  if (isValueString) {
    const text = value as string;
    const hasChars = text.length > 0;
    return hasChars ? text : fallback;
  }
  return fallback;
}

function serializeError(error: unknown): Record<string, unknown> {
  const isError = error instanceof Error;
  if (isError) {
    const stackLines = error.stack?.split(NEW_LINE).map(trimLine) ?? [];
    return {
      errorName: error.name,
      errorMessage: error.message,
      stack: stackLines,
    };
  }
  return { rawError: String(error) };
}

function contextFields(context: Context | undefined): Record<string, unknown> {
  const hasContext = context !== undefined;
  if (hasContext) {
    return {
      remainingMs: context.getRemainingTimeInMillis(),
      memoryMb: Number(context.memoryLimitInMB),
    };
  }
  return {};
}

function requestIdFields(context: Context | undefined): Record<string, unknown> {
  const hasContext = context !== undefined;
  if (hasContext) {
    return { requestId: context.awsRequestId };
  }
  return {};
}

interface LogEntry {
  readonly level: LogLevel;
  readonly timestamp: string;
  readonly message: string;
  readonly fn: string;
  readonly stage: string;
  readonly requestId: string;
  readonly remainingMs?: number;
  readonly memoryMb?: number;
  readonly [key: string]: unknown;
}

function buildEntry(
  level: LogLevel,
  message: string,
  base: Readonly<Record<string, unknown>>,
  extra: Readonly<Record<string, unknown>>,
  context: Context | undefined,
): LogEntry {
  return {
    level,
    timestamp: new Date().toISOString(),
    message,
    fn: stringValue(base['fn'], LOG_UNKNOWN),
    stage: STAGE,
    requestId: stringValue(base['requestId'], context?.awsRequestId ?? LOG_LOCAL),
    ...contextFields(context),
    ...base,
    ...extra,
  };
}

function emit(entry: LogEntry): void {
  const line = JSON.stringify(entry);
  const shouldUseErrorChannel = entry.level === LOG_LEVEL_ERROR || entry.level === LOG_LEVEL_WARN;
  if (shouldUseErrorChannel) {
    console.error(line);
    return;
  }
  console.log(line);
}

export interface Logger {
  readonly debug: (message: string, extra?: Readonly<Record<string, unknown>>) => void;
  readonly info: (message: string, extra?: Readonly<Record<string, unknown>>) => void;
  readonly warn: (message: string, extra?: Readonly<Record<string, unknown>>) => void;
  readonly error: (
    message: string,
    error?: unknown,
    extra?: Readonly<Record<string, unknown>>,
  ) => void;
  readonly child: (extra: Readonly<Record<string, unknown>>) => Logger;
}

export function createLogger(
  functionName: string,
  context?: Context,
  child: Readonly<Record<string, unknown>> = {},
): Logger {
  const base: Record<string, unknown> = {
    fn: functionName,
    ...child,
    ...requestIdFields(context),
  };

  const write = (
    level: LogLevel,
    message: string,
    extra: Readonly<Record<string, unknown>> = {},
  ): void => {
    const shouldSkip = !shouldEmit(level);
    if (shouldSkip) {
      return;
    }
    emit(buildEntry(level, message, base, extra, context));
  };

  return {
    debug: (message, extra): void => {
      write(LOG_LEVEL_DEBUG, message, extra);
    },
    info: (message, extra): void => {
      write(LOG_LEVEL_INFO, message, extra);
    },
    warn: (message, extra): void => {
      write(LOG_LEVEL_WARN, message, extra);
    },
    error: (message, error, extra): void => {
      const errorFields = error === undefined ? {} : serializeError(error);
      write(LOG_LEVEL_ERROR, message, {
        ...errorFields,
        ...extra,
      });
    },
    child: (extra): Logger => createLogger(functionName, context, { ...child, ...extra }),
  };
}
