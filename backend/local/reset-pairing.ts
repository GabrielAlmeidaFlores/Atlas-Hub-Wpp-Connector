import {
  CONNECTION_STATUS_CONNECTED,
  CONNECTION_STATUS_PAIRED,
  MILLISECONDS_PER_SECOND,
  STATE_ATTRIBUTE_EXPIRES_AT,
  STATE_PK_LOCK,
  STATE_SK_PAIRING,
  STATE_SK_SOCKET,
} from '@/shared/core/constants';
import { ConnectionService } from '@/shared/connection/connection-service';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';
import type { StateRecord } from '@/shared/state/types';

const RESET_MESSAGE = 'Pareamento local resetado.';
const CONNECTED_MESSAGE = 'Conexão ativa; pareamento não foi resetado.';
const ACTIVE_MESSAGE = 'Pareamento em andamento; use --force para resetar mesmo assim.';
const ERROR_MESSAGE = 'Falha ao resetar pareamento local.';
const FORCE_FLAG = '--force';

const state = new DynamoStateRepository();
const connections = new ConnectionService(state);

function readLockExpiresAt(record: StateRecord | null): number {
  const isRecordMissing = record === null;
  if (isRecordMissing) {
    return 0;
  }
  const raw = record.value[STATE_ATTRIBUTE_EXPIRES_AT];
  const value = typeof raw === 'number' ? raw : Number(raw);
  const isValueValid = Number.isFinite(value);
  return isValueValid ? value : 0;
}

async function main(): Promise<void> {
  const status = await connections.getStatus();
  const isConnected =
    status.status === CONNECTION_STATUS_CONNECTED || status.status === CONNECTION_STATUS_PAIRED;
  if (isConnected) {
    console.log(CONNECTED_MESSAGE);
    process.exitCode = 1;
    return;
  }

  const nowSeconds = Math.floor(Date.now() / MILLISECONDS_PER_SECOND);
  const pairingLock = await state.get(STATE_PK_LOCK, STATE_SK_PAIRING);
  const socketLock = await state.get(STATE_PK_LOCK, STATE_SK_SOCKET);
  const hasLiveLock =
    readLockExpiresAt(pairingLock) > nowSeconds || readLockExpiresAt(socketLock) > nowSeconds;
  const isForced = process.argv.includes(FORCE_FLAG);
  const isNotForced = !isForced;
  const shouldRefuse = hasLiveLock && isNotForced;
  if (shouldRefuse) {
    console.log(ACTIVE_MESSAGE);
    process.exitCode = 1;
    return;
  }

  await state.delete(STATE_PK_LOCK, STATE_SK_PAIRING);
  await state.delete(STATE_PK_LOCK, STATE_SK_SOCKET);
  await connections.clearPairing();
  console.log(RESET_MESSAGE);
}

const handleError = (error: unknown): void => {
  const isError = error instanceof Error;
  const message = isError ? error.message : String(error);
  console.error(ERROR_MESSAGE, message);
  process.exitCode = 1;
};

void main().catch(handleError);
