import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { AuditService } from '@/shared/audit/service';
import { DynamoAuditRepository } from '@/shared/audit/dynamo-repository';
import type { AuditAction } from '@/shared/audit/types';
import {
  AUDIT_ACTION_ENDPOINT_CREATE,
  AUDIT_ACTION_ENDPOINT_DELETE,
  AUDIT_ACTION_ENDPOINT_ROTATE_TOKEN,
  AUDIT_ACTION_ENDPOINT_TEST,
  AUDIT_ACTION_ENDPOINT_UPDATE,
  AUDIT_ACTION_ENDPOINT_WEBHOOK_TEST,
  EMPTY_STRING,
  ENDPOINT_REQUEST_LIMIT_DEFAULT,
  ENDPOINT_REQUEST_LIMIT_MAX,
  TEXT_PREVIEW_LENGTH,
  WEBHOOK_OUTCOME_SUCCESS,
} from '@/shared/core/constants';
import { maskPhone } from '@/shared/core/privacy';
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
  badGateway,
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
import { DynamoEndpointRepository } from '@/shared/endpoints/dynamo-repository';
import {
  EndpointExistsError,
  EndpointLimitError,
  EndpointNotFoundError,
} from '@/shared/endpoints/errors';
import { EndpointService } from '@/shared/endpoints/service';
import type {
  EndpointRecord,
  EndpointRequestRecord,
  EndpointRequestView,
  EndpointSource,
  EndpointWebhook,
  EndpointWebhookView,
  PublicEndpoint,
} from '@/shared/endpoints/types';
import {
  endpointCreateSchema,
  endpointTestSchema,
  endpointUpdateSchema,
} from '@/shared/endpoints/validation';
import { DynamoJobRepository } from '@/shared/messages/dynamo-job-repository';
import type { JobRepository } from '@/shared/messages/job-repository';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';
import { WebhookQueue } from '@/shared/webhooks/queue';
import { WebhookService } from '@/shared/webhooks/service';

const ADMIN_ENDPOINTS_NAME = 'adminEndpoints';
const ROUTE_LIST = 'GET /admin/endpoints';
const ROUTE_CREATE = 'POST /admin/endpoints';
const ROUTE_GET = 'GET /admin/endpoints/{slug}';
const ROUTE_UPDATE = 'PUT /admin/endpoints/{slug}';
const ROUTE_DELETE = 'DELETE /admin/endpoints/{slug}';
const ROUTE_ROTATE = 'POST /admin/endpoints/{slug}/rotate-token';
const ROUTE_REQUESTS = 'GET /admin/endpoints/{slug}/requests';
const ROUTE_TEST = 'POST /admin/endpoints/{slug}/test';
const ROUTE_WEBHOOK_TEST = 'POST /admin/endpoints/{slug}/webhooks/{webhookId}/test';
const SLUG_FIELD = 'slug';
const WEBHOOK_ID_FIELD = 'webhookId';
const LIMIT_FIELD = 'limit';
const CURSOR_FIELD = 'cursor';
const REQUEST_NOT_FOUND = 'Endpoint não encontrado';
const WEBHOOK_ID_REQUIRED = 'Parâmetro obrigatório';
const WEBHOOK_NOT_FOUND = 'Webhook não encontrado';
const WEBHOOK_TEST_FAILED = 'Falha ao testar webhook';
const INVALID_LIMIT = 'Limit inválido';
const ROUTE_NOT_FOUND = 'Rota não encontrada';
const SLUG_REQUIRED = 'Parâmetro obrigatório';
const UNEXPECTED_ERROR = 'Unexpected error';
const MESSAGE_STATUS_MISSING = 'MISSING';
const AUTH_TOKEN_HASH_FIELD = 'authTokenHash';
const WEBHOOKS_FIELD = 'webhooks';

function routeKey(event: APIGatewayProxyEvent): string {
  return `${event.httpMethod} ${event.resource}`;
}

function isPublicEndpointField([key]: [string, unknown]): boolean {
  const isAuthHash = key === AUTH_TOKEN_HASH_FIELD;
  const isWebhooks = key === WEBHOOKS_FIELD;
  const isPublic = !isAuthHash && !isWebhooks;
  return isPublic;
}

function toPublicWebhook(webhook: EndpointWebhook): EndpointWebhookView {
  const hasSecret = webhook.secret.length > 0;
  return {
    webhookId: webhook.webhookId,
    url: webhook.url,
    enabled: webhook.enabled,
    events: webhook.events,
    includeText: webhook.includeText,
    includeRecipient: webhook.includeRecipient,
    hasSecret,
  };
}

function findWebhook(
  webhooks: readonly EndpointWebhook[] | undefined,
  webhookId: string,
): EndpointWebhook | undefined {
  const hasWebhooks = webhooks !== undefined;
  const hasNoWebhooks = !hasWebhooks;
  if (hasNoWebhooks) return undefined;
  const hasSameId = (webhook: EndpointWebhook): boolean => {
    const isSame = webhook.webhookId === webhookId;
    return isSame;
  };
  return webhooks.find(hasSameId);
}

