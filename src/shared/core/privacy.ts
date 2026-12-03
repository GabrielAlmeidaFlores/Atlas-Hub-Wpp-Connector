const MASK_PREFIX = '***';
const VISIBLE_DIGITS = 4;

export function maskPhone(phone: string): string {
  const hasEnoughDigits = phone.length > VISIBLE_DIGITS;
  if (hasEnoughDigits) {
    return `${MASK_PREFIX}${phone.slice(-VISIBLE_DIGITS)}`;
  }
  return phone;
}
