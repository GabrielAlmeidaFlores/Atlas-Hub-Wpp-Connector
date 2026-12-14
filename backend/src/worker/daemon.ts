import { randomInt as cryptoRandomInt, randomUUID } from 'node:crypto';
import { createLogger } from '@/shared/core/logger';
import { sleep } from '@/shared/core/sleep';
import {
  MILLISECONDS_PER_SECOND,
  SEND_POLICY_PK,
  SEND_POLICY_SEND_COUNT_SK,
  SEND_POLICY_SEND_COUNT_TTL_SECONDS,
  MESSAGE_STATUS_UNKNOWN,
  STATE_ATTRIBUTE_CREATED_AT,
  STATE_ATTRIBUTE_EXPIRES_AT,
  STATE_ATTRIBUTE_OWNER_ID,
  STATE_PK_LOCK,
  STATE_SK_WORKER,
  WORKER_DAEMON_OWNER_PREFIX,
  WORKER_LOCK_TTL_SECONDS,
} from '@/shared/core/constants';
import type { ConnectionService } from '@/shared/connection/connection-service';
import type { JobRepository } from '@/shared/messages/job-repository';
import type { OutboundQueue } from '@/shared/queue/outbound-queue';
import type { StateRepository } from '@/shared/state/state-repository';
import type { WebhookService } from '@/shared/webhooks/service';
import { processInboundMessages } from '@/shared/webhooks/inbound-service';
import {
  WHATSAPP_CONNECTION_CLOSE,
  type WhatsAppConnectionUpdate,
  type WhatsAppIncomingMessage,
  type WhatsAppMessageUpdate,
  type WhatsAppProvider,
  type WhatsAppSocket,
} from '@/providers/whatsapp/types';
import { applyMessageAck } from '@/worker/delivery/ack-service';
import { isTerminalJob, processJob, type ProcessOutcome } from '@/worker/queue/processor';
import { recordHeartbeat } from '@/worker/state/heartbeat';
import { readNextAllowedAt, saveNextAllowedAt } from '@/worker/state/pacing';
import { acquireWorkerLock, releaseWorkerLock } from '@/worker/state/worker-lock';
import { sampleCooldown } from '@/worker/whatsapp/human-timing';
import type { UnreadTracker } from '@/worker/whatsapp/unread-tracker';
import type { WorkerConfig } from '@/worker/config';

const DAEMON_NAME = 'workerDaemon';
const DAEMON_LOCK_UNAVAILABLE = 'Worker lock indisponível; outra instância está ativa';
const DAEMON_LOCK_LOST = 'Worker lock perdido; encerrando daemon';
const DAEMON_SOCKET_CLOSE_FAILED = 'Falha ao fechar socket do daemon';
const DAEMON_CREDENTIALS_SAVE_FAILED = 'Falha ao salvar credenciais do daemon';
const DAEMON_ACK_FAILED = 'Falha ao processar ACK';
const DAEMON_PROCESS_FAILED = 'Falha ao processar job no daemon';
const DAEMON_CONNECTED = 'Daemon do worker conectado ao WhatsApp';
const DAEMON_CONNECTION_CLOSED =
  'Conexão do daemon encerrada; o supervisor deve reiniciar o processo';
const HEARTBEAT_INTERVAL_MS = 30_000;
const LOCK_RENEW_INTERVAL_MS = (WORKER_LOCK_TTL_SECONDS * MILLISECONDS_PER_SECOND) / 2;
const OUTCOME_RETRY: ProcessOutcome = 'RETRY';
const OUTCOME_SENT: ProcessOutcome = 'SENT';

const log = createLogger(DAEMON_NAME);
const DEFAULT_NOW = (): number => Date.now();
const DEFAULT_RANDOM_INT = (min: number, max: number): number => cryptoRandomInt(min, max + 1);
const DEFAULT_SLEEP = sleep;

export interface WorkerDaemonDependencies {
  readonly state: StateRepository;
  readonly jobs: JobRepository;
  readonly queue: OutboundQueue;
  readonly connections: ConnectionService;
  readonly unread: UnreadTracker;
  readonly config: WorkerConfig;
  readonly provider: WhatsAppProvider;
  readonly webhooks?: WebhookService;
  readonly now?: () => number;
  readonly randomInt?: (min: number, max: number) => number;
  readonly sleep?: (ms: number) => Promise<void>;
}

