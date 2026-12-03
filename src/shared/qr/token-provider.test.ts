import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createQrTokenProvider,
  readQrParameter,
  type QrParameterReader,
} from '@/shared/qr/token-provider';

const PARAMETER_NAME = '/atlas-hub/wpp-connector/dev/qr-token';
const ENV_TOKEN = 'env-token';
const SSM_TOKEN = 'ssm-token';

const ssmMock = mockClient(SSMClient);

beforeEach(() => {
  ssmMock.reset();
});

describe('createQrTokenProvider', () => {
  it('prefers the environment token and does not read SSM', async () => {
    const reader = vi.fn<QrParameterReader>().mockResolvedValue(SSM_TOKEN);
    const provider = createQrTokenProvider(
      { envToken: ENV_TOKEN, parameterName: PARAMETER_NAME },
      reader,
    );

    await expect(provider()).resolves.toBe(ENV_TOKEN);
    expect(reader).not.toHaveBeenCalled();
  });

  it('reads the parameter when the environment token is empty', async () => {
    const reader = vi.fn<QrParameterReader>().mockResolvedValue(SSM_TOKEN);
    const provider = createQrTokenProvider({ envToken: '', parameterName: PARAMETER_NAME }, reader);

    await expect(provider()).resolves.toBe(SSM_TOKEN);
    expect(reader).toHaveBeenCalledWith(PARAMETER_NAME);
  });

  it('returns an empty token when nothing is configured', async () => {
    const reader = vi.fn<QrParameterReader>().mockResolvedValue(SSM_TOKEN);
    const provider = createQrTokenProvider({ envToken: '', parameterName: '' }, reader);

    await expect(provider()).resolves.toBe('');
    expect(reader).not.toHaveBeenCalled();
  });

  it('caches the token after the first read', async () => {
    const reader = vi.fn<QrParameterReader>().mockResolvedValue(SSM_TOKEN);
    const provider = createQrTokenProvider({ envToken: '', parameterName: PARAMETER_NAME }, reader);

    await expect(provider()).resolves.toBe(SSM_TOKEN);
    await expect(provider()).resolves.toBe(SSM_TOKEN);
    expect(reader).toHaveBeenCalledTimes(1);
  });

  it('deduplicates concurrent reads', async () => {
    const reader = vi.fn<QrParameterReader>().mockResolvedValue(SSM_TOKEN);
    const provider = createQrTokenProvider({ envToken: '', parameterName: PARAMETER_NAME }, reader);

    const [first, second] = await Promise.all([provider(), provider()]);

    expect(first).toBe(SSM_TOKEN);
    expect(second).toBe(SSM_TOKEN);
    expect(reader).toHaveBeenCalledTimes(1);
  });

  it('retries after a failed read', async () => {
    const reader = vi
      .fn<QrParameterReader>()
      .mockRejectedValueOnce(new Error('ssm unavailable'))
      .mockResolvedValueOnce(SSM_TOKEN);
    const provider = createQrTokenProvider({ envToken: '', parameterName: PARAMETER_NAME }, reader);

    await expect(provider()).rejects.toThrow('ssm unavailable');
    await expect(provider()).resolves.toBe(SSM_TOKEN);
    expect(reader).toHaveBeenCalledTimes(2);
  });
});

describe('readQrParameter', () => {
  it('reads a decrypted secure string parameter', async () => {
    ssmMock.on(GetParameterCommand, { Name: PARAMETER_NAME }).resolves({
      Parameter: { Value: SSM_TOKEN },
    });

    await expect(readQrParameter(PARAMETER_NAME)).resolves.toBe(SSM_TOKEN);

    const calls = ssmMock.commandCalls(GetParameterCommand);
    expect(calls[0]?.args[0].input).toMatchObject({
      Name: PARAMETER_NAME,
      WithDecryption: true,
    });
  });

  it('returns an empty token when the parameter has no value', async () => {
    ssmMock.on(GetParameterCommand, { Name: PARAMETER_NAME }).resolves({
      Parameter: {},
    });

    await expect(readQrParameter(PARAMETER_NAME)).resolves.toBe('');
  });
});
