import {
  CONNECTION_STATUSES,
  EMPTY_STRING,
  CONNECTION_STATUS_CONNECTED,
  CONNECTION_STATUS_PAIRED,
  CONNECTION_STATUS_PAIRING,
  CONNECTION_STATUS_UNPAIRED,
  PAIRING_QR_GRACE_MS,
  PAIRING_STALE_MS,
  STATE_ATTRIBUTE_EXPIRES_AT,
  STATE_ATTRIBUTE_LAST_CONNECTED_AT,
  STATE_ATTRIBUTE_PAIRED_AT,
  STATE_ATTRIBUTE_PHONE,
  STATE_ATTRIBUTE_RECONNECTED_AT,
  STATE_ATTRIBUTE_WARMUP_COMPLETED_AT,
  STATE_ATTRIBUTE_QR,
  STATE_ATTRIBUTE_STATUS,
  STATE_ATTRIBUTE_UPDATED_AT,
  STATE_PK_AUTH,
  STATE_PK_CONNECTION,
  STATE_PK_LOCK,
  STATE_PK_PAIRING,
  STATE_SK_QR,
  STATE_SK_SOCKET,
  STATE_SK_STATUS,
  TYPEOF_STRING,
} from '@/shared/core/constants';
import type { StateRepository } from '@/shared/state/state-repository';
import type {
  ConnectionSnapshot,
  ConnectionStatus,
  ConnectionUpdates,
  PairingQr,
} from '@/shared/connection/types';

const KNOWN_STATUSES: readonly string[] = CONNECTION_STATUSES;
const NOT_FOUND_STATUS = CONNECTION_STATUS_UNPAIRED;

function isConnectionStatus(value: unknown): value is ConnectionStatus {
  const isString = typeof value === 'string';
  if (isString) {
    return KNOWN_STATUSES.includes(value);
  }
  return false;
}

function readOptionalString(value: unknown): string | undefined {
  const isString = typeof value === TYPEOF_STRING;
  const isNotString = !isString;
  if (isNotString) {
    return undefined;
  }
  const text = value as string;
  const hasLength = text.length > 0;
  return hasLength ? text : undefined;
}

export class ConnectionService {
  constructor(private readonly stateRepository: StateRepository) {}

