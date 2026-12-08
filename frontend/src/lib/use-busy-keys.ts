import { useCallback, useState } from 'react';

export interface BusyKeys {
  readonly isBusy: (key: string) => boolean;
  readonly start: (key: string) => void;
  readonly finish: (key: string) => void;
}

export function useBusyKeys(): BusyKeys {
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(() => new Set());

  const start = useCallback((key: string): void => {
    setBusyKeys((current) => {
      const hasKey = current.has(key);
      if (hasKey) {
        return current;
      }
      const next = new Set(current);
      next.add(key);
      return next;
    });
  }, []);

  const finish = useCallback((key: string): void => {
    setBusyKeys((current) => {
      const hasKey = current.has(key);
      if (!hasKey) {
        return current;
      }
      const next = new Set(current);
      next.delete(key);
      return next;
    });
  }, []);

  const isBusy = useCallback((key: string): boolean => busyKeys.has(key), [busyKeys]);

  return { isBusy, start, finish };
}
