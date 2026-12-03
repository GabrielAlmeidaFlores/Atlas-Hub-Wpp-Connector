import { delayCancellable } from '@/shared/core/delay';
import { whatsAppProvider } from '@/providers/whatsapp';
import {
  WHATSAPP_CONNECTION_CLOSE,
  WHATSAPP_CONNECTION_OPEN,
  WHATSAPP_DISCONNECT_LOGGED_OUT,
  WHATSAPP_DISCONNECT_RESTART_REQUIRED,
  type WhatsAppConnectionUpdate,
  type WhatsAppProvider,
  type WhatsAppSocket,
} from '@/providers/whatsapp/types';
import {
  CONNECTION_STATUS_LOGGED_OUT,
  CONNECTION_STATUS_PAIRED,
  CONNECTION_STATUS_PAIRING,
  CONNECTION_STATUS_UNPAIRED,
  MILLISECONDS_PER_SECOND,
  PAIRING_LOCK_OWNER,
  PAIRING_LOCK_TTL_SECONDS,
  PAIRING_TIMEOUT_MS,
  QR_TTL_MS,
  SOCKET_LOCK_TTL_SECONDS,
  STATE_PK_LOCK,
  STATE_PK_PAIRING,
  STATE_SK_PAIRING,
  STATE_SK_QR,
  STATE_SK_SOCKET,
} from '@/shared/core/constants';
import { createLogger } from '@/shared/core/logger';
import { ConnectionService } from '@/shared/connection/connection-service';
import type { ConnectionStatus } from '@/shared/connection/types';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';
import type { StateRepository } from '@/shared/state/state-repository';

const PAIRING_WORKER_NAME = 'pairingWorker';
const PAIRING_FAILED = 'Falha no pareamento';
const PAIRING_LOCKED_MESSAGE = 'Pareamento já em andamento';
const SOCKET_LOCKED_MESSAGE = 'Socket já em uso';
const SOCKET_CLOSE_FAILED = 'Falha ao fechar socket';

const log = createLogger(PAIRING_WORKER_NAME);

function errorMessage(error: unknown): string {
  const isError = error instanceof Error;
  return isError ? error.message : String(error);
}

async function closeSocketIfDefined(socket: WhatsAppSocket | undefined): Promise<void> {
  const isSocketMissing = socket === undefined;
  if (isSocketMissing) {
    return;
  }
  try {
    await socket.close();
  } catch (error) {
    log.warn(SOCKET_CLOSE_FAILED, { error: errorMessage(error) });
  }
}

export interface PairingWorkerDependencies {
  readonly state: StateRepository;
  readonly connections: ConnectionService;
  readonly provider: WhatsAppProvider;
  readonly now?: () => number;
  readonly timeoutMs?: number;
}

