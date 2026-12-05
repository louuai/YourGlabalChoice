import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ArrowLeft, ArrowRight, Building2, FileText, ShieldCheck, Stamp, User } from 'lucide-react';
import { Send } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CrmSection, CrmField } from '@/components/dashboard/crm-section';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { siteConfig } from '@/config/site';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { formatDate } from '@/lib/format';
import { absoluteUrl } from '@/lib/utils';
import { LetterPreview } from '@/features/letters/components/letter-preview';
import { LetterPreviewSwitch } from '@/features/letters/components/letter-preview-switch';
import { LetterActions } from '@/features/letters/components/letter-actions';
import { LetterDelivery } from '@/features/letters/components/letter-delivery';
import { isEmailConfigured } from '@/lib/email';
import type { Locale } from '@/i18n/routing';
import type { LetterStatus } from '@/types';

export const dynamic = 'force-dynamic';

const statusTone: Record<LetterStatus, 'neutral' | 'success' | 'destructive'> = {
  draft: 'neutral',
  issued: 'success',
  revoked: 'destructive',
};

/**
 * ADMIN — LETTER DETAIL
 *
 * The preview is the point of the screen: an admin should see exactly what
 * the student receives before issuing anything.
 *
 * The verification reference is shown here and only here. It is withheld from
 * the list view and from every other screen, because it is the one value that
 * makes a verification link work — a reference visible in a table would end up
 * in screenshots and support threads.
 */
