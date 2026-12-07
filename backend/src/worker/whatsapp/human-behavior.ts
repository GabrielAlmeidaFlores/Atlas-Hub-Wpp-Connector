import { randomInt as cryptoRandomInt } from 'node:crypto';
import {
  DEFAULT_HUMAN_TIMING_CONFIG,
  TIMING_PRESENCE_COMPOSING,
  buildTimingPlan,
  sampleReadDelay,
  type HumanTimingConfig,
  type RandomInt,
} from '@/worker/whatsapp/human-timing';
import { sleep } from '@/shared/core/sleep';
import type {
  WhatsAppMessageKey,
  WhatsAppPresence,
  WhatsAppSendResult,
} from '@/providers/whatsapp/types';

export interface HumanBehaviorPort {
  sendPresence(presence: WhatsAppPresence, jid?: string): Promise<void>;
  readMessages(keys: readonly WhatsAppMessageKey[]): Promise<void>;
  sendText(jid: string, text: string): Promise<WhatsAppSendResult>;
}

export interface HumanBehaviorOptions {
  readonly jid: string;
  readonly text: string;
  readonly unreadKeys: readonly WhatsAppMessageKey[];
  readonly typingMaxTotalMs?: number | undefined;
  readonly readDelayMinMs?: number | undefined;
  readonly readDelayMaxMs?: number | undefined;
  readonly presenceRefreshMs?: number | undefined;
  readonly timingConfig?: HumanTimingConfig | undefined;
  readonly randomInt?: RandomInt | undefined;
  readonly sleep?: (ms: number) => Promise<void>;
}

const PRESENCE_AVAILABLE: WhatsAppPresence = 'available';
const PRESENCE_COMPOSING: WhatsAppPresence = 'composing';
const PRESENCE_PAUSED: WhatsAppPresence = 'paused';
const DEFAULT_RANDOM_INT: RandomInt = (min: number, max: number): number =>
  cryptoRandomInt(min, max + 1);
const DEFAULT_SLEEP = sleep;

async function safePresence(
  port: HumanBehaviorPort,
  presence: WhatsAppPresence,
  jid?: string,
): Promise<void> {
  try {
    const hasJid = jid !== undefined;
    if (hasJid) {
      await port.sendPresence(presence, jid);
      return;
    }
    await port.sendPresence(presence);
  } catch {
    return;
  }
}

async function safeRead(
  port: HumanBehaviorPort,
  keys: readonly WhatsAppMessageKey[],
): Promise<void> {
  const hasKeys = keys.length > 0;
  const isKeysMissing = !hasKeys;
  if (isKeysMissing) {
    return;
  }
  try {
    await port.readMessages(keys);
  } catch {
    return;
  }
}

function buildTimingConfig(options: HumanBehaviorOptions): HumanTimingConfig {
  const base = options.timingConfig ?? DEFAULT_HUMAN_TIMING_CONFIG;
  const maxTotalMs = options.typingMaxTotalMs ?? base.maxTotalMs;
  const readDelayMinMs = options.readDelayMinMs ?? base.readDelayMinMs;
  const readDelayMaxMs = options.readDelayMaxMs ?? base.readDelayMaxMs;
  const presenceRefreshMs = options.presenceRefreshMs ?? base.presenceRefreshMs;
  return {
    ...base,
    maxTotalMs,
    readDelayMinMs,
    readDelayMaxMs,
    presenceRefreshMs,
  };
}

export async function executeHumanSend(
  port: HumanBehaviorPort,
  options: HumanBehaviorOptions,
): Promise<WhatsAppSendResult> {
  const randomInt = options.randomInt ?? DEFAULT_RANDOM_INT;
  const sleepFn = options.sleep ?? DEFAULT_SLEEP;
  const timingConfig = buildTimingConfig(options);

  await safePresence(port, PRESENCE_AVAILABLE);
  await safeRead(port, options.unreadKeys);

  const readDelay = sampleReadDelay(randomInt, timingConfig);
  await sleepFn(readDelay);

  const plan = buildTimingPlan(options.text.length, randomInt, timingConfig);
  for (const segment of plan.segments) {
    const presence =
      segment.presence === TIMING_PRESENCE_COMPOSING ? PRESENCE_COMPOSING : PRESENCE_PAUSED;
    await safePresence(port, presence, options.jid);
    const hasDuration = segment.durationMs > 0;
    if (hasDuration) {
      await sleepFn(segment.durationMs);
    }
  }

  return port.sendText(options.jid, options.text);
}
