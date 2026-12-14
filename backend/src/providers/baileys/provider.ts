import type {
  AuthenticationState,
  BaileysEventMap,
  ConnectionState,
  WAMessageKey,
  WASocket,
} from '@whiskeysockets/baileys';
import { DisconnectReason, WAMessageStatus } from '@whiskeysockets/baileys';
import { createLogger } from '@/shared/core/logger';
import {
  BAILEYS_CONNECT_TIMEOUT_MS,
  EMPTY_STRING,
  MILLISECONDS_PER_SECOND,
  TYPEOF_BOOLEAN,
  TYPEOF_STRING,
  WHATSAPP_GROUP_JID_SUFFIX,
} from '@/shared/core/constants';
import { createDynamoDbAuthState } from '@/providers/baileys/auth-state';
import { connectWhatsApp } from '@/providers/baileys/connection';
import {
  WHATSAPP_ACK_DELIVERY,
  WHATSAPP_ACK_ERROR,
  WHATSAPP_ACK_PENDING,
  WHATSAPP_ACK_PLAYED,
  WHATSAPP_ACK_READ,
  WHATSAPP_ACK_SERVER,
  WHATSAPP_CONNECTION_CLOSE,
  WHATSAPP_CONNECTION_OPEN,
  WHATSAPP_DISCONNECT_LOGGED_OUT,
  WHATSAPP_DISCONNECT_OTHER,
  WHATSAPP_DISCONNECT_RESTART_REQUIRED,
  WHATSAPP_RECIPIENT_EXISTS,
  WHATSAPP_RECIPIENT_NOT_FOUND,
  WHATSAPP_RECIPIENT_UNKNOWN,
  type WhatsAppAckStatus,
  type WhatsAppAuthState,
  type WhatsAppConnectionUpdate,
  type WhatsAppIncomingMessage,
  type WhatsAppMessageKey,
  type WhatsAppMessageUpdate,
  type WhatsAppPresence,
  type WhatsAppProvider,
  type WhatsAppRecipientCheck,
  type WhatsAppSendResult,
  type WhatsAppSocket,
} from '@/providers/whatsapp/types';
import type { StateRepository } from '@/shared/state/state-repository';

const PROVIDER_NAME = 'baileysProvider';
const CREDS_SAVE_FAILED = 'Falha ao salvar credenciais';
const CREDS_UPDATE_EVENT = 'creds.update';
const CONNECTION_UPDATE_EVENT = 'connection.update';
const MESSAGES_UPSERT_EVENT = 'messages.upsert';
const MESSAGES_UPDATE_EVENT = 'messages.update';
const MESSAGE_RECEIPT_UPDATE_EVENT = 'message-receipt.update';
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

const CONTENT_KEY_CONVERSATION = 'conversation';
const CONTENT_KEY_EXTENDED_TEXT = 'extendedTextMessage';
const CONTENT_KEY_IMAGE = 'imageMessage';
const CONTENT_KEY_VIDEO = 'videoMessage';
const CONTENT_KEY_DOCUMENT = 'documentMessage';
const CONTENT_KEY_CAPTION = 'caption';
const CONTENT_KEY_TEXT = 'text';
const CONTENT_TEXT_KEYS: readonly string[] = [
  CONTENT_KEY_CONVERSATION,
  CONTENT_KEY_EXTENDED_TEXT,
  CONTENT_KEY_IMAGE,
  CONTENT_KEY_VIDEO,
  CONTENT_KEY_DOCUMENT,
];

const TYPEOF_OBJECT = 'object';

function asRecord(value: unknown): Record<string, unknown> | undefined {
  const isObject = typeof value === TYPEOF_OBJECT;
  const isNotNull = value !== null;
  const isArray = Array.isArray(value);
  const isNotArray = !isArray;
  const isValid = isObject && isNotNull && isNotArray;
  return isValid ? (value as Record<string, unknown>) : undefined;
}

function extractMessageType(content: Record<string, unknown>): string | undefined {
  for (const key of CONTENT_TEXT_KEYS) {
    const hasKey = key in content;
    if (hasKey) return key;
  }
  const keys = Object.keys(content);
  const firstKey = keys[0];
  return firstKey;
}

function extractMessageText(
  content: Record<string, unknown>,
  messageType: string | undefined,
): string | undefined {
  const isConversation = messageType === CONTENT_KEY_CONVERSATION;
  if (isConversation) {
    const value = content[CONTENT_KEY_CONVERSATION];
    const isString = typeof value === TYPEOF_STRING;
    return isString ? (value as string) : undefined;
  }
  const value = messageType === undefined ? undefined : content[messageType];
  const body = asRecord(value);
  const isBodyMissing = body === undefined;
  if (isBodyMissing) return undefined;
  const resolvedBody = body;
  const textValue = resolvedBody[CONTENT_KEY_TEXT];
  const hasText = typeof textValue === TYPEOF_STRING;
  if (hasText) return textValue as string;
  const captionValue = resolvedBody[CONTENT_KEY_CAPTION];
  const hasCaption = typeof captionValue === TYPEOF_STRING;
  return hasCaption ? (captionValue as string) : undefined;
}

function mapMessageTimestamp(value: unknown): string | undefined {
  const isPositive = isPositiveTimestamp(value);
  const isNotPositive = !isPositive;
  if (isNotPositive) return undefined;
  const numeric = Number(value);
  const isFiniteNumber = Number.isFinite(numeric);
  const isNotFinite = !isFiniteNumber;
  if (isNotFinite) return undefined;
  return new Date(numeric * MILLISECONDS_PER_SECOND).toISOString();
}

