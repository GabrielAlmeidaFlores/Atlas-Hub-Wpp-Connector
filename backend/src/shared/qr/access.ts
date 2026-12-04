import { timingSafeEqual } from 'node:crypto';
import { getQrAccessToken } from '@/shared/qr/token-provider';

export async function isValidQrToken(token: string): Promise<boolean> {
  const expected = await getQrAccessToken();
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
