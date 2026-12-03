import type { APIGatewayProxyEvent } from 'aws-lambda';
import { describe, expect, it } from 'vitest';
import { MemoryApiKeyRepository } from '@/shared/api-keys/memory-repository';
import { ApiKeyService } from '@/shared/api-keys/service';
import { createAdminApiKeysHandler } from '@/functions/admin-api-keys';

const ACTOR = {
  authType: 'cognito',
  userId: 'admin-1',
  email: 'admin@atlas.local',
  groups: 'ADMIN_MASTER',
};

function buildEvent(overrides: Record<string, unknown>): APIGatewayProxyEvent {
  return {
    resource: '/admin/api-keys',
    path: '/admin/api-keys',
    httpMethod: 'GET',
    headers: {},
    body: null,
    pathParameters: null,
    requestContext: { authorizer: ACTOR },
    ...overrides,
  } as unknown as APIGatewayProxyEvent;
}

function parseBody(result: { readonly body: string }): Record<string, unknown> {
  return JSON.parse(result.body) as Record<string, unknown>;
}

describe('admin API keys handler', () => {
  it('creates, lists and revokes an API key', async () => {
    const service = new ApiKeyService(new MemoryApiKeyRepository());
    const handler = createAdminApiKeysHandler(service);

    const createResult = await handler(
      buildEvent({
        httpMethod: 'POST',
        body: JSON.stringify({
          name: 'Atlas Hub',
          permission: 'write',
          expiresInDays: 90,
        }),
      }),
    );
    expect(createResult.statusCode).toBe(201);
    const created = parseBody(createResult);
    const tokenId = created['tokenId'];
    expect(typeof tokenId).toBe('string');
    expect(typeof created['token']).toBe('string');

    const listResult = await handler(buildEvent({ httpMethod: 'GET' }));
    expect(listResult.statusCode).toBe(200);
    const listed = parseBody(listResult);
    expect(Array.isArray(listed['items'])).toBe(true);

    const revokeResult = await handler(
      buildEvent({
        httpMethod: 'DELETE',
        resource: '/admin/api-keys/{keyId}',
        path: '/admin/api-keys/key-1',
        pathParameters: { keyId: String(tokenId) },
      }),
    );
    expect(revokeResult.statusCode).toBe(200);
  });

  it('rejects API key authentication on admin routes', async () => {
    const service = new ApiKeyService(new MemoryApiKeyRepository());
    const handler = createAdminApiKeysHandler(service);

    const result = await handler(
      buildEvent({
        requestContext: {
          authorizer: { authType: 'token', userId: 'admin-1', email: 'admin@atlas.local' },
        },
      }),
    );

    expect(result.statusCode).toBe(403);
  });

  it('rejects invalid payloads', async () => {
    const service = new ApiKeyService(new MemoryApiKeyRepository());
    const handler = createAdminApiKeysHandler(service);

    const result = await handler(
      buildEvent({
        httpMethod: 'POST',
        body: JSON.stringify({ name: '', permission: 'admin' }),
      }),
    );

    expect(result.statusCode).toBe(400);
  });
});
