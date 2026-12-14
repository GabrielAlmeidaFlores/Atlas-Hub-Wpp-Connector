import {
  ENDPOINT_INVALID_METADATA,
  ENDPOINT_INVALID_PHONE,
  ENDPOINT_TEMPLATE_MISSING,
  ENDPOINT_TEXT_MAX_LENGTH,
  ENDPOINT_TEXT_MISSING,
  TYPEOF_STRING,
} from '@/shared/core/constants';
import { conditionsMatch } from '@/shared/endpoints/conditions';
import { resolveRecipient } from '@/shared/endpoints/phone';
import { readPath } from '@/shared/endpoints/path';
import { renderTemplate } from '@/shared/endpoints/template';
import {
  EndpointVariantSelectionError,
  selectEndpointVariant,
} from '@/shared/endpoints/variant-selection';
import type {
  EndpointMappingResult,
  EndpointRecord,
  EndpointSource,
  EndpointVariantReservation,
} from '@/shared/endpoints/types';
import { metadataSchema } from '@/shared/messages/schemas';
import type { StateRepository } from '@/shared/state/state-repository';

const TEXT_TOO_LONG = 'TEXT_TOO_LONG';

export interface EndpointMappingDependencies {
  readonly state: StateRepository;
  readonly randomInt?: (min: number, max: number) => number;
  readonly preview?: boolean;
}

async function releaseReservation(
  dependencies: EndpointMappingDependencies,
  reservation: EndpointVariantReservation | undefined,
): Promise<void> {
  const hasReservation = reservation !== undefined;
  const isReservationMissing = !hasReservation;
  if (isReservationMissing) {
    return;
  }
  await dependencies.state.releaseCounter(reservation.pk, reservation.sk, reservation.count);
}

function scalarText(value: unknown): string | undefined {
  const isString = typeof value === TYPEOF_STRING;
  if (isString) return value as string;
  const isNumber = typeof value === 'number';
  if (isNumber) return String(value);
  const isBoolean = typeof value === 'boolean';
  if (isBoolean) return String(value);
  return undefined;
}

function missingTemplateError(path: string): string {
  return `${ENDPOINT_TEMPLATE_MISSING}:${path}`;
}

export async function mapEndpointPayload(
  endpoint: EndpointRecord,
  source: EndpointSource,
  dependencies: EndpointMappingDependencies,
): Promise<EndpointMappingResult> {
  const matched = conditionsMatch(endpoint.conditions, source);
  const isNotMatched = !matched;
  if (isNotMatched) {
    return { matched: false, errors: [] };
  }
  const errors: string[] = [];
  for (const path of endpoint.requiredPaths) {
    const value = readPath(source, path);
    const isMissing = value === undefined || value === null;
    if (isMissing) errors.push(path);
  }
  const hasErrors = errors.length > 0;
  if (hasErrors) {
    return { matched: true, errors };
  }
  const toValue = readPath(source, endpoint.mapping.to);
  const phone = resolveRecipient(toValue);
  const leadNamePath = endpoint.mapping.leadName;
  const leadNameValue =
    leadNamePath === undefined ? undefined : scalarText(readPath(source, leadNamePath));
  const hasLeadName = leadNameValue !== undefined;
  const isInvalidPhone = phone === null;
  if (isInvalidPhone) {
    return { matched: true, errors: [ENDPOINT_INVALID_PHONE] };
  }
  let selected: Awaited<ReturnType<typeof selectEndpointVariant>>;
  try {
    selected = await selectEndpointVariant(
      endpoint.mapping,
      endpoint.endpointId,
      source.now,
      dependencies,
    );
  } catch (error) {
    const isSelectionError = error instanceof EndpointVariantSelectionError;
    if (isSelectionError) {
      return { matched: true, errors: [error.code] };
    }
    throw error;
  }
  const textTemplate = selected.variant?.text ?? endpoint.mapping.text;
  const hasText = textTemplate !== undefined;
  const isTextMissing = !hasText;
  if (isTextMissing) {
    await releaseReservation(dependencies, selected.reservation);
    return { matched: true, errors: [ENDPOINT_TEXT_MISSING] };
  }
  let rendered: ReturnType<typeof renderTemplate>;
  try {
    rendered = renderTemplate(textTemplate, source);
  } catch (error) {
    await releaseReservation(dependencies, selected.reservation);
    throw error;
  }
  const hasMissingValues = rendered.missing.length > 0;
  if (hasMissingValues) {
    await releaseReservation(dependencies, selected.reservation);
    return {
      matched: true,
      errors: rendered.missing.map(missingTemplateError),
    };
  }
  const isTextTooLong = rendered.text.length > ENDPOINT_TEXT_MAX_LENGTH;
  if (isTextTooLong) {
    await releaseReservation(dependencies, selected.reservation);
    return { matched: true, errors: [TEXT_TOO_LONG] };
  }
  const idempotencyPath = endpoint.mapping.idempotencyKey;
  const idempotencyValue =
    idempotencyPath === undefined ? undefined : scalarText(readPath(source, idempotencyPath));
  const hasIdempotency = idempotencyValue !== undefined;
  const metadataPath = endpoint.mapping.metadataPath;
  const metadataValue = metadataPath === undefined ? undefined : readPath(source, metadataPath);
  const hasMetadataValue = metadataValue !== undefined && metadataValue !== null;
  let metadata: Readonly<Record<string, unknown>> | undefined;
  if (hasMetadataValue) {
    const parsedMetadata = metadataSchema.safeParse(metadataValue);
    const isMetadataInvalid = !parsedMetadata.success;
    if (isMetadataInvalid) {
      await releaseReservation(dependencies, selected.reservation);
      return { matched: true, errors: [ENDPOINT_INVALID_METADATA] };
    }
    metadata = parsedMetadata.data;
  }
  const variantId = selected.variant?.variantId;
  const hasVariantId = variantId !== undefined;
  const reservation = selected.reservation;
  const hasReservation = reservation !== undefined;
  const hasMetadata = metadata !== undefined;
  return {
    matched: true,
    to: phone,
    ...(hasLeadName ? { leadName: leadNameValue } : {}),
    text: rendered.text,
    strategy: selected.strategy,
    ...(hasVariantId ? { variantId } : {}),
    ...(hasReservation ? { reservation } : {}),
    ...(hasIdempotency ? { idempotencyKey: idempotencyValue } : {}),
    ...(hasMetadata ? { metadata } : {}),
    errors: [],
  };
}