function publicEndpoint(endpoint: EndpointRecord): PublicEndpoint {
  const fields = Object.fromEntries(Object.entries(endpoint).filter(isPublicEndpointField)) as Omit<
    PublicEndpoint,
    'webhooks'
  >;
  const webhooks = endpoint.webhooks;
  const hasWebhooks = webhooks !== undefined;
  return {
    ...fields,
    ...(hasWebhooks ? { webhooks: webhooks.map(toPublicWebhook) } : {}),
  };
}

function slugFromEvent(event: APIGatewayProxyEvent): string {
  const slug = event.pathParameters?.[SLUG_FIELD];
  const isMissing = slug === undefined || slug.length === 0;
  if (isMissing) throw new ValidationError([{ field: SLUG_FIELD, message: SLUG_REQUIRED }]);
  return slug;
}

function limitFromEvent(event: APIGatewayProxyEvent): number {
  const raw = event.queryStringParameters?.[LIMIT_FIELD];
  const parsed = raw === undefined ? ENDPOINT_REQUEST_LIMIT_DEFAULT : Number(raw);
  const isValid = Number.isInteger(parsed) && parsed >= 1 && parsed <= ENDPOINT_REQUEST_LIMIT_MAX;
  const isInvalid = !isValid;
  if (isInvalid) throw new ValidationError([{ field: LIMIT_FIELD, message: INVALID_LIMIT }]);
  return parsed;
}

function sourceForTest(
  endpoint: EndpointRecord,
  payload: Record<string, unknown>,
  now: number,
): EndpointSource {
  return {
    body: payload,
    headers: {},
    query: {},
    endpoint,
    env: endpoint.envs ?? {},
    now: new Date(now).toISOString(),
  };
}

function requestView(
  record: EndpointRequestRecord,
  job: Awaited<ReturnType<JobRepository['findById']>>,
): EndpointRequestView {
  const jobStatus = job?.status ?? MESSAGE_STATUS_MISSING;
  const providerMessageId = job?.providerMessageId;
  const messageError = job?.errorMessage;
  const hasProviderMessageId = providerMessageId !== undefined;
  const hasMessageError = messageError !== undefined;
  const text = record.text ?? job?.text ?? EMPTY_STRING;
  const hasText = text.length > 0;
  const textPreview = text.slice(0, TEXT_PREVIEW_LENGTH);
  const textLength = text.length;
  const to = job?.to;
  const hasTo = to !== undefined;
  const variantId = job?.variantId;
  const hasVariantId = variantId !== undefined;
  const strategy = job?.strategy;
  const hasStrategy = strategy !== undefined;
  const attempts = job?.attempts;
  const hasAttempts = attempts !== undefined;
  const createdAt = job?.createdAt;
  const hasCreatedAt = createdAt !== undefined;
  const updatedAt = job?.updatedAt;
  const hasUpdatedAt = updatedAt !== undefined;
  return {
    ...record,
    messageStatus: jobStatus,
    ...(hasText ? { text } : {}),
    textPreview,
    textLength,
    ...(hasTo ? { to: maskPhone(to) } : {}),
    ...(hasVariantId ? { variantId } : {}),
    ...(hasStrategy ? { strategy } : {}),
    ...(hasAttempts ? { attempts } : {}),
    ...(hasCreatedAt ? { messageCreatedAt: createdAt } : {}),
    ...(hasUpdatedAt ? { messageUpdatedAt: updatedAt } : {}),
    ...(hasProviderMessageId ? { providerMessageId } : {}),
    ...(hasMessageError ? { messageError } : {}),
  };
}

export interface AdminEndpointsDependencies {
  readonly endpoints: EndpointService;
  readonly jobs: JobRepository;
  readonly audit: AuditService;
  readonly webhooks: WebhookService;
}

