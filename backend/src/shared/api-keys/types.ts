import type { API_KEY_PERMISSIONS } from '@/shared/core/constants';

export type ApiKeyPermission = (typeof API_KEY_PERMISSIONS)[number];

export interface ApiKeyRecord {
  readonly tokenHash: string;
  readonly tokenId: string;
  readonly name: string;
  readonly ownerId: string;
  readonly ownerEmail: string;
  readonly permission: ApiKeyPermission;
  readonly prefix: string;
  readonly createdAt: string;
  readonly expiresAt?: string | undefined;
  readonly lastUsedAt?: string | undefined;
  readonly revokedAt?: string | undefined;
}

export interface ApiKeySummary {
  readonly tokenId: string;
  readonly name: string;
  readonly permission: ApiKeyPermission;
  readonly createdAt: string;
  readonly expiresAt?: string | undefined;
  readonly lastUsedAt?: string | undefined;
  readonly revokedAt?: string | undefined;
}

export interface CreatedApiKey extends ApiKeySummary {
  readonly token: string;
}

export interface ApiKeyActor {
  readonly userId: string;
  readonly email: string;
}

export interface ApiKeyCreateInput {
  readonly name: string;
  readonly permission: ApiKeyPermission;
  readonly expiresInDays: number | null;
}
