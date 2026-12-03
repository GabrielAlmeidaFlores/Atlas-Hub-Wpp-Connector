import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { AuditService } from '@/shared/audit/service';
import type { AuditAction } from '@/shared/audit/types';
import { DynamoAuditRepository } from '@/shared/audit/dynamo-repository';
import {
  AUDIT_ACTION_CONNECTION_DELETE,
  AUDIT_ACTION_CONNECTION_LINK_CREATE,
  AUDIT_ACTION_CONNECTION_LINK_REVOKE,
  AUDIT_ACTION_CONNECTION_PAIR,
  CONNECT_LINK_ALREADY_PAIRED_MESSAGE,
  CONNECT_LINK_ID_PATTERN,
  CONNECTION_STATUS_CONNECTED,
  CONNECTION_STATUS_PAIRING,
  CONNECTION_STATUS_PAIRED,
  CONNECTION_STATUS_UNPAIRED,
} from '@/shared/core/constants';
import { createLogger } from '@/shared/core/logger';
import { maskPhone } from '@/shared/core/privacy';
import { ConnectionService } from '@/shared/connection/connection-service';
import { ConnectLinkNotFoundError } from '@/shared/connection/link-errors';
import { ConnectLinkService } from '@/shared/connection/link-service';
import { connectLinkCreateSchema } from '@/shared/connection/link-validation';
import { createPairingTrigger, type PairingTrigger } from '@/shared/connection/pairing-trigger';
import {
  AuthError,
  ForbiddenError,
  getUserId,
  getUserEmail,
  requireAdminMaster,
  requireCognito,
} from '@/shared/http/auth';
import {
  accepted,
  badRequest,
  conflict,
  created,
  forbidden,
  notFound,
  ok,
  serverError,
  unauthorized,
} from '@/shared/http/response';
import { parseJsonBody, ValidationError } from '@/shared/http/validators';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';

const ADMIN_CONNECTION_NAME = 'adminConnection';
const ROUTE_STATUS = 'GET /admin/connection';
const ROUTE_PAIR = 'POST /admin/connection/pair';
const ROUTE_DELETE = 'DELETE /admin/connection';
const ROUTE_LINK_CREATE = 'POST /admin/connection/links';
const ROUTE_LINK_LIST = 'GET /admin/connection/links';
const ROUTE_LINK_DELETE = 'DELETE /admin/connection/links/{linkId}';
const ROUTE_NOT_FOUND = 'Rota não encontrada';
const CONNECTION_TARGET = 'connection';
const LINK_ID_FIELD = 'linkId';
const LINK_ID_REQUIRED = 'Parâmetro obrigatório';
const INVALID_LINK_ID_MESSAGE = 'Link inválido';
const UNEXPECTED_ERROR_MESSAGE = 'Unexpected error';

const log = createLogger(ADMIN_CONNECTION_NAME);

export interface AdminConnectionDependencies {
  readonly connections: ConnectionService;
  readonly pairing: PairingTrigger;
  readonly audit: AuditService;
  readonly links: ConnectLinkService;
}

function routeKey(event: APIGatewayProxyEvent): string {
  return `${event.httpMethod} ${event.resource}`;
}

export function createAdminConnectionHandler(
  dependencies: AdminConnectionDependencies,
): (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult> {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      requireCognito(event);
      requireAdminMaster(event);
      const actor = { userId: getUserId(event), email: getUserEmail(event) };
      const recordAudit = async (action: AuditAction, targetId: string): Promise<void> => {
        await dependencies.audit.record({
          action,
          actorId: actor.userId,
          actorEmail: actor.email,
          targetId,
        });
      };

      switch (routeKey(event)) {
        case ROUTE_STATUS: {
          const status = await dependencies.connections.getStatus();
          const phone = status.phone;
          const hasPhone = phone !== undefined;
          const lastConnectedAt = status.lastConnectedAt;
          const hasLastConnectedAt = lastConnectedAt !== undefined;
          return ok(event, {
            status: status.status,
            ...(hasLastConnectedAt ? { lastConnectedAt } : {}),
            ...(hasPhone ? { phone: maskPhone(phone) } : {}),
          });
        }
        case ROUTE_PAIR: {
          await dependencies.connections.markPairing();
          await dependencies.pairing.trigger();
          await recordAudit(AUDIT_ACTION_CONNECTION_PAIR, CONNECTION_TARGET);
          return accepted(event, { status: CONNECTION_STATUS_PAIRING });
        }
        case ROUTE_DELETE: {
          await dependencies.connections.clearPairing();
          await recordAudit(AUDIT_ACTION_CONNECTION_DELETE, CONNECTION_TARGET);
          return ok(event, { status: CONNECTION_STATUS_UNPAIRED });
        }
        case ROUTE_LINK_CREATE: {
          const body = parseJsonBody(event.body, connectLinkCreateSchema);
          const status = await dependencies.connections.getStatus();
          const isPaired = status.status === CONNECTION_STATUS_PAIRED;
          const isConnected = status.status === CONNECTION_STATUS_CONNECTED;
          const isActive = isPaired || isConnected;
          if (isActive) {
            return conflict(event, CONNECT_LINK_ALREADY_PAIRED_MESSAGE);
          }
          const createdLink = await dependencies.links.create({
            expiresInHours: body.expiresInHours,
            actor,
          });
          await recordAudit(AUDIT_ACTION_CONNECTION_LINK_CREATE, createdLink.linkId);
          return created(event, createdLink);
        }
        case ROUTE_LINK_LIST: {
          const status = await dependencies.connections.getStatus();
          const items = await dependencies.links.list({ now: Date.now(), connection: status });
          return ok(event, { items });
        }
        case ROUTE_LINK_DELETE: {
          const linkId = event.pathParameters?.[LINK_ID_FIELD];
          const isLinkIdMissing = linkId === undefined || linkId.length === 0;
          if (isLinkIdMissing) {
            throw new ValidationError([{ field: LINK_ID_FIELD, message: LINK_ID_REQUIRED }]);
          }
          const validLinkId = linkId;
          const isValidLinkId = CONNECT_LINK_ID_PATTERN.test(validLinkId);
          const isInvalidLinkId = !isValidLinkId;
          if (isInvalidLinkId) {
            throw new ValidationError([{ field: LINK_ID_FIELD, message: INVALID_LINK_ID_MESSAGE }]);
          }
          await dependencies.links.revoke(validLinkId);
          await recordAudit(AUDIT_ACTION_CONNECTION_LINK_REVOKE, validLinkId);
          return ok(event, { ok: true });
        }
        default:
          return notFound(event, ROUTE_NOT_FOUND);
      }
    } catch (error) {
      const isAuthError = error instanceof AuthError;
      if (isAuthError) {
        return unauthorized(event);
      }
      const isForbiddenError = error instanceof ForbiddenError;
      if (isForbiddenError) {
        return forbidden(event, error.message);
      }
      const isValidationError = error instanceof ValidationError;
      if (isValidationError) {
        return badRequest(event, error.message, error.fields);
      }
      const isLinkNotFoundError = error instanceof ConnectLinkNotFoundError;
      if (isLinkNotFoundError) {
        return notFound(event, error.message);
      }
      log.error(UNEXPECTED_ERROR_MESSAGE, error);
      return serverError(event);
    }
  };
}

export const handler = createAdminConnectionHandler({
  connections: new ConnectionService(new DynamoStateRepository()),
  pairing: createPairingTrigger(),
  audit: new AuditService(new DynamoAuditRepository()),
  links: new ConnectLinkService(new DynamoStateRepository()),
});
