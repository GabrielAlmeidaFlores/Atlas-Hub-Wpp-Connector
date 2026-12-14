import { DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { ulid } from 'ulid';
import { afterAll, describe, expect, it } from 'vitest';
import {
  IDEMPOTENCY_STATE_PK,
  KEY_SEPARATOR,
  STATE_ATTRIBUTE_PK,
  STATE_ATTRIBUTE_SK,
} from '@/shared/core/constants';
import { JOBS_TABLE_NAME, STATE_TABLE_NAME } from '@/shared/core/env';
import { getDocumentClient } from '@/shared/db/client';
import { DynamoJobRepository } from '@/shared/messages/dynamo-job-repository';

const MESSAGE_TTL_SECONDS = 2_592_000;
const API_KEY_ID = 'integration-test-key';
const repository = new DynamoJobRepository();
const createdMessageIds: string[] = [];
const createdIdempotencyKeys: string[] = [];

afterAll(async () => {
  const client = getDocumentClient();
  for (const messageId of createdMessageIds) {
    await client.send(new DeleteCommand({ TableName: JOBS_TABLE_NAME, Key: { messageId } }));
  }
  for (const idempotencyKey of createdIdempotencyKeys) {
    await client.send(
      new DeleteCommand({
        TableName: STATE_TABLE_NAME,
        Key: {
          [STATE_ATTRIBUTE_PK]: IDEMPOTENCY_STATE_PK,
          [STATE_ATTRIBUTE_SK]: `${API_KEY_ID}${KEY_SEPARATOR}${idempotencyKey}`,
        },
      }),
    );
  }
});

describe('DynamoJobRepository integration', () => {
  it('creates, transitions, lists and deduplicates jobs', async () => {
    const messageId = ulid();
    const idempotencyKey = `integration-${messageId}`;
    createdMessageIds.push(messageId);
    createdIdempotencyKeys.push(idempotencyKey);

    const createdAt = new Date().toISOString();
    const created = await repository.createQueued({
      messageId,
      apiKeyId: API_KEY_ID,
      to: '+5511999999999',
      text: 'Mensagem de integração',
      createdAt,
      ttl: Math.floor(Date.now() / 1_000) + MESSAGE_TTL_SECONDS,
      idempotencyKey,
    });

    expect(created.status).toBe('QUEUED');
    expect(created.attempts).toBe(0);

    await expect(repository.findById(messageId)).resolves.toMatchObject({
      messageId,
      status: 'QUEUED',
    });

    const duplicate = await repository.createQueued({
      messageId: ulid(),
      apiKeyId: API_KEY_ID,
      to: '+5511999999999',
      text: 'Mensagem duplicada',
      createdAt,
      ttl: Math.floor(Date.now() / 1_000) + MESSAGE_TTL_SECONDS,
      idempotencyKey,
    });
    expect(duplicate.messageId).toBe(messageId);

    await repository.markProcessing(messageId, new Date().toISOString());
    await expect(repository.findById(messageId)).resolves.toMatchObject({
      status: 'PROCESSING',
      attempts: 1,
    });

    await repository.markSending(messageId, new Date().toISOString());
    await repository.markSent(messageId, 'provider-integration', new Date().toISOString());

    const sent = await repository.findById(messageId);
    expect(sent?.status).toBe('SENT');
    expect(sent?.text).toBeUndefined();
    expect(sent?.providerMessageId).toBe('provider-integration');

    const listed = await repository.listByStatus({ status: 'SENT', limit: 50 });
    expect(listed.items.some((item) => item.messageId === messageId)).toBe(true);

    const found = await repository.findMany([messageId, messageId]);
    expect(found).toHaveLength(1);
    expect(found[0]?.messageId).toBe(messageId);
  });

  it('tracks delivery ACK fields and finds a job by providerMessageId', async () => {
    const messageId = ulid();
    const providerMessageId = `provider-${messageId}`;
    createdMessageIds.push(messageId);

    const createdAt = new Date().toISOString();
    await repository.createQueued({
      messageId,
      apiKeyId: API_KEY_ID,
      to: '+5515997752074',
      text: 'Mensagem de ACK',
      createdAt,
      ttl: Math.floor(Date.now() / 1_000) + MESSAGE_TTL_SECONDS,
    });

    const acceptedAt = new Date().toISOString();
    await repository.markAccepted(messageId, providerMessageId, acceptedAt);

    const accepted = await repository.findByProviderMessageId(providerMessageId);
    expect(accepted?.messageId).toBe(messageId);
    expect(accepted?.status).toBe('ACCEPTED');
    expect(accepted?.acceptedAt).toBe(acceptedAt);
    expect(accepted?.text).toBeUndefined();

    const deliveredAt = new Date().toISOString();
    await expect(repository.markDelivered(messageId, deliveredAt)).resolves.toBe(true);
    await expect(repository.markRead(messageId, deliveredAt)).resolves.toBe(true);
    await expect(repository.markDelivered(messageId, deliveredAt)).resolves.toBe(false);

    const read = await repository.findById(messageId);
    expect(read?.status).toBe('READ');
    expect(read?.deliveredAt).toBe(deliveredAt);
    expect(read?.readAt).toBe(deliveredAt);
    expect(read?.textPreview).toBeUndefined();

    const pending = await repository.listByStatusUpdatedAt({
      status: 'ACCEPTED',
      limit: 10,
      to: deliveredAt,
    });
    expect(pending.items.some((item) => item.messageId === messageId)).toBe(false);
  });

  it('clears stale errors on ACCEPTED and still expires without delivery ACK', async () => {
    const messageId = ulid();
    const providerMessageId = `provider-retry-${messageId}`;
    createdMessageIds.push(messageId);

    const createdAt = new Date().toISOString();
    await repository.createQueued({
      messageId,
      apiKeyId: API_KEY_ID,
      to: '120363410159607639@g.us',
      text: 'Mensagem de grupo',
      createdAt,
      ttl: Math.floor(Date.now() / 1_000) + MESSAGE_TTL_SECONDS,
    });
    await repository.markRetrying(
      messageId,
      { code: 'SEND_ERROR', message: 'Connection Closed' },
      createdAt,
    );
    const acceptedAt = new Date().toISOString();
    await repository.markAccepted(messageId, providerMessageId, acceptedAt);

    const accepted = await repository.findById(messageId);
    expect(accepted?.status).toBe('ACCEPTED');
    expect(accepted?.errorCode).toBeUndefined();
    expect(accepted?.errorMessage).toBeUndefined();

    await expect(repository.markGroupSent(messageId, acceptedAt)).resolves.toBe(true);
    await expect(repository.findById(messageId)).resolves.toMatchObject({
      status: 'SENT',
    });
  });
});
