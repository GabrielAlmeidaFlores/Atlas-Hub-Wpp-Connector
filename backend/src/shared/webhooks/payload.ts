import {
  EMPTY_STRING,
  ENDPOINT_WEBHOOK_EVENT_SENT,
  TEXT_PREVIEW_LENGTH,
  WEBHOOK_LEAD_NAME_FALLBACK,
  WEBHOOK_STATUS_LABEL_FAILED,
  WEBHOOK_STATUS_LABEL_SENT,
} from '@/shared/core/constants';
import type { BuildWebhookPayloadInput, EndpointWebhookPayload } from '@/shared/webhooks/types';

export function buildWebhookPayload(input: BuildWebhookPayloadInput): EndpointWebhookPayload {
  const job = input.job;
  const text = job.text ?? EMPTY_STRING;
  const textPreview = text.slice(0, TEXT_PREVIEW_LENGTH);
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
  const isSent = input.event === ENDPOINT_WEBHOOK_EVENT_SENT;
  const statusLabel = isSent ? WEBHOOK_STATUS_LABEL_SENT : WEBHOOK_STATUS_LABEL_FAILED;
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
      ...(isSent ? { sentAt: job.updatedAt } : {}),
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
