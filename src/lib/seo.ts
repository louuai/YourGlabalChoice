import type { Metadata } from 'next';
import { publishedSocial, siteConfig } from '@/config/site';
import { defaultLocale, localeMeta, locales, type Locale } from '@/i18n/routing';
import { absoluteUrl } from '@/lib/utils';

type BuildMetadataInput = {
  title?: string;
  description?: string;
  path?: string;
  locale?: Locale;
  image?: string;
  noIndex?: boolean;
  keywords?: string[];
};

/** Builds hreflang alternates for every supported locale of a given path. */
function buildLanguageAlternates(path: string) {
  return Object.fromEntries(
    locales.map((locale) => [
      localeMeta[locale].htmlLang,
      absoluteUrl(locale === defaultLocale ? path : `/${locale}${path === '/' ? '' : path}`),
    ]),
  );
}

export function buildMetadata({
  title,
  description = siteConfig.description,
  path = '/',
  locale = defaultLocale,
  image = siteConfig.ogImage,
  noIndex = false,
  keywords = [],
}: BuildMetadataInput = {}): Metadata {
  const resolvedTitle = title ? `${title} — ${siteConfig.name}` : `${siteConfig.name} — ${siteConfig.tagline}`;
  const canonicalPath = locale === defaultLocale ? path : `/${locale}${path === '/' ? '' : path}`;

  return {
    metadataBase: new URL(siteConfig.url),
    title: resolvedTitle,
    description,
    // Descriptive of the service only. 'MBBS Uzbekistan' was removed in
    // Sprint 2.1: we have not verified which degree the institute awards.
    keywords: [
      'study medicine in Uzbekistan',
      'Bukhara State Medical Institute',
      'international student admissions',
      'Uzbekistan medical university representative',
      ...keywords,
    ],
    applicationName: siteConfig.name,
    authors: [{ name: siteConfig.legalName, url: siteConfig.url }],
    alternates: {
      canonical: absoluteUrl(canonicalPath),
      languages: buildLanguageAlternates(path),
    },
    openGraph: {
      type: 'website',
      siteName: siteConfig.name,
      title: resolvedTitle,
      description,
      url: absoluteUrl(canonicalPath),
      locale: localeMeta[locale].htmlLang,
      images: [{ url: image, width: 1200, height: 630, alt: siteConfig.name }],
    },
    twitter: {
      card: 'summary_large_image',
      title: resolvedTitle,
      description,
      images: [image],
    },
    robots: noIndex
      ? { index: false, follow: false }
      : { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
    icons: {
      icon: '/favicon.ico',
      apple: '/apple-touch-icon.png',
    },
  };
}

/** schema.org graph rendered once, in the public layout. */
export function organizationJsonLd() {
  return {
    '@context': 'https://schema.org',
    // 'EducationalOrganization' implies we teach. We do not — we represent an
    // institute and handle admissions, which is an Organization.
    '@type': 'Organization',
    name: siteConfig.name,
    legalName: siteConfig.legalName,
    description: siteConfig.description,
    url: siteConfig.url,
    logo: absoluteUrl('/logo.png'),
    email: siteConfig.contact.email.value,
    address: {
      '@type': 'PostalAddress',
      addressLocality: siteConfig.university.city,
      addressCountry: siteConfig.university.country,
    },
    sameAs: publishedSocial().map((profile) => profile.url),
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}
