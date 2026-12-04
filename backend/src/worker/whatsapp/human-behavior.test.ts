import { describe, expect, it, vi } from 'vitest';
import type { WhatsAppMessageKey, WhatsAppSendResult } from '@/providers/whatsapp/types';
import { executeHumanSend, type HumanBehaviorPort } from '@/worker/whatsapp/human-behavior';

const JID = '5511999999999@s.whatsapp.net';
const KEY: WhatsAppMessageKey = { remoteJid: JID, id: '1', fromMe: false };

function createPort(sendText: () => Promise<WhatsAppSendResult>): {
  readonly port: HumanBehaviorPort;
  readonly presence: ReturnType<typeof vi.fn>;
  readonly read: ReturnType<typeof vi.fn>;
  readonly send: ReturnType<typeof vi.fn>;
} {
  const presence = vi.fn().mockResolvedValue(undefined);
  const read = vi.fn().mockResolvedValue(undefined);
  const send = vi.fn().mockImplementation(sendText);
  return {
    port: {
      sendPresence: presence,
      readMessages: read,
      sendText: send,
    },
    presence,
    read,
    send,
  };
}

describe('executeHumanSend', () => {
  it('marks read, refreshes composing and sends text', async () => {
    const resultPayload: WhatsAppSendResult = { messageId: 'provider-1' };
    const { port, presence, read, send } = createPort(() => Promise.resolve(resultPayload));
    const sleep = vi.fn().mockResolvedValue(undefined);

    const result = await executeHumanSend(port, {
      jid: JID,
      text: 'Mensagem teste 1',
      unreadKeys: [KEY],
      typingMinMsPerChar: 1_000,
      typingMaxMsPerChar: 1_000,
      typingMaxTotalMs: 120_000,
      readDelayMinMs: 0,
      readDelayMaxMs: 0,
      presenceRefreshMs: 8_000,
      randomInt: (min: number): number => min,
      sleep,
    });

    expect(result).toBe(resultPayload);
    expect(read).toHaveBeenCalledWith([KEY]);
    expect(presence.mock.calls).toEqual([
      ['available'],
      ['composing', JID],
      ['composing', JID],
      ['composing', JID],
      ['paused', JID],
    ]);
    expect(send).toHaveBeenCalledWith(JID, 'Mensagem teste 1');
    expect(sleep).toHaveBeenCalledTimes(3);
  });

  it('continues sending when presence or read fails', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'provider-1' });
    const port = {
      sendPresence: vi.fn().mockRejectedValue(new Error('presence')),
      readMessages: vi.fn().mockRejectedValue(new Error('read')),
      sendText: send,
    } as unknown as HumanBehaviorPort;

    await executeHumanSend(port, {
      jid: JID,
      text: 'Olá',
      unreadKeys: [KEY],
      typingMinMsPerChar: 0,
      typingMaxMsPerChar: 0,
      typingMaxTotalMs: 0,
      readDelayMinMs: 0,
      readDelayMaxMs: 0,
      presenceRefreshMs: 8_000,
      randomInt: (min: number): number => min,
      sleep: () => Promise.resolve(),
    });

    expect(send).toHaveBeenCalled();
  });
});
