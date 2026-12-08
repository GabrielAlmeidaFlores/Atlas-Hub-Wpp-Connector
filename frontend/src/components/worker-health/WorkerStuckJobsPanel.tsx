import { Clock3 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WorkerHealthJob } from '@/lib/api/types';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { WorkerJobsTable } from '@/components/worker-health/WorkerJobsTable';

export interface WorkerStuckJobsPanelProps {
  readonly jobs: readonly WorkerHealthJob[];
  readonly truncated: boolean;
  readonly onDetails: (job: WorkerHealthJob) => void;
}

export function WorkerStuckJobsPanel({
  jobs,
  truncated,
  onDetails,
}: WorkerStuckJobsPanelProps): ReactNode {
  return (
    <Card className="p-6">
      <div className="flex items-start justify-between gap-3">
        <CardHeader
          title="Jobs presos"
          icon={Clock3}
          description="Jobs em SENDING ou PROCESSING acima do limite de tempo."
        />
        {truncated ? <Badge tone="warning">Lista truncada</Badge> : null}
      </div>
      {jobs.length === 0 ? (
        <EmptyState
          icon={Clock3}
          title="Nenhum job preso"
          description="Não há processamento travado no período."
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
