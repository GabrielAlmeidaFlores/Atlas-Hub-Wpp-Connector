import {
  EMPTY_STRING,
  ENDPOINT_WEBHOOK_EVENT_ACCEPTED,
  ENDPOINT_WEBHOOK_EVENT_DELIVERED,
  ENDPOINT_WEBHOOK_EVENT_FAILED,
  ENDPOINT_WEBHOOK_EVENT_READ,
  ENDPOINT_WEBHOOK_EVENT_RECEIVED,
  ENDPOINT_WEBHOOK_EVENT_SENT,
  MESSAGE_ERROR_DELIVERY_UNKNOWN,
  MESSAGE_ERROR_INVALID_RECIPIENT,
  TEXT_PREVIEW_LENGTH,
  WEBHOOK_LEAD_NAME_FALLBACK,
  WEBHOOK_STATUS_LABEL_ACCEPTED,
  WEBHOOK_STATUS_LABEL_DELIVERED,
  WEBHOOK_STATUS_LABEL_DELIVERY_UNKNOWN,
  WEBHOOK_STATUS_LABEL_FAILED,
  WEBHOOK_STATUS_LABEL_INVALID_RECIPIENT,
  WEBHOOK_STATUS_LABEL_READ,
  WEBHOOK_DIRECTION_INBOUND,
  WEBHOOK_STATUS_LABEL_RECEIVED,
  WEBHOOK_STATUS_LABEL_SERVER_ACK,
  WEBHOOK_STATUS_RECEIVED,
  MESSAGE_STATUS_DELIVERED,
  MESSAGE_STATUS_DELIVERY_UNKNOWN,
  MESSAGE_STATUS_FAILED,
  MESSAGE_STATUS_READ,
  MESSAGE_STATUS_SERVER_ACK,
  MESSAGE_STATUS_ACCEPTED,
  MESSAGE_STATUS_SENT,
} from '@/shared/core/constants';
import type {
  BuildWebhookPayloadInput,
  EndpointWebhookPayload,
  InboundWebhookMessage,
} from '@/shared/webhooks/types';

export interface BuildInboundWebhookPayloadInput {
  readonly endpoint: {
    readonly endpointId: string;
    readonly slug: string;
    readonly name: string;
  };
  readonly inbound: InboundWebhookMessage;
  readonly deliveryId: string;
  readonly includeText: boolean;
}

function resolveStatusLabel(input: BuildWebhookPayloadInput): string {
  const job = input.job;
  const isInvalidRecipient =
    job.errorCode === MESSAGE_ERROR_INVALID_RECIPIENT || job.status === 'INVALID_RECIPIENT';
  if (isInvalidRecipient) {
    return WEBHOOK_STATUS_LABEL_INVALID_RECIPIENT;
  }
  const isDeliveryUnknown =
    job.errorCode === MESSAGE_ERROR_DELIVERY_UNKNOWN ||
    job.status === MESSAGE_STATUS_DELIVERY_UNKNOWN;
  if (isDeliveryUnknown) {
    return WEBHOOK_STATUS_LABEL_DELIVERY_UNKNOWN;
  }
  const isRead = job.status === MESSAGE_STATUS_READ || input.event === ENDPOINT_WEBHOOK_EVENT_READ;
  if (isRead) {
    return WEBHOOK_STATUS_LABEL_READ;
  }
  const isDelivered =
    job.status === MESSAGE_STATUS_DELIVERED || input.event === ENDPOINT_WEBHOOK_EVENT_DELIVERED;
  if (isDelivered) {
    return WEBHOOK_STATUS_LABEL_DELIVERED;
  }
  const isServerAck = job.status === MESSAGE_STATUS_SERVER_ACK;
  if (isServerAck) {
    return WEBHOOK_STATUS_LABEL_SERVER_ACK;
  }
  const isFailed =
    job.status === MESSAGE_STATUS_FAILED || input.event === ENDPOINT_WEBHOOK_EVENT_FAILED;
  if (isFailed) {
    return WEBHOOK_STATUS_LABEL_FAILED;
  }
  const eventName: string = input.event;
  const isAcceptedEvent =
    eventName === ENDPOINT_WEBHOOK_EVENT_ACCEPTED || eventName === ENDPOINT_WEBHOOK_EVENT_SENT;
  const isAcceptedStatus =
    job.status === MESSAGE_STATUS_ACCEPTED || job.status === MESSAGE_STATUS_SENT;
  const isAccepted = isAcceptedEvent || isAcceptedStatus;
  if (isAccepted) {
    return WEBHOOK_STATUS_LABEL_ACCEPTED;
  }
  return WEBHOOK_STATUS_LABEL_FAILED;
}

