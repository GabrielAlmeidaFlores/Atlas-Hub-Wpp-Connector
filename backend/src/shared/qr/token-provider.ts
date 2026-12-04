import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { EMPTY_STRING } from '@/shared/core/constants';
import { AWS_REGION, QR_ACCESS_TOKEN, QR_SSM_PARAMETER_NAME } from '@/shared/core/env';

export interface QrTokenConfig {
  readonly envToken: string;
  readonly parameterName: string;
}

export type QrParameterReader = (parameterName: string) => Promise<string>;

const ssmClient = new SSMClient({ region: AWS_REGION });

export async function readQrParameter(parameterName: string): Promise<string> {
  const command = new GetParameterCommand({
    Name: parameterName,
    WithDecryption: true,
  });
  const result = await ssmClient.send(command);
  return result.Parameter?.Value ?? EMPTY_STRING;
}

export function createQrTokenProvider(
  config: QrTokenConfig,
  readParameter: QrParameterReader,
): () => Promise<string> {
  let cachedToken: string | null = null;
  let pendingToken: Promise<string> | null = null;

  const loadToken = async (): Promise<string> => {
    const hasEnvToken = config.envToken.length > 0;
    if (hasEnvToken) {
      return config.envToken;
    }
    const hasParameterName = config.parameterName.length > 0;
    const isParameterNameMissing = !hasParameterName;
    if (isParameterNameMissing) {
      return EMPTY_STRING;
    }
    return readParameter(config.parameterName);
  };

  return async (): Promise<string> => {
    const hasCachedToken = cachedToken !== null;
    if (hasCachedToken) {
      return cachedToken ?? EMPTY_STRING;
    }
    const hasPendingToken = pendingToken !== null;
    if (hasPendingToken) {
      return pendingToken ?? EMPTY_STRING;
    }
    pendingToken = loadToken();
    try {
      const token = await pendingToken;
      cachedToken = token;
      return token;
    } finally {
      pendingToken = null;
    }
  };
}

export const getQrAccessToken = createQrTokenProvider(
  {
    envToken: QR_ACCESS_TOKEN,
    parameterName: QR_SSM_PARAMETER_NAME,
  },
  readQrParameter,
);
