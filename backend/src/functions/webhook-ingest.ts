import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { createHash } from 'node:crypto';
import { ulid } from 'ulid';
import {
  BASE64_ENCODING,
  EMPTY_STRING,
  ENDPOINT_BEARER_PREFIX,
  ENDPOINT_BODY_MAX_BYTES,
  ENDPOINT_IDEMPOTENCY_API_KEY_PREFIX,
  ENDPOINT_IDEMPOTENCY_HEADER,
  ENDPOINT_REQUEST_STATUS_DUPLICATE,
  ENDPOINT_REQUEST_STATUS_ERROR,
  ENDPOINT_REQUEST_STATUS_IGNORED,
  ENDPOINT_REQUEST_STATUS_QUEUED,
  ENDPOINT_REQUEST_STATUS_REJECTED,
  ENDPOINT_REQUEST_TTL_SECONDS,
  ENDPOINT_TOKEN_HEADER,
  ENDPOINT_WEBHOOK_HEADER_INTERNAL_EVENT,
  HASH_ALGORITHM,
  HEX_ENCODING,
  MESSAGE_ORIGIN_WEBHOOK,
  HTTP_ACCEPTED,
  HTTP_BAD_REQUEST,
  HTTP_CONFLICT,
  HTTP_INTERNAL_SERVER_ERROR,
  HTTP_OK,
  HTTP_SERVICE_UNAVAILABLE,
  MILLISECONDS_PER_SECOND,
  TYPEOF_STRING,
  UTF8_ENCODING,
} from '@/shared/core/constants';
import { createLogger } from '@/shared/core/logger';
import { ConnectionService } from '@/shared/connection/connection-service';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';
import {
  accepted,
  badRequest,
  conflict,
  notFound,
  ok,
  serverError,
  serviceUnavailable,
  tooManyRequests,
  unauthorized,
} from '@/shared/http/response';
import { ValidationError } from '@/shared/http/validators';
import { DynamoJobRepository } from '@/shared/messages/dynamo-job-repository';
import type { JobRepository } from '@/shared/messages/job-repository';
import { saveContactRoute } from '@/shared/messages/contact-routes';
import { enqueueMessage, MessageQueueError } from '@/shared/messages/create-message';
import type { StateRepository } from '@/shared/state/state-repository';
import { OutboundQueue } from '@/shared/queue/outbound-queue';
import { DynamoEndpointRepository } from '@/shared/endpoints/dynamo-repository';
import { EndpointNotFoundError, EndpointRateLimitError } from '@/shared/endpoints/errors';
import { endpointTokenMatches } from '@/shared/endpoints/token';
import { EndpointService } from '@/shared/endpoints/service';
import { SendPolicyService } from '@/worker/state/send-policy';
import type { EndpointRecord, EndpointRequestRecord } from '@/shared/endpoints/types';

const HANDLER_NAME = 'webhookIngest';
const ROUTE_SLUG = 'slug';
const ENDPOINT_NOT_FOUND = 'Endpoint não encontrado';
const ENDPOINT_DISABLED = 'Endpoint desativado';
const INVALID_JSON = 'JSON inválido';
const INVALID_BODY = 'Payload precisa ser um objeto JSON';
const RATE_LIMIT = 'Limite de requisições excedido';
const UNPAIRED = 'WhatsApp não pareado';
const QUEUE_UNAVAILABLE = 'Fila indisponível';
const UNEXPECTED_ERROR = 'Unexpected error';
const PAYLOAD_TOO_LARGE = 'Payload muito grande';
const REQUEST_FIELD = 'body';
const REQUEST_LOG_FAILED = 'Falha ao gravar request log';
const CONTACT_ROUTE_SAVE_FAILED = 'Falha ao salvar rota de contato para inbound';
const WHATSAPP_UNPAIRED_CODE = 'WHATSAPP_UNPAIRED';
const WEBHOOK_ORIGIN_HEADER = ENDPOINT_WEBHOOK_HEADER_INTERNAL_EVENT.toLowerCase();
const POLICY_LIMIT = 'Limite de envio do WhatsApp';
const POLICY_SHADOW_BLOCKED = 'Envio seria bloqueado pela política';

const log = createLogger(HANDLER_NAME);

export interface WebhookIngestDependencies {
  readonly endpoints: EndpointService;
  readonly jobs: JobRepository;
  readonly queue: Pick<OutboundQueue, 'publish'>;
  readonly connections: ConnectionService;
  readonly policy: SendPolicyService;
  readonly state?: StateRepository;
  readonly now?: () => number;
}

function lowerCaseHeaders(headers: APIGatewayProxyEvent['headers'] | null): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers ?? {})) {
    const isString = typeof value === TYPEOF_STRING;
    if (isString) {
      result[key.toLowerCase()] = String(value);
    }
  }
  return result;
}

