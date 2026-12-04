import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const QR_TOKEN = 'qr-test-token';

beforeEach(() => {
  vi.resetModules();
  process.env['QR_ACCESS_TOKEN'] = QR_TOKEN;
  delete process.env['QR_SSM_PARAMETER_NAME'];
});

afterEach(() => {
  delete process.env['QR_ACCESS_TOKEN'];
  delete process.env['QR_SSM_PARAMETER_NAME'];
  vi.resetModules();
});

describe('QR access token', () => {
  it('accepts the configured token and rejects others', async () => {
    const { isValidQrToken } = await import('@/shared/qr/access');
    expect(await isValidQrToken(QR_TOKEN)).toBe(true);
    expect(await isValidQrToken('wrong-token')).toBe(false);
  });

  it('rejects everything when no token is configured', async () => {
    delete process.env['QR_ACCESS_TOKEN'];
    vi.resetModules();
    const { isValidQrToken } = await import('@/shared/qr/access');
    expect(await isValidQrToken(QR_TOKEN)).toBe(false);
  });
});
