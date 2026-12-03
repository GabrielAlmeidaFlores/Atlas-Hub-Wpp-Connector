import type { AuditRecord } from '@/shared/audit/types';

export interface AuditRepository {
  record(record: AuditRecord): Promise<void>;
}
