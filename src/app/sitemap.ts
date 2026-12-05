import type { MetadataRoute } from 'next';
import { defaultLocale, locales } from '@/i18n/routing';
import { absoluteUrl } from '@/lib/utils';

/** Public routes only — dashboards and auth are noindex. */
const publicPaths = [
  '/',
  '/about',
  '/programs',
  '/admissions',
  '/partners',
  '/contact',
  '/verify',
];

function localised(path: string, locale: string) {
  return absoluteUrl(locale === defaultLocale ? path : `/${locale}${path === '/' ? '' : path}`);
}

export default function sitemap(): MetadataRoute.Sitemap {
  return publicPaths.flatMap((path) =>
    locales.map((locale) => ({
      url: localised(path, locale),
      lastModified: new Date(),
      changeFrequency: path === '/' ? ('weekly' as const) : ('monthly' as const),
      priority: path === '/' ? 1 : 0.7,
      alternates: {
        languages: Object.fromEntries(
          locales.map((alt) => [alt, localised(path, alt)]),
        ),
      },
    })),
  );
}
