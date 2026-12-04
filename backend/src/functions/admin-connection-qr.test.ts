import type { APIGatewayProxyEvent } from 'aws-lambda';
import { describe, expect, it, vi } from 'vitest';
import { createAdminConnectionQrHandler } from '@/functions/admin-connection-qr';
import { CONNECTION_STATUS_PAIRING, CONNECTION_STATUS_UNPAIRED } from '@/shared/core/constants';
import type { ConnectionService } from '@/shared/connection/connection-service';

function buildEvent(): APIGatewayProxyEvent {
  return {
    resource: '/admin/connection/qr',
    path: '/admin/connection/qr',
    httpMethod: 'GET',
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

describe('adminConnectionQr handler', () => {
  it('does not start pairing when the connection is unpaired', async () => {
    const markPairing = vi.fn().mockResolvedValue(undefined);
    const connections = {
      getStatus: vi.fn().mockResolvedValue({ status: CONNECTION_STATUS_UNPAIRED }),
      getQr: vi.fn().mockResolvedValue(null),
      markPairing,
    } as unknown as ConnectionService;
    const handler = createAdminConnectionQrHandler({ connections });

    const result = await handler(buildEvent());

    expect(result.statusCode).toBe(202);
    expect(JSON.parse(result.body) as Record<string, unknown>).toMatchObject({
      status: CONNECTION_STATUS_UNPAIRED,
    });
    expect(markPairing).not.toHaveBeenCalled();
  });

  it('returns the QR while pairing', async () => {
    const connections = {
      getStatus: vi.fn().mockResolvedValue({ status: CONNECTION_STATUS_PAIRING }),
      getQr: vi.fn().mockResolvedValue({
        qr: 'qr-value',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      }),
      markPairing: vi.fn(),
    } as unknown as ConnectionService;
    const handler = createAdminConnectionQrHandler({ connections });

    const result = await handler(buildEvent());

    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body) as Record<string, unknown>).toMatchObject({
      status: CONNECTION_STATUS_PAIRING,
    });
  });
});