function errorMessage(error: unknown): string {
  const isError = error instanceof Error;
  return isError ? error.message : String(error);
}

async function renewWorkerLock(
  state: StateRepository,
  nowMs: number,
  ownerId: string,
): Promise<boolean> {
  const record = await state.get(STATE_PK_LOCK, STATE_SK_WORKER);
  const isRecordMissing = record === null;
  if (isRecordMissing) {
    return false;
  }
  const owner = record.value[STATE_ATTRIBUTE_OWNER_ID];
  const isOwner = owner === ownerId;
  const isNotOwner = !isOwner;
  if (isNotOwner) {
    return false;
  }
  const nowSeconds = Math.floor(nowMs / MILLISECONDS_PER_SECOND);
  await state.put({
    pk: STATE_PK_LOCK,
    sk: STATE_SK_WORKER,
    value: {
      [STATE_ATTRIBUTE_OWNER_ID]: ownerId,
      [STATE_ATTRIBUTE_CREATED_AT]: nowSeconds,
      [STATE_ATTRIBUTE_EXPIRES_AT]: nowSeconds + WORKER_LOCK_TTL_SECONDS,
    },
  });
  return true;
}

async function scheduleCooldown(
  state: StateRepository,
  randomInt: (min: number, max: number) => number,
  sentCount: number,
  nowMs: number,
): Promise<void> {
  const cooldown = Math.ceil(sampleCooldown(randomInt, sentCount));
  await saveNextAllowedAt(state, nowMs + cooldown);
}

