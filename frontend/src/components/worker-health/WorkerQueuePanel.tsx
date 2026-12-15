import { Link } from 'react-router-dom';
import { Inbox, ListOrdered } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WorkerHealthQueue } from '@/lib/api/types';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { buttonStyles } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { MetricTile } from '@/components/ui/metric-tile';
import { formatAge, formatNumber } from '@/components/worker-health/format';

function queueTone(queue: WorkerHealthQueue): BadgeTone {
  if (!queue.available) return 'neutral';
  if (queue.oldestMessageAgeSeconds > 900) return 'danger';
  if (queue.oldestMessageAgeSeconds > 300) return 'warning';
  return 'success';
}

function queueLabel(queue: WorkerHealthQueue): string {
  if (!queue.available) return 'Indisponível';
  if (queue.oldestMessageAgeSeconds > 900) return 'Crítica';
  if (queue.oldestMessageAgeSeconds > 300) return 'Atenção';
  return 'Em dia';
}

export function WorkerQueuePanel({ queue }: { readonly queue: WorkerHealthQueue }): ReactNode {
  return (
    <Card className="p-6">
      <CardHeader
        title="Fila de saída"
        icon={ListOrdered}
        description="Backlog da fila FIFO e idade da mensagem mais antiga."
      />
      <div className="mt-4 flex items-center justify-between gap-3">
        <Badge tone={queueTone(queue)}>{queueLabel(queue)}</Badge>
        <span className="text-xs text-muted-foreground">
          Mais antiga: {queue.available ? formatAge(queue.oldestMessageAgeSeconds) : '—'}
        </span>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        <MetricTile label="Visíveis" value={queue.available ? formatNumber(queue.visible) : '—'} />
        <MetricTile label="Em voo" value={queue.available ? formatNumber(queue.inFlight) : '—'} />
        <MetricTile label="Atrasadas" value={queue.available ? formatNumber(queue.delayed) : '—'} />
      </div>
      <Link
        to="/queue"
        className={buttonStyles({
          variant: 'outline',
          size: 'sm',
          fullWidth: true,
          className: 'mt-4',
        })}
      >
        <Inbox className="h-3.5 w-3.5" /> Abrir fila
      </Link>
    </Card>
  );
}
