import {
  DeleteMessageCommand,
  GetQueueAttributesCommand,
  ReceiveMessageCommand,
  SendMessageCommand,
} from '@aws-sdk/client-sqs';
import type { Message, SQSClient } from '@aws-sdk/client-sqs';
import {
  EMPTY_STRING,
  MESSAGE_DEDUPE_SEPARATOR,
  MESSAGE_INITIAL_ATTEMPTS,
  OUTBOUND_MESSAGE_GROUP_ID,
  SQS_ATTRIBUTE_DELAYED,
  SQS_ATTRIBUTE_IN_FLIGHT,
  SQS_ATTRIBUTE_VISIBLE,
  SQS_DLQ_PEEK_MAX_MESSAGES,
  SQS_RECEIVE_MAX_MESSAGES,
  SQS_VISIBILITY_TIMEOUT_SECONDS,
  SQS_WAIT_TIME_SECONDS,
} from '@/shared/core/constants';
import { DLQ_URL, OUTBOUND_QUEUE_URL } from '@/shared/core/env';
import { queuePayloadSchema } from '@/shared/messages/schemas';
import type { QueuePayload } from '@/shared/messages/types';
import { getSqsClient } from '@/shared/queue/client';

const ALL_ATTRIBUTES = 'All';
const APPROXIMATE_RECEIVE_COUNT = 'ApproximateReceiveCount';
const SENT_TIMESTAMP = 'SentTimestamp';
const DLQ_PEEK_MIN_MESSAGES = 1;
const DLQ_PEEK_VISIBILITY_TIMEOUT = 0;
const DLQ_PEEK_WAIT_TIME = 0;

export interface QueueMessage {
  readonly messageId: string;
  readonly receiptHandle: string;
  readonly receiveCount: number;
  readonly sentTimestamp?: string;
}

export interface DlqMessage {
  readonly messageId: string | null;
  readonly sqsMessageId: string;
  readonly sentTimestamp?: string;
  readonly approximateReceiveCount: number;
}

export interface QueueCounts {
  readonly visible: number;
  readonly inFlight: number;
  readonly delayed: number;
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

function optionalTimestamp(value: string | undefined): { readonly sentTimestamp?: string } {
  const timestamp = value ?? EMPTY_STRING;
  const hasTimestamp = timestamp.length > 0;
  return hasTimestamp ? { sentTimestamp: timestamp } : {};
}

function toDlqMessage(message: Message): DlqMessage {
  const sqsMessageId = message.MessageId ?? EMPTY_STRING;
  const messageId = parseMessageId(message.Body);
  const attributes = message.Attributes;
  const approximateReceiveCount = Number(
    attributes?.[APPROXIMATE_RECEIVE_COUNT] ?? MESSAGE_INITIAL_ATTEMPTS,
  );
  const sentTimestamp = attributes?.[SENT_TIMESTAMP];
  return {
    messageId,
    sqsMessageId,
    approximateReceiveCount,
    ...optionalTimestamp(sentTimestamp),
  };
}

export class OutboundQueue {
  constructor(
    private readonly client: SQSClient,
    private readonly outboundUrl: string,
    private readonly dlqUrl: string,
  ) {}

  static create(): OutboundQueue {
    return new OutboundQueue(getSqsClient(), OUTBOUND_QUEUE_URL, DLQ_URL);
  }

  async publish(messageId: string, attempts: number): Promise<void> {
    const payload: QueuePayload = { messageId };
    const deduplicationId = `${messageId}${MESSAGE_DEDUPE_SEPARATOR}${attempts}`;
    await this.client.send(
      new SendMessageCommand({
        QueueUrl: this.outboundUrl,
        MessageBody: JSON.stringify(payload),
        MessageGroupId: OUTBOUND_MESSAGE_GROUP_ID,
        MessageDeduplicationId: deduplicationId,
      }),
    );
  }

  async receiveOne(): Promise<QueueMessage | null> {
    const result = await this.client.send(
      new ReceiveMessageCommand({
        QueueUrl: this.outboundUrl,
        MaxNumberOfMessages: SQS_RECEIVE_MAX_MESSAGES,
        WaitTimeSeconds: SQS_WAIT_TIME_SECONDS,
        VisibilityTimeout: SQS_VISIBILITY_TIMEOUT_SECONDS,
        MessageSystemAttributeNames: [ALL_ATTRIBUTES],
      }),
    );
    const messages = result.Messages ?? [];
    const message = messages[0];
    const hasMessage = message !== undefined;
    const isMessageMissing = !hasMessage;
    if (isMessageMissing) {
      return null;
    }
    const body = message.Body;
    const hasBody = body !== undefined;
    const isBodyMissing = !hasBody;
    if (isBodyMissing) {
      return null;
    }
    const payload = queuePayloadSchema.parse(JSON.parse(body) as unknown);
    const receiptHandle = message.ReceiptHandle;
    const hasReceiptHandle = receiptHandle !== undefined;
    const isReceiptHandleMissing = !hasReceiptHandle;
    if (isReceiptHandleMissing) {
      return null;
    }
    const attributes = message.Attributes;
    const receiveCount = Number(
      attributes?.[APPROXIMATE_RECEIVE_COUNT] ?? MESSAGE_INITIAL_ATTEMPTS,
    );
    const sentTimestamp = attributes?.[SENT_TIMESTAMP];
    return {
      messageId: payload.messageId,
      receiptHandle,
      receiveCount,
      ...optionalTimestamp(sentTimestamp),
    };
  }

  async delete(receiptHandle: string): Promise<void> {
    await this.client.send(
      new DeleteMessageCommand({
        QueueUrl: this.outboundUrl,
        ReceiptHandle: receiptHandle,
      }),
    );
  }

  async getCounts(): Promise<QueueCounts> {
    return this.readCounts(this.outboundUrl);
  }

  async getDlqCounts(): Promise<QueueCounts> {
    return this.readCounts(this.dlqUrl);
  }

  private async readCounts(queueUrl: string): Promise<QueueCounts> {
    const result = await this.client.send(
      new GetQueueAttributesCommand({
        QueueUrl: queueUrl,
        AttributeNames: [SQS_ATTRIBUTE_VISIBLE, SQS_ATTRIBUTE_IN_FLIGHT, SQS_ATTRIBUTE_DELAYED],
      }),
    );
    const attributes = result.Attributes;
    return {
      visible: Number(attributes?.[SQS_ATTRIBUTE_VISIBLE] ?? MESSAGE_INITIAL_ATTEMPTS),
      inFlight: Number(attributes?.[SQS_ATTRIBUTE_IN_FLIGHT] ?? MESSAGE_INITIAL_ATTEMPTS),
      delayed: Number(attributes?.[SQS_ATTRIBUTE_DELAYED] ?? MESSAGE_INITIAL_ATTEMPTS),
    };
  }

  async peekDlq(limit: number): Promise<readonly DlqMessage[]> {
    const maxMessages = Math.max(DLQ_PEEK_MIN_MESSAGES, Math.min(limit, SQS_DLQ_PEEK_MAX_MESSAGES));
    const result = await this.client.send(
      new ReceiveMessageCommand({
        QueueUrl: this.dlqUrl,
        MaxNumberOfMessages: maxMessages,
        VisibilityTimeout: DLQ_PEEK_VISIBILITY_TIMEOUT,
        WaitTimeSeconds: DLQ_PEEK_WAIT_TIME,
        MessageSystemAttributeNames: [ALL_ATTRIBUTES],
      }),
    );
    const messages = result.Messages ?? [];
    return messages.map(toDlqMessage);
  }
}
