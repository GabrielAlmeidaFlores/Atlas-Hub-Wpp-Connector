import type { WhatsAppIncomingMessage, WhatsAppMessageKey } from '@/providers/whatsapp/types';
import { describe, expect, it } from 'vitest';
import { UnreadTracker } from '@/worker/whatsapp/unread-tracker';

const JID = '5511999999999@s.whatsapp.net';

function message(id: string, fromMe = false): WhatsAppIncomingMessage {
  return {
    key: { remoteJid: JID, id, fromMe },
  };
}

describe('UnreadTracker', () => {
  it('tracks incoming messages and ignores sent messages', () => {
    const tracker = new UnreadTracker();
    tracker.addMessages([message('1'), message('2'), message('3', true)]);

    const keys = tracker.takeForJid(JID, 10);
    expect(keys.map((key: WhatsAppMessageKey) => key.id)).toEqual(['1', '2']);
  });

  it('respects the take limit and preserves remaining keys', () => {
    const tracker = new UnreadTracker();
    tracker.addMessages([message('1'), message('2'), message('3')]);

    const first = tracker.takeForJid(JID, 2);
    const second = tracker.takeForJid(JID, 2);

    expect(first).toHaveLength(2);
    expect(second).toHaveLength(1);
    expect(tracker.takeForJid(JID, 2)).toHaveLength(0);
  });

  it('clears a JID', () => {
    const tracker = new UnreadTracker();
    tracker.addMessage(message('1'));
    tracker.clearJid(JID);
    expect(tracker.takeForJid(JID, 10)).toHaveLength(0);
  });
});
