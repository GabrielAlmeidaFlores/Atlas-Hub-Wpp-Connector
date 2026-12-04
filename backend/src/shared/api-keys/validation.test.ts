import { describe, expect, it } from 'vitest';
import { apiKeyCreateSchema } from '@/shared/api-keys/validation';

describe('apiKeyCreateSchema', () => {
  it('applies the default expiration', () => {
    const parsed = apiKeyCreateSchema.parse({
      name: 'Atlas Hub',
      permission: 'write',
    });
    expect(parsed.expiresInDays).toBe(90);
  });

  it('accepts a permanent key', () => {
    const parsed = apiKeyCreateSchema.parse({
      name: 'Permanente',
      permission: 'read',
      expiresInDays: null,
    });
    expect(parsed.expiresInDays).toBeNull();
  });

  it('rejects an empty name', () => {
    expect(() => apiKeyCreateSchema.parse({ name: ' ', permission: 'read' })).toThrow();
  });

  it('rejects an invalid permission', () => {
    expect(() => apiKeyCreateSchema.parse({ name: 'Chave', permission: 'admin' })).toThrow();
  });

  it('rejects an invalid expiration', () => {
    expect(() =>
      apiKeyCreateSchema.parse({
        name: 'Chave',
        permission: 'read',
        expiresInDays: 0,
      }),
    ).toThrow();
  });
});
