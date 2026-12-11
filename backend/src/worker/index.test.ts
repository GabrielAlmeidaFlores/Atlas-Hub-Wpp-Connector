import type { SQSEvent } from 'aws-lambda';
import { describe, expect, it, vi } from 'vitest';
import {
  CONNECTION_STATUS_PAIRED,
  STATE_ATTRIBUTE_NEXT_ALLOWED_AT,
  STATE_PK_LOCK,
  STATE_PK_PACING,
  STATE_SK_OUTBOUND,
  STATE_SK_WORKER,
  WORKER_LOCK_RETRY_SECONDS,
} from '@/shared/core/constants';
import { ConnectionService } from '@/shared/connection/connection-service';
import { MemoryJobRepository } from '@/shared/messages/memory-job-repository';
import type { OutboundQueue } from '@/shared/queue/outbound-queue';
import { MemoryStateRepository } from '@/shared/state/memory-state-repository';
import { UnreadTracker } from '@/worker/whatsapp/unread-tracker';
import type { WhatsAppProvider, WhatsAppSocket } from '@/providers/whatsapp/types';
import { createWorkerHandler } from '@/worker/index';
import type { WorkerConfig } from '@/worker/config';

const CONFIG: WorkerConfig = {
  typingMaxTotalMs: 0,
  presenceRefreshMs: 1_000,
  readDelayMinMs: 0,
  readDelayMaxMs: 0,
  maxUnreadKeysPerChat: 50,
};

function createSocket(
  sendText = vi.fn().mockResolvedValue({ messageId: 'provider-worker' }),
): WhatsAppSocket {
  return {
    sendPresence: vi.fn().mockResolvedValue(undefined),
    readMessages: vi.fn().mockResolvedValue(undefined),
    checkRecipient: vi.fn().mockResolvedValue({ status: 'EXISTS' }),
    sendText,
    waitForOpen: vi.fn().mockResolvedValue(undefined),
    getPhoneNumber: vi.fn().mockReturnValue('5511999999999'),
    onConnectionUpdate: vi.fn(),
    onMessagesUpsert: vi.fn(),
    onMessagesUpdate: vi.fn(),
    saveCredentials: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
  };
}

function createProvider(socket: WhatsAppSocket): WhatsAppProvider {
  return {
    loadAuthState: vi.fn().mockResolvedValue({
      providerState: {},
      saveCreds: vi.fn().mockResolvedValue(undefined),
    }),
    connect: vi.fn().mockReturnValue(socket),
  };
}

function buildEvent(messageId: string): SQSEvent {
  return {
    Records: [
      {
        messageId: 'sqs-1',
        receiptHandle: 'receipt-1',
        body: JSON.stringify({ messageId }),
      },
    ],
  } as unknown as SQSEvent;
}

describe('worker handler', () => {
  it('processes a message and deletes it from the queue', async () => {
    const state = new MemoryStateRepository();
    const jobs = new MemoryJobRepository();
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const job = await jobs.createQueued({
      messageId: '01JWORKER',
      apiKeyId: 'key-1',
      to: '+5511999999999',
      text: 'Olá',
      createdAt: '2026-12-02T18:00:00.000Z',
      ttl: 2_592_000,
    });
    const deleteMessage = vi.fn().mockResolvedValue(undefined);
    const queue = { delete: deleteMessage } as unknown as OutboundQueue;
    const socket = createSocket();
    const saveCredentials = vi.fn().mockResolvedValue(undefined);
    socket.saveCredentials = saveCredentials;
    const handler = createWorkerHandler({
      state,
      jobs,
      queue,
      connections,
      unread: new UnreadTracker(),
      config: CONFIG,
      provider: createProvider(socket),
      now: () => 1_000,
      randomInt: (min: number): number => min,
      sleep: () => Promise.resolve(),
    });

    const result = await handler(buildEvent(job.messageId));

    expect(result.batchItemFailures).toHaveLength(0);
    expect(deleteMessage).toHaveBeenCalledWith('receipt-1');
    expect(saveCredentials).toHaveBeenCalled();
    await expect(jobs.findById(job.messageId)).resolves.toMatchObject({
      status: 'ACCEPTED',
      providerMessageId: 'provider-worker',
    });
    const pacing = await state.get(STATE_PK_PACING, STATE_SK_OUTBOUND);
    expect(pacing?.value[STATE_ATTRIBUTE_NEXT_ALLOWED_AT]).toBeGreaterThan(1_000);
  });

  it('returns the record as batch failure when sending fails', async () => {
    const state = new MemoryStateRepository();
    const jobs = new MemoryJobRepository();
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    const job = await jobs.createQueued({
      messageId: '01JWORKERFAIL',
      apiKeyId: 'key-1',
      to: '+5511999999999',
      text: 'Olá',
      createdAt: '2026-12-02T18:00:00.000Z',
      ttl: 2_592_000,
    });
    const deleteMessage = vi.fn().mockResolvedValue(undefined);
    const queue = { delete: deleteMessage } as unknown as OutboundQueue;
    const sendMessage = vi.fn().mockRejectedValue(new Error('send failed'));
    const handler = createWorkerHandler({
      state,
      jobs,
      queue,
      connections,
      unread: new UnreadTracker(),
      config: CONFIG,
      provider: createProvider(createSocket(sendMessage)),
      now: () => 1_000,
      randomInt: (min: number): number => min,
      sleep: () => Promise.resolve(),
    });

    const result = await handler(buildEvent(job.messageId));

    expect(result.batchItemFailures).toHaveLength(1);
    expect(deleteMessage).not.toHaveBeenCalled();
    await expect(jobs.findById(job.messageId)).resolves.toMatchObject({
      status: 'RETRYING',
    });
    const pacing = await state.get(STATE_PK_PACING, STATE_SK_OUTBOUND);
    expect(pacing?.value[STATE_ATTRIBUTE_NEXT_ALLOWED_AT]).toBeGreaterThan(1_000);
  });

  it('defers messages when another worker holds the lock', async () => {
    const state = new MemoryStateRepository();
    const jobs = new MemoryJobRepository();
    const connections = new ConnectionService(state);
    await connections.setStatus(CONNECTION_STATUS_PAIRED);
    await state.acquireLock({
      pk: STATE_PK_LOCK,
      sk: STATE_SK_WORKER,
      ownerId: 'another-worker',
      now: 1,
      expiresAt: 9_999_999_999,
    });
    const job = await jobs.createQueued({
      messageId: '01JWORKERLOCK',
      apiKeyId: 'key-1',
      to: '+5511999999999',
      text: 'Olá',
      createdAt: '2026-12-02T18:00:00.000Z',
      ttl: 2_592_000,
    });
    const deleteMessage = vi.fn().mockResolvedValue(undefined);
    const queue = { delete: deleteMessage } as unknown as OutboundQueue;
    const sleep = vi.fn().mockResolvedValue(undefined);
    const handler = createWorkerHandler({
      state,
      jobs,
      queue,
      connections,
      unread: new UnreadTracker(),
      config: CONFIG,
      provider: createProvider(createSocket()),
      now: () => 1_000,
      randomInt: (min: number): number => min,
      sleep,
    });

    const result = await handler(buildEvent(job.messageId));

    expect(result.batchItemFailures).toHaveLength(1);
    expect(sleep).toHaveBeenCalledWith(WORKER_LOCK_RETRY_SECONDS * 1_000);
    expect(deleteMessage).not.toHaveBeenCalled();
    await expect(jobs.findById(job.messageId)).resolves.toMatchObject({ status: 'QUEUED' });
  });
});
