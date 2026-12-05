import { ChevronRight } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

export type Crumb = { label: string; href?: string };

/**
 * BREADCRUMBS
 *
 * Two levels only — "Students / Maya Farouk". The admin sections are one deep,
 * so a longer trail would be inventing hierarchy that does not exist.
 *
 * The last crumb is the current page: rendered as plain text with
 * `aria-current="page"`, not as a link to where you already are.
 *
 * The separator is `rtl:rotate-180` because a chevron is directional; in
 * Arabic the trail reads right-to-left and an unflipped chevron would point
 * back the way you came.
 */
export function Breadcrumbs({ items, className }: { items: Crumb[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={cn('min-w-0', className)}>
      <ol className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {items.map((crumb, index) => {
          const last = index === items.length - 1;
          return (
            <li key={`${crumb.label}-${index}`} className="flex min-w-0 items-center gap-1.5">
              {crumb.href && !last ? (
                <Link
                  href={crumb.href}
                  className="rounded-sm underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span aria-current={last ? 'page' : undefined} className="truncate text-foreground">
                  {crumb.label}
                </span>
              )}
              {!last && (
                <ChevronRight aria-hidden className="size-3 shrink-0 opacity-60 rtl:rotate-180" />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
