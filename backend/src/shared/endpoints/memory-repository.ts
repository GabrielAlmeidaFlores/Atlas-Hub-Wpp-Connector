import { EndpointExistsError } from '@/shared/endpoints/errors';
import type {
  EndpointRecord,
  EndpointRepository,
  EndpointRequestPage,
  EndpointRequestRecord,
} from '@/shared/endpoints/types';

export class MemoryEndpointRepository implements EndpointRepository {
  private readonly endpoints = new Map<string, EndpointRecord>();
  private readonly slugs = new Map<string, string>();
  private readonly requests = new Map<string, EndpointRequestRecord[]>();

  create(record: EndpointRecord): Promise<void> {
    const hasSlug = this.slugs.has(record.slug);
    if (hasSlug) throw new EndpointExistsError();
    this.endpoints.set(record.endpointId, record);
    this.slugs.set(record.slug, record.endpointId);
    return Promise.resolve();
  }

  getBySlug(slug: string): Promise<EndpointRecord | null> {
    const endpointId = this.slugs.get(slug);
    const isMissing = endpointId === undefined;
    if (isMissing) return Promise.resolve(null);
    return this.getById(endpointId);
  }

  getById(endpointId: string): Promise<EndpointRecord | null> {
    return Promise.resolve(this.endpoints.get(endpointId) ?? null);
  }

  list(): Promise<readonly EndpointRecord[]> {
    return Promise.resolve([...this.endpoints.values()]);
  }

  update(record: EndpointRecord): Promise<EndpointRecord | null> {
    const current = this.endpoints.get(record.endpointId);
    const isMissing = current === undefined;
    if (isMissing) return Promise.resolve(null);
    this.endpoints.set(record.endpointId, record);
    return Promise.resolve(record);
  }

  delete(endpointId: string, slug: string): Promise<void> {
    this.endpoints.delete(endpointId);
    this.slugs.delete(slug);
    return Promise.resolve();
  }

  putRequest(record: EndpointRequestRecord): Promise<void> {
    const current = this.requests.get(record.endpointId) ?? [];
    this.requests.set(record.endpointId, [record, ...current]);
    return Promise.resolve();
  }

  listRequests(endpointId: string, limit: number, cursor?: string): Promise<EndpointRequestPage> {
    const current = this.requests.get(endpointId) ?? [];
    const start = cursor === undefined ? 0 : Number(cursor);
    const items = current.slice(start, start + limit);
    const next = start + limit < current.length ? String(start + limit) : undefined;
    const hasNext = next !== undefined;
    return Promise.resolve({
      items,
      ...(hasNext ? { nextCursor: next } : {}),
    });
  }
}
