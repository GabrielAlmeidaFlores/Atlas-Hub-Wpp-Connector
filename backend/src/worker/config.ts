import {
  HUMAN_COOLDOWN_MAX_MS,
  HUMAN_COOLDOWN_MIN_MS,
  HUMAN_TYPING_MAX_MS_PER_CHAR,
  HUMAN_TYPING_MAX_TOTAL_MS,
  HUMAN_TYPING_MIN_MS_PER_CHAR,
  MAX_UNREAD_KEYS_PER_CHAT,
  PRESENCE_REFRESH_MS,
  READ_DELAY_MAX_MS,
  READ_DELAY_MIN_MS,
} from '@/shared/core/constants';

export interface WorkerConfig {
  readonly typingMinMsPerChar: number;
  readonly typingMaxMsPerChar: number;
  readonly typingMaxTotalMs: number;
  readonly cooldownMinMs: number;
  readonly cooldownMaxMs: number;
  readonly presenceRefreshMs: number;
  readonly readDelayMinMs: number;
  readonly readDelayMaxMs: number;
  readonly maxUnreadKeysPerChat: number;
}

export const workerConfig: WorkerConfig = {
  typingMinMsPerChar: HUMAN_TYPING_MIN_MS_PER_CHAR,
  typingMaxMsPerChar: HUMAN_TYPING_MAX_MS_PER_CHAR,
  typingMaxTotalMs: HUMAN_TYPING_MAX_TOTAL_MS,
  cooldownMinMs: HUMAN_COOLDOWN_MIN_MS,
  cooldownMaxMs: HUMAN_COOLDOWN_MAX_MS,
  presenceRefreshMs: PRESENCE_REFRESH_MS,
  readDelayMinMs: READ_DELAY_MIN_MS,
  readDelayMaxMs: READ_DELAY_MAX_MS,
  maxUnreadKeysPerChat: MAX_UNREAD_KEYS_PER_CHAT,
};
