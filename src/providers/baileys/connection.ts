import makeWASocket, {
  type AuthenticationState,
  type WAMessage,
  type WAMessageKey,
  type WAPresence,
  type WASocket,
} from '@whiskeysockets/baileys';
import {
  BAILEYS_CONNECT_TIMEOUT_MS,
  BAILEYS_KEEPALIVE_MS,
  BAILEYS_QR_TIMEOUT_MS,
  BAILEYS_QUERY_TIMEOUT_MS,
} from '@/shared/core/constants';

const BROWSER: [string, string, string] = ['Atlas Hub Connector', 'Chrome', '1.0.0'];

export function connectWhatsApp(auth: AuthenticationState): WASocket {
  return makeWASocket({
    auth,
    markOnlineOnConnect: false,
    syncFullHistory: false,
    browser: BROWSER,
    defaultQueryTimeoutMs: BAILEYS_QUERY_TIMEOUT_MS,
    connectTimeoutMs: BAILEYS_CONNECT_TIMEOUT_MS,
    keepAliveIntervalMs: BAILEYS_KEEPALIVE_MS,
    qrTimeout: BAILEYS_QR_TIMEOUT_MS,
  });
}

export async function closeSocket(socket: WASocket): Promise<void> {
  await socket.end(undefined);
}

export async function logoutSocket(socket: WASocket): Promise<void> {
  await socket.logout();
}

export async function sendPresence(
  socket: WASocket,
  presence: WAPresence,
  jid?: string,
): Promise<void> {
  await socket.sendPresenceUpdate(presence, jid);
}

export async function readMessages(socket: WASocket, keys: WAMessageKey[]): Promise<void> {
  await socket.readMessages(keys);
}

export async function sendTextMessage(
  socket: WASocket,
  jid: string,
  text: string,
): Promise<WAMessage | undefined> {
  return socket.sendMessage(jid, { text });
}
