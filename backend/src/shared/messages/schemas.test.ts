import { describe, expect, it } from 'vitest';
import { messageJobSchema, queuePayloadSchema, sendMessageSchema } from '@/shared/messages/schemas';

describe('sendMessageSchema', () => {
  it('accepts a valid text payload', () => {
    const parsed = sendMessageSchema.parse({
      to: '+5511999999999',
      text: 'Olá, tudo bem?',
      idempotencyKey: 'pedido-123',
    });

    expect(parsed.to).toBe('+5511999999999');
    expect(parsed.text).toBe('Olá, tudo bem?');
    expect(parsed.idempotencyKey).toBe('pedido-123');
  });

  it('accepts a payload without idempotency key', () => {
    const parsed = sendMessageSchema.parse({
      to: '+5511999999999',
      text: 'Mensagem',
    });

    expect(parsed.idempotencyKey).toBeUndefined();
  });

  it('rejects invalid phone numbers', () => {
    expect(() => sendMessageSchema.parse({ to: '11999999999', text: 'Olá' })).toThrow();
  });

  it('rejects empty text', () => {
    expect(() => sendMessageSchema.parse({ to: '+5511999999999', text: '   ' })).toThrow();
  });

  it('rejects extra fields', () => {
    expect(() =>
      sendMessageSchema.parse({
        to: '+5511999999999',
        text: 'Olá',
        extra: true,
      }),
    ).toThrow();
  });

  it('rejects short idempotency keys', () => {
    expect(() =>
      sendMessageSchema.parse({
        to: '+5511999999999',
        text: 'Olá',
        idempotencyKey: '123',
      }),
    ).toThrow();
  });

  it('accepts valid metadata', () => {
    const parsed = sendMessageSchema.parse({
      to: '+5511999999999',
      text: 'Olá',
      metadata: { cardId: 'card-1', nested: { attempt: 1 } },
    });
    expect(parsed.metadata).toEqual({ cardId: 'card-1', nested: { attempt: 1 } });
  });

  it('rejects metadata with forbidden keys, excessive depth or size', () => {
    expect(() =>
      sendMessageSchema.parse({
        to: '+5511999999999',
        text: 'Olá',
        metadata: { nested: { Authorization: 'secret' } },
      }),
    ).toThrow();
    expect(() =>
      sendMessageSchema.parse({
        to: '+5511999999999',
        text: 'Olá',
        metadata: { a: { b: { c: { d: 'deep' } } } },
      }),
    ).toThrow();
    expect(() =>
      sendMessageSchema.parse({
        to: '+5511999999999',
        text: 'Olá',
        metadata: { big: 'x'.repeat(5000) },
      }),
    ).toThrow();
  });
});

describe('queuePayloadSchema', () => {
  it('accepts a messageId', () => {
    expect(queuePayloadSchema.parse({ messageId: '01JABC' })).toEqual({ messageId: '01JABC' });
  });

  it('rejects an empty messageId', () => {
    expect(() => queuePayloadSchema.parse({ messageId: '' })).toThrow();
  });
});

describe('messageJobSchema', () => {
  it('accepts a job without text', () => {
    const parsed = messageJobSchema.parse({
      messageId: '01JABC',
      status: 'SENT',
      to: '+5511999999999',
      apiKeyId: 'key-1',
      attempts: 1,
      createdAt: '2026-12-02T18:00:00.000Z',
      updatedAt: '2026-12-02T18:01:00.000Z',
    });

    expect(parsed.status).toBe('SENT');
  });
});
