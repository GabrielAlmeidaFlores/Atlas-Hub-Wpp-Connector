import { randomInt as cryptoRandomInt } from 'node:crypto';
import { createLogger } from '@/shared/core/logger';
import { ulid } from 'ulid';
import {
  ENDPOINT_MAX_PER_ENVIRONMENT,
  ENDPOINT_RATE_LIMIT_DEFAULT_PER_MINUTE,
  ENDPOINT_RATE_LIMIT_PK_PREFIX,
  ENDPOINT_RATE_LIMIT_WINDOW_SECONDS,
} from '@/shared/core/constants';
import {
  EndpointLimitError,
  EndpointNotFoundError,
  EndpointRateLimitError,
} from '@/shared/endpoints/errors';
import { mapEndpointPayload } from '@/shared/endpoints/mapping';
import { generateEndpointToken } from '@/shared/endpoints/token';
import type {
  CreatedEndpoint,
  EndpointInput,
  EndpointMappingResult,
  EndpointRecord,
  EndpointRepository,
  EndpointRequestPage,
  EndpointRequestRecord,
  EndpointSource,
  EndpointUpdateInput,
  EndpointVariantReservation,
  RotatedEndpointToken,
} from '@/shared/endpoints/types';
import type { StateRepository } from '@/shared/state/state-repository';

const RATE_LIMIT_WINDOW_MS = 60_000;
const RESERVATION_RELEASE_FAILED = 'Falha ao liberar reserva de variante';
const log = createLogger('endpointService');
const DEFAULT_RANDOM_INT = (min: number, max: number): number => cryptoRandomInt(min, max + 1);

interface EndpointRequestQueryResult {
  readonly endpoint: EndpointRecord;
  readonly page: EndpointRequestPage;
}

function nowIso(now: number): string {
  return new Date(now).toISOString();
}

function compareCreatedAt(first: EndpointRecord, second: EndpointRecord): number {
  return second.createdAt.localeCompare(first.createdAt);
}

export class EndpointService {
  constructor(
    private readonly repository: EndpointRepository,
    private readonly state: StateRepository,
    private readonly randomInt: (min: number, max: number) => number = DEFAULT_RANDOM_INT,
  ) {}

  async create(
    input: EndpointInput,
    actor: { readonly userId: string },
    now = Date.now(),
  ): Promise<CreatedEndpoint> {
    const current = await this.repository.list();
    const isLimitReached = current.length >= ENDPOINT_MAX_PER_ENVIRONMENT;
    if (isLimitReached) throw new EndpointLimitError();
    const token = generateEndpointToken();
    const timestamp = nowIso(now);
    const endpoint: EndpointRecord = {
      endpointId: ulid(now),
      slug: input.slug,
      name: input.name,
      enabled: input.enabled ?? true,
      authMode: 'token',
      authTokenHash: token.tokenHash,
      authTokenPrefix: token.tokenPrefix,
      rateLimitPerMinute: input.rateLimitPerMinute ?? ENDPOINT_RATE_LIMIT_DEFAULT_PER_MINUTE,
      requiredPaths: input.requiredPaths ?? [],
      mapping: input.mapping,
      envs: input.envs ?? {},
      conditions: input.conditions ?? [],
      createdAt: timestamp,
      updatedAt: timestamp,
      createdBy: actor.userId,
    };
    await this.repository.create(endpoint);
    return { endpoint, token: token.token };
  }

  async list(): Promise<readonly EndpointRecord[]> {
    const items = await this.repository.list();
    return [...items].sort(compareCreatedAt);
  }

  async getBySlug(slug: string): Promise<EndpointRecord> {
    const endpoint = await this.repository.getBySlug(slug);
    const isMissing = endpoint === null;
    if (isMissing) throw new EndpointNotFoundError();
    return endpoint;
  }

  async update(
    slug: string,
    input: EndpointUpdateInput,
    now = Date.now(),
  ): Promise<EndpointRecord> {
    const current = await this.getBySlug(slug);
    const next: EndpointRecord = {
      ...current,
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.enabled === undefined ? {} : { enabled: input.enabled }),
      ...(input.rateLimitPerMinute === undefined
        ? {}
        : { rateLimitPerMinute: input.rateLimitPerMinute }),
      ...(input.requiredPaths === undefined ? {} : { requiredPaths: input.requiredPaths }),
      ...(input.mapping === undefined ? {} : { mapping: input.mapping }),
      ...(input.envs === undefined ? {} : { envs: input.envs }),
      ...(input.conditions === undefined ? {} : { conditions: input.conditions }),
      updatedAt: nowIso(now),
    };
    const updated = await this.repository.update(next);
    const isMissing = updated === null;
    if (isMissing) throw new EndpointNotFoundError();
    return updated;
  }

  async rotateToken(slug: string, now = Date.now()): Promise<RotatedEndpointToken> {
    const current = await this.getBySlug(slug);
    const token = generateEndpointToken();
    const updated = await this.repository.update({
      ...current,
      authTokenHash: token.tokenHash,
      authTokenPrefix: token.tokenPrefix,
      updatedAt: nowIso(now),
    });
    const isMissing = updated === null;
    if (isMissing) throw new EndpointNotFoundError();
    return { token: token.token, tokenPrefix: token.tokenPrefix };
  }

  async delete(slug: string): Promise<void> {
    const current = await this.getBySlug(slug);
    await this.repository.delete(current.endpointId, current.slug);
  }

  async consumeRateLimit(endpoint: EndpointRecord, now = Date.now()): Promise<void> {
    const window = Math.floor(now / RATE_LIMIT_WINDOW_MS);
    const count = await this.state.incrementCounter(
      `${ENDPOINT_RATE_LIMIT_PK_PREFIX}${endpoint.endpointId}`,
      String(window),
      ENDPOINT_RATE_LIMIT_WINDOW_SECONDS,
    );
    const isOverLimit = count > endpoint.rateLimitPerMinute;
    if (isOverLimit) throw new EndpointRateLimitError();
  }

  async map(
    endpoint: EndpointRecord,
    source: EndpointSource,
    options: { readonly preview?: boolean } = {},
  ): Promise<EndpointMappingResult> {
    const preview = options.preview;
    const hasPreview = preview !== undefined;
    return mapEndpointPayload(endpoint, source, {
      state: this.state,
      randomInt: this.randomInt,
      ...(hasPreview ? { preview } : {}),
    });
  }

  async releaseReservation(reservation: EndpointVariantReservation): Promise<void> {
    try {
      await this.state.releaseCounter(reservation.pk, reservation.sk, reservation.count);
    } catch {
      log.warn(RESERVATION_RELEASE_FAILED, { reservationPk: reservation.pk });
    }
  }

  async recordRequest(record: EndpointRequestRecord): Promise<void> {
    await this.repository.putRequest(record);
  }

  async listRequests(
    slug: string,
    limit: number,
    cursor?: string,
  ): Promise<EndpointRequestQueryResult> {
    const endpoint = await this.getBySlug(slug);
    const page = await this.repository.listRequests(endpoint.endpointId, limit, cursor);
    return { endpoint, page };
  }
}
