import { describe, expect, it } from 'vitest';
import { mapEndpointPayload } from '@/shared/endpoints/mapping';
import type { EndpointMapping, EndpointRecord, EndpointSource } from '@/shared/endpoints/types';
import { endpointCreateSchema } from '@/shared/endpoints/validation';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';

const PHONE_PATH = 'body.phone';
const NOW_MORNING = '2026-12-03T12:00:00.000Z';
const NOW_AFTERNOON = '2026-12-03T16:00:00.000Z';
const NOW_NIGHT = '2026-12-03T23:00:00.000Z';

function source(now = NOW_MORNING): EndpointSource {
  return {
    body: { phone: '+5515997582881', name: 'Renato' },
    headers: {},
    query: {},
    endpoint: {} as EndpointRecord,
    env: {},
    now,
  };
}

function endpointWithMapping(mapping: EndpointMapping): EndpointRecord {
  return {
    endpointId: 'endpoint-1',
    slug: 'leads',
    name: 'Leads',
    enabled: true,
    authMode: 'token',
    authTokenHash: 'hash',
    authTokenPrefix: 'ep_test',
    rateLimitPerMinute: 60,
    requiredPaths: [PHONE_PATH],
    mapping,
    conditions: [],
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
    createdBy: 'admin',
  };
}

function createPayload(mapping: unknown): Record<string, unknown> {
  return { slug: 'leads', name: 'Leads', mapping };
}

