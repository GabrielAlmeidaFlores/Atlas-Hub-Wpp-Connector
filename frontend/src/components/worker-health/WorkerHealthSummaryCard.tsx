import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { useWorkerHealth } from '@/lib/use-worker-health';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { buttonStyles } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { WorkerHealthStatus } from '@/lib/api/types';
import { formatNumber, formatPercent } from '@/components/worker-health/format';

const STATUS_TONE: Record<WorkerHealthStatus, BadgeTone> = {
  HEALTHY: 'success',
  DEGRADED: 'warning',
  CRITICAL: 'danger',
};

const STATUS_LABEL: Record<WorkerHealthStatus, string> = {
  HEALTHY: 'Saudável',
  DEGRADED: 'Atenção',
  CRITICAL: 'Crítico',
};

const STATUS_ICON = {
  HEALTHY: CheckCircle2,
  DEGRADED: AlertTriangle,
  CRITICAL: XCircle,
};

export function WorkerHealthSummaryCard(): ReactNode {
  const { data, error, isLoading } = useWorkerHealth();
  if (isLoading) {
    return (
      <Card className="p-6">
        <CardHeader
          title="Saúde do worker"
          icon={Activity}
          description="Carregando diagnóstico..."
        />
        <div className="mt-5 grid grid-cols-3 gap-3">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      </Card>
    );
  }
  if (data === null) {
    return (
      <Card className="p-6">
        <CardHeader
          title="Saúde do worker"
          icon={Activity}
          description={error.length > 0 ? error : 'Diagnóstico indisponível.'}
        />
      </Card>
    );
  }
  const Icon = STATUS_ICON[data.status];
  const problems = data.checks.filter((check) => check.status !== 'PASS').length;
  return (
    <Card className="p-0">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border bg-muted/30 p-6">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-card shadow-sm">
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={STATUS_TONE[data.status]}>{STATUS_LABEL[data.status]}</Badge>
              <span className="text-[11px] text-muted-foreground">
                Últimas {data.window.hours} horas
              </span>
            </div>
            <p className="text-sm font-medium text-foreground">{data.summary}</p>
            <p className="text-[11px] text-muted-foreground">
              {problems === 0
                ? 'Todos os checks passaram.'
                : `${problems} check(s) exigem atenção.`}
            </p>
          </div>
        </div>
        <Link to="/worker" className={buttonStyles({ variant: 'outline', size: 'sm' })}>
          Ver detalhes
        </Link>
      </div>
      <div className="grid grid-cols-3 gap-3 p-6">
        <div className="rounded-[6px] border border-border p-3">
          <p className="text-[11px] text-muted-foreground">Execuções</p>
          <p className="text-lg font-semibold text-foreground">
            {data.metrics.available ? formatNumber(data.metrics.invocations) : '—'}
          </p>
        </div>
        <div className="rounded-[6px] border border-border p-3">
          <p className="text-[11px] text-muted-foreground">Sucesso</p>
          <p className="text-lg font-semibold text-foreground">
            {data.metrics.available && data.metrics.hasTraffic
              ? formatPercent(data.metrics.successRate)
              : '—'}
          </p>
        </div>
        <div className="rounded-[6px] border border-border p-3">
          <p className="text-[11px] text-muted-foreground">Falhas</p>
          <p className="text-lg font-semibold text-foreground">
            {formatNumber(data.metrics.failedJobs)}
          </p>
        </div>
      </div>
    </Card>
  );
}
