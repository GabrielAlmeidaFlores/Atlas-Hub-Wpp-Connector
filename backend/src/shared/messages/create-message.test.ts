import { describe, expect, it, vi } from 'vitest';
import { enqueueMessage } from '@/shared/messages/create-message';
import { MemoryJobRepository } from '@/shared/messages/memory-job-repository';
import type { OutboundQueue } from '@/shared/queue/outbound-queue';

const NOW = Date.parse('2026-12-07T12:00:00.000Z');

describe('enqueueMessage', () => {
  it('persists the lead name on the queued job', async () => {
    const jobs = new MemoryJobRepository();
    const publish = vi.fn().mockResolvedValue(undefined);
    const queue = { publish } as unknown as OutboundQueue;
    const result = await enqueueMessage({
      jobs,
      queue,
      apiKeyId: 'key-1',
      to: '+5511999999999',
      leadName: 'Renato',
      text: 'Olá',
      now: NOW,
    });
    expect(result.job.leadName).toBe('Renato');
    await expect(jobs.findById(result.job.messageId)).resolves.toMatchObject({
      leadName: 'Renato',
    });
    expect(publish).toHaveBeenCalledWith(result.job.messageId, 0);
  });
});
