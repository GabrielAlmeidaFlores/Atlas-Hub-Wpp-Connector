import type {
  AUDIT_ACTION_API_KEY_CREATE,
  AUDIT_ACTION_API_KEY_REVOKE,
  AUDIT_ACTION_CONNECTION_DELETE,
  AUDIT_ACTION_CONNECTION_PAIR,
  AUDIT_ACTION_ENDPOINT_CREATE,
  AUDIT_ACTION_ENDPOINT_DELETE,
  AUDIT_ACTION_ENDPOINT_ROTATE_TOKEN,
  AUDIT_ACTION_ENDPOINT_TEST,
  AUDIT_ACTION_ENDPOINT_WEBHOOK_TEST,
  AUDIT_ACTION_ENDPOINT_UPDATE,
  AUDIT_ACTION_CONNECTION_LINK_CREATE,
  AUDIT_ACTION_CONNECTION_LINK_REVOKE,
  AUDIT_ACTION_JOB_REQUEUE,
  AUDIT_ACTION_JOB_RESOLVE,
  AUDIT_ACTION_MESSAGE_REVEAL,
} from '@/shared/core/constants';

export type AuditAction =
  | typeof AUDIT_ACTION_CONNECTION_DELETE
  | typeof AUDIT_ACTION_CONNECTION_PAIR
  | typeof AUDIT_ACTION_CONNECTION_LINK_CREATE
  | typeof AUDIT_ACTION_CONNECTION_LINK_REVOKE
  | typeof AUDIT_ACTION_API_KEY_CREATE
  | typeof AUDIT_ACTION_API_KEY_REVOKE
  | typeof AUDIT_ACTION_JOB_RESOLVE
  | typeof AUDIT_ACTION_JOB_REQUEUE
  | typeof AUDIT_ACTION_MESSAGE_REVEAL
  | typeof AUDIT_ACTION_ENDPOINT_CREATE
  | typeof AUDIT_ACTION_ENDPOINT_UPDATE
  | typeof AUDIT_ACTION_ENDPOINT_DELETE
  | typeof AUDIT_ACTION_ENDPOINT_ROTATE_TOKEN
  | typeof AUDIT_ACTION_ENDPOINT_TEST
  | typeof AUDIT_ACTION_ENDPOINT_WEBHOOK_TEST;

export interface AuditRecord {
  readonly auditId: string;
  readonly action: AuditAction;
  readonly actorId: string;
  readonly actorEmail: string;
  readonly targetId: string;
  readonly createdAt: string;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
  readonly ttl: number;
}

export interface AuditInput {
  readonly action: AuditAction;
  readonly actorId: string;
  readonly actorEmail: string;
  readonly targetId: string;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}