function bearerToken(headers: Record<string, string>): string {
  const authorization = headers[ENDPOINT_TOKEN_HEADER] ?? EMPTY_STRING;
  const lower = authorization.toLowerCase();
  const hasBearer = lower.startsWith(ENDPOINT_BEARER_PREFIX);
  const isBearerMissing = !hasBearer;
  if (isBearerMissing) return EMPTY_STRING;
  return authorization.slice(ENDPOINT_BEARER_PREFIX.length).trim();
}

function rawBody(event: APIGatewayProxyEvent): string {
  const body = event.body ?? EMPTY_STRING;
  const isBase64 = event.isBase64Encoded;
  return isBase64 ? Buffer.from(body, BASE64_ENCODING).toString(UTF8_ENCODING) : body;
}

function parseObject(raw: string): Record<string, unknown> {
  const bytes = Buffer.byteLength(raw, UTF8_ENCODING);
  const isTooLarge = bytes > ENDPOINT_BODY_MAX_BYTES;
  if (isTooLarge) throw new ValidationError([{ field: REQUEST_FIELD, message: PAYLOAD_TOO_LARGE }]);
  try {
    const parsed: unknown = JSON.parse(raw);
    const isObject = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
    const isNotObject = !isObject;
    if (isNotObject) throw new ValidationError([{ field: REQUEST_FIELD, message: INVALID_BODY }]);
    return parsed as Record<string, unknown>;
  } catch (error) {
    const isValidationError = error instanceof ValidationError;
    if (isValidationError) throw error;
    throw new ValidationError([{ field: REQUEST_FIELD, message: INVALID_JSON }]);
  }
}

function isStringEntry(entry: [string, string | undefined]): entry is [string, string] {
  const isString = typeof entry[1] === TYPEOF_STRING;
  return isString;
}

function toFieldError(message: string): { readonly field: string; readonly message: string } {
  return { field: REQUEST_FIELD, message };
}

function requestRecord(input: {
  readonly endpoint: EndpointRecord;
  readonly requestId: string;
  readonly requestStatus: string;
  readonly httpStatus: number;
  readonly raw: string;
  readonly startedAt: number;
  readonly now: number;
  readonly messageId?: string | undefined;
  readonly duplicate?: boolean | undefined;
  readonly errorCode?: string | undefined;
  readonly errorMessage?: string | undefined;
  readonly text?: string | undefined;
}): EndpointRequestRecord {
  const hasMessageId = input.messageId !== undefined;
  const hasDuplicate = input.duplicate !== undefined;
  const hasErrorCode = input.errorCode !== undefined;
  const hasErrorMessage = input.errorMessage !== undefined;
  const hasText = input.text !== undefined;
  return {
    endpointId: input.endpoint.endpointId,
    endpointSlug: input.endpoint.slug,
    requestId: input.requestId,
    requestStatus: input.requestStatus,
    httpStatus: input.httpStatus,
    ...(hasMessageId ? { messageId: input.messageId } : {}),
    ...(hasDuplicate ? { duplicate: input.duplicate } : {}),
    ...(hasErrorCode ? { errorCode: input.errorCode } : {}),
    ...(hasErrorMessage ? { errorMessage: input.errorMessage } : {}),
    ...(hasText ? { text: input.text } : {}),
    receivedAt: new Date(input.startedAt).toISOString(),
    durationMs: input.now - input.startedAt,
    payloadHash: createHash(HASH_ALGORITHM).update(input.raw).digest(HEX_ENCODING),
    payloadBytes: Buffer.byteLength(input.raw, UTF8_ENCODING),
    ttl: Math.floor(input.now / MILLISECONDS_PER_SECOND) + ENDPOINT_REQUEST_TTL_SECONDS,
  };
}

async function recordSafely(
  dependencies: WebhookIngestDependencies,
  record: EndpointRequestRecord,
): Promise<void> {
  try {
    await dependencies.endpoints.recordRequest(record);
  } catch (error) {
    const isError = error instanceof Error;
    log.warn(REQUEST_LOG_FAILED, { error: isError ? error.message : String(error) });
  }
}

function errorMessage(error: unknown): string {
  const isError = error instanceof Error;
  return isError ? error.message : String(error);
}