  async getStatus(): Promise<ConnectionSnapshot> {
    const record = await this.stateRepository.get(STATE_PK_CONNECTION, STATE_SK_STATUS);
    const isRecordMissing = record === null;
    if (isRecordMissing) {
      return { status: NOT_FOUND_STATUS };
    }
    const rawStatus = record.value[STATE_ATTRIBUTE_STATUS];
    const status = isConnectionStatus(rawStatus) ? rawStatus : NOT_FOUND_STATUS;
    const lastConnectedAt = readOptionalString(record.value[STATE_ATTRIBUTE_LAST_CONNECTED_AT]);
    const pairedAt = readOptionalString(record.value[STATE_ATTRIBUTE_PAIRED_AT]);
    const warmupCompletedAt = readOptionalString(record.value[STATE_ATTRIBUTE_WARMUP_COMPLETED_AT]);
    const reconnectedAt = readOptionalString(record.value[STATE_ATTRIBUTE_RECONNECTED_AT]);
    const phone = readOptionalString(record.value[STATE_ATTRIBUTE_PHONE]);
    const updatedAt = readOptionalString(record.value[STATE_ATTRIBUTE_UPDATED_AT]);
    const hasLastConnectedAt = lastConnectedAt !== undefined;
    const hasPairedAt = pairedAt !== undefined;
    const hasWarmupCompletedAt = warmupCompletedAt !== undefined;
    const hasReconnectedAt = reconnectedAt !== undefined;
    const hasPhone = phone !== undefined;

    const isPairing = status === CONNECTION_STATUS_PAIRING;
    if (isPairing) {
      const nowMs = Date.now();
      const updatedAtMs = updatedAt === undefined ? Number.NaN : Date.parse(updatedAt);
      const isUpdatedAtValid = Number.isFinite(updatedAtMs);
      const isUpdatedAtStale = !isUpdatedAtValid || nowMs - updatedAtMs > PAIRING_STALE_MS;
      const qrRecord = await this.stateRepository.get(STATE_PK_PAIRING, STATE_SK_QR);
      const qrExpiresAt =
        qrRecord === null
          ? undefined
          : readOptionalString(qrRecord.value[STATE_ATTRIBUTE_EXPIRES_AT]);
      const qrExpiresAtMs = qrExpiresAt === undefined ? Number.NaN : Date.parse(qrExpiresAt);
      const hasFreshQr = Number.isFinite(qrExpiresAtMs) && qrExpiresAtMs > nowMs;
      const isQrExpired =
        Number.isFinite(qrExpiresAtMs) && nowMs > qrExpiresAtMs + PAIRING_QR_GRACE_MS;
      const isFreshQrMissing = !hasFreshQr;
      const shouldReportUnpaired = isFreshQrMissing && (isUpdatedAtStale || isQrExpired);
      if (shouldReportUnpaired) {
        return {
          status: CONNECTION_STATUS_UNPAIRED,
          ...(hasLastConnectedAt ? { lastConnectedAt } : {}),
          ...(hasPairedAt ? { pairedAt } : {}),
          ...(hasWarmupCompletedAt ? { warmupCompletedAt } : {}),
          ...(hasReconnectedAt ? { reconnectedAt } : {}),
          ...(hasPhone ? { phone } : {}),
        };
      }
    }

    return {
      status,
      ...(hasLastConnectedAt ? { lastConnectedAt } : {}),
      ...(hasPairedAt ? { pairedAt } : {}),
      ...(hasWarmupCompletedAt ? { warmupCompletedAt } : {}),
      ...(hasReconnectedAt ? { reconnectedAt } : {}),
      ...(hasPhone ? { phone } : {}),
    };
  }

  async setStatus(
    status: ConnectionStatus,
    updates: ConnectionUpdates = {},
  ): Promise<ConnectionSnapshot> {
    const current = await this.getStatus();
    const now = new Date().toISOString();
    const nextLastConnectedAt = updates.lastConnectedAt ?? current.lastConnectedAt;
    const nextPhone = updates.phone ?? current.phone;
    const isReadyStatus =
      status === CONNECTION_STATUS_PAIRED || status === CONNECTION_STATUS_CONNECTED;
    const wasReadyStatus =
      current.status === CONNECTION_STATUS_PAIRED || current.status === CONNECTION_STATUS_CONNECTED;
    const isNewReady = isReadyStatus && !wasReadyStatus;
    const nextPairedAt = updates.pairedAt ?? current.pairedAt ?? (isReadyStatus ? now : undefined);
    const nextWarmupCompletedAt = updates.warmupCompletedAt ?? current.warmupCompletedAt;
    const nextReconnectedAt = updates.reconnectedAt ?? (isNewReady ? now : current.reconnectedAt);
    const hasLastConnectedAt = nextLastConnectedAt !== undefined;
    const hasPairedAt = nextPairedAt !== undefined && nextPairedAt.length > 0;
    const hasWarmupCompletedAt =
      nextWarmupCompletedAt !== undefined && nextWarmupCompletedAt.length > 0;
    const hasReconnectedAt = nextReconnectedAt !== undefined && nextReconnectedAt.length > 0;
    const hasPhone = nextPhone !== undefined;
    const value: Record<string, unknown> = {
      [STATE_ATTRIBUTE_STATUS]: status,
      [STATE_ATTRIBUTE_UPDATED_AT]: now,
      ...(hasLastConnectedAt ? { [STATE_ATTRIBUTE_LAST_CONNECTED_AT]: nextLastConnectedAt } : {}),
      ...(hasPairedAt ? { [STATE_ATTRIBUTE_PAIRED_AT]: nextPairedAt } : {}),
      ...(hasWarmupCompletedAt
        ? { [STATE_ATTRIBUTE_WARMUP_COMPLETED_AT]: nextWarmupCompletedAt }
        : {}),
      ...(hasReconnectedAt ? { [STATE_ATTRIBUTE_RECONNECTED_AT]: nextReconnectedAt } : {}),
      ...(hasPhone ? { [STATE_ATTRIBUTE_PHONE]: nextPhone } : {}),
    };
    await this.stateRepository.put({
      pk: STATE_PK_CONNECTION,
      sk: STATE_SK_STATUS,
      value,
    });
    return {
      status,
      ...(hasLastConnectedAt ? { lastConnectedAt: nextLastConnectedAt } : {}),
      ...(hasPairedAt ? { pairedAt: nextPairedAt } : {}),
      ...(hasWarmupCompletedAt ? { warmupCompletedAt: nextWarmupCompletedAt } : {}),
      ...(hasReconnectedAt ? { reconnectedAt: nextReconnectedAt } : {}),
      ...(hasPhone ? { phone: nextPhone } : {}),
    };
  }