export function createPairingWorker(dependencies: PairingWorkerDependencies): () => Promise<void> {
  return async (): Promise<void> => {
    const now = dependencies.now ?? Date.now;
    const timeoutMs = dependencies.timeoutMs ?? PAIRING_TIMEOUT_MS;
    const nowMs = now();
    const nowSeconds = Math.floor(nowMs / MILLISECONDS_PER_SECOND);

    const pairingLock = await dependencies.state.acquireLock({
      pk: STATE_PK_LOCK,
      sk: STATE_SK_PAIRING,
      ownerId: PAIRING_LOCK_OWNER,
      now: nowSeconds,
      expiresAt: nowSeconds + PAIRING_LOCK_TTL_SECONDS,
    });
    const isPairingLocked = !pairingLock;
    if (isPairingLocked) {
      log.warn(PAIRING_LOCKED_MESSAGE);
      return;
    }

    const socketLock = await dependencies.state.acquireLock({
      pk: STATE_PK_LOCK,
      sk: STATE_SK_SOCKET,
      ownerId: PAIRING_LOCK_OWNER,
      now: nowSeconds,
      expiresAt: nowSeconds + SOCKET_LOCK_TTL_SECONDS,
    });
    const isSocketLocked = !socketLock;
    if (isSocketLocked) {
      log.warn(SOCKET_LOCKED_MESSAGE);
      await dependencies.state.releaseLock(STATE_PK_LOCK, STATE_SK_PAIRING, PAIRING_LOCK_OWNER);
      return;
    }

    let socket: WhatsAppSocket | undefined;
    let timeout: ReturnType<typeof delayCancellable> | undefined;
    let isFinished = false;

    try {
      await dependencies.connections.setStatus(CONNECTION_STATUS_PAIRING);

      let resolveCompletion: ((status: ConnectionStatus) => void) | undefined;
      const completionExecutor = (resolve: (status: ConnectionStatus) => void): void => {
        resolveCompletion = resolve;
      };
      const completion = new Promise<ConnectionStatus>(completionExecutor);
      const finish = (status: ConnectionStatus): void => {
        const isAlreadyFinished = isFinished;
        if (isAlreadyFinished) {
          return;
        }
        const resolve = resolveCompletion;
        const hasResolve = resolve !== undefined;
        if (hasResolve) {
          isFinished = true;
          resolve(status);
        }
      };

      const authState = await dependencies.provider.loadAuthState(dependencies.state);

      function handleConnectionError(error: unknown): void {
        log.warn(PAIRING_FAILED, { error: errorMessage(error) });
      }

      function handleConnectionUpdate(update: WhatsAppConnectionUpdate): void {
        const isAlreadyFinished = isFinished;
        if (isAlreadyFinished) {
          return;
        }
        void onConnectionUpdate(update).catch(handleConnectionError);
      }

      function attachSocket(nextSocket: WhatsAppSocket): void {
        socket = nextSocket;
        const handleUpdate = (update: WhatsAppConnectionUpdate): void => {
          const isCurrentSocket = socket === nextSocket;
          const isStaleSocket = !isCurrentSocket;
          if (isStaleSocket) {
            return;
          }
          handleConnectionUpdate(update);
        };
        nextSocket.onConnectionUpdate(handleUpdate);
      }

      async function restartSocket(): Promise<void> {
        await authState.saveCreds();
        const nextSocket = dependencies.provider.connect(authState);
        attachSocket(nextSocket);
      }

      async function onConnectionUpdate(update: WhatsAppConnectionUpdate): Promise<void> {
        const qr = update.qr;
        const hasQr = qr !== undefined;
        if (hasQr) {
          const expiresAt = new Date(now() + QR_TTL_MS).toISOString();
          await dependencies.connections.setStatus(CONNECTION_STATUS_PAIRING);
          await dependencies.connections.setQr(qr, expiresAt);
          return;
        }

        const connection = update.connection;
        const isOpen = connection === WHATSAPP_CONNECTION_OPEN;
        if (isOpen) {
          const phone = socket?.getPhoneNumber();
          const hasPhone = phone !== undefined;
          await authState.saveCreds();
          await dependencies.connections.setStatus(CONNECTION_STATUS_PAIRED, {
            lastConnectedAt: new Date().toISOString(),
            ...(hasPhone ? { phone } : {}),
          });
          await dependencies.state.delete(STATE_PK_PAIRING, STATE_SK_QR);
          finish(CONNECTION_STATUS_PAIRED);
          return;
        }

        const isClose = connection === WHATSAPP_CONNECTION_CLOSE;
        if (isClose) {
          const isRestartRequired =
            update.disconnectReason === WHATSAPP_DISCONNECT_RESTART_REQUIRED;
          if (isRestartRequired) {
            await restartSocket();
            return;
          }
          const isLoggedOut = update.disconnectReason === WHATSAPP_DISCONNECT_LOGGED_OUT;
          const nextStatus = isLoggedOut
            ? CONNECTION_STATUS_LOGGED_OUT
            : CONNECTION_STATUS_UNPAIRED;
          await dependencies.connections.setStatus(nextStatus);
          await dependencies.state.delete(STATE_PK_PAIRING, STATE_SK_QR);
          finish(nextStatus);
        }
      }

      attachSocket(dependencies.provider.connect(authState));

      const timeoutValue = (): ConnectionStatus => CONNECTION_STATUS_UNPAIRED;
      timeout = delayCancellable(timeoutMs);
      const timeoutPromise = timeout.delay.then(timeoutValue);
      const result = await Promise.race([completion, timeoutPromise]);
      const isTimedOut = result === CONNECTION_STATUS_UNPAIRED;
      if (isTimedOut) {
        await dependencies.connections.setStatus(CONNECTION_STATUS_UNPAIRED);
        await dependencies.state.delete(STATE_PK_PAIRING, STATE_SK_QR);
      }
    } catch (error) {
      log.error(PAIRING_FAILED, error);
      await dependencies.connections.setStatus(CONNECTION_STATUS_UNPAIRED);
    } finally {
      isFinished = true;
      timeout?.cancel();
      await closeSocketIfDefined(socket);
      await dependencies.state.releaseLock(STATE_PK_LOCK, STATE_SK_SOCKET, PAIRING_LOCK_OWNER);
      await dependencies.state.releaseLock(STATE_PK_LOCK, STATE_SK_PAIRING, PAIRING_LOCK_OWNER);
    }
  };
}

export const handler = createPairingWorker({
  state: new DynamoStateRepository(),
  connections: new ConnectionService(new DynamoStateRepository()),
  provider: whatsAppProvider,
});
