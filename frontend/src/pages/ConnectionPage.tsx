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
import { Alert } from '@/components/ui/alert';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { useBusyKeys } from '@/lib/use-busy-keys';
import { useToastStore } from '@/stores/toast';
import { cn, formatDateTime } from '@/lib/utils';

const LINK_STATUS_TONE: Record<ConnectLinkStatus, BadgeTone> = {
  PENDING: 'warning',
  USED: 'success',
  EXPIRED: 'neutral',
  REVOKED: 'danger',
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
const CREATED_LINK_COPY_KEY = 'created-link';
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
  const [pairingError, setPairingError] = useState('');
  const [pairingAttempt, setPairingAttempt] = useState(0);
  const [pairingStartedAt, setPairingStartedAt] = useState<number | null>(null);
  const [links, setLinks] = useState<readonly ConnectLinkSummary[]>([]);
  const [linkHours, setLinkHours] = useState(String(LINK_DEFAULT_HOURS));
  const [createdLinkUrl, setCreatedLinkUrl] = useState('');
  const [linkCache, setLinkCache] = useState<Record<string, string>>(readLinkCache);
  const [isLinkBusy, setIsLinkBusy] = useState(false);
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const {
    isBusy: isCopyBusy,
    start: startCopy,
    finish: finishCopy,
  } = useBusyKeys();
  const {
    isBusy: isRevokeBusy,
    start: startRevoke,
    finish: finishRevoke,
  } = useBusyKeys();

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

  const refreshPage = async (): Promise<void> => {
    setIsRefreshing(true);
    try {
      await refresh();
    } finally {
      setIsRefreshing(false);
    }
  };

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
    setPairingError('');
    setPairingTimedOut(false);
    setPairingAttempt((current) => current + 1);
    try {
      await apiRequest('/admin/connection/pair', { method: 'POST' });
      await refresh();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao iniciar pareamento';
      setError(message);
      setPairingError(message);
      addToast({ type: 'error', title: 'Erro ao iniciar pareamento', description: message });
    } finally {
      setIsBusy(false);
    }
  };

  const openQrModal = (): void => {
    setIsQrModalOpen(true);
    setPairingError('');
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
    const confirmed = await confirm({
      title: 'Gerar link de conexão',
      description: `Gerar um link válido por ${linkHours} hora(s)? Qualquer pessoa com o link poderá conectar um WhatsApp à sua conta até ele expirar.`,
      confirmLabel: 'Gerar link',
      destructive: false,
    });
    if (!confirmed) {
      return;
    }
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

  const copyText = async (value: string, title: string, busyKey?: string): Promise<void> => {
    const isEmpty = value.length === 0;
    if (isEmpty) {
      return;
    }
    const hasBusyKey = busyKey !== undefined;
    if (hasBusyKey) {
      startCopy(busyKey);
    }
    try {
      await navigator.clipboard.writeText(value);
      addToast({ type: 'success', title });
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Falha ao copiar link';
      addToast({ type: 'error', title: 'Erro ao copiar', description: message });
    } finally {
      if (hasBusyKey) {
        finishCopy(busyKey);
      }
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
    startRevoke(linkId);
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
      finishRevoke(linkId);
    }
  };

  const status = connection?.status ?? 'UNPAIRED';
  const isConnected = status === 'PAIRED' || status === 'CONNECTED';
  const statusLabel = STATUS_LABEL[status] ?? status;
  const isQrLoading =
    pairingError.length === 0 &&
    (isBusy ||
      (isQrModalOpen && !isConnected && qr.length === 0 && !pairingTimedOut) ||
      (status === 'PAIRING' && qr.length === 0 && !pairingTimedOut));

  return (
    <>
      <PageHeader
        title="Conexão"
        description="Pareamento, sessão do WhatsApp e links de conexão."
        action={
          <Button
            variant="outline"
            size="sm"
            isLoading={isRefreshing}
            disabled={isLoading}
            onClick={() => {
              void refreshPage();
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" /> Atualizar
          </Button>
        }
      />

      <div className="page-content space-y-5">
        {error.length > 0 ? <Alert>{error}</Alert> : null}

        {isLoading ? (
          <div className="space-y-5">
            <Skeleton className="h-36 w-full rounded-[10px]" />
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
              <Card className="space-y-5 p-6">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-4 w-4 rounded-[4px]" />
                    <Skeleton className="h-5 w-32" />
                  </div>
                  <Skeleton className="h-4 w-3/4" />
                </div>
                <Skeleton className="h-[50px] w-full" />
                <div className="flex flex-wrap items-end gap-3">
                  <Skeleton className="h-11 w-40" />
                  <Skeleton className="h-11 w-32" />
                </div>
                <div className="space-y-3">
                  <Skeleton className="h-[105px] w-full" />
                  <Skeleton className="h-[105px] w-full" />
                </div>
                <Skeleton className="h-8 w-2/3" />
              </Card>
              <div className="space-y-5">
                <Card className="p-6">
                  <Skeleton className="h-4 w-32" />
                  <div className="mt-4 space-y-4">
                    {[0, 1, 2, 3].map((item) => (
                      <Skeleton key={item} className="h-4 w-full" />
                    ))}
                  </div>
                </Card>
                <Card className="p-6">
                  <Skeleton className="h-4 w-28" />
                  <div className="mt-4 space-y-3">
                    {[0, 1, 2].map((item) => (
                      <Skeleton key={item} className="h-4 w-full" />
                    ))}
                  </div>
                </Card>
              </div>
            </div>
          </div>
        ) : (
          <>
            <section className="relative overflow-hidden rounded-[10px] bg-navy p-6 text-white shadow-navy-sm sm:p-8">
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
                </div>
                <div className="flex flex-wrap gap-2 lg:ml-auto lg:justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="border-0 bg-white text-navy hover:bg-white/90"
                    onClick={openQrModal}
                  >
                    <QrCode className="h-4 w-4" />{' '}
                    {isConnected ? 'Gerenciar QR' : 'Conectar WhatsApp'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="border border-white/20 bg-white/5 text-white hover:bg-white/10"
                    isLoading={isBusy}
                    disabled={isBusy}
                    onClick={() => {
                      void remove();
                    }}
                  >
                    <Trash2 className="h-4 w-4" /> Apagar conexão
                  </Button>
                </div>
              </div>
            </section>

            <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
              <Card className="space-y-5 p-6">
                <CardHeader
                  title="Links de conexão"
                  icon={Link2}
                  description="Gere um link de uso único para outra pessoa conectar o WhatsApp."
                  action={
                    <Badge tone={isConnected ? 'success' : 'neutral'}>
                      {isConnected ? 'Substitui a conexão atual' : 'Nova conexão'}
                    </Badge>
                  }
                />

                <Alert tone="warning">
                  {isConnected
                    ? 'A conexão atual está ativa. Ao usar este link, a pessoa substituirá o WhatsApp conectado.'
                    : 'O link substitui a conexão atual do conector. Envie apenas para uma pessoa de confiança.'}
                </Alert>

                <div className="flex flex-wrap items-end gap-3">
                  <Field label="Validade (horas)" htmlFor="link-hours" className="w-40">
                    <Input
                      id="link-hours"
                      type="number"
                      min={LINK_MIN_HOURS}
                      max={LINK_MAX_HOURS}
                      value={linkHours}
                      onChange={(event) => setLinkHours(event.target.value)}
                    />
                  </Field>
                  <Button
                    variant="primary"
                    className="h-11 shrink-0"
                    isLoading={isLinkBusy}
                    onClick={() => void generateLink()}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {isLinkBusy ? 'Gerando link...' : 'Gerar link'}
                  </Button>
                </div>

                {links.length === 0 ? (
                  <EmptyState
                    icon={Link2}
                    title="Nenhum link gerado"
                    description="Gere um link para enviar à pessoa que fará a conexão."
                    size="sm"
                    variant="plain"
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
                                <Badge tone={LINK_STATUS_TONE[link.status]}>
                                  {LINK_STATUS_LABEL[link.status]}
                                </Badge>
                                {link.allowReplace && <Badge tone="navy">Substituição</Badge>}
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
                                <Button
                                  variant="outline"
                                  size="sm"
                                  isLoading={isCopyBusy(link.linkId)}
                                  onClick={() => {
                                    void copyText(cachedUrl, 'Link copiado', link.linkId);
                                  }}
                                >
                                  <Copy className="h-3.5 w-3.5" /> Copiar
                                </Button>
                              ) : (
                                <span className="text-[10px] text-muted-foreground">
                                  Token visível só na criação
                                </span>
                              )}
                              {link.status === 'PENDING' && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-status-danger"
                                  isLoading={isRevokeBusy(link.linkId)}
                                  onClick={() => {
                                    void revokeLink(link.linkId);
                                  }}
                                >
                                  <Trash2 className="h-3.5 w-3.5" /> Revogar
                                </Button>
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
              </Card>

              <div className="space-y-5">
                <Card className="p-6">
                  <CardHeader title="Como funciona" icon={KeyRound} />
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
                </Card>

                <Card className="p-6">
                  <CardHeader title="Segurança" icon={ShieldCheck} />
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
                </Card>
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
          ) : pairingError.length > 0 ? (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <AlertTriangle className="h-8 w-8 text-status-warning" />
              <p className="text-sm font-semibold text-foreground">
                Não foi possível iniciar o pareamento
              </p>
              <p className="text-xs text-muted-foreground">{pairingError}</p>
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
            <Button variant="secondary" size="sm" onClick={() => setIsQrModalOpen(false)}>
              Fechar
            </Button>
            {!isConnected && (
              <Button variant="primary" size="sm" isLoading={isBusy} onClick={() => void pair()}>
                {!isBusy && <RefreshCw className="h-3.5 w-3.5" />}
                {isBusy ? 'Gerando...' : 'Gerar novo QR'}
              </Button>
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
            <Input className="min-w-0 flex-1 font-mono text-xs" readOnly value={createdLinkUrl} />
            <Button
              variant="primary"
              size="sm"
              isLoading={isCopyBusy(CREATED_LINK_COPY_KEY)}
              onClick={() => {
                void copyText(createdLinkUrl, 'Link copiado', CREATED_LINK_COPY_KEY);
              }}
            >
              <Copy className="h-3.5 w-3.5" /> Copiar
            </Button>
          </div>
          <div className="flex justify-end">
            <Button variant="secondary" size="sm" onClick={() => setIsLinkModalOpen(false)}>
              Concluir
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
