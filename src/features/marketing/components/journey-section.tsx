'use client';

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { SectionHeading } from '@/components/shared/section-heading';
import { DrawLine, Reveal, Stagger, StaggerItem } from '@/components/motion';
import { media } from '@/config/media';
import { journeyStages } from '@/config/content';

/**
 * STUDENT JOURNEY
 *
 * The five stages, on a spine that draws itself as you scroll. The line is the
 * story: it literally advances with the reader, which is a better argument for
 * "you always know where you are" than any sentence could be.
 *
 * The per-stage durations that shipped in Sprint 2 ("48 hours", "2–4 weeks")
 * were invented, and a published timeline is a promise a student will hold you
 * to — for steps, like a consular appointment, this company does not control.
 * Set `showJourneyDurations` in src/config/content.ts once real figures exist.
 */
export function JourneySection() {
  const t = useTranslations();
  const timeline = useRef<HTMLDivElement>(null);

  return (
    <Section tone="default" spacing="md">
      <Container>
        <div className="grid gap-16 lg:grid-cols-12 lg:gap-16">
          {/* sticky intro */}
          <div className="lg:col-span-4">
            <div className="lg:sticky lg:top-32">
              <Reveal>
                <SectionHeading
                  eyebrow={t('home.process.eyebrow')}
                  title={
                    <>
                      {t('home.process.titleLead')}{' '}
                      <span className="accent-serif text-gradient-gold">
                        {t('home.process.titleEmphasis')}
                      </span>
                    </>
                  }
                  description={t('home.process.subtitle')}
                  size="lg"
                />
              </Reveal>

              <Reveal delay={0.12} className="mt-10 hidden lg:block">
                <div className="frame frame-tint aspect-4/3 w-full shadow-elevated">
                  <Image
                    src={media.students.src}
                    alt={t('home.process.imageAlt')}
                    fill
                    sizes="32vw"
                    className="object-cover"
                  />
                </div>
              </Reveal>
            </div>
          </div>

          {/* timeline */}
          <div ref={timeline} className="relative lg:col-span-7 lg:col-start-6">
            {/* the rail: a static hairline with the drawn progress on top */}
            <span
              aria-hidden
              className="absolute bottom-2 start-[1.4375rem] top-2 w-px bg-border md:start-[1.6875rem]"
            />
            <DrawLine
              containerRef={timeline}
              className="absolute bottom-2 start-[1.4375rem] top-2 w-px md:start-[1.6875rem]"
            />

            <Stagger className="flex flex-col gap-12 md:gap-14" stagger={0.08}>
              {journeyStages.map((step) => (
                <StaggerItem key={step.id} className="relative flex gap-6 md:gap-8">
                  <span className="relative z-10 flex size-12 shrink-0 items-center justify-center rounded-full border border-border bg-card text-sm font-medium shadow-soft md:size-14">
                    <span className="tabular">{String(step.id).padStart(2, '0')}</span>
                  </span>

                  <div className="flex flex-col gap-2.5 pt-2">
                    <h3 className="text-xl font-medium tracking-[-0.02em] md:text-2xl">
                      {t(step.titleKey)}
                    </h3>
                    <p className="max-w-xl leading-relaxed text-muted-foreground">
                      {t(step.bodyKey)}
                    </p>
                  </div>
                </StaggerItem>
              ))}
            </Stagger>
          </div>
        </div>
      </Container>
    </Section>
  );
}
