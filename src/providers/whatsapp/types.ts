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
  onConnectionUpdate(listener: (update: WhatsAppConnectionUpdate) => void): void;
  onMessagesUpsert(listener: (messages: readonly WhatsAppIncomingMessage[]) => void): void;
  saveCredentials(): Promise<void>;
  close(): Promise<void>;
}

export interface WhatsAppProvider {
  loadAuthState(repository: StateRepository): Promise<WhatsAppAuthState>;
  connect(auth: WhatsAppAuthState): WhatsAppSocket;
}
