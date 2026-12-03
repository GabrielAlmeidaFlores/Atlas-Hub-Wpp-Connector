import { ulid } from 'ulid';
import type { AuditRepository } from '@/shared/audit/repository';
import type { AuditInput, AuditRecord } from '@/shared/audit/types';
import { AUDIT_TTL_SECONDS } from '@/shared/core/constants';

export class AuditService {
  constructor(private readonly repository: AuditRepository) {}

  async record(input: AuditInput): Promise<void> {
    const now = Math.floor(Date.now() / 1_000);
    const record: AuditRecord = {
      auditId: ulid(),
      action: input.action,
      actorId: input.actorId,
      actorEmail: input.actorEmail,
      targetId: input.targetId,
      createdAt: new Date().toISOString(),
      ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
      ttl: now + AUDIT_TTL_SECONDS,
    };
    await this.repository.record(record);
  }
}
