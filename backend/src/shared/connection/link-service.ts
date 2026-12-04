import {
  CONNECT_LINK_ATTRIBUTE_CREATED_AT,
  CONNECT_LINK_ATTRIBUTE_CREATED_BY,
  CONNECT_LINK_ATTRIBUTE_CREATED_BY_EMAIL,
  CONNECT_LINK_ATTRIBUTE_ALLOW_REPLACE,
  CONNECT_LINK_ATTRIBUTE_EXPIRES_AT,
  CONNECT_LINK_ATTRIBUTE_EXPIRES_AT_EPOCH,
  CONNECT_LINK_ATTRIBUTE_LINK_ID,
  CONNECT_LINK_ATTRIBUTE_REVOKED_AT,
  CONNECT_LINK_ATTRIBUTE_STATUS,
  CONNECT_LINK_ATTRIBUTE_USED_AT,
  CONNECT_LINK_MAX_LIST,
  CONNECT_LINK_PATH_PREFIX,
  CONNECT_LINK_RATE_LIMIT_PK_PREFIX,
  CONNECT_LINK_RATE_LIMIT_WINDOW_SECONDS,
  CONNECT_LINK_STATUS_EXPIRED,
  CONNECT_LINK_STATUS_PENDING,
  CONNECT_LINK_STATUS_REVOKED,
  CONNECT_LINK_STATUS_USED,
  CONNECT_LINK_STATUSES,
  CONNECT_LINK_TTL_GRACE_SECONDS,
  CONNECTION_STATUS_CONNECTED,
  CONNECTION_STATUS_PAIRED,
  MILLISECONDS_PER_HOUR,
  MILLISECONDS_PER_SECOND,
  STATE_PK_CONNECT_LINK,
} from '@/shared/core/constants';
import { createLogger } from '@/shared/core/logger';
import {
  ConnectLinkNotFoundError,
  ConnectLinkRateLimitError,
} from '@/shared/connection/link-errors';
import {
  generateConnectLinkToken,
  hashConnectLinkToken,
  isValidConnectLinkToken,
} from '@/shared/connection/link-token';
import type {
  ConnectLinkActor,
  ConnectLinkRecord,
  ConnectLinkStatus,
  ConnectLinkSummary,
  CreatedConnectLink,
  ResolvedConnectLink,
} from '@/shared/connection/link-types';
import type { ConnectionSnapshot } from '@/shared/connection/types';
import type { StateRecord, StateRepository } from '@/shared/state/state-repository';

const CONNECT_LINK_STATUS_VALUES: readonly string[] = CONNECT_LINK_STATUSES;
const INVALID_LINK_RECORD = 'Registro de link inválido';
const INVALID_LINK_SKIPPED = 'Link inválido ignorado';
const log = createLogger('connectLink');
const RESOLVED_KIND_VALID = 'VALID';
const RESOLVED_KIND_INVALID = 'INVALID';
const RESOLVED_KIND_EXPIRED = 'EXPIRED';
const RESOLVED_KIND_REVOKED = 'REVOKED';
const RESOLVED_KIND_USED = 'USED';
const RESOLVED_KIND_CONNECTED = 'CONNECTED';

function readRequiredString(value: unknown): string {
  const isString = typeof value === 'string';
  const isNotString = !isString;
  if (isNotString) {
    throw new Error(INVALID_LINK_RECORD);
  }
  return value;
}

function readOptionalString(value: unknown): string | undefined {
  const isString = typeof value === 'string';
  return isString ? value : undefined;
}

function readNumber(value: unknown): number {
  const isNumber = typeof value === 'number';
  const isNotNumber = !isNumber;
  if (isNotNumber) {
    throw new Error(INVALID_LINK_RECORD);
  }
  return value;
}

function readOptionalBoolean(value: unknown): boolean {
  const isTrue = value === true;
  return isTrue;
}

function readStatus(value: unknown): ConnectLinkStatus {
  const isString = typeof value === 'string';
  const isKnown = isString ? CONNECT_LINK_STATUS_VALUES.includes(value) : false;
  const isUnknown = !isKnown;
  if (isUnknown) {
    throw new Error(INVALID_LINK_RECORD);
  }
  return value as ConnectLinkStatus;
}

