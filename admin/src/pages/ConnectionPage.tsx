import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Copy, Link2, Plus, QrCode, RefreshCw, Trash2 } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { API_BASE_URL } from '@/lib/env';
import type {
  ConnectLinkCreateResponse,
  ConnectLinkListResponse,
  ConnectLinkStatus,
  ConnectLinkSummary,
  ConnectionQrResponse,
  ConnectionResponse,
} from '@/lib/api/types';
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

const LINK_STATUS_ACCENT: Record<ConnectLinkStatus, string> = {
  PENDING: 'border-status-warning-border bg-status-warning-subtle text-status-warning',
  USED: 'border-status-success-border bg-status-success-subtle text-status-success',
  EXPIRED: 'border-border bg-muted text-muted-foreground',
  REVOKED: 'border-status-danger-border bg-status-danger-subtle text-status-danger',
};

const LINK_STATUS_LABEL: Record<ConnectLinkStatus, string> = {
  PENDING: 'Pendente',
  USED: 'Utilizado',
  EXPIRED: 'Expirado',
  REVOKED: 'Revogado',
};

const LINK_DEFAULT_HOURS = 24;
const LINK_MIN_HOURS = 1;
const LINK_MAX_HOURS = 168;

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
  const [links, setLinks] = useState<readonly ConnectLinkSummary[]>([]);
  const [linkHours, setLinkHours] = useState(String(LINK_DEFAULT_HOURS));
  const [createdLinkUrl, setCreatedLinkUrl] = useState('');
  const [isLinkBusy, setIsLinkBusy] = useState(false);

  const loadStatus = useCallback(async (): Promise<void> => {
    const response = await apiRequest<ConnectionResponse>('/admin/connection');
    setConnection(response);
  }, []);

  const loadQr = useCallback(async (): Promise<void> => {
    const response = await apiRequest<ConnectionQrResponse>('/admin/connection/qr');
    setQr(response.qr ?? '');
  }, []);

  const loadLinks = useCallback(async (): Promise<void> => {
    const response = await apiRequest<ConnectLinkListResponse>('/admin/connection/links');
    setLinks(response.items);
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    setError('');
    try {
      await loadStatus();
      await loadQr();
      await loadLinks();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Falha ao carregar conexão');
    }
  }, [loadLinks, loadQr, loadStatus]);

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

  const generateLink = async (): Promise<void> => {
    setIsLinkBusy(true);
    setError('');
    try {
      const response = await apiRequest<ConnectLinkCreateResponse>('/admin/connection/links', {
        method: 'POST',
        body: { expiresInHours: Number(linkHours) },
      });
      setCreatedLinkUrl(`${API_BASE_URL}${response.linkPath}`);
      addToast({
        type: 'success',
        title: 'Link gerado',
        description: 'Copie e envie para a pessoa de confiança.',
      });
      await loadLinks();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao gerar link';
      setError(message);
      addToast({ type: 'error', title: 'Erro ao gerar link', description: message });
    } finally {
      setIsLinkBusy(false);
    }
  };

  const copyLink = async (): Promise<void> => {
    const isUrlEmpty = createdLinkUrl.length === 0;
    if (isUrlEmpty) {
      return;
    }
    try {
      await navigator.clipboard.writeText(createdLinkUrl);
      addToast({ type: 'success', title: 'Link copiado' });
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao copiar link';
      addToast({ type: 'error', title: 'Erro ao copiar', description: message });
    }
  };

  const revokeLink = async (linkId: string): Promise<void> => {
    const confirmed = await confirm({
      title: 'Revogar link',
      description: 'O link deixará de funcionar imediatamente.',
      confirmLabel: 'Revogar',
    });
    if (!confirmed) {
      return;
    }
    setIsLinkBusy(true);
    setError('');
    try {
      await apiRequest(`/admin/connection/links/${linkId}`, { method: 'DELETE' });
      addToast({ type: 'success', title: 'Link revogado' });
      const hasCreatedLink = createdLinkUrl.includes(linkId);
      if (hasCreatedLink) {
        setCreatedLinkUrl('');
      }
      await loadLinks();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao revogar link';
      setError(message);
      addToast({ type: 'error', title: 'Erro ao revogar link', description: message });
    } finally {
      setIsLinkBusy(false);
    }
  };

  const status = connection?.status ?? 'UNPAIRED';
  const statusClass = STATUS_ACCENT[status] ?? STATUS_ACCENT.UNPAIRED;
  const isConnected = status === 'PAIRED' || status === 'CONNECTED';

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

            <section className="card space-y-4 p-6">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Link2 className="h-4 w-4" /> Links de conexão
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Gere um link de uso único para outra pessoa conectar o WhatsApp. O link expira e é
                  invalidado automaticamente ao conectar.
                </p>
              </div>

              <div className="rounded-[6px] border border-status-warning-border bg-status-warning-subtle p-3 text-xs text-status-warning">
                O link substitui a conexão atual do conector. Envie apenas para uma pessoa de
                confiança.
              </div>

              {isConnected ? (
                <p className="text-xs text-muted-foreground">
                  Apague a conexão atual para gerar um novo link de conexão.
                </p>
              ) : (
                <div className="flex flex-wrap items-end gap-3">
                  <label className="form-group w-40">
                    <span className="form-label">Validade (horas)</span>
                    <input
                      className="field"
                      type="number"
                      min={LINK_MIN_HOURS}
                      max={LINK_MAX_HOURS}
                      value={linkHours}
                      onChange={(event) => setLinkHours(event.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={isLinkBusy}
                    onClick={() => {
                      void generateLink();
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" /> Gerar link
                  </button>
                </div>
              )}

              {createdLinkUrl.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 rounded-[6px] border border-border bg-muted/30 p-3">
                  <input className="field min-w-0 flex-1" readOnly value={createdLinkUrl} />
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      void copyLink();
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" /> Copiar
                  </button>
                </div>
              ) : null}

              {links.length === 0 ? (
                <EmptyState
                  icon={Link2}
                  title="Nenhum link gerado"
                  description="Gere um link para enviar à pessoa que fará a conexão."
                />
              ) : (
                <ul className="space-y-2">
                  {links.map((link) => (
                    <li
                      key={link.linkId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-border p-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className={cn('badge', LINK_STATUS_ACCENT[link.status])}>
                            {LINK_STATUS_LABEL[link.status]}
                          </span>
                          <span className="truncate text-xs text-muted-foreground">
                            {link.linkId.slice(0, 12)}…
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Expira em {formatDateTime(link.expiresAt)} · criado por{' '}
                          {link.createdByEmail}
                        </p>
                      </div>
                      {link.status === 'PENDING' ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm text-status-danger"
                          disabled={isLinkBusy}
                          onClick={() => {
                            void revokeLink(link.linkId);
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Revogar
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </>
  );
}
