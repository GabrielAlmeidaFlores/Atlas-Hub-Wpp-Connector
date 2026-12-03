import type { AcquireLockInput, StateRecord } from '@/shared/state/types';

export interface StateRepository {
  get(pk: string, sk: string): Promise<StateRecord | null>;
  put(record: StateRecord): Promise<void>;
  delete(pk: string, sk: string): Promise<void>;
  deleteByPk(pk: string): Promise<number>;
  acquireLock(input: AcquireLockInput): Promise<boolean>;
  releaseLock(pk: string, sk: string, ownerId: string): Promise<void>;
}

export type { AcquireLockInput, StateRecord };