describe('endpoint variant validation', () => {
  it('accepts legacy text mapping', () => {
    const result = endpointCreateSchema.safeParse(
      createPayload({ to: PHONE_PATH, text: 'Olá, {{body.name}}!' }),
    );
    expect(result.success).toBe(true);
  });

  it('accepts variants with selection', () => {
    const result = endpointCreateSchema.safeParse(
      createPayload({
        to: PHONE_PATH,
        variants: [
          { variantId: 'a', text: 'Olá A', weight: 70 },
          { variantId: 'b', text: 'Olá B', weight: 30 },
        ],
        selection: { strategy: 'weighted' },
      }),
    );
    expect(result.success).toBe(true);
  });

  it('rejects text and variants together', () => {
    const result = endpointCreateSchema.safeParse(
      createPayload({
        to: PHONE_PATH,
        text: 'Olá',
        variants: [{ variantId: 'a', text: 'Olá A' }],
        selection: { strategy: 'random' },
      }),
    );
    expect(result.success).toBe(false);
  });

  it('rejects variants without selection', () => {
    const result = endpointCreateSchema.safeParse(
      createPayload({ to: PHONE_PATH, variants: [{ variantId: 'a', text: 'Olá A' }] }),
    );
    expect(result.success).toBe(false);
  });

  it('rejects selection with text only', () => {
    const result = endpointCreateSchema.safeParse(
      createPayload({
        to: PHONE_PATH,
        text: 'Olá',
        selection: { strategy: 'random' },
      }),
    );
    expect(result.success).toBe(false);
  });

  it('rejects duplicate variant ids and invalid schedules', () => {
    const duplicated = endpointCreateSchema.safeParse(
      createPayload({
        to: PHONE_PATH,
        variants: [
          { variantId: 'a', text: 'A' },
          { variantId: 'a', text: 'B' },
        ],
        selection: { strategy: 'random' },
      }),
    );
    expect(duplicated.success).toBe(false);

    const invalidSchedule = endpointCreateSchema.safeParse(
      createPayload({
        to: PHONE_PATH,
        variants: [
          {
            variantId: 'a',
            text: 'A',
            schedule: { days: [4], start: '18:00', end: '08:00' },
          },
        ],
        selection: { strategy: 'time_window', fallbackVariantId: 'a' },
      }),
    );
    expect(invalidSchedule.success).toBe(false);
  });

  it('rejects variants with no enabled variant', () => {
    const result = endpointCreateSchema.safeParse(
      createPayload({
        to: PHONE_PATH,
        variants: [
          { variantId: 'a', text: 'A', enabled: false },
          { variantId: 'b', text: 'B', enabled: false },
        ],
        selection: { strategy: 'random' },
      }),
    );
    expect(result.success).toBe(false);
  });

  it('accepts endpoint envs and rejects invalid env keys', () => {
    const mapping = { to: PHONE_PATH, text: 'Olá, {{body.name}}!' };
    const valid = endpointCreateSchema.safeParse({
      ...createPayload(mapping),
      envs: { NOTIFICATION_JID: '120363012345678901@g.us' },
    });
    expect(valid.success).toBe(true);

    const invalid = endpointCreateSchema.safeParse({
      ...createPayload(mapping),
      envs: { 'invalid-key': 'value' },
    });
    expect(invalid.success).toBe(false);
  });

  it('accepts typed env values and rejects excessive depth', () => {
    const mapping = { to: PHONE_PATH, text: 'Olá, {{body.name}}!' };
    const valid = endpointCreateSchema.safeParse({
      ...createPayload(mapping),
      envs: {
        NAME: 'Atlas',
        LIMIT: 3,
        ENABLED: true,
        CONFIG: { jid: '120363012345678901@g.us' },
        LIST: [1, 'a'],
      },
    });
    expect(valid.success).toBe(true);

    const tooDeep = endpointCreateSchema.safeParse({
      ...createPayload(mapping),
      envs: { DEEP: { a: { b: { c: { d: { e: 1 } } } } } },
    });
    expect(tooDeep.success).toBe(false);
  });

  it('accepts env paths in mapping, requiredPaths and conditions', () => {
    const result = endpointCreateSchema.safeParse({
      ...createPayload({
        to: 'env.NOTIFICATION_JID',
        text: 'Olá, {{env.NAME}}!',
        idempotencyKey: 'env.DELIVERY_ID',
      }),
      requiredPaths: ['env.NAME', 'env.CONFIG.jid'],
      conditions: [{ path: 'env.ENABLED', operator: 'equals', value: true }],
      envs: {
        NOTIFICATION_JID: '120363012345678901@g.us',
        NAME: 'Atlas',
        DELIVERY_ID: 'delivery-1',
        ENABLED: true,
        CONFIG: { jid: '120363012345678901@g.us' },
      },
    });
    expect(result.success).toBe(true);
  });

  it('validates outbound webhooks', () => {
    const mapping = { to: PHONE_PATH, text: 'Olá' };
    const webhook = {
      webhookId: 'w1',
      url: 'https://example.com/hook',
      secret: '1234567890123456',
      events: ['message.sent'],
    };
    expect(
      endpointCreateSchema.safeParse({ ...createPayload(mapping), webhooks: [webhook] }).success,
    ).toBe(true);
    expect(
      endpointCreateSchema.safeParse({
        ...createPayload(mapping),
        webhooks: [{ ...webhook, url: 'http://example.com/hook' }],
      }).success,
    ).toBe(false);
    expect(
      endpointCreateSchema.safeParse({
        ...createPayload(mapping),
        webhooks: [{ ...webhook, url: 'https://10.0.0.1/hook' }],
      }).success,
    ).toBe(false);
    expect(
      endpointCreateSchema.safeParse({
        ...createPayload(mapping),
        webhooks: [{ ...webhook, url: 'https://10.example.com/hook' }],
      }).success,
    ).toBe(true);
    expect(
      endpointCreateSchema.safeParse({
        ...createPayload(mapping),
        webhooks: [{ ...webhook, url: 'https://127.0.0.2/hook' }],
      }).success,
    ).toBe(false);
    expect(
      endpointCreateSchema.safeParse({
        ...createPayload(mapping),
        webhooks: [{ ...webhook, url: 'https://[::1]/hook' }],
      }).success,
    ).toBe(false);
    expect(
      endpointCreateSchema.safeParse({
        ...createPayload(mapping),
        webhooks: [webhook, { ...webhook, webhookId: 'w2' }],
      }).success,
    ).toBe(false);
    expect(
      endpointCreateSchema.safeParse({
        ...createPayload(mapping),
        webhooks: [{ ...webhook, events: ['message.sent', 'message.sent'] }],
      }).success,
    ).toBe(false);
  });

  it('rejects invalid timezone and missing fallback', () => {
    const invalidTimezone = endpointCreateSchema.safeParse(
      createPayload({
        to: PHONE_PATH,
        variants: [{ variantId: 'a', text: 'A' }],
        selection: { strategy: 'random', timezone: 'Not/AZone' },
      }),
    );
    expect(invalidTimezone.success).toBe(false);

    const missingFallback = endpointCreateSchema.safeParse(
      createPayload({
        to: PHONE_PATH,
        variants: [
          {
            variantId: 'a',
            text: 'A',
            schedule: { days: [4], start: '08:00', end: '12:00' },
          },
        ],
        selection: { strategy: 'time_window' },
      }),
    );
    expect(missingFallback.success).toBe(false);
  });
});

