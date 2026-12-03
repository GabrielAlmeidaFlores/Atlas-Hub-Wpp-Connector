import type { APIGatewayProxyEvent } from 'aws-lambda';
import {
  ADMIN_MASTER_GROUP,
  AUTH_TYPE_COGNITO,
  AUTH_TYPE_TOKEN,
  CSV_SEPARATOR,
  EMPTY_STRING,
} from '@/shared/core/constants';

const AUTH_TOKEN_INVALID = 'Token inválido ou ausente';
const USER_AUTH_REQUIRED = 'Esta operação exige autenticação de usuário';
const ACCESS_DENIED = 'Acesso negado';

function trimGroup(group: string): string {
  return group.trim();
}

export class AuthError extends Error {
  constructor(message = AUTH_TOKEN_INVALID) {
    super(message);
    this.name = 'AuthError';
  }
}

export class ForbiddenError extends Error {
  constructor(message = ACCESS_DENIED) {
    super(message);
    this.name = 'ForbiddenError';
  }
}

interface AuthorizerContext {
  readonly authType?: string;
  readonly userId?: string;
  readonly email?: string;
  readonly groups?: string;
  readonly permission?: string;
  readonly tokenId?: string;
}

function authorizerContext(event: APIGatewayProxyEvent): AuthorizerContext {
  return event.requestContext.authorizer ?? {};
}

export function getAuthType(event: APIGatewayProxyEvent): 'cognito' | 'token' {
  const context = authorizerContext(event);
  const isToken = context.authType === AUTH_TYPE_TOKEN;
  return isToken ? AUTH_TYPE_TOKEN : AUTH_TYPE_COGNITO;
}

export function requireCognito(event: APIGatewayProxyEvent): void {
  const isToken = getAuthType(event) === AUTH_TYPE_TOKEN;
  if (isToken) {
    throw new ForbiddenError(USER_AUTH_REQUIRED);
  }
}

export function getUserId(event: APIGatewayProxyEvent): string {
  const context = authorizerContext(event);
  const userId = context.userId;
  const hasUserId = userId !== undefined && userId.length > 0;
  const isUserIdMissing = !hasUserId;
  if (isUserIdMissing) {
    throw new AuthError();
  }
  return userId;
}

export function getUserEmail(event: APIGatewayProxyEvent): string {
  const context = authorizerContext(event);
  return context.email ?? EMPTY_STRING;
}

export function getApiKeyId(event: APIGatewayProxyEvent): string {
  const context = authorizerContext(event);
  const tokenId = context.tokenId;
  const hasTokenId = tokenId !== undefined && tokenId.length > 0;
  const isTokenIdMissing = !hasTokenId;
  if (isTokenIdMissing) {
    throw new AuthError();
  }
  return tokenId;
}

export function getUserGroups(event: APIGatewayProxyEvent): readonly string[] {
  const context = authorizerContext(event);
  const groups = context.groups;
  const hasGroups = groups !== undefined && groups.length > 0;
  if (hasGroups) {
    return groups.split(CSV_SEPARATOR).map(trimGroup);
  }
  return [];
}

export function requireAdminMaster(event: APIGatewayProxyEvent): void {
  const isCognito = getAuthType(event) === AUTH_TYPE_COGNITO;
  const groups = getUserGroups(event);
  const isAdmin = groups.includes(ADMIN_MASTER_GROUP);
  const isAllowed = isCognito && isAdmin;
  const isDenied = !isAllowed;
  if (isDenied) {
    throw new ForbiddenError();
  }
}
