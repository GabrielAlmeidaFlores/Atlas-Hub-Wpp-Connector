import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ClipboardList, Eye, RefreshCw, RotateCcw } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import type { JobView, JobsResponse, MessageStatus } from '@/lib/api/types';
import { PageHeader } from '@/components/ui/page-header';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useToastStore } from '@/stores/toast';
import { useBusyKeys } from '@/lib/use-busy-keys';
import { formatDateTime } from '@/lib/utils';
import { Alert } from '@/components/ui/alert';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm-dialog';

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'Todos' },
  { value: 'UNKNOWN', label: 'UNKNOWN' },
  { value: 'QUEUED', label: 'QUEUED' },
  { value: 'PROCESSING', label: 'PROCESSING' },
  { value: 'SENDING', label: 'SENDING' },
  { value: 'ACCEPTED', label: 'ACCEPTED' },
  { value: 'SERVER_ACK', label: 'SERVER_ACK' },
  { value: 'DELIVERED', label: 'DELIVERED' },
  { value: 'READ', label: 'READ' },
  { value: 'SENT', label: 'SENT (legado)' },
  { value: 'RETRYING', label: 'RETRYING' },
  { value: 'FAILED', label: 'FAILED' },
  { value: 'INVALID_RECIPIENT', label: 'INVALID_RECIPIENT' },
  { value: 'DELIVERY_UNKNOWN', label: 'DELIVERY_UNKNOWN' },
];

type JobStatusFilter = MessageStatus | 'ALL';

const STATUS_TONE: Record<MessageStatus, BadgeTone> = {
  QUEUED: 'neutral',
  PROCESSING: 'info',
  SENDING: 'info',
  ACCEPTED: 'info',
  SERVER_ACK: 'info',
  DELIVERED: 'success',
  READ: 'success',
  SENT: 'neutral',
  RETRYING: 'warning',
  FAILED: 'danger',
  INVALID_RECIPIENT: 'danger',
  DELIVERY_UNKNOWN: 'warning',
  UNKNOWN: 'info',
};

