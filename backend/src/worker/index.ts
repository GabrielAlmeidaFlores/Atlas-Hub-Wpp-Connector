import type { SQSBatchItemFailure, SQSEvent, SQSRecord } from 'aws-lambda';
import { randomInt as cryptoRandomInt } from 'node:crypto';
import { createLogger } from '@/shared/core/logger';
import { sleep } from '@/shared/core/sleep';
import { ConnectionService } from '@/shared/connection/connection-service';
import { DynamoEndpointRepository } from '@/shared/endpoints/dynamo-repository';
import { EndpointService } from '@/shared/endpoints/service';
import { WebhookQueue } from '@/shared/webhooks/queue';
import { WebhookService } from '@/shared/webhooks/service';
import {
  ACK_DRAIN_MS,
  MILLISECONDS_PER_SECOND,
  WORKER_LOCK_RETRY_SECONDS,
  SEND_POLICY_PK,
  SEND_POLICY_SEND_COUNT_SK,
  SEND_POLICY_SEND_COUNT_TTL_SECONDS,
} from '@/shared/core/constants';
import { queuePayloadSchema } from '@/shared/messages/schemas';
import { DynamoJobRepository } from '@/shared/messages/dynamo-job-repository';
import type { JobRepository } from '@/shared/messages/job-repository';
import { OutboundQueue } from '@/shared/queue/outbound-queue';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';
import type { StateRepository } from '@/shared/state/state-repository';
import { processInboundMessages } from '@/shared/webhooks/inbound-service';
import { whatsAppProvider } from '@/providers/whatsapp';
import type {
  WhatsAppIncomingMessage,
  WhatsAppMessageUpdate,
  WhatsAppProvider,
  WhatsAppSocket,
} from '@/providers/whatsapp/types';
import { UnreadTracker } from '@/worker/whatsapp/unread-tracker';
import { workerConfig, type WorkerConfig } from '@/worker/config';
import { isTerminalJob, processJob } from '@/worker/queue/processor';
import { applyMessageAck } from '@/worker/delivery/ack-service';
import { recordHeartbeat } from '@/worker/state/heartbeat';
import { readNextAllowedAt, saveNextAllowedAt } from '@/worker/state/pacing';
import { sampleCooldown } from '@/worker/whatsapp/human-timing';
import { acquireWorkerLock, releaseWorkerLock } from '@/worker/state/worker-lock';

const WORKER_NAME = 'worker';
const LOCK_UNAVAILABLE = 'Worker lock indisponível';
const NOT_READY = 'WhatsApp não pareado para processar fila';
const INVALID_PAYLOAD = 'Payload de fila inválido';
const JOB_NOT_FOUND = 'Job não encontrado para mensagem da fila';
const WORKER_CLOSE_FAILED = 'Falha ao fechar socket do worker';
const WORKER_CREDENTIALS_SAVE_FAILED = 'Falha ao salvar credenciais do worker';
const OUTCOME_RETRY = 'RETRY';
const OUTCOME_SENT = 'SENT';
const ACK_PROCESS_FAILED = 'Falha ao processar ACK no worker';

function errorMessage(error: unknown): string {
  const isError = error instanceof Error;
  return isError ? error.message : String(error);
}
const WORKER_FAILED = 'Falha inesperada no worker';

const log = createLogger(WORKER_NAME);
const DEFAULT_NOW = (): number => Date.now();
const DEFAULT_RANDOM_INT = (min: number, max: number): number => cryptoRandomInt(min, max + 1);
const DEFAULT_SLEEP = sleep;

