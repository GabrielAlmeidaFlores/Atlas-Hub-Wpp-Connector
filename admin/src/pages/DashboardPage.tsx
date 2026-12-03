import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '@/lib/api/client';
import type { ConnectionResponse, QueueResponse } from '@/lib/api/types';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton, SkeletonStats } from '@/components/ui/skeleton';
import { StatCard } from '@/components/ui/stat-card';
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
            {[0, 1, 2].map((item) => (
              <section key={item} className="card space-y-3 p-6">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-4/5" />
                <Skeleton className="mt-3 h-9 w-full" />
              </section>
            ))}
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
        {error.length > 0 ? (
          <div className="alert alert-error">
            <p className="text-xs font-medium text-status-danger">{error}</p>
          </div>
        ) : null}

        <div className="kpi-strip grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Conexão"
            value={connectionStatus}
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
            value={state.connection?.status === 'CONNECTED' ? 'Online' : 'Standby'}
            icon={CheckCircle2}
            accent={state.connection?.status === 'CONNECTED' ? 'success' : 'neutral'}
            sublabel="Worker único"
          />
        </div>

        <div className="grid gap-5 lg:grid-cols-3">
          <section className="card p-6">
            <div className="mb-4 flex items-center gap-2">
              <QrCode className="h-4 w-4 text-navy" />
              <h2 className="text-sm font-semibold text-foreground">Conexão</h2>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Gere um QR Code, acompanhe o pareamento e remova a sessão quando necessário.
            </p>
            <Link to="/connection" className="btn btn-outline btn-sm mt-5 w-full">
              Gerenciar conexão
            </Link>
          </section>

          <section className="card p-6">
            <div className="mb-4 flex items-center gap-2">
              <ListOrdered className="h-4 w-4 text-navy" />
              <h2 className="text-sm font-semibold text-foreground">Operação</h2>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Inspecione a fila, a DLQ e os jobs com falha sem expor o conteúdo das mensagens.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Link to="/queue" className="btn btn-outline btn-sm">
                Fila
              </Link>
              <Link to="/dlq" className="btn btn-outline btn-sm">
                DLQ
              </Link>
              <Link to="/jobs" className="btn btn-outline btn-sm col-span-2">
                Jobs
              </Link>
            </div>
          </section>

          <section className="card p-6">
            <div className="mb-4 flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-navy" />
              <h2 className="text-sm font-semibold text-foreground">Integrações</h2>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Crie e revogue API keys para conectar o Atlas Hub ao fluxo de WhatsApp.
            </p>
            <Link to="/api-keys" className="btn btn-outline btn-sm mt-5 w-full">
              Gerenciar API keys
            </Link>
          </section>
        </div>
      </div>
    </>
  );
}
