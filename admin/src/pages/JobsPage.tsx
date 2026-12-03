import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ClipboardList, Eye, RefreshCw, RotateCcw } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import type { JobView, JobsResponse, MessageStatus } from '@/lib/api/types';
import { PageHeader } from '@/components/ui/page-header';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useToastStore } from '@/stores/toast';
import { cn, formatDateTime } from '@/lib/utils';

const STATUS_OPTIONS = [
  { value: 'UNKNOWN', label: 'UNKNOWN' },
  { value: 'QUEUED', label: 'QUEUED' },
  { value: 'PROCESSING', label: 'PROCESSING' },
  { value: 'SENDING', label: 'SENDING' },
  { value: 'SENT', label: 'SENT' },
  { value: 'RETRYING', label: 'RETRYING' },
  { value: 'FAILED', label: 'FAILED' },
];

const STATUS_CLASS = {
  SENT: 'border-status-success-border bg-status-success-subtle text-status-success',
  FAILED: 'border-status-danger-border bg-status-danger-subtle text-status-danger',
  RETRYING: 'border-status-warning-border bg-status-warning-subtle text-status-warning',
  UNKNOWN: 'border-status-info-border bg-status-info-subtle text-status-info',
  QUEUED: 'border-border bg-muted text-muted-foreground',
  PROCESSING: 'border-status-info-border bg-status-info-subtle text-status-info',
  SENDING: 'border-status-info-border bg-status-info-subtle text-status-info',
} as const;

export function JobsPage(): ReactNode {
  const addToast = useToastStore((state) => state.addToast);
  const [status, setStatus] = useState<MessageStatus>('UNKNOWN');
  const [jobs, setJobs] = useState<readonly JobView[]>([]);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);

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

  const resolve = async (messageId: string, resolution: 'SENT' | 'FAILED'): Promise<void> => {
    try {
      await apiRequest(`/admin/jobs/${messageId}/resolve`, {
        method: 'POST',
        body: { resolution },
      });
      addToast({ type: 'success', title: `Job marcado como ${resolution}` });
      await load();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao resolver job';
      setError(message);
      addToast({ type: 'error', title: 'Erro ao resolver job', description: message });
    }
  };

  const requeue = async (messageId: string): Promise<void> => {
    try {
      await apiRequest(`/admin/jobs/${messageId}/requeue`, { method: 'POST' });
      addToast({ type: 'success', title: 'Job reenfileirado' });
      await load();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao reenfileirar job';
      setError(message);
      addToast({ type: 'error', title: 'Erro ao reenfileirar job', description: message });
    }
  };

  const reveal = async (messageId: string): Promise<void> => {
    try {
      const response = await apiRequest<{ text: string }>(`/admin/jobs/${messageId}/reveal`, {
        method: 'POST',
      });
      setRevealed((current) => ({ ...current, [messageId]: response.text }));
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao revelar texto';
      setError(message);
      addToast({ type: 'error', title: 'Erro ao revelar texto', description: message });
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
                setStatus(value as MessageStatus);
              }}
              options={STATUS_OPTIONS}
              ariaLabel="Filtrar por status"
              className="h-9 w-[150px] py-1 text-xs"
            />
            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                void load();
              }}
              className="btn btn-outline btn-sm"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Atualizar
            </button>
          </div>
        }
      />

      <div className="page-content space-y-4">
        {error.length > 0 ? (
          <div className="alert alert-error">
            <p className="text-xs font-medium text-status-danger">{error}</p>
          </div>
        ) : null}

        {isLoading ? (
          <div className="space-y-4">
            {[0, 1, 2].map((item) => (
              <article key={item} className="card space-y-3 p-5">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-4 w-56 max-w-full" />
                <Skeleton className="h-3 w-72 max-w-full" />
              </article>
            ))}
          </div>
        ) : jobs.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="Nenhum job encontrado"
            description="Não há jobs com o status selecionado."
          />
        ) : (
          jobs.map((job) => (
            <article key={job.messageId} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cn('badge', STATUS_CLASS[job.status] ?? STATUS_CLASS.QUEUED)}>
                      {job.status}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {job.messageId}
                    </span>
                  </div>
                  <p className="mt-3 text-sm text-foreground">
                    {job.textPreview}
                    {job.textLength > job.textPreview.length ? '...' : ''}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-muted-foreground">
                    <span>Tentativas: {job.attempts}</span>
                    <span>Criado: {formatDateTime(job.createdAt)}</span>
                    <span>Atualizado: {formatDateTime(job.updatedAt)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {job.status === 'UNKNOWN' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          void resolve(job.messageId, 'SENT');
                        }}
                        className="btn btn-sm bg-status-success text-white hover:opacity-90"
                      >
                        Marcar SENT
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void resolve(job.messageId, 'FAILED');
                        }}
                        className="btn btn-danger btn-sm"
                      >
                        Marcar FAILED
                      </button>
                    </>
                  ) : null}
                  {job.status === 'FAILED' || job.status === 'RETRYING' ? (
                    <button
                      type="button"
                      onClick={() => {
                        void requeue(job.messageId);
                      }}
                      className="btn btn-primary btn-sm"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reenfileirar
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      void reveal(job.messageId);
                    }}
                    className="btn btn-outline btn-sm"
                  >
                    <Eye className="h-3.5 w-3.5" /> Revelar
                  </button>
                </div>
              </div>

              {revealed[job.messageId] !== undefined ? (
                <pre className="mt-4 whitespace-pre-wrap rounded-[6px] border border-border bg-muted/40 p-3 text-xs text-foreground">
                  {revealed[job.messageId]}
                </pre>
              ) : null}
            </article>
          ))
        )}
      </div>
    </>
  );
}
