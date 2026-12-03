import { describe, expect, it } from 'vitest';
import { hashApiKey } from '@/shared/api-keys/crypto';
import { ApiKeyLimitError } from '@/shared/api-keys/errors';
import { MemoryApiKeyRepository } from '@/shared/api-keys/memory-repository';
import { ApiKeyService } from '@/shared/api-keys/service';
import { MAX_ACTIVE_API_KEYS } from '@/shared/core/constants';

const ACTOR = { userId: 'admin-1', email: 'admin@atlas.local' };

describe('ApiKeyService', () => {
  it('creates, lists and validates an API key', async () => {
    const service = new ApiKeyService(new MemoryApiKeyRepository());
    const created = await service.create(ACTOR, {
      name: 'Atlas Hub',
      permission: 'write',
      expiresInDays: 90,
    });

    expect(created.token.startsWith('wpp_')).toBe(true);
    expect(created.permission).toBe('write');
    expect('tokenHash' in created).toBe(false);

    const listed = await service.list(ACTOR.userId);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.tokenId).toBe(created.tokenId);

    const validated = await service.validate(created.token);
    expect(validated?.tokenId).toBe(created.tokenId);
    expect(validated?.tokenHash).toBe(hashApiKey(created.token));
  });

  it('revokes a key and rejects it afterwards', async () => {
    const service = new ApiKeyService(new MemoryApiKeyRepository());
    const created = await service.create(ACTOR, {
      name: 'Atlas Hub',
      permission: 'read',
      expiresInDays: null,
    });

    await service.revoke(ACTOR.userId, created.tokenId);
    await expect(service.validate(created.token)).resolves.toBeNull();
  });

  it('rejects expired keys', async () => {
    const repository = new MemoryApiKeyRepository();
    const service = new ApiKeyService(repository);
    const created = await service.create(ACTOR, {
      name: 'Expira',
      permission: 'read',
      expiresInDays: 1,
    });

    const record = await repository.getByHash(hashApiKey(created.token));
    expect(record).not.toBeNull();
    if (record !== null) {
      await repository.put({
        ...record,
        expiresAt: new Date(Date.now() - 1_000).toISOString(),
      });
    }

    await expect(service.validate(created.token)).resolves.toBeNull();
  });

  it('enforces the active key limit', async () => {
    const service = new ApiKeyService(new MemoryApiKeyRepository());
    for (let index = 0; index < MAX_ACTIVE_API_KEYS; index += 1) {
      await service.create(ACTOR, {
        name: `Key ${index}`,
        permission: 'read',
        expiresInDays: null,
      });
    }

    await expect(
      service.create(ACTOR, {
        name: 'Excedente',
        permission: 'read',
        expiresInDays: null,
      }),
    ).rejects.toBeInstanceOf(ApiKeyLimitError);
  });

  it('does not expose revoked keys in validation', async () => {
    const service = new ApiKeyService(new MemoryApiKeyRepository());
    const created = await service.create(ACTOR, {
      name: 'Revogada',
      permission: 'read',
      expiresInDays: null,
    });

    await service.revoke(ACTOR.userId, created.tokenId);
    const listed = await service.list(ACTOR.userId);
    expect(listed[0]?.revokedAt).toBeDefined();
  });
});
