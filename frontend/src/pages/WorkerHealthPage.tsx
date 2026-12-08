import { useState, type ReactNode } from 'react';
import { Activity } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton, SkeletonStats } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { useWorkerHealth } from '@/lib/use-worker-health';
import { WorkerStatusBanner } from '@/components/worker-health/WorkerStatusBanner';
import { WorkerKpiGrid } from '@/components/worker-health/WorkerKpiGrid';
import { WorkerHealthChecks } from '@/components/worker-health/WorkerHealthChecks';
import { WorkerActivityChart } from '@/components/worker-health/WorkerActivityChart';
import { WorkerQueuePanel } from '@/components/worker-health/WorkerQueuePanel';
import { WorkerDlqPanel } from '@/components/worker-health/WorkerDlqPanel';
import { WorkerFailuresPanel } from '@/components/worker-health/WorkerFailuresPanel';
import { WorkerStuckJobsPanel } from '@/components/worker-health/WorkerStuckJobsPanel';
import {
  FailureDetailsModal,
  type FailureDetailsSelection,
} from '@/components/worker-health/FailureDetailsModal';
import type { WorkerHealthDlqItem, WorkerHealthJob } from '@/lib/api/types';

export function WorkerHealthPage(): ReactNode {
  const { data, error, isLoading, isRefreshing, refresh } = useWorkerHealth();
  const [selection, setSelection] = useState<FailureDetailsSelection | null>(null);

  const openJobDetails = (job: WorkerHealthJob): void => {
    setSelection({ job });
  };

  const openDlqDetails = (item: WorkerHealthDlqItem): void => {
    setSelection({ dlq: item });
  };

  if (isLoading) {
    return (
      <>
        <PageHeader
          title="Saúde do worker"
          description="Diagnóstico operacional das últimas 5 horas."
        />
        <div className="page-content space-y-5">
          <Skeleton className="h-28 w-full" />
          <SkeletonStats className="grid-cols-2 lg:grid-cols-5" />
          <Skeleton className="h-64 w-full" />
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Saúde do worker"
        description="Diagnóstico operacional das últimas 5 horas, com falhas, fila e DLQ."
      />
      <div className="page-content space-y-5">
        {error.length > 0 ? <Alert>{error}</Alert> : null}
        {data === null ? (
          <EmptyState
            icon={Activity}
            title="Diagnóstico indisponível"
            description="Não foi possível carregar a saúde do worker."
            action={
              <Button
                variant="outline"
                size="sm"
                isLoading={isRefreshing}
                onClick={() => void refresh()}
              >
                Tentar novamente
              </Button>
            }
          />
        ) : (
          <>
            <WorkerStatusBanner
              data={data}
              isRefreshing={isRefreshing}
              onRefresh={() => void refresh()}
            />
            <WorkerKpiGrid metrics={data.metrics} />
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <WorkerHealthChecks checks={data.checks} />
              <div className="space-y-5">
                <WorkerQueuePanel queue={data.queue} />
                <WorkerDlqPanel
                  outbound={data.dlq.outbound}
                  webhook={data.dlq.webhook}
                  items={data.recentDlq}
                  recentDlqAvailable={data.recentDlqAvailable}
                  onDetails={openDlqDetails}
                />
              </div>
            </div>
            <WorkerActivityChart buckets={data.metrics.buckets} />
            <WorkerFailuresPanel
              jobs={data.failedJobs}
              truncated={data.failedJobsTruncated}
              onDetails={openJobDetails}
            />
            <WorkerStuckJobsPanel
              jobs={data.stuckJobs}
              truncated={data.stuckJobsTruncated}
              onDetails={openJobDetails}
            />
          </>
        )}
      </div>
      <FailureDetailsModal selection={selection} onClose={() => setSelection(null)} />
    </>
  );
}
