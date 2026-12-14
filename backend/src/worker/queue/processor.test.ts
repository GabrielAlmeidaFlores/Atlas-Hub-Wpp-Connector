import { describe, expect, it, vi } from 'vitest';
import { CONNECTION_STATUS_PAIRED } from '@/shared/core/constants';
import { ConnectionService } from '@/shared/connection/connection-service';
import { MemoryJobRepository } from '@/shared/messages/memory-job-repository';
import type { MessageJob } from '@/shared/messages/types';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';
import type { HumanBehaviorPort } from '@/worker/whatsapp/human-behavior';
import type { WhatsAppSendResult } from '@/providers/whatsapp/types';
import { UnreadTracker } from '@/worker/whatsapp/unread-tracker';
import type { WorkerConfig } from '@/worker/config';
import { processJob } from '@/worker/queue/processor';

const CONFIG: WorkerConfig = {
  typingMaxTotalMs: 0,
  presenceRefreshMs: 1_000,
  readDelayMinMs: 0,
  readDelayMaxMs: 0,
  maxUnreadKeysPerChat: 50,
};

function createPort(sendText: () => Promise<WhatsAppSendResult>): HumanBehaviorPort {
  return {
    sendPresence: vi.fn().mockResolvedValue(undefined),
    readMessages: vi.fn().mockResolvedValue(undefined),
    checkRecipient: vi.fn().mockResolvedValue({ status: 'EXISTS' }),
    sendText: vi.fn().mockImplementation(sendText),
  };
}

async function createJob(jobs: MemoryJobRepository): Promise<MessageJob> {
  return jobs.createQueued({
    messageId: '01JPROCESSOR',
    apiKeyId: 'key-1',
    to: '+5511999999999',
    text: 'Olá',
    createdAt: '2026-12-02T18:00:00.000Z',
    ttl: 2_592_000,
  });
}

describe('processJob', () => {
  it('sends a message and marks it ACCEPTED', async () => {
    const jobs = new MemoryJobRepository();
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const job = await createJob(jobs);
    const port = createPort(() => Promise.resolve({ messageId: 'provider-1' }));

    const outcome = await processJob(
      {
        jobs,
        connections,
        unread: new UnreadTracker(),
        config: CONFIG,
        now: () => 1_000,
        randomInt: (min: number): number => min,
        sleep: () => Promise.resolve(),
      },
      job,
      port,
    );

    expect(outcome).toBe('SENT');
    const sent = await jobs.findById(job.messageId);
    expect(sent?.status).toBe('ACCEPTED');
    expect(sent?.providerMessageId).toBe('provider-1');
    expect(sent?.text).toBeUndefined();
  });

  it('marks INVALID_RECIPIENT without sending when the number is not on WhatsApp', async () => {
    const jobs = new MemoryJobRepository();
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const job = await createJob(jobs);
    const sendText = vi.fn().mockResolvedValue({ messageId: 'unused' });
    const port: HumanBehaviorPort = {
      sendPresence: vi.fn().mockResolvedValue(undefined),
      readMessages: vi.fn().mockResolvedValue(undefined),
      checkRecipient: vi.fn().mockResolvedValue({ status: 'NOT_FOUND' }),
      sendText,
    };

    const outcome = await processJob(
      {
        jobs,
        connections,
        unread: new UnreadTracker(),
        config: CONFIG,
        now: () => 1_000,
        randomInt: (min: number): number => min,
        sleep: () => Promise.resolve(),
      },
      job,
      port,
    );

    expect(outcome).toBe('FAILED');
    expect(sendText).not.toHaveBeenCalled();
    await expect(jobs.findById(job.messageId)).resolves.toMatchObject({
      status: 'INVALID_RECIPIENT',
      errorCode: 'INVALID_RECIPIENT',
    });
  });

  it('marks RETRYING when sending fails', async () => {
    const jobs = new MemoryJobRepository();
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const job = await createJob(jobs);
    const port = createPort(() => Promise.reject(new Error('send failed')));

    const outcome = await processJob(
      {
        jobs,
        connections,
        unread: new UnreadTracker(),
        config: CONFIG,
        now: () => 1_000,
        randomInt: (min: number): number => min,
        sleep: () => Promise.resolve(),
      },
      job,
      port,
    );

    expect(outcome).toBe('RETRY');
    const retrying = await jobs.findById(job.messageId);
    expect(retrying?.status).toBe('RETRYING');
  });

  it('skips a terminal job', async () => {
    const jobs = new MemoryJobRepository();
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const job = await createJob(jobs);
    await jobs.markSent(job.messageId, 'provider-0', '2026-12-02T18:01:00.000Z');
    const sentJob = await jobs.findById(job.messageId);
    expect(sentJob).not.toBeNull();
    const port = createPort(() => Promise.resolve({ messageId: 'unused' }));

    const outcome = await processJob(
      {
        jobs,
        connections,
        unread: new UnreadTracker(),
        config: CONFIG,
        now: () => 1_000,
        randomInt: (min: number): number => min,
        sleep: () => Promise.resolve(),
      },
      sentJob ?? job,
      port,
    );

    expect(outcome).toBe('SKIPPED');
  });

  it('marks group recipients as SENT without delivery ACK tracking', async () => {
    const jobs = new MemoryJobRepository();
    const state = new MemoryStateRepository();
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const job = await jobs.createQueued({
      messageId: '01JGROUP',
      apiKeyId: 'key-1',
      to: '120363410159607639@g.us',
      text: 'Novo lead',
      createdAt: '2026-12-02T18:00:00.000Z',
      ttl: 2_592_000,
    });
    const checkRecipient = vi.fn().mockResolvedValue({ status: 'EXISTS' });
    const port: HumanBehaviorPort = {
      sendPresence: vi.fn().mockResolvedValue(undefined),
      readMessages: vi.fn().mockResolvedValue(undefined),
      checkRecipient,
      sendText: vi.fn().mockResolvedValue({ messageId: 'provider-group' }),
    };

    const outcome = await processJob(
      {
        jobs,
        connections,
        unread: new UnreadTracker(),
        config: CONFIG,
        now: () => 1_000,
        randomInt: (min: number): number => min,
        sleep: () => Promise.resolve(),
      },
      job,
      port,
    );

    expect(outcome).toBe('SENT');
    expect(checkRecipient).not.toHaveBeenCalled();
    await expect(jobs.findById(job.messageId)).resolves.toMatchObject({
      status: 'SENT',
      providerMessageId: 'provider-group',
    });
  });
});
