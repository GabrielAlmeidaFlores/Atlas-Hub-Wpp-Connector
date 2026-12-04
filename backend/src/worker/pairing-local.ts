import { createLogger } from '@/shared/core/logger';
import { ConnectionService } from '@/shared/connection/connection-service';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';
import { createPairingWorker } from '@/functions/pairing-worker';
import { whatsAppProvider } from '@/providers/whatsapp';

const log = createLogger('pairingLocal');
const PAIRING_FAILED = 'Falha no pareamento local';

const run = createPairingWorker({
  state: new DynamoStateRepository(),
  connections: new ConnectionService(new DynamoStateRepository()),
  provider: whatsAppProvider,
});

const handleError = (error: unknown): void => {
  log.error(PAIRING_FAILED, error);
  process.exitCode = 1;
};

void run().catch(handleError);
