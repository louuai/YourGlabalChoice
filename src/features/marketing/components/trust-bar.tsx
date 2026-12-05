import { useTranslations } from 'next-intl';
import { Container } from '@/components/shared/container';
import { Marquee } from '@/components/motion';
import { trustStatements } from '@/config/content';

/**
 * What the organisation does — set as a slow marquee.
 *
 * This strip previously carried "World Directory of Medical Schools",
 * "ECFMG-eligible institution" and similar. None was verified, and each
 * implied a third-party certification a student or embassy could check.
 * Replaced with statements about the service itself, which imply no
 * endorsement and are true by construction.
 *
 * Real accreditations belong in `accreditations` in src/config/content.ts,
 * with documentary evidence, and will render here once present.
 */
export function TrustBar() {
  const t = useTranslations();

  return (
    <section aria-label={t('home.trust.title')} className="border-y border-border bg-surface-sunken py-12">
      <Container className="flex flex-col gap-8">
        <p className="text-center text-2xs font-semibold uppercase text-muted-foreground">
          {t('home.trust.title')}
        </p>
        <Marquee>
          {trustStatements.map((key) => (
            <span
              key={key}
              className="flex items-center gap-3.5 whitespace-nowrap text-sm font-medium text-subtle-foreground"
            >
              <span aria-hidden className="size-1 rounded-full bg-gold" />
              {t(key)}
            </span>
          ))}
        </Marquee>
      </Container>
    </section>
  );
}
