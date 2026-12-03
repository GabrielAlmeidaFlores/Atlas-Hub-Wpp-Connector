import type { APIGatewayProxyEvent } from 'aws-lambda';
import { describe, expect, it, vi } from 'vitest';
import { createAdminConnectionHandler } from '@/functions/admin-connection';
import { AuditService } from '@/shared/audit/service';
import { MemoryAuditRepository } from '@/shared/audit/memory-repository';
import { CONNECTION_STATUS_PAIRED, CONNECTION_STATUS_UNPAIRED } from '@/shared/core/constants';
import { ConnectionService } from '@/shared/connection/connection-service';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';

function buildEvent(resource: string, httpMethod: string): APIGatewayProxyEvent {
  return {
    resource,
    path: resource,
    httpMethod,
    headers: {},
    body: null,
    pathParameters: null,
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
