import type { AuditRepository } from '@/shared/audit/repository';
import type { AuditRecord } from '@/shared/audit/types';

export class MemoryAuditRepository implements AuditRepository {
  private readonly records: AuditRecord[] = [];

  record(record: AuditRecord): Promise<void> {
    this.records.push(record);
    return Promise.resolve();
  }

  list(): Promise<readonly AuditRecord[]> {
    return Promise.resolve([...this.records]);
  }
}
