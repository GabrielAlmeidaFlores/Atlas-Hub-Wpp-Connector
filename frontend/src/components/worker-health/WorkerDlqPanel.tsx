import { Link } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WorkerHealthDlqItem } from '@/lib/api/types';
import { Badge } from '@/components/ui/badge';
import { Button, buttonStyles } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Alert } from '@/components/ui/alert';
import { formatEpochAge } from '@/components/worker-health/format';

export interface WorkerDlqPanelProps {
  readonly outbound: {
    readonly available: boolean;
    readonly visible: number;
    readonly inFlight: number;
  };
  readonly webhook: {
    readonly available: boolean;
    readonly visible: number;
    readonly inFlight: number;
  };
  readonly items: readonly WorkerHealthDlqItem[];
  readonly recentDlqAvailable: boolean;
  readonly onDetails: (item: WorkerHealthDlqItem) => void;
}

function dlqTone(available: boolean, visible: number): 'success' | 'danger' | 'neutral' {
  if (!available) return 'neutral';
  return visible > 0 ? 'danger' : 'success';
}

export function WorkerDlqPanel({
  outbound,
  webhook,
  items,
  recentDlqAvailable,
  onDetails,
}: WorkerDlqPanelProps): ReactNode {
  return (
    <Card className="p-6">
      <CardHeader
        title="DLQ"
        icon={TriangleAlert}
        description="Mensagens que falharam definitivamente e não puderam ser processadas."
      />
      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-[6px] border border-border p-3">
          <p className="text-[11px] text-muted-foreground">Saída</p>
          <p className="text-lg font-semibold text-foreground">
            {outbound.available ? outbound.visible : '—'}
          </p>
          <Badge tone={dlqTone(outbound.available, outbound.visible)}>
            {outbound.available ? (outbound.visible > 0 ? 'Com falhas' : 'Vazia') : 'Indisponível'}
          </Badge>
        </div>
        <div className="rounded-[6px] border border-border p-3">
          <p className="text-[11px] text-muted-foreground">Webhook</p>
          <p className="text-lg font-semibold text-foreground">
            {webhook.available ? webhook.visible : '—'}
          </p>
          <Badge tone={dlqTone(webhook.available, webhook.visible)}>
            {webhook.available ? (webhook.visible > 0 ? 'Com falhas' : 'Vazia') : 'Indisponível'}
          </Badge>
        </div>
      </div>
      {recentDlqAvailable ? null : (
        <div className="mt-4">
          <Alert tone="warning">
            Detalhes parciais: uma das DLQs não pôde ser carregada. As contagens acima refletem o
            estado das filas, mas a lista abaixo pode estar incompleta.
          </Alert>
        </div>
      )}
      {items.length === 0 ? (
        recentDlqAvailable ? (
          <EmptyState
            icon={TriangleAlert}
            title="Nenhuma mensagem na DLQ"
            description="Não há falhas definitivas no período consultado."
            size="sm"
            variant="plain"
          />
        ) : (
          <EmptyState
            icon={TriangleAlert}
            title="Detalhes da DLQ indisponíveis"
            description="As contagens podem estar disponíveis, mas os itens não puderam ser carregados."
            size="sm"
            variant="plain"
          />
        )
      ) : (
        <ul className="mt-4 space-y-2">
          {items.map((item) => (
            <li
              key={`${item.queue}-${item.sqsMessageId}`}
              className="rounded-[6px] border border-border p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-medium text-foreground">
                    {item.queue} · {item.messageId ?? item.sqsMessageId}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {item.to ?? 'destinatário indisponível'} · tentativas{' '}
                    {item.approximateReceiveCount}
                    {formatEpochAge(item.sentTimestamp)}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => onDetails(item)}>
                  Detalhes
                </Button>
              </div>
              {item.errorMessage !== undefined ? (
                <p className="mt-1 line-clamp-2 text-[11px] text-status-danger">
                  {item.errorMessage}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Link
        to="/dlq"
        className={buttonStyles({
          variant: 'outline',
          size: 'sm',
          fullWidth: true,
          className: 'mt-4',
        })}
      >
        Abrir DLQ
      </Link>
    </Card>
  );
}
