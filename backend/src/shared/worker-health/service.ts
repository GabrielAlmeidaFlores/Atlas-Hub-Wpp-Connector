import { createLogger } from '@/shared/core/logger';
import { maskPhone } from '@/shared/core/privacy';
import {
  MESSAGE_STATUS_FAILED,
  MESSAGE_STATUS_PROCESSING,
  MESSAGE_STATUS_RETRYING,
  MESSAGE_STATUS_SENDING,
  MESSAGE_STATUS_UNKNOWN,
  MILLISECONDS_PER_SECOND,
  STATE_PK_WORKER_HEALTH,
  STATE_SK_WORKER_HEALTH_SUMMARY,
} from '@/shared/core/constants';
import type { ConnectionService } from '@/shared/connection/connection-service';
import type { JobRepository } from '@/shared/messages/job-repository';
import type { MessageJob, MessageStatus } from '@/shared/messages/types';
import type {
  QueueCountsSnapshot,
  QueueInspector,
  QueueMessageSnapshot,
} from '@/shared/queue/queue-inspector';
import type { StateRepository } from '@/shared/state/state-repository';
import {
  WORKER_HEALTH_CACHE_TTL_SECONDS,
  WORKER_HEALTH_DLQ_PEEK_LIMIT,
  WORKER_HEALTH_FAILED_JOB_LIMIT,
  WORKER_HEALTH_MILLISECONDS_PER_MINUTE,
  WORKER_HEALTH_PERIOD_SECONDS,
  WORKER_HEALTH_RETRYING_JOB_LIMIT,
  WORKER_HEALTH_SECONDS_PER_HOUR,
  WORKER_HEALTH_STALE_TTL_SECONDS,
  WORKER_HEALTH_STUCK_JOB_LIMIT,
  WORKER_HEALTH_STUCK_WARN_MINUTES,
  WORKER_HEALTH_SUCCESS_RATE_FULL,
  WORKER_HEALTH_ZERO,
} from '@/shared/worker-health/constants';
import { evaluateWorkerHealth } from '@/shared/worker-health/health-rules';
import type {
  WorkerAlarmSnapshot,
  WorkerMetricsSnapshot,
} from '@/shared/worker-health/metrics-provider';
import type {
  WorkerHealthBucket,
  WorkerHealthCheck,
  WorkerHealthConnection,
  WorkerHealthDlq,
  WorkerHealthDlqItem,
  WorkerHealthJob,
  WorkerHealthMetrics,
  WorkerHealthQueue,
  WorkerHealthResponse,
} from '@/shared/worker-health/types';

const WORKER_HEALTH_NAME = 'workerHealth';
const CACHE_PAYLOAD_FIELD = 'payload';
const CACHE_READ_FAILED = 'Falha ao ler cache de saúde do worker';
const CACHE_WRITE_FAILED = 'Falha ao gravar cache de saúde do worker';
const DLQ_DETAILS_FAILED = 'Falha ao carregar detalhes da DLQ';
const QUEUE_OUTBOUND = 'outbound';
const QUEUE_WEBHOOK = 'webhook';
const TEXT_PREVIEW_LENGTH = 240;
const UNKNOWN_STATUS = 'UNKNOWN';
const CHECK_STATUS_UNKNOWN = 'UNKNOWN';

const log = createLogger(WORKER_HEALTH_NAME);

export interface WorkerHealthQueueUrls {
  readonly outbound: string;
  readonly outboundDlq: string;
  readonly webhook: string;
  readonly webhookDlq: string;
}

export interface WorkerHealthDependencies {
  readonly jobs: JobRepository;
  readonly state: StateRepository;
  readonly connections: ConnectionService;
  readonly metrics: {
    getMetrics(from: Date, to: Date, periodSeconds: number): Promise<WorkerMetricsSnapshot>;
    getAlarms(): Promise<readonly WorkerAlarmSnapshot[]>;
  };
  readonly queues: QueueInspector;
  readonly queueUrls: WorkerHealthQueueUrls;
  readonly now?: () => number;
}

