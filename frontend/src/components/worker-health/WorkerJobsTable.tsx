import type { ReactNode } from 'react';
import type { WorkerHealthJob } from '@/lib/api/types';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { formatDateTime } from '@/lib/utils';

const STATUS_TONE: Record<string, BadgeTone> = {
  FAILED: 'danger',
  UNKNOWN: 'warning',
  RETRYING: 'warning',
  SENDING: 'info',
  PROCESSING: 'info',
  QUEUED: 'neutral',
  SENT: 'success',
};

const COLUMNS = [
  { label: 'Job' },
  { label: 'Status' },
  { label: 'Tentativas', align: 'center' as const },
  { label: 'Destino' },
  { label: 'Atualizado em' },
  { label: 'Ação', align: 'right' as const },
];

export interface WorkerJobsTableProps {
  readonly jobs: readonly WorkerHealthJob[];
  readonly onDetails: (job: WorkerHealthJob) => void;
  readonly minWidth?: number;
}

export function WorkerJobsTable({
  jobs,
  onDetails,
  minWidth = 760,
}: WorkerJobsTableProps): ReactNode {
  return (
    <DataTable columns={COLUMNS} total={jobs.length} minWidth={minWidth}>
      {jobs.map((job) => (
        <tr key={job.messageId}>
          <td className="px-5 py-3 font-mono text-[11px] text-muted-foreground">{job.messageId}</td>
          <td className="px-5 py-3">
            <Badge tone={STATUS_TONE[job.status] ?? 'neutral'}>{job.status}</Badge>
          </td>
          <td className="px-5 py-3 text-center text-xs text-muted-foreground">{job.attempts}</td>
          <td className="px-5 py-3 font-mono text-[11px] text-muted-foreground">{job.to}</td>
          <td className="px-5 py-3 text-xs text-muted-foreground">
            {formatDateTime(job.updatedAt)}
          </td>
          <td className="px-5 py-3 text-right">
            <Button variant="outline" size="sm" onClick={() => onDetails(job)}>
              Detalhes
            </Button>
          </td>
        </tr>
      ))}
    </DataTable>
  );
}
