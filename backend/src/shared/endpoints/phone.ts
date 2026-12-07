import {
  DIGITS_PATTERN,
  ENDPOINT_DEFAULT_COUNTRY_CODE,
  ENDPOINT_DEFAULT_COUNTRY_PREFIX,
  ENDPOINT_PHONE_MAX_DIGITS,
  ENDPOINT_PHONE_MIN_DIGITS,
  TYPEOF_STRING,
  WHATSAPP_GROUP_JID_SUFFIX,
  WHATSAPP_JID_SUFFIX,
} from '@/shared/core/constants';

const JID_PREFIX_PATTERN = /^\d+$/;

function hasValidJidPrefix(value: string, suffix: string): boolean {
  const hasSuffix = value.endsWith(suffix);
  const prefix = value.slice(0, value.length - suffix.length);
  const hasPrefix = prefix.length > 0;
  const isNumericPrefix = JID_PREFIX_PATTERN.test(prefix);
  const isValidPrefix = hasSuffix && hasPrefix && isNumericPrefix;
  return isValidPrefix;
}

function resolveJid(value: string): string | null {
  const isIndividual = hasValidJidPrefix(value, WHATSAPP_JID_SUFFIX);
  const isGroup = hasValidJidPrefix(value, WHATSAPP_GROUP_JID_SUFFIX);
  const isValidJid = isIndividual || isGroup;
  return isValidJid ? value : null;
}

export function resolveRecipient(value: unknown): string | null {
  const isString = typeof value === TYPEOF_STRING;
  const isNotString = !isString;
  if (isNotString) return null;
  const text = value as string;
  const hasJid = text.includes('@');
  if (hasJid) {
    return resolveJid(text);
  }
  return normalizePhone(value);
}

export function normalizePhone(value: unknown): string | null {
  const isString = typeof value === TYPEOF_STRING;
  const isNotString = !isString;
  if (isNotString) return null;
  const text = value as string;
  const digits = text.replace(DIGITS_PATTERN, '');
  const isMissing = digits.length === 0;
  if (isMissing) return null;
  const hasCountryCode = digits.startsWith(ENDPOINT_DEFAULT_COUNTRY_CODE);
  const normalized = hasCountryCode ? digits : `${ENDPOINT_DEFAULT_COUNTRY_CODE}${digits}`;
  const isValidLength =
    normalized.length >= ENDPOINT_PHONE_MIN_DIGITS &&
    normalized.length <= ENDPOINT_PHONE_MAX_DIGITS;
  return isValidLength ? `${ENDPOINT_DEFAULT_COUNTRY_PREFIX}${normalized}` : null;
}
