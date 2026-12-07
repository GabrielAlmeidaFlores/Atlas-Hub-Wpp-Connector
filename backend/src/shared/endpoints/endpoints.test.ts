import { describe, expect, it } from 'vitest';
import { conditionsMatch } from '@/shared/endpoints/conditions';
import { EndpointRateLimitError } from '@/shared/endpoints/errors';
import { ValidationError } from '@/shared/http/validators';
import { mapEndpointPayload } from '@/shared/endpoints/mapping';
import { MemoryEndpointRepository } from '@/shared/endpoints/memory-repository';
import { normalizePhone, resolveRecipient } from '@/shared/endpoints/phone';
import { readPath } from '@/shared/endpoints/path';
import { EndpointService } from '@/shared/endpoints/service';
import { endpointTokenMatches, generateEndpointToken } from '@/shared/endpoints/token';
import type { EndpointRecord, EndpointSource } from '@/shared/endpoints/types';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';

const WHATSAPP_FIELD = '51bcf3d8-8ed3-43b6-bc72-e50a85677b3a';
const CONSENT_FIELD = '235cd9c3-0cd4-4c62-acd5-96342c779ccc';

function source(): EndpointSource {
  return {
    body: {
      event: 'CARD_CREATED',
      deliveryId: 'delivery-1',
      card: {
        title: 'Renato',
        fields: {
          [WHATSAPP_FIELD]: { label: 'WhatsApp', type: 'phone', value: '+5515997582881' },
          [CONSENT_FIELD]: { label: 'Consentimento', type: 'checkbox', value: true },
        },
      },
    },
    headers: { 'x-idempotency-key': 'header-key' },
    query: {},
    endpoint: {} as EndpointRecord,
    env: {},
    now: '2026-12-03T00:00:00.000Z',
  };
}

function endpoint(): EndpointRecord {
  return {
    endpointId: 'endpoint-1',
    slug: 'leads',
    name: 'Leads',
    enabled: true,
    authMode: 'token',
    authTokenHash: 'hash',
    authTokenPrefix: 'ep_test',
    rateLimitPerMinute: 1,
    requiredPaths: [`body.card.fields.${WHATSAPP_FIELD}.value`],
    mapping: {
      to: `body.card.fields.${WHATSAPP_FIELD}.value`,
      text: 'Olá, {{body.card.title}}!',
      idempotencyKey: 'body.deliveryId',
    },
    conditions: [
      { path: 'body.event', operator: 'equals', value: 'CARD_CREATED' },
      { path: `body.card.fields.${CONSENT_FIELD}.value`, operator: 'equals', value: true },
    ],
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
    createdBy: 'admin',
  };
}

