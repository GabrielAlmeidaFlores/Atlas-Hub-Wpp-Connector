import { describe, expect, it } from 'vitest';
import { MemoryJobRepository } from '@/shared/messages/memory-job-repository';
import type { CreateQueuedJobInput } from '@/shared/messages/types';

const CREATED_AT = '2026-12-02T18:00:00.000Z';
const UPDATED_AT = '2026-12-02T18:01:00.000Z';
const MESSAGE_ID = '01JTESTMESSAGE';
const API_KEY_ID = 'key-local';

function buildInput(overrides: Partial<CreateQueuedJobInput> = {}): CreateQueuedJobInput {
  return {
    messageId: MESSAGE_ID,
    apiKeyId: API_KEY_ID,
    to: '+5511999999999',
    text: 'Olá',
    createdAt: CREATED_AT,
    ttl: 2_592_000,
    ...overrides,
  };
}

describe('MemoryJobRepository', () => {
  it('creates and finds a queued job', async () => {
    const repository = new MemoryJobRepository();
    const created = await repository.createQueued(buildInput());

    expect(created.status).toBe('QUEUED');
    expect(created.attempts).toBe(0);
    await expect(repository.findById(MESSAGE_ID)).resolves.toEqual(created);
  });

  it('returns the same job for a repeated idempotency key', async () => {
    const repository = new MemoryJobRepository();
    const input = buildInput({ idempotencyKey: 'pedido-123' });
    const first = await repository.createQueued(input);
    const second = await repository.createQueued({
      ...input,
      messageId: '01JOTHERMESSAGE',
    });

    expect(second.messageId).toBe(first.messageId);
    await expect(repository.findByIdempotencyKey(API_KEY_ID, 'pedido-123')).resolves.toEqual(first);
  });

  it('increments attempts when processing starts', async () => {
    const repository = new MemoryJobRepository();
    await repository.createQueued(buildInput());
    await repository.markProcessing(MESSAGE_ID, UPDATED_AT);

    const job = await repository.findById(MESSAGE_ID);
    expect(job?.status).toBe('PROCESSING');
    expect(job?.attempts).toBe(1);
  });

  it('removes text after sending', async () => {
    const repository = new MemoryJobRepository();
    await repository.createQueued(buildInput());
    await repository.markSending(MESSAGE_ID, UPDATED_AT);
    await repository.markSent(MESSAGE_ID, 'provider-1', UPDATED_AT);

    const job = await repository.findById(MESSAGE_ID);
    expect(job?.status).toBe('SENT');
    expect(job?.text).toBeUndefined();
    expect(job?.providerMessageId).toBe('provider-1');
  });

  it('lists jobs by status with pagination', async () => {
    const repository = new MemoryJobRepository();
    await repository.createQueued(buildInput({ messageId: '01JA' }));
    await repository.createQueued(buildInput({ messageId: '01JB' }));

    const firstPage = await repository.listByStatus({ status: 'QUEUED', limit: 1 });
    expect(firstPage.items).toHaveLength(1);
    expect(firstPage.nextCursor).toBeDefined();

    const secondPage = await repository.listByStatus({
      status: 'QUEUED',
      limit: 1,
      cursor: firstPage.nextCursor,
    });
    expect(secondPage.items).toHaveLength(1);
  });

  it('lists jobs by status updated within a window', async () => {
    const repository = new MemoryJobRepository();
    await repository.createQueued(buildInput({ messageId: '01JA' }));
    await repository.createQueued(buildInput({ messageId: '01JB' }));
    await repository.markFailed('01JA', { code: 'A', message: 'erro A' }, UPDATED_AT);
    await repository.markFailed(
      '01JB',
      { code: 'B', message: 'erro B' },
      '2026-12-02T18:02:00.000Z',
    );

    const result = await repository.listByStatusUpdatedAt({
      status: 'FAILED',
      from: '2026-12-02T18:01:30.000Z',
      limit: 10,
    });

    expect(result.items.map((job) => job.messageId)).toEqual(['01JB']);
  });

  it('moves failed jobs back to queued and clears errors', async () => {
    const repository = new MemoryJobRepository();
    await repository.createQueued(buildInput());
    await repository.markFailed(MESSAGE_ID, { code: 'INVALID', message: 'erro' }, UPDATED_AT);
    await repository.markQueued(MESSAGE_ID, UPDATED_AT);

    const job = await repository.findById(MESSAGE_ID);
    expect(job?.status).toBe('QUEUED');
    expect(job?.errorCode).toBeUndefined();
    expect(job?.errorMessage).toBeUndefined();
  });

  it('does not regress delivery status after READ', async () => {
    const repository = new MemoryJobRepository();
    await repository.createQueued(buildInput());
    await repository.markAccepted(MESSAGE_ID, 'provider-1', UPDATED_AT);
    await expect(repository.markDelivered(MESSAGE_ID, UPDATED_AT)).resolves.toBe(true);
    await expect(repository.markRead(MESSAGE_ID, UPDATED_AT)).resolves.toBe(true);

    await expect(repository.markDelivered(MESSAGE_ID, UPDATED_AT)).resolves.toBe(false);
    await expect(
      repository.markDeliveryFailed(
        MESSAGE_ID,
        { code: 'DELIVERY_FAILED', message: 'erro' },
        UPDATED_AT,
      ),
    ).resolves.toBe(false);

    const job = await repository.findById(MESSAGE_ID);
    expect(job?.status).toBe('READ');
    expect(job?.textPreview).toBeUndefined();
  });

  it('clears previous errors on ACCEPTED and allows delivery timeout', async () => {
    const repository = new MemoryJobRepository();
    await repository.createQueued(buildInput());
    await repository.markRetrying(
      MESSAGE_ID,
      { code: 'SEND_ERROR', message: 'Connection Closed' },
      UPDATED_AT,
    );
    await repository.markAccepted(MESSAGE_ID, 'provider-1', UPDATED_AT);

    const accepted = await repository.findById(MESSAGE_ID);
    expect(accepted?.status).toBe('ACCEPTED');
    expect(accepted?.errorCode).toBeUndefined();
    expect(accepted?.errorMessage).toBeUndefined();

    await expect(
      repository.markDeliveryUnknown(
        MESSAGE_ID,
        { code: 'DELIVERY_UNKNOWN', message: 'não confirmada' },
        UPDATED_AT,
      ),
    ).resolves.toBe(true);
    await expect(repository.findById(MESSAGE_ID)).resolves.toMatchObject({
      status: 'DELIVERY_UNKNOWN',
    });
  });
});
