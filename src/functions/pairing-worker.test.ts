import { describe, expect, it, vi } from 'vitest';
import { createPairingWorker } from '@/functions/pairing-worker';
import {
  CONNECTION_STATUS_PAIRED,
  CONNECTION_STATUS_PAIRING,
  STATE_PK_LOCK,
  STATE_SK_PAIRING,
  STATE_SK_SOCKET,
} from '@/shared/core/constants';
import { ConnectionService } from '@/shared/connection/connection-service';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';
import {
  WHATSAPP_CONNECTION_CLOSE,
  WHATSAPP_CONNECTION_OPEN,
  WHATSAPP_DISCONNECT_LOGGED_OUT,
  WHATSAPP_DISCONNECT_RESTART_REQUIRED,
  type WhatsAppAuthState,
  type WhatsAppConnectionUpdate,
  type WhatsAppProvider,
  type WhatsAppSocket,
} from '@/providers/whatsapp/types';

type Listener = (update: WhatsAppConnectionUpdate) => void;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function createFakeSocket(): {
  readonly socket: WhatsAppSocket;
  readonly emit: (update: WhatsAppConnectionUpdate) => void;
  readonly close: ReturnType<typeof vi.fn>;
} {
  const listeners: Listener[] = [];
  const close = vi.fn().mockResolvedValue(undefined);
  const socket = {
    waitForOpen: vi.fn().mockResolvedValue(undefined),
    getPhoneNumber: vi.fn().mockReturnValue('5511999999999'),
    onConnectionUpdate: (listener: Listener): void => {
      listeners.push(listener);
    },
    onMessagesUpsert: vi.fn(),
    saveCredentials: vi.fn().mockResolvedValue(undefined),
    sendPresence: vi.fn().mockResolvedValue(undefined),
    readMessages: vi.fn().mockResolvedValue(undefined),
    sendText: vi.fn(),
    close,
  } as unknown as WhatsAppSocket;
  const emit = (update: WhatsAppConnectionUpdate): void => {
    for (const listener of listeners) {
      listener(update);
    }
  };
  return { socket, emit, close };
}

function createProvider(socket: WhatsAppSocket): WhatsAppProvider {
  const authState: WhatsAppAuthState = {
    providerState: {},
    saveCreds: vi.fn().mockResolvedValue(undefined),
  };
  return {
    loadAuthState: vi.fn().mockResolvedValue(authState),
    connect: vi.fn().mockReturnValue(socket),
  };
}

function createSequentialProvider(sockets: WhatsAppSocket[]): {
  readonly provider: WhatsAppProvider;
  readonly connect: ReturnType<typeof vi.fn>;
} {
  const authState: WhatsAppAuthState = {
    providerState: {},
    saveCreds: vi.fn().mockResolvedValue(undefined),
  };
  const queue = [...sockets];
  const connect = vi.fn(() => {
    const socket = queue.shift();
    if (socket === undefined) {
      throw new Error('no socket available');
    }
    return socket;
  });
  return {
    provider: {
      loadAuthState: vi.fn().mockResolvedValue(authState),
      connect,
    },
    connect,
  };
}

function createFailingProvider(): WhatsAppProvider {
  const authState: WhatsAppAuthState = {
    providerState: {},
    saveCreds: vi.fn().mockResolvedValue(undefined),
  };
  return {
    loadAuthState: vi.fn().mockResolvedValue(authState),
    connect: vi.fn(() => {
      throw new Error('socket failed');
    }),
  };
}

describe('createPairingWorker', () => {
  it('stores QR, marks PAIRED on open and releases locks', async () => {
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    const { socket, emit, close } = createFakeSocket();
    const worker = createPairingWorker({
      state,
      connections,
      provider: createProvider(socket),
      now: Date.now,
      timeoutMs: 5_000,
    });

    const run = worker();
    await delay(10);

    emit({ qr: 'qr-value' });
    await delay(10);
    await expect(connections.getQr()).resolves.toMatchObject({ qr: 'qr-value' });

    emit({ connection: WHATSAPP_CONNECTION_OPEN });
    await run;

    await expect(connections.getStatus()).resolves.toMatchObject({
      status: CONNECTION_STATUS_PAIRED,
      phone: '5511999999999',
    });
    await expect(connections.getQr()).resolves.toBeNull();
    expect(await state.get(STATE_PK_LOCK, STATE_SK_SOCKET)).toBeNull();
    expect(await state.get(STATE_PK_LOCK, STATE_SK_PAIRING)).toBeNull();
    expect(close).toHaveBeenCalled();
  });

  it('releases locks when socket creation fails', async () => {
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    const worker = createPairingWorker({
      state,
      connections,
      provider: createFailingProvider(),
      now: Date.now,
      timeoutMs: 5_000,
    });

    await worker();

    await expect(connections.getStatus()).resolves.toMatchObject({
      status: 'UNPAIRED',
    });
    expect(await state.get(STATE_PK_LOCK, STATE_SK_SOCKET)).toBeNull();
    expect(await state.get(STATE_PK_LOCK, STATE_SK_PAIRING)).toBeNull();
  });

  it('reconnects after restart required and marks PAIRED only when open', async () => {
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    const first = createFakeSocket();
    const second = createFakeSocket();
    const { provider, connect } = createSequentialProvider([first.socket, second.socket]);
    const worker = createPairingWorker({
      state,
      connections,
      provider,
      now: Date.now,
      timeoutMs: 5_000,
    });

    const run = worker();
    await delay(10);
    first.emit({
      connection: WHATSAPP_CONNECTION_CLOSE,
      disconnectReason: WHATSAPP_DISCONNECT_RESTART_REQUIRED,
    });
    await delay(10);

    expect(connect).toHaveBeenCalledTimes(2);
    await expect(connections.getStatus()).resolves.toMatchObject({
      status: CONNECTION_STATUS_PAIRING,
    });

    second.emit({ connection: WHATSAPP_CONNECTION_OPEN });
    await run;

    await expect(connections.getStatus()).resolves.toMatchObject({
      status: CONNECTION_STATUS_PAIRED,
    });

    second.emit({ connection: WHATSAPP_CONNECTION_CLOSE });
    await delay(10);

    await expect(connections.getStatus()).resolves.toMatchObject({
      status: CONNECTION_STATUS_PAIRED,
    });
  });

  it('marks LOGGED_OUT when the connection closes with loggedOut', async () => {
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    const { socket, emit } = createFakeSocket();
    const worker = createPairingWorker({
      state,
      connections,
      provider: createProvider(socket),
      now: Date.now,
      timeoutMs: 5_000,
    });

    const run = worker();
    await delay(10);
    emit({
      connection: WHATSAPP_CONNECTION_CLOSE,
      disconnectReason: WHATSAPP_DISCONNECT_LOGGED_OUT,
    });
    await run;

    await expect(connections.getStatus()).resolves.toMatchObject({
      status: 'LOGGED_OUT',
    });
  });
});
