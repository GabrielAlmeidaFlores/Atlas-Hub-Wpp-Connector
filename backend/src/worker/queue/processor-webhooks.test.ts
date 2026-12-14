import { describe, expect, it, vi } from 'vitest';
import {
  CONNECTION_STATUS_PAIRED,
  ENDPOINT_WEBHOOK_EVENT_ACCEPTED,
  ENDPOINT_WEBHOOK_EVENT_FAILED,
  OUTBOUND_MAX_ATTEMPTS,
} from '@/shared/core/constants';
import { ConnectionService } from '@/shared/connection/connection-service';
import { MemoryJobRepository } from '@/shared/messages/memory-job-repository';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';
import type { HumanBehaviorPort } from '@/worker/whatsapp/human-behavior';
import { UnreadTracker } from '@/worker/whatsapp/unread-tracker';
import { processJob } from '@/worker/queue/processor';
import type { WebhookService } from '@/shared/webhooks/service';
import type { WorkerConfig } from '@/worker/config';

const CONFIG: WorkerConfig = {
  typingMaxTotalMs: 0,
  presenceRefreshMs: 1_000,
  readDelayMinMs: 0,
  readDelayMaxMs: 0,
  maxUnreadKeysPerChat: 50,
};

function createPort(sendText: HumanBehaviorPort['sendText']): HumanBehaviorPort {
  return {
    sendPresence: vi.fn().mockResolvedValue(undefined),
    readMessages: vi.fn().mockResolvedValue(undefined),
    checkRecipient: vi.fn().mockResolvedValue({ status: 'EXISTS' }),
    sendText,
  };
}

async function setup(): Promise<{
  readonly jobs: MemoryJobRepository;
  readonly connections: ConnectionService;
}> {
  const state = new MemoryStateRepository();
  const connections = new ConnectionService(state);
  await connections.setStatus(CONNECTION_STATUS_PAIRED);
  return { jobs: new MemoryJobRepository(), connections };
}

