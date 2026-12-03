import { timingSafeEqual } from 'node:crypto';
import { STAGE_PROD } from '@/shared/core/constants';
import { IS_LOCAL, LOCAL_ADMIN_TOKEN, LOCAL_MODE, STAGE } from '@/shared/core/env';

export function isLocalAuthEnabled(): boolean {
  const isProduction = STAGE === STAGE_PROD;
  const isNotProduction = !isProduction;
  const isEnabled = IS_LOCAL && LOCAL_MODE && isNotProduction;
  return isEnabled;
}

export function isValidLocalToken(token: string): boolean {
  const isEnabled = isLocalAuthEnabled();
  const isDisabled = !isEnabled;
  if (isDisabled) {
    return false;
  }
  const expected = LOCAL_ADMIN_TOKEN;
  const hasExpected = expected.length > 0;
  const isExpectedMissing = !hasExpected;
  if (isExpectedMissing) {
    return false;
  }
  const providedBuffer = Buffer.from(token);
  const expectedBuffer = Buffer.from(expected);
  const hasSameLength = providedBuffer.length === expectedBuffer.length;
  const hasDifferentLength = !hasSameLength;
  if (hasDifferentLength) {
    return false;
  }
  return timingSafeEqual(providedBuffer, expectedBuffer);
}
