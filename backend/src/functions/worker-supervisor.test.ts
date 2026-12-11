import { describe, expect, it, vi } from 'vitest';
import {
  STATE_ATTRIBUTE_EXPIRES_AT,
  STATE_ATTRIBUTE_OWNER_ID,
  STATE_PK_LOCK,
  STATE_SK_WORKER,
} from '@/shared/core/constants';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';
import {
  runWorkerSupervisor,
  type WorkerSupervisorPort,
} from '@/functions/worker-supervisor';

const NOW = Date.parse('2026-12-11T15:00:00.000Z');
const FUNCTION_NAME = 'outbound-worker';

function createPort(state: string): {
  readonly port: WorkerSupervisorPort;
  readonly setEnabled: ReturnType<typeof vi.fn>;
} {
  const setEnabled = vi.fn().mockResolvedValue(undefined);
  return {
    port: {
      listMappings: vi.fn().mockResolvedValue([{ uuid: 'mapping-1', state }]),
      setEnabled,
    },
    setEnabled,
  };
}

describe('worker supervisor', () => {
  it('disables the Lambda event source while a daemon owns the lock', async () => {
    const state = new MemoryStateRepository();
    await state.put({
      pk: STATE_PK_LOCK,
      sk: STATE_SK_WORKER,
      value: {
        [STATE_ATTRIBUTE_OWNER_ID]: 'wpp-worker-daemon-test',
        [STATE_ATTRIBUTE_EXPIRES_AT]: Math.floor(NOW / 1_000) + 60,
      },
    });
    const { port, setEnabled } = createPort('Enabled');

    const result = await runWorkerSupervisor({
      state,
      mappings: port,
      functionName: FUNCTION_NAME,
      now: () => NOW,
    });

    expect(result.daemonActive).toBe(true);
    expect(setEnabled).toHaveBeenCalledWith('mapping-1', false);
  });

  it('enables the Lambda event source when the daemon lock expired', async () => {
    const state = new MemoryStateRepository();
    await state.put({
      pk: STATE_PK_LOCK,
      sk: STATE_SK_WORKER,
      value: {
        [STATE_ATTRIBUTE_OWNER_ID]: 'wpp-worker-daemon-test',
        [STATE_ATTRIBUTE_EXPIRES_AT]: Math.floor(NOW / 1_000) - 1,
      },
    });
    const { port, setEnabled } = createPort('Disabled');

    const result = await runWorkerSupervisor({
      state,
      mappings: port,
      functionName: FUNCTION_NAME,
      now: () => NOW,
    });

    expect(result.daemonActive).toBe(false);
    expect(setEnabled).toHaveBeenCalledWith('mapping-1', true);
  });
});
