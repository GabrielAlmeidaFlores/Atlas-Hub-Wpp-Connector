import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '@/lib/api/client';
import { localAuthProvider } from '@/lib/auth/local';

describe('apiRequest', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('sends the local token and parses JSON', async () => {
    await localAuthProvider.signIn('local', 'local');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await apiRequest<{ ok: boolean }>('/messages');

    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      '/dev/messages',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer local-admin-token',
        }),
      }),
    );
  });

  it('throws ApiError with the API message', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ message: 'Falha' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(apiRequest('/messages')).rejects.toMatchObject({
      name: 'ApiError',
      statusCode: 500,
      message: 'Falha',
    });
  });
});
