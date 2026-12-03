import { CONNECT_LINK_NOT_FOUND_MESSAGE } from '@/shared/core/constants';

const CONNECT_LINK_RATE_LIMIT_ERROR = 'Connect link rate limit exceeded';

export class ConnectLinkNotFoundError extends Error {
  constructor() {
    super(CONNECT_LINK_NOT_FOUND_MESSAGE);
    this.name = 'ConnectLinkNotFoundError';
  }
}

export class ConnectLinkRateLimitError extends Error {
  constructor() {
    super(CONNECT_LINK_RATE_LIMIT_ERROR);
    this.name = 'ConnectLinkRateLimitError';
  }
}
