import type { StateRepository } from '@/shared/state/state-repository';

export const WHATSAPP_CONNECTION_OPEN = 'open';
export const WHATSAPP_CONNECTION_CLOSE = 'close';

export const WHATSAPP_DISCONNECT_LOGGED_OUT = 'LOGGED_OUT';
export const WHATSAPP_DISCONNECT_RESTART_REQUIRED = 'RESTART_REQUIRED';
export const WHATSAPP_DISCONNECT_OTHER = 'OTHER';

export type WhatsAppConnectionState =
  typeof WHATSAPP_CONNECTION_OPEN | typeof WHATSAPP_CONNECTION_CLOSE;

export type WhatsAppDisconnectReason =
  | typeof WHATSAPP_DISCONNECT_LOGGED_OUT
  | typeof WHATSAPP_DISCONNECT_RESTART_REQUIRED
  | typeof WHATSAPP_DISCONNECT_OTHER;

export type WhatsAppPresence = 'available' | 'composing' | 'paused';

export interface WhatsAppMessageKey {
  readonly remoteJid?: string;
  readonly id?: string;
  readonly fromMe?: boolean;
}

export interface WhatsAppIncomingMessage {
  readonly key: WhatsAppMessageKey;
  readonly messageType?: string | undefined;
  readonly text?: string | undefined;
  readonly messageTimestamp?: string | undefined;
}

export const WHATSAPP_ACK_PENDING = 'PENDING';
export const WHATSAPP_ACK_SERVER = 'SERVER_ACK';
export const WHATSAPP_ACK_DELIVERY = 'DELIVERY_ACK';
export const WHATSAPP_ACK_READ = 'READ';
export const WHATSAPP_ACK_PLAYED = 'PLAYED';
export const WHATSAPP_ACK_ERROR = 'ERROR';

export type WhatsAppAckStatus =
  | typeof WHATSAPP_ACK_PENDING
  | typeof WHATSAPP_ACK_SERVER
  | typeof WHATSAPP_ACK_DELIVERY
  | typeof WHATSAPP_ACK_READ
  | typeof WHATSAPP_ACK_PLAYED
  | typeof WHATSAPP_ACK_ERROR;

export interface WhatsAppMessageUpdate {
  readonly key: WhatsAppMessageKey;
  readonly status?: WhatsAppAckStatus;
}

export const WHATSAPP_RECIPIENT_EXISTS = 'EXISTS';
export const WHATSAPP_RECIPIENT_NOT_FOUND = 'NOT_FOUND';
export const WHATSAPP_RECIPIENT_UNKNOWN = 'UNKNOWN';

export type WhatsAppRecipientStatus =
  | typeof WHATSAPP_RECIPIENT_EXISTS
  | typeof WHATSAPP_RECIPIENT_NOT_FOUND
  | typeof WHATSAPP_RECIPIENT_UNKNOWN;

export interface WhatsAppRecipientCheck {
  readonly status: WhatsAppRecipientStatus;
  readonly jid?: string;
}

export interface WhatsAppConnectionUpdate {
  readonly qr?: string;
  readonly connection?: WhatsAppConnectionState;
  readonly disconnectReason?: WhatsAppDisconnectReason;
}

export interface WhatsAppSendResult {
  readonly messageId: string;
}

export interface WhatsAppAuthState {
  readonly providerState: unknown;
  saveCreds(): Promise<void>;
}

export interface WhatsAppSendPort {
  sendPresence(presence: WhatsAppPresence, jid?: string): Promise<void>;
  readMessages(keys: readonly WhatsAppMessageKey[]): Promise<void>;
  sendText(jid: string, text: string): Promise<WhatsAppSendResult>;
}

export interface WhatsAppSocket extends WhatsAppSendPort {
  waitForOpen(): Promise<void>;
  getPhoneNumber(): string | undefined;
  checkRecipient(jid: string): Promise<WhatsAppRecipientCheck>;
  onConnectionUpdate(listener: (update: WhatsAppConnectionUpdate) => void): void;
  onMessagesUpsert(listener: (messages: readonly WhatsAppIncomingMessage[]) => void): void;
  onMessagesUpdate(listener: (updates: readonly WhatsAppMessageUpdate[]) => void): void;
  saveCredentials(): Promise<void>;
  close(): Promise<void>;
}

export interface WhatsAppProvider {
  loadAuthState(repository: StateRepository): Promise<WhatsAppAuthState>;
  connect(auth: WhatsAppAuthState): WhatsAppSocket;
}
