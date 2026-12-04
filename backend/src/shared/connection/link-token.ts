import { createHash, randomBytes } from 'node:crypto';
import {
  CONNECT_LINK_TOKEN_ENCODING,
  CONNECT_LINK_TOKEN_PATTERN,
  CONNECT_LINK_TOKEN_PREFIX,
  CONNECT_LINK_TOKEN_RANDOM_BYTES,
  HASH_ALGORITHM,
  HEX_ENCODING,
} from '@/shared/core/constants';

export interface GeneratedConnectLinkToken {
  readonly token: string;
  readonly linkId: string;
}

export function hashConnectLinkToken(token: string): string {
  return createHash(HASH_ALGORITHM).update(token).digest(HEX_ENCODING);
}

export function generateConnectLinkToken(): GeneratedConnectLinkToken {
  const randomPart = randomBytes(CONNECT_LINK_TOKEN_RANDOM_BYTES).toString(
    CONNECT_LINK_TOKEN_ENCODING,
  );
  const token = `${CONNECT_LINK_TOKEN_PREFIX}${randomPart}`;
  return {
    token,
    linkId: hashConnectLinkToken(token),
  };
}

export function isValidConnectLinkToken(token: string): boolean {
  return CONNECT_LINK_TOKEN_PATTERN.test(token);
}