interface CacheEntry {
  readonly response: WorkerHealthResponse;
  readonly ageMs: number;
}

interface JobQueryResult {
  readonly items: readonly MessageJob[];
  readonly truncated: boolean;
}

interface DlqItemsResult {
  readonly items: readonly WorkerHealthDlqItem[];
  readonly available: boolean;
}

function isoSeconds(ms: number): string {
  return new Date(ms).toISOString();
}

function secondsToMs(seconds: number): number {
  return seconds * MILLISECONDS_PER_SECOND;
}

function maskRecipient(value: string): string {
  return maskPhone(value);
}

function toJobView(job: MessageJob): WorkerHealthJob {
  const errorCode = job.errorCode;
  const hasErrorCode = errorCode !== undefined;
  const errorMessage = job.errorMessage;
  const hasErrorMessage = errorMessage !== undefined;
  const endpointId = job.endpointId;
  const hasEndpointId = endpointId !== undefined;
  const variantId = job.variantId;
  const hasVariantId = variantId !== undefined;
  const strategy = job.strategy;
  const hasStrategy = strategy !== undefined;
  const sendStartedAt = job.sendStartedAt;
  const hasSendStartedAt = sendStartedAt !== undefined;
  const providerMessageId = job.providerMessageId;
  const hasProviderMessageId = providerMessageId !== undefined;
  return {
    messageId: job.messageId,
    status: job.status,
    attempts: job.attempts,
    to: maskRecipient(job.to),
    ...(hasErrorCode ? { errorCode } : {}),
    ...(hasErrorMessage ? { errorMessage } : {}),
    ...(hasEndpointId ? { endpointId } : {}),
    ...(hasVariantId ? { variantId } : {}),
    ...(hasStrategy ? { strategy } : {}),
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    ...(hasSendStartedAt ? { sendStartedAt } : {}),
    ...(hasProviderMessageId ? { providerMessageId } : {}),
  };
}

function hasUnknownCheck(checks: readonly WorkerHealthCheck[]): boolean {
  for (const item of checks) {
    const isUnknown = item.status === CHECK_STATUS_UNKNOWN;
    if (isUnknown) {
      return true;
    }
  }
  return false;
}

function byUpdatedAtDescending(first: MessageJob, second: MessageJob): number {
  return second.updatedAt.localeCompare(first.updatedAt);
}

function maxStuckAgeMs(jobs: readonly MessageJob[], nowMs: number): number {
  let maximum = WORKER_HEALTH_ZERO;
  for (const job of jobs) {
    const updatedAtMs = Date.parse(job.updatedAt);
    const ageMs = nowMs - updatedAtMs;
    maximum = ageMs > maximum ? ageMs : maximum;
  }
  return maximum;
}

function emptyMetrics(failedJobs: number, retries: number): WorkerHealthMetrics {
  return {
    available: false,
    invocations: WORKER_HEALTH_ZERO,
    errors: WORKER_HEALTH_ZERO,
    throttles: WORKER_HEALTH_ZERO,
    successRate: WORKER_HEALTH_ZERO,
    hasTraffic: false,
    retries,
    failedJobs,
    avgDurationMs: WORKER_HEALTH_ZERO,
    maxDurationMs: WORKER_HEALTH_ZERO,
    buckets: [],
  };
}

