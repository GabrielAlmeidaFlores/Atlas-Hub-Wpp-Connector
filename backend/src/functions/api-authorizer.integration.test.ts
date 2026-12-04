import type { APIGatewayRequestAuthorizerEvent } from 'aws-lambda';
import { DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { ulid } from 'ulid';
import { afterAll, describe, expect, it } from 'vitest';
import { hashApiKey } from '@/shared/api-keys/crypto';
import { DynamoApiKeyRepository } from '@/shared/api-keys/dynamo-repository';
import type { ApiKeyRecord } from '@/shared/api-keys/types';
import { API_KEYS_TABLE_NAME } from '@/shared/core/env';
import { getDocumentClient } from '@/shared/db/client';

const repository = new DynamoApiKeyRepository();
const token = `wpp_authorizer_${ulid()}`;
const tokenHash = hashApiKey(token);
const tokenId = ulid();
const createdHashes: string[] = [tokenHash];

afterAll(async () => {
  const client = getDocumentClient();
  for (const hash of createdHashes) {
    await client.send(
      new DeleteCommand({
        TableName: API_KEYS_TABLE_NAME,
        Key: { tokenHash: hash },
      }),
    );
  }
});

async function seedKey(): Promise<void> {
  const record: ApiKeyRecord = {
    tokenHash,
    tokenId,
    name: 'Authorizer integration',
    ownerId: 'integration-owner',
    ownerEmail: 'integration@atlas.local',
    permission: 'write',
    prefix: token.slice(0, 12),
    createdAt: new Date().toISOString(),
  };
  await repository.put(record);
}

function buildEvent(bearerToken: string): APIGatewayRequestAuthorizerEvent {
  return {
    type: 'REQUEST',
    methodArn: 'arn:aws:execute-api:sa-east-1:123456789012:api/dev/GET/messages/1',
    resource: '/messages/{id}',
    path: '/messages/1',
    httpMethod: 'GET',
    headers: { authorization: `Bearer ${bearerToken}` },
    queryStringParameters: null,
    pathParameters: null,
    stageVariables: null,
    requestContext: {},
  } as unknown as APIGatewayRequestAuthorizerEvent;
}

describe('apiAuthorizer local API key integration', () => {
  it('allows a valid local API key and rejects an invalid one', async () => {
    await seedKey();
    const { handler } = await import('@/functions/api-authorizer');

    const allowed = await handler(buildEvent(token));
    expect(allowed.policyDocument.Statement[0]).toMatchObject({ Effect: 'Allow' });
    expect(allowed.context?.['authType']).toBe('token');
    expect(allowed.context?.['tokenId']).toBe(tokenId);

    const denied = await handler(buildEvent('wpp_invalid_token'));
    expect(denied.policyDocument.Statement[0]).toMatchObject({ Effect: 'Deny' });
  });

  it('allows the local admin token for admin routes', async () => {
    const { handler } = await import('@/functions/api-authorizer');
    const { LOCAL_ADMIN_TOKEN } = await import('@/shared/core/env');

    const result = await handler(buildEvent(LOCAL_ADMIN_TOKEN));

    expect(result.policyDocument.Statement[0]).toMatchObject({ Effect: 'Allow' });
    expect(result.context?.['groups']).toBe('ADMIN_MASTER');
  });
});