export function createAdminEndpointsHandler(
  dependencies: AdminEndpointsDependencies,
): (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult> {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const log = createLogger(ADMIN_ENDPOINTS_NAME);
    try {
      requireCognito(event);
      requireAdminMaster(event);
      const actor = { userId: getUserId(event), email: getUserEmail(event) };
      const audit = async (action: AuditAction, targetId: string): Promise<void> => {
        await dependencies.audit.record({
          action,
          actorId: actor.userId,
          actorEmail: actor.email,
          targetId,
        });
      };

      switch (routeKey(event)) {
        case ROUTE_LIST: {
          const endpoints = await dependencies.endpoints.list();
          return ok(event, { items: endpoints.map(publicEndpoint) });
        }
        case ROUTE_CREATE: {
          const body = parseJsonBody(event.body, endpointCreateSchema);
          const result = await dependencies.endpoints.create(body, actor);
          await audit(AUDIT_ACTION_ENDPOINT_CREATE, result.endpoint.slug);
          return created(event, { endpoint: publicEndpoint(result.endpoint), token: result.token });
        }
        case ROUTE_GET: {
          const endpoint = await dependencies.endpoints.getBySlug(slugFromEvent(event));
          return ok(event, { endpoint: publicEndpoint(endpoint) });
        }
        case ROUTE_UPDATE: {
          const slug = slugFromEvent(event);
          const body = parseJsonBody(event.body, endpointUpdateSchema);
          const endpoint = await dependencies.endpoints.update(slug, body);
          await audit(AUDIT_ACTION_ENDPOINT_UPDATE, slug);
          return ok(event, { endpoint: publicEndpoint(endpoint) });
        }
        case ROUTE_DELETE: {
          const slug = slugFromEvent(event);
          await dependencies.endpoints.delete(slug);
          await audit(AUDIT_ACTION_ENDPOINT_DELETE, slug);
          return ok(event, { ok: true });
        }
        case ROUTE_ROTATE: {
          const slug = slugFromEvent(event);
          const result = await dependencies.endpoints.rotateToken(slug);
          await audit(AUDIT_ACTION_ENDPOINT_ROTATE_TOKEN, slug);
          return ok(event, result);
        }
        case ROUTE_REQUESTS: {
          const slug = slugFromEvent(event);
          const result = await dependencies.endpoints.listRequests(
            slug,
            limitFromEvent(event),
            event.queryStringParameters?.[CURSOR_FIELD],
          );
          const messageIds: string[] = [];
          for (const item of result.page.items) {
            const messageId = item.messageId;
            const hasMessageId = messageId !== undefined;
            if (hasMessageId) messageIds.push(messageId);
          }
          const jobs = await dependencies.jobs.findMany(messageIds);
          const jobsById = new Map<string, Awaited<ReturnType<JobRepository['findById']>>>();
          for (const job of jobs) {
            jobsById.set(job.messageId, job);
          }
          const items: EndpointRequestView[] = [];
          for (const item of result.page.items) {
            const messageId = item.messageId;
            const job = messageId === undefined ? null : (jobsById.get(messageId) ?? null);
            items.push(requestView(item, job));
          }
          const nextCursor = result.page.nextCursor;
          const hasNextCursor = nextCursor !== undefined;
          return ok(event, { items, ...(hasNextCursor ? { nextCursor } : {}) });
        }
        case ROUTE_WEBHOOK_TEST: {
          const slug = slugFromEvent(event);
          const webhookId = event.pathParameters?.[WEBHOOK_ID_FIELD];
          const isWebhookIdMissing = webhookId === undefined || webhookId.length === 0;
          if (isWebhookIdMissing) {
            throw new ValidationError([{ field: WEBHOOK_ID_FIELD, message: WEBHOOK_ID_REQUIRED }]);
          }
          const endpoint = await dependencies.endpoints.getBySlug(slug);
          const webhook = findWebhook(endpoint.webhooks, webhookId);
          const isWebhookMissing = webhook === undefined;
          if (isWebhookMissing) return notFound(event, WEBHOOK_NOT_FOUND);
          const result = await dependencies.webhooks.test(endpoint, webhook);
          await audit(AUDIT_ACTION_ENDPOINT_WEBHOOK_TEST, slug);
          const isSuccess = result.outcome === WEBHOOK_OUTCOME_SUCCESS;
          if (isSuccess) return ok(event, { ok: true, httpStatus: result.httpStatus });
          return badGateway(event, { ok: false, error: WEBHOOK_TEST_FAILED });
        }
        case ROUTE_TEST: {
          const slug = slugFromEvent(event);
          const endpoint = await dependencies.endpoints.getBySlug(slug);
          const body = parseJsonBody(event.body, endpointTestSchema);
          const now = body.now === undefined ? Date.now() : Date.parse(body.now);
          const result = await dependencies.endpoints.map(
            endpoint,
            sourceForTest(endpoint, body.payload, now),
            { preview: true },
          );
          await audit(AUDIT_ACTION_ENDPOINT_TEST, slug);
          return ok(event, result);
        }
        default:
          return notFound(event, ROUTE_NOT_FOUND);
      }
    } catch (error) {
      const isAuthError = error instanceof AuthError;
      if (isAuthError) return unauthorized(event);
      const isForbidden = error instanceof ForbiddenError;
      if (isForbidden) return forbidden(event, error.message);
      const isValidation = error instanceof ValidationError;
      if (isValidation) return badRequest(event, error.message, error.fields);
      const isNotFoundError = error instanceof EndpointNotFoundError;
      if (isNotFoundError) return notFound(event, REQUEST_NOT_FOUND);
      const isExists = error instanceof EndpointExistsError;
      if (isExists) return conflict(event, error.message);
      const isLimit = error instanceof EndpointLimitError;
      if (isLimit) return conflict(event, error.message);
      log.error(UNEXPECTED_ERROR, error);
      return serverError(event);
    }
  };
}

const adminStateRepository = new DynamoStateRepository();
const endpointService = new EndpointService(new DynamoEndpointRepository(), adminStateRepository);

export const handler = createAdminEndpointsHandler({
  endpoints: endpointService,
  jobs: new DynamoJobRepository(),
  audit: new AuditService(new DynamoAuditRepository()),
  webhooks: new WebhookService(
    endpointService,
    WebhookQueue.create(),
    Date.now,
    adminStateRepository,
  ),
});
