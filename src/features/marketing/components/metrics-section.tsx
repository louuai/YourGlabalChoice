import { useTranslations } from 'next-intl';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { SectionHeading } from '@/components/shared/section-heading';
import { Stat } from '@/components/shared/stat';
import { Reveal, Stagger, StaggerItem } from '@/components/motion';
import { published, statistics } from '@/config/content';

/**
 * STATISTICS
 *
 * Renders nothing today, on purpose.
 *
 * Every figure this section used to display was invented during design. They
 * now sit in `statistics` in src/config/content.ts marked `pending`, and
 * `published()` filters them out — so the band self-hides rather than
 * displaying zeros or placeholders.
 *
 * The moment the client verifies even one figure, this section appears in the
 * page with no other change required.
 */
export function MetricsSection() {
  const t = useTranslations();
  const figures = published(statistics);

  if (figures.length === 0) return null;

  return (
    <Section tone="sunken" spacing="md">
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow={t('home.metrics.eyebrow')}
            title={
              <>
                {t('home.metrics.titleLead')}{' '}
                <span className="accent-serif text-primary">
                  {t('home.metrics.titleEmphasis')}
                </span>
              </>
            }
            description={t('home.metrics.subtitle')}
            align="center"
            size="lg"
            className="mx-auto max-w-3xl"
          />
        </Reveal>

        <Stagger
          className="mt-16 grid grid-cols-2 gap-x-8 gap-y-14 lg:grid-cols-4"
          stagger={0.12}
        >
          {figures.map((figure) => (
            <StaggerItem key={figure.id} className="text-center">
              <Stat
                value={figure.value}
                suffix={figure.suffix}
                decimals={figure.decimals}
                label={t(figure.labelKey)}
                size="lg"
                className="items-center"
              />
            </StaggerItem>
          ))}
        </Stagger>
      </Container>
    </Section>
  );
}