export default async function AdminLetterDetailPage({
  params,
}: {
  params: Promise<{ locale: Locale; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const user = await requireRole('admin');
  const repos = getRepositories();
  const detail = await repos.letters.getById(repositoryContext(user), id);

  if (!detail) notFound();

  const t = await getTranslations('crm');
  const { letter, student, agency, application, verificationReference } = detail;

  /**
   * The returned signed document, if the admin has recorded one.
   *
   * Minted here rather than in the client component: the URL is short-lived
   * and per-request, and the storage path it resolves never leaves the server.
   * Null in mock mode and whenever storage is unreachable, which the viewer
   * states plainly rather than rendering a broken frame.
   */
  const signedLetterUrl = letter.signed_storage_path
    ? await repos.letters.signedLetterUrl(repositoryContext(user), letter.id)
    : null;

  const verificationUrl = verificationReference
    ? absoluteUrl(`/verify/${verificationReference}`)
    : null;

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="-ms-2 mb-4">
        <Link href={routes.admin.letters}>
          <ArrowLeft aria-hidden className="rtl:rotate-180" />
          {t('letters.backToList')}
        </Link>
      </Button>

      <MockDataNotice />

      {/* ---- header ------------------------------------------------------ */}
      <Card variant="surface" padding="lg" className="mb-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-medium tracking-[-0.02em] md:text-3xl">
                {student.full_name}
              </h1>
              <span className="tabular font-mono text-xs text-muted-foreground">
                {letter.reference}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={statusTone[letter.status]} size="sm">
                {t(`letterStatus.${letter.status}`)}
              </Badge>
              <Badge variant="outline" size="sm">{application.reference}</Badge>
              {agency && <Badge variant="neutral" size="sm">{agency.name}</Badge>}
            </div>
          </div>

          <Button asChild variant="outline" size="sm">
            <Link href={`/admin/applications/${application.id}`}>
              {t('letters.openApplication')}
              <ArrowRight aria-hidden className="rtl:rotate-180" />
            </Link>
          </Button>
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* ---- preview --------------------------------------------------- */}
        <div className="xl:col-span-7">
          <CrmSection title={t('letters.previewTitle')} icon={FileText}>
            {/*
              The generated preview and the document the student actually
              returned share this panel. The switch appears only once the
              signed file exists — see LetterPreviewSwitch.

              The signed URL is minted here, server-side, per request, and only
              after the repository confirmed this caller may see the letter.
              `signed_storage_path` never crosses to the client.
            */}
            <LetterPreviewSwitch
              signedUrl={signedLetterUrl?.url ?? null}
              signedFileName={letter.signed_file_name}
              signedMimeType={letter.signed_mime_type}
              notice={t('letters.previewNotice')}
              preview={
                <LetterPreview
                  detail={detail}
                  locale={locale}
                  verificationUrl={verificationUrl}
                />
              }
            />
          </CrmSection>
        </div>

        {/* ---- side panels ----------------------------------------------- */}
        <div className="flex flex-col gap-6 xl:col-span-5">
          <CrmSection title={t('detail.studentSummary')} icon={User}>
            <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
              <CrmField label={t('columns.student')} value={student.full_name} />
              <CrmField label={t('detail.nationality')} value={student.nationality} />
              <CrmField label={t('columns.source')} value={t(`source.${student.source}`)} />
              <CrmField label={t('columns.agency')} value={agency?.name ?? null} />
            </dl>
          </CrmSection>

          <CrmSection title={t('letters.university')} icon={Building2}>
            <dl className="flex flex-col gap-4">
              <CrmField label={t('letters.institution')} value={siteConfig.university.name} />
              <CrmField
                label={t('letters.location')}
                value={`${siteConfig.university.city}, ${siteConfig.university.country}`}
              />
              <CrmField label={t('letters.issuer')} value={siteConfig.name} />
            </dl>
          </CrmSection>

          <CrmSection title={t('letters.letterInfo')} icon={Stamp}>
            <dl className="flex flex-col gap-4">
              <CrmField label={t('columns.reference')} value={letter.reference} mono />
              <CrmField label={t('columns.status')} value={t(`letterStatus.${letter.status}`)} />
              <CrmField label={t('detail.academicYear')} value={letter.academic_year} />
              <CrmField
                label={t('columns.issued')}
                value={letter.issued_at ? formatDate(letter.issued_at, locale) : null}
              />
              <CrmField
                label={t('letters.revokedAt')}
                value={letter.revoked_at ? formatDate(letter.revoked_at, locale) : null}
              />
            </dl>
          </CrmSection>

          <CrmSection title={t('letters.verification')} icon={ShieldCheck}>
            {verificationReference ? (
              <div className="flex flex-col gap-4">
                <dl className="flex flex-col gap-4">
                  <CrmField
                    label={t('letters.verificationReference')}
                    value={verificationReference}
                    mono
                  />
                </dl>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t('letters.verificationNotice')}
                </p>
                {/*
                  States plainly what a verified reference means. The letter is
                  RECORDED in the system — that is a weaker and different claim
                  from digitally signed, and the wording must not blur the two.
                */}
                <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                  {t('letters.verificationMeaning')}
                </p>
                <Button asChild variant="outline" size="sm">
                  <a href={`/${locale}/verify/${verificationReference}`} target="_blank" rel="noreferrer">
                    {t('letters.openPublicPage')}
                  </a>
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted-foreground">
                  {letter.status === 'draft'
                    ? t('letters.verificationPending')
                    : t('letters.verificationRevoked')}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {letter.status === 'draft'
                    ? t('letters.draftNotPublic')
                    : t('letters.revokedNotPublic')}
                </p>
              </div>
            )}
          </CrmSection>

          <CrmSection title={t('delivery.title')} icon={Send}>
            <LetterDelivery
              letterId={letter.id}
              status={letter.status}
              recipientEmail={student.email}
              printHref={`/${locale}/admin/letters/${letter.id}/print`}
              docxHref={`/api/letters/${letter.id}/docx`}
              signedUrl={signedLetterUrl?.url ?? null}
              signedFileName={letter.signed_file_name}
              emailConfigured={isEmailConfigured}
            />
          </CrmSection>

          <CrmSection title={t('detail.actions')} icon={ArrowRight}>
            <LetterActions letterId={letter.id} status={letter.status} />
          </CrmSection>
        </div>
      </div>
    </>
  );
}
