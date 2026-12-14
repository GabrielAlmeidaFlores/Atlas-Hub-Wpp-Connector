import type {
  ENDPOINT_OPERATORS,
  ENDPOINT_SELECTION_STRATEGIES,
  ENDPOINT_WEBHOOK_EVENTS,
} from '@/shared/core/constants';

export type EndpointOperator = (typeof ENDPOINT_OPERATORS)[number];
export type EndpointSelectionStrategy = (typeof ENDPOINT_SELECTION_STRATEGIES)[number];
export type EndpointWebhookEvent = (typeof ENDPOINT_WEBHOOK_EVENTS)[number];

export type EndpointEnvValue =
  | string
  | number
  | boolean
  | null
  | { readonly [key: string]: EndpointEnvValue }
  | readonly EndpointEnvValue[];

export interface EndpointCondition {
  readonly path: string;
  readonly operator: EndpointOperator;
  readonly value?: string | number | boolean | undefined;
}

export interface EndpointVariantSchedule {
  readonly days: readonly number[];
  readonly start: string;
  readonly end: string;
}

export interface EndpointVariant {
  readonly variantId: string;
  readonly text: string;
  readonly weight?: number | undefined;
  readonly enabled?: boolean | undefined;
  readonly schedule?: EndpointVariantSchedule | undefined;
}

export interface EndpointSelection {
  readonly strategy: EndpointSelectionStrategy;
  readonly timezone?: string | undefined;
  readonly fallbackVariantId?: string | undefined;
}

export interface EndpointMapping {
  readonly to: string;
  readonly leadName?: string | undefined;
  readonly text?: string | undefined;
  readonly variants?: readonly EndpointVariant[] | undefined;
  readonly selection?: EndpointSelection | undefined;
  readonly idempotencyKey?: string | undefined;
  readonly metadataPath?: string | undefined;
}

export interface EndpointWebhook {
  readonly webhookId: string;
  readonly url: string;
  readonly secret: string;
  readonly enabled: boolean;
  readonly events: readonly EndpointWebhookEvent[];
  readonly includeText: boolean;
  readonly includeRecipient: boolean;
}

export interface EndpointWebhookInput {
  readonly webhookId: string;
  readonly url: string;
  readonly secret?: string | undefined;
  readonly enabled?: boolean | undefined;
  readonly events: readonly EndpointWebhookEvent[];
  readonly includeText?: boolean | undefined;
  readonly includeRecipient?: boolean | undefined;
}

export interface EndpointWebhookView {
  readonly webhookId: string;
  readonly url: string;
  readonly enabled: boolean;
  readonly events: readonly EndpointWebhookEvent[];
  readonly includeText: boolean;
  readonly includeRecipient: boolean;
  readonly hasSecret: boolean;
}

export interface EndpointRecord {
  readonly endpointId: string;
  readonly slug: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly authMode: 'token';
  readonly authTokenHash: string;
  readonly authTokenPrefix: string;
  readonly rateLimitPerMinute: number;
  readonly requiredPaths: readonly string[];
  readonly mapping: EndpointMapping;
  readonly envs?: Readonly<Record<string, EndpointEnvValue>> | undefined;
  readonly webhooks?: readonly EndpointWebhook[] | undefined;
  readonly conditions: readonly EndpointCondition[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
}

export interface EndpointInput {
  readonly slug: string;
  readonly name: string;
  readonly enabled?: boolean | undefined;
  readonly rateLimitPerMinute?: number | undefined;
  readonly requiredPaths?: readonly string[] | undefined;
  readonly mapping: EndpointMapping;
  readonly envs?: Readonly<Record<string, EndpointEnvValue>> | undefined;
  readonly webhooks?: readonly EndpointWebhookInput[] | undefined;
  readonly conditions?: readonly EndpointCondition[] | undefined;
}

export interface EndpointUpdateInput {
  readonly name?: string | undefined;
  readonly enabled?: boolean | undefined;
  readonly rateLimitPerMinute?: number | undefined;
  readonly requiredPaths?: readonly string[] | undefined;
  readonly mapping?: EndpointMapping | undefined;
  readonly envs?: Readonly<Record<string, EndpointEnvValue>> | undefined;
  readonly webhooks?: readonly EndpointWebhookInput[] | undefined;
  readonly conditions?: readonly EndpointCondition[] | undefined;
}

export interface PublicEndpoint extends Omit<EndpointRecord, 'authTokenHash' | 'webhooks'> {
  readonly webhooks?: readonly EndpointWebhookView[] | undefined;
}

export interface CreatedEndpoint {
  readonly endpoint: EndpointRecord;
  readonly token: string;
}

export interface RotatedEndpointToken {
  readonly token: string;
  readonly tokenPrefix: string;
}

export interface EndpointRequestRecord {
  readonly endpointId: string;
  readonly endpointSlug: string;
  readonly requestId: string;
  readonly requestStatus: string;
  readonly httpStatus: number;
  readonly messageId?: string;
  readonly duplicate?: boolean;
  readonly errorCode?: string;
  readonly errorMessage?: string;
  readonly text?: string;
  readonly receivedAt: string;
  readonly durationMs: number;
  readonly payloadHash: string;
  readonly payloadBytes: number;
  readonly ttl: number;
}

export interface EndpointRequestView extends EndpointRequestRecord {
  readonly messageStatus?: string;
  readonly providerMessageId?: string;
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
}

export interface EndpointRequestPage {
  readonly items: readonly EndpointRequestRecord[];
  readonly nextCursor?: string;
}

export interface EndpointSource {
  readonly body: Readonly<Record<string, unknown>>;
  readonly headers: Readonly<Record<string, string>>;
  readonly query: Readonly<Record<string, string>>;
  readonly endpoint: EndpointRecord;
  readonly env: Readonly<Record<string, EndpointEnvValue>>;
  readonly now: string;
}

export interface EndpointVariantReservation {
  readonly pk: string;
  readonly sk: string;
  readonly count: number;
}

export interface EndpointMappingResult {
  readonly matched: boolean;
  readonly to?: string;
  readonly leadName?: string;
  readonly text?: string;
  readonly idempotencyKey?: string;
  readonly variantId?: string;
  readonly strategy?: EndpointSelectionStrategy;
  readonly reservation?: EndpointVariantReservation;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
  readonly errors: readonly string[];
}

export interface EndpointRepository {
  create(record: EndpointRecord): Promise<void>;
  getBySlug(slug: string): Promise<EndpointRecord | null>;
  getById(endpointId: string): Promise<EndpointRecord | null>;
  list(): Promise<readonly EndpointRecord[]>;
  update(record: EndpointRecord): Promise<EndpointRecord | null>;
  delete(endpointId: string, slug: string): Promise<void>;
  putRequest(record: EndpointRequestRecord): Promise<void>;
  listRequests(endpointId: string, limit: number, cursor?: string): Promise<EndpointRequestPage>;
}
