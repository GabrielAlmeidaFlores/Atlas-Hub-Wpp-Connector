import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { createLogger } from '@/shared/core/logger';
import { AuthError, getApiKeyId } from '@/shared/http/auth';
import { badRequest, notFound, ok, serverError, unauthorized } from '@/shared/http/response';
import { ValidationError } from '@/shared/http/validators';
import { DynamoJobRepository } from '@/shared/messages/dynamo-job-repository';
import type { JobRepository } from '@/shared/messages/job-repository';
import type { MessageJob } from '@/shared/messages/types';

const MESSAGES_GET_NAME = 'messagesGet';
const MESSAGE_ID_FIELD = 'id';
const MESSAGE_ID_REQUIRED = 'Parâmetro obrigatório';
const MESSAGE_NOT_FOUND = 'Mensagem não encontrada';
const UNEXPECTED_ERROR_MESSAGE = 'Unexpected error';

const log = createLogger(MESSAGES_GET_NAME);

export interface MessagesGetDependencies {
  readonly jobs: JobRepository;
}

function toPublicJob(job: MessageJob): Record<string, unknown> {
  const providerMessageId = job.providerMessageId;
  const hasProviderMessageId = providerMessageId !== undefined;
  return {
    messageId: job.messageId,
    status: job.status,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    ...(hasProviderMessageId ? { providerMessageId } : {}),
  };
}

export function createMessagesGetHandler(
  dependencies: MessagesGetDependencies,
): (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult> {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      const apiKeyId = getApiKeyId(event);
      const messageId = event.pathParameters?.[MESSAGE_ID_FIELD];
      const isMessageIdMissing = messageId === undefined || messageId.length === 0;
      if (isMessageIdMissing) {
        throw new ValidationError([{ field: MESSAGE_ID_FIELD, message: MESSAGE_ID_REQUIRED }]);
      }

      const job = await dependencies.jobs.findById(messageId);
      const isJobMissing = job === null;
      if (isJobMissing) {
        return notFound(event, MESSAGE_NOT_FOUND);
      }
      const isOwner = job.apiKeyId === apiKeyId;
      const isNotOwner = !isOwner;
      if (isNotOwner) {
        return notFound(event, MESSAGE_NOT_FOUND);
      }
      return ok(event, toPublicJob(job));
    } catch (error) {
      const isAuthError = error instanceof AuthError;
      if (isAuthError) {
        return unauthorized(event);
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

export const handler = createMessagesGetHandler({
  jobs: new DynamoJobRepository(),
});
