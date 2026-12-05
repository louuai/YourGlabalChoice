import { getTranslations } from 'next-intl/server';
import { CheckCircle2, FileX2, Stamp, GitCommitHorizontal, UserPlus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ActivityEvent, ActivityKind } from '@/features/admin/operations';
import type { Locale } from '@/i18n/routing';

/**
 * RECENT ACTIVITY
 *
 * "What changed since I last looked." Deliberately compact — this is context,
 * not a work queue, so it sits beside the priority list rather than competing
 * with it for width.
 *
 * Each row links to the object it describes, so the feed doubles as a set of
 * shortcuts back into recent work.
 *
 * See `operations.ts` for why these events are derived from record state
 * rather than read from `audit_logs`, and what that costs — notably that no
 * actor can be named. Nothing here claims one.
 */
const KIND_ICON: Record<ActivityKind, LucideIcon> = {
  document_approved: CheckCircle2,
  document_rejected: FileX2,
  letter_issued: Stamp,
  stage_changed: GitCommitHorizontal,
  student_added: UserPlus,
};

const KIND_TONE: Record<ActivityKind, string> = {
  document_approved: 'text-muted-foreground',
  document_rejected: 'text-destructive',
  letter_issued: 'text-gold-deep',
  stage_changed: 'text-accent',
  student_added: 'text-muted-foreground',
};

export async function ActivityFeed({
  events,
  locale,
}: {
  events: ActivityEvent[];
  locale: Locale;
}) {
  const t = await getTranslations('crm');

  return (
    <Card variant="surface" padding="none" className="flex flex-col overflow-hidden">
      <header className="border-b border-border px-5 py-4">
        <h2 className="text-sm font-semibold">{t('activity.title')}</h2>
      </header>

      {events.length === 0 ? (
        <p className="px-5 py-10 text-center text-xs text-muted-foreground">
          {t('activity.empty')}
        </p>
      ) : (
        <ol className="flex flex-col">
          {events.map((event, index) => {
            const Icon = KIND_ICON[event.kind];
            return (
              <li key={event.id} className="relative flex gap-3 px-5 py-3.5">
                {/* Connector, drawn between dots rather than through them. */}
                {index < events.length - 1 && (
                  <span
                    aria-hidden
                    className="absolute bottom-0 start-[2.05rem] top-9 w-px bg-border"
                  />
                )}

                <span
                  aria-hidden
                  className={cn(
                    'relative z-10 mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-border bg-card',
                    KIND_TONE[event.kind],
                  )}
                >
                  <Icon className="size-3" />
                </span>

                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium">
                    {event.kind === 'stage_changed' && event.stage
                      ? t('activity.kind.stage_changed', { stage: t(`stage.${event.stage}`) })
                      : t(`activity.kind.${event.kind}`)}
                  </p>

                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    <Link href={event.href} className="underline-offset-4 hover:underline">
                      {event.studentName}
                    </Link>
                    {event.detail && <span> · {event.detail}</span>}
                  </p>

                  {/* A rejection without its reason is an unanswerable email. */}
                  {event.reason && (
                    <p className="mt-1 line-clamp-2 text-2xs leading-relaxed text-muted-foreground">
                      {event.reason}
                    </p>
                  )}

                  <time
                    dateTime={event.at}
                    className="mt-1 block text-2xs uppercase tracking-[0.06em] text-muted-foreground/80"
                  >
                    {formatRelative(event.at, locale)}
                  </time>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}
