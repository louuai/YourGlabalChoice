import { useTranslations } from 'next-intl';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { SectionHeading } from '@/components/shared/section-heading';
import { Stagger, StaggerItem, Reveal } from '@/components/motion';
import { destinations } from '@/config/content';
import { cn } from '@/lib/utils';

/**
 * THE SIX CHINESE CITIES
 * ======================
 *
 * The band that answers the question a student actually arrives with: not
 * "which university", which they cannot yet evaluate, but "where would I be
 * living". Six cities, each with the one landmark they already recognise.
 *
 * WHY THE CARDS ARE DARK AND NOT ALL THE SAME
 *
 * The rest of the page is cream. Six dark cards in a row read as a passage —
 * the section where you are somewhere else — and each carries its own wash, so
 * the six places do not flatten into a table of identical tiles. The washes are
 * data, in `config/content.ts`, because "make Shanghai bluer" should be a
 * content edit rather than a hunt through JSX.
 *
 * WHY THE CHINESE NAME IS THERE
 *
 * 武汉 next to Wuhan is not decoration. It is the string a student will meet on
 * an application portal, a visa form and a train ticket, and seeing it here
 * once is the difference between recognising it later and not.
 *
 * The emoji is `aria-hidden`: a screen reader announcing "cherry blossom" in
 * the middle of a city name is noise, and the city name is already there.
 *
 * RTL: logical properties only — `text-start`, `ms-`, `ps-`. In Arabic the
 * whole grid mirrors and the cards need no special case.
 */
export function DestinationsSection() {
  const t = useTranslations('home.destinations');

  return (
    <Section spacing="md">
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow={t('eyebrow')}
            title={
              <>
                {t('titleLead')}{' '}
                <span className="accent-serif text-primary">{t('titleEmphasis')}</span>
              </>
            }
            description={t('subtitle')}
            size="lg"
            align="center"
            className="mx-auto max-w-3xl"
          />
        </Reveal>

        <Stagger className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" stagger={0.08}>
          {destinations.map((city) => (
            <StaggerItem key={city.id}>
              <article
                className={cn(
                  'group relative flex h-full flex-col justify-between overflow-hidden rounded-2xl',
                  'bg-gradient-to-br p-6 text-white shadow-soft',
                  'transition-[transform,box-shadow] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]',
                  'hover:-translate-y-1 hover:shadow-premium',
                  city.tone,
                )}
              >
                {/* The romanised name, tracked out, as the card's index tab. */}
                <span className="absolute end-4 top-4 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[0.625rem] font-medium uppercase tracking-[0.14em] text-white/80">
                  {t(`items.${city.id}.latin`)}
                </span>

                <span
                  aria-hidden
                  className="text-5xl leading-none transition-transform duration-500 group-hover:scale-110"
                >
                  {city.emoji}
                </span>

                <div className="mt-10 flex flex-col gap-1">
                  <h3 className="font-serif text-2xl leading-tight text-white">
                    {t(`items.${city.id}.name`)}
                  </h3>
                  <p className="text-sm text-white/70">
                    {t(`items.${city.id}.latin`)} • <span lang="zh">{city.native}</span>
                  </p>
                </div>

                <p className="mt-5 rounded-lg border border-white/15 bg-white/[0.07] px-3 py-2 text-xs leading-relaxed text-white/85">
                  {t(`items.${city.id}.landmark`)}
                </p>
              </article>
            </StaggerItem>
          ))}
        </Stagger>
      </Container>
    </Section>
  );
}
