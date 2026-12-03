import { DIGITS_PATTERN, WHATSAPP_JID_SUFFIX } from '@/shared/core/constants';

const JID_SEPARATOR = '@';

export function toWhatsAppJid(phone: string): string {
  const hasJid = phone.includes(JID_SEPARATOR);
  if (hasJid) {
    return phone;
  }
  const digits = phone.replace(DIGITS_PATTERN, '');
  return `${digits}${WHATSAPP_JID_SUFFIX}`;
}
