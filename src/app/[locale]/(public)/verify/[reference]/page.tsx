import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { BadgeCheck, Ban, HelpCircle } from 'lucide-react';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { siteConfig } from '@/config/site';
import { getRepositories, usingMockData } from '@/lib/data';
import { formatDate } from '@/lib/format';
import { buildMetadata } from '@/lib/seo';
import { cn } from '@/lib/utils';
import type { Locale } from '@/i18n/routing';
import type { PublicVerification } from '@/lib/data/types';

/**
 * PUBLIC LETTER VERIFICATION
 *
 * Reached by scanning the QR code on an admission letter, or by typing the
 * reference into /verify. Anonymous — no session, no account.
 *
 * WHAT IT DELIBERATELY DOES NOT DO
 *  · No email, passport number, date of birth, phone, agency, document or
 *    internal identifier is fetched, let alone rendered. The repository
 *    returns a narrow `PublicVerification` shape and there is nothing else in
 *    scope to leak.
 *  · It does not distinguish "no such reference" from "reference belongs to a
 *    draft". Both return NOT FOUND, so the page cannot be used to confirm
 *    which references exist.
 *  · It is `noIndex`. A verification result is not something search engines
 *    should hold a copy of.
 *
 * The student's name IS shown. A verifier holding the paper letter needs to
 * confirm it matches the document in their hand — that is the entire purpose
 * — and they already have it.
 */
export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'verify' });
  return buildMetadata({ locale, path: '/verify', title: t('title'), noIndex: true });
}

export default async function VerifyReferencePage({
  params,
}: {
  params: Promise<{ locale: Locale; reference: string }>;
}) {
  const { locale, reference } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('verify');

  // Repositories throw when nothing is configured. A public page must degrade
  // to an honest message rather than a stack trace.
  let result: PublicVerification = { status: 'not_found' };
  let unavailable = false;

  try {
    result = await getRepositories().letters.verify(reference);
  } catch {
    unavailable = !usingMockData;
  }

  if (unavailable) {
    return (
      <VerifyShell>
        <StateCard
          tone="neutral"
          icon={HelpCircle}
          title={t('states.unavailableTitle')}
          body={t('states.unavailableBody')}
        />
      </VerifyShell>
    );
  }

  if (result.status === 'not_found') {
    return (
      <VerifyShell>
        <StateCard
          tone="neutral"
          icon={HelpCircle}
          title={t('states.notFoundTitle')}
          body={t('states.notFoundBody')}
        />
        <RetryLink label={t('states.tryAnother')} />
      </VerifyShell>
    );
  }

  const revoked = result.status === 'revoked';

  return (
    <VerifyShell>
      <StateCard
        tone={revoked ? 'destructive' : 'success'}
        icon={revoked ? Ban : BadgeCheck}
        title={revoked ? t('states.revokedTitle') : t('states.validTitle')}
        body={revoked ? t('states.revokedBody') : t('states.validBody')}
      />

      <Card variant="surface" padding="lg" className="w-full">
        <dl className="flex flex-col divide-y divide-border">
          <Row label={t('fields.reference')} value={result.reference} mono />
          <Row label={t('fields.student')} value={result.studentName} />
          <Row label={t('fields.university')} value={result.university} />
          {result.programName && <Row label={t('fields.program')} value={result.programName} />}
          {result.academicYear && (
            <Row label={t('fields.academicYear')} value={result.academicYear} />
          )}
          <Row
            label={t('fields.issued')}
            value={result.issuedAt ? formatDate(result.issuedAt, locale) : '—'}
          />
          <Row label={t('fields.issuer')} value={result.issuer} />
        </dl>
      </Card>

      <p className="max-w-prose text-center text-xs leading-relaxed text-muted-foreground">
        {t('states.footerNote', { organisation: siteConfig.name })}
      </p>
    </VerifyShell>
  );
}

/* -------------------------------------------------------------------------- */

function VerifyShell({ children }: { children: React.ReactNode }) {
  return (
    <Section spacing="md">
      <Container width="prose">
        <div className="flex flex-col items-center gap-6">{children}</div>
      </Container>
    </Section>
  );
}

/**
 * The verdict, stated once and unmistakably. Colour alone never carries the
 * meaning — the icon and the wording both say it, so it survives a monochrome
 * print and a colour-blind reader.
 */
function StateCard({
  tone,
  icon: Icon,
  title,
  body,
}: {
  tone: 'success' | 'destructive' | 'neutral';
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  body: string;
}) {
  const tones = {
    success: 'border-success/30 bg-success/8 text-success',
    destructive: 'border-destructive/30 bg-destructive/8 text-destructive',
    neutral: 'border-border bg-secondary text-muted-foreground',
  } as const;

  return (
    <div className="flex w-full flex-col items-center gap-4 text-center">
      <span
        className={cn(
          'inline-flex size-14 items-center justify-center rounded-2xl border',
          tones[tone],
        )}
      >
        <Icon aria-hidden className="size-6" />
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="text-display-xs">{title}</h1>
        <p className="max-w-prose text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex flex-col gap-1 py-3.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
      <dt className="text-2xs font-semibold uppercase text-muted-foreground">{label}</dt>
      <dd className={cn('text-sm sm:text-end', mono && 'tabular font-mono text-xs')}>{value}</dd>
    </div>
  );
}

function RetryLink({ label }: { label: string }) {
  return (
    <Button asChild variant="outline">
      <Link href={routes.verify}>{label}</Link>
    </Button>
  );
}
