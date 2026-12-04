import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { HEALTH_STATUS, SERVICE_NAME } from '@/shared/core/constants';
import { ok } from '@/shared/http/response';

export interface HealthPayload {
  readonly status: typeof HEALTH_STATUS;
  readonly service: typeof SERVICE_NAME;
  readonly timestamp: string;
}

export function healthPayload(now: Date = new Date()): HealthPayload {
  return {
    status: HEALTH_STATUS,
    service: SERVICE_NAME,
    timestamp: now.toISOString(),
  };
}

export const handler = (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  return Promise.resolve(ok(event, healthPayload()));
};