describe('dynamic endpoints domain', () => {
  it('reads nested payload paths', () => {
    expect(readPath(source(), `body.card.fields.${WHATSAPP_FIELD}.value`)).toBe('+5515997582881');
    expect(readPath(source(), 'body.card.missing')).toBeUndefined();
  });

  it('does not expose endpoint secrets through template paths', () => {
    const record = endpoint();
    expect(readPath({ ...source(), endpoint: record }, 'endpoint.authTokenHash')).toBeUndefined();
    expect(readPath({ ...source(), endpoint: record }, 'endpoint.name')).toBe('Leads');
  });

  it('normalizes local and international phone numbers', () => {
    expect(normalizePhone('(15) 99758-2881')).toBe('+5515997582881');
    expect(normalizePhone('+5515997582881')).toBe('+5515997582881');
    expect(normalizePhone('abc')).toBeNull();
  });

  it('accepts individual and group JIDs as recipients', () => {
    expect(resolveRecipient('120363012345678901@g.us')).toBe('120363012345678901@g.us');
    expect(resolveRecipient('5511999999999@s.whatsapp.net')).toBe('5511999999999@s.whatsapp.net');
    expect(resolveRecipient('invalid@g.us')).toBeNull();
    expect(resolveRecipient('(15) 99758-2881')).toBe('+5515997582881');
  });

  it('evaluates consent and event conditions', () => {
    const record = endpoint();
    expect(conditionsMatch(record.conditions, source())).toBe(true);
    const wrongEvent = source();
    expect(
      conditionsMatch(record.conditions, {
        ...wrongEvent,
        body: { ...wrongEvent.body, event: 'CARD_UPDATED' },
      }),
    ).toBe(false);
  });

  it('reads typed env values and arrays', () => {
    const env = {
      NAME: 'Atlas',
      LIMIT: 3,
      ENABLED: true,
      CONFIG: { jid: '120363012345678901@g.us' },
      LIST: [{ jid: '120363000000000001@g.us' }],
    };
    const typedSource = { ...source(), env };
    expect(readPath(typedSource, 'env.NAME')).toBe('Atlas');
    expect(readPath(typedSource, 'env.LIMIT')).toBe(3);
    expect(readPath(typedSource, 'env.ENABLED')).toBe(true);
    expect(readPath(typedSource, 'env.CONFIG.jid')).toBe('120363012345678901@g.us');
    expect(readPath(typedSource, 'env.LIST.0.jid')).toBe('120363000000000001@g.us');
  });

  it('uses env path as the recipient', async () => {
    const record = endpoint();
    const withEnv: EndpointRecord = {
      ...record,
      envs: { PHONE: '+5515997582881' },
      mapping: { ...record.mapping, to: 'env.PHONE' },
    };
    const result = await mapEndpointPayload(
      withEnv,
      { ...source(), env: withEnv.envs ?? {} },
      { state: new MemoryStateRepository() },
    );
    expect(result.to).toBe('+5515997582881');
  });

  it('reads endpoint envs in paths and templates', async () => {
    const record = endpoint();
    const withEnv: EndpointRecord = {
      ...record,
      envs: { SENDER: 'Atlas' },
      mapping: { ...record.mapping, text: 'Olá, {{body.card.title}}! — {{env.SENDER}}' },
    };
    const envSource = { ...source(), env: withEnv.envs ?? {} };
    expect(readPath(envSource, 'env.SENDER')).toBe('Atlas');
    const result = await mapEndpointPayload(withEnv, envSource, {
      state: new MemoryStateRepository(),
    });
    expect(result.text).toBe('Olá, Renato! — Atlas');
  });

  it('maps the lead name from the configured path', async () => {
    const record = endpoint();
    const withLeadName: EndpointRecord = {
      ...record,
      mapping: { ...record.mapping, leadName: 'body.card.title' },
    };
    const result = await mapEndpointPayload(withLeadName, source(), {
      state: new MemoryStateRepository(),
    });
    expect(result.leadName).toBe('Renato');
  });

  it('maps the Atlas Hub payload to a WhatsApp message', async () => {
    const state = new MemoryStateRepository();
    const result = await mapEndpointPayload(endpoint(), source(), { state });
    expect(result.matched).toBe(true);
    expect(result.to).toBe('+5515997582881');
    expect(result.text).toBe('Olá, Renato!');
    expect(result.idempotencyKey).toBe('delivery-1');
    expect(result.errors).toEqual([]);
  });

  it('generates and validates endpoint tokens', () => {
    const generated = generateEndpointToken();
    expect(generated.token.startsWith('ep_')).toBe(true);
    expect(endpointTokenMatches(generated.token, generated.tokenHash)).toBe(true);
    expect(endpointTokenMatches('wrong', generated.tokenHash)).toBe(false);
  });

  it('creates, rotates and rate limits endpoints', async () => {
    const repository = new MemoryEndpointRepository();
    const state = new MemoryStateRepository();
    const service = new EndpointService(repository, state);
    const created = await service.create(
      {
        slug: 'leads',
        name: 'Leads',
        rateLimitPerMinute: 1,
        mapping: { to: 'body.phone', text: 'Olá' },
      },
      { userId: 'admin' },
      1_000,
    );

    expect(created.token.startsWith('ep_')).toBe(true);
    const loaded = await service.getBySlug('leads');
    expect(loaded.endpointId).toBe(created.endpoint.endpointId);

    const rotated = await service.rotateToken('leads', 2_000);
    expect(rotated.token.startsWith('ep_')).toBe(true);

    await service.consumeRateLimit(loaded, 60_000);
    await expect(service.consumeRateLimit(loaded, 60_001)).rejects.toBeInstanceOf(
      EndpointRateLimitError,
    );
  });

  it('requires a webhook secret on create and preserves it on update', async () => {
    const repository = new MemoryEndpointRepository();
    const service = new EndpointService(repository, new MemoryStateRepository());
    const secret = '1234567890123456';

    await expect(
      service.create(
        {
          slug: 'leads',
          name: 'Leads',
          mapping: { to: 'body.phone', text: 'Olá' },
          webhooks: [
            {
              webhookId: 'w1',
              url: 'https://example.com/hook',
              events: ['message.sent'],
            },
          ],
        },
        { userId: 'admin' },
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    await service.create(
      {
        slug: 'leads',
        name: 'Leads',
        mapping: { to: 'body.phone', text: 'Olá' },
        webhooks: [
          {
            webhookId: 'w1',
            url: 'https://example.com/hook',
            secret,
            events: ['message.sent'],
          },
        ],
      },
      { userId: 'admin' },
    );

    await service.update('leads', {
      webhooks: [
        {
          webhookId: 'w1',
          url: 'https://example.com/hook',
          events: ['message.sent'],
          enabled: false,
          includeText: true,
          includeRecipient: true,
        },
      ],
    });

    const updated = await service.update('leads', {
      webhooks: [
        {
          webhookId: 'w1',
          url: 'https://example.com/hook-v2',
          events: ['message.failed'],
        },
      ],
    });
    expect(updated.webhooks?.[0]?.secret).toBe(secret);
    expect(updated.webhooks?.[0]?.events).toEqual(['message.failed']);
    expect(updated.webhooks?.[0]?.enabled).toBe(false);
    expect(updated.webhooks?.[0]?.includeText).toBe(true);
    expect(updated.webhooks?.[0]?.includeRecipient).toBe(true);
  });
});
