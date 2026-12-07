import type { CONNECTION_STATUSES } from '@/shared/core/constants';

export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

export interface ConnectionSnapshot {
  readonly status: ConnectionStatus;
  readonly lastConnectedAt?: string | undefined;
  readonly pairedAt?: string | undefined;
  readonly warmupCompletedAt?: string | undefined;
  readonly reconnectedAt?: string | undefined;
  readonly phone?: string | undefined;
}

export interface ConnectionUpdates {
  readonly lastConnectedAt?: string | undefined;
  readonly pairedAt?: string | undefined;
  readonly warmupCompletedAt?: string | undefined;
  readonly reconnectedAt?: string | undefined;
  readonly phone?: string | undefined;
}

export interface PairingQr {
  readonly qr: string;
  readonly expiresAt?: string | undefined;
}
