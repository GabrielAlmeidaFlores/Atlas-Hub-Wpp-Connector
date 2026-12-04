import type { APIGatewayAuthorizerResult, APIGatewayRequestAuthorizerEvent } from 'aws-lambda';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { DynamoApiKeyRepository } from '@/shared/api-keys/dynamo-repository';
import { ApiKeyService } from '@/shared/api-keys/service';
import type { ApiKeyPermission } from '@/shared/api-keys/types';
import { isLocalAuthEnabled, isValidLocalToken } from '@/shared/auth/local';
import {
  ADMIN_MASTER_GROUP,
  ADMIN_PATH_PREFIX,
  API_KEY_PERMISSION_READ,
  API_KEY_PERMISSION_WRITE,
  API_KEY_TOKEN_PREFIX,
  AUTH_TYPE_COGNITO,
  AUTH_TYPE_TOKEN,
  AUTHORIZATION_HEADER,
  BEARER_PREFIX,
  COGNITO_GROUPS_CLAIM,
  COGNITO_TOKEN_USE,
  CSV_SEPARATOR,
  EMPTY_STRING,
  HTTP_METHOD_GET,
  HTTP_METHOD_HEAD,
  LOCAL_ADMIN_EMAIL,
  LOCAL_ADMIN_USER_ID,
} from '@/shared/core/constants';
import { COGNITO_CLIENT_ID, COGNITO_USER_POOL_ID } from '@/shared/core/env';
import { createLogger } from '@/shared/core/logger';

const AUTHORIZER_NAME = 'apiAuthorizer';
const POLICY_VERSION = '2012-10-17';
const INVOKE_ACTION = 'execute-api:Invoke';
const ALLOW_EFFECT = 'Allow';
const DENY_EFFECT = 'Deny';
const ALL_RESOURCES = '*';
const UNAUTHORIZED_PRINCIPAL = 'unauthorized';
const ARN_SEPARATOR = ':';
const PATH_SEPARATOR = '/';
const ARN_METHOD_INDEX = 2;
const ARN_PATH_INDEX = 3;
const AUTH_FAILED_MESSAGE = 'Authorization failed';
const TOKEN_USAGE_FAILED_MESSAGE = 'Token usage update failed';

const log = createLogger(AUTHORIZER_NAME);
const apiKeyService = new ApiKeyService(new DynamoApiKeyRepository());
const localAuthEnabled = isLocalAuthEnabled();
const hasCognitoConfig = COGNITO_USER_POOL_ID.length > 0 && COGNITO_CLIENT_ID.length > 0;
const shouldConfigureCognito = !localAuthEnabled && hasCognitoConfig;
const verifier = shouldConfigureCognito
  ? CognitoJwtVerifier.create({
      userPoolId: COGNITO_USER_POOL_ID,
      tokenUse: COGNITO_TOKEN_USE,
      clientId: COGNITO_CLIENT_ID,
    })
  : null;

function header(event: APIGatewayRequestAuthorizerEvent, name: string): string {
  const headers = event.headers ?? {};
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    const isMatchingHeader = key.toLowerCase() === target;
    if (isMatchingHeader) {
      return value ?? EMPTY_STRING;
    }
  }
  return EMPTY_STRING;
}

interface OfflineAuthorizerEvent extends Omit<APIGatewayRequestAuthorizerEvent, 'methodArn'> {
  readonly methodArn?: string;
  readonly routeArn?: string;
}

function requestArn(event: APIGatewayRequestAuthorizerEvent): string {
  const offlineEvent = event as OfflineAuthorizerEvent;
  const directArn = offlineEvent.methodArn;
  const isDirectArnMissing = directArn === undefined || directArn.length === 0;
  const fallbackArn = offlineEvent.routeArn ?? ALL_RESOURCES;
  const arn = isDirectArnMissing ? fallbackArn : directArn;
  return arn;
}

function methodAndPath(methodArn: string): {
  readonly method: string;
  readonly path: string;
} {
  const arnSuffix = methodArn.split(ARN_SEPARATOR).pop() ?? EMPTY_STRING;
  const parts = arnSuffix.split(PATH_SEPARATOR);
  const method = parts[ARN_METHOD_INDEX] ?? EMPTY_STRING;
  const path = parts.slice(ARN_PATH_INDEX).join(PATH_SEPARATOR);
  return { method, path };
}

function policy(
  principalId: string,
  effect: 'Allow' | 'Deny',
  methodArn: string,
  context: Readonly<Record<string, string>>,
): APIGatewayAuthorizerResult {
  return {
    principalId,
    policyDocument: {
      Version: POLICY_VERSION,
      Statement: [
        {
          Action: INVOKE_ACTION,
          Effect: effect,
          Resource: methodArn,
        },
      ],
    },
    context,
  };
}

