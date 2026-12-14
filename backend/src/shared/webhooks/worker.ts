import {
  ENDPOINT_WEBHOOK_HEADER_DELIVERY,
  ENDPOINT_WEBHOOK_HEADER_EVENT,
  ENDPOINT_WEBHOOK_HEADER_INTERNAL_EVENT,
  ENDPOINT_WEBHOOK_HEADER_TIMESTAMP,
  ENDPOINT_WEBHOOK_HEADER_WEBHOOK_ID,
  HTTP_BAD_REQUEST,
  HTTP_CONFLICT,
  HTTP_INTERNAL_SERVER_ERROR,
  HTTP_REQUEST_TIMEOUT,
  HTTP_SUCCESS_MAX_EXCLUSIVE,
  HTTP_SUCCESS_MIN,
  HTTP_TOO_MANY_REQUESTS,
  HTTP_TOO_EARLY,
  WEBHOOK_DELIVERY_TIMEOUT_MS,
  WEBHOOK_ERROR_CODE_IDEMPOTENCY_KEY_REUSED,
  WEBHOOK_OUTCOME_PERMANENT,
  WEBHOOK_OUTCOME_RETRY,
  WEBHOOK_OUTCOME_SUCCESS,
} from '@/shared/core/constants';
import { createLogger } from '@/shared/core/logger';
import type { EndpointService } from '@/shared/endpoints/service';
import type { EndpointWebhook, EndpointWebhookEvent } from '@/shared/endpoints/types';
import type { WebhookQueueMessage, WebhookSendResult } from '@/shared/webhooks/types';

const WEBHOOK_NAME = 'webhookWorker';
const WEBHOOK_DISCARDED = 'Webhook descartado';
const WEBHOOK_SEND_FAILED = 'Falha ao enviar webhook';
const WEBHOOK_SEND_PERMANENT = 'Webhook rejeitado permanentemente';
const WEBHOOK_MISSING = 'Webhook não encontrado ou desativado';
const WEBHOOK_ENDPOINT_MISSING = 'Endpoint do webhook não encontrado';
const CONTENT_TYPE_JSON = 'application/json';
const HTTP_METHOD_POST = 'POST';
const AUTH_HEADER = 'Authorization';
const AUTH_SCHEME = 'Bearer';
const CONTENT_TYPE_HEADER = 'Content-Type';

const log = createLogger(WEBHOOK_NAME);

function errorMessage(error: unknown): string {
  const isError = error instanceof Error;
  return isError ? error.message : String(error);
}

function isSuccessStatus(status: number): boolean {
  const isAboveMinimum = status >= HTTP_SUCCESS_MIN;
  const isBelowMaximum = status < HTTP_SUCCESS_MAX_EXCLUSIVE;
  const isSuccess = isAboveMinimum && isBelowMaximum;
  return isSuccess;
}

function isRetryableStatus(status: number): boolean {
  const isServerError = status >= HTTP_INTERNAL_SERVER_ERROR;
  const isTimeout = status === HTTP_REQUEST_TIMEOUT;
  const isTooEarly = status === HTTP_TOO_EARLY;
  const isRateLimited = status === HTTP_TOO_MANY_REQUESTS;
  const isConflict = status === HTTP_CONFLICT;
  const isRetryable = isServerError || isTimeout || isTooEarly || isRateLimited || isConflict;
  return isRetryable;
}

function isPermanentStatus(status: number): boolean {
  const isClientError = status >= HTTP_BAD_REQUEST && status < HTTP_INTERNAL_SERVER_ERROR;
  const isRetryable = isRetryableStatus(status);
  const isPermanent = isClientError && !isRetryable;
  return isPermanent;
}

interface WebhookErrorBody {
  readonly error?: unknown;
}

async function readErrorCode(response: Response): Promise<string | undefined> {
  const hasJson = typeof response.json === 'function';
  const isJsonMissing = !hasJson;
  if (isJsonMissing) return undefined;
  try {
    const body = (await response.json()) as WebhookErrorBody;
    const error = body.error;
    const isString = typeof error === 'string';
    return isString ? error : undefined;
  } catch {
    return undefined;
  }
}

