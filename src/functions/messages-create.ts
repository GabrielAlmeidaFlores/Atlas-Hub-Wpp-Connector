import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { ulid } from 'ulid';
import { ConnectionService } from '@/shared/connection/connection-service';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';
import {
  MESSAGE_INITIAL_ATTEMPTS,
  MESSAGE_STATUS_QUEUED,
  MESSAGE_TTL_SECONDS,
  MILLISECONDS_PER_SECOND,
} from '@/shared/core/constants';
import { createLogger } from '@/shared/core/logger';
import { AuthError, ForbiddenError, getApiKeyId } from '@/shared/http/auth';
import {
  accepted,
  badRequest,
  conflict,
  forbidden,
  serverError,
  serviceUnavailable,
  unauthorized,
} from '@/shared/http/response';
import { parseJsonBody, ValidationError } from '@/shared/http/validators';
import { DynamoJobRepository } from '@/shared/messages/dynamo-job-repository';
import type { JobRepository } from '@/shared/messages/job-repository';
import { sendMessageSchema } from '@/shared/messages/schemas';
import type { CreateQueuedJobInput } from '@/shared/messages/types';
import { OutboundQueue } from '@/shared/queue/outbound-queue';

const MESSAGES_CREATE_NAME = 'messagesCreate';
const MESSAGE_UNPAIRED = 'WhatsApp não pareado';
const QUEUE_PUBLISH_FAILED_CODE = 'QUEUE_PUBLISH_FAILED';
const QUEUE_PUBLISH_FAILED_MESSAGE = 'Falha ao publicar na fila';
const MESSAGE_QUEUE_UNAVAILABLE = 'Fila indisponível';
const MESSAGE_QUEUED_LOG = 'Mensagem enfileirada';
const UNEXPECTED_ERROR_MESSAGE = 'Unexpected error';

const log = createLogger(MESSAGES_CREATE_NAME);

export interface MessagesCreateDependencies {
  readonly jobs: JobRepository;
  readonly queue: OutboundQueue;
  readonly connections: ConnectionService;
}

export function createMessagesCreateHandler(
  dependencies: MessagesCreateDependencies,
): (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult> {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      const apiKeyId = getApiKeyId(event);
      const isReady = await dependencies.connections.isReady();
      const isNotReady = !isReady;
      if (isNotReady) {
        return conflict(event, MESSAGE_UNPAIRED);
      }

      const body = parseJsonBody(event.body, sendMessageSchema);
      const messageId = ulid();
      const now = new Date().toISOString();
      const ttl = Math.floor(Date.now() / MILLISECONDS_PER_SECOND) + MESSAGE_TTL_SECONDS;
      const idempotencyKey = body.idempotencyKey ?? '';
      const hasIdempotencyKey = idempotencyKey.length > 0;
      const input: CreateQueuedJobInput = {
        messageId,
        apiKeyId,
        to: body.to,
        text: body.text,
        createdAt: now,
        ttl,
        ...(hasIdempotencyKey ? { idempotencyKey } : {}),
      };

      const job = await dependencies.jobs.createQueued(input);
      const isPublishRequired =
        job.status === MESSAGE_STATUS_QUEUED && job.attempts === MESSAGE_INITIAL_ATTEMPTS;

      if (isPublishRequired) {
        try {
          await dependencies.queue.publish(job.messageId, job.attempts);
        } catch (error) {
          await dependencies.jobs.markFailed(
            job.messageId,
            { code: QUEUE_PUBLISH_FAILED_CODE, message: QUEUE_PUBLISH_FAILED_MESSAGE },
            new Date().toISOString(),
          );
          if (hasIdempotencyKey) {
            await dependencies.jobs.deleteIdempotency(apiKeyId, idempotencyKey);
          }
          log.error(QUEUE_PUBLISH_FAILED_MESSAGE, error);
          return serviceUnavailable(event, MESSAGE_QUEUE_UNAVAILABLE);
        }
      }

      log.info(MESSAGE_QUEUED_LOG, { messageId: job.messageId, status: job.status });
      return accepted(event, { messageId: job.messageId, status: job.status });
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

export const handler = createMessagesCreateHandler({
  jobs: new DynamoJobRepository(),
  queue: OutboundQueue.create(),
  connections: new ConnectionService(new DynamoStateRepository()),
});