function deny(principalId: string = UNAUTHORIZED_PRINCIPAL): APIGatewayAuthorizerResult {
  return policy(principalId, DENY_EFFECT, ALL_RESOURCES, {});
}

function canRead(permission: ApiKeyPermission): boolean {
  const isRead = permission === API_KEY_PERMISSION_READ;
  const isWrite = permission === API_KEY_PERMISSION_WRITE;
  const canReadPermission = isRead || isWrite;
  return canReadPermission;
}

export function isRequestAllowed(
  permission: ApiKeyPermission,
  method: string,
  path: string,
): boolean {
  const isAdminPath = path.startsWith(ADMIN_PATH_PREFIX);
  if (isAdminPath) {
    return false;
  }
  const isReadMethod = method === HTTP_METHOD_GET || method === HTTP_METHOD_HEAD;
  const isWriteAllowed = permission === API_KEY_PERMISSION_WRITE;
  const isReadAllowed = canRead(permission);
  const isAllowed = isReadMethod ? isReadAllowed : isWriteAllowed;
  return isAllowed;
}

async function authorizeApiKey(
  event: APIGatewayRequestAuthorizerEvent,
  token: string,
): Promise<APIGatewayAuthorizerResult> {
  const record = await apiKeyService.validate(token);
  const isRecordMissing = record === null;
  if (isRecordMissing) {
    return deny();
  }

  const methodArn = requestArn(event);
  const request = methodAndPath(methodArn);
  const isAllowed = isRequestAllowed(record.permission, request.method, request.path);
  const isDenied = !isAllowed;
  if (isDenied) {
    return deny(record.tokenId);
  }

  const handleUsageError = (error: unknown): void => {
    const isError = error instanceof Error;
    log.warn(TOKEN_USAGE_FAILED_MESSAGE, {
      tokenId: record.tokenId,
      error: isError ? error.message : String(error),
    });
  };
  await apiKeyService.markUsed(record).catch(handleUsageError);

  return policy(record.tokenId, ALLOW_EFFECT, methodArn, {
    authType: AUTH_TYPE_TOKEN,
    tokenId: record.tokenId,
    userId: record.ownerId,
    email: record.ownerEmail,
    permission: record.permission,
  });
}

export const handler = async (
  event: APIGatewayRequestAuthorizerEvent,
): Promise<APIGatewayAuthorizerResult> => {
  try {
    const authorization = header(event, AUTHORIZATION_HEADER);
    const normalized = authorization.toLowerCase();
    const hasBearer = normalized.startsWith(BEARER_PREFIX);
    const token = hasBearer ? authorization.slice(BEARER_PREFIX.length).trim() : EMPTY_STRING;
    const isTokenMissing = token.length === 0;
    if (isTokenMissing) {
      return deny();
    }

    const methodArn = requestArn(event);
    const isApiKeyToken = token.startsWith(API_KEY_TOKEN_PREFIX);
    const isLocal = localAuthEnabled;
    if (isLocal) {
      if (isApiKeyToken) {
        return await authorizeApiKey(event, token);
      }
      const isValid = isValidLocalToken(token);
      if (isValid) {
        return policy(LOCAL_ADMIN_USER_ID, ALLOW_EFFECT, methodArn, {
          authType: AUTH_TYPE_COGNITO,
          userId: LOCAL_ADMIN_USER_ID,
          email: LOCAL_ADMIN_EMAIL,
          groups: ADMIN_MASTER_GROUP,
          permission: API_KEY_PERMISSION_WRITE,
        });
      }
      return deny();
    }

    if (isApiKeyToken) {
      return await authorizeApiKey(event, token);
    }

    const payload = await verifier?.verify(token);
    const isPayloadMissing = payload === undefined;
    if (isPayloadMissing) {
      return deny();
    }
    const rawGroups = payload[COGNITO_GROUPS_CLAIM];
    const groups = Array.isArray(rawGroups) ? rawGroups.map(String) : [];
    const isAdmin = groups.includes(ADMIN_MASTER_GROUP);
    const isDenied = !isAdmin;
    if (isDenied) {
      return deny(payload.sub);
    }
    const subject = payload.sub;
    const userId = typeof subject === 'string' ? subject : EMPTY_STRING;
    const emailClaim = payload['email'];
    const email = typeof emailClaim === 'string' ? emailClaim : EMPTY_STRING;
    return policy(userId, ALLOW_EFFECT, methodArn, {
      authType: AUTH_TYPE_COGNITO,
      userId,
      email,
      groups: groups.join(CSV_SEPARATOR),
    });
  } catch (error) {
    const isError = error instanceof Error;
    log.warn(AUTH_FAILED_MESSAGE, {
      error: isError ? error.message : String(error),
    });
    return deny();
  }
};
