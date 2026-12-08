import type { ReactNode } from 'react';
import type { WorkerHealthDlqItem, WorkerHealthJob } from '@/lib/api/types';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { formatDateTime } from '@/lib/utils';

const STATUS_TONE: Record<string, BadgeTone> = {
  FAILED: 'danger',
  UNKNOWN: 'warning',
  RETRYING: 'warning',
  SENDING: 'info',
  PROCESSING: 'info',
  QUEUED: 'neutral',
  SENT: 'success',
};

export interface FailureDetailsSelection {
  readonly job?: WorkerHealthJob;
  readonly dlq?: WorkerHealthDlqItem;
}

function DetailRow({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string;
}): ReactNode {
  return (
    <div className="grid grid-cols-[130px_minmax(0,1fr)] gap-3 border-b border-border py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="break-all font-medium text-foreground">{value}</span>
    </div>
  );
}

function formatOptional(value: string | undefined): string {
  return value ?? '—';
}

export interface FailureDetailsModalProps {
  readonly selection: FailureDetailsSelection | null;
  readonly onClose: () => void;
}

export function FailureDetailsModal({ selection, onClose }: FailureDetailsModalProps): ReactNode {
  const job = selection?.job;
  const dlq = selection?.dlq;
  const hasJob = job !== undefined;
  const hasDlq = dlq !== undefined;
  const status = hasJob ? job.status : dlq?.status;
  const hasStatus = status !== undefined;
  const messageId = hasJob ? job.messageId : dlq?.messageId;
  const to = hasJob ? job.to : dlq?.to;
  const errorCode = hasJob ? job.errorCode : dlq?.errorCode;
  const errorMessage = hasJob ? job.errorMessage : dlq?.errorMessage;
  const updatedAt = hasJob ? job.updatedAt : dlq?.updatedAt;
  const createdAt = hasJob ? job.createdAt : dlq?.createdAt;
  return (
    <Modal
      open={selection !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      title="Detalhes da falha"
      description="Informações operacionais sem expor o telefone completo ou o texto integral."
      className="max-w-2xl"
    >
      <div className="space-y-1">
        {hasStatus ? (
          <div className="mb-3 flex items-center gap-2">
            <Badge tone={STATUS_TONE[status] ?? 'neutral'}>{status}</Badge>
            <span className="text-xs text-muted-foreground">
              {messageId ?? dlq?.sqsMessageId ?? 'sem messageId'}
            </span>
          </div>
        ) : null}
        <DetailRow label="Message ID" value={formatOptional(messageId)} />
        <DetailRow label="SQS Message ID" value={formatOptional(dlq?.sqsMessageId)} />
        <DetailRow label="Destino" value={formatOptional(to)} />
        <DetailRow label="Fila" value={formatOptional(dlq?.queue)} />
        <DetailRow
          label="Tentativas"
          value={hasJob ? String(job.attempts) : String(dlq?.approximateReceiveCount ?? '—')}
        />
        <DetailRow label="Erro" value={formatOptional(errorCode)} />
        <DetailRow label="Mensagem de erro" value={formatOptional(errorMessage)} />
        <DetailRow
          label="Criado em"
          value={createdAt === undefined ? '—' : formatDateTime(createdAt)}
        />
        <DetailRow
          label="Atualizado em"
          value={updatedAt === undefined ? '—' : formatDateTime(updatedAt)}
        />
        {hasJob ? (
          <>
            <DetailRow label="Início do envio" value={formatOptional(job.sendStartedAt)} />
            <DetailRow label="Provider message ID" value={formatOptional(job.providerMessageId)} />
            <DetailRow label="Endpoint" value={formatOptional(job.endpointId)} />
            <DetailRow label="Variante" value={formatOptional(job.variantId)} />
            <DetailRow label="Estratégia" value={formatOptional(job.strategy)} />
          </>
        ) : null}
        {hasDlq && dlq.textPreview !== undefined ? (
          <div className="mt-3 rounded-[6px] border border-border bg-muted/30 p-3 text-xs text-foreground">
            {dlq.textPreview}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
