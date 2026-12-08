import type { WorkerAlarmSnapshot } from '@/shared/worker-health/metrics-provider';

export type WorkerHealthStatus = 'HEALTHY' | 'DEGRADED' | 'CRITICAL';

export type WorkerHealthCheckStatus = 'PASS' | 'WARN' | 'FAIL' | 'UNKNOWN';

export interface WorkerHealthCheck {
  readonly id: string;
  readonly label: string;
  readonly status: WorkerHealthCheckStatus;
  readonly value: string;
  readonly description: string;
}

export interface WorkerHealthWindow {
  readonly hours: number;
  readonly from: string;
  readonly to: string;
}

export interface WorkerHealthMetrics {
  readonly available: boolean;
  readonly invocations: number;
  readonly errors: number;
  readonly throttles: number;
  readonly successRate: number;
  readonly hasTraffic: boolean;
  readonly retries: number;
  readonly failedJobs: number;
  readonly avgDurationMs: number;
  readonly maxDurationMs: number;
  readonly buckets: readonly WorkerHealthBucket[];
}

export interface WorkerHealthBucket {
  readonly startAt: string;
  readonly invocations: number;
  readonly errors: number;
}

export interface WorkerHealthQueue {
  readonly available: boolean;
  readonly visible: number;
  readonly inFlight: number;
  readonly delayed: number;
  readonly oldestMessageAgeSeconds: number;
}

export interface WorkerHealthDlqQueue {
  readonly available: boolean;
  readonly visible: number;
  readonly inFlight: number;
}

export interface WorkerHealthJob {
  readonly messageId: string;
  readonly status: string;
  readonly attempts: number;
  readonly to: string;
  readonly errorCode?: string;
  readonly errorMessage?: string;
  readonly endpointId?: string;
  readonly variantId?: string;
  readonly strategy?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly sendStartedAt?: string;
  readonly providerMessageId?: string;
}

export interface WorkerHealthDlqItem {
  readonly queue: string;
  readonly sqsMessageId: string;
  readonly messageId?: string;
  readonly approximateReceiveCount: number;
  readonly sentTimestamp?: string;
  readonly status?: string;
  readonly to?: string;
  readonly textPreview?: string;
  readonly errorCode?: string;
  readonly errorMessage?: string;
  readonly createdAt?: string;
  readonly updatedAt?: string;
}

export interface WorkerHealthConnection {
  readonly available: boolean;
  readonly status: string;
  readonly lastConnectedAt?: string;
  readonly phone?: string;
}

export interface WorkerHealthDlq {
  readonly outbound: WorkerHealthDlqQueue;
  readonly webhook: WorkerHealthDlqQueue;
}

export interface WorkerHealthResponse {
  readonly window: WorkerHealthWindow;
  readonly status: WorkerHealthStatus;
  readonly summary: string;
  readonly generatedAt: string;
  readonly stale: boolean;
  readonly checks: readonly WorkerHealthCheck[];
  readonly metrics: WorkerHealthMetrics;
  readonly queue: WorkerHealthQueue;
  readonly dlq: WorkerHealthDlq;
  readonly failedJobs: readonly WorkerHealthJob[];
  readonly stuckJobs: readonly WorkerHealthJob[];
  readonly recentDlq: readonly WorkerHealthDlqItem[];
  readonly recentDlqAvailable: boolean;
  readonly failedJobsTruncated: boolean;
  readonly stuckJobsTruncated: boolean;
  readonly alarms: readonly WorkerAlarmSnapshot[];
  readonly connection: WorkerHealthConnection;
}

export interface WorkerHealthRuleInput {
  readonly metricsAvailable: boolean;
  readonly invocations: number;
  readonly errors: number;
  readonly throttles: number;
  readonly queueAvailable: boolean;
  readonly oldestMessageAgeSeconds: number;
  readonly failedJobsAvailable: boolean;
  readonly failedJobsCount: number;
  readonly stuckJobsAvailable: boolean;
  readonly stuckJobsCount: number;
  readonly stuckMaxAgeMs: number;
  readonly outboundDlqVisible: number;
  readonly webhookDlqVisible: number;
  readonly outboundDlqAvailable: boolean;
  readonly webhookDlqAvailable: boolean;
  readonly alarmsAvailable: boolean;
  readonly alarms: readonly WorkerAlarmSnapshot[];
  readonly connectionAvailable: boolean;
  readonly connectionStatus: string;
}

export interface WorkerHealthEvaluation {
  readonly status: WorkerHealthStatus;
  readonly summary: string;
  readonly checks: readonly WorkerHealthCheck[];
}
