import { describe, expect, it } from 'vitest';
import {
  CONNECT_LINK_STATUS_EXPIRED,
  CONNECT_LINK_STATUS_PENDING,
  CONNECT_LINK_STATUS_REVOKED,
  CONNECT_LINK_STATUS_USED,
  CONNECT_LINK_TOKEN_PREFIX,
  CONNECTION_STATUS_PAIRED,
  CONNECTION_STATUS_UNPAIRED,
  MILLISECONDS_PER_HOUR,
} from '@/shared/core/constants';
import { ConnectLinkRateLimitError } from '@/shared/connection/link-errors';
import { ConnectLinkService } from '@/shared/connection/link-service';
import { hashConnectLinkToken } from '@/shared/connection/link-token';
import type { ConnectionSnapshot } from '@/shared/connection/types';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';

const ACTOR = { userId: 'admin-1', email: 'admin@atlas.local' };
const NOW = Date.parse('2026-12-03T12:00:00.000Z');

function snapshot(status: ConnectionSnapshot['status']): ConnectionSnapshot {
  return { status };
}

function setup(): ConnectLinkService {
  return new ConnectLinkService(new MemoryStateRepository());
}

describe('ConnectLinkService', () => {
  it('creates a token with prefix and sha256 link id', async () => {
    const service = setup();
    const created = await service.create({ expiresInHours: 24, actor: ACTOR }, NOW);

    expect(created.token.startsWith(CONNECT_LINK_TOKEN_PREFIX)).toBe(true);
    expect(created.linkId).toBe(hashConnectLinkToken(created.token));
    expect(created.linkPath).toBe(`/connect/${created.token}`);
    expect(created.expiresAt).toBe(new Date(NOW + 24 * MILLISECONDS_PER_HOUR).toISOString());
  });

  it('revokes previous pending links when creating a new one', async () => {
    const service = setup();
    const first = await service.create({ expiresInHours: 24, actor: ACTOR }, NOW);
    const second = await service.create({ expiresInHours: 24, actor: ACTOR }, NOW + 1000);
    const links = await service.list({
      now: NOW + 1000,
      connection: snapshot(CONNECTION_STATUS_UNPAIRED),
    });

    const firstLink = links.find((link) => link.linkId === first.linkId);
    const secondLink = links.find((link) => link.linkId === second.linkId);
    expect(firstLink?.status).toBe(CONNECT_LINK_STATUS_REVOKED);
    expect(secondLink?.status).toBe(CONNECT_LINK_STATUS_PENDING);
  });

  it('resolves a pending link as valid', async () => {
    const service = setup();
    const created = await service.create({ expiresInHours: 24, actor: ACTOR }, NOW);

    await expect(
      service.resolve(created.token, snapshot(CONNECTION_STATUS_UNPAIRED), NOW),
    ).resolves.toEqual({ kind: 'VALID', linkId: created.linkId });
  });

  it('resolves a malformed or unknown token as invalid', async () => {
    const service = setup();

    await expect(
      service.resolve('not-a-link', snapshot(CONNECTION_STATUS_UNPAIRED), NOW),
    ).resolves.toEqual({ kind: 'INVALID' });
    await expect(
      service.resolve(
        'cl_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        snapshot(CONNECTION_STATUS_UNPAIRED),
        NOW,
      ),
    ).resolves.toEqual({ kind: 'INVALID' });
  });

  it('expires a pending link after the configured time', async () => {
    const service = setup();
    const created = await service.create({ expiresInHours: 1, actor: ACTOR }, NOW);
    const later = NOW + 2 * MILLISECONDS_PER_HOUR;

    await expect(
      service.resolve(created.token, snapshot(CONNECTION_STATUS_UNPAIRED), later),
    ).resolves.toEqual({ kind: 'EXPIRED' });
    await expect(
      service.resolve(created.token, snapshot(CONNECTION_STATUS_UNPAIRED), later),
    ).resolves.toEqual({ kind: 'EXPIRED' });
  });

  it('marks a link as used when the connection becomes active', async () => {
    const service = setup();
    const created = await service.create({ expiresInHours: 24, actor: ACTOR }, NOW);

    await expect(
      service.resolve(created.token, snapshot(CONNECTION_STATUS_PAIRED), NOW),
    ).resolves.toEqual({ kind: 'CONNECTED' });
    await expect(
      service.resolve(created.token, snapshot(CONNECTION_STATUS_UNPAIRED), NOW),
    ).resolves.toEqual({ kind: 'USED' });

    const links = await service.list({
      now: NOW,
      connection: snapshot(CONNECTION_STATUS_UNPAIRED),
    });
    expect(links[0]?.status).toBe(CONNECT_LINK_STATUS_USED);
  });

  it('keeps a replacement link valid while the connection is active', async () => {
    const service = setup();
    const created = await service.create(
      { expiresInHours: 24, actor: ACTOR, allowReplace: true },
      NOW,
    );

    await expect(
      service.resolve(created.token, snapshot(CONNECTION_STATUS_PAIRED), NOW),
    ).resolves.toEqual({ kind: 'VALID', linkId: created.linkId });

    const links = await service.list({
      now: NOW,
      connection: snapshot(CONNECTION_STATUS_PAIRED),
    });
    expect(links[0]?.status).toBe(CONNECT_LINK_STATUS_PENDING);
    expect(links[0]?.allowReplace).toBe(true);
  });

  it('keeps revoked and expired links invalid even when connected', async () => {
    const service = setup();
    const revoked = await service.create({ expiresInHours: 24, actor: ACTOR }, NOW);
    await service.revoke(revoked.linkId, NOW);

    await expect(
      service.resolve(revoked.token, snapshot(CONNECTION_STATUS_PAIRED), NOW),
    ).resolves.toEqual({ kind: 'REVOKED' });

    const expired = await service.create({ expiresInHours: 1, actor: ACTOR }, NOW);
    await expect(
      service.resolve(
        expired.token,
        snapshot(CONNECTION_STATUS_PAIRED),
        NOW + 2 * MILLISECONDS_PER_HOUR,
      ),
    ).resolves.toEqual({ kind: 'EXPIRED' });
  });

  it('reports effective status in the list without writing', async () => {
    const service = setup();
    const created = await service.create({ expiresInHours: 1, actor: ACTOR }, NOW);
    const links = await service.list({
      now: NOW + 2 * MILLISECONDS_PER_HOUR,
      connection: snapshot(CONNECTION_STATUS_UNPAIRED),
    });

    expect(links).toHaveLength(1);
    expect(links[0]?.linkId).toBe(created.linkId);
    expect(links[0]?.status).toBe(CONNECT_LINK_STATUS_EXPIRED);
  });

  it('revokes idempotently and rejects unknown ids', async () => {
    const service = setup();
    const created = await service.create({ expiresInHours: 24, actor: ACTOR }, NOW);
    const first = await service.revoke(created.linkId, NOW);
    const second = await service.revoke(created.linkId, NOW);

    expect(first.status).toBe(CONNECT_LINK_STATUS_REVOKED);
    expect(second.status).toBe(CONNECT_LINK_STATUS_REVOKED);
    await expect(service.revoke('0'.repeat(64), NOW)).rejects.toThrow(
      'Link de conexão não encontrado',
    );
  });

  it('skips malformed link records instead of failing the list', async () => {
    const state = new MemoryStateRepository();
    const service = new ConnectLinkService(state);
    await state.put({ pk: 'CONNECT_LINK', sk: 'malformed', value: {} });

    const created = await service.create({ expiresInHours: 24, actor: ACTOR }, NOW);
    const links = await service.list({
      now: NOW,
      connection: snapshot(CONNECTION_STATUS_UNPAIRED),
    });

    expect(links).toHaveLength(1);
    expect(links[0]?.linkId).toBe(created.linkId);
  });

  it('enforces the rate limit', async () => {
    const service = setup();
    await service.consumeRateLimit('ip', 2, NOW);
    await service.consumeRateLimit('ip', 2, NOW);
    await expect(service.consumeRateLimit('ip', 2, NOW)).rejects.toBeInstanceOf(
      ConnectLinkRateLimitError,
    );
  });
});
