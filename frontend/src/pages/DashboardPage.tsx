import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '@/lib/api/client';
import type { ConnectionResponse, QueueResponse } from '@/lib/api/types';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton, SkeletonStats } from '@/components/ui/skeleton';
import { StatCard } from '@/components/ui/stat-card';
import { Alert } from '@/components/ui/alert';
import { Card, CardHeader } from '@/components/ui/card';
import { buttonStyles } from '@/components/ui/button';
import { WorkerHealthSummaryCard } from '@/components/worker-health/WorkerHealthSummaryCard';
import {
  CheckCircle2,
  KeyRound,
  ListOrdered,
  MessageCircle,
  QrCode,
  TriangleAlert,
} from 'lucide-react';

interface DashboardState {
  readonly connection: ConnectionResponse | null;
  readonly queue: QueueResponse | null;
  readonly dlq: QueueResponse | null;
}

const EMPTY_STATE: DashboardState = { connection: null, queue: null, dlq: null };

const CONNECTION_ACCENT: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = {
  CONNECTED: 'success',
  PAIRED: 'success',
  PAIRING: 'warning',
  UNPAIRED: 'neutral',
  LOGGED_OUT: 'danger',
};

const CONNECTION_LABEL: Record<string, string> = {
  CONNECTED: 'Conectado',
  PAIRED: 'Conectado',
  PAIRING: 'Pareando',
  UNPAIRED: 'Desconectado',
  LOGGED_OUT: 'Sessão encerrada',
};

export function DashboardPage(): ReactNode {
  const [state, setState] = useState<DashboardState>(EMPTY_STATE);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    const load = async (): Promise<void> => {
      try {
        const [connection, queue, dlq] = await Promise.all([
          apiRequest<ConnectionResponse>('/admin/connection'),
          apiRequest<QueueResponse>('/admin/queue'),
          apiRequest<QueueResponse>('/admin/dlq'),
        ]);
        if (isMounted) {
          setState({ connection, queue, dlq });
        }
      } catch (caught) {
        if (isMounted) {
          setError(caught instanceof Error ? caught.message : 'Falha ao carregar o dashboard');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void load();

    return () => {
      isMounted = false;
    };
  }, []);

  const connectionStatus = state.connection?.status ?? '—';
  const accent = CONNECTION_ACCENT[connectionStatus] ?? 'neutral';
  const connectionLabel = CONNECTION_LABEL[connectionStatus] ?? connectionStatus;

  if (isLoading) {
    return (
      <>
        <PageHeader
          title="Visão geral"
          description="Estado atual do conector de WhatsApp do Atlas Hub."
        />
        <div className="page-content space-y-5">
          <SkeletonStats className="grid-cols-2 lg:grid-cols-4" />
          <div className="grid gap-5 lg:grid-cols-3">
            <Card className="p-6">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Skeleton className="h-4 w-4 rounded-[4px]" />
                  <Skeleton className="h-5 w-20" />
                </div>
                <Skeleton className="h-8 w-4/5" />
              </div>
              <Skeleton className="mt-5 h-[30px] w-full" />
            </Card>
            <Card className="p-6">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Skeleton className="h-4 w-4 rounded-[4px]" />
                  <Skeleton className="h-5 w-24" />
                </div>
                <Skeleton className="h-8 w-4/5" />
              </div>
              <div className="mt-5 grid grid-cols-2 gap-2">
                <Skeleton className="h-[30px] w-full" />
                <Skeleton className="h-[30px] w-full" />
                <Skeleton className="col-span-2 h-[30px] w-full" />
              </div>
            </Card>
            <Card className="p-6">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Skeleton className="h-4 w-4 rounded-[4px]" />
                  <Skeleton className="h-5 w-24" />
                </div>
                <Skeleton className="h-8 w-4/5" />
              </div>
              <Skeleton className="mt-5 h-[30px] w-full" />
            </Card>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Visão geral"
        description="Estado atual do conector de WhatsApp do Atlas Hub."
      />

      <div className="page-content space-y-5">
        {error.length > 0 ? <Alert>{error}</Alert> : null}

        <WorkerHealthSummaryCard />

        <div className="kpi-strip grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Conexão"
            value={connectionLabel}
            icon={MessageCircle}
            accent={accent}
            sublabel={state.connection?.phone ?? 'Número não pareado'}
          />
          <StatCard
            label="Fila visível"
            value={state.queue?.counts.visible ?? '—'}
            icon={ListOrdered}
            accent={(state.queue?.counts.visible ?? 0) > 0 ? 'warning' : 'success'}
            sublabel={`${state.queue?.counts.inFlight ?? 0} em voo`}
          />
          <StatCard
            label="DLQ"
            value={state.dlq?.counts.visible ?? '—'}
            icon={TriangleAlert}
            accent={(state.dlq?.counts.visible ?? 0) > 0 ? 'danger' : 'success'}
            sublabel="Falhas definitivas"
          />
          <StatCard
            label="Conector"
            value={state.connection?.status === 'CONNECTED' ? 'Online' : 'Em espera'}
            icon={CheckCircle2}
            accent={state.connection?.status === 'CONNECTED' ? 'success' : 'neutral'}
            sublabel="Worker único"
          />
        </div>

        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="p-6">
            <CardHeader
              title="Conexão"
              icon={QrCode}
              description="Gere um QR Code, acompanhe o pareamento e remova a sessão quando necessário."
            />
            <Link
              to="/connection"
              className={buttonStyles({
                variant: 'outline',
                size: 'sm',
                fullWidth: true,
                className: 'mt-5',
              })}
            >
              Gerenciar conexão
            </Link>
          </Card>

          <Card className="p-6">
            <CardHeader
              title="Operação"
              icon={ListOrdered}
              description="Inspecione a fila, a DLQ e os jobs com falha sem expor o conteúdo das mensagens."
            />
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Link to="/queue" className={buttonStyles({ variant: 'outline', size: 'sm' })}>
                Fila
              </Link>
              <Link to="/dlq" className={buttonStyles({ variant: 'outline', size: 'sm' })}>
                DLQ
              </Link>
              <Link
                to="/jobs"
                className={buttonStyles({
                  variant: 'outline',
                  size: 'sm',
                  className: 'col-span-2',
                })}
              >
                Jobs
              </Link>
            </div>
          </Card>

          <Card className="p-6">
            <CardHeader
              title="Integrações"
              icon={KeyRound}
              description="Crie e revogue API keys para conectar o Atlas Hub ao fluxo de WhatsApp."
            />
            <Link
              to="/api-keys"
              className={buttonStyles({
                variant: 'outline',
                size: 'sm',
                fullWidth: true,
                className: 'mt-5',
              })}
            >
              Gerenciar API keys
            </Link>
          </Card>
        </div>
      </div>
    </>
  );
}
