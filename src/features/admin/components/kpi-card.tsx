import { ArrowRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

/**
 * KPI TILE — A NAVIGATION SURFACE, NOT A STATISTIC
 *
 * Every tile is a link to the filtered list that produced its number, so the
 * reading and the acting are the same gesture: "12 documents pending" is the
 * button that opens those twelve documents.
 *
 * The whole card is one anchor rather than a card containing a link. That
 * matters for keyboard and screen-reader users — one tab stop, one accessible
 * name, no nested interactive elements — and it means the entire surface is a
 * click target rather than a small text link inside a large box.
 *
 * `emphasis` marks a tile as work waiting on someone. It shifts the number to
 * gold and shows a count-bearing dot; it is not colour alone, because the
 * label already says what the number is.
 *
 * Motion is restrained on purpose: border and shadow on hover, and the arrow
 * travels 2px. All of it is CSS transition, so `prefers-reduced-motion`
 * handling comes from the global rule in globals.css rather than a JS check,
 * and there is no client component here at all.
 */
export function KpiCard({
  label,
  value,
  href,
  icon: Icon,
  emphasis = false,
  className,
}: {
  label: string;
  value: number;
  href: string;
  icon: LucideIcon;
  /** True when the number represents outstanding work. */
  emphasis?: boolean;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        'group relative flex flex-col justify-between gap-5 rounded-2xl border p-5',
        'bg-card shadow-subtle',
        'transition-[border-color,box-shadow,transform] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
        'hover:-translate-y-0.5 hover:border-accent/30 hover:shadow-soft',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        emphasis && value > 0 ? 'border-gold/35' : 'border-border',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-2xs font-semibold uppercase leading-tight tracking-[0.08em] text-muted-foreground">
          {label}
        </span>
        <Icon
          aria-hidden
          className={cn(
            'size-4 shrink-0 transition-colors duration-300',
            emphasis && value > 0
              ? 'text-gold-deep'
              : 'text-muted-foreground group-hover:text-accent',
          )}
        />
      </div>

      <div className="flex items-end justify-between gap-3">
        <span
          className={cn(
            'tabular font-display text-4xl leading-none',
            emphasis && value > 0 && 'text-gold-deep',
          )}
        >
          {value}
        </span>
        <ArrowRight
          aria-hidden
          className={cn(
            'size-4 shrink-0 text-muted-foreground/50',
            'transition-[transform,color] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
            'group-hover:translate-x-0.5 group-hover:text-accent rtl:rotate-180 rtl:group-hover:-translate-x-0.5',
          )}
        />
      </div>
    </Link>
  );
}
