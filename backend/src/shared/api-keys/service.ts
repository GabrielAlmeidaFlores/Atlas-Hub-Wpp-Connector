import { ulid } from 'ulid';
import { generateApiKey, hashApiKey } from '@/shared/api-keys/crypto';
import { ApiKeyLimitError, ApiKeyNotFoundError } from '@/shared/api-keys/errors';
import type { ApiKeyRepository } from '@/shared/api-keys/repository';
import type {
  ApiKeyActor,
  ApiKeyCreateInput,
  ApiKeyRecord,
  ApiKeySummary,
  CreatedApiKey,
} from '@/shared/api-keys/types';
import {
  LAST_USED_THROTTLE_MS,
  MAX_ACTIVE_API_KEYS,
  MILLISECONDS_PER_DAY,
} from '@/shared/core/constants';

function isActiveApiKey(record: ApiKeyRecord, now: number): boolean {
  const isRevoked = record.revokedAt !== undefined;
  if (isRevoked) {
    return false;
  }
  const expiresAt = record.expiresAt;
  const hasExpiration = expiresAt !== undefined;
  const isWithoutExpiration = !hasExpiration;
  if (isWithoutExpiration) {
    return true;
  }
  const expirationTime = Date.parse(expiresAt);
  const isUnexpired = expirationTime > now;
  return isUnexpired;
}

function byCreatedAtDescending(first: ApiKeyRecord, second: ApiKeyRecord): number {
  return second.createdAt.localeCompare(first.createdAt);
}

function toSummary(record: ApiKeyRecord): ApiKeySummary {
  return {
    tokenId: record.tokenId,
    name: record.name,
    permission: record.permission,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    lastUsedAt: record.lastUsedAt,
    revokedAt: record.revokedAt,
  };
}

export class ApiKeyService {
  constructor(private readonly repository: ApiKeyRepository) {}

  async create(actor: ApiKeyActor, input: ApiKeyCreateInput): Promise<CreatedApiKey> {
    const now = Date.now();
    const records = await this.repository.listByOwner(actor.userId);
    const matchesActive = (record: ApiKeyRecord): boolean => isActiveApiKey(record, now);
    const activeCount = records.filter(matchesActive).length;
    const isLimitReached = activeCount >= MAX_ACTIVE_API_KEYS;
    if (isLimitReached) {
      throw new ApiKeyLimitError();
    }

    const generated = generateApiKey();
    const createdAt = new Date(now).toISOString();
    const expiresAt =
      input.expiresInDays === null
        ? undefined
        : new Date(now + input.expiresInDays * MILLISECONDS_PER_DAY).toISOString();
    const hasExpiration = expiresAt !== undefined;
    const record: ApiKeyRecord = {
      tokenHash: generated.tokenHash,
      tokenId: ulid(),
      name: input.name,
      ownerId: actor.userId,
      ownerEmail: actor.email,
      permission: input.permission,
      prefix: generated.prefix,
      createdAt,
      ...(hasExpiration ? { expiresAt } : {}),
    };
    await this.repository.put(record);
    return { ...toSummary(record), token: generated.token };
  }

  async list(ownerId: string): Promise<readonly ApiKeySummary[]> {
    const records = await this.repository.listByOwner(ownerId);
    return [...records].sort(byCreatedAtDescending).map(toSummary);
  }

  async revoke(ownerId: string, tokenId: string): Promise<ApiKeySummary> {
    const records = await this.repository.listByOwner(ownerId);
    const matchesTokenId = (record: ApiKeyRecord): boolean => {
      const isMatch = record.tokenId === tokenId;
      return isMatch;
    };
    const record = records.find(matchesTokenId);
    const isRecordMissing = record === undefined;
    if (isRecordMissing) {
      throw new ApiKeyNotFoundError();
    }
    const isAlreadyRevoked = record.revokedAt !== undefined;
    if (isAlreadyRevoked) {
      return toSummary(record);
    }
    const revokedAt = new Date().toISOString();
    await this.repository.revoke(record.tokenHash, revokedAt);
    return toSummary({ ...record, revokedAt });
  }

  async validate(rawToken: string): Promise<ApiKeyRecord | null> {
    const record = await this.repository.getByHash(hashApiKey(rawToken));
    const isRecordMissing = record === null;
    if (isRecordMissing) {
      return null;
    }
    const isRevoked = record.revokedAt !== undefined;
    if (isRevoked) {
      return null;
    }
    const expiresAt = record.expiresAt;
    const hasExpiration = expiresAt !== undefined;
    if (hasExpiration) {
      const expirationTime = Date.parse(expiresAt);
      const isExpired = expirationTime <= Date.now();
      if (isExpired) {
        return null;
      }
    }
    return record;
  }

  async markUsed(record: ApiKeyRecord): Promise<void> {
    const lastUsedAt = record.lastUsedAt;
    const hasLastUsedAt = lastUsedAt !== undefined;
    if (hasLastUsedAt) {
      const elapsed = Date.now() - Date.parse(lastUsedAt);
      const isRecent = elapsed < LAST_USED_THROTTLE_MS;
      if (isRecent) {
        return;
      }
    }
    await this.repository.markUsed(record.tokenHash, new Date().toISOString());
  }
}
