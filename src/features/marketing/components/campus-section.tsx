import { useTranslations } from 'next-intl';
import Image from 'next/image';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { SectionHeading } from '@/components/shared/section-heading';
import { Parallax, Reveal } from '@/components/motion';
import { media, type MediaKey } from '@/config/media';

/**
 * CAMPUS EXPERIENCE
 *
 * An asymmetric grid on staggered parallax speeds. Uniform tiles read as a
 * stock gallery; different heights and drift rates read as art direction. The
 * aspect ratio of each cell is fixed, which is exactly what let the client's
 * photographs drop in here without the grid reflowing by a pixel.
 *
 * THESE ARE NOW REAL PHOTOGRAPHS, not the generated brand surfaces. Two things
 * follow from that:
 *
 *   · the alt text is descriptive again. It was deliberately empty while the
 *     tiles were abstract navy fields, because describing one of those as "the
 *     campus in Bukhara" was a claim about pixels that did not contain a
 *     campus. Now they do, so the alt says what is in them;
 *   · `caption` and `alt` are separate strings. The caption is the client's
 *     label for the cell; the alt describes the picture. A screen reader
 *     reading the same sentence twice is a worse experience than either.
 *
 * The `media` ids are the client's own photographs (`cohort`, `institute`,
 * `clinical`) — see src/config/media.ts for why they are new entries rather
 * than replacements for the placeholder ids.
 */
const cells: {
  key: MediaKey;
  /** The client's label for this cell. Kept stable while the pictures changed. */
  caption: 'campus' | 'laboratory' | 'students';
  className: string;
  aspect: string;
  speed: number;
}[] = [
  {
    key: 'cohort',
    caption: 'campus',
    className: 'lg:col-span-7 lg:row-span-2',
    aspect: 'aspect-4/3 lg:aspect-3/4',
    speed: 0.05,
  },
  {
    key: 'institute',
    caption: 'laboratory',
    className: 'lg:col-span-5',
    aspect: 'aspect-4/3 lg:aspect-4/3',
    speed: 0.09,
  },
  {
    key: 'clinical',
    caption: 'students',
    className: 'lg:col-span-5',
    aspect: 'aspect-4/3',
    speed: 0.07,
  },
];

export function CampusSection() {
  const t = useTranslations('home.campus');

  return (
    <Section tone="sunken" spacing="md">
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
            className="max-w-3xl"
          />
        </Reveal>

        <div className="mt-16 grid gap-5 lg:grid-cols-12">
          {cells.map((cell, index) => {
            const asset = media[cell.key];
            return (
              <Reveal
                key={cell.key}
                delay={index * 0.08}
                blur
                className={cell.className}
              >
                <Parallax speed={cell.speed}>
                  <figure className={`frame frame-tint w-full shadow-elevated ${cell.aspect}`}>
                    <Image
                      src={asset.src}
                      alt={t(`alt.${cell.key}`)}
                      fill
                      sizes="(max-width: 1024px) 100vw, 45vw"
                      className="object-cover"
                    />
                    <figcaption className="absolute inset-x-0 bottom-0 z-10 p-6">
                      <span className="text-sm font-medium text-white">
                        {t(`caption.${cell.caption}`)}
                      </span>
                    </figcaption>
                  </figure>
                </Parallax>
              </Reveal>
            );
          })}
        </div>
      </Container>
    </Section>
  );
}
