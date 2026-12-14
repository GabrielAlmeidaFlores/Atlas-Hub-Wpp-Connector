import { randomInt as cryptoRandomInt } from 'node:crypto';
import { createLogger } from '@/shared/core/logger';
import { sleep } from '@/shared/core/sleep';
import {
  ENDPOINT_WEBHOOK_EVENT_ACCEPTED,
  ENDPOINT_WEBHOOK_EVENT_FAILED,
  ENDPOINT_WEBHOOK_EVENT_SENT,
  WHATSAPP_GROUP_JID_SUFFIX,
  MESSAGE_ERROR_INVALID_RECIPIENT,
  MESSAGE_ERROR_INVALID_RECIPIENT_MESSAGE,
  MESSAGE_STATUS_ACCEPTED,
  MESSAGE_STATUS_DELIVERED,
  MESSAGE_STATUS_DELIVERY_UNKNOWN,
  MESSAGE_STATUS_FAILED,
  MESSAGE_STATUS_INVALID_RECIPIENT,
  MESSAGE_STATUS_READ,
  MESSAGE_STATUS_SENDING,
  MESSAGE_STATUS_SENT,
  MESSAGE_STATUS_SERVER_ACK,
  MESSAGE_STATUS_UNKNOWN,
  OUTBOUND_MAX_ATTEMPTS,
} from '@/shared/core/constants';
import type { ConnectionService } from '@/shared/connection/connection-service';
import type { JobRepository } from '@/shared/messages/job-repository';
import type { MessageJob } from '@/shared/messages/types';
import type { HumanBehaviorPort } from '@/worker/whatsapp/human-behavior';
import { executeHumanSend, InvalidRecipientError } from '@/worker/whatsapp/human-behavior';
import { toWhatsAppJid } from '@/worker/whatsapp/jid';
import { registerPendingSend } from '@/worker/delivery/pending-sends';
import type { UnreadTracker } from '@/worker/whatsapp/unread-tracker';
import type { WorkerConfig } from '@/worker/config';
import type { EndpointWebhookEvent } from '@/shared/endpoints/types';
import type { WebhookService } from '@/shared/webhooks/service';

const WORKER_NAME = 'workerProcessor';
const MESSAGE_TEXT_MISSING = 'Mensagem sem texto';
const PROVIDER_MESSAGE_MISSING = 'Provider não retornou messageId';
const SEND_ERROR = 'Erro ao enviar mensagem';
const MESSAGE_TEXT_MISSING_CODE = 'MESSAGE_TEXT_MISSING';
const OUTBOUND_MAX_ATTEMPTS_EXCEEDED = 'OUTBOUND_MAX_ATTEMPTS_EXCEEDED';
const OUTBOUND_MAX_ATTEMPTS_MESSAGE = 'Limite de tentativas de envio excedido';
const WEBHOOK_DISPATCH_FAILED = 'Falha ao disparar webhook';
const OUTCOME_SENT = 'SENT';
const OUTCOME_FAILED = 'FAILED';
const OUTCOME_RETRY = 'RETRY';
const OUTCOME_SKIPPED = 'SKIPPED';

const log = createLogger(WORKER_NAME);

function withoutErrorFields(job: MessageJob): MessageJob {
  const record: Record<string, unknown> = { ...job };
  delete record['errorCode'];
  delete record['errorMessage'];
  return record as unknown as MessageJob;
}

const DEFAULT_NOW = (): number => Date.now();
const DEFAULT_RANDOM_INT = (min: number, max: number): number => cryptoRandomInt(min, max + 1);
const DEFAULT_SLEEP = sleep;

export type ProcessOutcome =
  typeof OUTCOME_SENT | typeof OUTCOME_FAILED | typeof OUTCOME_RETRY | typeof OUTCOME_SKIPPED;

async function dispatchWebhookSafely(
  dependencies: ProcessorDependencies,
  job: MessageJob,
  event: EndpointWebhookEvent,
): Promise<void> {
  try {
    await dependencies.webhooks?.dispatch(job, event);
  } catch (error) {
    const isError = error instanceof Error;
    log.warn(WEBHOOK_DISPATCH_FAILED, {
      messageId: job.messageId,
      error: isError ? error.message : String(error),
    });
  }
}

