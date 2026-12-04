import {
  STATE_ATTRIBUTE_NEXT_ALLOWED_AT,
  STATE_PK_PACING,
  STATE_SK_OUTBOUND,
  TYPEOF_NUMBER,
} from '@/shared/core/constants';
import type { StateRepository } from '@/shared/state/state-repository';

export async function readNextAllowedAt(state: StateRepository): Promise<number> {
  const record = await state.get(STATE_PK_PACING, STATE_SK_OUTBOUND);
  const isMissing = record === null;
  if (isMissing) {
    return 0;
  }
  const value = record.value[STATE_ATTRIBUTE_NEXT_ALLOWED_AT];
  const isNumber = typeof value === TYPEOF_NUMBER;
  if (isNumber) {
    return value as number;
  }
  return 0;
}

export async function saveNextAllowedAt(
  state: StateRepository,
  nextAllowedAt: number,
): Promise<void> {
  await state.put({
    pk: STATE_PK_PACING,
    sk: STATE_SK_OUTBOUND,
    value: { [STATE_ATTRIBUTE_NEXT_ALLOWED_AT]: nextAllowedAt },
  });
}
