import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Plus, QrCode, RefreshCw, Trash2 } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import type { ConnectionQrResponse, ConnectionResponse } from '@/lib/api/types';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton, SkeletonStats } from '@/components/ui/skeleton';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { useToastStore } from '@/stores/toast';
import { cn, formatDateTime } from '@/lib/utils';

const STATUS_ACCENT = {
  CONNECTED: 'border-status-success-border bg-status-success-subtle text-status-success',
  PAIRED: 'border-status-success-border bg-status-success-subtle text-status-success',
  PAIRING: 'border-status-warning-border bg-status-warning-subtle text-status-warning',
  UNPAIRED: 'border-border bg-muted text-muted-foreground',
  LOGGED_OUT: 'border-status-danger-border bg-status-danger-subtle text-status-danger',
} as const;

const PAIRING_REFRESH_MS = 3_000;
const PAIRING_WAIT_MS = 90_000;

export function ConnectionPage(): ReactNode {
  const confirm = useConfirm();
  const addToast = useToastStore((state) => state.addToast);
  const [connection, setConnection] = useState<ConnectionResponse | null>(null);
  const [qr, setQr] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [pairingTimedOut, setPairingTimedOut] = useState(false);
  const [pairingAttempt, setPairingAttempt] = useState(0);
  const [pairingStartedAt, setPairingStartedAt] = useState<number | null>(null);

  const loadStatus = useCallback(async (): Promise<void> => {
    const response = await apiRequest<ConnectionResponse>('/admin/connection');
    setConnection(response);
  }, []);

  const loadQr = useCallback(async (): Promise<void> => {
    const response = await apiRequest<ConnectionQrResponse>('/admin/connection/qr');
    setQr(response.qr ?? '');
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    setError('');
    try {
      await loadStatus();
      await loadQr();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Falha ao carregar conexão');
    }
  }, [loadQr, loadStatus]);

  useEffect(() => {
    void refresh().finally(() => {
      setIsLoading(false);
    });
  }, [refresh]);

  useEffect(() => {
    const isPairing = connection?.status === 'PAIRING';
    if (isPairing) {
      setPairingStartedAt(Date.now());
      setPairingTimedOut(false);
      return;
    }
    setPairingStartedAt(null);
    setPairingTimedOut(false);
  }, [connection?.status, pairingAttempt]);

  useEffect(() => {
    const hasQr = qr.length > 0;
    if (!hasQr) {
      return;
    }
    setPairingStartedAt(Date.now());
    setPairingTimedOut(false);
  }, [qr]);

  useEffect(() => {
    const isPairing = connection?.status === 'PAIRING';
    const hasStart = pairingStartedAt !== null;
    const shouldWait = isPairing && hasStart;
    if (!shouldWait) {
      return undefined;
    }
    const startedAt = pairingStartedAt ?? Date.now();
    const elapsed = Date.now() - startedAt;
    const remaining = PAIRING_WAIT_MS - elapsed;
    const isExpired = remaining <= 0;
    if (isExpired) {
      setPairingTimedOut(true);
      setError(
        'Nenhum QR foi gerado. Verifique se o worker de pareamento está ativo e tente novamente.',
      );
      return undefined;
    }
    const timeout = window.setTimeout(() => {
      setPairingTimedOut(true);
      setError(
        'Nenhum QR foi gerado. Verifique se o worker de pareamento está ativo e tente novamente.',
      );
    }, remaining);
    return () => {
      window.clearTimeout(timeout);
    };
  }, [connection?.status, pairingStartedAt]);

  useEffect(() => {
    const isPairing = connection?.status === 'PAIRING';
    const shouldPoll = isPairing && !pairingTimedOut;
    if (!shouldPoll) {
      return undefined;
    }
    let isActive = true;
    let timer = 0;
    const tick = async (): Promise<void> => {
      await refresh();
      if (!isActive) {
        return;
      }
      timer = window.setTimeout(() => {
        void tick();
      }, PAIRING_REFRESH_MS);
    };
    timer = window.setTimeout(() => {
      void tick();
    }, PAIRING_REFRESH_MS);
    return () => {
      isActive = false;
      window.clearTimeout(timer);
    };
  }, [connection?.status, pairingTimedOut, pairingAttempt, refresh]);

  const pair = async (): Promise<void> => {
    setIsBusy(true);
    setError('');
    setPairingTimedOut(false);
    setPairingAttempt((current) => current + 1);
    try {
      await apiRequest('/admin/connection/pair', { method: 'POST' });
      addToast({
        type: 'success',
        title: 'Pareamento iniciado',
        description: 'Aguarde o QR Code aparecer.',
      });
      await refresh();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao iniciar pareamento';
      setError(message);
      addToast({ type: 'error', title: 'Erro ao iniciar pareamento', description: message });
    } finally {
      setIsBusy(false);
    }
  };

  const remove = async (): Promise<void> => {
    const confirmed = await confirm({
      title: 'Apagar conexão',
      description: 'A sessão atual do WhatsApp será removida. Será necessário parear novamente.',
      confirmLabel: 'Apagar conexão',
    });
    if (!confirmed) {
      return;
    }
    setIsBusy(true);
    setError('');
    setPairingTimedOut(false);
    try {
      await apiRequest('/admin/connection', { method: 'DELETE' });
      setQr('');
      addToast({ type: 'success', title: 'Conexão removida' });
      await refresh();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao apagar conexão';
      setError(message);
      addToast({ type: 'error', title: 'Erro ao apagar conexão', description: message });
    } finally {
      setIsBusy(false);
    }
  };

  const status = connection?.status ?? 'UNPAIRED';
  const statusClass = STATUS_ACCENT[status] ?? STATUS_ACCENT.UNPAIRED;

  return (
    <>
      <PageHeader
        title="Conexão"
        description="Pareamento e sessão do WhatsApp."
        action={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                void refresh();
              }}
              className="btn btn-outline btn-sm"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Atualizar
            </button>
            <button
              type="button"
              disabled={isLoading || isBusy}
              onClick={() => {
                void pair();
              }}
              className="btn btn-primary btn-sm"
            >
              <Plus className="h-3.5 w-3.5" /> Gerar novo QR
            </button>
            <button
              type="button"
              disabled={isLoading || isBusy}
              onClick={() => {
                void remove();
              }}
              className="btn btn-danger btn-sm"
            >
              <Trash2 className="h-3.5 w-3.5" /> Apagar conexão
            </button>
          </div>
        }
      />

      <div className="page-content space-y-5">
        {error.length > 0 ? (
          <div className="alert alert-error">
            <p className="text-xs font-medium text-status-danger">{error}</p>
          </div>
        ) : null}

        {isLoading ? (
          <>
            <SkeletonStats count={3} className="md:grid-cols-3" />
            <section className="card space-y-4 p-6">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-64 max-w-full" />
              <Skeleton className="mx-auto h-52 w-52 max-w-full" />
            </section>
          </>
        ) : (
          <>
            <div className="grid gap-5 md:grid-cols-3">
              <StatCard label="Status" value={status} accent="navy" sublabel="Estado da sessão" />
              <StatCard
                label="Telefone"
                value={connection?.phone ?? '—'}
                accent="neutral"
                sublabel="Número pareado"
              />
              <StatCard
                label="Última conexão"
                value={
                  connection?.lastConnectedAt === undefined
                    ? '—'
                    : formatDateTime(connection.lastConnectedAt)
                }
                accent="neutral"
                sublabel="Horário do último open"
              />
            </div>

            <section className="card p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">QR Code</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Escaneie no WhatsApp enquanto o pareamento estiver ativo.
                  </p>
                </div>
                <span className={cn('badge', statusClass)}>{status}</span>
              </div>

              {!pairingTimedOut && qr.length > 0 ? (
                <div
                  className="mx-auto max-w-xs [&>svg]:h-auto [&>svg]:w-full"
                  dangerouslySetInnerHTML={{ __html: qr }}
                />
              ) : (
                <EmptyState
                  icon={QrCode}
                  title={
                    pairingTimedOut
                      ? 'QR não gerado'
                      : status === 'PAIRING'
                        ? 'Gerando QR Code'
                        : 'Nenhum QR disponível'
                  }
                  description={
                    pairingTimedOut
                      ? 'Verifique se o worker de pareamento está ativo e clique em Gerar novo QR.'
                      : status === 'PAIRING'
                        ? 'A tela atualiza automaticamente enquanto o pareamento estiver ativo.'
                        : 'Gere um novo QR enquanto o pareamento estiver ativo.'
                  }
                />
              )}
            </section>
          </>
        )}
      </div>
    </>
  );
}
