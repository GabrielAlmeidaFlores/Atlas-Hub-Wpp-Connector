import type { ApiKeyRepository } from '@/shared/api-keys/repository';
import type { ApiKeyRecord } from '@/shared/api-keys/types';

export class MemoryApiKeyRepository implements ApiKeyRepository {
  private readonly records = new Map<string, ApiKeyRecord>();

  put(record: ApiKeyRecord): Promise<void> {
    this.records.set(record.tokenHash, record);
    return Promise.resolve();
  }

  getByHash(tokenHash: string): Promise<ApiKeyRecord | null> {
    return Promise.resolve(this.records.get(tokenHash) ?? null);
  }

  listByOwner(ownerId: string): Promise<readonly ApiKeyRecord[]> {
    const belongsToOwner = (record: ApiKeyRecord): boolean => {
      const isOwner = record.ownerId === ownerId;
      return isOwner;
    };
    return Promise.resolve([...this.records.values()].filter(belongsToOwner));
  }

  markUsed(tokenHash: string, usedAt: string): Promise<void> {
    const record = this.records.get(tokenHash);
    const hasRecord = record !== undefined;
    if (hasRecord) {
      this.records.set(tokenHash, { ...record, lastUsedAt: usedAt });
    }
    return Promise.resolve();
  }

  revoke(tokenHash: string, revokedAt: string): Promise<void> {
    const record = this.records.get(tokenHash);
    const hasRecord = record !== undefined;
    if (hasRecord) {
      this.records.set(tokenHash, { ...record, revokedAt });
    }
    return Promise.resolve();
  }
}
