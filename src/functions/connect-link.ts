import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import {
  CONNECT_LINK_RATE_LIMIT_MESSAGE,
  CONNECT_LINK_RATE_LIMIT_PER_MINUTE,
  CONNECT_LINK_START_RATE_LIMIT_PER_MINUTE,
  CONNECT_LINK_RATE_LIMIT_UNKNOWN_KEY,
  CONNECTION_STATUS_CONNECTED,
  CONNECTION_STATUS_PAIRED,
  CONNECTION_STATUS_PAIRING,
  EMPTY_STRING,
  HTTP_GONE,
  HTTP_OK,
  HTTP_SERVICE_UNAVAILABLE,
} from '@/shared/core/constants';
import { createLogger } from '@/shared/core/logger';
import { ConnectionService } from '@/shared/connection/connection-service';
import { ConnectLinkRateLimitError } from '@/shared/connection/link-errors';
import {
  connectLinkHeaders,
  renderConnectedPage,
  renderErrorPage,
  renderGonePage,
  renderPairingPage,
  renderStartPage,
  renderWaitingPage,
} from '@/shared/connection/link-page';
import { ConnectLinkService } from '@/shared/connection/link-service';
import type { ConnectionSnapshot } from '@/shared/connection/types';
import type { ResolvedConnectLink } from '@/shared/connection/link-types';
import { createPairingTrigger } from '@/shared/connection/pairing-trigger';
import type { PairingTrigger } from '@/shared/connection/pairing-trigger';
import { getCorsHeaders, notFound, serverError, tooManyRequests } from '@/shared/http/response';
import { renderQrSvg } from '@/shared/qr/render';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';

const CONNECT_LINK_NAME = 'connectLink';
const GET_ROUTE = 'GET /connect/{token}';
const START_ROUTE = 'POST /connect/{token}/start';
const TOKEN_FIELD = 'token';
const ROUTE_NOT_FOUND = 'Rota não encontrada';
const UNEXPECTED_ERROR_MESSAGE = 'Unexpected error';
const PAIRING_FAILED_MESSAGE = 'Falha ao iniciar pareamento';
const PAIRING_FAILED_REASON = 'Não foi possível iniciar o pareamento. Tente novamente.';
const GONE_INVALID = 'Link inválido, expirado ou já utilizado.';
const GONE_EXPIRED = 'Este link expirou.';
const GONE_REVOKED = 'Este link foi revogado.';
const GONE_USED = 'Este link já foi utilizado.';
const KIND_VALID = 'VALID';
const KIND_INVALID = 'INVALID';
const KIND_EXPIRED = 'EXPIRED';
const KIND_REVOKED = 'REVOKED';
const KIND_USED = 'USED';
const KIND_CONNECTED = 'CONNECTED';
const GONE_REASONS: Readonly<Record<string, string>> = {
  [KIND_INVALID]: GONE_INVALID,
  [KIND_EXPIRED]: GONE_EXPIRED,
  [KIND_REVOKED]: GONE_REVOKED,
  [KIND_USED]: GONE_USED,
};
const DEFAULT_GONE_REASON = GONE_INVALID;

const log = createLogger(CONNECT_LINK_NAME);

export interface ConnectLinkDependencies {
  readonly links: ConnectLinkService;
  readonly connections: ConnectionService;
  readonly pairing: PairingTrigger;
}

function routeKey(event: APIGatewayProxyEvent): string {
  return `${event.httpMethod} ${event.resource}`;
}

function tokenFromEvent(event: APIGatewayProxyEvent): string {
  const token = event.pathParameters?.[TOKEN_FIELD];
  return token ?? EMPTY_STRING;
}

function sourceIpFromEvent(event: APIGatewayProxyEvent): string {
  const sourceIp = event.requestContext.identity.sourceIp;
  const isSourceIpMissing = sourceIp.length === 0;
  return isSourceIpMissing ? CONNECT_LINK_RATE_LIMIT_UNKNOWN_KEY : sourceIp;
}

function errorMessage(error: unknown): string {
  const isError = error instanceof Error;
  return isError ? error.message : String(error);
}

function htmlResult(
  event: APIGatewayProxyEvent,
  statusCode: number,
  html: string,
): APIGatewayProxyResult {
  return {
    statusCode,
    headers: { ...connectLinkHeaders(), ...getCorsHeaders(event) },
    body: html,
    isBase64Encoded: false,
  };
}

