import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { AuditService } from '@/shared/audit/service';
import type { AuditAction } from '@/shared/audit/types';
import { DynamoAuditRepository } from '@/shared/audit/dynamo-repository';
import {
  AUDIT_ACTION_JOB_REQUEUE,
  AUDIT_ACTION_JOB_RESOLVE,
  AUDIT_ACTION_MESSAGE_REVEAL,
  DEFAULT_LIST_LIMIT,
  MANUAL_ERROR_CODE,
  MANUAL_ERROR_MESSAGE,
  MANUAL_PROVIDER_ID,
  MAX_LIST_LIMIT,
  MESSAGE_STATUSES,
  MESSAGE_STATUS_ACCEPTED,
  MESSAGE_STATUS_FAILED,
  MESSAGE_STATUS_QUEUED,
  MESSAGE_STATUS_RETRYING,
  MESSAGE_STATUS_UNKNOWN,
  JOB_STATUS_FILTER_ALL,
  RESOLUTION_SENT,
  TEXT_PREVIEW_LENGTH,
} from '@/shared/core/constants';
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
  accepted,
  badRequest,
  conflict,
  forbidden,
  gone,
  notFound,
  ok,
  serverError,
  serviceUnavailable,
  unauthorized,
} from '@/shared/http/response';
import { parseJsonBody, ValidationError } from '@/shared/http/validators';
import { resolveJobSchema } from '@/shared/messages/admin-schemas';
import { DynamoJobRepository } from '@/shared/messages/dynamo-job-repository';
import type { JobRepository } from '@/shared/messages/job-repository';
import type { MessageJob, MessageStatus } from '@/shared/messages/types';
import type { JobListResult } from '@/shared/messages/types';
import { OutboundQueue } from '@/shared/queue/outbound-queue';

const ADMIN_JOBS_NAME = 'adminJobs';
const ROUTE_LIST = 'GET /admin/jobs';
const ROUTE_RESOLVE = 'POST /admin/jobs/{id}/resolve';
const ROUTE_REQUEUE = 'POST /admin/jobs/{id}/requeue';
const ROUTE_REVEAL = 'POST /admin/jobs/{id}/reveal';
const JOB_ID_FIELD = 'id';
const QUERY_STATUS = 'status';
const QUERY_LIMIT = 'limit';
const QUERY_CURSOR = 'cursor';
const JOB_ID_REQUIRED = 'Parâmetro obrigatório';
const JOB_NOT_FOUND = 'Job não encontrado';
const JOB_NOT_UNKNOWN = 'Job não está em UNKNOWN';
const JOB_NOT_REQUEUEABLE = 'Job não pode ser reenfileirado';
const JOB_TEXT_EXPIRED = 'Texto do job não está mais disponível';
const INVALID_STATUS = 'Status inválido';
const INVALID_LIMIT = 'Limit inválido';
const QUEUE_PUBLISH_FAILED_CODE = 'QUEUE_PUBLISH_FAILED';
const QUEUE_PUBLISH_FAILED_MESSAGE = 'Falha ao publicar na fila';
const UNEXPECTED_ERROR_MESSAGE = 'Unexpected error';
const EMPTY_STRING = '';

const log = createLogger(ADMIN_JOBS_NAME);

