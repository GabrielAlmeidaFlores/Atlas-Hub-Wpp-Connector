import {
  DeleteMessageCommand,
  PurgeQueueCommand,
  ReceiveMessageCommand,
} from '@aws-sdk/client-sqs';
import { ulid } from 'ulid';
import { beforeAll, describe, expect, it } from 'vitest';
import { WEBHOOK_QUEUE_URL } from '@/shared/core/env';
import { getSqsClient } from '@/shared/queue/client';
import { WebhookQueue } from '@/shared/webhooks/queue';
import type { WebhookQueueMessage } from '@/shared/webhooks/types';

const sqs = getSqsClient();
const queue = WebhookQueue.create();

beforeAll(async () => {
  await sqs.send(new PurgeQueueCommand({ QueueUrl: WEBHOOK_QUEUE_URL }));
});

describe('WebhookQueue integration', () => {
  it('publishes a FIFO message with group and deduplication ids', async () => {
    const deliveryId = ulid();
    const message: WebhookQueueMessage = {
      deliveryId,
      endpointId: 'endpoint-1',
      webhookId: 'webhook-1',
      event: 'message.sent',
      payload: {
        event: 'message.sent',
        deliveryId,
        version: 1,
        occurredAt: '2026-12-07T12:00:00.000Z',
        source: { endpointId: 'endpoint-1', slug: 'leads', name: 'Leads' },
        message: {
          messageId: 'message-1',
          status: 'SENT',
          textPreview: 'Olá',
          attempts: 1,
        },
      },
    };

    await queue.publish(message);
    const received = await sqs.send(
      new ReceiveMessageCommand({
        QueueUrl: WEBHOOK_QUEUE_URL,
        MaxNumberOfMessages: 1,
        WaitTimeSeconds: 1,
        MessageSystemAttributeNames: ['MessageGroupId', 'MessageDeduplicationId'],
      }),
    );
    const record = received.Messages?.[0];
    expect(record).toBeDefined();
    if (record === undefined) {
      throw new Error('Mensagem não recebida da fila de webhook');
    }
    const body = JSON.parse(record.Body ?? '{}') as WebhookQueueMessage;
    expect(body.deliveryId).toBe(deliveryId);
    expect(body.payload.message.textPreview).toBe('Olá');
    const attributes = record.Attributes as unknown as
      { readonly MessageGroupId?: string; readonly MessageDeduplicationId?: string } | undefined;
    expect(attributes?.MessageGroupId).toBe('endpoint-1#webhook-1');
    expect(attributes?.MessageDeduplicationId).toBe(deliveryId);
    if (record.ReceiptHandle !== undefined) {
      await sqs.send(
        new DeleteMessageCommand({
          QueueUrl: WEBHOOK_QUEUE_URL,
          ReceiptHandle: record.ReceiptHandle,
        }),
      );
    }
  });
});
