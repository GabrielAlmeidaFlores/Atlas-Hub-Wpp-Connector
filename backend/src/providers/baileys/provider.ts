import type {
  AuthenticationState,
  BaileysEventMap,
  ConnectionState,
  WAMessageKey,
  WASocket,
} from '@whiskeysockets/baileys';
import { DisconnectReason } from '@whiskeysockets/baileys';
import { createLogger } from '@/shared/core/logger';
import {
  BAILEYS_CONNECT_TIMEOUT_MS,
  EMPTY_STRING,
  TYPEOF_BOOLEAN,
  TYPEOF_STRING,
} from '@/shared/core/constants';
import { createDynamoDbAuthState } from '@/providers/baileys/auth-state';
import { connectWhatsApp } from '@/providers/baileys/connection';
import {
  WHATSAPP_CONNECTION_CLOSE,
  WHATSAPP_CONNECTION_OPEN,
  WHATSAPP_DISCONNECT_LOGGED_OUT,
  WHATSAPP_DISCONNECT_OTHER,
  WHATSAPP_DISCONNECT_RESTART_REQUIRED,
  type WhatsAppAuthState,
  type WhatsAppConnectionUpdate,
  type WhatsAppIncomingMessage,
  type WhatsAppMessageKey,
  type WhatsAppPresence,
  type WhatsAppProvider,
  type WhatsAppSendResult,
  type WhatsAppSocket,
} from '@/providers/whatsapp/types';
import type { StateRepository } from '@/shared/state/state-repository';

const PROVIDER_NAME = 'baileysProvider';
const CREDS_SAVE_FAILED = 'Falha ao salvar credenciais';
const CREDS_UPDATE_EVENT = 'creds.update';
const CONNECTION_UPDATE_EVENT = 'connection.update';
const MESSAGES_UPSERT_EVENT = 'messages.upsert';
const JID_USER_SEPARATOR = '@';
const JID_DEVICE_SEPARATOR = ':';

const log = createLogger(PROVIDER_NAME);

function phoneFromJid(jid: string | undefined): string | undefined {
  const isJidMissing = jid === undefined;
  if (isJidMissing) {
    return undefined;
  }
  const userPart = jid.split(JID_USER_SEPARATOR)[0] ?? EMPTY_STRING;
  const phone = userPart.split(JID_DEVICE_SEPARATOR)[0] ?? EMPTY_STRING;
  const hasPhone = phone.length > 0;
  return hasPhone ? phone : undefined;
}

function disconnectReason(code: number | undefined): WhatsAppConnectionUpdate['disconnectReason'] {
  const isLoggedOut = code === DisconnectReason.loggedOut;
  if (isLoggedOut) {
    return WHATSAPP_DISCONNECT_LOGGED_OUT;
  }
  const isRestartRequired = code === DisconnectReason.restartRequired;
  if (isRestartRequired) {
    return WHATSAPP_DISCONNECT_RESTART_REQUIRED;
  }
  return WHATSAPP_DISCONNECT_OTHER;
}

function normalizeConnection(
  connection: string | undefined,
): WhatsAppConnectionUpdate['connection'] {
  const isOpen = connection === WHATSAPP_CONNECTION_OPEN;
  if (isOpen) {
    return WHATSAPP_CONNECTION_OPEN;
  }
  const isClose = connection === WHATSAPP_CONNECTION_CLOSE;
  if (isClose) {
    return WHATSAPP_CONNECTION_CLOSE;
  }
  return undefined;
}

interface BoomLikeError {
  readonly output: { readonly statusCode?: number };
}

function isBoomLikeError(error: unknown): error is BoomLikeError {
  const isObject = typeof error === 'object' && error !== null;
  const isNotObject = !isObject;
  if (isNotObject) {
    return false;
  }
  const hasOutput = 'output' in error;
  return hasOutput;
}

function extractStatusCode(error: unknown): number | undefined {
  const isBoomError = isBoomLikeError(error);
  const isNotBoomError = !isBoomError;
  if (isNotBoomError) {
    return undefined;
  }
  return error.output.statusCode;
}

function mapUpdate(update: Partial<ConnectionState>): WhatsAppConnectionUpdate {
  const qr = update.qr;
  const connection = normalizeConnection(update.connection);
  const code = extractStatusCode(update.lastDisconnect?.error);
  const reason = code === undefined ? undefined : disconnectReason(code);
  const hasQr = qr !== undefined;
  const hasConnection = connection !== undefined;
  const hasReason = reason !== undefined;
  return {
    ...(hasQr ? { qr } : {}),
    ...(hasConnection ? { connection } : {}),
    ...(hasReason ? { disconnectReason: reason } : {}),
  };
}

