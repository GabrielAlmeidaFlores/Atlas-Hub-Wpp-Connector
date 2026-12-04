import { createHash, randomBytes } from 'node:crypto';
import {
  API_KEY_ENCODING,
  API_KEY_PREFIX_LENGTH,
  API_KEY_RANDOM_BYTES,
  API_KEY_TOKEN_PREFIX,
  HASH_ALGORITHM,
  HEX_ENCODING,
} from '@/shared/core/constants';

export interface GeneratedApiKey {
  readonly token: string;
  readonly tokenHash: string;
  readonly prefix: string;
}

export function hashApiKey(token: string): string {
  return createHash(HASH_ALGORITHM).update(token).digest(HEX_ENCODING);
}

export function generateApiKey(): GeneratedApiKey {
  const token = `${API_KEY_TOKEN_PREFIX}${randomBytes(API_KEY_RANDOM_BYTES).toString(API_KEY_ENCODING)}`;
  return {
    token,
    tokenHash: hashApiKey(token),
    prefix: token.slice(0, API_KEY_PREFIX_LENGTH),
  };
}