describe('queue processor webhooks', () => {
  it('dispatches message.accepted after a successful send', async () => {
    const { jobs, connections } = await setup();
    const job = await jobs.createQueued({
      messageId: 'message-sent',
      apiKeyId: 'key-1',
      to: '+5511999999999',
      text: 'Olá',
      createdAt: '2026-12-07T12:00:00.000Z',
      ttl: 2_592_000,
    });
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;
    const port = createPort(vi.fn().mockResolvedValue({ messageId: 'provider-1' }));

    const outcome = await processJob(
      {
        jobs,
        connections,
        unread: new UnreadTracker(),
        config: CONFIG,
        webhooks,
        now: () => Date.parse('2026-12-07T12:00:00.000Z'),
        randomInt: (min: number): number => min,
        sleep: () => Promise.resolve(),
      },
      job,
      port,
    );

    expect(outcome).toBe('SENT');
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'ACCEPTED', providerMessageId: 'provider-1', attempts: 1 }),
      ENDPOINT_WEBHOOK_EVENT_ACCEPTED,
    );
  });

  it('dispatches message.accepted without errors from a previous attempt', async () => {
    const { jobs, connections } = await setup();
    const job = await jobs.createQueued({
      messageId: 'message-retried',
      apiKeyId: 'key-1',
      to: '+5511999999999',
      text: 'Olá',
      createdAt: '2026-12-07T12:00:00.000Z',
      ttl: 2_592_000,
    });
    await jobs.markRetrying(
      job.messageId,
      { code: 'SEND_ERROR', message: 'Connection Closed' },
      '2026-12-07T12:00:01.000Z',
    );
    const retryingJob = await jobs.findById(job.messageId);
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;
    const port = createPort(vi.fn().mockResolvedValue({ messageId: 'provider-2' }));

    const outcome = await processJob(
      {
        jobs,
        connections,
        unread: new UnreadTracker(),
        config: CONFIG,
        webhooks,
        now: () => Date.parse('2026-12-07T12:00:02.000Z'),
        randomInt: (min: number): number => min,
        sleep: () => Promise.resolve(),
      },
      retryingJob ?? job,
      port,
    );

    expect(outcome).toBe('SENT');
    const dispatchedJob = dispatch.mock.calls[0]?.[0] as
      | { readonly errorCode?: string; readonly errorMessage?: string }
      | undefined;
    expect(dispatchedJob?.errorCode).toBeUndefined();
    expect(dispatchedJob?.errorMessage).toBeUndefined();
  });

  it('keeps the message sent when webhook dispatch throws', async () => {
    const { jobs, connections } = await setup();
    const job = await jobs.createQueued({
      messageId: 'message-webhook-error',
      apiKeyId: 'key-1',
      to: '+5511999999999',
      text: 'Olá',
      createdAt: '2026-12-07T12:00:00.000Z',
      ttl: 2_592_000,
    });
    const dispatch = vi.fn().mockRejectedValue(new Error('dispatch failed'));
    const webhooks = { dispatch } as unknown as WebhookService;
    const port = createPort(vi.fn().mockResolvedValue({ messageId: 'provider-webhook-error' }));

    const outcome = await processJob(
      {
        jobs,
        connections,
        unread: new UnreadTracker(),
        config: CONFIG,
        webhooks,
        now: () => Date.parse('2026-12-07T12:00:00.000Z'),
        randomInt: (min: number): number => min,
        sleep: () => Promise.resolve(),
      },
      job,
      port,
    );

    expect(outcome).toBe('SENT');
    await expect(jobs.findById(job.messageId)).resolves.toMatchObject({
      status: 'ACCEPTED',
      providerMessageId: 'provider-webhook-error',
    });
  });

  it('marks failed and dispatches message.failed at the attempt limit', async () => {
    const { jobs, connections } = await setup();
    const created = await jobs.createQueued({
      messageId: 'message-failed',
      apiKeyId: 'key-1',
      to: '+5511999999999',
      text: 'Olá',
      createdAt: '2026-12-07T12:00:00.000Z',
      ttl: 2_592_000,
    });
    const job = { ...created, attempts: OUTBOUND_MAX_ATTEMPTS - 1 };
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;
    const port = createPort(vi.fn().mockRejectedValue(new Error('send failed')));

    const outcome = await processJob(
      {
        jobs,
        connections,
        unread: new UnreadTracker(),
        config: CONFIG,
        webhooks,
        now: () => Date.parse('2026-12-07T12:00:00.000Z'),
        randomInt: (min: number): number => min,
        sleep: () => Promise.resolve(),
      },
      job,
      port,
    );

    expect(outcome).toBe('FAILED');
    await expect(jobs.findById(job.messageId)).resolves.toMatchObject({
      status: 'FAILED',
      errorCode: 'OUTBOUND_MAX_ATTEMPTS_EXCEEDED',
    });
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'FAILED',
        attempts: OUTBOUND_MAX_ATTEMPTS,
        errorCode: 'OUTBOUND_MAX_ATTEMPTS_EXCEEDED',
      }),
      ENDPOINT_WEBHOOK_EVENT_FAILED,
    );
  });

  it('keeps retrying below the attempt limit without dispatching failure', async () => {
    const { jobs, connections } = await setup();
    const job = await jobs.createQueued({
      messageId: 'message-retry',
      apiKeyId: 'key-1',
      to: '+5511999999999',
      text: 'Olá',
      createdAt: '2026-12-07T12:00:00.000Z',
      ttl: 2_592_000,
    });
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;
    const port = createPort(vi.fn().mockRejectedValue(new Error('send failed')));

    const outcome = await processJob(
      {
        jobs,
        connections,
        unread: new UnreadTracker(),
        config: CONFIG,
        webhooks,
        now: () => Date.parse('2026-12-07T12:00:00.000Z'),
        randomInt: (min: number): number => min,
        sleep: () => Promise.resolve(),
      },
      job,
      port,
    );

    expect(outcome).toBe('RETRY');
    await expect(jobs.findById(job.messageId)).resolves.toMatchObject({
      status: 'RETRYING',
    });
    expect(dispatch).not.toHaveBeenCalled();
  });
});
