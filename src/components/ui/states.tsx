import type { LucideIcon } from 'lucide-react';
import { AlertCircle, CheckCircle2, Inbox, Loader2, RotateCcw } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { Card } from './card';
import { Skeleton } from './skeleton';

/**
 * UI STATES
 * =========
 *
 * Loading, empty, error and success — the four moments every data-backed
 * screen has and that usually get invented ad hoc, three different ways, once
 * the backend arrives.
 *
 * They live in the design system now, before Supabase exists, so Sprint 3
 * wires data into a consistent shell rather than inventing one per feature.
 * Presentational only: no fetching, no state machines, no backend assumptions.
 *
 * All four share one anatomy — icon, title, optional description, optional
 * action — so a screen can move between them without the layout jumping.
 */

const stateVariants = cva(
  'flex flex-col items-center justify-center gap-4 text-center',
  {
    variants: {
      size: {
        sm: 'py-10',
        md: 'py-16',
        lg: 'py-24',
      },
    },
    defaultVariants: { size: 'md' },
  },
);

type StateProps = VariantProps<typeof stateVariants> & {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
};

const toneStyles = {
  neutral: 'bg-secondary text-muted-foreground',
  accent: 'bg-accent-soft text-accent',
  success: 'bg-success/12 text-success',
  destructive: 'bg-destructive/12 text-destructive',
} as const;

function StateShell({
  icon: Icon,
  tone,
  title,
  description,
  action,
  size,
  className,
  spin = false,
  ...props
}: StateProps & {
  icon: LucideIcon;
  tone: keyof typeof toneStyles;
  spin?: boolean;
} & React.ComponentProps<'div'>) {
  return (
    <div className={cn(stateVariants({ size }), className)} {...props}>
      <span
        className={cn(
          'inline-flex size-12 items-center justify-center rounded-2xl',
          toneStyles[tone],
        )}
      >
        <Icon aria-hidden className={cn('size-5', spin && 'animate-spin')} />
      </span>

      <div className="flex flex-col gap-1.5">
        <p className="text-base font-medium">{title}</p>
        {description && (
          <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}
      </div>

      {action}
    </div>
  );
}

/**
 * Work in progress. `role="status"` so assistive technology announces it
 * without stealing focus.
 */
export function LoadingState({ title, description, size, className }: StateProps) {
  return (
    <StateShell
      icon={Loader2}
      tone="accent"
      spin
      role="status"
      aria-live="polite"
      title={title}
      description={description}
      size={size}
      className={className}
    />
  );
}

/** Nothing here yet — the normal, non-alarming case. */
export function EmptyState({
  title,
  description,
  action,
  size,
  className,
  icon = Inbox,
}: StateProps & { icon?: LucideIcon }) {
  return (
    <StateShell
      icon={icon}
      tone="neutral"
      title={title}
      description={description}
      action={action}
      size={size}
      className={className}
    />
  );
}

/**
 * Something failed. `role="alert"` because, unlike the others, this one
 * genuinely interrupts.
 */
export function ErrorState({
  title,
  description,
  action,
  size,
  className,
}: StateProps) {
  return (
    <StateShell
      icon={AlertCircle}
      tone="destructive"
      role="alert"
      title={title}
      description={description}
      action={action}
      size={size}
      className={className}
    />
  );
}

/** Confirmation after an action completes. */
export function SuccessState({
  title,
  description,
  action,
  size,
  className,
}: StateProps) {
  return (
    <StateShell
      icon={CheckCircle2}
      tone="success"
      role="status"
      aria-live="polite"
      title={title}
      description={description}
      action={action}
      size={size}
      className={className}
    />
  );
}

export { RotateCcw as RetryIcon };

/* -------------------------------------------------------------------------- */
/*  Skeletons                                                                 */
/*                                                                            */
/*  Shaped to match the real component they stand in for. A skeleton that      */
/*  does not match its content causes a layout jump on load, which is worse    */
/*  than no skeleton at all.                                                   */
/* -------------------------------------------------------------------------- */

/** Matches `Card variant="surface" padding="md"` with a title and two lines. */
export function CardSkeleton({ className }: { className?: string }) {
  return (
    <Card variant="surface" padding="md" className={cn('flex flex-col gap-4', className)}>
      <Skeleton className="h-10 w-10 rounded-xl" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-4/5" />
      </div>
    </Card>
  );
}

/** Matches the dashboard `Table` — header row plus `rows` body rows. */
export function TableSkeleton({ rows = 5, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <div aria-hidden className="flex flex-col">
      <div className="flex gap-4 border-b border-border px-4 py-3">
        {Array.from({ length: columns }).map((_, index) => (
          <Skeleton key={index} className="h-3 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, row) => (
        <div key={row} className="flex gap-4 border-b border-border px-4 py-4 last:border-b-0">
          {Array.from({ length: columns }).map((_, column) => (
            <Skeleton key={column} className="h-4 flex-1" />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Matches `MetricCard`. */
export function MetricSkeleton({ className }: { className?: string }) {
  return (
    <Card variant="surface" padding="sm" className={cn('flex flex-col gap-3', className)}>
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-8 w-16" />
    </Card>
  );
}
