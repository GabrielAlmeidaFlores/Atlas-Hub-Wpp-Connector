import { ulid } from 'ulid';
import { describe, expect, it } from 'vitest';
import { DynamoEndpointRepository } from '@/shared/endpoints/dynamo-repository';
import type { EndpointRecord } from '@/shared/endpoints/types';

const repository = new DynamoEndpointRepository();
const CREATED_AT = '2026-12-07T12:00:00.000Z';
const SECRET = '1234567890123456';

function buildEndpoint(slug: string): EndpointRecord {
  return {
    endpointId: ulid(),
    slug,
    name: 'Integration Endpoint',
    enabled: true,
    authMode: 'token',
    authTokenHash: 'hash',
    authTokenPrefix: 'ep_test',
    rateLimitPerMinute: 60,
    requiredPaths: [],
    mapping: { to: 'body.phone', text: 'Olá' },
    envs: { INITIAL: 'value' },
    webhooks: [],
    conditions: [],
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    createdBy: 'integration-test',
  };
}

describe('DynamoEndpointRepository integration', () => {
  it('persists envs and webhooks on update', async () => {
    const slug = `it-${ulid().toLowerCase()}`;
    const endpoint = buildEndpoint(slug);
    await repository.create(endpoint);
    try {
      const updated = await repository.update({
        ...endpoint,
        envs: {
          GROUP_JID: '120363410159607639@g.us',
          ENABLED: true,
          CONFIG: { retries: 3 },
        },
        webhooks: [
          {
            webhookId: 'wh-integration',
            url: 'https://example.com/webhook',
            secret: SECRET,
            enabled: true,
            events: ['message.sent'],
            includeText: false,
            includeRecipient: false,
          },
        ],
        updatedAt: '2026-12-07T12:05:00.000Z',
      });

      expect(updated).not.toBeNull();
      const loaded = await repository.getById(endpoint.endpointId);
      expect(loaded?.envs).toEqual({
        GROUP_JID: '120363410159607639@g.us',
        ENABLED: true,
        CONFIG: { retries: 3 },
      });
      expect(loaded?.webhooks).toHaveLength(1);
      expect(loaded?.webhooks?.[0]).toMatchObject({
        webhookId: 'wh-integration',
        url: 'https://example.com/webhook',
        secret: SECRET,
        enabled: true,
        events: ['message.sent'],
      });
    } finally {
      await repository.delete(endpoint.endpointId, endpoint.slug);
    }
  });
});
