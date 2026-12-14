import { spawn } from 'node:child_process';
import { createLogger } from '@/shared/core/logger';
import { ConnectionService } from '@/shared/connection/connection-service';
import { DynamoEndpointRepository } from '@/shared/endpoints/dynamo-repository';
import { EndpointService } from '@/shared/endpoints/service';
import { DynamoJobRepository } from '@/shared/messages/dynamo-job-repository';
import { OutboundQueue } from '@/shared/queue/outbound-queue';
import { DynamoStateRepository } from '@/shared/state/dynamo-state-repository';
import { WebhookQueue } from '@/shared/webhooks/queue';
import { WebhookService } from '@/shared/webhooks/service';
import { whatsAppProvider } from '@/providers/whatsapp';
import { runWorkerDaemon } from '@/worker/daemon';
import { workerConfig } from '@/worker/config';
import { UnreadTracker } from '@/worker/whatsapp/unread-tracker';

const MAIN_NAME = 'workerDaemonMain';
const SIGNAL_TERM = 'SIGTERM';
const SIGNAL_INT = 'SIGINT';
const SIGNAL_SHUTDOWN = 'Sinal de encerramento recebido; finalizando daemon';
const MAIN_FAILED = 'Daemon do worker falhou';
const MACOS_PLATFORM = 'darwin';
const CAFFEINATE_COMMAND = 'caffeinate';
const CAFFEINATE_ARG_IDLE = '-i';
const CAFFEINATE_ARG_DISK = '-m';
const CAFFEINATE_ARG_SYSTEM = '-s';
const CAFFEINATE_ARG_WAIT = '-w';
const SPAWN_STDIO_IGNORE = 'ignore';

const log = createLogger(MAIN_NAME);

const isMacOs = process.platform === MACOS_PLATFORM;
if (isMacOs) {
  const keepAwake = spawn(
    CAFFEINATE_COMMAND,
    [
      CAFFEINATE_ARG_IDLE,
      CAFFEINATE_ARG_DISK,
      CAFFEINATE_ARG_SYSTEM,
      CAFFEINATE_ARG_WAIT,
      String(process.pid),
    ],
    { stdio: SPAWN_STDIO_IGNORE },
  );
  keepAwake.unref();
}

const stateRepository = new DynamoStateRepository();
const endpointService = new EndpointService(new DynamoEndpointRepository(), stateRepository);
const webhookService = new WebhookService(
  endpointService,
  WebhookQueue.create(),
  Date.now,
  stateRepository,
);
const controller = new AbortController();

const handleTerm = (): void => {
  log.info(SIGNAL_SHUTDOWN, { signal: SIGNAL_TERM });
  controller.abort();
};
const handleInt = (): void => {
  log.info(SIGNAL_SHUTDOWN, { signal: SIGNAL_INT });
  controller.abort();
};
const handleFailure = (error: unknown): void => {
  log.error(MAIN_FAILED, error);
  process.exitCode = 1;
};

process.once(SIGNAL_TERM, handleTerm);
process.once(SIGNAL_INT, handleInt);

void runWorkerDaemon(
  {
    state: stateRepository,
    jobs: new DynamoJobRepository(),
    queue: OutboundQueue.create(),
    connections: new ConnectionService(stateRepository),
    unread: new UnreadTracker(),
    config: workerConfig,
    provider: whatsAppProvider,
    webhooks: webhookService,
  },
  controller.signal,
).catch(handleFailure);
