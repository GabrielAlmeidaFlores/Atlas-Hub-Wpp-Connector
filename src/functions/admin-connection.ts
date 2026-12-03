import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { AuditService } from '@/shared/audit/service';
import type { AuditAction } from '@/shared/audit/types';
import { DynamoAuditRepository } from '@/shared/audit/dynamo-repository';
import {
  AUDIT_ACTION_CONNECTION_DELETE,
  AUDIT_ACTION_CONNECTION_PAIR,
  CONNECTION_STATUS_PAIRING,
  CONNECTION_STATUS_UNPAIRED,
} from '@/shared/core/constants';
import { createLogger } from '@/shared/core/logger';
import { maskPhone } from '@/shared/core/privacy';
import { ConnectionService } from '@/shared/connection/connection-service';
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
  forbidden,
  notFound,
  ok,
  serverError,
  unauthorized,
} from '@/shared/http/response';
import { ValidationError } from '@/shared/http/validators';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';

const ADMIN_CONNECTION_NAME = 'adminConnection';
const ROUTE_STATUS = 'GET /admin/connection';
const ROUTE_PAIR = 'POST /admin/connection/pair';
const ROUTE_DELETE = 'DELETE /admin/connection';
const ROUTE_NOT_FOUND = 'Rota não encontrada';
const CONNECTION_TARGET = 'connection';
const UNEXPECTED_ERROR_MESSAGE = 'Unexpected error';

const log = createLogger(ADMIN_CONNECTION_NAME);

export interface AdminConnectionDependencies {
  readonly connections: ConnectionService;
  readonly pairing: PairingTrigger;
  readonly audit: AuditService;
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
      const recordAudit = async (action: AuditAction): Promise<void> => {
        await dependencies.audit.record({
          action,
          actorId: actor.userId,
          actorEmail: actor.email,
          targetId: CONNECTION_TARGET,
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
          await recordAudit(AUDIT_ACTION_CONNECTION_PAIR);
          return accepted(event, { status: CONNECTION_STATUS_PAIRING });
        }
        case ROUTE_DELETE: {
          await dependencies.connections.clearPairing();
          await recordAudit(AUDIT_ACTION_CONNECTION_DELETE);
          return ok(event, { status: CONNECTION_STATUS_UNPAIRED });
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
      log.error(UNEXPECTED_ERROR_MESSAGE, error);
      return serverError(event);
    }
  };
}

export const handler = createAdminConnectionHandler({
  connections: new ConnectionService(new DynamoStateRepository()),
  pairing: createPairingTrigger(),
  audit: new AuditService(new DynamoAuditRepository()),
});
