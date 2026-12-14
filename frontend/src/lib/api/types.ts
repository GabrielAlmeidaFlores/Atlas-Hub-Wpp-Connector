export type MessageStatus =
  | 'QUEUED'
  | 'PROCESSING'
  | 'SENDING'
  | 'ACCEPTED'
  | 'SERVER_ACK'
  | 'DELIVERED'
  | 'READ'
  | 'SENT'
  | 'RETRYING'
  | 'FAILED'
  | 'INVALID_RECIPIENT'
  | 'DELIVERY_UNKNOWN'
  | 'UNKNOWN';

export type ConnectionStatus = 'UNPAIRED' | 'PAIRING' | 'PAIRED' | 'CONNECTED' | 'LOGGED_OUT';

export interface ConnectionResponse {
  readonly status: ConnectionStatus;
  readonly lastConnectedAt?: string;
  readonly phone?: string;
}

export interface ConnectionQrResponse {
  readonly status: ConnectionStatus;
  readonly qr?: string;
}

export type ConnectLinkStatus = 'PENDING' | 'USED' | 'EXPIRED' | 'REVOKED';

export interface ConnectLinkSummary {
  readonly linkId: string;
  readonly status: ConnectLinkStatus;
  readonly createdBy: string;
  readonly createdByEmail: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly allowReplace: boolean;
  readonly usedAt?: string;
  readonly revokedAt?: string;
}

export interface ConnectLinkListResponse {
  readonly items: readonly ConnectLinkSummary[];
}

export interface ConnectLinkCreateResponse {
  readonly linkId: string;
  readonly linkPath: string;
  readonly expiresAt: string;
  readonly allowReplace: boolean;
}

export interface QueueCounts {
  readonly visible: number;
  readonly inFlight: number;
  readonly delayed: number;
}

export interface QueueMessage {
  readonly messageId: string | null;
  readonly sqsMessageId?: string;
  readonly status?: MessageStatus | null;
  readonly attempts?: number;
  readonly approximateReceiveCount?: number;
  readonly to?: string;
  readonly textPreview: string;
  readonly textLength: number;
  readonly createdAt?: string;
  readonly updatedAt?: string;
}

export interface QueueResponse {
  readonly counts: QueueCounts;
  readonly messages: readonly QueueMessage[];
}

export interface JobView {
  readonly messageId: string;
  readonly status: MessageStatus;
  readonly attempts: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly textPreview: string;
  readonly textLength: number;
  readonly providerMessageId?: string;
  readonly endpointId?: string;
  readonly variantId?: string;
  readonly strategy?: string;
  readonly acceptedAt?: string;
  readonly deliveredAt?: string;
  readonly readAt?: string;
  readonly lastAckAt?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly errorCode?: string;
  readonly errorMessage?: string;
}

export interface JobsResponse {
  readonly items: readonly JobView[];
  readonly nextCursor?: string;
}

export interface ApiKeySummary {
  readonly tokenId: string;
  readonly name: string;
  readonly permission: 'read' | 'write';
  readonly createdAt: string;
  readonly expiresAt?: string;
  readonly lastUsedAt?: string;
  readonly revokedAt?: string;
}

export interface ApiKeysResponse {
  readonly items: readonly ApiKeySummary[];
}

export interface CreatedApiKey extends ApiKeySummary {
  readonly token: string;
}

export type EndpointOperator = 'equals' | 'notEquals' | 'exists' | 'notExists';

export interface EndpointCondition {
  readonly path: string;
  readonly operator: EndpointOperator;
  readonly value?: string | number | boolean;
}

export type EndpointSelectionStrategy =
  'fixed' | 'random' | 'weighted' | 'time_window' | 'round_robin';

export type EndpointEnvValue =
  | string
  | number
  | boolean
  | null
  | { readonly [key: string]: EndpointEnvValue }
  | readonly EndpointEnvValue[];

export interface EndpointVariantSchedule {
  readonly days: readonly number[];
  readonly start: string;
  readonly end: string;
}

export interface EndpointVariant {
  readonly variantId: string;
  readonly text: string;
  readonly weight?: number;
  readonly enabled?: boolean;
  readonly schedule?: EndpointVariantSchedule;
}

export interface EndpointSelection {
  readonly strategy: EndpointSelectionStrategy;
  readonly timezone?: string;
  readonly fallbackVariantId?: string;
}

export type EndpointWebhookEvent =
  | 'message.accepted'
  | 'message.delivered'
  | 'message.read'
  | 'message.sent'
  | 'message.failed'
  | 'message.received';

