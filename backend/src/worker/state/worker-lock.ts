import {
  MILLISECONDS_PER_SECOND,
  WORKER_LOCK_OWNER,
  WORKER_LOCK_TTL_SECONDS,
  STATE_PK_LOCK,
  STATE_SK_WORKER,
} from '@/shared/core/constants';
import type { StateRepository } from '@/shared/state/state-repository';

export async function acquireWorkerLock(state: StateRepository, nowMs: number): Promise<boolean> {
  const nowSeconds = Math.floor(nowMs / MILLISECONDS_PER_SECOND);
  return state.acquireLock({
    pk: STATE_PK_LOCK,
    sk: STATE_SK_WORKER,
    ownerId: WORKER_LOCK_OWNER,
    now: nowSeconds,
    expiresAt: nowSeconds + WORKER_LOCK_TTL_SECONDS,
  });
}

export async function releaseWorkerLock(state: StateRepository): Promise<void> {
  await state.releaseLock(STATE_PK_LOCK, STATE_SK_WORKER, WORKER_LOCK_OWNER);
}
