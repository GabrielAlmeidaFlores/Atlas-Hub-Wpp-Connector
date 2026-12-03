import { describe, expect, it } from 'vitest';
import { queueName, tableName } from '@/shared/core/env';

describe('env helpers', () => {
  it('builds a stage-suffixed table name', () => {
    expect(tableName('jobs')).toBe(`jobs-${process.env['STAGE'] ?? 'dev'}`);
  });

  it('builds a FIFO queue name', () => {
    expect(queueName('outbound')).toBe(`outbound-${process.env['STAGE'] ?? 'dev'}.fifo`);
  });
});
