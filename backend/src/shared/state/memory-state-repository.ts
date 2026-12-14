import { KEY_SEPARATOR, MILLISECONDS_PER_SECOND } from '@/shared/core/constants';
import type { StateRepository } from '@/shared/state/state-repository';
import type {
  AcquireLockInput,
  CounterKey,
  CounterReservation,
  CounterReservationResult,
  StateIndexQuery,
  StateRecord,
} from '@/shared/state/types';

function mapKey(pk: string, sk: string): string {
  return `${pk}${KEY_SEPARATOR}${sk}`;
}

const DEFAULT_STATE_LIST_LIMIT = 50;

export class MemoryStateRepository implements StateRepository {
  private readonly records = new Map<string, StateRecord>();

  get(pk: string, sk: string): Promise<StateRecord | null> {
    return Promise.resolve(this.records.get(mapKey(pk, sk)) ?? null);
  }

  listByPk(pk: string, maxItems = DEFAULT_STATE_LIST_LIMIT): Promise<readonly StateRecord[]> {
    const records: StateRecord[] = [];
    for (const record of this.records.values()) {
      const isMatch = record.pk === pk;
      const isNotMatch = !isMatch;
      const isFull = records.length >= maxItems;
      if (isNotMatch) {
        continue;
      }
      if (isFull) {
        break;
      }
      records.push(record);
    }
    return Promise.resolve(records);
  }

  listByIndex(query: StateIndexQuery): Promise<readonly StateRecord[]> {
    const matches: StateRecord[] = [];
    for (const record of this.records.values()) {
      const partition = record.value[query.partitionAttribute];
      const range = record.value[query.rangeAttribute];
      const isPartitionMatch = partition === query.partitionValue;
      const isRangeString = typeof range === 'string';
      const isRangeDue = isRangeString && range <= query.rangeMax;
      const matchesQuery = isPartitionMatch && isRangeDue;
      if (matchesQuery) {
        matches.push(record);
      }
    }
    const compareByRange = (first: StateRecord, second: StateRecord): number => {
      const firstValue = first.value[query.rangeAttribute];
      const secondValue = second.value[query.rangeAttribute];
      const firstRange = typeof firstValue === 'string' ? firstValue : '';
      const secondRange = typeof secondValue === 'string' ? secondValue : '';
      return firstRange.localeCompare(secondRange);
    };
    const sorted = matches.sort(compareByRange);
    return Promise.resolve(sorted.slice(0, query.maxItems));
  }

  put(record: StateRecord): Promise<void> {
    this.records.set(mapKey(record.pk, record.sk), record);
    return Promise.resolve();
  }

  putIfAbsent(record: StateRecord): Promise<boolean> {
    const key = mapKey(record.pk, record.sk);
    const exists = this.records.has(key);
    if (exists) {
      return Promise.resolve(false);
    }
    this.records.set(key, record);
    return Promise.resolve(true);
  }

  delete(pk: string, sk: string): Promise<void> {
    this.records.delete(mapKey(pk, sk));
    return Promise.resolve();
  }

  deleteByPk(pk: string): Promise<number> {
    const prefix = `${pk}${KEY_SEPARATOR}`;
    let deleted = 0;
    for (const key of [...this.records.keys()]) {
      const isMatch = key.startsWith(prefix);
      if (isMatch) {
        this.records.delete(key);
        deleted += 1;
      }
    }
    return Promise.resolve(deleted);
  }

  acquireLock(input: AcquireLockInput): Promise<boolean> {
    const current = this.records.get(mapKey(input.pk, input.sk));
    const expiresAt = current?.value['expiresAt'];
    const isLocked = typeof expiresAt === 'number' && expiresAt > input.now;
    if (isLocked) {
      return Promise.resolve(false);
    }
    const record: StateRecord = {
      pk: input.pk,
      sk: input.sk,
      value: {
        ownerId: input.ownerId,
        createdAt: input.now,
        expiresAt: input.expiresAt,
      },
    };
    this.records.set(mapKey(input.pk, input.sk), record);
    return Promise.resolve(true);
  }

  incrementCounter(pk: string, sk: string, ttlSeconds: number): Promise<number> {
    const key = mapKey(pk, sk);
    const current = this.records.get(key);
    const currentCount = current?.value['count'];
    const count = (typeof currentCount === 'number' ? currentCount : 0) + 1;
    const expiresAt = Math.floor(Date.now() / MILLISECONDS_PER_SECOND) + ttlSeconds;
    this.records.set(key, {
      pk,
      sk,
      value: { count },
      ttl: expiresAt,
    });
    return Promise.resolve(count);
  }

  reserveCounters(entries: readonly CounterReservation[]): Promise<CounterReservationResult> {
    for (const entry of entries) {
      const current = this.records.get(mapKey(entry.pk, entry.sk));
      const currentCount = current?.value['count'];
      const count = typeof currentCount === 'number' ? currentCount : 0;
      const isAtLimit = count >= entry.limit;
      if (isAtLimit) {
        return Promise.resolve({ reserved: false, failedPk: entry.pk, failedSk: entry.sk });
      }
    }
    for (const entry of entries) {
      const key = mapKey(entry.pk, entry.sk);
      const current = this.records.get(key);
      const currentCount = current?.value['count'];
      const count = (typeof currentCount === 'number' ? currentCount : 0) + 1;
      const expiresAt = Math.floor(Date.now() / MILLISECONDS_PER_SECOND) + entry.ttlSeconds;
      this.records.set(key, {
        pk: entry.pk,
        sk: entry.sk,
        value: { count },
        ttl: expiresAt,
      });
    }
    return Promise.resolve({ reserved: true });
  }

  releaseCounters(entries: readonly CounterKey[]): Promise<void> {
    for (const entry of entries) {
      const key = mapKey(entry.pk, entry.sk);
      const current = this.records.get(key);
      const isMissing = current === undefined;
      if (isMissing) {
        continue;
      }
      const currentCount = current.value['count'];
      const isNumber = typeof currentCount === 'number';
      const isNotNumber = !isNumber;
      if (isNotNumber) {
        continue;
      }
      const nextCount = currentCount - 1;
      const isZero = nextCount <= 0;
      if (isZero) {
        this.records.delete(key);
        continue;
      }
      this.records.set(key, {
        ...current,
        value: { ...current.value, count: nextCount },
      });
    }
    return Promise.resolve();
  }

  releaseCounter(pk: string, sk: string, expectedCount: number): Promise<void> {
    const key = mapKey(pk, sk);
    const current = this.records.get(key);
    const isMissing = current === undefined;
    if (isMissing) {
      return Promise.resolve();
    }
    const currentCount = current.value['count'];
    const isNumber = typeof currentCount === 'number';
    const isNotNumber = !isNumber;
    if (isNotNumber) {
      return Promise.resolve();
    }
    const isExpected = currentCount === expectedCount;
    const isNotExpected = !isExpected;
    if (isNotExpected) {
      return Promise.resolve();
    }
    const nextCount = currentCount - 1;
    const isZero = nextCount <= 0;
    if (isZero) {
      this.records.delete(key);
      return Promise.resolve();
    }
    this.records.set(key, {
      ...current,
      value: { ...current.value, count: nextCount },
    });
    return Promise.resolve();
  }

  releaseLock(pk: string, sk: string, ownerId: string): Promise<void> {
    const key = mapKey(pk, sk);
    const current = this.records.get(key);
    const isOwner = current?.value['ownerId'] === ownerId;
    if (isOwner) {
      this.records.delete(key);
    }
    return Promise.resolve();
  }
}
