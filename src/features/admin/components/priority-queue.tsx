import { getTranslations } from 'next-intl/server';
import { FileWarning, FileSearch, ScrollText, Stamp, CheckCircle2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PriorityItem, PriorityKind } from '@/features/admin/operations';
import type { Locale } from '@/i18n/routing';

/**
 * THE OPERATIONS QUEUE
 *
 * The one section on the dashboard that answers "what do I do next". Ordered
 * by what blocks a student's progress, oldest first within each category, so
 * working top-down is the correct order rather than an arbitrary one.
 *
 * Rendered as a list of rows rather than a table: each row carries a heading,
 * two lines of context and an action, which is more than a table cell wants to
 * hold, and it collapses to a single column on a narrow screen without any
 * horizontal scrolling.
 *
 * Colour is never the only signal — the kind is always spelled out in the
 * badge text beside the icon.
 */
const KIND_ICON: Record<PriorityKind, LucideIcon> = {
  document_review: FileSearch,
  document_rejected: FileWarning,
  application_review: ScrollText,
  letter_draft: Stamp,
};

/**
 * Tone per kind. Measured against the card background: `gold-deep` 5.67:1 and
 * `destructive` 4.65:1 both clear AA for normal text; `text-success` is
 * avoided throughout because it measures 3.70:1 on white.
 */
const KIND_TONE: Record<PriorityKind, string> = {
  document_review: 'text-gold-deep',
  document_rejected: 'text-destructive',
  application_review: 'text-accent',
  letter_draft: 'text-muted-foreground',
};

export async function PriorityQueue({
  items,
  total,
  locale,
}: {
  items: PriorityItem[];
  total: number;
  locale: Locale;
}) {
  const t = await getTranslations('crm');

  return (
    <Card variant="surface" padding="none" className="overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-semibold">{t('priority.title')}</h2>
          {total > 0 && (
            <Badge variant="warning" size="sm" className="tabular">
              {total}
            </Badge>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{t('priority.subtitle')}</p>
      </header>

      {items.length === 0 ? (
        // A genuinely empty queue is good news, and should read as such rather
        // than as the same grey "no data" state a broken fetch would produce.
        <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
          <CheckCircle2 aria-hidden className="size-6 text-muted-foreground" />
          <p className="text-sm font-medium">{t('priority.clearTitle')}</p>
          <p className="max-w-prose text-xs text-muted-foreground">{t('priority.clearBody')}</p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((item) => {
            const Icon = KIND_ICON[item.kind];
            return (
              <li
                key={item.id}
                className="flex flex-col gap-3 px-5 py-4 transition-colors duration-200 hover:bg-secondary/60 sm:flex-row sm:items-center sm:gap-5"
              >
                <span
                  aria-hidden
                  className={cn(
                    'mt-0.5 hidden size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary sm:inline-flex',
                    KIND_TONE[item.kind],
                  )}
                >
                  <Icon className="size-4" />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={cn('text-sm font-medium', KIND_TONE[item.kind])}>
                      {t(`priority.kind.${item.kind}`)}
                    </span>
                    {item.documentKind && (
                      <span className="text-sm text-muted-foreground">
                        · {t(`documentKind.${item.documentKind}`)}
                      </span>
                    )}
                  </div>

                  <p className="mt-0.5 truncate text-sm">
                    <Link
                      href={`/admin/students/${item.studentId}`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {item.studentName}
                    </Link>
                    <span className="text-muted-foreground">
                      {' · '}
                      {item.agencyName ?? t('source.direct')}
                    </span>
                  </p>

                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    {item.subject && <span className="tabular font-mono">{item.subject}</span>}
                    <span>{t('priority.waitingSince', { date: formatDate(item.since, locale) })}</span>
                  </p>
                </div>

                <Button asChild size="sm" variant="outline" className="shrink-0 self-start sm:self-auto">
                  <Link href={item.href}>{t(`priority.action.${item.kind}`)}</Link>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
