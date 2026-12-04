import type { APIGatewayProxyEvent } from 'aws-lambda';
import { describe, expect, it, vi } from 'vitest';
import { createAdminConnectionHandler } from '@/functions/admin-connection';
import { AuditService } from '@/shared/audit/service';
import { MemoryAuditRepository } from '@/shared/audit/memory-repository';
import { CONNECTION_STATUS_PAIRED, CONNECTION_STATUS_UNPAIRED } from '@/shared/core/constants';
import { CONNECT_LINK_STATUS_PENDING, CONNECT_LINK_STATUS_REVOKED } from '@/shared/core/constants';
import { ConnectionService } from '@/shared/connection/connection-service';
import { ConnectLinkService } from '@/shared/connection/link-service';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';

interface EventOptions {
  readonly body?: string | null;
  readonly pathParameters?: Record<string, string> | null;
}

function buildEvent(
  resource: string,
  httpMethod: string,
  options: EventOptions = {},
): APIGatewayProxyEvent {
  return {
    resource,
    path: resource,
    httpMethod,
    headers: {},
    body: options.body ?? null,
    pathParameters: options.pathParameters ?? null,
    queryStringParameters: null,
    requestContext: {
      authorizer: {
        authType: 'cognito',
        userId: 'admin-1',
        email: 'admin@atlas.local',
        groups: 'ADMIN_MASTER',
      },
    },
  } as unknown as APIGatewayProxyEvent;
}

describe('adminConnection handler', () => {
  it('returns connection status', async () => {
    const connections = new ConnectionService(new MemoryStateRepository());
    await connections.setStatus(CONNECTION_STATUS_PAIRED, {
      phone: '+5511999999999',
    });
    const trigger = vi.fn().mockResolvedValue(undefined);
    const handler = createAdminConnectionHandler({
      connections,
      pairing: { trigger },
      audit: new AuditService(new MemoryAuditRepository()),
      links: new ConnectLinkService(new MemoryStateRepository()),
    });

    const result = await handler(buildEvent('/admin/connection', 'GET'));

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body) as Record<string, unknown>;
    expect(body['status']).toBe(CONNECTION_STATUS_PAIRED);
    expect(body['phone']).toBe('***9999');
  });

  it('starts pairing and deletes the connection', async () => {
    const connections = new ConnectionService(new MemoryStateRepository());
    const trigger = vi.fn().mockResolvedValue(undefined);
    const auditRepository = new MemoryAuditRepository();
    const handler = createAdminConnectionHandler({
      connections,
      pairing: { trigger },
      audit: new AuditService(auditRepository),
      links: new ConnectLinkService(new MemoryStateRepository()),
    });

    const pairResult = await handler(buildEvent('/admin/connection/pair', 'POST'));
    expect(pairResult.statusCode).toBe(202);
    expect(trigger).toHaveBeenCalledTimes(1);

    const deleteResult = await handler(buildEvent('/admin/connection', 'DELETE'));
    expect(deleteResult.statusCode).toBe(200);
    const body = JSON.parse(deleteResult.body) as Record<string, unknown>;
    expect(body['status']).toBe(CONNECTION_STATUS_UNPAIRED);
    await expect(auditRepository.list()).resolves.toHaveLength(2);
  });
});

describe('adminConnection link routes', () => {
  it('creates, lists and revokes a link', async () => {
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    const links = new ConnectLinkService(state);
    const auditRepository = new MemoryAuditRepository();
    const trigger = vi.fn().mockResolvedValue(undefined);
    const handler = createAdminConnectionHandler({
      connections,
      pairing: { trigger },
      audit: new AuditService(auditRepository),
      links,
    });

    const created = await handler(
      buildEvent('/admin/connection/links', 'POST', {
        body: JSON.stringify({ expiresInHours: 24 }),
      }),
    );
    expect(created.statusCode).toBe(201);
    const createdBody = JSON.parse(created.body) as Record<string, unknown>;
    const linkId = String(createdBody['linkId']);
    expect(linkId).toHaveLength(64);
    expect(String(createdBody['linkPath'])).toContain('/connect/cl_');

    const listed = await handler(buildEvent('/admin/connection/links', 'GET'));
    expect(listed.statusCode).toBe(200);
    const listBody = JSON.parse(listed.body) as { items: Record<string, unknown>[] };
    expect(listBody.items).toHaveLength(1);
    expect(listBody.items[0]?.['status']).toBe(CONNECT_LINK_STATUS_PENDING);

    const revoked = await handler(
      buildEvent('/admin/connection/links/{linkId}', 'DELETE', {
        pathParameters: { linkId },
      }),
    );
    expect(revoked.statusCode).toBe(200);

    const afterRevoke = await handler(buildEvent('/admin/connection/links', 'GET'));
    const afterBody = JSON.parse(afterRevoke.body) as { items: Record<string, unknown>[] };
    expect(afterBody.items[0]?.['status']).toBe(CONNECT_LINK_STATUS_REVOKED);

    const audit = await auditRepository.list();
    expect(audit).toHaveLength(2);
  });

  it('creates a replacement link when the connection is active', async () => {
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED, { phone: '+5511999999999' });
    const links = new ConnectLinkService(state);
    const handler = createAdminConnectionHandler({
      connections,
      pairing: { trigger: vi.fn().mockResolvedValue(undefined) },
      audit: new AuditService(new MemoryAuditRepository()),
      links,
    });

    const result = await handler(
      buildEvent('/admin/connection/links', 'POST', {
        body: JSON.stringify({ expiresInHours: 24 }),
      }),
    );

    expect(result.statusCode).toBe(201);
    const body = JSON.parse(result.body) as Record<string, unknown>;
    expect(body['allowReplace']).toBe(true);
    const list = await links.list({
      now: Date.now(),
      connection: { status: CONNECTION_STATUS_PAIRED },
    });
    expect(list).toHaveLength(1);
    expect(list[0]?.status).toBe(CONNECT_LINK_STATUS_PENDING);
  });

  it('rejects invalid hours and invalid link ids', async () => {
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    const links = new ConnectLinkService(state);
    const handler = createAdminConnectionHandler({
      connections,
      pairing: { trigger: vi.fn().mockResolvedValue(undefined) },
      audit: new AuditService(new MemoryAuditRepository()),
      links,
    });

    const invalidHours = await handler(
      buildEvent('/admin/connection/links', 'POST', {
        body: JSON.stringify({ expiresInHours: 0 }),
      }),
    );
    expect(invalidHours.statusCode).toBe(400);

    const invalidId = await handler(
      buildEvent('/admin/connection/links/{linkId}', 'DELETE', {
        pathParameters: { linkId: 'not-a-hash' },
      }),
    );
    expect(invalidId.statusCode).toBe(400);
  });

  it('returns 404 for an unknown link id', async () => {
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    const links = new ConnectLinkService(state);
    const handler = createAdminConnectionHandler({
      connections,
      pairing: { trigger: vi.fn().mockResolvedValue(undefined) },
      audit: new AuditService(new MemoryAuditRepository()),
      links,
    });

    const result = await handler(
      buildEvent('/admin/connection/links/{linkId}', 'DELETE', {
        pathParameters: { linkId: '0'.repeat(64) },
      }),
    );
    expect(result.statusCode).toBe(404);
  });
});
