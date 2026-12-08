import type { ReactNode } from 'react';
import type { WorkerHealthBucket } from '@/lib/api/types';
import { Card, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Activity } from 'lucide-react';
import { formatNumber } from '@/components/worker-health/format';

function maxInvocations(buckets: readonly WorkerHealthBucket[]): number {
  let maximum = 1;
  for (const bucket of buckets) {
    maximum = Math.max(maximum, bucket.invocations);
  }
  return maximum;
}

function formatBucket(bucket: WorkerHealthBucket): string {
  const date = new Date(bucket.startAt);
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function WorkerActivityChart({
  buckets,
}: {
  readonly buckets: readonly WorkerHealthBucket[];
}): ReactNode {
  const maximum = maxInvocations(buckets);
  return (
    <Card className="p-6">
      <CardHeader
        title="Atividade por intervalo"
        description="Execuções do worker em buckets de 5 minutos."
      />
      {buckets.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="Sem atividade no período"
          description="Nenhuma execução registrada nas últimas 5 horas."
          size="sm"
          variant="plain"
        />
      ) : (
        <div className="mt-5 flex h-40 items-end gap-1.5">
          {buckets.map((bucket) => {
            const height = Math.max(4, Math.round((bucket.invocations / maximum) * 100));
            const errorHeight = Math.round((bucket.errors / maximum) * 100);
            return (
              <div
                key={bucket.startAt}
                className="group relative flex h-full min-w-0 flex-1 flex-col justify-end"
                title={`${formatBucket(bucket)} · ${formatNumber(bucket.invocations)} execuções · ${formatNumber(bucket.errors)} erros`}
              >
                <div
                  className="relative w-full overflow-hidden rounded-t-[3px] bg-status-info/20"
                  style={{ height: `${height}%` }}
                >
                  {bucket.errors > 0 ? (
                    <div
                      className="absolute bottom-0 left-0 right-0 bg-status-danger/70"
                      style={{ height: `${Math.max(4, errorHeight)}%` }}
                    />
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
