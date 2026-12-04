import {
  DIGITS_PATTERN,
  ENDPOINT_DEFAULT_COUNTRY_CODE,
  ENDPOINT_DEFAULT_COUNTRY_PREFIX,
  ENDPOINT_PHONE_MAX_DIGITS,
  ENDPOINT_PHONE_MIN_DIGITS,
  TYPEOF_STRING,
} from '@/shared/core/constants';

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
