import { useTranslations } from 'next-intl';
import { ArrowRight, Instagram, Mail } from 'lucide-react';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { Button } from '@/components/ui/button';
import { MeshBackground, Reveal } from '@/components/motion';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { publishedSocial, siteConfig } from '@/config/site';

/**
 * THE CLOSER
 *
 * Full-bleed navy, one headline, two actions, nothing else. Every competing
 * element was removed on purpose — this is the last thing a visitor reads and
 * it should ask exactly one question.
 */
export function CtaSection() {
  const t = useTranslations('home.cta');

  /*
   * The agency names Instagram direct messages as the channel it prefers, and
   * the button's own label says so in all four languages. It used to point at
   * the contact form — a label promising one thing and a link doing another is
   * the kind of small lie a visitor notices immediately.
   *
   * If the profile is ever unpublished in `config/site.ts` the button falls
   * back to the contact page rather than rendering a dead link.
   */
  const instagram = publishedSocial().find((profile) => profile.id === 'instagram');

  return (
    <Section tone="default" spacing="md" overflow="visible">
      <Container>
        <Reveal blur>
          <div className="relative isolate overflow-hidden rounded-4xl bg-surface-inverse px-8 py-20 text-center text-white md:px-16 md:py-28">
            <MeshBackground tone="dark" />
            <div aria-hidden className="bg-grid-dark mask-radial-soft absolute inset-0" />
            <div aria-hidden className="bg-grain pointer-events-none absolute inset-0 opacity-25" />

            <div className="relative mx-auto flex max-w-3xl flex-col items-center gap-8">
              <h2 className="text-display-lg text-white">
                {t('titleLead')}{' '}
                <span className="accent-serif text-gradient-gold">{t('titleEmphasis')}</span>
              </h2>

              <p className="max-w-xl text-lg leading-[1.65] text-white/60">{t('subtitle')}</p>

              <div className="flex flex-col gap-3 sm:flex-row">
                <Button asChild variant="onDark" size="xl">
                  <Link href={routes.apply}>
                    {t('primary')}
                    <ArrowRight className="transition-transform duration-300 group-hover/button:translate-x-0.5 rtl:rotate-180" />
                  </Link>
                </Button>
                <Button asChild variant="outlineOnDark" size="xl">
                  {instagram ? (
                    <a href={instagram.url} target="_blank" rel="noreferrer noopener">
                      <Instagram aria-hidden />
                      {t('secondary')}
                    </a>
                  ) : (
                    <Link href={routes.contact}>{t('secondary')}</Link>
                  )}
                </Button>
              </div>

              <a
                href={`mailto:${siteConfig.contact.email.value}`}
                className="inline-flex items-center gap-2 text-sm text-white/60 transition-colors hover:text-white"
              >
                <Mail className="size-4" />
                {siteConfig.contact.email.value}
              </a>
            </div>
          </div>
        </Reveal>
      </Container>
    </Section>
  );
}
