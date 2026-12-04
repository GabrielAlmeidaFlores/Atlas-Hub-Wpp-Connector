import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { AWS_REGION, IS_LOCAL, PAIRING_FUNCTION_NAME, STAGE } from '@/shared/core/env';

const INVOCATION_TYPE_EVENT = 'Event';
const FUNCTION_NAME_MISSING = 'PAIRING_FUNCTION_NAME não configurado';

export interface PairingTrigger {
  trigger(): Promise<void>;
}

export class LocalPairingTrigger implements PairingTrigger {
  trigger(): Promise<void> {
    return Promise.resolve();
  }
}

export class LambdaPairingTrigger implements PairingTrigger {
  constructor(
    private readonly client: LambdaClient,
    private readonly functionName: string,
  ) {}

  async trigger(): Promise<void> {
    const hasFunctionName = this.functionName.length > 0;
    const isFunctionNameMissing = !hasFunctionName;
    if (isFunctionNameMissing) {
      throw new Error(FUNCTION_NAME_MISSING);
    }
    await this.client.send(
      new InvokeCommand({
        FunctionName: this.functionName,
        InvocationType: INVOCATION_TYPE_EVENT,
        Payload: JSON.stringify({ stage: STAGE }),
      }),
    );
  }
}

export function createPairingTrigger(): PairingTrigger {
  if (IS_LOCAL) {
    return new LocalPairingTrigger();
  }
  return new LambdaPairingTrigger(new LambdaClient({ region: AWS_REGION }), PAIRING_FUNCTION_NAME);
}
