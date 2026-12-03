import type { ENDPOINT_OPERATORS } from '@/shared/core/constants';

export type EndpointOperator = (typeof ENDPOINT_OPERATORS)[number];

export interface EndpointCondition {
  readonly path: string;
  readonly operator: EndpointOperator;
  readonly value?: string | number | boolean | undefined;
}

export interface EndpointMapping {
  readonly to: string;
  readonly text: string;
  readonly idempotencyKey?: string | undefined;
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
  readonly conditions?: readonly EndpointCondition[] | undefined;
}

export interface EndpointUpdateInput {
  readonly name?: string | undefined;
  readonly enabled?: boolean | undefined;
  readonly rateLimitPerMinute?: number | undefined;
  readonly requiredPaths?: readonly string[] | undefined;
  readonly mapping?: EndpointMapping | undefined;
  readonly conditions?: readonly EndpointCondition[] | undefined;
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
  readonly now: string;
}

export interface EndpointMappingResult {
  readonly matched: boolean;
  readonly to?: string;
  readonly text?: string;
  readonly idempotencyKey?: string;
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