function optionalKeyString(value: unknown): string | undefined {
  const isString = typeof value === TYPEOF_STRING;
  const isNotString = !isString;
  if (isNotString) {
    return undefined;
  }
  return String(value);
}

function optionalKeyBoolean(value: unknown): boolean | undefined {
  const isBoolean = typeof value === TYPEOF_BOOLEAN;
  const isNotBoolean = !isBoolean;
  if (isNotBoolean) {
    return undefined;
  }
  const isTrue = value === true;
  return isTrue;
}

function mapMessageKey(key: WAMessageKey): WhatsAppMessageKey {
  const remoteJid = optionalKeyString(key.remoteJid);
  const id = optionalKeyString(key.id);
  const fromMe = optionalKeyBoolean(key.fromMe);
  const hasRemoteJid = remoteJid !== undefined;
  const hasId = id !== undefined;
  const hasFromMe = fromMe !== undefined;
  return {
    ...(hasRemoteJid ? { remoteJid } : {}),
    ...(hasId ? { id } : {}),
    ...(hasFromMe ? { fromMe } : {}),
  };
}

function mapMessage(
  message: BaileysEventMap['messages.upsert']['messages'][number],
): WhatsAppIncomingMessage {
  return { key: mapMessageKey(message.key) };
}

class BaileysWhatsAppSocket implements WhatsAppSocket {
  constructor(
    private readonly socket: WASocket,
    private readonly authState: WhatsAppAuthState,
  ) {
    const handleCredsUpdate = (): void => {
      void this.authState.saveCreds().catch(this.handleCredsError);
    };
    this.socket.ev.on(CREDS_UPDATE_EVENT, handleCredsUpdate);
  }

  private readonly handleCredsError = (error: unknown): void => {
    const isError = error instanceof Error;
    log.error(CREDS_SAVE_FAILED, {
      error: isError ? error.message : String(error),
    });
  };

  async waitForOpen(): Promise<void> {
    const checkOpen = (update: Partial<ConnectionState>): Promise<boolean> => {
      const connection = update.connection;
      const isOpen = connection === WHATSAPP_CONNECTION_OPEN;
      return Promise.resolve(isOpen);
    };
    await this.socket.waitForConnectionUpdate(checkOpen, BAILEYS_CONNECT_TIMEOUT_MS);
  }

  getPhoneNumber(): string | undefined {
    return phoneFromJid(this.socket.user?.id);
  }

  onConnectionUpdate(listener: (update: WhatsAppConnectionUpdate) => void): void {
    const handleUpdate = (update: Partial<ConnectionState>): void => {
      listener(mapUpdate(update));
    };
    this.socket.ev.on(CONNECTION_UPDATE_EVENT, handleUpdate);
  }

  onMessagesUpsert(listener: (messages: readonly WhatsAppIncomingMessage[]) => void): void {
    const handleUpsert = (payload: BaileysEventMap['messages.upsert']): void => {
      listener(payload.messages.map(mapMessage));
    };
    this.socket.ev.on(MESSAGES_UPSERT_EVENT, handleUpsert);
  }

  async saveCredentials(): Promise<void> {
    await this.authState.saveCreds();
  }

  async sendPresence(presence: WhatsAppPresence, jid?: string): Promise<void> {
    await this.socket.sendPresenceUpdate(presence, jid);
  }

  async readMessages(keys: readonly WhatsAppMessageKey[]): Promise<void> {
    await this.socket.readMessages([...keys]);
  }

  async sendText(jid: string, text: string): Promise<WhatsAppSendResult> {
    const message = await this.socket.sendMessage(jid, { text });
    const messageId = message?.key.id ?? EMPTY_STRING;
    return { messageId };
  }

  async close(): Promise<void> {
    await this.socket.end(undefined);
  }
}

export const baileysProvider: WhatsAppProvider = {
  async loadAuthState(repository: StateRepository): Promise<WhatsAppAuthState> {
    const authState = await createDynamoDbAuthState(repository);
    return {
      providerState: authState.state,
      saveCreds: authState.saveCreds,
    };
  },
  connect(authState: WhatsAppAuthState): WhatsAppSocket {
    const socket = connectWhatsApp(authState.providerState as AuthenticationState);
    return new BaileysWhatsAppSocket(socket, authState);
  },
};
