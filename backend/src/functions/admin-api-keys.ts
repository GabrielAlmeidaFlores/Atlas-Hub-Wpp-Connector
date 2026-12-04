import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { ApiKeyLimitError, ApiKeyNotFoundError } from '@/shared/api-keys/errors';
import { DynamoApiKeyRepository } from '@/shared/api-keys/dynamo-repository';
import { ApiKeyService } from '@/shared/api-keys/service';
import { apiKeyCreateSchema } from '@/shared/api-keys/validation';
import { createLogger } from '@/shared/core/logger';
import {
  AuthError,
  ForbiddenError,
  getUserId,
  getUserEmail,
  requireAdminMaster,
  requireCognito,
} from '@/shared/http/auth';
import {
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

const ADMIN_API_KEYS_NAME = 'adminApiKeys';
const ROUTE_GET = 'GET /admin/api-keys';
const ROUTE_POST = 'POST /admin/api-keys';
const ROUTE_DELETE = 'DELETE /admin/api-keys/{keyId}';
const KEY_ID_FIELD = 'keyId';
const KEY_ID_REQUIRED = 'Parâmetro obrigatório';
const ROUTE_NOT_FOUND = 'Rota não encontrada';
const API_KEY_CREATED_MESSAGE = 'API key criada';
const API_KEY_REVOKED_MESSAGE = 'API key revogada';
const UNEXPECTED_ERROR_MESSAGE = 'Unexpected error';

const log = createLogger(ADMIN_API_KEYS_NAME);
const service = new ApiKeyService(new DynamoApiKeyRepository());

function routeKey(event: APIGatewayProxyEvent): string {
  return `${event.httpMethod} ${event.resource}`;
}

export function createAdminApiKeysHandler(
  apiKeyService: ApiKeyService,
): (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult> {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      requireCognito(event);
      requireAdminMaster(event);
      const actor = { userId: getUserId(event), email: getUserEmail(event) };

      switch (routeKey(event)) {
        case ROUTE_GET: {
          const items = await apiKeyService.list(actor.userId);
          return ok(event, { items });
        }
        case ROUTE_POST: {
          const body = parseJsonBody(event.body, apiKeyCreateSchema);
          const createdKey = await apiKeyService.create(actor, body);
          log.info(API_KEY_CREATED_MESSAGE, { tokenId: createdKey.tokenId });
          return created(event, createdKey);
        }
        case ROUTE_DELETE: {
          const keyId = event.pathParameters?.[KEY_ID_FIELD];
          const isKeyIdMissing = keyId === undefined || keyId.length === 0;
          if (isKeyIdMissing) {
            throw new ValidationError([{ field: KEY_ID_FIELD, message: KEY_ID_REQUIRED }]);
          }
          const revoked = await apiKeyService.revoke(actor.userId, keyId);
          log.info(API_KEY_REVOKED_MESSAGE, { tokenId: revoked.tokenId });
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
      const isNotFoundError = error instanceof ApiKeyNotFoundError;
      if (isNotFoundError) {
        return notFound(event, error.message);
      }
      const isLimitError = error instanceof ApiKeyLimitError;
      if (isLimitError) {
        return conflict(event, error.message);
      }
      log.error(UNEXPECTED_ERROR_MESSAGE, error);
      return serverError(event);
    }
  };
}

export const handler = createAdminApiKeysHandler(service);