export function JobsPage(): ReactNode {
  const addToast = useToastStore((state) => state.addToast);
  const confirm = useConfirm();
  const [status, setStatus] = useState<JobStatusFilter>('ALL');
  const [jobs, setJobs] = useState<readonly JobView[]>([]);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { isBusy: isActionBusy, start: startAction, finish: finishAction } = useBusyKeys();

  const load = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    setError('');
    try {
      const response = await apiRequest<JobsResponse>(
        `/admin/jobs?status=${encodeURIComponent(status)}&limit=50`,
      );
      setJobs(response.items);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Falha ao carregar jobs');
    } finally {
      setIsLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async (): Promise<void> => {
    setIsRefreshing(true);
    try {
      await load();
    } finally {
      setIsRefreshing(false);
    }
  };

  const resolve = async (messageId: string, resolution: 'SENT' | 'FAILED'): Promise<void> => {
    const confirmed = await confirm({
      title: 'Alterar status do job',
      description: `Marcar o job ${messageId} como ${resolution}? O status atual será substituído por uma decisão manual.`,
      confirmLabel: `Marcar ${resolution}`,
      destructive: resolution === 'FAILED',
    });
    if (!confirmed) {
      return;
    }
    const actionKey = `${messageId}:${resolution}`;
    startAction(actionKey);
    try {
      await apiRequest(`/admin/jobs/${messageId}/resolve`, {
        method: 'POST',
        body: { resolution },
      });
      const resolvedLabel = resolution === 'SENT' ? 'ACCEPTED' : resolution;
      addToast({ type: 'success', title: `Job marcado como ${resolvedLabel}` });
      await load();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao resolver job';
      setError(message);
      addToast({ type: 'error', title: 'Erro ao resolver job', description: message });
    } finally {
      finishAction(actionKey);
    }
  };

  const requeue = async (messageId: string): Promise<void> => {
    const confirmed = await confirm({
      title: 'Reenfileirar job',
      description: `Reenfileirar o job ${messageId}? A mensagem voltará para a fila e será enviada novamente pelo WhatsApp.`,
      confirmLabel: 'Reenfileirar',
    });
    if (!confirmed) {
      return;
    }
    const actionKey = `${messageId}:requeue`;
    startAction(actionKey);
    try {
      await apiRequest(`/admin/jobs/${messageId}/requeue`, { method: 'POST' });
      addToast({ type: 'success', title: 'Job reenfileirado' });
      await load();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao reenfileirar job';
      setError(message);
      addToast({ type: 'error', title: 'Erro ao reenfileirar job', description: message });
    } finally {
      finishAction(actionKey);
    }
  };

  const reveal = async (messageId: string): Promise<void> => {
    const confirmed = await confirm({
      title: 'Revelar conteúdo',
      description: `Revelar o texto da mensagem ${messageId}? O conteúdo inclui dados do destinatário e ficará visível nesta tela.`,
      confirmLabel: 'Revelar',
      destructive: false,
    });
    if (!confirmed) {
      return;
    }
    const actionKey = `${messageId}:reveal`;
    startAction(actionKey);
    try {
      const response = await apiRequest<{ text: string }>(`/admin/jobs/${messageId}/reveal`, {
        method: 'POST',
      });
      setRevealed((current) => ({ ...current, [messageId]: response.text }));
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao revelar texto';
      setError(message);
      addToast({ type: 'error', title: 'Erro ao revelar texto', description: message });
    } finally {
      finishAction(actionKey);
    }
  };

  return (
    <>
      <PageHeader
        title="Jobs"
        description="Status, resolução e reprocessamento de mensagens."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={status}
              onValueChange={(value) => {
                setStatus(value as JobStatusFilter);
              }}
              options={STATUS_OPTIONS}
              ariaLabel="Filtrar por status"
              className="h-9 w-[150px] py-1 text-xs"
            />
            <Button
              variant="outline"
              size="sm"
              isLoading={isRefreshing}
              disabled={isLoading}
              onClick={() => {
                void refresh();
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Atualizar
            </Button>
          </div>
        }
      />

      <div className="page-content space-y-4">
        {error.length > 0 ? <Alert>{error}</Alert> : null}

        {isLoading ? (
          <>
            {[0, 1, 2].map((item) => (
              <Card key={item} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Skeleton className="h-5 w-20 rounded-full" />
                      <Skeleton className="h-3 w-32" />
                    </div>
                    <Skeleton className="mt-3 h-4 w-3/4" />
                    <div className="mt-2 flex flex-wrap gap-4">
                      <Skeleton className="h-3 w-20" />
                      <Skeleton className="h-3 w-28" />
                      <Skeleton className="h-3 w-40" />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Skeleton className="h-8 w-20" />
                    <Skeleton className="h-8 w-24" />
                  </div>
                </div>
              </Card>
            ))}
          </>
        ) : jobs.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="Nenhum job encontrado"
            description="Não há jobs com o status selecionado."
            size="sm"
          />
        ) : (
          jobs.map((job) => (
            <Card key={job.messageId} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={STATUS_TONE[job.status] ?? 'neutral'}>{job.status}</Badge>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {job.messageId}
                    </span>
                    {job.variantId !== undefined && (
                      <Badge tone="navy">
                        {job.strategy ?? 'variante'} · {job.variantId}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-3 text-sm text-foreground">
                    {job.textPreview}
                    {job.textLength > job.textPreview.length ? '...' : ''}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-muted-foreground">
                    <span>Tentativas: {job.attempts}</span>
                    <span>Criado: {formatDateTime(job.createdAt)}</span>
                    <span>Atualizado: {formatDateTime(job.updatedAt)}</span>
                    {job.acceptedAt !== undefined && (
                      <span>Aceito: {formatDateTime(job.acceptedAt)}</span>
                    )}
                    {job.deliveredAt !== undefined && (
                      <span>Entregue: {formatDateTime(job.deliveredAt)}</span>
                    )}
                    {job.readAt !== undefined && (
                      <span>Lido: {formatDateTime(job.readAt)}</span>
                    )}
                  </div>
                  {job.errorCode !== undefined && (
                    <p className="mt-2 text-[11px] text-status-danger">
                      {job.errorCode}: {job.errorMessage ?? 'Erro não detalhado'}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {job.status === 'UNKNOWN' ? (
                    <>
                      <Button
                        variant="success"
                        size="sm"
                        isLoading={isActionBusy(`${job.messageId}:SENT`)}
                        onClick={() => {
                          void resolve(job.messageId, 'SENT');
                        }}
                      >
                        Marcar aceito
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        isLoading={isActionBusy(`${job.messageId}:FAILED`)}
                        onClick={() => {
                          void resolve(job.messageId, 'FAILED');
                        }}
                      >
                        Marcar FAILED
                      </Button>
                    </>
                  ) : null}
                  {job.status === 'FAILED' || job.status === 'RETRYING' ? (
                    <Button
                      variant="primary"
                      size="sm"
                      isLoading={isActionBusy(`${job.messageId}:requeue`)}
                      onClick={() => {
                        void requeue(job.messageId);
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reenfileirar
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    size="sm"
                    isLoading={isActionBusy(`${job.messageId}:reveal`)}
                    onClick={() => {
                      void reveal(job.messageId);
                    }}
                  >
                    <Eye className="h-3.5 w-3.5" /> Revelar
                  </Button>
                </div>
              </div>

              {revealed[job.messageId] !== undefined ? (
                <pre className="mt-4 whitespace-pre-wrap rounded-[6px] border border-border bg-muted/40 p-3 text-xs text-foreground">
                  {revealed[job.messageId]}
                </pre>
              ) : null}
            </Card>
          ))
        )}
      </div>
    </>
  );
}
