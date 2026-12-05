import { useTranslations } from 'next-intl';
import { CheckCircle2 } from 'lucide-react';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { SectionHeading } from '@/components/shared/section-heading';
import { MeshBackground, Reveal, Stagger, StaggerItem } from '@/components/motion';
import { commitments } from '@/config/content';

/**
 * COMMITMENTS
 *
 * This band replaced the statistics band, which carried six invented figures
 * (students placed, countries, partner agencies, acceptance rate, letters
 * issued, years active).
 *
 * The substitution is deliberate rather than cosmetic: a commitment is
 * something the organisation controls and can be held to, whereas a statistic
 * is a measurement of the world that has to be true. Keeping the same navy
 * full-bleed treatment preserves the page's rhythm — the scroll still breaks
 * to dark exactly twice — while removing the exposure.
 */
export function CommitmentsSection() {
  const t = useTranslations();

  return (
    <Section tone="inverse" spacing="lg">
      <MeshBackground tone="dark" />
      <div aria-hidden className="bg-grid-dark mask-fade-b absolute inset-0" />
      <div aria-hidden className="bg-grain pointer-events-none absolute inset-0 opacity-25" />

      <Container className="relative">
        <Reveal>
          <SectionHeading
            eyebrow={t('home.commitments.eyebrow')}
            title={
              <>
                {t('home.commitments.titleLead')}{' '}
                <span className="accent-serif text-gradient-gold">
                  {t('home.commitments.titleEmphasis')}
                </span>
              </>
            }
            description={t('home.commitments.subtitle')}
            align="center"
            size="lg"
            tone="inverse"
            className="mx-auto max-w-3xl"
          />
        </Reveal>

        <Stagger
          className="mx-auto mt-16 grid max-w-5xl gap-x-10 gap-y-12 sm:grid-cols-2"
          stagger={0.1}
        >
          {commitments.map((item) => (
            <StaggerItem key={item.id} className="flex gap-4">
              <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-gold" />
              <div className="flex flex-col gap-2">
                <h3 className="text-lg font-medium tracking-[-0.02em] text-white">
                  {t(item.titleKey)}
                </h3>
                <p className="leading-relaxed text-white/60">{t(item.bodyKey)}</p>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      </Container>
    </Section>
  );
}
