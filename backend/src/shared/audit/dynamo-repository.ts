import { PutCommand } from '@aws-sdk/lib-dynamodb';
import type { AuditRepository } from '@/shared/audit/repository';
import type { AuditRecord } from '@/shared/audit/types';
import { AUDIT_TABLE_NAME } from '@/shared/core/env';
import { getDocumentClient } from '@/shared/db/client';

export class DynamoAuditRepository implements AuditRepository {
  private readonly documentClient = getDocumentClient();

  async record(record: AuditRecord): Promise<void> {
    await this.documentClient.send(
      new PutCommand({
        TableName: AUDIT_TABLE_NAME,
        Item: record,
      }),
    );
  }
}
