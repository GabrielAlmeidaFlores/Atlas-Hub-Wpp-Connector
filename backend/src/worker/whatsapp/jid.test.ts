import { describe, expect, it } from 'vitest';
import { toWhatsAppJid } from '@/worker/whatsapp/jid';

describe('toWhatsAppJid', () => {
  it('formats a phone number as a WhatsApp JID', () => {
    expect(toWhatsAppJid('+55 (11) 99999-9999')).toBe('5511999999999@s.whatsapp.net');
  });

  it('keeps an existing JID unchanged', () => {
    expect(toWhatsAppJid('5511999999999@s.whatsapp.net')).toBe('5511999999999@s.whatsapp.net');
  });
});