export async function sendWebhook(
  webhook: EndpointWebhook,
  payload: WebhookQueueMessage['payload'],
): Promise<WebhookSendResult> {
  const controller = new AbortController();
  const abortRequest = (): void => {
    controller.abort();
  };
  const timeout = setTimeout(abortRequest, WEBHOOK_DELIVERY_TIMEOUT_MS);
  try {
    const response = await fetch(webhook.url, {
      method: HTTP_METHOD_POST,
      headers: {
        [CONTENT_TYPE_HEADER]: CONTENT_TYPE_JSON,
        [AUTH_HEADER]: `${AUTH_SCHEME} ${webhook.secret}`,
        [ENDPOINT_WEBHOOK_HEADER_EVENT]: payload.event,
        [ENDPOINT_WEBHOOK_HEADER_INTERNAL_EVENT]: payload.event,
        [ENDPOINT_WEBHOOK_HEADER_DELIVERY]: payload.deliveryId,
        [ENDPOINT_WEBHOOK_HEADER_WEBHOOK_ID]: webhook.webhookId,
        [ENDPOINT_WEBHOOK_HEADER_TIMESTAMP]: payload.occurredAt,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const status = response.status;
    const isSuccess = isSuccessStatus(status);
    if (isSuccess) return { outcome: WEBHOOK_OUTCOME_SUCCESS, httpStatus: status };
    const isConflict = status === HTTP_CONFLICT;
    if (isConflict) {
      const errorCode = await readErrorCode(response);
      const isIdempotencyReused = errorCode === WEBHOOK_ERROR_CODE_IDEMPOTENCY_KEY_REUSED;
      if (isIdempotencyReused) {
        return { outcome: WEBHOOK_OUTCOME_PERMANENT, httpStatus: status, error: errorCode };
      }
    }
    const isRetryable = isRetryableStatus(status);
    if (isRetryable) return { outcome: WEBHOOK_OUTCOME_RETRY, httpStatus: status };
    const isPermanent = isPermanentStatus(status);
    if (isPermanent) return { outcome: WEBHOOK_OUTCOME_PERMANENT, httpStatus: status };
    return { outcome: WEBHOOK_OUTCOME_RETRY, httpStatus: status };
  } catch (error) {
    const message = errorMessage(error);
    return { outcome: WEBHOOK_OUTCOME_RETRY, error: message };
  } finally {
    clearTimeout(timeout);
  }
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

export async function processWebhookMessage(
  message: WebhookQueueMessage,
  endpoints: EndpointService,
): Promise<WebhookSendResult> {
  let endpoint;
  try {
    endpoint = await endpoints.getById(message.endpointId);
  } catch {
    log.warn(WEBHOOK_ENDPOINT_MISSING, { endpointId: message.endpointId });
    return { outcome: WEBHOOK_OUTCOME_SUCCESS };
  }
  const webhook = findWebhook(endpoint.webhooks, message.webhookId);
  const isWebhookMissing = webhook === undefined;
  if (isWebhookMissing) {
    log.warn(WEBHOOK_MISSING, { endpointId: message.endpointId, webhookId: message.webhookId });
    return { outcome: WEBHOOK_OUTCOME_SUCCESS };
  }
  const isDisabled = !webhook.enabled;
  if (isDisabled) {
    log.warn(WEBHOOK_MISSING, { endpointId: message.endpointId, webhookId: message.webhookId });
    return { outcome: WEBHOOK_OUTCOME_SUCCESS };
  }
  const handlesEvent = webhook.events.includes(message.event);
  const isEventMissing = !handlesEvent;
  if (isEventMissing) {
    log.warn(WEBHOOK_DISCARDED, { endpointId: message.endpointId, webhookId: message.webhookId });
    return { outcome: WEBHOOK_OUTCOME_SUCCESS };
  }
  const result = await sendWebhook(webhook, message.payload);
  const isRetry = result.outcome === WEBHOOK_OUTCOME_RETRY;
  const logContext = {
    endpointId: message.endpointId,
    webhookId: message.webhookId,
    deliveryId: message.deliveryId,
    httpStatus: result.httpStatus,
    error: result.error,
  };
  if (isRetry) {
    log.warn(WEBHOOK_SEND_FAILED, logContext);
  }
  const isPermanent = result.outcome === WEBHOOK_OUTCOME_PERMANENT;
  if (isPermanent) {
    log.warn(WEBHOOK_SEND_PERMANENT, logContext);
  }
  return result;
}

export type { EndpointWebhookEvent };
