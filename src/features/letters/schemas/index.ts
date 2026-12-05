import { z } from 'zod';

/** Reference format: YCG-<year>-<6 digits>. Enforced at both ends of the flow. */
export const letterReferenceSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^YCG-\d{4}-\d{6}$/, 'Reference looks like YCG-2026-004821');

export const verifyLetterSchema = z.object({
  reference: letterReferenceSchema,
});

export type VerifyLetterInput = z.infer<typeof verifyLetterSchema>;

/**
 * The intake the case workspace generates letters for.
 *
 * Format matches the database CHECK (`academic_year ~ '^\d{4}/\d{4}$'`). The
 * letters screens still take the year as an input, because an admin preparing
 * a letter by hand may be working a different intake; generating from the case
 * page does not ask, because asking a question with one right answer on every
 * case is friction, not safety.
 */
export const DEFAULT_ACADEMIC_YEAR = '2026/2027';

/**
 * What the returned, student-signed letter may be.
 *
 * Exactly the list in `signed_mime_type`'s CHECK constraint. Kept here rather
 * than in the repository so the file input's `accept`, the Zod schema and the
 * repository all read the same array — three copies of a MIME list is how a
 * browser offers a file the database then refuses.
 */
export const SIGNED_LETTER_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

/** 20 MB. A scan of a two-page letter is well under this. */
export const SIGNED_LETTER_MAX_BYTES = 20 * 1024 * 1024;

/** Builds the canonical verification URL encoded in each QR code. */
export function buildVerifyUrl(reference: string, baseUrl: string) {
  return new URL(`/verify?ref=${encodeURIComponent(reference)}`, baseUrl).toString();
}
