const MILLISECONDS_PER_SECOND = 1_000;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3_600;

export function formatDuration(ms: number): string {
  if (ms < MILLISECONDS_PER_SECOND) {
    return `${Math.round(ms)} ms`;
  }
  return `${(ms / MILLISECONDS_PER_SECOND).toFixed(1)} s`;
}

export function formatAge(seconds: number): string {
  if (seconds < SECONDS_PER_MINUTE) {
    return `${Math.round(seconds)} s`;
  }
  if (seconds < SECONDS_PER_HOUR) {
    return `${Math.round(seconds / SECONDS_PER_MINUTE)} min`;
  }
  return `${(seconds / SECONDS_PER_HOUR).toFixed(1)} h`;
}

export function formatEpochAge(epochMs: string | undefined): string {
  if (epochMs === undefined) {
    return '';
  }
  const value = Number(epochMs);
  if (!Number.isFinite(value)) {
    return '';
  }
  const ageSeconds = Math.max(0, (Date.now() - value) / MILLISECONDS_PER_SECOND);
  return ` · ${formatAge(ageSeconds)}`;
}

export function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('pt-BR').format(value);
}
