import type { APIGatewayProxyEvent } from 'aws-lambda';
import { describe, expect, it, vi } from 'vitest';
import { createConnectLinkHandler } from '@/functions/connect-link';
import {
  CONNECT_LINK_STATUS_USED,
  CONNECTION_STATUS_PAIRED,
  CONNECTION_STATUS_PAIRING,
  CONNECTION_STATUS_UNPAIRED,
} from '@/shared/core/constants';
import { ConnectionService } from '@/shared/connection/connection-service';
import { ConnectLinkService } from '@/shared/connection/link-service';
import type { PairingTrigger } from '@/shared/connection/pairing-trigger';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';

const ACTOR = { userId: 'admin-1', email: 'admin@atlas.local' };
const SOURCE_IP = '127.0.0.1';

function buildEvent(
  method: string,
  resource: string,
  token: string | undefined,
): APIGatewayProxyEvent {
  return {
    resource,
    path: token === undefined ? resource : resource.replace('{token}', token),
    httpMethod: method,
    headers: {},
    body: null,
    pathParameters: token === undefined ? null : { token },
    queryStringParameters: null,
    requestContext: { identity: { sourceIp: SOURCE_IP } },
  } as unknown as APIGatewayProxyEvent;
}

interface Harness {
  readonly handler: ReturnType<typeof createConnectLinkHandler>;
  readonly connections: ConnectionService;
  readonly links: ConnectLinkService;
  readonly trigger: PairingTrigger['trigger'];
}

function setup(): Harness {
  const state = new MemoryStateRepository();
  const connections = new ConnectionService(state);
  const links = new ConnectLinkService(state);
  const trigger = vi.fn().mockResolvedValue(undefined);
  const handler = createConnectLinkHandler({ connections, links, pairing: { trigger } });
  return { handler, connections, links, trigger };
}

async function createToken(links: ConnectLinkService): Promise<string> {
  const created = await links.create({ expiresInHours: 24, actor: ACTOR });
  return created.token;
}

describe('connectLink handler', () => {
  it('renders the start page without triggering pairing on GET', async () => {
    const { handler, links, trigger } = setup();
    const token = await createToken(links);

    const result = await handler(buildEvent('GET', '/connect/{token}', token));

    expect(result.statusCode).toBe(200);
    expect(result.body).toContain('Conectar WhatsApp');
    expect(trigger).not.toHaveBeenCalled();
  });

  it('triggers pairing on POST start exactly once', async () => {
    const { handler, links, connections, trigger } = setup();
    const token = await createToken(links);

    const result = await handler(buildEvent('POST', '/connect/{token}/start', token));

    expect(result.statusCode).toBe(200);
    expect(trigger).toHaveBeenCalledTimes(1);
    const status = await connections.getStatus();
    expect(status.status).toBe(CONNECTION_STATUS_PAIRING);
  });

  it('does not re-trigger pairing while already pairing', async () => {
    const { handler, links, trigger } = setup();
    const token = await createToken(links);
    const event = buildEvent('POST', '/connect/{token}/start', token);

    await handler(event);
    await handler(event);

    expect(trigger).toHaveBeenCalledTimes(1);
  });

  it('renders the QR page while pairing', async () => {
    const { handler, links, connections } = setup();
    const token = await createToken(links);
    await connections.markPairing();
    await connections.setQr('qr-data', new Date(Date.now() + 60_000).toISOString());

    const result = await handler(buildEvent('GET', '/connect/{token}', token));

    expect(result.statusCode).toBe(200);
    expect(result.body).toContain('<svg');
  });

  it('marks the link as used and shows success when connected', async () => {
    const { handler, connections, links } = setup();
    const token = await createToken(links);
    await connections.setStatus(CONNECTION_STATUS_PAIRED, { phone: '+5511999999999' });

    const connected = await handler(buildEvent('GET', '/connect/{token}', token));
    expect(connected.statusCode).toBe(200);
    expect(connected.body).toContain('WhatsApp conectado');

    await connections.setStatus(CONNECTION_STATUS_UNPAIRED);
    const used = await handler(buildEvent('GET', '/connect/{token}', token));
    expect(used.statusCode).toBe(410);

    const list = await connections.getStatus();
    expect(list.status).toBe(CONNECTION_STATUS_UNPAIRED);
    const linksList = await links.list({ now: Date.now(), connection: list });
    expect(linksList[0]?.status).toBe(CONNECT_LINK_STATUS_USED);
  });

  it('returns gone for revoked and unknown tokens', async () => {
    const { handler, links } = setup();
    const created = await links.create({ expiresInHours: 24, actor: ACTOR });
    await links.revoke(created.linkId);

    const revoked = await handler(buildEvent('GET', '/connect/{token}', created.token));
    expect(revoked.statusCode).toBe(410);

    const unknown = await handler(
      buildEvent('GET', '/connect/{token}', 'cl_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'),
    );
    expect(unknown.statusCode).toBe(410);
  });

  it('returns 503 and clears pairing when the trigger fails', async () => {
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    const links = new ConnectLinkService(state);
    const trigger = vi.fn().mockRejectedValue(new Error('invoke failed'));
    const handler = createConnectLinkHandler({ connections, links, pairing: { trigger } });
    const token = await createToken(links);

    const result = await handler(buildEvent('POST', '/connect/{token}/start', token));

    expect(result.statusCode).toBe(503);
    const status = await connections.getStatus();
    expect(status.status).toBe(CONNECTION_STATUS_UNPAIRED);
  });

  it('replaces an active connection when the link allows replacement', async () => {
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED, { phone: '+5511999999999' });
    const links = new ConnectLinkService(state);
    const trigger = vi.fn().mockResolvedValue(undefined);
    const handler = createConnectLinkHandler({ connections, links, pairing: { trigger } });
    const created = await links.create({
      expiresInHours: 24,
      actor: { userId: 'admin-1', email: 'admin@atlas.local' },
      allowReplace: true,
    });

    const result = await handler(buildEvent('POST', '/connect/{token}/start', created.token));

    expect(result.statusCode).toBe(200);
    expect(trigger).toHaveBeenCalledTimes(1);
    const status = await connections.getStatus();
    expect(status.status).toBe(CONNECTION_STATUS_PAIRING);
  });

  it('sets security headers on HTML responses', async () => {
    const { handler, links } = setup();
    const token = await createToken(links);

    const result = await handler(buildEvent('GET', '/connect/{token}', token));
    const headers = result.headers ?? {};

    expect(headers['Content-Type']).toContain('text/html');
    expect(headers['Cache-Control']).toBe('no-store');
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Content-Security-Policy']).toContain("connect-src 'self'");
  });

  it('returns not found for unknown routes', async () => {
    const { handler } = setup();
    const result = await handler(buildEvent('GET', '/other', undefined));
    expect(result.statusCode).toBe(404);
  });
});
