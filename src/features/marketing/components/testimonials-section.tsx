import { useTranslations } from 'next-intl';
import { Quote } from 'lucide-react';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { SectionHeading } from '@/components/shared/section-heading';
import { Card } from '@/components/ui/card';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Reveal, Stagger, StaggerItem } from '@/components/motion';
import { initials } from '@/lib/utils';
import { published, testimonials } from '@/config/content';

/**
 * STUDENT STORIES
 *
 * Renders nothing today, on purpose.
 *
 * Sprint 2 shipped three testimonials with invented names, countries, years of
 * study and quotes. Attributing fabricated words to a student who does not
 * exist was the most damaging thing on this site, so they are gone.
 *
 * The layout survives intact — featured quote plus two supporting — and
 * returns as soon as `testimonials` in src/config/content.ts holds real
 * entries. Each one requires the student's written consent, recorded in
 * `consentReference`, before it is marked verified.
 */
export function TestimonialsSection() {
  const t = useTranslations();
  const entries = published(testimonials);

  if (entries.length === 0) return null;

  const [featured, ...supporting] = entries;
  if (!featured) return null;

  return (
    <Section tone="default" spacing="md">
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow={t('home.testimonials.eyebrow')}
            title={
              <>
                {t('home.testimonials.titleLead')}{' '}
                <span className="accent-serif text-primary">
                  {t('home.testimonials.titleEmphasis')}
                </span>
              </>
            }
            size="lg"
            className="max-w-3xl"
          />
        </Reveal>

        <div className="mt-16 grid gap-5 lg:grid-cols-12">
          <Reveal className="lg:col-span-7">
            <Card
              variant="premium"
              padding="xl"
              className="flex h-full flex-col justify-between gap-10 bg-primary text-white hover:border-gold/30"
            >
              <Quote aria-hidden className="size-9 text-gold" />
              <blockquote className="text-2xl leading-[1.45] tracking-[-0.02em] md:text-[1.75rem]">
                {featured.quote}
              </blockquote>
              <footer className="flex items-center gap-3.5 border-t border-white/12 pt-7">
                <Avatar className="size-11 ring-white/15">
                  <AvatarFallback className="bg-white/10 text-white">
                    {initials(featured.name)}
                  </AvatarFallback>
                </Avatar>
                <div className="leading-tight">
                  <p className="font-medium">{featured.name}</p>
                  <p className="mt-0.5 text-sm text-white/55">
                    {featured.country} · {featured.detail}
                  </p>
                </div>
              </footer>
            </Card>
          </Reveal>

          <Stagger className="flex flex-col gap-5 lg:col-span-5" stagger={0.12}>
            {supporting.map((item) => (
              <StaggerItem key={item.id} className="flex-1">
                <Card variant="premium" padding="lg" className="flex h-full flex-col gap-6">
                  <Quote aria-hidden className="size-6 text-accent/40" />
                  <blockquote className="flex-1 leading-relaxed">{item.quote}</blockquote>
                  <footer className="flex items-center gap-3 border-t border-border pt-5">
                    <Avatar className="size-9">
                      <AvatarFallback>{initials(item.name)}</AvatarFallback>
                    </Avatar>
                    <div className="leading-tight">
                      <p className="text-sm font-medium">{item.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.country} · {item.detail}
                      </p>
                    </div>
                  </footer>
                </Card>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      </Container>
    </Section>
  );
}
