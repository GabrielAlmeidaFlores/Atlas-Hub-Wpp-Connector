export interface StateRecord {
  readonly pk: string;
  readonly sk: string;
  readonly value: Readonly<Record<string, unknown>>;
  readonly ttl?: number;
}

export interface StateIndexQuery {
  readonly indexName: string;
  readonly partitionAttribute: string;
  readonly partitionValue: string;
  readonly rangeAttribute: string;
  readonly rangeMax: string;
  readonly maxItems: number;
}

export interface AcquireLockInput {
  readonly pk: string;
  readonly sk: string;
  readonly ownerId: string;
  readonly now: number;
  readonly expiresAt: number;
}

export interface CounterReservation {
  readonly pk: string;
  readonly sk: string;
  readonly limit: number;
  readonly ttlSeconds: number;
}

export interface CounterKey {
  readonly pk: string;
  readonly sk: string;
}

export interface CounterReservationResult {
  readonly reserved: boolean;
  readonly failedPk?: string;
  readonly failedSk?: string;
}
