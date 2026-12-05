import { useTranslations } from 'next-intl';
import { Award, Compass, FileStack, Plane, StampIcon } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { SectionHeading } from '@/components/shared/section-heading';
import { Card } from '@/components/ui/card';
import { Reveal, Stagger, StaggerItem, Spotlight } from '@/components/motion';
import { cn } from '@/lib/utils';
import { valueProps } from '@/config/content';

const icons: Record<string, LucideIcon> = {
  compass: Compass,
  files: FileStack,
  visa: StampIcon,
  plane: Plane,
  award: Award,
};

/**
 * WHY CHOOSE US — a bento grid rather than a 2×2 of identical cards.
 * Uneven cell widths give the eye somewhere to start and stop it reading as a
 * feature checklist. The `span` lives in the data, so re-weighting the grid is
 * a content edit.
 */
export function WhySection() {
  const t = useTranslations();

  return (
    <Section tone="sunken" spacing="md">
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow={t('home.why.eyebrow')}
            title={
              <>
                {t('home.why.titleLead')}{' '}
                <span className="accent-serif text-primary">{t('home.why.titleEmphasis')}</span>
              </>
            }
            description={t('home.why.subtitle')}
            size="lg"
            className="max-w-3xl"
          />
        </Reveal>

        <Stagger className="mt-16 grid gap-5 lg:grid-cols-12" stagger={0.1}>
          {valueProps.map((item) => {
            const Icon = icons[item.icon] ?? Compass;
            const feature = 'feature' in item && item.feature;

            return (
              <StaggerItem key={item.id} className={item.span}>
                <Spotlight className="h-full rounded-2xl">
                  <Card
                    variant="premium"
                    padding="lg"
                    className={cn(
                      'h-full',
                      feature && 'bg-primary text-white hover:border-gold/30',
                    )}
                  >
                    <span
                      className={cn(
                        'mb-7 inline-flex size-12 items-center justify-center rounded-2xl',
                        feature ? 'bg-white/10 text-gold' : 'bg-accent-soft text-accent',
                      )}
                    >
                      <Icon className="size-5" />
                    </span>
                    <h3
                      className={cn(
                        'mb-3 text-xl font-medium tracking-[-0.02em] md:text-2xl',
                        feature && 'text-white',
                      )}
                    >
                      {t(item.titleKey)}
                    </h3>
                    <p
                      className={cn(
                        'max-w-lg leading-relaxed',
                        feature ? 'text-white/60' : 'text-muted-foreground',
                      )}
                    >
                      {t(item.bodyKey)}
                    </p>
                  </Card>
                </Spotlight>
              </StaggerItem>
            );
          })}
        </Stagger>
      </Container>
    </Section>
  );
}
