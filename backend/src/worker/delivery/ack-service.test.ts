import { describe, expect, it, vi } from 'vitest';
import {
  ENDPOINT_WEBHOOK_EVENT_DELIVERED,
  ENDPOINT_WEBHOOK_EVENT_FAILED,
  ENDPOINT_WEBHOOK_EVENT_READ,
  MESSAGE_ERROR_DELIVERY_UNKNOWN,
  MESSAGE_ERROR_DELIVERY_UNKNOWN_MESSAGE,
} from '@/shared/core/constants';
import { MemoryJobRepository } from '@/shared/messages/memory-job-repository';
import type { MessageJob } from '@/shared/messages/types';
import type { WebhookService } from '@/shared/webhooks/service';
import { applyMessageAck } from '@/worker/delivery/ack-service';
import { registerPendingSend } from '@/worker/delivery/pending-sends';
import type { WhatsAppAckStatus, WhatsAppMessageUpdate } from '@/providers/whatsapp/types';

const NOW = Date.parse('2026-12-11T14:00:00.000Z');

async function createAcceptedJob(jobs: MemoryJobRepository): Promise<MessageJob> {
  const created = await jobs.createQueued({
    messageId: '01JACK',
    apiKeyId: 'key-1',
    to: '+5515997752074',
    text: 'Olá',
    createdAt: '2026-12-11T13:00:00.000Z',
    ttl: 2_592_000,
  });
  await jobs.markAccepted(created.messageId, 'provider-ack-1', '2026-12-11T13:00:01.000Z');
  return (await jobs.findById(created.messageId)) ?? created;
}

function update(status: WhatsAppAckStatus): WhatsAppMessageUpdate {
  return { key: { id: 'provider-ack-1', fromMe: true }, status };
}

