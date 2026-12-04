export interface CancellableDelay {
  readonly delay: Promise<void>;
  cancel(): void;
}

export function delayCancellable(ms: number): CancellableDelay {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let resolveDelay: (() => void) | undefined;
  const executor = (resolve: () => void): void => {
    resolveDelay = resolve;
    timeout = setTimeout(resolve, ms);
  };
  const delay = new Promise<void>(executor);
  const cancel = (): void => {
    const hasTimeout = timeout !== undefined;
    if (hasTimeout) {
      clearTimeout(timeout);
    }
    resolveDelay?.();
  };
  return { delay, cancel };
}
