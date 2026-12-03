import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const LOCAL_TOKEN = 'local-test-token';

beforeEach(() => {
  vi.resetModules();
  process.env['AUTH_MODE'] = 'local';
  process.env['LOCAL_MODE'] = 'true';
  process.env['LOCAL_ADMIN_TOKEN'] = LOCAL_TOKEN;
});

afterEach(() => {
  delete process.env['AUTH_MODE'];
  delete process.env['LOCAL_MODE'];
  delete process.env['LOCAL_ADMIN_TOKEN'];
  delete process.env['STAGE'];
  vi.resetModules();
});

describe('local auth', () => {
  it('enables local auth with the expected env', async () => {
    const { isLocalAuthEnabled, isValidLocalToken } = await import('@/shared/auth/local');
    expect(isLocalAuthEnabled()).toBe(true);
    expect(isValidLocalToken(LOCAL_TOKEN)).toBe(true);
    expect(isValidLocalToken('wrong-token')).toBe(false);
  });

  it('disables local auth without LOCAL_MODE', async () => {
    process.env['LOCAL_MODE'] = 'false';
    vi.resetModules();
    const { isLocalAuthEnabled, isValidLocalToken } = await import('@/shared/auth/local');
    expect(isLocalAuthEnabled()).toBe(false);
    expect(isValidLocalToken(LOCAL_TOKEN)).toBe(false);
  });

  it('disables local auth in production', async () => {
    process.env['STAGE'] = 'prod';
    vi.resetModules();
    const { isLocalAuthEnabled } = await import('@/shared/auth/local');
    expect(isLocalAuthEnabled()).toBe(false);
  });
});
