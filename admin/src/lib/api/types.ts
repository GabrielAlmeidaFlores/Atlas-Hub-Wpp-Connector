export type MessageStatus =
  'QUEUED' | 'PROCESSING' | 'SENDING' | 'SENT' | 'RETRYING' | 'FAILED' | 'UNKNOWN';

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
