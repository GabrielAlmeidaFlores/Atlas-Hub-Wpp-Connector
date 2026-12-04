import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import {
  CONNECTION_STATUS_CONNECTED,
  CONNECTION_STATUS_PAIRED,
  CONNECTION_STATUS_PAIRING,
  EMPTY_STRING,
  HTTP_OK,
} from '@/shared/core/constants';
import { createLogger } from '@/shared/core/logger';
import { ConnectionService } from '@/shared/connection/connection-service';
import { createPairingTrigger, type PairingTrigger } from '@/shared/connection/pairing-trigger';
import { isValidQrToken } from '@/shared/qr/access';
import { qrContentType, renderQrPage, renderQrSvg } from '@/shared/qr/render';
import { notFound, serverError } from '@/shared/http/response';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';

const CONNECTION_QR_NAME = 'connectionQr';
const QR_TOKEN_FIELD = 'token';
const ROUTE_NOT_FOUND = 'Not found';
const UNEXPECTED_ERROR_MESSAGE = 'Unexpected error';
const CACHE_CONTROL_HEADER = 'Cache-Control';
const NO_STORE = 'no-store';
const TITLE = 'Atlas Hub WhatsApp';
const BODY_CONNECTED = '<p>WhatsApp conectado.</p>';
const BODY_GENERATING = '<p>Gerando QR Code. Aguarde...</p>';

const log = createLogger(CONNECTION_QR_NAME);

function tokenFromEvent(event: APIGatewayProxyEvent): string {
  return event.queryStringParameters?.[QR_TOKEN_FIELD] ?? EMPTY_STRING;
}

function htmlResult(body: string): APIGatewayProxyResult {
  return {
    statusCode: HTTP_OK,
    headers: {
      'Content-Type': qrContentType(),
      [CACHE_CONTROL_HEADER]: NO_STORE,
    },
    body,
  };
}

export interface ConnectionQrDependencies {
  readonly connections: ConnectionService;
  readonly pairing: PairingTrigger;
}

export function createConnectionQrHandler(
  dependencies: ConnectionQrDependencies,
): (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult> {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      const token = tokenFromEvent(event);
      const isValid = await isValidQrToken(token);
      const isInvalid = !isValid;
      if (isInvalid) {
        return notFound(event, ROUTE_NOT_FOUND);
      }

      const status = await dependencies.connections.getStatus();
      const isConnected =
        status.status === CONNECTION_STATUS_PAIRED || status.status === CONNECTION_STATUS_CONNECTED;
      if (isConnected) {
        return htmlResult(renderQrPage(TITLE, BODY_CONNECTED, false));
      }

      const isPairing = status.status === CONNECTION_STATUS_PAIRING;
      if (isPairing) {
        const pairingQr = await dependencies.connections.getQr();
        const isPairingQrMissing = pairingQr === null;
        if (isPairingQrMissing) {
          return htmlResult(renderQrPage(TITLE, BODY_GENERATING, true));
        }
        const svg = await renderQrSvg(pairingQr.qr);
        return htmlResult(renderQrPage(TITLE, svg, true));
      }

      await dependencies.connections.markPairing();
      await dependencies.pairing.trigger();
      return htmlResult(renderQrPage(TITLE, BODY_GENERATING, true));
    } catch (error) {
      log.error(UNEXPECTED_ERROR_MESSAGE, error);
      return serverError(event);
    }
  };
}

export const handler = createConnectionQrHandler({
  connections: new ConnectionService(new DynamoStateRepository()),
  pairing: createPairingTrigger(),
});
