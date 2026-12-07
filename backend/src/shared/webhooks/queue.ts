import { SendMessageCommand } from '@aws-sdk/client-sqs';
import type { SQSClient } from '@aws-sdk/client-sqs';
import { WEBHOOK_QUEUE_URL } from '@/shared/core/env';
import { getSqsClient } from '@/shared/queue/client';
import type { WebhookQueueMessage } from '@/shared/webhooks/types';

const WEBHOOK_GROUP_SEPARATOR = '#';

export class WebhookQueue {
  constructor(
    private readonly client: Pick<SQSClient, 'send'>,
    private readonly queueUrl: string,
  ) {}

  static create(): WebhookQueue {
    return new WebhookQueue(getSqsClient(), WEBHOOK_QUEUE_URL);
  }

  async publish(message: WebhookQueueMessage): Promise<void> {
    const messageGroupId = `${message.endpointId}${WEBHOOK_GROUP_SEPARATOR}${message.webhookId}`;
    await this.client.send(
      new SendMessageCommand({
        QueueUrl: this.queueUrl,
        MessageBody: JSON.stringify(message),
        MessageGroupId: messageGroupId,
        MessageDeduplicationId: message.deliveryId,
      }),
    );
  }
}
