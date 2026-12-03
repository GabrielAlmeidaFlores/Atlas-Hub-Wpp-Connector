import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import {
  CONNECTION_STATUS_CONNECTED,
  CONNECTION_STATUS_PAIRED,
  CONNECTION_STATUS_PAIRING,
} from '@/shared/core/constants';
import { createLogger } from '@/shared/core/logger';
import { ConnectionService } from '@/shared/connection/connection-service';
import { renderQrSvg } from '@/shared/qr/render';
import { AuthError, ForbiddenError, requireAdminMaster, requireCognito } from '@/shared/http/auth';
import {
  accepted,
  forbidden,
  notFound,
  ok,
  serverError,
  unauthorized,
} from '@/shared/http/response';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';

const ADMIN_CONNECTION_QR_NAME = 'adminConnectionQr';
const ROUTE_QR = 'GET /admin/connection/qr';
const ROUTE_NOT_FOUND = 'Rota não encontrada';
const UNEXPECTED_ERROR_MESSAGE = 'Unexpected error';

const log = createLogger(ADMIN_CONNECTION_QR_NAME);

export interface AdminConnectionQrDependencies {
  readonly connections: ConnectionService;
}

function routeKey(event: APIGatewayProxyEvent): string {
  return `${event.httpMethod} ${event.resource}`;
}

export function createAdminConnectionQrHandler(
  dependencies: AdminConnectionQrDependencies,
): (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult> {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      requireCognito(event);
      requireAdminMaster(event);

      const isQrRoute = routeKey(event) === ROUTE_QR;
      const isNotQrRoute = !isQrRoute;
      if (isNotQrRoute) {
        return notFound(event, ROUTE_NOT_FOUND);
      }

      const status = await dependencies.connections.getStatus();
      const isConnected =
        status.status === CONNECTION_STATUS_PAIRED || status.status === CONNECTION_STATUS_CONNECTED;
      if (isConnected) {
        return ok(event, { status: status.status });
      }

      const isPairing = status.status === CONNECTION_STATUS_PAIRING;
      const isNotPairing = !isPairing;
      if (isNotPairing) {
        return accepted(event, { status: status.status });
      }

      const pairingQr = await dependencies.connections.getQr();
      const isPairingQrMissing = pairingQr === null;
      if (isPairingQrMissing) {
        return accepted(event, { status: status.status });
      }
      const svg = await renderQrSvg(pairingQr.qr);
      return ok(event, { status: status.status, qr: svg });
    } catch (error) {
      const isAuthError = error instanceof AuthError;
      if (isAuthError) {
        return unauthorized(event);
      }
      const isForbiddenError = error instanceof ForbiddenError;
      if (isForbiddenError) {
        return forbidden(event, error.message);
      }
      log.error(UNEXPECTED_ERROR_MESSAGE, error);
      return serverError(event);
    }
  };
}

export const handler = createAdminConnectionQrHandler({
  connections: new ConnectionService(new DynamoStateRepository()),
});
