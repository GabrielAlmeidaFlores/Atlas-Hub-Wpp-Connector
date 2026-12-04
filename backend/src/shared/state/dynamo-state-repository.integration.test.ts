import { afterAll, describe, expect, it } from 'vitest';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';

const PK = 'INTEGRATION_STATE';
const SK = 'record';
const OWNER = 'integration-owner';
const LIST_PK = 'INTEGRATION_LIST';
const repository = new DynamoStateRepository();

afterAll(async () => {
  await repository.deleteByPk(PK);
  await repository.deleteByPk(LIST_PK);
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
});