function tryToLinkRecord(value: Readonly<Record<string, unknown>>): ConnectLinkRecord | null {
  try {
    return toLinkRecord(value);
  } catch {
    return null;
  }
}

function toLinkRecord(value: Readonly<Record<string, unknown>>): ConnectLinkRecord {
  const linkId = readRequiredString(value[CONNECT_LINK_ATTRIBUTE_LINK_ID]);
  const status = readStatus(value[CONNECT_LINK_ATTRIBUTE_STATUS]);
  const createdBy = readRequiredString(value[CONNECT_LINK_ATTRIBUTE_CREATED_BY]);
  const createdByEmail = readRequiredString(value[CONNECT_LINK_ATTRIBUTE_CREATED_BY_EMAIL]);
  const createdAt = readRequiredString(value[CONNECT_LINK_ATTRIBUTE_CREATED_AT]);
  const expiresAt = readRequiredString(value[CONNECT_LINK_ATTRIBUTE_EXPIRES_AT]);
  const expiresAtEpoch = readNumber(value[CONNECT_LINK_ATTRIBUTE_EXPIRES_AT_EPOCH]);
  const allowReplace = readOptionalBoolean(value[CONNECT_LINK_ATTRIBUTE_ALLOW_REPLACE]);
  const usedAt = readOptionalString(value[CONNECT_LINK_ATTRIBUTE_USED_AT]);
  const revokedAt = readOptionalString(value[CONNECT_LINK_ATTRIBUTE_REVOKED_AT]);
  const hasUsedAt = usedAt !== undefined;
  const hasRevokedAt = revokedAt !== undefined;
  return {
    linkId,
    status,
    createdBy,
    createdByEmail,
    createdAt,
    expiresAt,
    expiresAtEpoch,
    allowReplace,
    ...(hasUsedAt ? { usedAt } : {}),
    ...(hasRevokedAt ? { revokedAt } : {}),
  };
}

function toValue(link: ConnectLinkRecord): Record<string, unknown> {
  const usedAt = link.usedAt;
  const revokedAt = link.revokedAt;
  const hasUsedAt = usedAt !== undefined;
  const hasRevokedAt = revokedAt !== undefined;
  return {
    [CONNECT_LINK_ATTRIBUTE_LINK_ID]: link.linkId,
    [CONNECT_LINK_ATTRIBUTE_STATUS]: link.status,
    [CONNECT_LINK_ATTRIBUTE_CREATED_BY]: link.createdBy,
    [CONNECT_LINK_ATTRIBUTE_CREATED_BY_EMAIL]: link.createdByEmail,
    [CONNECT_LINK_ATTRIBUTE_CREATED_AT]: link.createdAt,
    [CONNECT_LINK_ATTRIBUTE_EXPIRES_AT]: link.expiresAt,
    [CONNECT_LINK_ATTRIBUTE_EXPIRES_AT_EPOCH]: link.expiresAtEpoch,
    [CONNECT_LINK_ATTRIBUTE_ALLOW_REPLACE]: link.allowReplace,
    ...(hasUsedAt ? { [CONNECT_LINK_ATTRIBUTE_USED_AT]: usedAt } : {}),
    ...(hasRevokedAt ? { [CONNECT_LINK_ATTRIBUTE_REVOKED_AT]: revokedAt } : {}),
  };
}

function toSummary(link: ConnectLinkRecord, status: ConnectLinkStatus): ConnectLinkSummary {
  const usedAt = link.usedAt;
  const revokedAt = link.revokedAt;
  const hasUsedAt = usedAt !== undefined;
  const hasRevokedAt = revokedAt !== undefined;
  return {
    linkId: link.linkId,
    status,
    createdBy: link.createdBy,
    createdByEmail: link.createdByEmail,
    createdAt: link.createdAt,
    expiresAt: link.expiresAt,
    allowReplace: link.allowReplace,
    ...(hasUsedAt ? { usedAt } : {}),
    ...(hasRevokedAt ? { revokedAt } : {}),
  };
}

