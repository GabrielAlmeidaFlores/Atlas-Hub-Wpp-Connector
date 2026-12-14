import { createLogger } from '@/shared/core/logger';
import {
  INBOUND_DEDUPE_PK,
  INBOUND_DEDUPE_TTL_SECONDS,
  MILLISECONDS_PER_SECOND,
  WHATSAPP_JID_SUFFIX,
} from '@/shared/core/constants';
import {
  findContactRouteEndpointId,
  normalizeContactDigits,
} from '@/shared/messages/contact-routes';
import type { StateRepository } from '@/shared/state/state-repository';
import type { WebhookService } from '@/shared/webhooks/service';

const INBOUND_NAME = 'inboundWebhook';
const INBOUND_PROCESS_FAILED = 'Falha ao processar mensagem recebida';

const log = createLogger(INBOUND_NAME);

export interface InboundCaptureKey {
  readonly id?: string | undefined;
  readonly remoteJid?: string | undefined;
  readonly fromMe?: boolean | undefined;
}

export interface InboundCaptureMessage {
  readonly key: InboundCaptureKey;
  readonly messageType?: string | undefined;
  readonly text?: string | undefined;
  readonly messageTimestamp?: string | undefined;
}

export interface InboundServiceDependencies {
  readonly state: StateRepository;
  readonly webhooks: WebhookService;
  readonly now?: () => number;
}

async function isDuplicate(state: StateRepository, providerMessageId: string): Promise<boolean> {
  const existing = await state.get(INBOUND_DEDUPE_PK, providerMessageId);
  const isMissing = existing === null;
  const isPresent = !isMissing;
  return isPresent;
}

async function processInboundMessage(
  dependencies: InboundServiceDependencies,
  message: InboundCaptureMessage,
  nowMs: number,
): Promise<boolean> {
  const key = message.key;
  const isFromMe = key.fromMe === true;
  const isOutbound = isFromMe;
  if (isOutbound) return false;
  const isFromContact = key.fromMe === false;
  const isNotFromContact = !isFromContact;
  if (isNotFromContact) return false;
  const providerMessageId = key.id;
  const isProviderMessageIdMissing =
    providerMessageId === undefined || providerMessageId.length === 0;
  if (isProviderMessageIdMissing) return false;
  const remoteJid = key.remoteJid;
  const isRemoteJidMissing = remoteJid === undefined || remoteJid.length === 0;
  if (isRemoteJidMissing) return false;
  const isIndividualChat = remoteJid.endsWith(WHATSAPP_JID_SUFFIX);
  const isNotIndividualChat = !isIndividualChat;
  if (isNotIndividualChat) return false;
  const contactDigits = normalizeContactDigits(remoteJid);
  const isContactMissing = contactDigits === undefined;
  if (isContactMissing) return false;
  const alreadyProcessed = await isDuplicate(dependencies.state, providerMessageId);
  if (alreadyProcessed) return false;
  const endpointId = await findContactRouteEndpointId(dependencies.state, remoteJid);
  const isRouteMissing = endpointId === undefined;
  if (isRouteMissing) return false;
  const occurredAt = message.messageTimestamp ?? new Date(nowMs).toISOString();
  await dependencies.webhooks.dispatchInbound(endpointId, {
    providerMessageId,
    contactPhone: `+${contactDigits}`,
    contactJid: remoteJid,
    messageType: message.messageType,
    text: message.text,
    occurredAt,
  });
  const timestamp = new Date(nowMs).toISOString();
  const ttl = Math.floor(nowMs / MILLISECONDS_PER_SECOND) + INBOUND_DEDUPE_TTL_SECONDS;
  await dependencies.state.putIfAbsent({
    pk: INBOUND_DEDUPE_PK,
    sk: providerMessageId,
    ttl,
    value: {
      contact: contactDigits,
      endpointId,
      createdAt: timestamp,
    },
  });
  return true;
}

export async function processInboundMessages(
  dependencies: InboundServiceDependencies,
  messages: readonly InboundCaptureMessage[],
): Promise<number> {
  const now = dependencies.now ?? Date.now;
  let processed = 0;
  for (const message of messages) {
    try {
      const didProcess = await processInboundMessage(dependencies, message, now());
      if (didProcess) {
        processed += 1;
      }
    } catch (error) {
      const isError = error instanceof Error;
      log.warn(INBOUND_PROCESS_FAILED, {
        messageId: message.key.id,
        error: isError ? error.message : String(error),
      });
    }
  }
  return processed;
}
