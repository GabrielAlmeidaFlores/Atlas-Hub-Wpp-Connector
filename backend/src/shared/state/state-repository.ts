import type {
  AcquireLockInput,
  CounterKey,
  CounterReservation,
  CounterReservationResult,
  StateIndexQuery,
  StateRecord,
} from '@/shared/state/types';

export interface StateRepository {
  get(pk: string, sk: string): Promise<StateRecord | null>;
  listByPk(pk: string, maxItems?: number): Promise<readonly StateRecord[]>;
  listByIndex(query: StateIndexQuery): Promise<readonly StateRecord[]>;
  put(record: StateRecord): Promise<void>;
  putIfAbsent(record: StateRecord): Promise<boolean>;
  delete(pk: string, sk: string): Promise<void>;
  deleteByPk(pk: string): Promise<number>;
  acquireLock(input: AcquireLockInput): Promise<boolean>;
  releaseLock(pk: string, sk: string, ownerId: string): Promise<void>;
  incrementCounter(pk: string, sk: string, ttlSeconds: number): Promise<number>;
  reserveCounters(entries: readonly CounterReservation[]): Promise<CounterReservationResult>;
  releaseCounters(entries: readonly CounterKey[]): Promise<void>;
  releaseCounter(pk: string, sk: string, expectedCount: number): Promise<void>;
}

export type {
  AcquireLockInput,
  CounterKey,
  CounterReservation,
  CounterReservationResult,
  StateRecord,
};
