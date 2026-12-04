import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  ENDPOINT_TOKEN_PREFIX,
  ENDPOINT_TOKEN_PREFIX_LENGTH,
  ENDPOINT_TOKEN_RANDOM_BYTES,
  HASH_ALGORITHM,
  HEX_ENCODING,
} from '@/shared/core/constants';

export interface GeneratedEndpointToken {
  readonly token: string;
  readonly tokenHash: string;
  readonly tokenPrefix: string;
}

export function hashEndpointToken(token: string): string {
  return createHash(HASH_ALGORITHM).update(token).digest(HEX_ENCODING);
}

export function generateEndpointToken(): GeneratedEndpointToken {
  const token = `${ENDPOINT_TOKEN_PREFIX}${randomBytes(ENDPOINT_TOKEN_RANDOM_BYTES).toString('base64url')}`;
  return {
    token,
    tokenHash: hashEndpointToken(token),
    tokenPrefix: token.slice(0, ENDPOINT_TOKEN_PREFIX_LENGTH),
  };
}

export function endpointTokenMatches(token: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashEndpointToken(token), HEX_ENCODING);
  const expected = Buffer.from(expectedHash, HEX_ENCODING);
  const hasSameLength = actual.length === expected.length;
  const hasDifferentLength = !hasSameLength;
  if (hasDifferentLength) return false;
  return timingSafeEqual(actual, expected);
}