function isConnectionActive(connection: ConnectionSnapshot): boolean {
  const isPaired = connection.status === CONNECTION_STATUS_PAIRED;
  const isConnected = connection.status === CONNECTION_STATUS_CONNECTED;
  const isActive = isPaired || isConnected;
  return isActive;
}

function effectiveStatus(
  link: ConnectLinkRecord,
  now: number,
  connection: ConnectionSnapshot,
): ConnectLinkStatus {
  const isPending = link.status === CONNECT_LINK_STATUS_PENDING;
  const isNotPending = !isPending;
  if (isNotPending) {
    return link.status;
  }
  const isExpired = now >= link.expiresAtEpoch;
  if (isExpired) {
    return CONNECT_LINK_STATUS_EXPIRED;
  }
  const isActive = isConnectionActive(connection);
  const canReplace = link.allowReplace;
  const isUsedByActiveConnection = isActive && !canReplace;
  return isUsedByActiveConnection ? CONNECT_LINK_STATUS_USED : CONNECT_LINK_STATUS_PENDING;
}

function ttlFor(link: ConnectLinkRecord): number {
  return link.expiresAtEpoch + CONNECT_LINK_TTL_GRACE_SECONDS;
}

function compareByCreatedAtDescending(
  first: ConnectLinkSummary,
  second: ConnectLinkSummary,
): number {
  return second.createdAt.localeCompare(first.createdAt);
}

export interface CreateConnectLinkInput {
  readonly expiresInHours: number;
  readonly actor: ConnectLinkActor;
  readonly allowReplace?: boolean;
}

export interface ListConnectLinksInput {
  readonly now: number;
  readonly connection: ConnectionSnapshot;
}

export class ConnectLinkService {
  constructor(private readonly state: StateRepository) {}

  async create(input: CreateConnectLinkInput, now = Date.now()): Promise<CreatedConnectLink> {
    await this.revokePending(now);
    const generated = generateConnectLinkToken();
    const createdAt = new Date(now).toISOString();
    const expiresAtEpoch = now + input.expiresInHours * MILLISECONDS_PER_HOUR;
    const expiresAt = new Date(expiresAtEpoch).toISOString();
    const allowReplace = input.allowReplace ?? false;
    const link: ConnectLinkRecord = {
      linkId: generated.linkId,
      status: CONNECT_LINK_STATUS_PENDING,
      createdBy: input.actor.userId,
      createdByEmail: input.actor.email,
      createdAt,
      expiresAt,
      expiresAtEpoch,
      allowReplace,
    };
    await this.put(link);
    const linkPath = `/${CONNECT_LINK_PATH_PREFIX}/${generated.token}`;
    return {
      linkId: generated.linkId,
      token: generated.token,
      linkPath,
      expiresAt,
      allowReplace,
    };
  }

  async list(input: ListConnectLinksInput): Promise<readonly ConnectLinkSummary[]> {
    const records = await this.state.listByPk(STATE_PK_CONNECT_LINK, CONNECT_LINK_MAX_LIST);
    const summaries: ConnectLinkSummary[] = [];
    for (const record of records) {
      const link = tryToLinkRecord(record.value);
      const isInvalid = link === null;
      if (isInvalid) {
        log.warn(INVALID_LINK_SKIPPED, { linkId: record.sk });
        continue;
      }
      const status = effectiveStatus(link, input.now, input.connection);
      summaries.push(toSummary(link, status));
    }
    const sorted = [...summaries].sort(compareByCreatedAtDescending);
    return sorted;
  }

  async revoke(linkId: string, now = Date.now()): Promise<ConnectLinkSummary> {
    const record = await this.state.get(STATE_PK_CONNECT_LINK, linkId);
    const isMissing = record === null;
    if (isMissing) {
      throw new ConnectLinkNotFoundError();
    }
    const link = toLinkRecord(record.value);
    const isRevoked = link.status === CONNECT_LINK_STATUS_REVOKED;
    if (isRevoked) {
      return toSummary(link, link.status);
    }
    const revokedAt = new Date(now).toISOString();
    const updated: ConnectLinkRecord = {
      ...link,
      status: CONNECT_LINK_STATUS_REVOKED,
      revokedAt,
    };
    await this.state.put({ ...record, value: toValue(updated) });
    return toSummary(updated, updated.status);
  }

