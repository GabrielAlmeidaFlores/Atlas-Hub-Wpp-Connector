import type { APIGatewayRequestAuthorizerEvent } from 'aws-lambda';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const LOCAL_TOKEN = 'local-authorizer-token';
const METHOD_ARN = 'arn:aws:execute-api:sa-east-1:123456789012:api/dev/GET/messages';

function buildEvent(token: string): APIGatewayRequestAuthorizerEvent {
  return {
    type: 'REQUEST',
    methodArn: METHOD_ARN,
    resource: '/messages',
    path: '/messages',
    httpMethod: 'GET',
    headers: { authorization: `Bearer ${token}` },
    queryStringParameters: null,
    pathParameters: null,
    stageVariables: null,
    requestContext: {},
  } as unknown as APIGatewayRequestAuthorizerEvent;
}

beforeEach(() => {
  vi.resetModules();
  process.env['AUTH_MODE'] = 'local';
  process.env['LOCAL_MODE'] = 'true';
  process.env['LOCAL_ADMIN_TOKEN'] = LOCAL_TOKEN;
});

afterEach(() => {
  delete process.env['AUTH_MODE'];
  delete process.env['LOCAL_MODE'];
  delete process.env['LOCAL_ADMIN_TOKEN'];
  vi.resetModules();
});

describe('isRequestAllowed', () => {
  it('allows write keys on read and write methods', async () => {
    const { isRequestAllowed } = await import('@/functions/api-authorizer');
    expect(isRequestAllowed('write', 'GET', 'messages/1')).toBe(true);
    expect(isRequestAllowed('write', 'POST', 'messages')).toBe(true);
  });

  it('restricts read keys to read methods', async () => {
    const { isRequestAllowed } = await import('@/functions/api-authorizer');
    expect(isRequestAllowed('read', 'GET', 'messages/1')).toBe(true);
    expect(isRequestAllowed('read', 'POST', 'messages')).toBe(false);
  });

  it('denies API keys on admin paths', async () => {
    const { isRequestAllowed } = await import('@/functions/api-authorizer');
    expect(isRequestAllowed('write', 'GET', 'admin/api-keys')).toBe(false);
  });
});

describe('apiAuthorizer local mode', () => {
  it('allows the local admin token', async () => {
    const { handler } = await import('@/functions/api-authorizer');
    const result = await handler(buildEvent(LOCAL_TOKEN));

    expect(result.policyDocument.Statement[0]).toMatchObject({ Effect: 'Allow' });
    expect(result.context?.['userId']).toBe('local-admin');
  });

  it('denies an invalid local token', async () => {
    const { handler } = await import('@/functions/api-authorizer');
    const result = await handler(buildEvent('wrong-token'));

    expect(result.policyDocument.Statement[0]).toMatchObject({ Effect: 'Deny' });
  });

  it('accepts a capitalized Authorization header', async () => {
    const { handler } = await import('@/functions/api-authorizer');
    const event = buildEvent(LOCAL_TOKEN);
    const capitalizedEvent = {
      ...event,
      headers: { Authorization: `Bearer ${LOCAL_TOKEN}` },
    };

    const result = await handler(capitalizedEvent);

    expect(result.policyDocument.Statement[0]).toMatchObject({ Effect: 'Allow' });
  });

  it('uses routeArn when methodArn is absent', async () => {
    const { handler } = await import('@/functions/api-authorizer');
    const event = buildEvent(LOCAL_TOKEN);
    const offlineEvent = {
      ...event,
      methodArn: undefined,
      routeArn: METHOD_ARN,
    } as unknown as APIGatewayRequestAuthorizerEvent;

    const result = await handler(offlineEvent);

    expect(result.policyDocument.Statement[0]).toMatchObject({
      Effect: 'Allow',
      Resource: METHOD_ARN,
    });
  });
});
