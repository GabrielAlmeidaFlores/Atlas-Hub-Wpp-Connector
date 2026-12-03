import { describe, expect, it } from 'vitest';
import { AUTH_DATA_FIELD, STATE_PK_AUTH, STATE_SK_CREDS } from '@/shared/core/constants';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';
import { createDynamoDbAuthState } from '@/providers/baileys/auth-state';

describe('createDynamoDbAuthState', () => {
  it('initializes, saves and reloads credentials', async () => {
    const repository = new MemoryStateRepository();
    const auth = await createDynamoDbAuthState(repository);

    await auth.saveCreds();
    const credsRecord = await repository.get(STATE_PK_AUTH, STATE_SK_CREDS);
    expect(credsRecord).not.toBeNull();
    expect(typeof credsRecord?.value[AUTH_DATA_FIELD]).toBe('string');

    const reloaded = await createDynamoDbAuthState(repository);
    expect(reloaded.state.creds.registrationId).toBe(auth.state.creds.registrationId);
  });

  it('stores, retrieves and clears signal keys', async () => {
    const repository = new MemoryStateRepository();
    const auth = await createDynamoDbAuthState(repository);

    await auth.state.keys.set({
      'lid-mapping': { '5511999999999': 'lid-123' },
    });

    const values = await auth.state.keys.get('lid-mapping', ['5511999999999']);
    expect(values['5511999999999']).toBe('lid-123');

    await auth.state.keys.set({
      'lid-mapping': { '5511999999999': null },
    });
    const empty = await auth.state.keys.get('lid-mapping', ['5511999999999']);
    expect(empty['5511999999999']).toBeUndefined();

    await auth.state.keys.set({
      'lid-mapping': { '5511888888888': 'lid-456' },
    });
    await auth.state.keys.clear?.();
    const afterClear = await auth.state.keys.get('lid-mapping', ['5511888888888']);
    expect(afterClear['5511888888888']).toBeUndefined();
  });
});
