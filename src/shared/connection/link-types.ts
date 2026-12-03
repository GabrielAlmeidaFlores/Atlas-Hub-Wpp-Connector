import type { CONNECT_LINK_STATUSES } from '@/shared/core/constants';

export type ConnectLinkStatus = (typeof CONNECT_LINK_STATUSES)[number];

export interface ConnectLinkRecord {
  readonly linkId: string;
  readonly status: ConnectLinkStatus;
  readonly createdBy: string;
  readonly createdByEmail: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly expiresAtEpoch: number;
  readonly allowReplace: boolean;
  readonly usedAt?: string | undefined;
  readonly revokedAt?: string | undefined;
}

export interface ConnectLinkSummary {
  readonly linkId: string;
  readonly status: ConnectLinkStatus;
  readonly createdBy: string;
  readonly createdByEmail: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly allowReplace: boolean;
  readonly usedAt?: string | undefined;
  readonly revokedAt?: string | undefined;
}

export interface ConnectLinkActor {
  readonly userId: string;
  readonly email: string;
}

export interface CreatedConnectLink {
  readonly linkId: string;
  readonly token: string;
  readonly linkPath: string;
  readonly expiresAt: string;
  readonly allowReplace: boolean;
}

export type ResolvedConnectLink =
  | { readonly kind: 'VALID'; readonly linkId: string }
  | { readonly kind: 'INVALID' }
  | { readonly kind: 'EXPIRED' }
  | { readonly kind: 'REVOKED' }
  | { readonly kind: 'USED' }
  | { readonly kind: 'CONNECTED' };
