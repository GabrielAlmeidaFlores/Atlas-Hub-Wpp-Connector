import {
  EMPTY_STRING,
  ENDPOINT_WEBHOOK_EVENT_ACCEPTED,
  ENDPOINT_WEBHOOK_EVENT_DELIVERED,
  ENDPOINT_WEBHOOK_EVENT_READ,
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
} from '@/shared/core/constants';
import type { BuildWebhookPayloadInput, EndpointWebhookPayload } from '@/shared/webhooks/types';

function resolveStatusLabel(input: BuildWebhookPayloadInput): string {
  const isAccepted =
    input.event === ENDPOINT_WEBHOOK_EVENT_ACCEPTED || input.event === ENDPOINT_WEBHOOK_EVENT_SENT;
  if (isAccepted) {
    return WEBHOOK_STATUS_LABEL_ACCEPTED;
  }
  const isDelivered = input.event === ENDPOINT_WEBHOOK_EVENT_DELIVERED;
  if (isDelivered) {
    return WEBHOOK_STATUS_LABEL_DELIVERED;
  }
  const isRead = input.event === ENDPOINT_WEBHOOK_EVENT_READ;
  if (isRead) {
    return WEBHOOK_STATUS_LABEL_READ;
  }
  const isInvalidRecipient = input.job.errorCode === MESSAGE_ERROR_INVALID_RECIPIENT;
  if (isInvalidRecipient) {
    return WEBHOOK_STATUS_LABEL_INVALID_RECIPIENT;
  }
  const isDeliveryUnknown = input.job.errorCode === MESSAGE_ERROR_DELIVERY_UNKNOWN;
  if (isDeliveryUnknown) {
    return WEBHOOK_STATUS_LABEL_DELIVERY_UNKNOWN;
  }
  return WEBHOOK_STATUS_LABEL_FAILED;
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
