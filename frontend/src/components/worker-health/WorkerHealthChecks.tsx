import { AlertTriangle, CheckCircle2, CircleHelp, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WorkerHealthCheck, WorkerHealthCheckStatus } from '@/lib/api/types';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Card, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const TONE: Record<WorkerHealthCheckStatus, BadgeTone> = {
  PASS: 'success',
  WARN: 'warning',
  FAIL: 'danger',
  UNKNOWN: 'neutral',
};

const LABEL: Record<WorkerHealthCheckStatus, string> = {
  PASS: 'OK',
  WARN: 'Atenção',
  FAIL: 'Falha',
  UNKNOWN: 'Indisponível',
};

const ICON: Record<WorkerHealthCheckStatus, typeof CheckCircle2> = {
  PASS: CheckCircle2,
  WARN: AlertTriangle,
  FAIL: XCircle,
  UNKNOWN: CircleHelp,
};

const ICON_CLASS: Record<WorkerHealthCheckStatus, string> = {
  PASS: 'text-status-success',
  WARN: 'text-status-warning',
  FAIL: 'text-status-danger',
  UNKNOWN: 'text-muted-foreground',
};

export function WorkerHealthChecks({
  checks,
}: {
  readonly checks: readonly WorkerHealthCheck[];
}): ReactNode {
  return (
    <Card className="p-6">
      <CardHeader
        title="Por que está saudável ou não"
        description="Cada verificação explica o valor observado e o impacto na saúde do worker."
      />
      <ul className="mt-5 space-y-3">
        {checks.map((check) => {
          const Icon = ICON[check.status];
          return (
            <li
              key={check.id}
              className="flex items-start gap-3 rounded-[6px] border border-border p-3"
            >
              <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', ICON_CLASS[check.status])} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-foreground">{check.label}</span>
                  <Badge tone={TONE[check.status]}>{LABEL[check.status]}</Badge>
                  <span className="font-mono text-[11px] text-muted-foreground">{check.value}</span>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">{check.description}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
