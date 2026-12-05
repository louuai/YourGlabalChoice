'use client';

import { useTranslations } from 'next-intl';
import { motion } from 'framer-motion';
import { ArrowRight, BadgeCheck, ShieldCheck } from 'lucide-react';
import { Container } from '@/components/shared/container';
import { VideoFrame } from '@/components/shared/video-frame';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { video } from '@/config/media';
import {
  Magnetic,
  MeshBackground,
  Parallax,
  ScrollCue,
  TextReveal,
} from '@/components/motion';
import { heroServices } from '@/config/content';
import { easing } from '@/lib/motion';

/**
 * THE HERO
 *
 * Composition: a 5/7 asymmetric split. Copy owns the left; the right carries
 * the campus film, looping and uncluttered. The frame is top-aligned to the
 * headline rather than centred against the copy block, so the two columns
 * share a baseline at the top instead of drifting apart.
 *
 * FITTING THE FIRST SCREEN
 * The grid lives inside a `min-h-[calc(100svh-7rem)]` box, so the badge,
 * headline, subtitle and both CTAs are always centred in the first viewport,
 * on a 1366×768 laptop as much as on a 27-inch display. The statistics strip
 * sits deliberately *after* that box: it is the first thing you scroll to, not
 * something competing for the fold.
 *
 * The video wrapper is width-capped from the available height
 * (`max-w-[calc((100svh-14rem)*16/9)]`), which keeps a landscape frame from
 * growing tall enough to push the copy off screen — without cropping the
 * footage, which a `max-height` would have done.
 *
 * Motion is choreographed, not scattered: badge → headline (per word) →
 * subtitle → actions → trust line, each trailing the last by ~120ms.
 */

const entrance = (delay: number) => ({
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.8, delay, ease: easing.outExpo },
});

export function Hero() {
  const t = useTranslations('home.hero');

  return (
    <section className="relative isolate overflow-hidden bg-surface-inverse pt-24 text-surface-inverse-foreground md:pt-28">
      {/* ---- background stack ------------------------------------------- */}
      <MeshBackground tone="dark" />
      <div aria-hidden className="bg-grid-dark mask-fade-b absolute inset-0 -z-10 opacity-70" />
      <div aria-hidden className="bg-grain pointer-events-none absolute inset-0 -z-10 opacity-[0.18]" />

      <Container className="relative">
        {/* Everything in this box is guaranteed to share the first screen. */}
        <div className="flex min-h-[calc(100svh-7rem)] items-center py-8">
          <div className="grid w-full items-center gap-12 lg:grid-cols-12 lg:items-start lg:gap-8 xl:gap-12">
            {/* ---- copy ------------------------------------------------- */}
            <div className="flex flex-col items-start gap-6 lg:col-span-7 xl:col-span-7">
              <motion.span
                {...entrance(0)}
                className="inline-flex items-center gap-2.5 rounded-full border border-white/18 bg-white/8 py-1.5 pe-4 ps-1.5 text-xs font-medium uppercase tracking-[0.14em] text-gold shadow-soft"
              >
                <span className="inline-flex size-6 items-center justify-center rounded-full bg-gold/20">
                  <BadgeCheck className="size-3.5 text-gold" />
                </span>
                {t('eyebrow')}
              </motion.span>

              <h1 className="text-display-xl">
                <TextReveal text={t('titleLine1')} />
                <span className="flex flex-wrap items-baseline gap-x-[0.26em]">
                  <TextReveal
                    text={t('titleEmphasis')}
                    delay={0.14}
                    className="accent-serif text-gradient-gold inline-block"
                  />
                  <TextReveal text={t('titleLine2')} delay={0.2} className="inline-block" />
                </span>
              </h1>

              <motion.p
                {...entrance(0.42)}
                className="max-w-lg text-base leading-[1.65] text-white/75 md:text-lg"
              >
                {t('subtitle')}
              </motion.p>

              <motion.div
                {...entrance(0.54)}
                className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center"
              >
                <Magnetic>
                  <Button asChild variant="gold" size="lg" className="w-full sm:w-auto">
                    <Link href={routes.apply}>
                      {t('primaryCta')}
                      <ArrowRight className="transition-transform duration-300 group-hover/button:translate-x-0.5 rtl:rotate-180 rtl:group-hover/button:-translate-x-0.5" />
                    </Link>
                  </Button>
                </Magnetic>
                <Button asChild variant="outlineOnDark" size="lg">
                  <Link href={routes.programs}>{t('secondaryCta')}</Link>
                </Button>
              </motion.div>

              <motion.p
                {...entrance(0.66)}
                className="flex items-center gap-2.5 text-sm text-white/65"
              >
                <ShieldCheck className="size-4 text-gold" />
                {t('trustNote')}
              </motion.p>
            </div>

            {/* ---- the film ---------------------------------------------
                THE FOOTAGE IS PORTRAIT (720 × 1280), and the frame is built
                from that rather than around it. Two consequences:

                · the column is narrower than the text column, not wider. A
                  9/16 clip given seven columns would be taller than the
                  viewport and push the calls to action below the fold — the
                  same failure the display type ramp already had to solve.
                · the width is capped by the space actually left on screen:
                  `(100svh - 15rem) * 9/16` is the widest the clip can be and
                  still fit beside the headline, and `min()` takes whichever of
                  that and 20rem is smaller, so a very tall window does not
                  produce an absurdly wide phone.

                On small screens it is capped by width instead, because a
                full-bleed 9/16 video on a 390px screen is 693px of scrolling
                before a visitor reaches a single word.
            --------------------------------------------------------------- */}
            <div className="relative lg:col-span-5 xl:col-span-5">
              <Parallax speed={0.04}>
                <motion.div
                  initial={{ opacity: 0, scale: 0.975, y: 20 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{ duration: 1, delay: 0.15, ease: easing.outExpo }}
                  className="relative mx-auto w-full max-w-[15rem] sm:max-w-[17rem] lg:ms-auto lg:me-0 lg:mt-6 lg:max-w-[min(20rem,calc((100svh-15rem)*9/16))]"
                >
                  <VideoFrame
                    src={video.campus.mp4}
                    poster={video.campus.poster}
                    /* Must match the file. See src/config/media.ts. */
                    aspect="aspect-[9/16]"
                    priority
                    label={t('videoLabel')}
                    className="shadow-float"
                  />
                </motion.div>
              </Parallax>
            </div>
          </div>
        </div>

        {/* ---- what we handle -------------------------------------------
            This strip carried four invented statistics until Sprint 2.1.
            It now names the four things the service actually covers, which
            is verifiable by reading the rest of the page. -------------- */}
        <motion.div {...entrance(0.8)} className="border-t border-border py-10 md:py-12">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between lg:gap-16">
            <ul className="grid flex-1 grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-4">
              {heroServices.map((key) => (
                <li key={key} className="flex items-center gap-2.5">
                  <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-gold" />
                  <span className="text-sm font-medium">{t(key.replace('home.hero.', ''))}</span>
                </li>
              ))}
            </ul>
            <ScrollCue label={t('scroll')} className="hidden shrink-0 lg:flex" />
          </div>
        </motion.div>
      </Container>
    </section>
  );
}
