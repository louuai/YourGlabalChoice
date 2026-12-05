'use client';

import { usePathname, useRouter } from '@/i18n/navigation';
import { useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Page navigation. Like the filters, the current page lives in the URL so a
 * result view is linkable and the back button works.
 */
export function Pagination({
  page,
  pageCount,
  total,
  label,
  previousLabel,
  nextLabel,
}: {
  page: number;
  pageCount: number;
  total: number;
  /** Already-formatted summary, e.g. "Showing 1–10 of 24". */
  label: string;
  previousLabel: string;
  nextLabel: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function goTo(next: number) {
    const query = new URLSearchParams(params.toString());
    if (next <= 1) query.delete('page');
    else query.set('page', String(next));
    router.replace(`${pathname}?${query.toString()}`);
  }

  if (total === 0) return null;

  return (
    <nav
      aria-label={label}
      className="flex flex-col items-center justify-between gap-3 border-t border-border pt-4 sm:flex-row"
    >
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => goTo(page - 1)}
        >
          <ChevronLeft className="rtl:rotate-180" />
          {previousLabel}
        </Button>
        <span className="tabular px-2 text-xs text-muted-foreground">
          {page} / {pageCount}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= pageCount}
          onClick={() => goTo(page + 1)}
        >
          {nextLabel}
          <ChevronRight className="rtl:rotate-180" />
        </Button>
      </div>
    </nav>
  );
}
