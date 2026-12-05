import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';

/**
 * The panel every CRM detail screen is built from. Extracted so the student
 * and application pages cannot drift apart visually — one definition of what
 * a titled section looks like.
 */
export function CrmSection({
  title,
  icon: Icon,
  action,
  children,
  className,
  id,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** Anchor target, so in-page links like `#timeline` can reach the section. */
  id?: string;
}) {
  return (
    <Card variant="surface" padding="md" className={className} id={id}>
      <div className="mb-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Icon aria-hidden className="size-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

export function CrmField({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string | null;
  mono?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-2xs font-semibold uppercase text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'text-sm',
          mono && 'tabular font-mono text-xs',
          !value && 'text-muted-foreground',
        )}
      >
        {value ?? '—'}
      </dd>
    </div>
  );
}
