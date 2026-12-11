import type { EndpointWebhookEvent } from '@/shared/endpoints/types';
import type { MessageJob } from '@/shared/messages/types';

export interface EndpointWebhookPayload {
  readonly event: EndpointWebhookEvent;
  readonly deliveryId: string;
  readonly version: 1;
  readonly occurredAt: string;
  readonly source: {
    readonly endpointId: string;
    readonly slug: string;
    readonly name: string;
  };
  readonly request?: {
    readonly requestId: string;
    readonly receivedAt: string;
    readonly payloadBytes: number;
  };
  readonly message: {
    readonly messageId: string;
    readonly providerMessageId?: string;
    readonly status: string;
    readonly statusLabel?: string;
    readonly to?: string;
    readonly leadName?: string;
    readonly text?: string;
    readonly textPreview: string;
    readonly variantId?: string;
    readonly strategy?: string;
    readonly attempts: number;
    readonly sentAt?: string;
    readonly acceptedAt?: string;
    readonly deliveredAt?: string;
    readonly readAt?: string;
    readonly error?: {
      readonly code?: string;
      readonly message?: string;
    };
  };
}

export interface WebhookQueueMessage {
  readonly deliveryId: string;
  readonly endpointId: string;
  readonly webhookId: string;
  readonly event: EndpointWebhookEvent;
  readonly payload: EndpointWebhookPayload;
}

export interface BuildWebhookPayloadInput {
  readonly endpoint: {
    readonly endpointId: string;
    readonly slug: string;
    readonly name: string;
  };
  readonly job: MessageJob;
  readonly event: EndpointWebhookEvent;
  readonly deliveryId: string;
  readonly occurredAt: string;
  readonly includeText: boolean;
  readonly includeRecipient: boolean;
}

export interface WebhookSendResult {
  readonly outcome: 'success' | 'retry' | 'permanent';
  readonly httpStatus?: number;
  readonly error?: string;
}