export interface AdminJobsDependencies {
  readonly jobs: JobRepository;
  readonly queue: OutboundQueue;
  readonly audit: AuditService;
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

function parseStatus(value: string | undefined): MessageStatus | typeof JOB_STATUS_FILTER_ALL {
  const raw = value ?? JOB_STATUS_FILTER_ALL;
  const isAll = raw === JOB_STATUS_FILTER_ALL;
  if (isAll) {
    return JOB_STATUS_FILTER_ALL;
  }
  const isKnown = MESSAGE_STATUSES.includes(raw as MessageStatus);
  const isUnknown = !isKnown;
  if (isUnknown) {
    throw new ValidationError([{ field: QUERY_STATUS, message: INVALID_STATUS }]);
  }
  return raw as MessageStatus;
}

function compareByCreatedAtDesc(first: MessageJob, second: MessageJob): number {
  return second.createdAt.localeCompare(first.createdAt);
}

function toItems(result: JobListResult): readonly MessageJob[] {
  return result.items;
}

function toJobView(job: MessageJob): Record<string, unknown> {
  const text = job.text ?? EMPTY_STRING;
  const textPreview = job.textPreview ?? text.slice(0, TEXT_PREVIEW_LENGTH);
  const textLength = text.length;
  const providerMessageId = job.providerMessageId;
  const hasProviderMessageId = providerMessageId !== undefined;
  const endpointId = job.endpointId;
  const hasEndpointId = endpointId !== undefined;
  const variantId = job.variantId;
  const hasVariantId = variantId !== undefined;
  const strategy = job.strategy;
  const hasStrategy = strategy !== undefined;
  const acceptedAt = job.acceptedAt;
  const hasAcceptedAt = acceptedAt !== undefined;
  const deliveredAt = job.deliveredAt;
  const hasDeliveredAt = deliveredAt !== undefined;
  const readAt = job.readAt;
  const hasReadAt = readAt !== undefined;
  const lastAckAt = job.lastAckAt;
  const hasLastAckAt = lastAckAt !== undefined;
  const errorCode = job.errorCode;
  const hasErrorCode = errorCode !== undefined;
  const errorMessage = job.errorMessage;
  const hasErrorMessage = errorMessage !== undefined;
  const metadata = job.metadata;
  const hasMetadata = metadata !== undefined;
  return {
    messageId: job.messageId,
    status: job.status,
    attempts: job.attempts,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    textPreview,
    textLength,
    ...(hasProviderMessageId ? { providerMessageId } : {}),
    ...(hasEndpointId ? { endpointId } : {}),
    ...(hasVariantId ? { variantId } : {}),
    ...(hasStrategy ? { strategy } : {}),
    ...(hasAcceptedAt ? { acceptedAt } : {}),
    ...(hasDeliveredAt ? { deliveredAt } : {}),
    ...(hasReadAt ? { readAt } : {}),
    ...(hasLastAckAt ? { lastAckAt } : {}),
    ...(hasErrorCode ? { errorCode } : {}),
    ...(hasErrorMessage ? { errorMessage } : {}),
    ...(hasMetadata ? { metadata } : {}),
  };
}

export function createAdminJobsHandler(
  dependencies: AdminJobsDependencies,
): (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult> {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      requireCognito(event);
      requireAdminMaster(event);
      const actor = { userId: getUserId(event), email: getUserEmail(event) };
      const recordAudit = async (
        action: AuditAction,
        targetId: string,
        metadata?: Readonly<Record<string, unknown>>,
      ): Promise<void> => {
        const hasMetadata = metadata !== undefined;
        await dependencies.audit.record({
          action,
          actorId: actor.userId,
          actorEmail: actor.email,
          targetId,
          ...(hasMetadata ? { metadata } : {}),
        });
      };

      switch (routeKey(event)) {
        case ROUTE_LIST: {
          const query = event.queryStringParameters ?? {};
          const status = parseStatus(query[QUERY_STATUS]);
          const limit = parseLimit(query[QUERY_LIMIT]);
          const cursor = query[QUERY_CURSOR];
          const hasCursor = cursor !== undefined;
          const isAllStatuses = status === JOB_STATUS_FILTER_ALL;
          if (isAllStatuses) {
            const listStatus = (statusValue: MessageStatus): Promise<JobListResult> =>
              dependencies.jobs.listByStatus({ status: statusValue, limit });
            const results = await Promise.all(MESSAGE_STATUSES.map(listStatus));
            const items = results
              .flatMap(toItems)
              .sort(compareByCreatedAtDesc)
              .slice(0, limit)
              .map(toJobView);
            return ok(event, { items });
          }
          const result = await dependencies.jobs.listByStatus({
            status,
            limit,
            ...(hasCursor ? { cursor } : {}),
          });
          const items = result.items.map(toJobView);
          const nextCursor = result.nextCursor;
          const hasNextCursor = nextCursor !== undefined;
          return ok(event, {
            items,
            ...(hasNextCursor ? { nextCursor } : {}),
          });
        }
        case ROUTE_RESOLVE: {
          const jobId = event.pathParameters?.[JOB_ID_FIELD];
          const isJobIdMissing = jobId === undefined || jobId.length === 0;
          if (isJobIdMissing) {
            throw new ValidationError([{ field: JOB_ID_FIELD, message: JOB_ID_REQUIRED }]);
          }
          const body = parseJsonBody(event.body, resolveJobSchema);
          const job = await dependencies.jobs.findById(jobId);
          const isJobMissing = job === null;
          if (isJobMissing) {
            return notFound(event, JOB_NOT_FOUND);
          }
          const isUnknown = job.status === MESSAGE_STATUS_UNKNOWN;
          const isNotUnknown = !isUnknown;
          if (isNotUnknown) {
            return conflict(event, JOB_NOT_UNKNOWN);
          }
          const now = new Date().toISOString();
          const isSent = body.resolution === RESOLUTION_SENT;
          if (isSent) {
            await dependencies.jobs.markAccepted(
              jobId,
              body.providerMessageId ?? MANUAL_PROVIDER_ID,
              now,
            );
          } else {
            await dependencies.jobs.markFailed(
              jobId,
              {
                code: body.errorCode ?? MANUAL_ERROR_CODE,
                message: body.errorMessage ?? MANUAL_ERROR_MESSAGE,
              },
              now,
            );
          }
          await recordAudit(AUDIT_ACTION_JOB_RESOLVE, jobId, {
            resolution: body.resolution,
          });
          const resolvedStatus = isSent ? MESSAGE_STATUS_ACCEPTED : MESSAGE_STATUS_FAILED;
          return ok(event, { messageId: jobId, status: resolvedStatus });
        }
        case ROUTE_REQUEUE: {
          const jobId = event.pathParameters?.[JOB_ID_FIELD];
          const isJobIdMissing = jobId === undefined || jobId.length === 0;
          if (isJobIdMissing) {
            throw new ValidationError([{ field: JOB_ID_FIELD, message: JOB_ID_REQUIRED }]);
          }
          const job = await dependencies.jobs.findById(jobId);
          const isJobMissing = job === null;
          if (isJobMissing) {
            return notFound(event, JOB_NOT_FOUND);
          }
          const isFailed = job.status === MESSAGE_STATUS_FAILED;
          const isRetrying = job.status === MESSAGE_STATUS_RETRYING;
          const isRequeueable = isFailed || isRetrying;
          const isNotRequeueable = !isRequeueable;
          if (isNotRequeueable) {
            return conflict(event, JOB_NOT_REQUEUEABLE);
          }
          const text = job.text ?? EMPTY_STRING;
          const hasText = text.length > 0;
          const isTextMissing = !hasText;
          if (isTextMissing) {
            return conflict(event, JOB_TEXT_EXPIRED);
          }
          await dependencies.jobs.markQueued(jobId, new Date().toISOString());
          const publishAttempt = job.attempts + 1;
          try {
            await dependencies.queue.publish(job.messageId, publishAttempt);
          } catch (error) {
            await dependencies.jobs.markFailed(
              jobId,
              { code: QUEUE_PUBLISH_FAILED_CODE, message: QUEUE_PUBLISH_FAILED_MESSAGE },
              new Date().toISOString(),
            );
            log.error(QUEUE_PUBLISH_FAILED_MESSAGE, error);
            return serviceUnavailable(event, QUEUE_PUBLISH_FAILED_MESSAGE);
          }
          await recordAudit(AUDIT_ACTION_JOB_REQUEUE, jobId);
          return accepted(event, { messageId: jobId, status: MESSAGE_STATUS_QUEUED });
        }
        case ROUTE_REVEAL: {
          const jobId = event.pathParameters?.[JOB_ID_FIELD];
          const isJobIdMissing = jobId === undefined || jobId.length === 0;
          if (isJobIdMissing) {
            throw new ValidationError([{ field: JOB_ID_FIELD, message: JOB_ID_REQUIRED }]);
          }
          const job = await dependencies.jobs.findById(jobId);
          const isJobMissing = job === null;
          if (isJobMissing) {
            return notFound(event, JOB_NOT_FOUND);
          }
          const text = job.text;
          const isTextMissing = text === undefined;
          if (isTextMissing) {
            return gone(event, JOB_TEXT_EXPIRED);
          }
          await recordAudit(AUDIT_ACTION_MESSAGE_REVEAL, jobId);
          return ok(event, { text });
        }
        default:
          return notFound(event, JOB_NOT_FOUND);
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

export const handler = createAdminJobsHandler({
  jobs: new DynamoJobRepository(),
  queue: OutboundQueue.create(),
  audit: new AuditService(new DynamoAuditRepository()),
});
