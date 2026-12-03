import { DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { ulid } from 'ulid';
import { afterAll, describe, expect, it } from 'vitest';
import { hashApiKey } from '@/shared/api-keys/crypto';
import { DynamoApiKeyRepository } from '@/shared/api-keys/dynamo-repository';
import type { ApiKeyRecord } from '@/shared/api-keys/types';
import { API_KEYS_TABLE_NAME } from '@/shared/core/env';
import { getDocumentClient } from '@/shared/db/client';

const OWNER_ID = 'integration-api-key-owner';
const repository = new DynamoApiKeyRepository();
const createdHashes: string[] = [];

afterAll(async () => {
  const client = getDocumentClient();
  for (const tokenHash of createdHashes) {
    await client.send(
      new DeleteCommand({
        TableName: API_KEYS_TABLE_NAME,
        Key: { tokenHash },
      }),
    );
  }
});

describe('DynamoApiKeyRepository integration', () => {
  it('puts, lists, marks used and revokes a key', async () => {
    const token = `wpp_integration_${ulid()}`;
    const tokenHash = hashApiKey(token);
    createdHashes.push(tokenHash);
    const record: ApiKeyRecord = {
      tokenHash,
      tokenId: ulid(),
      name: 'Integration key',
      ownerId: OWNER_ID,
      ownerEmail: 'integration@atlas.local',
      permission: 'write',
      prefix: token.slice(0, 12),
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    };

    await repository.put(record);
    await expect(repository.getByHash(tokenHash)).resolves.toMatchObject({
      tokenId: record.tokenId,
      permission: 'write',
    });

    const listed = await repository.listByOwner(OWNER_ID);
    expect(listed.some((item) => item.tokenId === record.tokenId)).toBe(true);

    const usedAt = new Date().toISOString();
    await repository.markUsed(tokenHash, usedAt);
    await expect(repository.getByHash(tokenHash)).resolves.toMatchObject({
      lastUsedAt: usedAt,
    });

    const revokedAt = new Date().toISOString();
    await repository.revoke(tokenHash, revokedAt);
    await expect(repository.getByHash(tokenHash)).resolves.toMatchObject({
      revokedAt,
    });
  });
});
