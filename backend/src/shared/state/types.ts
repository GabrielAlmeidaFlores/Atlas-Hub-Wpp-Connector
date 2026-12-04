export interface StateRecord {
  readonly pk: string;
  readonly sk: string;
  readonly value: Readonly<Record<string, unknown>>;
  readonly ttl?: number;
}

export interface AcquireLockInput {
  readonly pk: string;
  readonly sk: string;
  readonly ownerId: string;
  readonly now: number;
  readonly expiresAt: number;
}
