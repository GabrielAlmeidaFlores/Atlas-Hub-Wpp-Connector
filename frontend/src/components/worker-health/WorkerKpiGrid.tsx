import { Activity, AlertTriangle, Gauge, RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WorkerHealthMetrics } from '@/lib/api/types';
import { StatCard } from '@/components/ui/stat-card';
import { formatDuration, formatNumber, formatPercent } from '@/components/worker-health/format';

export function WorkerKpiGrid({ metrics }: { readonly metrics: WorkerHealthMetrics }): ReactNode {
  return (
    <div className="kpi-strip grid-cols-2 lg:grid-cols-5">
      <StatCard
        label="Execuções"
        value={metrics.available ? formatNumber(metrics.invocations) : '—'}
        icon={Activity}
        accent="info"
        sublabel="Últimas 5 horas"
      />
      <StatCard
        label="Taxa de sucesso"
        value={metrics.available && metrics.hasTraffic ? formatPercent(metrics.successRate) : '—'}
        icon={Gauge}
        accent={
          metrics.available && metrics.hasTraffic && metrics.successRate >= 99
            ? 'success'
            : 'neutral'
        }
        sublabel={
          metrics.available && !metrics.hasTraffic ? 'Sem tráfego no período' : 'Execuções sem erro'
        }
      />
      <StatCard
        label="Erros"
        value={metrics.available ? formatNumber(metrics.errors) : '—'}
        icon={AlertTriangle}
        accent={metrics.errors > 0 ? 'danger' : 'success'}
        sublabel="Erros de execução"
      />
      <StatCard
        label="Retries"
        value={metrics.available ? formatNumber(metrics.retries) : '—'}
        icon={RotateCcw}
        accent={metrics.retries > 0 ? 'warning' : 'success'}
        sublabel="Jobs em retry"
      />
      <StatCard
        label="Duração"
        value={metrics.available ? formatDuration(metrics.avgDurationMs) : '—'}
        icon={Gauge}
        accent="neutral"
        sublabel={`Máx. ${metrics.available ? formatDuration(metrics.maxDurationMs) : '—'}`}
      />
    </div>
  );
}
