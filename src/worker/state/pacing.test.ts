import { describe, expect, it } from 'vitest';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';
import { readNextAllowedAt, saveNextAllowedAt } from '@/worker/state/pacing';

describe('pacing', () => {
  it('defaults to zero and persists the next allowed time', async () => {
    const state = new MemoryStateRepository();
    await expect(readNextAllowedAt(state)).resolves.toBe(0);

    await saveNextAllowedAt(state, 123_456);
    await expect(readNextAllowedAt(state)).resolves.toBe(123_456);
  });
});