describe('applyMessageAck', () => {
  it('marks the job DELIVERED and dispatches message.delivered', async () => {
    const jobs = new MemoryJobRepository();
    const job = await createAcceptedJob(jobs);
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;

    await applyMessageAck({ jobs, webhooks, now: () => NOW }, update('DELIVERY_ACK'));

    const delivered = await jobs.findById(job.messageId);
    expect(delivered).toMatchObject({
      status: 'DELIVERED',
      deliveredAt: new Date(NOW).toISOString(),
    });
    expect(delivered?.textPreview).toBeUndefined();
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'DELIVERED', textPreview: 'Olá' }),
      ENDPOINT_WEBHOOK_EVENT_DELIVERED,
    );
  });

  it('does not let a delivered ACK override an existing READ status', async () => {
    const jobs = new MemoryJobRepository();
    const job = await createAcceptedJob(jobs);
    await jobs.markRead(job.messageId, '2026-12-11T13:10:00.000Z');
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;

    await applyMessageAck({ jobs, webhooks, now: () => NOW }, update('DELIVERY_ACK'));

    await expect(jobs.findById(job.messageId)).resolves.toMatchObject({ status: 'READ' });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('finds a job that is only in the pending send registry', async () => {
    const jobs = new MemoryJobRepository();
    const job = await createAcceptedJob(jobs);
    registerPendingSend('provider-ack-1', job.messageId, NOW);
    vi.spyOn(jobs, 'findByProviderMessageId').mockResolvedValueOnce(null);
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;

    await applyMessageAck(
      {
        jobs,
        webhooks,
        now: () => NOW,
        sleep: vi.fn().mockResolvedValue(undefined),
        lookupRetryDelaysMs: [0],
      },
      update('DELIVERY_ACK'),
    );

    await expect(jobs.findById(job.messageId)).resolves.toMatchObject({ status: 'DELIVERED' });
  });

  it('ignores a stale ACK after delivery', async () => {
    const jobs = new MemoryJobRepository();
    const job = await createAcceptedJob(jobs);
    await jobs.markDelivered(job.messageId, '2026-12-11T13:10:00.000Z');

    await applyMessageAck({ jobs, now: () => NOW }, update('SERVER_ACK'));

    await expect(jobs.findById(job.messageId)).resolves.toMatchObject({
      status: 'DELIVERED',
    });
  });

  it('marks the job FAILED on an error ACK and dispatches message.failed', async () => {
    const jobs = new MemoryJobRepository();
    const job = await createAcceptedJob(jobs);
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;

    await applyMessageAck({ jobs, webhooks, now: () => NOW }, update('ERROR'));

    await expect(jobs.findById(job.messageId)).resolves.toMatchObject({
      status: 'FAILED',
      errorCode: 'DELIVERY_FAILED',
    });
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'FAILED' }),
      ENDPOINT_WEBHOOK_EVENT_FAILED,
    );
  });

  it('promotes a late DELIVERY_ACK after DELIVERY_UNKNOWN and emits message.delivered', async () => {
    const jobs = new MemoryJobRepository();
    const job = await createAcceptedJob(jobs);
    await jobs.markDeliveryUnknown(
      job.messageId,
      { code: MESSAGE_ERROR_DELIVERY_UNKNOWN, message: MESSAGE_ERROR_DELIVERY_UNKNOWN_MESSAGE },
      '2026-12-11T13:30:00.000Z',
    );
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;

    await applyMessageAck({ jobs, webhooks, now: () => NOW }, update('DELIVERY_ACK'));

    const delivered = await jobs.findById(job.messageId);
    expect(delivered).toMatchObject({ status: 'DELIVERED' });
    expect(delivered?.errorCode).toBeUndefined();
    expect(delivered?.errorMessage).toBeUndefined();
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'DELIVERED' }),
      ENDPOINT_WEBHOOK_EVENT_DELIVERED,
    );
  });

  it('treats a direct READ as delivery confirmation and emits delivered once before read', async () => {
    const jobs = new MemoryJobRepository();
    const job = await createAcceptedJob(jobs);
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;

    await applyMessageAck({ jobs, webhooks, now: () => NOW }, update('READ'));

    const read = await jobs.findById(job.messageId);
    expect(read).toMatchObject({ status: 'READ', deliveredAt: new Date(NOW).toISOString() });
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ status: 'READ' }),
      ENDPOINT_WEBHOOK_EVENT_DELIVERED,
    );
    expect(dispatch).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ status: 'READ' }),
      ENDPOINT_WEBHOOK_EVENT_READ,
    );
  });

  it('emits only message.read when READ follows DELIVERED', async () => {
    const jobs = new MemoryJobRepository();
    const job = await createAcceptedJob(jobs);
    await jobs.markDelivered(job.messageId, '2026-12-11T13:10:00.000Z');
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;

    await applyMessageAck({ jobs, webhooks, now: () => NOW }, update('READ'));

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'READ' }),
      ENDPOINT_WEBHOOK_EVENT_READ,
    );
  });

  it('serializes concurrent delivery and read ACKs without duplicating message.delivered', async () => {
    const jobs = new MemoryJobRepository();
    const job = await createAcceptedJob(jobs);
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;

    await Promise.all([
      applyMessageAck({ jobs, webhooks, now: () => NOW }, update('DELIVERY_ACK')),
      applyMessageAck({ jobs, webhooks, now: () => NOW }, update('READ')),
    ]);

    const deliveredCalls = dispatch.mock.calls.filter(
      (call) => call[1] === ENDPOINT_WEBHOOK_EVENT_DELIVERED,
    );
    expect(deliveredCalls).toHaveLength(1);
    await expect(jobs.findById(job.messageId)).resolves.toMatchObject({ status: 'READ' });
  });

  it('keeps DELIVERY_UNKNOWN when an ERROR ACK arrives later', async () => {
    const jobs = new MemoryJobRepository();
    const job = await createAcceptedJob(jobs);
    await jobs.markDeliveryUnknown(
      job.messageId,
      { code: MESSAGE_ERROR_DELIVERY_UNKNOWN, message: MESSAGE_ERROR_DELIVERY_UNKNOWN_MESSAGE },
      '2026-12-11T13:30:00.000Z',
    );
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;

    await applyMessageAck({ jobs, webhooks, now: () => NOW }, update('ERROR'));

    await expect(jobs.findById(job.messageId)).resolves.toMatchObject({
      status: 'DELIVERY_UNKNOWN',
    });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('ignores delivery confirmation ACKs for group jobs', async () => {
    const jobs = new MemoryJobRepository();
    const created = await jobs.createQueued({
      messageId: '01JGROUP',
      apiKeyId: 'key-1',
      to: '120363410159607639@g.us',
      text: 'Novo lead',
      createdAt: '2026-12-11T13:00:00.000Z',
      ttl: 2_592_000,
    });
    await jobs.markSent(created.messageId, 'provider-ack-1', '2026-12-11T13:00:01.000Z');
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;

    await applyMessageAck({ jobs, webhooks, now: () => NOW }, update('DELIVERY_ACK'));

    await expect(jobs.findById(created.messageId)).resolves.toMatchObject({ status: 'SENT' });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('ignores ACKs for unknown provider messages', async () => {
    const jobs = new MemoryJobRepository();
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;
    const sleepSpy = vi.fn().mockResolvedValue(undefined);

    await applyMessageAck(
      { jobs, webhooks, now: () => NOW, sleep: sleepSpy },
      { key: { id: 'unknown-provider' }, status: 'DELIVERY_ACK' },
    );

    expect(dispatch).not.toHaveBeenCalled();
    expect(sleepSpy).not.toHaveBeenCalled();
  });
});
