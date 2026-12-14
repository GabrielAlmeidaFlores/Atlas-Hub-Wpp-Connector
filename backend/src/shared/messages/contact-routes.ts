import {
  CONTACT_DIGITS_MAX_LENGTH,
  CONTACT_DIGITS_MIN_LENGTH,
  DIGITS_PATTERN,
  INBOUND_CONTACT_ROUTE_PK,
  INBOUND_CONTACT_ROUTE_TTL_SECONDS,
  MILLISECONDS_PER_SECOND,
  TYPEOF_STRING,
  WHATSAPP_GROUP_JID_SUFFIX,
  WHATSAPP_JID_SUFFIX,
} from '@/shared/core/constants';
import type { StateRepository } from '@/shared/state/state-repository';

const JID_SEPARATOR = '@';
const DEVICE_SEPARATOR = ':';
const FIELD_ENDPOINT_ID = 'endpointId';
const FIELD_UPDATED_AT = 'updatedAt';
const EMPTY_STRING = '';
const INDIVIDUAL_DOMAIN = WHATSAPP_JID_SUFFIX.slice(1);
const GROUP_DOMAIN = WHATSAPP_GROUP_JID_SUFFIX.slice(1);

function isValidDigits(digits: string): boolean {
  const isLongEnough = digits.length >= CONTACT_DIGITS_MIN_LENGTH;
  const isShortEnough = digits.length <= CONTACT_DIGITS_MAX_LENGTH;
  const isValid = isLongEnough && isShortEnough;
  return isValid;
}

function normalizeUserPart(value: string): string | undefined {
  const [userPart] = value.split(DEVICE_SEPARATOR);
  const isUserPartMissing = userPart === undefined;
  if (isUserPartMissing) return undefined;
  const isEmpty = userPart.length === 0;
  if (isEmpty) return undefined;
  const digits = userPart.replace(DIGITS_PATTERN, '');
  const isValid = isValidDigits(digits);
  return isValid ? digits : undefined;
}

export function normalizeContactDigits(value: string | undefined): string | undefined {
  const isValueMissing = value === undefined;
  if (isValueMissing) return undefined;
  const isEmpty = value.length === 0;
  if (isEmpty) return undefined;
  const hasJid = value.includes(JID_SEPARATOR);
  if (hasJid) {
    const parts = value.split(JID_SEPARATOR);
    const jidValue = parts[0] ?? EMPTY_STRING;
    const domain = parts[1] ?? EMPTY_STRING;
    const isGroup = domain === GROUP_DOMAIN;
    const isIndividual = domain === INDIVIDUAL_DOMAIN;
    const isNotGroup = !isGroup;
    const isSupported = isIndividual && isNotGroup;
    const isNotSupported = !isSupported;
    if (isNotSupported) return undefined;
    return normalizeUserPart(jidValue);
  }
  return normalizeUserPart(value);
}

export async function saveContactRoute(
  state: StateRepository,
  to: string,
  endpointId: string,
  nowMs: number,
): Promise<void> {
  const digits = normalizeContactDigits(to);
  const isDigitsMissing = digits === undefined;
  if (isDigitsMissing) return;
  const timestamp = new Date(nowMs).toISOString();
  const ttl = Math.floor(nowMs / MILLISECONDS_PER_SECOND) + INBOUND_CONTACT_ROUTE_TTL_SECONDS;
  await state.put({
    pk: INBOUND_CONTACT_ROUTE_PK,
    sk: digits,
    ttl,
    value: {
      [FIELD_ENDPOINT_ID]: endpointId,
      [FIELD_UPDATED_AT]: timestamp,
    },
  });
}

export async function findContactRouteEndpointId(
  state: StateRepository,
  value: string | undefined,
): Promise<string | undefined> {
  const digits = normalizeContactDigits(value);
  const isDigitsMissing = digits === undefined;
  if (isDigitsMissing) return undefined;
  const record = await state.get(INBOUND_CONTACT_ROUTE_PK, digits);
  const isRecordMissing = record === null;
  if (isRecordMissing) return undefined;
  const endpointId = record.value[FIELD_ENDPOINT_ID];
  const isNotString = typeof endpointId !== TYPEOF_STRING;
  if (isNotString) return undefined;
  const resolvedEndpointId = endpointId as string;
  const isEmpty = resolvedEndpointId.length === 0;
  return isEmpty ? undefined : resolvedEndpointId;
}
