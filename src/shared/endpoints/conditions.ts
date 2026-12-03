import {
  ENDPOINT_OPERATOR_EQUALS,
  ENDPOINT_OPERATOR_EXISTS,
  ENDPOINT_OPERATOR_NOT_EQUALS,
  ENDPOINT_OPERATOR_NOT_EXISTS,
} from '@/shared/core/constants';
import { readPath } from '@/shared/endpoints/path';
import type { EndpointCondition, EndpointSource } from '@/shared/endpoints/types';

function conditionMatches(condition: EndpointCondition, source: EndpointSource): boolean {
  const value = readPath(source, condition.path);
  const exists = value !== undefined;
  const isMissing = !exists;
  const isEqual = value === condition.value;
  const isDifferent = value !== condition.value;
  switch (condition.operator) {
    case ENDPOINT_OPERATOR_EXISTS:
      return exists;
    case ENDPOINT_OPERATOR_NOT_EXISTS:
      return isMissing;
    case ENDPOINT_OPERATOR_EQUALS:
      return isEqual;
    case ENDPOINT_OPERATOR_NOT_EQUALS:
      return isDifferent;
    default:
      return false;
  }
}

export function conditionsMatch(
  conditions: readonly EndpointCondition[],
  source: EndpointSource,
): boolean {
  for (const condition of conditions) {
    const matches = conditionMatches(condition, source);
    const isMismatch = !matches;
    if (isMismatch) {
      return false;
    }
  }
  return true;
}
