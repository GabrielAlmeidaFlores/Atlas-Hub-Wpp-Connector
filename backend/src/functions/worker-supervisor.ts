import {
  LambdaClient,
  ListEventSourceMappingsCommand,
  UpdateEventSourceMappingCommand,
} from '@aws-sdk/client-lambda';
import { createLogger } from '@/shared/core/logger';
import {
  AWS_REGION,
  OUTBOUND_WORKER_FUNCTION_NAME,
} from '@/shared/core/env';
import {
  MILLISECONDS_PER_SECOND,
  STATE_ATTRIBUTE_EXPIRES_AT,
  STATE_ATTRIBUTE_OWNER_ID,
  STATE_PK_LOCK,
  STATE_SK_WORKER,
  WORKER_DAEMON_OWNER_PREFIX,
} from '@/shared/core/constants';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';
import type { StateRepository } from '@/shared/state/state-repository';

const SUPERVISOR_NAME = 'workerSupervisor';
const SUPERVISOR_APPLIED = 'Event source do worker ajustado';
const MAPPING_STATE_ENABLED = 'Enabled';
const MAPPING_STATE_DISABLED = 'Disabled';

const log = createLogger(SUPERVISOR_NAME);

export interface EventSourceMapping {
  readonly uuid: string;
  readonly state: string;
}

export interface WorkerSupervisorPort {
  listMappings(functionName: string): Promise<readonly EventSourceMapping[]>;
  setEnabled(uuid: string, enabled: boolean): Promise<void>;
}

export interface WorkerSupervisorDependencies {
  readonly state: StateRepository;
  readonly mappings: WorkerSupervisorPort;
  readonly functionName: string;
  readonly now?: () => number;
}

export interface WorkerSupervisorResult {
  readonly daemonActive: boolean;
  readonly changed: number;
}

class AwsEventSourceMappingPort implements WorkerSupervisorPort {
  private readonly client = new LambdaClient({ region: AWS_REGION });

  async listMappings(functionName: string): Promise<readonly EventSourceMapping[]> {
    const result = await this.client.send(
      new ListEventSourceMappingsCommand({ FunctionName: functionName }),
    );
    const mappings = result.EventSourceMappings ?? [];
    const items: EventSourceMapping[] = [];
    for (const mapping of mappings) {
      const uuid = mapping.UUID;
      const state = mapping.State;
      const hasUuid = uuid !== undefined;
      const hasState = state !== undefined;
      const isComplete = hasUuid && hasState;
      if (isComplete) {
        items.push({ uuid, state });
      }
    }
    return items;
  }

  async setEnabled(uuid: string, enabled: boolean): Promise<void> {
    await this.client.send(
      new UpdateEventSourceMappingCommand({
        UUID: uuid,
        Enabled: enabled,
      }),
    );
  }
}

function isSettledState(state: string): boolean {
  const isEnabled = state === MAPPING_STATE_ENABLED;
  const isDisabled = state === MAPPING_STATE_DISABLED;
  const isSettled = isEnabled || isDisabled;
  return isSettled;
}

export async function runWorkerSupervisor(
  dependencies: WorkerSupervisorDependencies,
): Promise<WorkerSupervisorResult> {
  const now = dependencies.now ?? Date.now;
  const nowSeconds = Math.floor(now() / MILLISECONDS_PER_SECOND);
  const lock = await dependencies.state.get(STATE_PK_LOCK, STATE_SK_WORKER);
  const owner = lock?.value[STATE_ATTRIBUTE_OWNER_ID];
  const expiresAt = lock?.value[STATE_ATTRIBUTE_EXPIRES_AT];
  const isOwnerString = typeof owner === 'string';
  const isDaemonOwner = isOwnerString ? owner.startsWith(WORKER_DAEMON_OWNER_PREFIX) : false;
  const isExpirationNumber = typeof expiresAt === 'number';
  const isExpirationFuture = isExpirationNumber ? expiresAt > nowSeconds : false;
  const isLockValid = isExpirationNumber && isExpirationFuture;
  const daemonActive = isDaemonOwner && isLockValid;
  const shouldEnableLambda = !daemonActive;
  const mappings = await dependencies.mappings.listMappings(dependencies.functionName);
  let changed = 0;
  for (const mapping of mappings) {
    const isSettled = isSettledState(mapping.state);
    const isNotSettled = !isSettled;
    if (isNotSettled) {
      continue;
    }
    const isEnabled = mapping.state === MAPPING_STATE_ENABLED;
    const isWrongState = isEnabled !== shouldEnableLambda;
    const isCorrectState = !isWrongState;
    if (isCorrectState) {
      continue;
    }
    await dependencies.mappings.setEnabled(mapping.uuid, shouldEnableLambda);
    changed += 1;
  }
  const hasChanges = changed > 0;
  if (hasChanges) {
    log.info(SUPERVISOR_APPLIED, { daemonActive, changed });
  }
  return { daemonActive, changed };
}

const stateRepository = new DynamoStateRepository();
const mappings = new AwsEventSourceMappingPort();

export const handler = async (): Promise<WorkerSupervisorResult> =>
  runWorkerSupervisor({
    state: stateRepository,
    mappings,
    functionName: OUTBOUND_WORKER_FUNCTION_NAME,
  });
