import { getTranslations } from 'next-intl/server';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { StageBadge } from '@/components/dashboard/stage-badge';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Locale } from '@/i18n/routing';
import type { ApplicationStage, Student, StudentSource } from '@/types';

/**
 * What the header is allowed to know.
 *
 * Explicitly NOT the whole `Student`. The record carries `passport_number`,
 * `date_of_birth`, `phone` and `profile_id`; none belongs on this screen, and
 * a component that never receives them cannot leak them — including into the
 * React Server Components payload, which serialises props.
 */
export type StudentHeaderView = {
  fullName: string;
  email: string;
  nationality: string | null;
  source: StudentSource;
  status: ApplicationStage;
  createdAt: string;
  updatedAt: string;
  agencyName: string | null;
};

export function toStudentHeaderView(
  student: Student,
  agencyName: string | null,
): StudentHeaderView {
  return {
    fullName: student.full_name,
    email: student.email,
    nationality: student.nationality,
    source: student.source,
    status: student.status,
    createdAt: student.created_at,
    updatedAt: student.updated_at,
    agencyName,
  };
}

/**
 * STUDENT IDENTITY HEADER
 *
 * Establishes who this case is about, then gets out of the way. An operations
 * screen, not a profile page — so no cover image, no large avatar, no vanity
 * metrics. The name is the largest thing on screen and everything else is
 * supporting metadata at one size down.
 *
 * WHAT IS NOT HERE, DELIBERATELY
 *
 * No passport number, no date of birth. Both exist on the record and neither
 * belongs on a screen that gets opened dozens of times a day and screenshotted
 * into support threads. Identity data should require an explicit reveal with
 * its own audit trail — a later sprint's work, not a default.
 *
 * Email is shown because contacting the student is a routine part of running
 * the case, and it is the one contact field an admin reaches for constantly.
 */
export async function StudentHeader({
  student,
  applicationReference,
  locale,
  actions,
  className,
}: {
  student: StudentHeaderView;
  applicationReference: string | null;
  locale: Locale;
  /** Action bar, rendered right-aligned on wide screens and below on narrow. */
  actions?: React.ReactNode;
  className?: string;
}) {
  const t = await getTranslations('crm');

  const initials = student.fullName
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('')
    .toUpperCase();

  return (
    <Card variant="surface" padding="lg" className={cn('overflow-hidden', className)}>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 gap-4">
          <Avatar className="hidden size-12 shrink-0 sm:flex">
            <AvatarFallback className="bg-primary/8 text-sm font-semibold text-primary">
              {initials}
            </AvatarFallback>
          </Avatar>

          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="truncate text-2xl font-medium tracking-[-0.02em] md:text-3xl">
                {student.fullName}
              </h1>
              <a
                href={`mailto:${student.email}`}
                className="w-fit truncate text-sm text-accent underline-offset-4 hover:underline"
              >
                {student.email}
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <StageBadge stage={student.status} size="sm" />
              <Badge variant={student.source === 'direct' ? 'accent' : 'neutral'} size="sm">
                {t(`source.${student.source}`)}
              </Badge>
              {student.agencyName && (
                <Badge variant="outline" size="sm">
                  {student.agencyName}
                </Badge>
              )}
              {applicationReference && (
                <span className="tabular font-mono text-xs text-muted-foreground">
                  {applicationReference}
                </span>
              )}
            </div>

            <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
              <div className="flex gap-1.5">
                <dt>{t('columns.created')}</dt>
                <dd className="text-foreground">{formatDate(student.createdAt, locale)}</dd>
              </div>
              <div className="flex gap-1.5">
                <dt>{t('columns.updated')}</dt>
                <dd className="text-foreground">{formatDate(student.updatedAt, locale)}</dd>
              </div>
              <div className="flex gap-1.5">
                <dt>{t('detail.nationality')}</dt>
                <dd className="text-foreground">{student.nationality ?? '—'}</dd>
              </div>
            </dl>
          </div>
        </div>

        {actions && <div className="shrink-0">{actions}</div>}
      </div>
    </Card>
  );
}