export interface EndpointWebhookView {
  readonly webhookId: string;
  readonly url: string;
  readonly enabled: boolean;
  readonly events: readonly EndpointWebhookEvent[];
  readonly includeText: boolean;
  readonly includeRecipient: boolean;
  readonly hasSecret: boolean;
}

export interface EndpointWebhookInput {
  readonly webhookId: string;
  readonly url: string;
  readonly secret?: string;
  readonly enabled?: boolean;
  readonly events: readonly EndpointWebhookEvent[];
  readonly includeText?: boolean;
  readonly includeRecipient?: boolean;
}

export interface EndpointMapping {
  readonly to: string;
  readonly leadName?: string;
  readonly text?: string;
  readonly variants?: readonly EndpointVariant[];
  readonly selection?: EndpointSelection;
  readonly idempotencyKey?: string;
  readonly metadataPath?: string;
}

export interface EndpointRecord {
  readonly endpointId: string;
  readonly slug: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly authMode: 'token';
  readonly authTokenPrefix: string;
  readonly rateLimitPerMinute: number;
  readonly requiredPaths: readonly string[];
  readonly mapping: EndpointMapping;
  readonly envs?: Readonly<Record<string, EndpointEnvValue>>;
  readonly webhooks?: readonly EndpointWebhookView[];
  readonly conditions: readonly EndpointCondition[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
}

export interface EndpointsResponse {
  readonly items: readonly EndpointRecord[];
}

export interface CreatedEndpointResponse {
  readonly endpoint: EndpointRecord;
  readonly token: string;
}

export interface EndpointRequestView {
  readonly requestId: string;
  readonly requestStatus: string;
  readonly httpStatus: number;
  readonly messageId?: string;
  readonly messageStatus?: string;
  readonly providerMessageId?: string;
  readonly errorCode?: string;
  readonly errorMessage?: string;
  readonly messageError?: string;
  readonly to?: string;
  readonly text?: string;
  readonly textPreview?: string;
  readonly textLength?: number;
  readonly variantId?: string;
  readonly strategy?: string;
  readonly attempts?: number;
  readonly messageCreatedAt?: string;
  readonly messageUpdatedAt?: string;
  readonly receivedAt: string;
  readonly durationMs: number;
  readonly payloadBytes: number;
}

export interface EndpointRequestsResponse {
  readonly items: readonly EndpointRequestView[];
  readonly nextCursor?: string;
}

export interface EndpointTestResponse {
  readonly matched: boolean;
  readonly to?: string;
  readonly text?: string;
  readonly idempotencyKey?: string;
  readonly variantId?: string;
  readonly strategy?: EndpointSelectionStrategy;
  readonly errors: readonly string[];
}

export type WorkerHealthStatus = 'HEALTHY' | 'DEGRADED' | 'CRITICAL';
export type WorkerHealthCheckStatus = 'PASS' | 'WARN' | 'FAIL' | 'UNKNOWN';

export interface WorkerHealthCheck {
  readonly id: string;
  readonly label: string;
  readonly status: WorkerHealthCheckStatus;
  readonly value: string;
  readonly description: string;
}

export interface WorkerHealthBucket {
  readonly startAt: string;
  readonly invocations: number;
  readonly errors: number;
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

export interface WorkerHealthAlarm {
  readonly name: string;
  readonly state: string;
  readonly reason?: string;
}

export interface WorkerHealthConnection {
  readonly available: boolean;
  readonly status: string;
  readonly lastConnectedAt?: string;
  readonly phone?: string;
}

export interface WorkerHealthResponse {
  readonly window: { readonly hours: number; readonly from: string; readonly to: string };
  readonly status: WorkerHealthStatus;
  readonly summary: string;
  readonly generatedAt: string;
  readonly stale: boolean;
  readonly checks: readonly WorkerHealthCheck[];
  readonly metrics: WorkerHealthMetrics;
  readonly queue: WorkerHealthQueue;
  readonly dlq: {
    readonly outbound: WorkerHealthDlqQueue;
    readonly webhook: WorkerHealthDlqQueue;
  };
  readonly failedJobs: readonly WorkerHealthJob[];
  readonly stuckJobs: readonly WorkerHealthJob[];
  readonly recentDlq: readonly WorkerHealthDlqItem[];
  readonly recentDlqAvailable: boolean;
  readonly failedJobsTruncated: boolean;
  readonly stuckJobsTruncated: boolean;
  readonly alarms: readonly WorkerHealthAlarm[];
  readonly connection: WorkerHealthConnection;
}
