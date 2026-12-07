import {
  CONNECTION_STATUS_CONNECTED,
  CONNECTION_STATUS_PAIRED,
  EMPTY_STRING,
} from '@/shared/core/constants';
import { ConnectionService } from '@/shared/connection/connection-service';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';

const READY_SKIPPED = 'Conexão não está pronta; backfill ignorado.';
const ALREADY_SET = 'Política de envio já possui data de pareamento.';
const BACKFILLED = 'Política de envio backfillada.';
const ERROR_PREFIX = 'Erro no backfill da política de envio:';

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
  const status = await connections.getStatus();
  const pairedAt = status.pairedAt;
  const hasPairedAt = pairedAt !== undefined && pairedAt.length > 0;
  if (hasPairedAt) {
    writeLine(ALREADY_SET);
    return;
  }
  const isConnectionReady = isReady(status.status);
  const isNotReady = !isConnectionReady;
  if (isNotReady) {
    writeLine(READY_SKIPPED);
    return;
  }

  const now = new Date().toISOString();
  const nextPairedAt = status.lastConnectedAt ?? now;
  await connections.setStatus(status.status, {
    pairedAt: nextPairedAt,
    warmupCompletedAt: nextPairedAt,
    reconnectedAt: EMPTY_STRING,
  });
  writeLine(BACKFILLED);
  writeLine(`status=${status.status} pairedAt=${nextPairedAt}`);
}

const handleError = (error: unknown): void => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${ERROR_PREFIX} ${message}\n`);
  process.exitCode = 1;
};

void main().catch(handleError);
