import { PurgeQueueCommand, SendMessageCommand } from '@aws-sdk/client-sqs';
import { ulid } from 'ulid';
import { beforeAll, describe, expect, it } from 'vitest';
import { DLQ_URL, OUTBOUND_QUEUE_URL } from '@/shared/core/env';
import { OutboundQueue } from '@/shared/queue/outbound-queue';
import { getSqsClient } from '@/shared/queue/client';

const queue = OutboundQueue.create();
const sqs = getSqsClient();

beforeAll(async () => {
  await sqs.send(new PurgeQueueCommand({ QueueUrl: OUTBOUND_QUEUE_URL }));
});

describe('OutboundQueue integration', () => {
  it('publishes, receives and deletes a message', async () => {
    const messageId = ulid();

    await queue.publish(messageId, 0);
    const received = await queue.receiveOne();

    expect(received).not.toBeNull();
    if (received === null) {
      throw new Error('Mensagem não recebida da fila');
    }
    expect(received.messageId).toBe(messageId);
    expect(received.receiptHandle.length).toBeGreaterThan(0);

    await queue.delete(received.receiptHandle);
    await expect(queue.receiveOne()).resolves.toBeNull();
  });

  it('peeks the DLQ without deleting the message', async () => {
    const messageId = ulid();
    await sqs.send(new PurgeQueueCommand({ QueueUrl: DLQ_URL }));
    await sqs.send(
      new SendMessageCommand({
        QueueUrl: DLQ_URL,
        MessageBody: JSON.stringify({ messageId }),
        MessageGroupId: 'outbound',
        MessageDeduplicationId: `dlq-${messageId}`,
      }),
    );

    const messages = await queue.peekDlq(1);
    expect(messages[0]?.messageId).toBe(messageId);
    await sqs.send(new PurgeQueueCommand({ QueueUrl: DLQ_URL }));
  });
});
