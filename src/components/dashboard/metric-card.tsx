import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/** KPI tile. `delta` is a percentage change against the previous period. */
export function MetricCard({
  label,
  value,
  delta,
  icon: Icon,
  className,
}: {
  label: string;
  value: string;
  delta?: number;
  icon?: LucideIcon;
  className?: string;
}) {
  const positive = (delta ?? 0) >= 0;
  const DeltaIcon = positive ? ArrowUpRight : ArrowDownRight;

  return (
    <Card variant="surface" padding="sm" className={cn('flex flex-col gap-3', className)}>
      <div className="flex items-center justify-between">
        <span className="text-2xs font-semibold uppercase text-muted-foreground">{label}</span>
        {Icon && <Icon className="size-4 text-muted-foreground" />}
      </div>
      <div className="flex items-end justify-between gap-3">
        <span className="tabular font-display text-3xl leading-none">{value}</span>
        {delta !== undefined && (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 text-xs font-medium',
              positive ? 'text-success' : 'text-destructive',
            )}
          >
            <DeltaIcon className="size-3.5" />
            {Math.abs(delta)}%
          </span>
        )}
      </div>
    </Card>
  );
}