export function createWebhookIngestHandler(
  dependencies: WebhookIngestDependencies,
): (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult> {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const now = dependencies.now ?? Date.now;
    const startedAt = now();
    const slug = event.pathParameters?.[ROUTE_SLUG] ?? EMPTY_STRING;
    const requestId = ulid(startedAt);
    const raw = rawBody(event);
    let endpoint: EndpointRecord | undefined;
    try {
      endpoint = await dependencies.endpoints.getBySlug(slug);
      const currentEndpoint = endpoint;
      const isDisabled = !currentEndpoint.enabled;
      if (isDisabled) return notFound(event, ENDPOINT_DISABLED);
      const headers = lowerCaseHeaders(event.headers);
      const token = bearerToken(headers);
      const isValidToken = endpointTokenMatches(token, currentEndpoint.authTokenHash);
      const isInvalidToken = !isValidToken;
      if (isInvalidToken) return unauthorized(event);

      await dependencies.endpoints.consumeRateLimit(currentEndpoint, now());
      const body = parseObject(raw);
      const query = Object.fromEntries(
        Object.entries(event.queryStringParameters ?? {}).filter(isStringEntry),
      );
      const source = {
        body,
        headers,
        query,
        endpoint: currentEndpoint,
        env: currentEndpoint.envs ?? {},
        now: new Date(now()).toISOString(),
      };
      const isReady = await dependencies.connections.isReady();
      const isNotReady = !isReady;
      if (isNotReady) {
        await recordSafely(
          dependencies,
          requestRecord({
            endpoint: currentEndpoint,
            requestId,
            requestStatus: ENDPOINT_REQUEST_STATUS_REJECTED,
            httpStatus: HTTP_CONFLICT,
            raw,
            startedAt,
            now: now(),
            errorCode: WHATSAPP_UNPAIRED_CODE,
            errorMessage: UNPAIRED,
          }),
        );
        return conflict(event, UNPAIRED);
      }

      const mapping = await dependencies.endpoints.map(currentEndpoint, source);
      const isNotMatched = !mapping.matched;
      if (isNotMatched) {
        await recordSafely(
          dependencies,
          requestRecord({
            endpoint: currentEndpoint,
            requestId,
            requestStatus: ENDPOINT_REQUEST_STATUS_IGNORED,
            httpStatus: HTTP_OK,
            raw,
            startedAt,
            now: now(),
          }),
        );
        return ok(event, { requestId, status: ENDPOINT_REQUEST_STATUS_IGNORED });
      }
      const hasMappingErrors = mapping.errors.length > 0;
      if (hasMappingErrors) {
        throw new ValidationError(mapping.errors.map(toFieldError));
      }
      const headerIdempotency = headers[ENDPOINT_IDEMPOTENCY_HEADER];
      const rawIdempotencyKey = mapping.idempotencyKey ?? headerIdempotency;
      const hasIdempotencyKey =
        rawIdempotencyKey !== undefined && rawIdempotencyKey.trim().length > 0;
      const idempotencyKey = hasIdempotencyKey ? rawIdempotencyKey.trim() : undefined;
      const leadName = mapping.leadName;
      const hasLeadName = leadName !== undefined;
      const variantId = mapping.variantId;
      const hasVariantId = variantId !== undefined;
      const strategy = mapping.strategy;
      const hasStrategy = strategy !== undefined;
      const reservation = mapping.reservation;
      const hasReservation = reservation !== undefined;
      const webhookOrigin = headers[WEBHOOK_ORIGIN_HEADER];
      const hasWebhookOrigin = webhookOrigin !== undefined;
      const requestPayloadBytes = Buffer.byteLength(raw, UTF8_ENCODING);
      const metadata = mapping.metadata;
      const hasMetadata = metadata !== undefined;
      const endpointApiKeyId = `${ENDPOINT_IDEMPOTENCY_API_KEY_PREFIX}${currentEndpoint.endpointId}`;
      const existingJob =
        hasIdempotencyKey && idempotencyKey !== undefined
          ? await dependencies.jobs.findByIdempotencyKey(endpointApiKeyId, idempotencyKey)
          : null;
      const hasExistingJob = existingJob !== null;
      const connection = await dependencies.connections.getStatus();
      const policyDecision = hasExistingJob
        ? { allowed: true, shadow: false, wouldBlock: false }
        : await dependencies.policy.reserve(connection, startedAt);
      const isPolicyBlocked = !policyDecision.allowed;
      if (isPolicyBlocked) {
        log.warn(POLICY_SHADOW_BLOCKED, {
          endpointId: currentEndpoint.endpointId,
          reason: policyDecision.reason,
          retryAfterSeconds: policyDecision.retryAfterSeconds,
        });
        return tooManyRequests(event, POLICY_LIMIT, policyDecision.retryAfterSeconds);
      }
      const isShadowBlocked = policyDecision.shadow && policyDecision.wouldBlock;
      if (isShadowBlocked) {
        log.warn(POLICY_SHADOW_BLOCKED, {
          endpointId: currentEndpoint.endpointId,
          reason: policyDecision.reason,
        });
      }
      let enqueued: Awaited<ReturnType<typeof enqueueMessage>>;
      try {
        enqueued = await enqueueMessage({
          jobs: dependencies.jobs,
          queue: dependencies.queue,
          apiKeyId: endpointApiKeyId,
          to: mapping.to ?? EMPTY_STRING,
          text: mapping.text ?? EMPTY_STRING,
          endpointId: currentEndpoint.endpointId,
          ...(hasLeadName ? { leadName } : {}),
          ...(hasVariantId ? { variantId } : {}),
          ...(hasStrategy ? { strategy } : {}),
          ...(hasIdempotencyKey ? { idempotencyKey } : {}),
          ...(hasWebhookOrigin ? { origin: MESSAGE_ORIGIN_WEBHOOK } : {}),
          requestId,
          requestReceivedAt: new Date(startedAt).toISOString(),
          requestPayloadBytes,
          ...(hasMetadata ? { metadata } : {}),
          now: now(),
        });
      } catch (error) {
        await dependencies.policy.release(policyDecision.reservation);
        if (hasReservation) {
          await dependencies.endpoints.releaseReservation(reservation);
        }
        throw error;
      }
      const isDuplicate = enqueued.duplicate;
      const shouldReleaseReservation = isDuplicate && hasReservation;
      if (shouldReleaseReservation) {
        await dependencies.endpoints.releaseReservation(reservation);
      }
      if (isDuplicate) {
        await dependencies.policy.release(policyDecision.reservation);
      }
      const state = dependencies.state;
      const hasState = state !== undefined;
      if (hasState) {
        try {
          await saveContactRoute(
            state,
            mapping.to ?? EMPTY_STRING,
            currentEndpoint.endpointId,
            now(),
          );
        } catch (error) {
          const isError = error instanceof Error;
          log.warn(CONTACT_ROUTE_SAVE_FAILED, {
            endpointId: currentEndpoint.endpointId,
            error: isError ? error.message : String(error),
          });
        }
      }
      const status = isDuplicate
        ? ENDPOINT_REQUEST_STATUS_DUPLICATE
        : ENDPOINT_REQUEST_STATUS_QUEUED;
      const requestText = isDuplicate ? undefined : mapping.text;
      const hasRequestText = requestText !== undefined;
      await recordSafely(
        dependencies,
        requestRecord({
          endpoint: currentEndpoint,
          requestId,
          requestStatus: status,
          httpStatus: HTTP_ACCEPTED,
          raw,
          startedAt,
          now: now(),
          messageId: enqueued.job.messageId,
          duplicate: isDuplicate,
          ...(hasRequestText ? { text: requestText } : {}),
        }),
      );
      return accepted(event, {
        requestId,
        messageId: enqueued.job.messageId,
        status: enqueued.job.status,
        ...(isDuplicate ? { duplicate: true } : {}),
      });
    } catch (error) {
      const message = errorMessage(error);
      const isValidation = error instanceof ValidationError;
      if (isValidation) {
        const failedEndpoint = endpoint;
        const hasEndpoint = failedEndpoint !== undefined;
        if (hasEndpoint) {
          await recordSafely(
            dependencies,
            requestRecord({
              endpoint: failedEndpoint,
              requestId,
              requestStatus: ENDPOINT_REQUEST_STATUS_REJECTED,
              httpStatus: HTTP_BAD_REQUEST,
              raw,
              startedAt,
              now: now(),
              errorCode: ENDPOINT_REQUEST_STATUS_REJECTED,
              errorMessage: message,
            }),
          );
        }
        return badRequest(event, error.message, error.fields);
      }
      const isRateLimit = error instanceof EndpointRateLimitError;
      if (isRateLimit) return tooManyRequests(event, RATE_LIMIT);
      const isNotFound = error instanceof EndpointNotFoundError;
      if (isNotFound) return notFound(event, ENDPOINT_NOT_FOUND);
      const isQueue = error instanceof MessageQueueError;
      const failedEndpoint = endpoint;
      const hasEndpoint = failedEndpoint !== undefined;
      if (hasEndpoint) {
        const httpStatus = isQueue ? HTTP_SERVICE_UNAVAILABLE : HTTP_INTERNAL_SERVER_ERROR;
        await recordSafely(
          dependencies,
          requestRecord({
            endpoint: failedEndpoint,
            requestId,
            requestStatus: ENDPOINT_REQUEST_STATUS_ERROR,
            httpStatus,
            raw,
            startedAt,
            now: now(),
            errorCode: ENDPOINT_REQUEST_STATUS_ERROR,
            errorMessage: message,
          }),
        );
      }
      if (isQueue) return serviceUnavailable(event, QUEUE_UNAVAILABLE);
      log.error(UNEXPECTED_ERROR, error);
      return serverError(event);
    }
  };
}

const stateRepository = new DynamoStateRepository();

export const handler = createWebhookIngestHandler({
  endpoints: new EndpointService(new DynamoEndpointRepository(), stateRepository),
  jobs: new DynamoJobRepository(),
  queue: OutboundQueue.create(),
  connections: new ConnectionService(stateRepository),
  policy: new SendPolicyService(stateRepository),
  state: stateRepository,
});
