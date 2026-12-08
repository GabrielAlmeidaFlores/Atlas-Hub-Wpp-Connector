import { GetQueueAttributesCommand, ReceiveMessageCommand } from '@aws-sdk/client-sqs';
import type { Message } from '@aws-sdk/client-sqs';
import {
  MESSAGE_INITIAL_ATTEMPTS,
  SQS_ATTRIBUTE_DELAYED,
  SQS_ATTRIBUTE_IN_FLIGHT,
  SQS_ATTRIBUTE_VISIBLE,
} from '@/shared/core/constants';
import { queuePayloadSchema } from '@/shared/messages/schemas';
import { getSqsClient } from '@/shared/queue/client';
import { WORKER_HEALTH_DLQ_PEEK_LIMIT, WORKER_HEALTH_ZERO } from '@/shared/worker-health/constants';

const ATTRIBUTE_OLDEST_AGE = 'ApproximateAgeOfOldestMessage';
const ATTRIBUTE_RECEIVE_COUNT = 'ApproximateReceiveCount';
const ATTRIBUTE_SENT_TIMESTAMP = 'SentTimestamp';
const ALL_ATTRIBUTES = 'All';
const PEEK_VISIBILITY_TIMEOUT_SECONDS = 0;
const PEEK_WAIT_TIME_SECONDS = 0;

export interface QueueCountsSnapshot {
  readonly visible: number;
  readonly inFlight: number;
  readonly delayed: number;
  readonly oldestMessageAgeSeconds: number;
}

export interface QueueMessageSnapshot {
  readonly messageId: string | null;
  readonly sqsMessageId: string;
  readonly approximateReceiveCount: number;
  readonly sentTimestamp?: string;
}

function parseMessageId(body: string | undefined): string | null {
  const hasBody = body !== undefined;
  const isBodyMissing = !hasBody;
  if (isBodyMissing) {
    return null;
  }
  try {
    const parsed = JSON.parse(body) as unknown;
    const result = queuePayloadSchema.safeParse(parsed);
    return result.success ? result.data.messageId : null;
  } catch {
    return null;
  }
}

function parseMessage(message: Message): QueueMessageSnapshot {
  const attributes = message.Attributes;
  const messageId = parseMessageId(message.Body);
  const sqsMessageId = message.MessageId ?? '';
  const receiveCount = Number(attributes?.[ATTRIBUTE_RECEIVE_COUNT] ?? MESSAGE_INITIAL_ATTEMPTS);
  const sentTimestamp = attributes?.[ATTRIBUTE_SENT_TIMESTAMP];
  const hasSentTimestamp = sentTimestamp !== undefined;
  return {
    messageId,
    sqsMessageId,
    approximateReceiveCount: receiveCount,
    ...(hasSentTimestamp ? { sentTimestamp } : {}),
  };
}

export interface QueueInspector {
  getCounts(queueUrl: string): Promise<QueueCountsSnapshot>;
  peek(queueUrl: string, limit?: number): Promise<readonly QueueMessageSnapshot[]>;
}

export class SqsQueueInspector implements QueueInspector {
  async getCounts(queueUrl: string): Promise<QueueCountsSnapshot> {
    const result = await getSqsClient().send(
      new GetQueueAttributesCommand({
        QueueUrl: queueUrl,
        AttributeNames: [ALL_ATTRIBUTES],
      }),
    );
    const attributes = result.Attributes as Record<string, string> | undefined;
    return {
      visible: Number(attributes?.[SQS_ATTRIBUTE_VISIBLE] ?? WORKER_HEALTH_ZERO),
      inFlight: Number(attributes?.[SQS_ATTRIBUTE_IN_FLIGHT] ?? WORKER_HEALTH_ZERO),
      delayed: Number(attributes?.[SQS_ATTRIBUTE_DELAYED] ?? WORKER_HEALTH_ZERO),
      oldestMessageAgeSeconds: Number(attributes?.[ATTRIBUTE_OLDEST_AGE] ?? WORKER_HEALTH_ZERO),
    };
  }

  async peek(
    queueUrl: string,
    limit = WORKER_HEALTH_DLQ_PEEK_LIMIT,
  ): Promise<readonly QueueMessageSnapshot[]> {
    const result = await getSqsClient().send(
      new ReceiveMessageCommand({
        QueueUrl: queueUrl,
        MaxNumberOfMessages: limit,
        VisibilityTimeout: PEEK_VISIBILITY_TIMEOUT_SECONDS,
        WaitTimeSeconds: PEEK_WAIT_TIME_SECONDS,
        MessageSystemAttributeNames: [ALL_ATTRIBUTES],
      }),
    );
    const messages = result.Messages ?? [];
    return messages.map(parseMessage);
  }
}
