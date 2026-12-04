import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { EMPTY_STRING } from '@/shared/core/constants';
import { createLogger } from '@/shared/core/logger';
import { maskPhone } from '@/shared/core/privacy';
import { ConnectionService } from '@/shared/connection/connection-service';
import { isValidQrToken } from '@/shared/qr/access';
import { notFound, ok, serverError } from '@/shared/http/response';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';

const CONNECTION_STATUS_NAME = 'connectionStatus';
const QR_TOKEN_FIELD = 'token';
const ROUTE_NOT_FOUND = 'Not found';
const UNEXPECTED_ERROR_MESSAGE = 'Unexpected error';

const log = createLogger(CONNECTION_STATUS_NAME);

function tokenFromEvent(event: APIGatewayProxyEvent): string {
  return event.queryStringParameters?.[QR_TOKEN_FIELD] ?? EMPTY_STRING;
}

export function createConnectionStatusHandler(
  connections: ConnectionService,
): (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult> {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      const token = tokenFromEvent(event);
      const isValid = await isValidQrToken(token);
      const isInvalid = !isValid;
      if (isInvalid) {
        return notFound(event, ROUTE_NOT_FOUND);
      }
      const status = await connections.getStatus();
      const phone = status.phone;
      const hasPhone = phone !== undefined;
      const lastConnectedAt = status.lastConnectedAt;
      const hasLastConnectedAt = lastConnectedAt !== undefined;
      return ok(event, {
        status: status.status,
        ...(hasLastConnectedAt ? { lastConnectedAt } : {}),
        ...(hasPhone ? { phone: maskPhone(phone) } : {}),
      });
    } catch (error) {
      log.error(UNEXPECTED_ERROR_MESSAGE, error);
      return serverError(event);
    }
  };
}

export const handler = createConnectionStatusHandler(
  new ConnectionService(new DynamoStateRepository()),
);
