import { cn } from '@/lib/utils';

/**
 * CRM TABLE
 *
 * Responsive strategy: the table scrolls horizontally inside its own container
 * rather than the page. A table that widens the document body produces
 * horizontal scroll on every section of every page, which is the single most
 * common dashboard layout bug.
 *
 * `min-w-[44rem]` keeps columns readable rather than crushing them at 320px —
 * a legible table you scroll beats an illegible one that fits.
 */
export function DataTable({
  head,
  children,
  className,
}: {
  head: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('w-full overflow-x-auto', className)}>
      <table className="w-full min-w-[44rem] caption-bottom text-sm">
        <thead className="[&_tr]:border-b [&_tr]:border-border">{head}</thead>
        <tbody className="[&_tr:last-child]:border-0">{children}</tbody>
      </table>
    </div>
  );
}

export function Th({
  className,
  ...props
}: React.ComponentProps<'th'>) {
  return (
    <th
      scope="col"
      className={cn(
        'h-10 whitespace-nowrap px-4 text-start text-2xs font-semibold uppercase text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function Tr({ className, ...props }: React.ComponentProps<'tr'>) {
  return (
    <tr
      className={cn('border-b border-border transition-colors hover:bg-secondary/60', className)}
      {...props}
    />
  );
}

export function Td({ className, ...props }: React.ComponentProps<'td'>) {
  return <td className={cn('px-4 py-3.5 align-middle', className)} {...props} />;
}
