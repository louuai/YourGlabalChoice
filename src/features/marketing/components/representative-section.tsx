import { useTranslations } from 'next-intl';
import Image from 'next/image';
import { ArrowRight, Stamp } from 'lucide-react';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { SectionHeading } from '@/components/shared/section-heading';
import { Button } from '@/components/ui/button';
import { Reveal, Stagger, StaggerItem, Parallax } from '@/components/motion';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { media } from '@/config/media';
import { siteConfig } from '@/config/site';
import { mandatePoints } from '@/config/content';

/**
 * OFFICIAL REPRESENTATIVE
 *
 * The single most important claim on the site, so it gets its own band rather
 * than becoming a bullet somewhere. The mandate image is deliberately tall and
 * the seal card overlaps it — the composition is meant to feel like a document
 * being shown to you, not a stock photo.
 */
export function RepresentativeSection() {
  const t = useTranslations('home.representative');
  // Data keys are absolute, so the bento/point loops need an unscoped lookup.
  const tAbs = useTranslations();

  return (
    <Section tone="default" spacing="md">
      <Container>
        <div className="grid gap-14 lg:grid-cols-12 lg:gap-16">
          {/* visual */}
          <Reveal direction="right" className="lg:col-span-5">
            <Parallax speed={0.05}>
              <div className="relative">
                {/* 9/16, matching the file — see src/config/media.ts. Capped
                    so a tall image does not out-run the text beside it. */}
                <div className="frame frame-tint mx-auto aspect-[9/16] w-full max-w-[20rem] shadow-premium lg:max-w-[22rem]">
                  <Image
                    src={media.bridge.src}
                    alt={t('imageAlt')}
                    fill
                    sizes="(max-width: 1024px) 80vw, 22rem"
                    className="object-cover"
                  />
                </div>

                <div className="glass-panel absolute -bottom-6 -end-4 flex items-center gap-3.5 rounded-2xl px-5 py-4 sm:-end-8">
                  <span className="inline-flex size-11 items-center justify-center rounded-xl bg-gold-soft">
                    <Stamp className="size-5 text-gold-deep" />
                  </span>
                  <div className="leading-tight">
                    <p className="text-sm font-medium">{t('sealTitle')}</p>
                    {/*
                     * The two ends of the bridge, as proper nouns — they need
                     * no translation and they say the thing concretely. It
                     * read "China · China" for a moment, because both halves
                     * came from the same object after the rebrand.
                     */}
                    <p className="mt-0.5 text-2xs text-muted-foreground">
                      {siteConfig.contact.address.value} · {siteConfig.university.country}
                    </p>
                  </div>
                </div>
              </div>
            </Parallax>
          </Reveal>

          {/* copy */}
          <div className="flex flex-col justify-center lg:col-span-6 lg:col-start-7">
            <Reveal>
              <SectionHeading
                eyebrow={t('eyebrow')}
                title={
                  <>
                    {t('titleLead')}{' '}
                    <span className="accent-serif text-gradient-gold">{t('titleEmphasis')}</span>{' '}
                    {t('titleTail')}
                  </>
                }
                description={t('body')}
                size="lg"
              />
            </Reveal>

            <Stagger className="mt-12 flex flex-col" stagger={0.1}>
              {mandatePoints.map((point) => (
                <StaggerItem
                  key={point.id}
                  className="border-t border-border py-6 first:border-t-0 first:pt-0"
                >
                  <div className="flex gap-5">
                    <span className="tabular pt-0.5 text-2xs font-semibold text-gold">
                      {String(point.id).padStart(2, '0')}
                    </span>
                    <div className="flex flex-col gap-1.5">
                      <h3 className="text-lg font-medium tracking-[-0.02em]">
                        {tAbs(point.titleKey)}
                      </h3>
                      <p className="max-w-lg leading-relaxed text-muted-foreground">
                        {tAbs(point.bodyKey)}
                      </p>
                    </div>
                  </div>
                </StaggerItem>
              ))}
            </Stagger>

            <Reveal delay={0.1} className="mt-10">
              <Button asChild variant="outline" size="lg">
                <Link href={routes.about}>
                  {t('cta')}
                  <ArrowRight className="rtl:rotate-180" />
                </Link>
              </Button>
            </Reveal>
          </div>
        </div>
      </Container>
    </Section>
  );
}
