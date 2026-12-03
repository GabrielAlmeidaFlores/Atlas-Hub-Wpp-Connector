import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Link2,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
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
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Modal } from '@/components/ui/modal';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { useToastStore } from '@/stores/toast';
import { cn, formatDateTime } from '@/lib/utils';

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
const LINK_CACHE_KEY = 'atlas-wpp-connect-links';
const PAIRING_REFRESH_MS = 3_000;
const PAIRING_WAIT_MS = 90_000;
const STATUS_LABEL: Record<string, string> = {
  CONNECTED: 'Conectado',
  PAIRED: 'Conectado',
  PAIRING: 'Pareando',
  UNPAIRED: 'Desconectado',
  LOGGED_OUT: 'Sessão encerrada',
};

function readLinkCache(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(LINK_CACHE_KEY);
    if (raw === null) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

function writeLinkCache(cache: Record<string, string>): void {
  try {
    window.localStorage.setItem(LINK_CACHE_KEY, JSON.stringify(cache));
  } catch {
    return;
  }
}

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
  const [linkCache, setLinkCache] = useState<Record<string, string>>(readLinkCache);
  const [isLinkBusy, setIsLinkBusy] = useState(false);
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);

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
      setError('Nenhum QR foi gerado. Verifique o worker de pareamento e tente novamente.');
      return undefined;
    }
    const timeout = window.setTimeout(() => {
      setPairingTimedOut(true);
      setError('Nenhum QR foi gerado. Verifique o worker de pareamento e tente novamente.');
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
      await refresh();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao iniciar pareamento';
      setError(message);
      addToast({ type: 'error', title: 'Erro ao iniciar pareamento', description: message });
    } finally {
      setIsBusy(false);
    }
  };

  const openQrModal = (): void => {
    setIsQrModalOpen(true);
    const canStart =
      connection?.status !== 'PAIRING' &&
      connection?.status !== 'PAIRED' &&
      connection?.status !== 'CONNECTED';
    if (canStart) {
      void pair();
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
      setIsQrModalOpen(false);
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
      const url = `${API_BASE_URL}${response.linkPath}`;
      const nextCache = { ...linkCache, [response.linkId]: url };
      setLinkCache(nextCache);
      writeLinkCache(nextCache);
      setCreatedLinkUrl(url);
      setIsLinkModalOpen(true);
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

  const copyText = async (value: string, title: string): Promise<void> => {
    const isEmpty = value.length === 0;
    if (isEmpty) {
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      addToast({ type: 'success', title });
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
  const isConnected = status === 'PAIRED' || status === 'CONNECTED';
  const statusLabel = STATUS_LABEL[status] ?? status;
  const isQrLoading =
    isBusy ||
    (isQrModalOpen && !isConnected && qr.length === 0 && !pairingTimedOut) ||
    (status === 'PAIRING' && qr.length === 0 && !pairingTimedOut);
  const pendingLinks = links.filter((link) => link.status === 'PENDING');

  return (
    <>
      <PageHeader
        title="Conexão"
        description="Pareamento, sessão do WhatsApp e links de conexão."
        action={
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
        }
      />

      <div className="page-content space-y-5">
        {error.length > 0 ? (
          <div className="alert alert-error">
            <p className="text-xs font-medium text-status-danger">{error}</p>
          </div>
        ) : null}

        {isLoading ? (
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : (
          <>
            <section className="relative overflow-hidden rounded-[10px] bg-navy p-6 text-white shadow-navy-sm sm:p-8">
              <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-white/5" />
              <div className="pointer-events-none absolute -bottom-24 right-24 h-64 w-64 rounded-full bg-gold/10" />
              <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        'flex h-11 w-11 items-center justify-center rounded-[10px] border',
                        isConnected
                          ? 'border-emerald-300/30 bg-emerald-400/15 text-emerald-200'
                          : 'border-amber-300/30 bg-amber-400/15 text-amber-200',
                      )}
                    >
                      {isConnected ? <Wifi className="h-5 w-5" /> : <WifiOff className="h-5 w-5" />}
                    </span>
                    <div>
                      <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-white/50">
                        Conexão WhatsApp
                      </p>
                      <h2 className="text-xl font-semibold">{statusLabel}</h2>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-x-8 gap-y-3 text-sm text-white/75">
                    <span className="inline-flex items-center gap-2">
                      <Smartphone className="h-4 w-4 text-white/45" />
                      {connection?.phone ?? 'Nenhum número pareado'}
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <Clock className="h-4 w-4 text-white/45" />
                      {connection?.lastConnectedAt === undefined
                        ? 'Sem conexão registrada'
                        : `Última conexão ${formatDateTime(connection.lastConnectedAt)}`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      className="btn btn-sm border-0 bg-white text-navy hover:bg-white/90"
                      onClick={openQrModal}
                    >
                      <QrCode className="h-4 w-4" />{' '}
                      {isConnected ? 'Gerenciar QR' : 'Conectar WhatsApp'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm border border-white/20 bg-white/5 text-white hover:bg-white/10"
                      disabled={isBusy}
                      onClick={() => {
                        void remove();
                      }}
                    >
                      <Trash2 className="h-4 w-4" /> Apagar conexão
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 lg:w-72">
                  <div className="rounded-[8px] border border-white/10 bg-white/5 p-3">
                    <p className="text-[10px] uppercase tracking-wider text-white/40">
                      Links ativos
                    </p>
                    <p className="mt-1 text-2xl font-semibold">{pendingLinks.length}</p>
                  </div>
                  <div className="rounded-[8px] border border-white/10 bg-white/5 p-3">
                    <p className="text-[10px] uppercase tracking-wider text-white/40">Expiração</p>
                    <p className="mt-1 text-2xl font-semibold">{linkHours}h</p>
                  </div>
                </div>
              </div>
            </section>

            <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
              <section className="card space-y-5 p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                      <Link2 className="h-4 w-4 text-navy" /> Links de conexão
                    </h2>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Gere um link de uso único para outra pessoa conectar o WhatsApp.
                    </p>
                  </div>
                  <span
                    className={cn(
                      'badge',
                      isConnected
                        ? 'border-status-success-border bg-status-success-subtle text-status-success'
                        : 'border-border bg-muted text-muted-foreground',
                    )}
                  >
                    {isConnected ? 'Substitui a conexão atual' : 'Nova conexão'}
                  </span>
                </div>

                <div className="rounded-[8px] border border-status-warning-border bg-status-warning-subtle p-3 text-xs text-status-warning">
                  {isConnected
                    ? 'A conexão atual está ativa. Ao usar este link, a pessoa substituirá o WhatsApp conectado.'
                    : 'O link substitui a conexão atual do conector. Envie apenas para uma pessoa de confiança.'}
                </div>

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
                    {isLinkBusy ? (
                      <Spinner size="sm" className="border-white/30 border-t-white" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    {isLinkBusy ? 'Gerando link...' : 'Gerar link'}
                  </button>
                </div>

                {links.length === 0 ? (
                  <EmptyState
                    icon={Link2}
                    title="Nenhum link gerado"
                    description="Gere um link para enviar à pessoa que fará a conexão."
                  />
                ) : (
                  <ul className="space-y-3">
                    {links.map((link) => {
                      const cachedUrl = linkCache[link.linkId];
                      const canCopy = cachedUrl !== undefined && cachedUrl.length > 0;
                      return (
                        <li
                          key={link.linkId}
                          className="animate-in rounded-[8px] border border-border bg-card p-4 transition-colors hover:border-navy/20"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={cn('badge', LINK_STATUS_ACCENT[link.status])}>
                                  {LINK_STATUS_LABEL[link.status]}
                                </span>
                                {link.allowReplace && (
                                  <span className="badge border-navy-200 bg-navy-50 text-navy">
                                    Substituição
                                  </span>
                                )}
                                <span className="truncate font-mono text-[11px] text-muted-foreground">
                                  {link.linkId.slice(0, 12)}…
                                </span>
                              </div>
                              <p className="text-[11px] text-muted-foreground">
                                Expira em {formatDateTime(link.expiresAt)} · criado por{' '}
                                {link.createdByEmail}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              {canCopy ? (
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  onClick={() => {
                                    void copyText(cachedUrl, 'Link copiado');
                                  }}
                                >
                                  <Copy className="h-3.5 w-3.5" /> Copiar
                                </button>
                              ) : (
                                <span className="text-[10px] text-muted-foreground">
                                  Token visível só na criação
                                </span>
                              )}
                              {link.status === 'PENDING' && (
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
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <p className="text-[11px] text-muted-foreground">
                  Links gerados neste navegador podem ser copiados novamente. Em outro dispositivo,
                  apenas o token exibido na criação fica disponível.
                </p>
              </section>

              <div className="space-y-5">
                <section className="card p-6">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <KeyRound className="h-4 w-4 text-navy" /> Como funciona
                  </h2>
                  <ol className="mt-4 space-y-4">
                    {[
                      'Gere o link com a validade desejada.',
                      'Envie para a pessoa de confiança.',
                      'Ela abre, escaneia o QR e conecta o WhatsApp.',
                      'Ao conectar, o link é invalidado automaticamente.',
                    ].map((step, index) => (
                      <li key={step} className="flex gap-3">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy-50 text-[11px] font-semibold text-navy">
                          {index + 1}
                        </span>
                        <p className="text-xs leading-relaxed text-muted-foreground">{step}</p>
                      </li>
                    ))}
                  </ol>
                </section>

                <section className="card p-6">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <ShieldCheck className="h-4 w-4 text-navy" /> Segurança
                  </h2>
                  <ul className="mt-4 space-y-3 text-xs text-muted-foreground">
                    <li className="flex gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-success" />
                      Uso único e expiração configurável.
                    </li>
                    <li className="flex gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-success" />O
                      token não é exibido novamente após a criação.
                    </li>
                    <li className="flex gap-2">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-warning" />
                      Quem tiver o link pode substituir a conexão atual.
                    </li>
                  </ul>
                </section>
              </div>
            </div>
          </>
        )}
      </div>

      <Modal
        open={isQrModalOpen}
        onOpenChange={setIsQrModalOpen}
        title="Conectar WhatsApp"
        description="Escaneie o QR Code no celular que será conectado."
      >
        <div className="space-y-5">
          {isConnected ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-status-success-subtle text-status-success">
                <CheckCircle2 className="h-8 w-8" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">WhatsApp conectado</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {connection?.phone ?? 'Número pareado'}
                </p>
              </div>
            </div>
          ) : isQrLoading ? (
            <div className="flex flex-col items-center gap-4 py-8 text-center">
              <div className="relative flex h-48 w-48 items-center justify-center">
                <span className="absolute inset-0 animate-ping rounded-full bg-navy/5" />
                <span className="absolute inset-4 animate-pulse rounded-full border border-navy/10" />
                <Spinner size="lg" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Gerando QR Code</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Isso leva alguns segundos. A tela atualiza automaticamente.
                </p>
              </div>
            </div>
          ) : qr.length > 0 ? (
            <div className="animate-in flex flex-col items-center gap-3">
              <div
                className="w-full max-w-xs [&>svg]:h-auto [&>svg]:w-full"
                dangerouslySetInnerHTML={{ __html: qr }}
              />
              <p className="text-center text-xs text-muted-foreground">
                WhatsApp → Dispositivos conectados → Conectar dispositivo.
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <AlertTriangle className="h-8 w-8 text-status-warning" />
              <p className="text-sm font-semibold text-foreground">QR não gerado</p>
              <p className="text-xs text-muted-foreground">
                Verifique o worker de pareamento e tente novamente.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setIsQrModalOpen(false)}
            >
              Fechar
            </button>
            {!isConnected && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={isBusy}
                onClick={() => {
                  void pair();
                }}
              >
                {isBusy ? (
                  <Spinner size="sm" className="border-white/30 border-t-white" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {isBusy ? 'Gerando...' : 'Gerar novo QR'}
              </button>
            )}
          </div>
        </div>
      </Modal>

      <Modal
        open={isLinkModalOpen}
        onOpenChange={setIsLinkModalOpen}
        title="Link gerado"
        description="Envie este link para a pessoa que fará a conexão."
      >
        <div className="space-y-4">
          <div className="flex flex-col items-center gap-2 py-2 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-status-success-subtle text-status-success">
              <CheckCircle2 className="h-7 w-7" />
            </span>
            <p className="text-xs text-muted-foreground">
              Link de uso único e com validade limitada.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-[8px] border border-border bg-muted/30 p-3">
            <input
              className="field min-w-0 flex-1 font-mono text-xs"
              readOnly
              value={createdLinkUrl}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                void copyText(createdLinkUrl, 'Link copiado');
              }}
            >
              <Copy className="h-3.5 w-3.5" /> Copiar
            </button>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setIsLinkModalOpen(false)}
            >
              Concluir
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
