import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { ConnectionService } from '@/shared/connection/connection-service';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';
import { createLogger } from '@/shared/core/logger';
import { AuthError, ForbiddenError, getApiKeyId } from '@/shared/http/auth';
import {
  accepted,
  badRequest,
  conflict,
  forbidden,
  serverError,
  serviceUnavailable,
  tooManyRequests,
  unauthorized,
} from '@/shared/http/response';
import { parseJsonBody, ValidationError } from '@/shared/http/validators';
import { DynamoJobRepository } from '@/shared/messages/dynamo-job-repository';
import type { JobRepository } from '@/shared/messages/job-repository';
import { enqueueMessage, MessageQueueError } from '@/shared/messages/create-message';
import { sendMessageSchema } from '@/shared/messages/schemas';
import type { MessageJob } from '@/shared/messages/types';
import { OutboundQueue } from '@/shared/queue/outbound-queue';
import { SendPolicyService } from '@/worker/state/send-policy';

const MESSAGES_CREATE_NAME = 'messagesCreate';
const MESSAGE_UNPAIRED = 'WhatsApp não pareado';
const MESSAGE_QUEUE_UNAVAILABLE = 'Fila indisponível';
const MESSAGE_QUEUED_LOG = 'Mensagem enfileirada';
const UNEXPECTED_ERROR_MESSAGE = 'Unexpected error';
const POLICY_LIMIT = 'Limite de envio do WhatsApp';
const POLICY_SHADOW_BLOCKED = 'Envio seria bloqueado pela política';

const log = createLogger(MESSAGES_CREATE_NAME);

export interface MessagesCreateDependencies {
  readonly jobs: JobRepository;
  readonly queue: OutboundQueue;
  readonly connections: ConnectionService;
  readonly policy: SendPolicyService;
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
      const idempotencyKey = body.idempotencyKey;
      const hasIdempotencyKey = idempotencyKey !== undefined;
      let existingJob: MessageJob | null = null;
      if (hasIdempotencyKey) {
        existingJob = await dependencies.jobs.findByIdempotencyKey(apiKeyId, idempotencyKey);
      }
      const hasExistingJob = existingJob !== null;
      const connection = await dependencies.connections.getStatus();
      const policyDecision = hasExistingJob
        ? { allowed: true, shadow: false, wouldBlock: false }
        : await dependencies.policy.reserve(connection, Date.now());
      const isPolicyBlocked = !policyDecision.allowed;
      if (isPolicyBlocked) {
        return tooManyRequests(event, POLICY_LIMIT, policyDecision.retryAfterSeconds);
      }
      const isShadowBlocked = policyDecision.shadow && policyDecision.wouldBlock;
      if (isShadowBlocked) {
        log.warn(POLICY_SHADOW_BLOCKED, {
          reason: policyDecision.reason,
          retryAfterSeconds: policyDecision.retryAfterSeconds,
        });
      }
      let result: Awaited<ReturnType<typeof enqueueMessage>>;
      try {
        result = await enqueueMessage({
          jobs: dependencies.jobs,
          queue: dependencies.queue,
          apiKeyId,
          to: body.to,
          text: body.text,
          ...(hasIdempotencyKey ? { idempotencyKey } : {}),
          ...(body.metadata === undefined ? {} : { metadata: body.metadata }),
        });
      } catch (error) {
        await dependencies.policy.release(policyDecision.reservation);
        throw error;
      }
      if (result.duplicate) {
        await dependencies.policy.release(policyDecision.reservation);
      }

      log.info(MESSAGE_QUEUED_LOG, {
        messageId: result.job.messageId,
        status: result.job.status,
      });
      return accepted(event, { messageId: result.job.messageId, status: result.job.status });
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
      const isQueueError = error instanceof MessageQueueError;
      if (isQueueError) {
        log.error(MESSAGE_QUEUE_UNAVAILABLE, error);
        return serviceUnavailable(event, MESSAGE_QUEUE_UNAVAILABLE);
      }
      log.error(UNEXPECTED_ERROR_MESSAGE, error);
      return serverError(event);
    }
  };
}

const stateRepository = new DynamoStateRepository();

export const handler = createMessagesCreateHandler({
  jobs: new DynamoJobRepository(),
  queue: OutboundQueue.create(),
  connections: new ConnectionService(stateRepository),
  policy: new SendPolicyService(stateRepository),
});