export async function runWorkerDaemon(
  dependencies: WorkerDaemonDependencies,
  signal?: AbortSignal,
): Promise<void> {
  const now = dependencies.now ?? DEFAULT_NOW;
  const randomInt = dependencies.randomInt ?? DEFAULT_RANDOM_INT;
  const sleepFn = dependencies.sleep ?? DEFAULT_SLEEP;
  const ownerId = `${WORKER_DAEMON_OWNER_PREFIX}-${randomUUID()}`;

  const hasLock = await acquireWorkerLock(dependencies.state, now(), ownerId);
  const isLockUnavailable = !hasLock;
  if (isLockUnavailable) {
    throw new Error(DAEMON_LOCK_UNAVAILABLE);
  }

  const hasWebhooks = dependencies.webhooks !== undefined;
  let socket: WhatsAppSocket | undefined;

  try {
    const authState = await dependencies.provider.loadAuthState(dependencies.state);
    const connectedSocket = dependencies.provider.connect(authState);
    socket = connectedSocket;

    const handleUpsert = (messages: readonly WhatsAppIncomingMessage[]): void => {
      dependencies.unread.addMessages(messages);
      const webhooks = dependencies.webhooks;
      const isWebhooksMissing = webhooks === undefined;
      if (isWebhooksMissing) return;
      void processInboundMessages({ state: dependencies.state, webhooks, now }, messages);
    };
    const handleAckError = (error: unknown): void => {
      log.warn(DAEMON_ACK_FAILED, { error: errorMessage(error) });
    };
    const handleAck = (update: WhatsAppMessageUpdate): void => {
      const ackDependencies = {
        jobs: dependencies.jobs,
        ...(hasWebhooks ? { webhooks: dependencies.webhooks } : {}),
        now,
      };
      void applyMessageAck(ackDependencies, update).catch(handleAckError);
    };
    const handleMessageUpdate = (updates: readonly WhatsAppMessageUpdate[]): void => {
      for (const update of updates) {
        handleAck(update);
      }
    };
    const connectionState = { closed: false };
    const handleConnectionUpdate = (update: WhatsAppConnectionUpdate): void => {
      const isClose = update.connection === WHATSAPP_CONNECTION_CLOSE;
      if (isClose) {
        connectionState.closed = true;
      }
    };
    connectedSocket.onMessagesUpsert(handleUpsert);
    connectedSocket.onMessagesUpdate(handleMessageUpdate);
    connectedSocket.onConnectionUpdate(handleConnectionUpdate);

    await connectedSocket.waitForOpen();
    log.info(DAEMON_CONNECTED);

    let lastHeartbeatAt = 0;
    let lastLockRenewAt = now();
    const isInitiallyAborted = signal?.aborted === true;
    const shouldStartDaemon = !isInitiallyAborted;
    let shouldContinueDaemon = shouldStartDaemon;

    while (shouldContinueDaemon) {
      const isAborted = signal?.aborted === true;
      shouldContinueDaemon = !isAborted;
      const isStopRequested = !shouldContinueDaemon;
      if (isStopRequested) {
        break;
      }
      const isConnectionClosed = connectionState.closed;
      if (isConnectionClosed) {
        log.warn(DAEMON_CONNECTION_CLOSED);
        break;
      }
      const nowMs = now();
      const shouldHeartbeat = nowMs - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS;
      if (shouldHeartbeat) {
        await recordHeartbeat(dependencies.state, nowMs);
        lastHeartbeatAt = nowMs;
      }
      const shouldRenewLock = nowMs - lastLockRenewAt >= LOCK_RENEW_INTERVAL_MS;
      if (shouldRenewLock) {
        const renewed = await renewWorkerLock(dependencies.state, nowMs, ownerId);
        const isLost = !renewed;
        if (isLost) {
          log.error(DAEMON_LOCK_LOST);
          break;
        }
        lastLockRenewAt = nowMs;
      }

      const message = await dependencies.queue.receiveOne();
      const isMessageMissing = message === null;
      if (isMessageMissing) {
        continue;
      }

      const job = await dependencies.jobs.findById(message.messageId);
      const isJobMissing = job === null;
      if (isJobMissing) {
        await dependencies.queue.delete(message.receiptHandle);
        continue;
      }
      const isTerminal = isTerminalJob(job) || job.status === MESSAGE_STATUS_UNKNOWN;
      if (isTerminal) {
        await dependencies.queue.delete(message.receiptHandle);
        continue;
      }

      const isReady = await dependencies.connections.isReady();
      const isNotReady = !isReady;
      if (isNotReady) {
        continue;
      }

      const nextAllowedAt = await readNextAllowedAt(dependencies.state);
      const waitMs = nextAllowedAt - now();
      const mustWait = waitMs > 0;
      if (mustWait) {
        await sleepFn(waitMs);
      }

      const handleProcessError = (error: unknown): ProcessOutcome => {
        log.error(DAEMON_PROCESS_FAILED, error);
        return OUTCOME_RETRY;
      };
      const outcome = await processJob(
        {
          jobs: dependencies.jobs,
          connections: dependencies.connections,
          unread: dependencies.unread,
          config: dependencies.config,
          ...(hasWebhooks ? { webhooks: dependencies.webhooks } : {}),
          now,
          randomInt,
          sleep: sleepFn,
        },
        job,
        connectedSocket,
      ).catch(handleProcessError);

      const shouldRetry = outcome === OUTCOME_RETRY;
      if (shouldRetry) {
        continue;
      }

      await dependencies.queue.delete(message.receiptHandle);
      const isSent = outcome === OUTCOME_SENT;
      const sentCount = isSent
        ? await dependencies.state.incrementCounter(
            SEND_POLICY_PK,
            SEND_POLICY_SEND_COUNT_SK,
            SEND_POLICY_SEND_COUNT_TTL_SECONDS,
          )
        : 0;
      await scheduleCooldown(dependencies.state, randomInt, sentCount, now());
      if (isSent) {
        await recordHeartbeat(dependencies.state, now());
        lastHeartbeatAt = now();
      }
    }
  } finally {
    const activeSocket = socket;
    const hasSocket = activeSocket !== undefined;
    if (hasSocket) {
      try {
        await activeSocket.saveCredentials();
      } catch (error) {
        log.warn(DAEMON_CREDENTIALS_SAVE_FAILED, { error: errorMessage(error) });
      }
      try {
        await activeSocket.close();
      } catch (error) {
        log.warn(DAEMON_SOCKET_CLOSE_FAILED, { error: errorMessage(error) });
      }
    }
    await releaseWorkerLock(dependencies.state, ownerId);
  }
}