  async isReady(): Promise<boolean> {
    const snapshot = await this.getStatus();
    const isPaired = snapshot.status === CONNECTION_STATUS_PAIRED;
    const isConnected = snapshot.status === CONNECTION_STATUS_CONNECTED;
    const isReady = isPaired || isConnected;
    return isReady;
  }

  async getQr(): Promise<PairingQr | null> {
    const record = await this.stateRepository.get(STATE_PK_PAIRING, STATE_SK_QR);
    const isRecordMissing = record === null;
    if (isRecordMissing) {
      return null;
    }
    const qr = readOptionalString(record.value[STATE_ATTRIBUTE_QR]);
    const isQrMissing = qr === undefined;
    if (isQrMissing) {
      return null;
    }
    const expiresAt = readOptionalString(record.value[STATE_ATTRIBUTE_EXPIRES_AT]);
    const hasExpiresAt = expiresAt !== undefined;
    if (hasExpiresAt) {
      const expiresAtMs = Date.parse(expiresAt);
      const isExpiresAtValid = Number.isFinite(expiresAtMs);
      const isExpired = !isExpiresAtValid || expiresAtMs <= Date.now();
      if (isExpired) {
        return null;
      }
    }
    return {
      qr,
      ...(hasExpiresAt ? { expiresAt } : {}),
    };
  }

  async setQr(qr: string, expiresAt: string): Promise<void> {
    await this.stateRepository.put({
      pk: STATE_PK_PAIRING,
      sk: STATE_SK_QR,
      value: {
        [STATE_ATTRIBUTE_QR]: qr,
        [STATE_ATTRIBUTE_EXPIRES_AT]: expiresAt,
      },
    });
  }

  async markPairing(): Promise<void> {
    await this.stateRepository.deleteByPk(STATE_PK_AUTH);
    await this.stateRepository.delete(STATE_PK_PAIRING, STATE_SK_QR);
    await this.setStatus(CONNECTION_STATUS_PAIRING, {
      pairedAt: EMPTY_STRING,
      warmupCompletedAt: EMPTY_STRING,
      reconnectedAt: EMPTY_STRING,
    });
  }

  async clearPairing(): Promise<void> {
    await this.stateRepository.deleteByPk(STATE_PK_AUTH);
    await this.stateRepository.delete(STATE_PK_PAIRING, STATE_SK_QR);
    await this.stateRepository.delete(STATE_PK_LOCK, STATE_SK_SOCKET);
    await this.setStatus(CONNECTION_STATUS_UNPAIRED, {
      pairedAt: EMPTY_STRING,
      warmupCompletedAt: EMPTY_STRING,
      reconnectedAt: EMPTY_STRING,
    });
  }
}
