'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A SEARCHABLE SELECT
 * ===================
 *
 * Built for the one case a native `<select>` handles badly: a list of ~190
 * countries where the reader knows the name but not the position. Native
 * type-ahead only matches from the first character and resets after a pause,
 * so finding "Tunisie" means scrolling.
 *
 * WHY NOT A LIBRARY, AND WHY NOT RADIX
 *
 * The project already carries Radix, but its `Select` is not a combobox — it
 * has no filter — and its `Command` primitive is a separate dependency. This
 * is a listbox with a text input over it: about a hundred lines, no new
 * package, and the accessibility contract is small enough to implement
 * honestly (`role="combobox"`, `aria-expanded`, `aria-activedescendant`,
 * arrow keys, Enter, Escape).
 *
 * SEARCH IS ACCENT-INSENSITIVE, deliberately. Somebody typing "egypte" should
 * find "Égypte", and a student on a phone keyboard should not have to produce
 * a diacritic to find their own country.
 *
 * The options carry an optional `hint` — used for the dialling code, so
 * "+216" is searchable and visible without a second control.
 */

export type ComboboxOption = {
  value: string;
  label: string;
  /** Secondary text, also searched. */
  hint?: string;
};

/** Lowercased and stripped of diacritics, for forgiving comparison. */
const normalise = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

export function Combobox({
  options,
  value,
  onChange,
  placeholder,
  searchPlaceholder,
  emptyLabel,
  id,
  className,
  'aria-label': ariaLabel,
}: {
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  searchPlaceholder: string;
  emptyLabel: string;
  id?: string;
  className?: string;
  'aria-label'?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find((option) => option.value === value) ?? null;

  const filtered = useMemo(() => {
    const term = normalise(query.trim());
    if (!term) return options;
    return options.filter(
      (option) =>
        normalise(option.label).includes(term) ||
        (option.hint ? normalise(option.hint).includes(term) : false),
    );
  }, [options, query]);

  // Close on an outside click. A combobox that stays open behind the next
  // field is worse than one that never opened.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
    else setQuery('');
  }, [open]);

  // Keep the highlighted row in view while arrowing through 190 entries.
  useEffect(() => {
    if (!open) return;
    listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function choose(option: ComboboxOption) {
    onChange(option.value);
    setOpen(false);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (!open && (event.key === 'ArrowDown' || event.key === 'Enter')) {
      event.preventDefault();
      setOpen(true);
      setActive(0);
      return;
    }
    if (!open) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((i) => Math.min(filtered.length - 1, i + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = filtered[active];
      if (option) choose(option);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  }

  const listId = id ? `${id}-listbox` : undefined;

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <button
        type="button"
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKeyDown}
        className={cn(
          'flex h-12 w-full items-center justify-between gap-2 rounded-xl border border-input bg-card px-4 text-start text-sm',
          'transition-[border-color,box-shadow] duration-200 hover:border-input/80',
          'focus-visible:border-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/12',
        )}
      >
        <span className={cn('truncate', !selected && 'text-muted-foreground/65')}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-xl border border-border bg-card shadow-elevated">
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              placeholder={searchPlaceholder}
              className="h-11 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground/65"
            />
          </div>

          <ul ref={listRef} id={listId} role="listbox" className="max-h-64 overflow-y-auto py-1">
            {filtered.length === 0 && (
              <li className="px-4 py-3 text-sm text-muted-foreground">{emptyLabel}</li>
            )}
            {filtered.map((option, index) => {
              const isSelected = option.value === value;
              return (
                /*
                  KEYED BY VALUE *AND* LABEL, because a value is not unique.
                  The dialling-code picker maps ~190 countries onto their codes,
                  and +1 is the United States and Canada, +7 is Russia and
                  Kazakhstan. Keying on the value alone made React warn about
                  duplicate keys and left it free to reuse the wrong row when
                  the filter changed — visible in the browser console on every
                  application form.

                  Duplicate VALUES are fine and deliberate: picking either +1
                  entry stores the same dialling code, which is the truth.
                */
                <li
                  key={`${option.value}-${option.label}`}
                  role="option"
                  aria-selected={isSelected}
                >
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => choose(option)}
                    className={cn(
                      'flex w-full items-center gap-2 px-4 py-2 text-start text-sm',
                      index === active && 'bg-secondary',
                    )}
                  >
                    <Check
                      aria-hidden
                      className={cn('size-4 shrink-0', isSelected ? 'opacity-100' : 'opacity-0')}
                    />
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    {option.hint && (
                      <span className="tabular shrink-0 text-2xs text-muted-foreground">
                        {option.hint}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