export interface WorkerDependencies {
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

function parseRecord(record: SQSRecord): string | null {
  try {
    const parsed = JSON.parse(record.body) as unknown;
    const result = queuePayloadSchema.safeParse(parsed);
    return result.success ? result.data.messageId : null;
  } catch {
    return null;
  }
}

function failure(record: SQSRecord): SQSBatchItemFailure {
  return { itemIdentifier: record.messageId };
}

function allFailures(event: SQSEvent): SQSBatchItemFailure[] {
  return event.Records.map(failure);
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

export function createWorkerHandler(
  dependencies: WorkerDependencies,
): (event: SQSEvent) => Promise<{ readonly batchItemFailures: readonly SQSBatchItemFailure[] }> {
  return async (
    event: SQSEvent,
  ): Promise<{ readonly batchItemFailures: readonly SQSBatchItemFailure[] }> => {
    const now = dependencies.now ?? DEFAULT_NOW;
    const randomInt = dependencies.randomInt ?? DEFAULT_RANDOM_INT;
    const sleep = dependencies.sleep ?? DEFAULT_SLEEP;
    const lock = await acquireWorkerLock(dependencies.state, now());
    const isLockUnavailable = !lock;
    if (isLockUnavailable) {
      log.warn(LOCK_UNAVAILABLE);
      await sleep(WORKER_LOCK_RETRY_SECONDS * MILLISECONDS_PER_SECOND);
      return { batchItemFailures: allFailures(event) };
    }

    let socket: WhatsAppSocket | undefined;
    try {
      await recordHeartbeat(dependencies.state, now());
      const isReady = await dependencies.connections.isReady();
      const isNotReady = !isReady;
      if (isNotReady) {
        log.warn(NOT_READY);
        return { batchItemFailures: allFailures(event) };
      }

      const authState = await dependencies.provider.loadAuthState(dependencies.state);
      socket = dependencies.provider.connect(authState);

      const pendingInbound: Promise<number>[] = [];
      const onUpsert = (messages: readonly WhatsAppIncomingMessage[]): void => {
        dependencies.unread.addMessages(messages);
        const webhooks = dependencies.webhooks;
        const isWebhooksMissing = webhooks === undefined;
        if (isWebhooksMissing) return;
        const inboundTask = processInboundMessages(
          { state: dependencies.state, webhooks, now },
          messages,
        );
        pendingInbound.push(inboundTask);
      };
      socket.onMessagesUpsert(onUpsert);
      const pendingAcks: WhatsAppMessageUpdate[] = [];
      const handleAcks = (updates: readonly WhatsAppMessageUpdate[]): void => {
        pendingAcks.push(...updates);
      };
      socket.onMessagesUpdate(handleAcks);
      await socket.waitForOpen();

      const failures: SQSBatchItemFailure[] = [];
      let hasSentMessage = false;
      for (const record of event.Records) {
        const messageId = parseRecord(record);
        const isPayloadInvalid = messageId === null;
        if (isPayloadInvalid) {
          log.warn(INVALID_PAYLOAD, { sqsMessageId: record.messageId });
          await dependencies.queue.delete(record.receiptHandle);
          continue;
        }

        const job = await dependencies.jobs.findById(messageId);
        const isJobMissing = job === null;
        if (isJobMissing) {
          log.warn(JOB_NOT_FOUND, { messageId });
          await dependencies.queue.delete(record.receiptHandle);
          continue;
        }

        const isTerminal = isTerminalJob(job);
        if (isTerminal) {
          await dependencies.queue.delete(record.receiptHandle);
          continue;
        }

        const nextAllowedAt = await readNextAllowedAt(dependencies.state);
        const waitMs = nextAllowedAt - now();
        const mustWait = waitMs > 0;
        if (mustWait) {
          await sleep(waitMs);
        }

        const outcome = await processJob(
          {
            jobs: dependencies.jobs,
            connections: dependencies.connections,
            unread: dependencies.unread,
            config: dependencies.config,
            ...(dependencies.webhooks === undefined ? {} : { webhooks: dependencies.webhooks }),
            now,
            randomInt,
            sleep,
          },
          job,
          socket,
        );
        const shouldRetry = outcome === OUTCOME_RETRY;
        if (shouldRetry) {
          await scheduleCooldown(dependencies.state, randomInt, 0, now());
          failures.push(failure(record));
          continue;
        }

        await dependencies.queue.delete(record.receiptHandle);
        const isSent = outcome === OUTCOME_SENT;
        hasSentMessage = hasSentMessage || isSent;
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
        }
      }

      const shouldDrainAcks = hasSentMessage;
      if (shouldDrainAcks) {
        await sleep(ACK_DRAIN_MS);
      }
      const ackDependencies = {
        jobs: dependencies.jobs,
        ...(dependencies.webhooks === undefined ? {} : { webhooks: dependencies.webhooks }),
        now,
      };
      const applyAck = (update: WhatsAppMessageUpdate): Promise<void> =>
        applyMessageAck(ackDependencies, update);
      const ackResults = await Promise.allSettled(pendingAcks.map(applyAck));
      for (const result of ackResults) {
        const isRejected = result.status === 'rejected';
        if (isRejected) {
          log.warn(ACK_PROCESS_FAILED, { error: errorMessage(result.reason) });
        }
      }
      await Promise.allSettled(pendingInbound);

      return { batchItemFailures: failures };
    } catch (error) {
      log.error(WORKER_FAILED, error);
      return { batchItemFailures: allFailures(event) };
    } finally {
      try {
        await socket?.saveCredentials();
      } catch (error) {
        log.warn(WORKER_CREDENTIALS_SAVE_FAILED, { error: errorMessage(error) });
      }
      try {
        await socket?.close();
      } catch (error) {
        log.warn(WORKER_CLOSE_FAILED, { error: errorMessage(error) });
      }
      await releaseWorkerLock(dependencies.state);
    }
  };
}

const stateRepository = new DynamoStateRepository();
const endpointService = new EndpointService(new DynamoEndpointRepository(), stateRepository);
const webhookService = new WebhookService(
  endpointService,
  WebhookQueue.create(),
  Date.now,
  stateRepository,
);

export const handler = createWorkerHandler({
  state: stateRepository,
  jobs: new DynamoJobRepository(),
  queue: OutboundQueue.create(),
  connections: new ConnectionService(stateRepository),
  unread: new UnreadTracker(),
  config: workerConfig,
  provider: whatsAppProvider,
  webhooks: webhookService,
});
