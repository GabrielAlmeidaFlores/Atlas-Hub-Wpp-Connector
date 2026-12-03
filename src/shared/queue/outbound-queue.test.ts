import {
  DeleteMessageCommand,
  ReceiveMessageCommand,
  SendMessageCommand,
  SQSClient,
} from '@aws-sdk/client-sqs';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { OutboundQueue } from '@/shared/queue/outbound-queue';

const OUTBOUND_URL = 'http://localhost:9324/000000000000/outbound.fifo';
const DLQ_URL = 'http://localhost:9324/000000000000/dlq.fifo';

const sqsMock = mockClient(SQSClient);
const client = new SQSClient({ region: 'sa-east-1' });
const queue = new OutboundQueue(client, OUTBOUND_URL, DLQ_URL);

describe('OutboundQueue', () => {
  beforeEach(() => {
    sqsMock.reset();
  });

  it('publishes a message with group and deduplication ids', async () => {
    sqsMock.on(SendMessageCommand).resolves({ MessageId: 'sqs-1' });

    await queue.publish('01JABC', 2);

    const calls = sqsMock.commandCalls(SendMessageCommand);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.args[0].input).toMatchObject({
      QueueUrl: OUTBOUND_URL,
      MessageBody: JSON.stringify({ messageId: '01JABC' }),
      MessageGroupId: 'outbound',
      MessageDeduplicationId: '01JABC#2',
    });
  });

  it('receives and parses one message', async () => {
    sqsMock.on(ReceiveMessageCommand).resolves({
      Messages: [
        {
          Body: JSON.stringify({ messageId: '01JABC' }),
          ReceiptHandle: 'receipt-1',
          Attributes: {
            ApproximateReceiveCount: '2',
            SentTimestamp: '1764698400000',
          },
        },
      ],
    });

    const message = await queue.receiveOne();

    expect(message).toEqual({
      messageId: '01JABC',
      receiptHandle: 'receipt-1',
      receiveCount: 2,
      sentTimestamp: '1764698400000',
    });
  });

  it('returns null when the queue is empty', async () => {
    sqsMock.on(ReceiveMessageCommand).resolves({ Messages: [] });

    await expect(queue.receiveOne()).resolves.toBeNull();
  });

  it('deletes a message by receipt handle', async () => {
    sqsMock.on(DeleteMessageCommand).resolves({});

    await queue.delete('receipt-1');

    const calls = sqsMock.commandCalls(DeleteMessageCommand);
    expect(calls[0]?.args[0].input).toMatchObject({
      QueueUrl: OUTBOUND_URL,
      ReceiptHandle: 'receipt-1',
    });
  });

  it('peeks the DLQ without deleting messages', async () => {
    sqsMock.on(ReceiveMessageCommand).resolves({
      Messages: [
        {
          MessageId: 'sqs-1',
          Body: JSON.stringify({ messageId: '01JABC' }),
          Attributes: { ApproximateReceiveCount: '3' },
        },
      ],
    });

    const messages = await queue.peekDlq(5);

    expect(messages).toEqual([
      {
        messageId: '01JABC',
        sqsMessageId: 'sqs-1',
        approximateReceiveCount: 3,
      },
    ]);
    expect(sqsMock.commandCalls(DeleteMessageCommand)).toHaveLength(0);
    expect(sqsMock.commandCalls(ReceiveMessageCommand)[0]?.args[0].input).toMatchObject({
      QueueUrl: DLQ_URL,
      VisibilityTimeout: 0,
    });
  });
});
