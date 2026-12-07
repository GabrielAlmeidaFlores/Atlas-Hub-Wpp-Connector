import {
  CONNECTION_STATUS_CONNECTED,
  CONNECTION_STATUS_PAIRED,
  EMPTY_STRING,
  SEND_POLICY_PK,
} from '@/shared/core/constants';
import { ConnectionService } from '@/shared/connection/connection-service';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';

const COUNTERS_CLEARED = 'Contadores de quota removidos.';
const POLICY_RESET = 'Política de envio reiniciada; warm-up será aplicado novamente.';
const READY_SKIPPED = 'Conexão não está pronta; apenas os contadores foram limpos.';
const ERROR_PREFIX = 'Erro no reset da política de envio:';

function writeLine(message: string): void {
  process.stdout.write(`${message}\n`);
}

function isReady(status: string): boolean {
  const isPaired = status === CONNECTION_STATUS_PAIRED;
  const isConnected = status === CONNECTION_STATUS_CONNECTED;
  const isReadyStatus = isPaired || isConnected;
  return isReadyStatus;
}

async function main(): Promise<void> {
  const state = new DynamoStateRepository();
  const connections = new ConnectionService(state);
  const deleted = await state.deleteByPk(SEND_POLICY_PK);
  writeLine(`${COUNTERS_CLEARED} registros=${deleted}`);
  const status = await connections.getStatus();
  const isConnectionReady = isReady(status.status);
  const isNotReady = !isConnectionReady;
  if (isNotReady) {
    writeLine(READY_SKIPPED);
    return;
  }

  const now = new Date().toISOString();
  await connections.setStatus(status.status, {
    pairedAt: now,
    warmupCompletedAt: EMPTY_STRING,
    reconnectedAt: now,
  });
  writeLine(POLICY_RESET);
  writeLine(`status=${status.status} pairedAt=${now}`);
}

const handleError = (error: unknown): void => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${ERROR_PREFIX} ${message}\n`);
  process.exitCode = 1;
};

void main().catch(handleError);