function metricsFromSnapshot(
  snapshot: WorkerMetricsSnapshot,
  retries: number,
  failedJobs: number,
): WorkerHealthMetrics {
  const invocations = snapshot.invocations;
  const errors = snapshot.errors;
  const hasTraffic = invocations > WORKER_HEALTH_ZERO;
  const successRate = hasTraffic
    ? ((invocations - errors) / invocations) * WORKER_HEALTH_SUCCESS_RATE_FULL
    : WORKER_HEALTH_ZERO;
  const normalizedSuccessRate = Math.max(
    WORKER_HEALTH_ZERO,
    Math.min(WORKER_HEALTH_SUCCESS_RATE_FULL, successRate),
  );
  const buckets: WorkerHealthBucket[] = [];
  for (const bucket of snapshot.buckets) {
    buckets.push({
      startAt: bucket.startAt,
      invocations: bucket.invocations,
      errors: bucket.errors,
    });
  }
  return {
    available: true,
    invocations,
    errors,
    throttles: snapshot.throttles,
    successRate: normalizedSuccessRate,
    hasTraffic,
    retries,
    failedJobs,
    avgDurationMs: snapshot.avgDurationMs,
    maxDurationMs: snapshot.maxDurationMs,
    buckets,
  };
}

function emptyQueue(): WorkerHealthQueue {
  return {
    available: false,
    visible: WORKER_HEALTH_ZERO,
    inFlight: WORKER_HEALTH_ZERO,
    delayed: WORKER_HEALTH_ZERO,
    oldestMessageAgeSeconds: WORKER_HEALTH_ZERO,
  };
}

function emptyConnection(): WorkerHealthConnection {
  return { available: false, status: UNKNOWN_STATUS };
}

function buildDlqItem(
  queue: string,
  message: QueueMessageSnapshot,
  job: MessageJob | null,
): WorkerHealthDlqItem {
  const jobStatus = job?.status;
  const hasJobStatus = jobStatus !== undefined;
  const jobTo = job?.to;
  const hasJobTo = jobTo !== undefined;
  const jobText = job?.text;
  const hasJobText = jobText !== undefined;
  const jobErrorCode = job?.errorCode;
  const hasJobErrorCode = jobErrorCode !== undefined;
  const jobErrorMessage = job?.errorMessage;
  const hasJobErrorMessage = jobErrorMessage !== undefined;
  const jobCreatedAt = job?.createdAt;
  const hasJobCreatedAt = jobCreatedAt !== undefined;
  const jobUpdatedAt = job?.updatedAt;
  const hasJobUpdatedAt = jobUpdatedAt !== undefined;
  const hasMessageId = message.messageId !== null;
  const hasSentTimestamp = message.sentTimestamp !== undefined;
  return {
    queue,
    sqsMessageId: message.sqsMessageId,
    ...(hasMessageId ? { messageId: message.messageId } : {}),
    approximateReceiveCount: message.approximateReceiveCount,
    ...(hasSentTimestamp ? { sentTimestamp: message.sentTimestamp } : {}),
    ...(hasJobStatus ? { status: jobStatus } : {}),
    ...(hasJobTo ? { to: maskRecipient(jobTo) } : {}),
    ...(hasJobText ? { textPreview: jobText.slice(0, TEXT_PREVIEW_LENGTH) } : {}),
    ...(hasJobErrorCode ? { errorCode: jobErrorCode } : {}),
    ...(hasJobErrorMessage ? { errorMessage: jobErrorMessage } : {}),
    ...(hasJobCreatedAt ? { createdAt: jobCreatedAt } : {}),
    ...(hasJobUpdatedAt ? { updatedAt: jobUpdatedAt } : {}),
  };
}

function buildDlq(
  outbound: QueueCountsSnapshot | null,
  webhook: QueueCountsSnapshot | null,
): WorkerHealthDlq {
  const outboundAvailable = outbound !== null;
  const webhookAvailable = webhook !== null;
  return {
    outbound: {
      available: outboundAvailable,
      visible: outbound?.visible ?? WORKER_HEALTH_ZERO,
      inFlight: outbound?.inFlight ?? WORKER_HEALTH_ZERO,
    },
    webhook: {
      available: webhookAvailable,
      visible: webhook?.visible ?? WORKER_HEALTH_ZERO,
      inFlight: webhook?.inFlight ?? WORKER_HEALTH_ZERO,
    },
  };
}

export class WorkerHealthService {
  constructor(private readonly dependencies: WorkerHealthDependencies) {}

