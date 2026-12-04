import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import {
  DEFAULT_LIST_LIMIT,
  MAX_LIST_LIMIT,
  MESSAGE_STATUS_QUEUED,
  MESSAGE_STATUS_RETRYING,
  TEXT_PREVIEW_LENGTH,
} from '@/shared/core/constants';
import { createLogger } from '@/shared/core/logger';
import { AuthError, ForbiddenError, requireAdminMaster, requireCognito } from '@/shared/http/auth';
import {
  badRequest,
  forbidden,
  notFound,
  ok,
  serverError,
  unauthorized,
} from '@/shared/http/response';
import { ValidationError } from '@/shared/http/validators';
import { DynamoJobRepository } from '@/shared/messages/dynamo-job-repository';
import type { JobRepository } from '@/shared/messages/job-repository';
import type { MessageJob } from '@/shared/messages/types';
import { OutboundQueue, type DlqMessage } from '@/shared/queue/outbound-queue';

const ADMIN_QUEUE_NAME = 'adminQueue';
const ROUTE_QUEUE = 'GET /admin/queue';
const ROUTE_DLQ = 'GET /admin/dlq';
const QUERY_LIMIT = 'limit';
const INVALID_LIMIT = 'Limit inválido';
const ROUTE_NOT_FOUND = 'Rota não encontrada';
const UNEXPECTED_ERROR_MESSAGE = 'Unexpected error';
const MASK_PREFIX = '***';
const PHONE_VISIBLE_DIGITS = 4;
const EMPTY_STRING = '';

const log = createLogger(ADMIN_QUEUE_NAME);

export interface AdminQueueDependencies {
  readonly jobs: JobRepository;
  readonly queue: OutboundQueue;
}

function routeKey(event: APIGatewayProxyEvent): string {
  return `${event.httpMethod} ${event.resource}`;
}

function parseLimit(value: string | undefined): number {
  const raw = value ?? EMPTY_STRING;
  const hasRaw = raw.length > 0;
  const parsed = hasRaw ? Number(raw) : DEFAULT_LIST_LIMIT;
  const isValid = Number.isInteger(parsed) && parsed >= 1 && parsed <= MAX_LIST_LIMIT;
  const isInvalid = !isValid;
  if (isInvalid) {
    throw new ValidationError([{ field: QUERY_LIMIT, message: INVALID_LIMIT }]);
  }
  return parsed;
}

function maskPhone(phone: string): string {
  const hasPhone = phone.length > PHONE_VISIBLE_DIGITS;
  if (hasPhone) {
    return `${MASK_PREFIX}${phone.slice(-PHONE_VISIBLE_DIGITS)}`;
  }
  return phone;
}

function toQueueJobView(job: MessageJob): Record<string, unknown> {
  const text = job.text ?? EMPTY_STRING;
  return {
    messageId: job.messageId,
    status: job.status,
    attempts: job.attempts,
    to: maskPhone(job.to),
    textPreview: text.slice(0, TEXT_PREVIEW_LENGTH),
    textLength: text.length,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

function toDlqView(message: DlqMessage, job: MessageJob | null): Record<string, unknown> {
  const text = job?.text ?? EMPTY_STRING;
  const status = job?.status ?? null;
  const to = job?.to;
  const hasTo = to !== undefined;
  return {
    messageId: message.messageId,
    sqsMessageId: message.sqsMessageId,
    approximateReceiveCount: message.approximateReceiveCount,
    status,
    ...(hasTo ? { to: maskPhone(to) } : {}),
    textPreview: text.slice(0, TEXT_PREVIEW_LENGTH),
    textLength: text.length,
  };
}

export function createAdminQueueHandler(
  dependencies: AdminQueueDependencies,
): (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult> {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      requireCognito(event);
      requireAdminMaster(event);
      const query = event.queryStringParameters ?? {};
      const limit = parseLimit(query[QUERY_LIMIT]);

      switch (routeKey(event)) {
        case ROUTE_QUEUE: {
          const counts = await dependencies.queue.getCounts();
          const queued = await dependencies.jobs.listByStatus({
            status: MESSAGE_STATUS_QUEUED,
            limit,
          });
          const retrying = await dependencies.jobs.listByStatus({
            status: MESSAGE_STATUS_RETRYING,
            limit,
          });
          const messages = [...queued.items, ...retrying.items].map(toQueueJobView);
          return ok(event, { counts, messages });
        }
        case ROUTE_DLQ: {
          const counts = await dependencies.queue.getDlqCounts();
          const dlqMessages = await dependencies.queue.peekDlq(limit);
          const messages: Record<string, unknown>[] = [];
          for (const message of dlqMessages) {
            const job =
              message.messageId === null
                ? null
                : await dependencies.jobs.findById(message.messageId);
            messages.push(toDlqView(message, job));
          }
          return ok(event, { counts, messages });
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

export const handler = createAdminQueueHandler({
  jobs: new DynamoJobRepository(),
  queue: OutboundQueue.create(),
});
