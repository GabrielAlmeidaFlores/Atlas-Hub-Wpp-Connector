import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import type { QueueResponse } from '@/lib/api/types';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { DataTable } from '@/components/ui/data-table';
import { SkeletonStats, SkeletonTable } from '@/components/ui/skeleton';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/utils';

interface QueuePageProps {
  readonly endpoint: string;
  readonly title: string;
  readonly description: string;
}

const COLUMNS = [
  { label: 'Message ID' },
  { label: 'Status' },
  { label: 'Tentativas' },
  { label: 'Destino' },
  { label: 'Preview' },
  { label: 'Atualizado em' },
];

export function QueuePage({ endpoint, title, description }: QueuePageProps): ReactNode {
  const [data, setData] = useState<QueueResponse | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    setError('');
    try {
      const response = await apiRequest<QueueResponse>(endpoint);
      setData(response);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Falha ao carregar fila');
    }
  }, [endpoint]);

  useEffect(() => {
    void load().finally(() => {
      setIsLoading(false);
    });
  }, [load]);

  const messages = data?.messages ?? [];

  const refresh = async (): Promise<void> => {
    setIsRefreshing(true);
    try {
      await load();
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        action={
          <Button
            variant="outline"
            size="sm"
            isLoading={isRefreshing}
            disabled={isLoading}
            onClick={() => {
              void refresh();
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" /> Atualizar
          </Button>
        }
      />

      <div className="page-content space-y-5">
        {error.length > 0 ? <Alert>{error}</Alert> : null}

        {isLoading ? (
          <>
            <SkeletonStats
              count={3}
              withIcon={false}
              withSublabel={false}
              className="grid-cols-3"
            />
            <SkeletonTable columns={COLUMNS.length} rows={5} minWidth={900} />
          </>
        ) : (
          <>
            <div className="kpi-strip grid-cols-3">
              <StatCard
                label="Visíveis"
                value={data?.counts.visible ?? '—'}
                accent={(data?.counts.visible ?? 0) > 0 ? 'warning' : 'success'}
              />
              <StatCard
                label="Em voo"
                value={data?.counts.inFlight ?? '—'}
                accent={(data?.counts.inFlight ?? 0) > 0 ? 'info' : 'neutral'}
              />
              <StatCard
                label="Atrasadas"
                value={data?.counts.delayed ?? '—'}
                accent={(data?.counts.delayed ?? 0) > 0 ? 'warning' : 'neutral'}
              />
            </div>

            <DataTable columns={COLUMNS} total={messages.length} minWidth={900}>
              {messages.map((message) => (
                <tr
                  key={`${message.messageId ?? message.sqsMessageId ?? 'unknown'}-${message.createdAt ?? ''}`}
                  className="table-row"
                >
                  <td className="font-mono text-xs text-muted-foreground">
                    {message.messageId ?? '-'}
                  </td>
                  <td className="text-xs font-medium text-foreground">{message.status ?? '-'}</td>
                  <td className="text-xs text-muted-foreground">
                    {message.attempts ?? message.approximateReceiveCount ?? '-'}
                  </td>
                  <td className="text-xs text-muted-foreground">{message.to ?? '-'}</td>
                  <td className="max-w-[280px] truncate text-xs text-muted-foreground">
                    {message.textPreview}
                    {message.textLength > message.textPreview.length ? '...' : ''}
                  </td>
                  <td className="text-xs text-muted-foreground">
                    {message.updatedAt === undefined ? '-' : formatDateTime(message.updatedAt)}
                  </td>
                </tr>
              ))}
            </DataTable>
          </>
        )}
      </div>
    </>
  );
}
