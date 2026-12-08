import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { createLogger } from '@/shared/core/logger';
import { DLQ_URL, OUTBOUND_QUEUE_URL, WEBHOOK_DLQ_URL, WEBHOOK_QUEUE_URL } from '@/shared/core/env';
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
import { ConnectionService } from '@/shared/connection/connection-service';
import { DynamoJobRepository } from '@/shared/messages/dynamo-job-repository';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';
import { SqsQueueInspector } from '@/shared/queue/queue-inspector';
import { CloudWatchWorkerMetricsProvider } from '@/shared/worker-health/metrics-provider';
import { WorkerHealthService } from '@/shared/worker-health/service';
import {
  WORKER_HEALTH_DEFAULT_HOURS,
  WORKER_HEALTH_MAX_HOURS,
  WORKER_HEALTH_MIN_HOURS,
} from '@/shared/worker-health/constants';

const ADMIN_WORKER_HEALTH_NAME = 'adminWorkerHealth';
const ROUTE_WORKER_HEALTH = 'GET /admin/worker-health';
const QUERY_HOURS = 'hours';
const INVALID_HOURS = 'Horas inválidas';
const ROUTE_NOT_FOUND = 'Rota não encontrada';
const UNEXPECTED_ERROR_MESSAGE = 'Unexpected error';
const EMPTY_STRING = '';

const log = createLogger(ADMIN_WORKER_HEALTH_NAME);

export interface AdminWorkerHealthDependencies {
  readonly service: WorkerHealthService;
}

function parseHours(value: string | undefined): number {
  const raw = value ?? EMPTY_STRING;
  const hasRaw = raw.length > 0;
  const parsed = hasRaw ? Number(raw) : WORKER_HEALTH_DEFAULT_HOURS;
  const isInteger = Number.isInteger(parsed);
  const isInRange = parsed >= WORKER_HEALTH_MIN_HOURS && parsed <= WORKER_HEALTH_MAX_HOURS;
  const isValid = isInteger && isInRange;
  const isInvalid = !isValid;
  if (isInvalid) {
    throw new ValidationError([{ field: QUERY_HOURS, message: INVALID_HOURS }]);
  }
  return parsed;
}

export function createAdminWorkerHealthHandler(
  dependencies: AdminWorkerHealthDependencies,
): (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult> {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      requireCognito(event);
      requireAdminMaster(event);
      const route = `${event.httpMethod} ${event.resource}`;
      const isWorkerHealthRoute = route === ROUTE_WORKER_HEALTH;
      const isWorkerHealthRouteMissing = !isWorkerHealthRoute;
      if (isWorkerHealthRouteMissing) {
        return notFound(event, ROUTE_NOT_FOUND);
      }
      const hours = parseHours(event.queryStringParameters?.[QUERY_HOURS]);
      const response = await dependencies.service.getHealth(hours);
      return ok(event, response);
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

const stateRepository = new DynamoStateRepository();
const jobRepository = new DynamoJobRepository();
const connectionService = new ConnectionService(stateRepository);
const metricsProvider = new CloudWatchWorkerMetricsProvider();
const queueInspector = new SqsQueueInspector();
const service = new WorkerHealthService({
  jobs: jobRepository,
  state: stateRepository,
  connections: connectionService,
  metrics: metricsProvider,
  queues: queueInspector,
  queueUrls: {
    outbound: OUTBOUND_QUEUE_URL,
    outboundDlq: DLQ_URL,
    webhook: WEBHOOK_QUEUE_URL,
    webhookDlq: WEBHOOK_DLQ_URL,
  },
});

export const handler = createAdminWorkerHealthHandler({ service });
