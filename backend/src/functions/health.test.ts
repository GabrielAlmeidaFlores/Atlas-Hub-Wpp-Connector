import { describe, expect, it } from 'vitest';
import { healthPayload } from '@/functions/health';

describe('healthPayload', () => {
  it('returns the expected public health payload', () => {
    const payload = healthPayload(new Date('2026-12-02T12:00:00.000Z'));

    expect(payload).toEqual({
      status: 'ok',
      service: 'atlas-hub-wpp-connector',
      timestamp: '2026-12-02T12:00:00.000Z',
    });
  });
});