export function buildInboundWebhookPayload(
  input: BuildInboundWebhookPayloadInput,
): EndpointWebhookPayload {
  const inbound = input.inbound;
  const text = inbound.text ?? EMPTY_STRING;
  const textPreview = text.slice(0, TEXT_PREVIEW_LENGTH);
  const messageType = inbound.messageType ?? WEBHOOK_STATUS_RECEIVED;
  const hasText = inbound.text !== undefined;
  const includeText = hasText && input.includeText;
  return {
    event: ENDPOINT_WEBHOOK_EVENT_RECEIVED,
    deliveryId: input.deliveryId,
    version: 1,
    occurredAt: inbound.occurredAt,
    source: input.endpoint,
    message: {
      messageId: inbound.providerMessageId,
      providerMessageId: inbound.providerMessageId,
      status: WEBHOOK_STATUS_RECEIVED,
      statusLabel: WEBHOOK_STATUS_LABEL_RECEIVED,
      from: inbound.contactPhone,
      fromJid: inbound.contactJid,
      direction: WEBHOOK_DIRECTION_INBOUND,
      messageType,
      receivedAt: inbound.occurredAt,
      textPreview,
      ...(includeText ? { text } : {}),
      attempts: 1,
    },
  };
}

export function buildWebhookPayload(input: BuildWebhookPayloadInput): EndpointWebhookPayload {
  const job = input.job;
  const text = job.text ?? EMPTY_STRING;
  const textPreview = job.textPreview ?? text.slice(0, TEXT_PREVIEW_LENGTH);
  const requestId = job.requestId;
  const requestReceivedAt = job.requestReceivedAt;
  const requestPayloadBytes = job.requestPayloadBytes;
  const hasRequest =
    requestId !== undefined && requestReceivedAt !== undefined && requestPayloadBytes !== undefined;
  const providerMessageId = job.providerMessageId;
  const hasProviderMessageId = providerMessageId !== undefined;
  const variantId = job.variantId;
  const hasVariantId = variantId !== undefined;
  const strategy = job.strategy;
  const hasStrategy = strategy !== undefined;
  const leadName = job.leadName;
  const hasLeadName = leadName !== undefined;
  const resolvedLeadName = hasLeadName ? leadName : WEBHOOK_LEAD_NAME_FALLBACK;
  const errorCode = job.errorCode;
  const errorMessage = job.errorMessage;
  const hasErrorCode = errorCode !== undefined;
  const hasErrorMessage = errorMessage !== undefined;
  const hasError = hasErrorCode || hasErrorMessage;
  const metadata = job.metadata;
  const hasMetadata = metadata !== undefined;
  const statusLabel = resolveStatusLabel(input);
  const acceptedAt = job.acceptedAt;
  const hasAcceptedAt = acceptedAt !== undefined;
  const deliveredAt = job.deliveredAt;
  const hasDeliveredAt = deliveredAt !== undefined;
  const readAt = job.readAt;
  const hasReadAt = readAt !== undefined;
  const isAccepted =
    input.event === ENDPOINT_WEBHOOK_EVENT_ACCEPTED || input.event === ENDPOINT_WEBHOOK_EVENT_SENT;
  return {
    event: input.event,
    deliveryId: input.deliveryId,
    version: 1,
    occurredAt: input.occurredAt,
    source: input.endpoint,
    ...(hasRequest
      ? {
          request: {
            requestId,
            receivedAt: requestReceivedAt,
            payloadBytes: requestPayloadBytes,
          },
        }
      : {}),
    message: {
      messageId: job.messageId,
      ...(hasProviderMessageId ? { providerMessageId } : {}),
      status: job.status,
      statusLabel,
      ...(input.includeRecipient ? { to: job.to } : {}),
      leadName: resolvedLeadName,
      ...(input.includeText ? { text } : {}),
      textPreview,
      ...(hasMetadata ? { metadata } : {}),
      ...(hasVariantId ? { variantId } : {}),
      ...(hasStrategy ? { strategy } : {}),
      attempts: job.attempts,
      ...(isAccepted ? { sentAt: acceptedAt ?? job.updatedAt } : {}),
      ...(hasAcceptedAt ? { acceptedAt } : {}),
      ...(hasDeliveredAt ? { deliveredAt } : {}),
      ...(hasReadAt ? { readAt } : {}),
      ...(hasError
        ? {
            error: {
              ...(hasErrorCode ? { code: errorCode } : {}),
              ...(hasErrorMessage ? { message: errorMessage } : {}),
            },
          }
        : {}),
    },
  };
}
