import { getTranslations } from 'next-intl/server';
import { FlaskConical } from 'lucide-react';
import { usingMockData } from '@/lib/data';
import { cn } from '@/lib/utils';

/**
 * Renders only while the CRM is reading fixtures instead of a real database.
 *
 * Non-negotiable for this sprint: every number on these screens is a count of
 * invented rows. Showing them unlabelled would be exactly the fabricated-
 * statistics problem the marketing site spent Sprint 2.1 removing.
 *
 * Disappears by itself once Supabase is configured, because `usingMockData`
 * becomes false.
 */
export async function MockDataNotice({ className }: { className?: string }) {
  if (!usingMockData) return null;
  const t = await getTranslations('crm');

  return (
    <div
      role="status"
      className={cn(
        'mb-6 flex items-start gap-3 rounded-2xl border border-gold/30 bg-gold-soft px-4 py-3',
        className,
      )}
    >
      <FlaskConical aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-deep" />
      <p className="text-xs leading-relaxed text-foreground">
        <span className="font-semibold">{t('mockNoticeTitle')}</span>{' '}
        {t('mockNoticeBody')}
      </p>
    </div>
  );
}
