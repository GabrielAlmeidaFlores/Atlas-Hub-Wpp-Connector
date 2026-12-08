import { AlertTriangle, CheckCircle2, HelpCircle, RefreshCw, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WorkerHealthResponse, WorkerHealthStatus } from '@/lib/api/types';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatDateTime } from '@/lib/utils';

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

const STATUS_ICON: Record<WorkerHealthStatus, typeof CheckCircle2> = {
  HEALTHY: CheckCircle2,
  DEGRADED: AlertTriangle,
  CRITICAL: XCircle,
};

export interface WorkerStatusBannerProps {
  readonly data: WorkerHealthResponse;
  readonly isRefreshing: boolean;
  readonly onRefresh: () => void;
}

export function WorkerStatusBanner({
  data,
  isRefreshing,
  onRefresh,
}: WorkerStatusBannerProps): ReactNode {
  const Icon = STATUS_ICON[data.status] ?? HelpCircle;
  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border bg-muted/30 p-6">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-card text-foreground shadow-sm">
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={STATUS_TONE[data.status]}>{STATUS_LABEL[data.status]}</Badge>
              {data.stale ? <Badge tone="warning">Dados em cache</Badge> : null}
            </div>
            <p className="text-sm font-medium text-foreground">{data.summary}</p>
            <p className="text-[11px] text-muted-foreground">
              Últimas {data.window.hours} horas · atualizado em {formatDateTime(data.generatedAt)}
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" isLoading={isRefreshing} onClick={onRefresh}>
          <RefreshCw className="h-3.5 w-3.5" /> Atualizar
        </Button>
      </div>
    </Card>
  );
}