  async getHealth(hours: number): Promise<WorkerHealthResponse> {
    const nowMs = this.dependencies.now?.() ?? Date.now();
    const fromMs = nowMs - hours * WORKER_HEALTH_SECONDS_PER_HOUR * MILLISECONDS_PER_SECOND;
    const cached = await this.readCache(hours);
    const hasCached = cached !== null;
    const isFresh = hasCached && cached.ageMs <= secondsToMs(WORKER_HEALTH_CACHE_TTL_SECONDS);
    if (isFresh) {
      return cached.response;
    }
    const response = await this.buildHealth(hours, fromMs, nowMs);
    const hasUnavailableSource = hasUnknownCheck(response.checks);
    const isStaleUsable = hasCached && cached.ageMs <= secondsToMs(WORKER_HEALTH_STALE_TTL_SECONDS);
    const shouldUseStale = hasUnavailableSource && isStaleUsable;
    if (shouldUseStale) {
      return { ...cached.response, stale: true };
    }
    await this.writeCache(hours, response, nowMs);
    return response;
  }

  private async buildHealth(
    hours: number,
    fromMs: number,
    nowMs: number,
  ): Promise<WorkerHealthResponse> {
    const from = new Date(fromMs);
    const to = new Date(nowMs);
    const fromIso = from.toISOString();
    const stuckBeforeMs =
      nowMs - WORKER_HEALTH_STUCK_WARN_MINUTES * WORKER_HEALTH_MILLISECONDS_PER_MINUTE;
    const stuckBefore = isoSeconds(stuckBeforeMs);
    const [
      metrics,
      alarms,
      outboundQueue,
      outboundDlq,
      webhookDlq,
      failed,
      stuck,
      retrying,
      connection,
    ] = await Promise.all([
      this.loadMetrics(from, to),
      this.loadAlarms(),
      this.loadQueueCounts(this.dependencies.queueUrls.outbound),
      this.loadQueueCounts(this.dependencies.queueUrls.outboundDlq),
      this.loadQueueCounts(this.dependencies.queueUrls.webhookDlq),
      this.loadJobs(
        [MESSAGE_STATUS_FAILED, MESSAGE_STATUS_UNKNOWN],
        fromIso,
        undefined,
        WORKER_HEALTH_FAILED_JOB_LIMIT,
      ),
      this.loadJobs(
        [MESSAGE_STATUS_SENDING, MESSAGE_STATUS_PROCESSING],
        undefined,
        stuckBefore,
        WORKER_HEALTH_STUCK_JOB_LIMIT,
      ),
      this.loadJobs(
        [MESSAGE_STATUS_RETRYING],
        fromIso,
        undefined,
        WORKER_HEALTH_RETRYING_JOB_LIMIT,
      ),
      this.loadConnection(),
    ]);
    const hasMetrics = metrics !== null;
    const hasFailed = failed !== null;
    const hasStuck = stuck !== null;
    const hasRetrying = retrying !== null;
    const hasOutboundQueue = outboundQueue !== null;
    const hasOutboundDlq = outboundDlq !== null;
    const hasWebhookDlq = webhookDlq !== null;
    const hasAlarms = alarms !== null;
    const hasConnection = connection !== null;
    const failedItems: readonly MessageJob[] = hasFailed ? failed.items : [];
    const stuckItems: readonly MessageJob[] = hasStuck ? stuck.items : [];
    const retryItems: readonly MessageJob[] = hasRetrying ? retrying.items : [];
    const failedJobsTruncated = hasFailed && failed.truncated;
    const stuckJobsTruncated = hasStuck && stuck.truncated;
    const failedJobs: WorkerHealthJob[] = [];
    for (const item of failedItems) {
      failedJobs.push(toJobView(item));
    }
    const stuckJobs: WorkerHealthJob[] = [];
    for (const item of stuckItems) {
      stuckJobs.push(toJobView(item));
    }
    const dlq = buildDlq(outboundDlq, webhookDlq);
    const queue: WorkerHealthQueue = hasOutboundQueue
      ? {
          available: true,
          visible: outboundQueue.visible,
          inFlight: outboundQueue.inFlight,
          delayed: outboundQueue.delayed,
          oldestMessageAgeSeconds: outboundQueue.oldestMessageAgeSeconds,
        }
      : emptyQueue();
    const metricsView = hasMetrics
      ? metricsFromSnapshot(metrics, retryItems.length, failedItems.length)
      : emptyMetrics(failedItems.length, retryItems.length);
    const connectionView: WorkerHealthConnection = hasConnection
      ? {
          available: true,
          status: connection.status,
          ...(connection.lastConnectedAt === undefined
            ? {}
            : { lastConnectedAt: connection.lastConnectedAt }),
          ...(connection.phone === undefined ? {} : { phone: maskRecipient(connection.phone) }),
        }
      : emptyConnection();
    const recentDlq = await this.loadRecentDlq();
    const rules = evaluateWorkerHealth({
      metricsAvailable: hasMetrics,
      invocations: metricsView.invocations,
      errors: metricsView.errors,
      throttles: metricsView.throttles,
      queueAvailable: hasOutboundQueue,
      oldestMessageAgeSeconds: queue.oldestMessageAgeSeconds,
      failedJobsAvailable: hasFailed,
      failedJobsCount: failedItems.length,
      stuckJobsAvailable: hasStuck,
      stuckJobsCount: stuckItems.length,
      stuckMaxAgeMs: maxStuckAgeMs(stuckItems, nowMs),
      outboundDlqAvailable: hasOutboundDlq,
      webhookDlqAvailable: hasWebhookDlq,
      outboundDlqVisible: dlq.outbound.visible,
      webhookDlqVisible: dlq.webhook.visible,
      alarmsAvailable: hasAlarms,
      alarms: alarms ?? [],
      connectionAvailable: hasConnection,
      connectionStatus: connectionView.status,
    });
    return {
      window: { hours, from: fromIso, to: to.toISOString() },
      status: rules.status,
      summary: rules.summary,
      generatedAt: to.toISOString(),
      stale: false,
      checks: rules.checks,
      metrics: metricsView,
      queue,
      dlq,
      failedJobs,
      stuckJobs,
      recentDlq: recentDlq.items,
      recentDlqAvailable: recentDlq.available,
      failedJobsTruncated,
      stuckJobsTruncated,
      alarms: alarms ?? [],
      connection: connectionView,
    };
  }

