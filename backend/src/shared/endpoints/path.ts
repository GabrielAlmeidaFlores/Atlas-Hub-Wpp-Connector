import {
  ENDPOINT_PATH_ROOT_BODY,
  ENDPOINT_PATH_ROOT_ENDPOINT,
  ENDPOINT_PATH_ROOT_ENV,
  ENDPOINT_PATH_ROOT_HEADERS,
  ENDPOINT_PATH_ROOT_NOW,
  ENDPOINT_PATH_ROOT_QUERY,
  ENDPOINT_PATH_SEPARATOR,
} from '@/shared/core/constants';
import type { EndpointSource } from '@/shared/endpoints/types';

type PathContainer = Record<string, unknown> | readonly unknown[];

function isContainer(value: unknown): value is PathContainer {
  const isObject = typeof value === 'object';
  const isNotNull = value !== null;
  const isContainerValue = isObject && isNotNull;
  return isContainerValue;
}

function asContainer(value: unknown): PathContainer | undefined {
  const isContainerValue = isContainer(value);
  return isContainerValue ? value : undefined;
}

function rootValue(source: EndpointSource, root: string): unknown {
  switch (root) {
    case ENDPOINT_PATH_ROOT_BODY:
      return source.body;
    case ENDPOINT_PATH_ROOT_HEADERS:
      return source.headers;
    case ENDPOINT_PATH_ROOT_QUERY:
      return source.query;
    case ENDPOINT_PATH_ROOT_ENV:
      return source.env;
    case ENDPOINT_PATH_ROOT_ENDPOINT:
      return {
        endpointId: source.endpoint.endpointId,
        slug: source.endpoint.slug,
        name: source.endpoint.name,
      };
    case ENDPOINT_PATH_ROOT_NOW:
      return source.now;
    default:
      return undefined;
  }
}

export function readPath(source: EndpointSource, path: string): unknown {
  const [root, ...segments] = path.split(ENDPOINT_PATH_SEPARATOR);
  const initial = root === undefined ? undefined : rootValue(source, root);
  let current: unknown = initial;
  for (const segment of segments) {
    const currentRecord = asContainer(current);
    const isCurrentRecordMissing = currentRecord === undefined;
    if (isCurrentRecordMissing) {
      return undefined;
    }
    const hasSegment = segment in currentRecord;
    const isSegmentMissing = !hasSegment;
    if (isSegmentMissing) {
      return undefined;
    }
    current = (currentRecord as Record<string, unknown>)[segment];
  }
  return current;
}
