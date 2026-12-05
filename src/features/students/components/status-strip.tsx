import { getTranslations } from 'next-intl/server';
import { ArrowRight } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Locale } from '@/i18n/routing';
import type { ApplicationStage, LetterStatus } from '@/types';
import type { DocumentStatusSummary } from '@/lib/data/types';

/**
 * QUICK STATUS STRIP
 *
 * Four answers, directly under the header: where the application stands, what
 * the paperwork looks like, whether a letter exists, and when anything last
 * happened. Each is a link to the section or screen that owns it.
 *
 * This is the row that makes the page a hub rather than a report — the admin
 * can triage a case without scrolling, and jump straight to the part that
 * needs them.
 *
 * Every value is derived from records already fetched for this page. Nothing
 * is computed, projected or estimated; when a value is absent the tile says
 * so plainly rather than showing a zero that reads like a measurement.
 */
export async function StatusStrip({
  stage,
  documents,
  letterStatus,
  lastActivity,
  applicationHref,
  documentsHref,
  letterHref,
  timelineHref,
  locale,
}: {
  stage: ApplicationStage | null;
  documents: DocumentStatusSummary | null;
  letterStatus: LetterStatus | null;
  lastActivity: string | null;
  applicationHref: string | null;
  documentsHref: string;
  letterHref: string;
  timelineHref: string;
  locale: Locale;
}) {
  const t = await getTranslations('crm');

  const documentValue = !documents || documents.total === 0
    ? t('statusStrip.noDocuments')
    : documents.pending > 0
      ? t('statusStrip.documentsWithPending', {
          approved: documents.approved,
          total: documents.total,
          pending: documents.pending,
        })
      : t('statusStrip.documentsSettled', {
          approved: documents.approved,
          total: documents.total,
        });

  const tiles = [
    {
      key: 'application',
      label: t('detail.application'),
      value: stage ? t(`stage.${stage}`) : t('statusStrip.noApplication'),
      href: applicationHref,
      emphasis: stage === 'under_review',
    },
    {
      key: 'documents',
      label: t('detail.documents'),
      value: documentValue,
      href: documentsHref,
      emphasis: Boolean(documents && documents.pending > 0),
    },
    {
      key: 'letter',
      label: t('detail.letter'),
      value: letterStatus ? t(`letterStatus.${letterStatus}`) : t('statusStrip.noLetter'),
      href: letterHref,
      emphasis: letterStatus === 'draft',
    },
    {
      key: 'activity',
      label: t('statusStrip.lastActivity'),
      value: lastActivity ? formatRelative(lastActivity, locale) : t('statusStrip.noActivity'),
      href: timelineHref,
      emphasis: false,
    },
  ] as const;

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {tiles.map((tile) => {
        const body = (
          <>
            <span className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              {tile.label}
            </span>
            <span className="flex items-center justify-between gap-2">
              <span
                className={cn(
                  'min-w-0 truncate text-sm font-medium',
                  tile.emphasis && 'text-gold-deep',
                )}
              >
                {tile.value}
              </span>
              {tile.href && (
                <ArrowRight
                  aria-hidden
                  className="size-3.5 shrink-0 text-muted-foreground/50 transition-[transform,color] duration-300 group-hover:translate-x-0.5 group-hover:text-accent rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                />
              )}
            </span>
          </>
        );

        const shell = cn(
          'group flex flex-col gap-2 rounded-xl border bg-card px-4 py-3',
          'transition-[border-color,box-shadow] duration-300',
          tile.emphasis ? 'border-gold/35' : 'border-border',
        );

        // A tile with nowhere to go is not a link. Rendering a disabled anchor
        // would put an unreachable stop in the tab order and lie to a screen
        // reader about there being somewhere to go.
        return tile.href ? (
          <Link
            key={tile.key}
            href={tile.href}
            className={cn(
              shell,
              'hover:border-accent/30 hover:shadow-subtle',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
            )}
          >
            {body}
          </Link>
        ) : (
          <div key={tile.key} className={shell}>
            {body}
          </div>
        );
      })}
    </div>
  );
}
