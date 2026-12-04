import type { WhatsAppIncomingMessage, WhatsAppMessageKey } from '@/providers/whatsapp/types';
import { MAX_UNREAD_KEYS_PER_CHAT } from '@/shared/core/constants';

export class UnreadTracker {
  private readonly unread = new Map<string, WhatsAppMessageKey[]>();

  addMessage(message: WhatsAppIncomingMessage): void {
    const key = message.key;
    const jid = key.remoteJid;
    const hasJid = typeof jid === 'string' && jid.length > 0;
    const isFromMe = key.fromMe === true;
    const isInvalid = !hasJid || isFromMe;
    if (isInvalid) {
      return;
    }
    const current = this.unread.get(jid) ?? [];
    current.push(key);
    const isOverLimit = current.length > MAX_UNREAD_KEYS_PER_CHAT;
    if (isOverLimit) {
      current.shift();
    }
    this.unread.set(jid, current);
  }

  addMessages(messages: readonly WhatsAppIncomingMessage[]): void {
    for (const message of messages) {
      this.addMessage(message);
    }
  }

  takeForJid(jid: string, limit: number): WhatsAppMessageKey[] {
    const current = this.unread.get(jid) ?? [];
    const taken = current.slice(0, limit);
    const remaining = current.slice(limit);
    const hasRemaining = remaining.length > 0;
    if (hasRemaining) {
      this.unread.set(jid, remaining);
    } else {
      this.unread.delete(jid);
    }
    return taken;
  }

  clearJid(jid: string): void {
    this.unread.delete(jid);
  }
}
