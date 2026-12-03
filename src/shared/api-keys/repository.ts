import type { ApiKeyRecord } from '@/shared/api-keys/types';

export interface ApiKeyRepository {
  put(record: ApiKeyRecord): Promise<void>;
  getByHash(tokenHash: string): Promise<ApiKeyRecord | null>;
  listByOwner(ownerId: string): Promise<readonly ApiKeyRecord[]>;
  markUsed(tokenHash: string, usedAt: string): Promise<void>;
  revoke(tokenHash: string, revokedAt: string): Promise<void>;
}