  private async loadMetrics(from: Date, to: Date): Promise<WorkerMetricsSnapshot | null> {
    try {
      return await this.dependencies.metrics.getMetrics(from, to, WORKER_HEALTH_PERIOD_SECONDS);
    } catch {
      return null;
    }
  }

  private async loadAlarms(): Promise<readonly WorkerAlarmSnapshot[] | null> {
    try {
      return await this.dependencies.metrics.getAlarms();
    } catch {
      return null;
    }
  }

  private async loadQueueCounts(queueUrl: string): Promise<QueueCountsSnapshot | null> {
    try {
      return await this.dependencies.queues.getCounts(queueUrl);
    } catch {
      return null;
    }
  }

  private async loadJobs(
    statuses: readonly MessageStatus[],
    from: string | undefined,
    to: string | undefined,
    limit: number,
  ): Promise<JobQueryResult | null> {
    try {
      const hasFrom = from !== undefined;
      const hasTo = to !== undefined;
      const jobs: MessageJob[] = [];
      let truncated = false;
      for (const status of statuses) {
        const result = await this.dependencies.jobs.listByStatusUpdatedAt({
          status,
          limit,
          ...(hasFrom ? { from } : {}),
          ...(hasTo ? { to } : {}),
        });
        const hasMore = result.nextCursor !== undefined;
        if (hasMore) {
          truncated = true;
        }
        for (const item of result.items) {
          jobs.push(item);
        }
      }
      jobs.sort(byUpdatedAtDescending);
      const hasExtraItems = jobs.length > limit;
      const isTruncated = truncated || hasExtraItems;
      return { items: jobs.slice(0, limit), truncated: isTruncated };
    } catch {
      return null;
    }
  }

