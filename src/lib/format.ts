import type { Locale } from '@/i18n/routing';

const localeTag: Record<Locale, string> = {
  en: 'en-GB',
  fr: 'fr-FR',
  ar: 'ar-EG',
  ru: 'ru-RU',
};

export function formatNumber(value: number, locale: Locale, options?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(localeTag[locale], options).format(value);
}

/**
 * A tuition figure, with its currency, in the reader's locale.
 *
 * The currency is a per-program column rather than a constant: YCG prices in
 * USD today, but a program priced in UZS or EUR must not silently render with a
 * dollar sign. `Intl` places the symbol wherever the locale puts it, which is
 * before the number in English and after it in French and Russian.
 *
 * Kept out of the receipt deliberately — the paper book writes the amount in
 * words and in figures, in English, and that formatting lives with the receipt.
 */
export function formatMoney(value: number, currency: string, locale: Locale) {
  return new Intl.NumberFormat(localeTag[locale], {
    style: 'currency',
    currency,
    // Tuition is quoted in whole units far more often than not; cents show
    // only when they exist rather than padding every figure with ".00".
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatDate(value: string | Date, locale: Locale, options?: Intl.DateTimeFormatOptions) {
  const date = typeof value === 'string' ? new Date(value) : value;
  return new Intl.DateTimeFormat(localeTag[locale], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...options,
  }).format(date);
}

export function formatRelative(value: string | Date, locale: Locale) {
  const date = typeof value === 'string' ? new Date(value) : value;
  const diff = date.getTime() - Date.now();
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31_536_000_000],
    ['month', 2_592_000_000],
    ['day', 86_400_000],
    ['hour', 3_600_000],
    ['minute', 60_000],
  ];
  const formatter = new Intl.RelativeTimeFormat(localeTag[locale], { numeric: 'auto' });
  for (const [unit, ms] of units) {
    if (Math.abs(diff) >= ms) return formatter.format(Math.round(diff / ms), unit);
  }
  return formatter.format(0, 'minute');
}
