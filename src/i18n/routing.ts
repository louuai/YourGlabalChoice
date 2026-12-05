import { defineRouting } from 'next-intl/routing';

export const locales = ['en', 'fr', 'ar', 'ru'] as const;
export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = 'en';

/** Locales that render right-to-left. Drives `dir` + logical-property styling. */
export const rtlLocales: readonly Locale[] = ['ar'];

export const localeMeta: Record<
  Locale,
  { label: string; nativeLabel: string; flag: string; dir: 'ltr' | 'rtl'; htmlLang: string }
> = {
  en: { label: 'English', nativeLabel: 'English', flag: '🇬🇧', dir: 'ltr', htmlLang: 'en' },
  fr: { label: 'French', nativeLabel: 'Français', flag: '🇫🇷', dir: 'ltr', htmlLang: 'fr' },
  ar: { label: 'Arabic', nativeLabel: 'العربية', flag: '🇸🇦', dir: 'rtl', htmlLang: 'ar' },
  // Russian is a working language of Uzbekistan and the one most students and
  // partner agencies in the region actually correspond in. Left-to-right, so
  // it needs no directional handling — only its own message catalogue.
  ru: { label: 'Russian', nativeLabel: 'Русский', flag: '🇷🇺', dir: 'ltr', htmlLang: 'ru' },
};

export function getDirection(locale: Locale): 'ltr' | 'rtl' {
  return rtlLocales.includes(locale) ? 'rtl' : 'ltr';
}

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: 'as-needed',
  localeDetection: true,
});
