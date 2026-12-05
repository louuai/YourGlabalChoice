import { getTranslations } from 'next-intl/server';
import { Stamp, ShieldCheck, ArrowRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { formatDate } from '@/lib/format';
import type { Locale } from '@/i18n/routing';
import type { AdmissionLetter, ApplicationStage, LetterStatus } from '@/types';

const TONE: Record<LetterStatus, 'neutral' | 'success' | 'destructive'> = {
  draft: 'neutral',
  issued: 'success',
  revoked: 'destructive',
};

/**
 * ADMISSION LETTER, AS SEEN FROM THE CASE
 *
 * Three states, each with a different job:
 *
 *  · No letter — explain when one becomes possible rather than offering a
 *    button that would fail. A letter is prepared from an ADMITTED
 *    application, so before that the honest answer is "not yet", and the CTA
 *    is withheld rather than shown-and-refused.
 *  · Draft — prepared but not released. The student does not have this yet.
 *  · Issued — the document exists and its QR resolves.
 *
 * Actions link into the letter screens rather than duplicating issue/revoke
 * controls here. Those are consequential operations and belong on the letter's
 * own page, where the preview is visible beside them — issuing a document from
 * a summary card, without seeing what it says, is how the wrong letter goes
 * out.
 *
 * No legal or accreditation claim appears anywhere in this component.
 */
export async function LetterSection({
  letter,
  applicationStage,
  locale,
}: {
  letter: AdmissionLetter | null;
  applicationStage: ApplicationStage | null;
  locale: Locale;
}) {
  const t = await getTranslations('crm');

  if (!letter) {
    // `admitted` is the only stage a letter can be prepared from — the same
    // rule `createForApplication` enforces in the repository.
    const canPrepare = applicationStage === 'admitted';

    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm font-medium">{t('letterSection.noneTitle')}</p>
        <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">
          {canPrepare ? t('letterSection.noneReady') : t('letterSection.noneNotYet')}
        </p>
        {canPrepare && (
          <Button asChild size="sm" variant="outline">
            <Link href={routes.admin.letters}>
              <Stamp />
              {t('letterSection.prepare')}
            </Link>
          </Button>
        )}
      </div>
    );
  }

  const detailHref = `${routes.admin.letters}/${letter.id}`;

  return (
    <div className="flex flex-col gap-4">
      <dl className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-2xs font-semibold uppercase text-muted-foreground">
            {t('columns.status')}
          </dt>
          <dd>
            <Badge variant={TONE[letter.status]} size="sm">
              {t(`letterStatus.${letter.status}`)}
            </Badge>
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="text-2xs font-semibold uppercase text-muted-foreground">
            {t('columns.reference')}
          </dt>
          <dd className="tabular font-mono text-xs">{letter.reference}</dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="text-2xs font-semibold uppercase text-muted-foreground">
            {t('columns.issued')}
          </dt>
          <dd className="text-sm">
            {letter.issued_at ? formatDate(letter.issued_at, locale) : '—'}
          </dd>
        </div>
      </dl>

      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm" variant="outline">
          <Link href={detailHref}>
            {t('letterSection.view')}
            <ArrowRight aria-hidden className="rtl:rotate-180" />
          </Link>
        </Button>

        {/* Verification is reachable from the letter page, which is also the
            only screen that shows the reference. Linking straight to a public
            verification URL from here would mean rendering that reference in
            another place, which the privacy design deliberately avoids. */}
        {letter.status === 'issued' && (
          <Button asChild size="sm" variant="ghost">
            <Link href={detailHref}>
              <ShieldCheck />
              {t('letterSection.verify')}
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}