function mapMessage(
  message: BaileysEventMap['messages.upsert']['messages'][number],
): WhatsAppIncomingMessage {
  const content = asRecord(message.message);
  const messageType = content === undefined ? undefined : extractMessageType(content);
  const text = content === undefined ? undefined : extractMessageText(content, messageType);
  const messageTimestamp = mapMessageTimestamp(message.messageTimestamp);
  const hasMessageType = messageType !== undefined;
  const hasText = text !== undefined;
  const hasMessageTimestamp = messageTimestamp !== undefined;
  return {
    key: mapMessageKey(message.key),
    ...(hasMessageType ? { messageType } : {}),
    ...(hasText ? { text } : {}),
    ...(hasMessageTimestamp ? { messageTimestamp } : {}),
  };
}

function mapAckStatus(status: number | null | undefined): WhatsAppAckStatus | undefined {
  switch (status) {
    case WAMessageStatus.PENDING:
      return WHATSAPP_ACK_PENDING;
    case WAMessageStatus.SERVER_ACK:
      return WHATSAPP_ACK_SERVER;
    case WAMessageStatus.DELIVERY_ACK:
      return WHATSAPP_ACK_DELIVERY;
    case WAMessageStatus.READ:
      return WHATSAPP_ACK_READ;
    case WAMessageStatus.PLAYED:
      return WHATSAPP_ACK_PLAYED;
    case WAMessageStatus.ERROR:
      return WHATSAPP_ACK_ERROR;
    case undefined:
    case null:
      return undefined;
    default:
      return undefined;
  }
}

function mapMessageUpdate(
  update: BaileysEventMap['messages.update'][number],
): WhatsAppMessageUpdate {
  const status = mapAckStatus(update.update.status);
  const hasStatus = status !== undefined;
  return {
    key: mapMessageKey(update.key),
    ...(hasStatus ? { status } : {}),
  };
}

function isPositiveTimestamp(value: unknown): boolean {
  const isNumber = typeof value === 'number';
  if (isNumber) {
    const isPositive = value > 0;
    return isPositive;
  }
  const isNull = value === null;
  const isUndefined = value === undefined;
  const isMissing = isNull || isUndefined;
  if (isMissing) return false;
  const numeric = Number(value);
  const isFiniteNumber = Number.isFinite(numeric);
  const isPositive = numeric > 0;
  const isValid = isFiniteNumber && isPositive;
  return isValid;
}

function mapMessageReceiptStatus(
  receipt: BaileysEventMap['message-receipt.update'][number]['receipt'],
): WhatsAppAckStatus | undefined {
  const isRead = isPositiveTimestamp(receipt.readTimestamp);
  const isPlayed = isPositiveTimestamp(receipt.playedTimestamp);
  const isReadOrPlayed = isRead || isPlayed;
  if (isReadOrPlayed) return WHATSAPP_ACK_READ;
  const deliveredDevices = receipt.deliveredDeviceJid;
  const isDeviceArray = Array.isArray(deliveredDevices);
  const hasDeliveredDevices = isDeviceArray && deliveredDevices.length > 0;
  const hasReceiptTimestamp = isPositiveTimestamp(receipt.receiptTimestamp);
  const isDelivered = hasReceiptTimestamp || hasDeliveredDevices;
  if (isDelivered) return WHATSAPP_ACK_DELIVERY;
  return undefined;
}

function mapMessageReceipt(
  update: BaileysEventMap['message-receipt.update'][number],
): WhatsAppMessageUpdate {
  const remoteJid = optionalKeyString(update.key.remoteJid) ?? EMPTY_STRING;
  const isGroupChat = remoteJid.endsWith(WHATSAPP_GROUP_JID_SUFFIX);
  if (isGroupChat) {
    return { key: mapMessageKey(update.key) };
  }
  const status = mapMessageReceiptStatus(update.receipt);
  const hasStatus = status !== undefined;
  return {
    key: mapMessageKey(update.key),
    ...(hasStatus ? { status } : {}),
  };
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

  onMessagesUpdate(listener: (updates: readonly WhatsAppMessageUpdate[]) => void): void {
    const handleUpdate = (payload: BaileysEventMap['messages.update']): void => {
      listener(payload.map(mapMessageUpdate));
    };
    const handleReceipt = (payload: BaileysEventMap['message-receipt.update']): void => {
      listener(payload.map(mapMessageReceipt));
    };
    this.socket.ev.on(MESSAGES_UPDATE_EVENT, handleUpdate);
    this.socket.ev.on(MESSAGE_RECEIPT_UPDATE_EVENT, handleReceipt);
  }

  async checkRecipient(jid: string): Promise<WhatsAppRecipientCheck> {
    const results = await this.socket.onWhatsApp(jid);
    const isResultMissing = results === undefined;
    if (isResultMissing) {
      return { status: WHATSAPP_RECIPIENT_UNKNOWN };
    }
    const first = results[0];
    const isFirstMissing = first === undefined;
    if (isFirstMissing) {
      return { status: WHATSAPP_RECIPIENT_NOT_FOUND };
    }
    const exists = first.exists;
    const resolvedJid = first.jid;
    const status = exists ? WHATSAPP_RECIPIENT_EXISTS : WHATSAPP_RECIPIENT_NOT_FOUND;
    return { status, jid: resolvedJid };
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