export interface ProcessorDependencies {
  readonly jobs: JobRepository;
  readonly connections: ConnectionService;
  readonly unread: UnreadTracker;
  readonly config: WorkerConfig;
  readonly webhooks?: WebhookService;
  readonly now?: () => number;
  readonly randomInt?: (min: number, max: number) => number;
  readonly sleep?: (ms: number) => Promise<void>;
}

export async function processJob(
  dependencies: ProcessorDependencies,
  job: MessageJob,
  port: HumanBehaviorPort,
): Promise<ProcessOutcome> {
  const isSent = isTerminalJob(job);
  const isSending = job.status === MESSAGE_STATUS_SENDING;
  const isUnknown = job.status === MESSAGE_STATUS_UNKNOWN;
  const isTerminal = isSent || isSending || isUnknown;
  if (isTerminal) {
    if (isSending) {
      await dependencies.jobs.markUnknown(job.messageId, new Date().toISOString());
    }
    return OUTCOME_SKIPPED;
  }

  const isReady = await dependencies.connections.isReady();
  const isNotReady = !isReady;
  if (isNotReady) {
    return OUTCOME_RETRY;
  }

  const text = job.text ?? '';
  const hasText = text.length > 0;
  const isTextMissing = !hasText;
  if (isTextMissing) {
    const failedAt = new Date().toISOString();
    await dependencies.jobs.markFailed(
      job.messageId,
      { code: MESSAGE_TEXT_MISSING_CODE, message: MESSAGE_TEXT_MISSING },
      failedAt,
    );
    await dispatchWebhookSafely(
      dependencies,
      {
        ...job,
        status: MESSAGE_STATUS_FAILED,
        errorCode: MESSAGE_TEXT_MISSING_CODE,
        errorMessage: MESSAGE_TEXT_MISSING,
        updatedAt: failedAt,
      },
      ENDPOINT_WEBHOOK_EVENT_FAILED,
    );
    return OUTCOME_FAILED;
  }

  const now = dependencies.now ?? DEFAULT_NOW;
  const randomInt = dependencies.randomInt ?? DEFAULT_RANDOM_INT;
  const sleep = dependencies.sleep ?? DEFAULT_SLEEP;
  await dependencies.jobs.markProcessing(job.messageId, new Date(now()).toISOString());
  await dependencies.jobs.markSending(job.messageId, new Date(now()).toISOString());
  const attemptNumber = job.attempts + 1;

  const jid = toWhatsAppJid(job.to);
  const unreadKeys = dependencies.unread.takeForJid(jid, dependencies.config.maxUnreadKeysPerChat);

  try {
    const result = await executeHumanSend(port, {
      jid,
      text,
      unreadKeys,
      typingMaxTotalMs: dependencies.config.typingMaxTotalMs,
      readDelayMinMs: dependencies.config.readDelayMinMs,
      readDelayMaxMs: dependencies.config.readDelayMaxMs,
      presenceRefreshMs: dependencies.config.presenceRefreshMs,
      randomInt,
      sleep,
    });
    const providerMessageId = result.messageId;
    const hasProviderMessageId = providerMessageId.length > 0;
    const isProviderMessageIdMissing = !hasProviderMessageId;
    if (isProviderMessageIdMissing) {
      throw new Error(PROVIDER_MESSAGE_MISSING);
    }
    const acceptedAtMs = now();
    const acceptedAt = new Date(acceptedAtMs).toISOString();
    const isGroupRecipient = jid.endsWith(WHATSAPP_GROUP_JID_SUFFIX);
    if (isGroupRecipient) {
      await dependencies.jobs.markSent(job.messageId, providerMessageId, acceptedAt);
      await dispatchWebhookSafely(
        dependencies,
        {
          ...withoutErrorFields(job),
          status: MESSAGE_STATUS_SENT,
          attempts: attemptNumber,
          providerMessageId,
          updatedAt: acceptedAt,
        },
        ENDPOINT_WEBHOOK_EVENT_SENT,
      );
      return OUTCOME_SENT;
    }
    registerPendingSend(providerMessageId, job.messageId, acceptedAtMs);
    await dependencies.jobs.markAccepted(job.messageId, providerMessageId, acceptedAt);
    await dispatchWebhookSafely(
      dependencies,
      {
        ...withoutErrorFields(job),
        status: MESSAGE_STATUS_ACCEPTED,
        attempts: attemptNumber,
        providerMessageId,
        acceptedAt,
        updatedAt: acceptedAt,
      },
      ENDPOINT_WEBHOOK_EVENT_ACCEPTED,
    );
    return OUTCOME_SENT;
  } catch (error) {
    const isInvalidRecipient = error instanceof InvalidRecipientError;
    if (isInvalidRecipient) {
      const invalidAt = new Date(now()).toISOString();
      const invalidError = {
        code: MESSAGE_ERROR_INVALID_RECIPIENT,
        message: MESSAGE_ERROR_INVALID_RECIPIENT_MESSAGE,
      };
      await dependencies.jobs.markInvalidRecipient(job.messageId, invalidError, invalidAt);
      await dispatchWebhookSafely(
        dependencies,
        {
          ...job,
          status: MESSAGE_STATUS_INVALID_RECIPIENT,
          attempts: attemptNumber,
          errorCode: invalidError.code,
          errorMessage: invalidError.message,
          updatedAt: invalidAt,
        },
        ENDPOINT_WEBHOOK_EVENT_FAILED,
      );
      return OUTCOME_FAILED;
    }
    const isError = error instanceof Error;
    const message = isError ? error.message : String(error);
    log.warn(SEND_ERROR, { messageId: job.messageId, error: message });
    const failedAt = new Date(now()).toISOString();
    const hasReachedMaxAttempts = attemptNumber >= OUTBOUND_MAX_ATTEMPTS;
    if (hasReachedMaxAttempts) {
      await dependencies.jobs.markFailed(
        job.messageId,
        { code: OUTBOUND_MAX_ATTEMPTS_EXCEEDED, message: OUTBOUND_MAX_ATTEMPTS_MESSAGE },
        failedAt,
      );
      await dispatchWebhookSafely(
        dependencies,
        {
          ...job,
          status: MESSAGE_STATUS_FAILED,
          attempts: attemptNumber,
          errorCode: OUTBOUND_MAX_ATTEMPTS_EXCEEDED,
          errorMessage: OUTBOUND_MAX_ATTEMPTS_MESSAGE,
          updatedAt: failedAt,
        },
        ENDPOINT_WEBHOOK_EVENT_FAILED,
      );
      return OUTCOME_FAILED;
    }
    await dependencies.jobs.markRetrying(job.messageId, { code: SEND_ERROR, message }, failedAt);
    return OUTCOME_RETRY;
  }
}

export function isTerminalJob(job: MessageJob): boolean {
  const isSent = job.status === MESSAGE_STATUS_SENT;
  const isAccepted = job.status === MESSAGE_STATUS_ACCEPTED;
  const isServerAck = job.status === MESSAGE_STATUS_SERVER_ACK;
  const isDelivered = job.status === MESSAGE_STATUS_DELIVERED;
  const isRead = job.status === MESSAGE_STATUS_READ;
  const isFailed = job.status === MESSAGE_STATUS_FAILED;
  const isInvalidRecipient = job.status === MESSAGE_STATUS_INVALID_RECIPIENT;
  const isDeliveryUnknown = job.status === MESSAGE_STATUS_DELIVERY_UNKNOWN;
  const isUnknown = job.status === MESSAGE_STATUS_UNKNOWN;
  const isTerminal =
    isSent ||
    isAccepted ||
    isServerAck ||
    isDelivered ||
    isRead ||
    isFailed ||
    isInvalidRecipient ||
    isDeliveryUnknown ||
    isUnknown;
  return isTerminal;
}
