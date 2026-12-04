function createExecutor(ms: number): (resolve: () => void) => void {
  return function executor(resolve: () => void): void {
    setTimeout(resolve, ms);
  };
}

export function sleep(ms: number): Promise<void> {
  const executor = createExecutor(ms);
  return new Promise(executor);
}
