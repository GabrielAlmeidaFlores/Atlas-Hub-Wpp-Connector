import { PENDING_SEND_TTL_MS } from '@/shared/core/constants';

interface PendingSend {
  readonly messageId: string;
  readonly expiresAt: number;
}

const pendingSends = new Map<string, PendingSend>();

export function registerPendingSend(
  providerMessageId: string,
  messageId: string,
  nowMs: number = Date.now(),
): void {
  pendingSends.set(providerMessageId, {
    messageId,
    expiresAt: nowMs + PENDING_SEND_TTL_MS,
  });
}

export function resolvePendingSend(
  providerMessageId: string,
  nowMs: number = Date.now(),
): string | undefined {
  const pending = pendingSends.get(providerMessageId);
  const isMissing = pending === undefined;
  if (isMissing) {
    return undefined;
  }
  const isExpired = pending.expiresAt <= nowMs;
  if (isExpired) {
    pendingSends.delete(providerMessageId);
    return undefined;
  }
  return pending.messageId;
}

export function clearPendingSend(providerMessageId: string): void {
  pendingSends.delete(providerMessageId);
}
