import { describe, expect, it, vi } from 'vitest';
import type { AuthenticationState } from '@whiskeysockets/baileys';

const { makeWASocket } = vi.hoisted(() => ({
  makeWASocket: vi.fn(() => ({})),
}));

vi.mock('@whiskeysockets/baileys', () => ({
  default: makeWASocket,
  Browsers: {
    ubuntu: (browser: string): [string, string, string] => ['Ubuntu', browser, '22.04.4'],
  },
}));

import { connectWhatsApp } from '@/providers/baileys/connection';

describe('Baileys connection', () => {
  it('uses the standard Ubuntu Chrome browser description', () => {
    connectWhatsApp({} as AuthenticationState);

    expect(makeWASocket).toHaveBeenCalledWith(
      expect.objectContaining({
        browser: ['Ubuntu', 'Chrome', '22.04.4'],
      }),
    );
  });
});