  async resolve(
    token: string,
    connection: ConnectionSnapshot,
    now = Date.now(),
  ): Promise<ResolvedConnectLink> {
    const isValidToken = isValidConnectLinkToken(token);
    const isInvalidToken = !isValidToken;
    if (isInvalidToken) {
      return { kind: RESOLVED_KIND_INVALID };
    }
    const linkId = hashConnectLinkToken(token);
    const record = await this.state.get(STATE_PK_CONNECT_LINK, linkId);
    const isMissing = record === null;
    if (isMissing) {
      return { kind: RESOLVED_KIND_INVALID };
    }
    const link = toLinkRecord(record.value);
    const isRevoked = link.status === CONNECT_LINK_STATUS_REVOKED;
    if (isRevoked) {
      return { kind: RESOLVED_KIND_REVOKED };
    }
    const isExpiredStatus = link.status === CONNECT_LINK_STATUS_EXPIRED;
    if (isExpiredStatus) {
      return { kind: RESOLVED_KIND_EXPIRED };
    }
    const isUsed = link.status === CONNECT_LINK_STATUS_USED;
    if (isUsed) {
      const isActive = isConnectionActive(connection);
      if (isActive) {
        return { kind: RESOLVED_KIND_CONNECTED };
      }
      return { kind: RESOLVED_KIND_USED };
    }
    const isExpired = now >= link.expiresAtEpoch;
    if (isExpired) {
      const expired: ConnectLinkRecord = {
        ...link,
        status: CONNECT_LINK_STATUS_EXPIRED,
      };
      await this.state.put({ ...record, value: toValue(expired) });
      return { kind: RESOLVED_KIND_EXPIRED };
    }
    const isActive = isConnectionActive(connection);
    if (isActive) {
      const canReplace = link.allowReplace;
      if (canReplace) {
        return { kind: RESOLVED_KIND_VALID, linkId };
      }
      const used: ConnectLinkRecord = {
        ...link,
        status: CONNECT_LINK_STATUS_USED,
        usedAt: new Date(now).toISOString(),
      };
      await this.state.put({ ...record, value: toValue(used) });
      return { kind: RESOLVED_KIND_CONNECTED };
    }
    return { kind: RESOLVED_KIND_VALID, linkId };
  }

  async consumeRateLimit(key: string, limit: number, now = Date.now()): Promise<void> {
    const windowMs = CONNECT_LINK_RATE_LIMIT_WINDOW_SECONDS * MILLISECONDS_PER_SECOND;
    const window = Math.floor(now / windowMs);
    const count = await this.state.incrementCounter(
      `${CONNECT_LINK_RATE_LIMIT_PK_PREFIX}${key}`,
      String(window),
      CONNECT_LINK_RATE_LIMIT_WINDOW_SECONDS,
    );
    const isOverLimit = count > limit;
    if (isOverLimit) {
      throw new ConnectLinkRateLimitError();
    }
  }

  private async revokePending(now: number): Promise<void> {
    const records = await this.state.listByPk(STATE_PK_CONNECT_LINK, CONNECT_LINK_MAX_LIST);
    const revokedAt = new Date(now).toISOString();
    for (const record of records) {
      const link = tryToLinkRecord(record.value);
      const isInvalid = link === null;
      if (isInvalid) {
        log.warn(INVALID_LINK_SKIPPED, { linkId: record.sk });
        continue;
      }
      const isPending = link.status === CONNECT_LINK_STATUS_PENDING;
      const isNotPending = !isPending;
      if (isNotPending) {
        continue;
      }
      const updated: ConnectLinkRecord = {
        ...link,
        status: CONNECT_LINK_STATUS_REVOKED,
        revokedAt,
      };
      await this.put(updated, record.ttl);
    }
  }

  private async put(link: ConnectLinkRecord, ttl = ttlFor(link)): Promise<void> {
    const record: StateRecord = {
      pk: STATE_PK_CONNECT_LINK,
      sk: link.linkId,
      value: toValue(link),
      ttl,
    };
    await this.state.put(record);
  }
}
