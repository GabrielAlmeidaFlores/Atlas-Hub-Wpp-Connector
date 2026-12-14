import { describe, expect, it, vi } from 'vitest';
import { ENDPOINT_WEBHOOK_EVENT_FAILED } from '@/shared/core/constants';
import { MemoryJobRepository } from '@/shared/messages/memory-job-repository';
import type { WebhookService } from '@/shared/webhooks/service';
import { runDeliveryTimeout } from '@/functions/delivery-timeout-worker';

const NOW = Date.parse('2026-12-11T15:00:00.000Z');

async function createAcceptedJob(
  jobs: MemoryJobRepository,
  acceptedAt: string,
): Promise<string> {
  const created = await jobs.createQueued({
    messageId: `01JTIMEOUT-${acceptedAt}`,
    apiKeyId: 'key-1',
    to: '+5515997752074',
    text: 'Olá',
    createdAt: '2026-12-11T13:00:00.000Z',
    ttl: 2_592_000,
  });
  await jobs.markAccepted(created.messageId, `provider-${acceptedAt}`, acceptedAt);
  return created.messageId;
}

describe('delivery timeout worker', () => {
  it('marks accepted jobs without ACK as DELIVERY_UNKNOWN after 30 minutes', async () => {
    const jobs = new MemoryJobRepository();
    const oldJobId = await createAcceptedJob(jobs, '2026-12-11T14:00:00.000Z');
    const recentJobId = await createAcceptedJob(jobs, '2026-12-11T14:45:00.000Z');
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;

    const result = await runDeliveryTimeout({ jobs, webhooks, now: () => NOW });

    expect(result.expired).toBe(1);
    await expect(jobs.findById(oldJobId)).resolves.toMatchObject({
      status: 'DELIVERY_UNKNOWN',
      errorCode: 'DELIVERY_UNKNOWN',
    });
    await expect(jobs.findById(recentJobId)).resolves.toMatchObject({ status: 'ACCEPTED' });
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'DELIVERY_UNKNOWN' }),
      ENDPOINT_WEBHOOK_EVENT_FAILED,
    );
  });

  it('reclassifies expired group jobs as SENT without dispatching failure', async () => {
    const jobs = new MemoryJobRepository();
    const created = await jobs.createQueued({
      messageId: '01JTIMEOUT-GROUP',
      apiKeyId: 'key-1',
      to: '120363410159607639@g.us',
      text: 'Novo lead',
      createdAt: '2026-12-11T13:00:00.000Z',
      ttl: 2_592_000,
    });
    await jobs.markAccepted(created.messageId, 'provider-group', '2026-12-11T14:00:00.000Z');
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const webhooks = { dispatch } as unknown as WebhookService;

    const result = await runDeliveryTimeout({ jobs, webhooks, now: () => NOW });

    expect(result.expired).toBe(1);
    await expect(jobs.findById(created.messageId)).resolves.toMatchObject({ status: 'SENT' });
    expect(dispatch).not.toHaveBeenCalled();
  });
});
