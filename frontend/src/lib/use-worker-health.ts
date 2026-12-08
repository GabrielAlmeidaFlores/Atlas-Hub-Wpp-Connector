import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api/client';
import type { WorkerHealthResponse } from '@/lib/api/types';

const WORKER_HEALTH_ENDPOINT = '/admin/worker-health?hours=5';
const AUTO_REFRESH_MS = 60_000;

export interface WorkerHealthState {
  readonly data: WorkerHealthResponse | null;
  readonly error: string;
  readonly isLoading: boolean;
  readonly isRefreshing: boolean;
  readonly refresh: () => Promise<void>;
}

export function useWorkerHealth(): WorkerHealthState {
  const [data, setData] = useState<WorkerHealthResponse | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(async (isManual: boolean): Promise<void> => {
    if (isManual) {
      setIsRefreshing(true);
    }
    try {
      const response = await apiRequest<WorkerHealthResponse>(WORKER_HEALTH_ENDPOINT);
      setData(response);
      setError('');
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : 'Falha ao carregar saúde do worker';
      setError(message);
    } finally {
      if (isManual) {
        setIsRefreshing(false);
      } else {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const run = async (): Promise<void> => {
      if (!isMounted) {
        return;
      }
      await load(false);
    };
    void run();
    const timer = window.setInterval(() => {
      void run();
    }, AUTO_REFRESH_MS);
    return () => {
      isMounted = false;
      window.clearInterval(timer);
    };
  }, [load]);

  const refresh = useCallback(async (): Promise<void> => {
    await load(true);
  }, [load]);

  return { data, error, isLoading, isRefreshing, refresh };
}
