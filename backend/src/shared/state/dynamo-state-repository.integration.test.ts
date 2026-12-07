import { afterAll, describe, expect, it } from 'vitest';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';

const PK = 'INTEGRATION_STATE';
const SK = 'record';
const OWNER = 'integration-owner';
const LIST_PK = 'INTEGRATION_LIST';
const RESERVE_PK = 'INTEGRATION_RESERVE';
const repository = new DynamoStateRepository();

afterAll(async () => {
  await repository.deleteByPk(PK);
  await repository.deleteByPk(LIST_PK);
  await repository.deleteByPk(RESERVE_PK);
});

describe('DynamoStateRepository integration', () => {
  it('puts, gets, locks and deletes by partition', async () => {
    await repository.put({ pk: PK, sk: SK, value: { mode: 'test' } });
    await expect(repository.get(PK, SK)).resolves.toMatchObject({
      value: { mode: 'test' },
    });

    const now = Math.floor(Date.now() / 1_000);
    const first = await repository.acquireLock({
      pk: PK,
      sk: 'lock',
      ownerId: OWNER,
      now,
      expiresAt: now + 60,
    });
    const second = await repository.acquireLock({
      pk: PK,
      sk: 'lock',
      ownerId: 'other',
      now,
      expiresAt: now + 120,
    });
    expect(first).toBe(true);
    expect(second).toBe(false);

    await repository.releaseLock(PK, 'lock', 'other');
    await expect(repository.get(PK, 'lock')).resolves.not.toBeNull();
    await repository.releaseLock(PK, 'lock', OWNER);
    await expect(repository.get(PK, 'lock')).resolves.toBeNull();

    await expect(repository.incrementCounter(PK, 'rate', 120)).resolves.toBe(1);
    await expect(repository.incrementCounter(PK, 'rate', 120)).resolves.toBe(2);
    const counter = await repository.get(PK, 'rate');
    expect(counter).toMatchObject({
      value: { count: 2 },
    });
    const counterTtl = counter?.ttl ?? 0;
    expect(counterTtl).toBeGreaterThan(Math.floor(Date.now() / 1_000));

    await repository.releaseCounter(PK, 'rate', 1);
    expect((await repository.get(PK, 'rate'))?.value['count']).toBe(2);
    await repository.releaseCounter(PK, 'rate', 2);
    expect((await repository.get(PK, 'rate'))?.value['count']).toBe(1);

    await repository.put({ pk: LIST_PK, sk: 'a', value: { index: 1 } });
    await repository.put({ pk: LIST_PK, sk: 'b', value: { index: 2 } });
    const listed = await repository.listByPk(LIST_PK, 1);
    expect(listed).toHaveLength(1);
    const allLinks = await repository.listByPk(LIST_PK);
    expect(allLinks).toHaveLength(2);

    const deleted = await repository.deleteByPk(PK);
    expect(deleted).toBeGreaterThanOrEqual(1);
  });

  it('reserves counters atomically and releases them', async () => {
    const entries = [
      { pk: RESERVE_PK, sk: 'minute', limit: 1, ttlSeconds: 120 },
      { pk: RESERVE_PK, sk: 'hour', limit: 10, ttlSeconds: 120 },
      { pk: RESERVE_PK, sk: 'day', limit: 10, ttlSeconds: 120 },
    ];
    await expect(repository.reserveCounters(entries)).resolves.toEqual({ reserved: true });
    await expect(repository.reserveCounters(entries)).resolves.toEqual({ reserved: false });

    await repository.releaseCounters(entries);
    const minuteAfterRelease = await repository.get(RESERVE_PK, 'minute');
    expect(minuteAfterRelease?.value['count']).toBe(0);
    await expect(repository.reserveCounters(entries)).resolves.toEqual({ reserved: true });
    await repository.deleteByPk(RESERVE_PK);

    await repository.put({ pk: RESERVE_PK, sk: 'blocked', value: { count: 1 } });
    const rollbackEntries = [
      { pk: RESERVE_PK, sk: 'allowed', limit: 1, ttlSeconds: 120 },
      { pk: RESERVE_PK, sk: 'blocked', limit: 1, ttlSeconds: 120 },
    ];
    await expect(repository.reserveCounters(rollbackEntries)).resolves.toEqual({
      reserved: false,
    });
    await expect(repository.get(RESERVE_PK, 'allowed')).resolves.toBeNull();
  });
});