describe('endpoint variant selection', () => {
  it('selects the first enabled variant with fixed', async () => {
    const endpoint = endpointWithMapping({
      to: PHONE_PATH,
      variants: [
        { variantId: 'a', text: 'A' },
        { variantId: 'b', text: 'B' },
      ],
      selection: { strategy: 'fixed' },
    });
    const result = await mapEndpointPayload(endpoint, source(), {
      state: new MemoryStateRepository(),
    });
    expect(result.variantId).toBe('a');
    expect(result.strategy).toBe('fixed');
    expect(result.text).toBe('A');
  });

  it('selects by random index and weight', async () => {
    const endpoint = endpointWithMapping({
      to: PHONE_PATH,
      variants: [
        { variantId: 'a', text: 'A', weight: 1 },
        { variantId: 'b', text: 'B', weight: 9 },
      ],
      selection: { strategy: 'weighted' },
    });
    const first = await mapEndpointPayload(endpoint, source(), {
      state: new MemoryStateRepository(),
      randomInt: () => 1,
    });
    const second = await mapEndpointPayload(endpoint, source(), {
      state: new MemoryStateRepository(),
      randomInt: () => 2,
    });
    expect(first.variantId).toBe('a');
    expect(second.variantId).toBe('b');
  });

  it('uses schedules and excludes fallback from the normal pool', async () => {
    const endpoint = endpointWithMapping({
      to: PHONE_PATH,
      variants: [
        {
          variantId: 'morning',
          text: 'Bom dia',
          schedule: { days: [4], start: '08:00', end: '12:00' },
        },
        {
          variantId: 'afternoon',
          text: 'Boa tarde',
          schedule: { days: [4], start: '12:00', end: '18:00' },
        },
        { variantId: 'fallback', text: 'Olá' },
      ],
      selection: {
        strategy: 'time_window',
        timezone: 'America/Sao_Paulo',
        fallbackVariantId: 'fallback',
      },
    });

    const morning = await mapEndpointPayload(endpoint, source(NOW_MORNING), {
      state: new MemoryStateRepository(),
      randomInt: () => 1,
    });
    const afternoon = await mapEndpointPayload(endpoint, source(NOW_AFTERNOON), {
      state: new MemoryStateRepository(),
      randomInt: () => 1,
    });
    const night = await mapEndpointPayload(endpoint, source(NOW_NIGHT), {
      state: new MemoryStateRepository(),
      randomInt: () => 1,
    });

    expect(morning.variantId).toBe('morning');
    expect(afternoon.variantId).toBe('afternoon');
    expect(night.variantId).toBe('fallback');
  });

  it('rotates variants with round robin', async () => {
    const endpoint = endpointWithMapping({
      to: PHONE_PATH,
      variants: [
        { variantId: 'a', text: 'A' },
        { variantId: 'b', text: 'B' },
      ],
      selection: { strategy: 'round_robin' },
    });
    const state = new MemoryStateRepository();
    const first = await mapEndpointPayload(endpoint, source(), { state });
    const second = await mapEndpointPayload(endpoint, source(), { state });
    const third = await mapEndpointPayload(endpoint, source(), { state });
    expect(first.variantId).toBe('a');
    expect(second.variantId).toBe('b');
    expect(third.variantId).toBe('a');
  });

  it('renders placeholders from the selected variant', async () => {
    const endpoint = endpointWithMapping({
      to: PHONE_PATH,
      variants: [{ variantId: 'a', text: 'Olá, {{body.name}}!' }],
      selection: { strategy: 'fixed' },
    });
    const result = await mapEndpointPayload(endpoint, source(), {
      state: new MemoryStateRepository(),
    });
    expect(result.text).toBe('Olá, Renato!');
  });
});
