import { describe, expect, it } from 'vitest';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';

const PK = 'LOCK';
const SK = 'worker';
const OWNER = 'worker-1';

describe('MemoryStateRepository', () => {
  it('puts, gets and deletes a record', async () => {
    const repository = new MemoryStateRepository();
    await repository.put({ pk: PK, sk: SK, value: { status: 'ACTIVE' } });

    const record = await repository.get(PK, SK);
    expect(record?.value['status']).toBe('ACTIVE');

    await repository.delete(PK, SK);
    await expect(repository.get(PK, SK)).resolves.toBeNull();
  });

  it('acquires a lock only once', async () => {
    const repository = new MemoryStateRepository();
    const first = await repository.acquireLock({
      pk: PK,
      sk: SK,
      ownerId: OWNER,
      now: 100,
      expiresAt: 200,
    });
    const second = await repository.acquireLock({
      pk: PK,
      sk: SK,
      ownerId: 'worker-2',
      now: 150,
      expiresAt: 250,
    });

    expect(first).toBe(true);
    expect(second).toBe(false);
  });

  it('allows acquiring an expired lock', async () => {
    const repository = new MemoryStateRepository();
    await repository.acquireLock({
      pk: PK,
      sk: SK,
      ownerId: OWNER,
      now: 100,
      expiresAt: 200,
    });

    const acquired = await repository.acquireLock({
      pk: PK,
      sk: SK,
      ownerId: 'worker-2',
      now: 201,
      expiresAt: 300,
    });

    expect(acquired).toBe(true);
  });

  it('releases a lock only for the owner', async () => {
    const repository = new MemoryStateRepository();
    await repository.acquireLock({
      pk: PK,
      sk: SK,
      ownerId: OWNER,
      now: 100,
      expiresAt: 200,
    });

    await repository.releaseLock(PK, SK, 'worker-2');
    await expect(repository.get(PK, SK)).resolves.not.toBeNull();

    await repository.releaseLock(PK, SK, OWNER);
    await expect(repository.get(PK, SK)).resolves.toBeNull();
  });

  it('lists records by partition with a limit', async () => {
    const repository = new MemoryStateRepository();
    await repository.put({ pk: 'CONNECT_LINK', sk: 'a', value: { index: 1 } });
    await repository.put({ pk: 'CONNECT_LINK', sk: 'b', value: { index: 2 } });
    await repository.put({ pk: 'CONNECT_LINK', sk: 'c', value: { index: 3 } });
    await repository.put({ pk: 'OTHER', sk: 'd', value: { index: 4 } });

    const listed = await repository.listByPk('CONNECT_LINK', 2);
    expect(listed).toHaveLength(2);

    const all = await repository.listByPk('CONNECT_LINK');
    expect(all).toHaveLength(3);
    expect(all.every((record) => record.pk === 'CONNECT_LINK')).toBe(true);
  });
});
