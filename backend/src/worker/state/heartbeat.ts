import {
  HEARTBEAT_TTL_SECONDS,
  MILLISECONDS_PER_SECOND,
  STATE_ATTRIBUTE_HEARTBEAT_AT,
  STATE_PK_HEARTBEAT,
  STATE_SK_WORKER,
} from '@/shared/core/constants';
import type { StateRepository } from '@/shared/state/state-repository';

export async function recordHeartbeat(state: StateRepository, nowMs: number): Promise<void> {
  const nowSeconds = Math.floor(nowMs / MILLISECONDS_PER_SECOND);
  await state.put({
    pk: STATE_PK_HEARTBEAT,
    sk: STATE_SK_WORKER,
    value: {
      [STATE_ATTRIBUTE_HEARTBEAT_AT]: new Date(nowMs).toISOString(),
      expiresAt: nowSeconds + HEARTBEAT_TTL_SECONDS,
    },
    ttl: nowSeconds + HEARTBEAT_TTL_SECONDS,
  });
}