function goneReason(kind: string): string {
  return GONE_REASONS[kind] ?? DEFAULT_GONE_REASON;
}

async function handleGet(
  event: APIGatewayProxyEvent,
  status: ConnectionSnapshot,
  resolved: ResolvedConnectLink,
  dependencies: ConnectLinkDependencies,
): Promise<APIGatewayProxyResult> {
  const isConnected = resolved.kind === KIND_CONNECTED;
  if (isConnected) {
    return htmlResult(event, HTTP_OK, renderConnectedPage());
  }
  const isValid = resolved.kind === KIND_VALID;
  const isInvalid = !isValid;
  if (isInvalid) {
    return htmlResult(event, HTTP_GONE, renderGonePage(goneReason(resolved.kind)));
  }
  const isPairing = status.status === CONNECTION_STATUS_PAIRING;
  const isNotPairing = !isPairing;
  if (isNotPairing) {
    return htmlResult(event, HTTP_OK, renderStartPage());
  }
  const qr = await dependencies.connections.getQr();
  const isQrMissing = qr === null;
  if (isQrMissing) {
    return htmlResult(event, HTTP_OK, renderWaitingPage());
  }
  const svg = await renderQrSvg(qr.qr);
  return htmlResult(event, HTTP_OK, renderPairingPage(svg));
}

async function handleStart(
  event: APIGatewayProxyEvent,
  status: ConnectionSnapshot,
  resolved: ResolvedConnectLink,
  dependencies: ConnectLinkDependencies,
): Promise<APIGatewayProxyResult> {
  const isConnected = resolved.kind === KIND_CONNECTED;
  if (isConnected) {
    return htmlResult(event, HTTP_OK, renderConnectedPage());
  }
  const isValid = resolved.kind === KIND_VALID;
  const isInvalid = !isValid;
  if (isInvalid) {
    return htmlResult(event, HTTP_GONE, renderGonePage(goneReason(resolved.kind)));
  }
  const isPairing = status.status === CONNECTION_STATUS_PAIRING;
  if (isPairing) {
    return htmlResult(event, HTTP_OK, renderWaitingPage());
  }
  const isPaired = status.status === CONNECTION_STATUS_PAIRED;
  const isConnectionConnected = status.status === CONNECTION_STATUS_CONNECTED;
  const isActive = isPaired || isConnectionConnected;
  try {
    if (isActive) {
      await dependencies.connections.clearPairing();
    }
    await dependencies.connections.markPairing();
    await dependencies.pairing.trigger();
    return htmlResult(event, HTTP_OK, renderWaitingPage());
  } catch (error) {
    await dependencies.connections.clearPairing();
    log.warn(PAIRING_FAILED_MESSAGE, { error: errorMessage(error) });
    return htmlResult(event, HTTP_SERVICE_UNAVAILABLE, renderErrorPage(PAIRING_FAILED_REASON));
  }
}

export function createConnectLinkHandler(
  dependencies: ConnectLinkDependencies,
): (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult> {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      const route = routeKey(event);
      const isGet = route === GET_ROUTE;
      const isStart = route === START_ROUTE;
      const isKnownRoute = isGet || isStart;
      const isUnknownRoute = !isKnownRoute;
      if (isUnknownRoute) {
        return notFound(event, ROUTE_NOT_FOUND);
      }
      const token = tokenFromEvent(event);
      const rateKey = sourceIpFromEvent(event);
      const limit = isGet
        ? CONNECT_LINK_RATE_LIMIT_PER_MINUTE
        : CONNECT_LINK_START_RATE_LIMIT_PER_MINUTE;
      await dependencies.links.consumeRateLimit(rateKey, limit);
      const status = await dependencies.connections.getStatus();
      const resolved = await dependencies.links.resolve(token, status);
      if (isGet) {
        return await handleGet(event, status, resolved, dependencies);
      }
      return await handleStart(event, status, resolved, dependencies);
    } catch (error) {
      const isRateLimitError = error instanceof ConnectLinkRateLimitError;
      if (isRateLimitError) {
        return tooManyRequests(event, CONNECT_LINK_RATE_LIMIT_MESSAGE);
      }
      log.error(UNEXPECTED_ERROR_MESSAGE, error);
      return serverError(event);
    }
  };
}

export const handler = createConnectLinkHandler({
  links: new ConnectLinkService(new DynamoStateRepository()),
  connections: new ConnectionService(new DynamoStateRepository()),
  pairing: createPairingTrigger(),
});
