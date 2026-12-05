'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Loader2, Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { SEARCH_MIN_LENGTH } from '@/features/students/filters';
import { searchStudents } from '../server/actions';
import type { StudentSearchHit } from '@/lib/data/types';

/**
 * THE HEADER SEARCH — RESULTS WHILE YOU TYPE
 * ==========================================
 *
 * No button, no Enter, no page navigation to see whether anything matched.
 * Two characters and the results are there.
 *
 * THREE THINGS THIS GETS RIGHT THAT A NAIVE VERSION GETS WRONG
 *
 * 1. IT DOES NOT QUERY EVERY KEYSTROKE. A 250 ms debounce means "student"
 *    is one query, not seven. The timer is cleared on every change, so the
 *    query runs when typing PAUSES rather than on a schedule.
 *
 * 2. A STALE ANSWER NEVER WINS. Responses to "lo" and "lou" can arrive in
 *    either order. Every request carries a sequence number and the answer
 *    also carries the term it answered; a reply is rendered only if it is
 *    both the newest request AND about what is currently in the box.
 *    Without that, the slower earlier request overwrites the newer one and
 *    the dropdown shows results for a word the person has already finished
 *    correcting.
 *
 * 3. IT SENDS A TERM AND NOTHING ELSE. No role, no agency, no user id — the
 *    Server Action reads all three from the session. The browser cannot
 *    widen its own scope by editing a request, because there is nothing in
 *    the request to edit.
 *
 * WHAT IT SHOWS: a name, where the case has got to, the reference, and WHY it
 * matched. Never the passport number, never the date of birth. A dropdown that
 * opens over whatever is on screen is the worst place in the product for
 * sensitive data, and "matched: passport" is all an admin needs to know they
 * found the right person.
 *
 * RTL: logical utilities only — `start-`, `end-`, `ps-`, `text-start`.
 */
export function GlobalSearch({ basePath }: { basePath: '/admin' | '/partner' }) {
  const t = useTranslations('search');
  // The stage labels are the CRM's, not a second set: a case reads "Under
  // review" in the dropdown and "Under review" on the page it opens.
  const tCrm = useTranslations('crm');
  const router = useRouter();
  const listId = useId();

  const [term, setTerm] = useState('');
  const [hits, setHits] = useState<StudentSearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const container = useRef<HTMLDivElement>(null);
  /** The newest request. Anything older is ignored when it lands. */
  const requestId = useRef(0);

  /* ---- the debounce ------------------------------------------------------ */
  useEffect(() => {
    const needle = term.trim();

    if (needle.length < SEARCH_MIN_LENGTH) {
      setHits([]);
      setLoading(false);
      setError(false);
      // A cheap guard, not a security one: the action refuses a short term too.
      return;
    }

    setLoading(true);
    setError(false);

    const timer = setTimeout(async () => {
      const mine = (requestId.current += 1);
      try {
        const result = await searchStudents(needle);

        // Two independent staleness tests. The sequence number catches an
        // older request landing late; the term catches an answer about
        // something the person has since retyped.
        if (mine !== requestId.current) return;
        if (!result.ok) {
          setError(true);
          setHits([]);
          return;
        }
        if (result.data.term !== needle.slice(0, 100)) return;

        setHits(result.data.hits);
        setActive(0);
        setOpen(true);
      } catch {
        if (mine === requestId.current) {
          setError(true);
          setHits([]);
        }
      } finally {
        if (mine === requestId.current) setLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [term]);

  /* ---- dismissal --------------------------------------------------------- */
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  function go(hit: StudentSearchHit) {
    /**
     * NAVIGATE FIRST, TIDY UP AFTER.
     *
     * Clearing the term first re-renders the panel out of existence, and the
     * navigation was being lost in that same tick — the click appeared to do
     * nothing at all. The push is the point of the click; the empty box is
     * housekeeping.
     */
    router.push(`${basePath}/students/${hit.id}`);
    setOpen(false);
    setTerm('');
    setHits([]);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (!open || hits.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => (index + 1) % hits.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => (index - 1 + hits.length) % hits.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const hit = hits[active];
      if (hit) go(hit);
    }
  }

  const showPanel = open && term.trim().length >= SEARCH_MIN_LENGTH;

  return (
    <div ref={container} className="relative hidden md:block">
      <Search
        aria-hidden
        className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-autocomplete="list"
        value={term}
        placeholder={t('placeholder')}
        aria-label={t('placeholder')}
        className="h-9 w-56 ps-9 pe-9 lg:w-72"
        onChange={(event) => {
          setTerm(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />

      {loading ? (
        <Loader2
          aria-hidden
          className="absolute end-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
        />
      ) : term ? (
        <button
          type="button"
          onClick={() => {
            setTerm('');
            setHits([]);
          }}
          aria-label={t('clear')}
          className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
        >
          <X aria-hidden className="size-3.5" />
        </button>
      ) : null}

      {showPanel && (
        <div className="absolute end-0 top-11 z-50 w-[22rem] overflow-hidden rounded-2xl border border-border bg-card shadow-lg">
          {/* Announced to a screen reader as it changes, so the result count
              is not something only sighted users learn. */}
          <p aria-live="polite" className="sr-only">
            {loading ? t('loading') : t('count', { count: hits.length })}
          </p>

          {error ? (
            <p className="px-4 py-6 text-center text-sm text-destructive">{t('errors.unavailable')}</p>
          ) : loading && hits.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t('loading')}</p>
          ) : hits.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
          ) : (
            <ul id={listId} role="listbox" className="max-h-80 overflow-y-auto py-1">
              {hits.map((hit, index) => (
                <li key={hit.id} role="option" aria-selected={index === active}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(index)}
                    onClick={() => go(hit)}
                    className={cn(
                      'flex w-full flex-col gap-0.5 px-4 py-2.5 text-start transition-colors',
                      index === active ? 'bg-secondary' : 'hover:bg-secondary/60',
                    )}
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-sm font-medium">{hit.fullName}</span>
                      {hit.applicationReference && (
                        <span className="tabular shrink-0 font-mono text-2xs text-muted-foreground">
                          {hit.applicationReference}
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-2 text-2xs text-muted-foreground">
                      <span>{tCrm(`stage.${hit.stage}`)}</span>
                      {/* WHY it matched — never WHAT matched. */}
                      <span aria-hidden>·</span>
                      <span>{t(`matched.${hit.matchedOn}`)}</span>
                      {hit.agencyName && (
                        <>
                          <span aria-hidden>·</span>
                          <span className="truncate">{hit.agencyName}</span>
                        </>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
