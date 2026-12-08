import { AlertTriangle } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WorkerHealthJob } from '@/lib/api/types';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { WorkerJobsTable } from '@/components/worker-health/WorkerJobsTable';

export interface WorkerFailuresPanelProps {
  readonly jobs: readonly WorkerHealthJob[];
  readonly truncated: boolean;
  readonly onDetails: (job: WorkerHealthJob) => void;
}

export function WorkerFailuresPanel({
  jobs,
  truncated,
  onDetails,
}: WorkerFailuresPanelProps): ReactNode {
  return (
    <Card className="p-6">
      <div className="flex items-start justify-between gap-3">
        <CardHeader
          title="Jobs com falha"
          icon={AlertTriangle}
          description="Jobs FAILED ou UNKNOWN atualizados nas últimas 5 horas."
        />
        {truncated ? <Badge tone="warning">Lista truncada</Badge> : null}
      </div>
      {jobs.length === 0 ? (
        <EmptyState
          icon={AlertTriangle}
          title="Nenhum job com falha"
          description="Não há falhas de processamento no período."
          size="sm"
          variant="plain"
        />
      ) : (
        <div className="mt-4">
          <WorkerJobsTable jobs={jobs} onDetails={onDetails} />
        </div>
      )}
    </Card>
  );
}
