import {
  HUMAN_TYPING_MAX_TOTAL_MS,
  MAX_UNREAD_KEYS_PER_CHAT,
  PRESENCE_REFRESH_MS,
  READ_DELAY_MAX_MS,
  READ_DELAY_MIN_MS,
} from '@/shared/core/constants';

export interface WorkerConfig {
  readonly typingMaxTotalMs: number;
  readonly presenceRefreshMs: number;
  readonly readDelayMinMs: number;
  readonly readDelayMaxMs: number;
  readonly maxUnreadKeysPerChat: number;
}

export const workerConfig: WorkerConfig = {
  typingMaxTotalMs: HUMAN_TYPING_MAX_TOTAL_MS,
  presenceRefreshMs: PRESENCE_REFRESH_MS,
  readDelayMinMs: READ_DELAY_MIN_MS,
  readDelayMaxMs: READ_DELAY_MAX_MS,
  maxUnreadKeysPerChat: MAX_UNREAD_KEYS_PER_CHAT,
};
