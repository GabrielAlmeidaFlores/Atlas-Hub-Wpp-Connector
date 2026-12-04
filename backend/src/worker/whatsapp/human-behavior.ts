import { randomInt as cryptoRandomInt } from 'node:crypto';
import {
  HUMAN_TYPING_MAX_MS_PER_CHAR,
  HUMAN_TYPING_MAX_TOTAL_MS,
  HUMAN_TYPING_MIN_MS_PER_CHAR,
  PRESENCE_REFRESH_MS,
  READ_DELAY_MAX_MS,
  READ_DELAY_MIN_MS,
} from '@/shared/core/constants';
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
  readonly typingMinMsPerChar?: number;
  readonly typingMaxMsPerChar?: number;
  readonly typingMaxTotalMs?: number;
  readonly readDelayMinMs?: number;
  readonly readDelayMaxMs?: number;
  readonly presenceRefreshMs?: number;
  readonly randomInt?: (min: number, max: number) => number;
  readonly sleep?: (ms: number) => Promise<void>;
}

const PRESENCE_AVAILABLE: WhatsAppPresence = 'available';
const PRESENCE_COMPOSING: WhatsAppPresence = 'composing';
const PRESENCE_PAUSED: WhatsAppPresence = 'paused';

const DEFAULT_RANDOM_INT = (min: number, max: number): number => cryptoRandomInt(min, max + 1);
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

function refreshDelay(presenceRefreshMs: number): number {
  return presenceRefreshMs;
}

export async function executeHumanSend(
  port: HumanBehaviorPort,
  options: HumanBehaviorOptions,
): Promise<WhatsAppSendResult> {
  const randomInt = options.randomInt ?? DEFAULT_RANDOM_INT;
  const sleep = options.sleep ?? DEFAULT_SLEEP;
  const typingMinMsPerChar = options.typingMinMsPerChar ?? HUMAN_TYPING_MIN_MS_PER_CHAR;
  const typingMaxMsPerChar = options.typingMaxMsPerChar ?? HUMAN_TYPING_MAX_MS_PER_CHAR;
  const typingMaxTotalMs = options.typingMaxTotalMs ?? HUMAN_TYPING_MAX_TOTAL_MS;
  const textLength = options.text.length;
  const rawTypingMinMs = textLength * typingMinMsPerChar;
  const rawTypingMaxMs = textLength * typingMaxMsPerChar;
  const typingMinMs = Math.min(rawTypingMinMs, typingMaxTotalMs);
  const typingMaxMs = Math.min(rawTypingMaxMs, typingMaxTotalMs);
  const readDelayMinMs = options.readDelayMinMs ?? READ_DELAY_MIN_MS;
  const readDelayMaxMs = options.readDelayMaxMs ?? READ_DELAY_MAX_MS;
  const presenceRefreshMs = options.presenceRefreshMs ?? PRESENCE_REFRESH_MS;

  await safePresence(port, PRESENCE_AVAILABLE);
  await safeRead(port, options.unreadKeys);

  const readDelay = randomInt(readDelayMinMs, readDelayMaxMs);
  await sleep(readDelay);

  await safePresence(port, PRESENCE_COMPOSING, options.jid);
  const typingDuration = randomInt(typingMinMs, typingMaxMs);
  const fullRefreshes = Math.floor(typingDuration / presenceRefreshMs);
  const createRefreshDelay = (): number => refreshDelay(presenceRefreshMs);
  const refreshDelays = Array.from({ length: fullRefreshes }, createRefreshDelay);
  for (const waitMs of refreshDelays) {
    await sleep(waitMs);
    await safePresence(port, PRESENCE_COMPOSING, options.jid);
  }
  const remainder = typingDuration % presenceRefreshMs;
  const hasRemainder = remainder > 0;
  if (hasRemainder) {
    await sleep(remainder);
  }

  await safePresence(port, PRESENCE_PAUSED, options.jid);
  return port.sendText(options.jid, options.text);
}
