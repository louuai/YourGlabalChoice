'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useSearchParams } from 'next/navigation';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type FilterOption = { label: string; value: string };

/**
 * FILTER BAR
 *
 * State lives in the URL, not in React. That means a filtered view is
 * shareable, survives a refresh, and the back button behaves — and it lets the
 * page stay a Server Component that reads `searchParams`, so filtering happens
 * where the data is rather than after shipping every row to the browser.
 *
 * Changing any filter resets to page 1: staying on page 4 of a result set that
 * now has two pages shows an empty table and looks like a bug.
 *
 * THE SEARCH BOX IS DEBOUNCED; THE SELECTS ARE NOT.
 *
 * It used to call `router.replace()` on every keystroke, so typing "Benali"
 * was six navigations and six server round trips, and the last two could
 * settle out of order. A select is one deliberate choice and navigates at
 * once; typing is a stream, and 300 ms of quiet is the signal that it is
 * finished. The URL stays the source of truth either way — this changes WHEN
 * it is written, never WHERE the state lives.
 *
 * THE INPUT IS CONTROLLED NOW, and has to be: with a debounce, an uncontrolled
 * field and a delayed URL disagree for as long as the timer runs, and clearing
 * the box would put the old value back on the next render.
 */
export function FilterBar({
  searchPlaceholder,
  filters,
  clearLabel,
  className,
}: {
  searchPlaceholder: string;
  filters?: { name: string; label: string; options: FilterOption[] }[];
  clearLabel: string;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  const urlQuery = params.get('q') ?? '';
  const [query, setQuery] = useState(urlQuery);
  /** What the URL last held because WE put it there. */
  const applied = useRef(urlQuery);

  /**
   * The URL changed under us — a back button, a cleared filter, a link. Adopt
   * it, unless it is simply our own debounced write coming back.
   */
  useEffect(() => {
    if (urlQuery === applied.current) return;
    applied.current = urlQuery;
    setQuery(urlQuery);
  }, [urlQuery]);

  useEffect(() => {
    if (query === applied.current) return;

    const timer = setTimeout(() => {
      applied.current = query;
      update('q', query);
    }, 300);
    return () => clearTimeout(timer);
    // `update` is stable for the life of this component; adding it to the
    // dependencies would restart the timer on every render and the debounce
    // would never fire.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  function update(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    next.delete('page');
    startTransition(() => {
      router.replace(`${pathname}?${next.toString()}`);
    });
  }

  const hasFilters = Array.from(params.keys()).some((k) => k !== 'page');

  return (
    <div className={cn('flex flex-col gap-3 lg:flex-row lg:items-center', className)}>
      <div className="relative flex-1 lg:max-w-sm">
        <Search
          aria-hidden
          className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={query}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          className="h-10 ps-10"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {filters?.map((filter) => (
          <select
            key={filter.name}
            aria-label={filter.label}
            defaultValue={params.get(filter.name) ?? 'all'}
            onChange={(event) => update(filter.name, event.target.value)}
            className="h-10 rounded-xl border border-input bg-card px-3 text-sm transition-colors hover:border-input/80 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/12"
          >
            {filter.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ))}

        {hasFilters && (
          <Button
            variant="ghost"
            size="sm"
            loading={pending}
            onClick={() => startTransition(() => router.replace(pathname))}
          >
            <X />
            {clearLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
