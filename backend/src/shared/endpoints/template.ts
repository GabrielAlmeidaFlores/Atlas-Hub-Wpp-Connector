import { ENDPOINT_TEMPLATE_PATTERN } from '@/shared/core/constants';
import { readPath } from '@/shared/endpoints/path';
import type { EndpointSource } from '@/shared/endpoints/types';

export interface TemplateResult {
  readonly text: string;
  readonly missing: readonly string[];
}

function scalarText(value: unknown): string | null {
  const isString = typeof value === 'string';
  if (isString) return value;
  const isNumber = typeof value === 'number';
  if (isNumber) return String(value);
  const isBoolean = typeof value === 'boolean';
  if (isBoolean) return String(value);
  return null;
}

export function renderTemplate(template: string, source: EndpointSource): TemplateResult {
  const missing: string[] = [];
  const replaceMatch = (match: string, rawPath: string): string => {
    const path = rawPath.trim();
    const value = readPath(source, path);
    const rendered = scalarText(value);
    const isMissing = rendered === null;
    const isNotMissing = !isMissing;
    if (isNotMissing) {
      return rendered;
    }
    missing.push(path);
    return match;
  };
  const text = template.replace(ENDPOINT_TEMPLATE_PATTERN, replaceMatch);
  return { text, missing };
}
