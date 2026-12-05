import { Inter, Instrument_Serif, Noto_Sans_Arabic } from 'next/font/google';

/**
 * TYPE SYSTEM
 *
 * One workhorse, one accent, one script fallback — no more.
 *
 * Inter does everything: UI, body and display. At display sizes it is set very
 * tight (see the `--text-display-*` ramp in globals.css), which is what makes
 * large headlines read as designed rather than merely large.
 *
 * Instrument Serif appears only in italic, only on one or two words inside a
 * headline. That single contrast carries the "premium" register without
 * turning the site into a university brochure.
 */
export const fontSans = Inter({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-inter',
  display: 'swap',
  weight: ['400', '500', '600', '700'],
});

/** Accent face. Italic only, 400 only — it has no other weights by design. */
export const fontSerif = Instrument_Serif({
  subsets: ['latin'],
  variable: '--font-instrument-serif',
  display: 'swap',
  weight: '400',
  style: 'italic',
});

/** RTL locale. Carries the whole UI when `lang="ar"`. */
export const fontArabic = Noto_Sans_Arabic({
  subsets: ['arabic'],
  variable: '--font-noto-arabic',
  display: 'swap',
  weight: ['400', '500', '600', '700'],
});

export const fontVariables = [
  fontSans.variable,
  fontSerif.variable,
  fontArabic.variable,
].join(' ');
