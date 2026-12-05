import { getTranslations } from 'next-intl/server';
import { Check, Circle, CircleDot, X } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { cn } from '@/lib/utils';
import type { DocumentSibling } from '@/lib/data/types';

/**
 * THE STUDENT'S OTHER DOCUMENTS
 *
 * Lets a reviewer work a whole case without going back to a list. Every
 * sibling arrives in the same `getById` call — no query per row.
 *
 * The glyph carries the state and the badge text repeats it, so the rail is
 * readable in greyscale and to a screen reader:
 *
 *   ✓ approved   ✕ rejected   ● pending   ○ current
 *
 * The current document is marked `aria-current="page"` and is not a link to
 * itself.
 */
const GLYPH = {
  approved: Check,
  rejected: X,
  pending: CircleDot,
} as const;

const TONE = {
  approved: 'text-muted-foreground',
  rejected: 'text-destructive',
  pending: 'text-gold-deep',
} as const;

export async function DocumentRail({
  siblings,
  currentId,
}: {
  siblings: DocumentSibling[];
  currentId: string;
}) {
  const t = await getTranslations('crm');

  if (siblings.length <= 1) return null;

  const position = siblings.findIndex((d) => d.id === currentId) + 1;

  return (
    <nav aria-label={t('rail.title')} className="flex flex-col gap-3">
      <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        {t('rail.position', { index: position, total: siblings.length })}
      </p>

      <ol className="flex flex-col gap-0.5">
        {siblings.map((sibling) => {
          const current = sibling.id === currentId;
          const Icon = current ? Circle : GLYPH[sibling.status];

          const body = (
            <>
              <Icon
                aria-hidden
                className={cn(
                  'size-3.5 shrink-0',
                  current ? 'text-accent' : TONE[sibling.status],
                )}
              />
              <span className="min-w-0 flex-1 truncate">{t(`documentKind.${sibling.kind}`)}</span>
              <span className="sr-only">{t(`documentStatus.${sibling.status}`)}</span>
            </>
          );

          const shell =
            'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors';

          return (
            <li key={sibling.id}>
              {current ? (
                <span
                  aria-current="page"
                  className={cn(shell, 'bg-secondary font-medium text-foreground')}
                >
                  {body}
                </span>
              ) : (
                <Link
                  href={`${routes.admin.documents}/${sibling.id}`}
                  className={cn(
                    shell,
                    'text-muted-foreground hover:bg-secondary/70 hover:text-foreground',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  )}
                >
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