  private async loadConnection(): Promise<Awaited<
    ReturnType<ConnectionService['getStatus']>
  > | null> {
    try {
      return await this.dependencies.connections.getStatus();
    } catch {
      return null;
    }
  }

  private async loadRecentDlq(): Promise<DlqItemsResult> {
    const [outbound, webhook] = await Promise.all([
      this.loadDlqMessages(this.dependencies.queueUrls.outboundDlq, QUEUE_OUTBOUND),
      this.loadDlqMessages(this.dependencies.queueUrls.webhookDlq, QUEUE_WEBHOOK),
    ]);
    const outboundAvailable = outbound !== null;
    const webhookAvailable = webhook !== null;
    const outboundItems = outbound ?? [];
    const webhookItems = webhook ?? [];
    const available = outboundAvailable && webhookAvailable;
    return {
      items: [...outboundItems, ...webhookItems],
      available,
    };
  }

  private async loadDlqMessages(
    queueUrl: string,
    queueName: string,
  ): Promise<readonly WorkerHealthDlqItem[] | null> {
    try {
      const messages = await this.dependencies.queues.peek(queueUrl, WORKER_HEALTH_DLQ_PEEK_LIMIT);
      const messageIds: string[] = [];
      for (const message of messages) {
        const hasMessageId = message.messageId !== null;
        if (hasMessageId) {
          messageIds.push(message.messageId);
        }
      }
      const hasMessageIds = messageIds.length > WORKER_HEALTH_ZERO;
      const jobs = hasMessageIds ? await this.dependencies.jobs.findMany(messageIds) : [];
      const jobsById = new Map<string, MessageJob>();
      for (const job of jobs) {
        jobsById.set(job.messageId, job);
      }
      const items: WorkerHealthDlqItem[] = [];
      for (const message of messages) {
        const hasMessageId = message.messageId !== null;
        const job = hasMessageId ? (jobsById.get(message.messageId) ?? null) : null;
        items.push(buildDlqItem(queueName, message, job));
      }
      return items;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.warn(DLQ_DETAILS_FAILED, { queue: queueName, error: message });
      return null;
    }
  }

  private async readCache(hours: number): Promise<CacheEntry | null> {
    try {
      const record = await this.dependencies.state.get(STATE_PK_WORKER_HEALTH, this.cacheSk(hours));
      const isRecordMissing = record === null;
      if (isRecordMissing) {
        return null;
      }
      const payload = record.value[CACHE_PAYLOAD_FIELD];
      const isPayloadString = typeof payload === 'string';
      const isPayloadNotString = !isPayloadString;
      if (isPayloadNotString) {
        return null;
      }
      const response = JSON.parse(payload) as WorkerHealthResponse;
      const generatedAtMs = Date.parse(response.generatedAt);
      const nowMs = this.dependencies.now?.() ?? Date.now();
      return { response, ageMs: nowMs - generatedAtMs };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.warn(CACHE_READ_FAILED, { error: message });
      return null;
    }
  }

  private async writeCache(
    hours: number,
    response: WorkerHealthResponse,
    nowMs: number,
  ): Promise<void> {
    try {
      const ttl = Math.floor(nowMs / MILLISECONDS_PER_SECOND) + WORKER_HEALTH_CACHE_TTL_SECONDS;
      await this.dependencies.state.put({
        pk: STATE_PK_WORKER_HEALTH,
        sk: this.cacheSk(hours),
        value: { [CACHE_PAYLOAD_FIELD]: JSON.stringify(response) },
        ttl,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.warn(CACHE_WRITE_FAILED, { error: message });
    }
  }

  private cacheSk(hours: number): string {
    return `${STATE_SK_WORKER_HEALTH_SUMMARY}:${hours}`;
  }
}
