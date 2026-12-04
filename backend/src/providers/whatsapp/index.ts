import { baileysProvider } from '@/providers/baileys/provider';
import type { WhatsAppProvider } from '@/providers/whatsapp/types';

export * from '@/providers/whatsapp/types';

export const whatsAppProvider: WhatsAppProvider = baileysProvider;
