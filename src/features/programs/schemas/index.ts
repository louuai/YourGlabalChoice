import { z } from 'zod';
import { ACADEMIC_LEVELS } from '../levels';

/**
 * The enum values as a tuple, which is what `z.enum` needs.
 *
 * Derived from `ACADEMIC_LEVELS` rather than retyped, so the schema cannot
 * come to accept a category the domain does not know — or refuse one it does.
 */
const ACADEMIC_LEVELS_TUPLE = ACADEMIC_LEVELS as unknown as [string, ...string[]];

/**
 * PROGRAM CATALOGUE — INPUT CONTRACT
 *
 * Shared by the admin form and the Server Action, so the field the browser
 * refuses is the field the server refuses. No `server-only`: the form needs it.
 *
 * Every field here exists as a column in `public.programs`. Nothing was
 * invented for the sake of the form.
 */

/** Matches the database CHECK: `slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`. */
export const programSlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Lowercase letters, numbers and single hyphens');

export const PROGRAM_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** 5 MB, matching the `program-images` bucket limit. */
export const PROGRAM_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

export const programSchema = z.object({
  // Mirrors the CHECK on `name`: between 2 and 120 characters once trimmed.
  name: z.string().trim().min(2, 'Enter a program name').max(120),
  slug: programSlugSchema,
  /**
   * THE ACADEMIC CATEGORY, from the enrolment contract.
   *
   * Optional in the SCHEMA and required by the FORM, and the difference is
   * deliberate: rows created before the column existed have no level, and an
   * admin editing one of them must be able to save the rest of their changes.
   * An empty string means "not classified", never a guessed category.
   */
  level: z.enum(ACADEMIC_LEVELS_TUPLE).optional().or(z.literal('')),
  /**
   * The contract's "Speciality" line, where the course has one.
   *
   * NOTHING IS SUGGESTED HERE. No speciality is confirmed anywhere in this
   * project, so the product ships none and an administrator types the real
   * ones. The bounds mirror the database CHECK.
   */
  speciality: z.string().trim().min(2).max(120).optional().or(z.literal('')),
  degree: z.string().trim().max(80).optional().or(z.literal('')),
  description: z.string().trim().max(2000).optional().or(z.literal('')),
  // The CHECK allows 0 < duration_years <= 12, one decimal place.
  durationYears: z.coerce.number().gt(0).lte(12).optional().nullable(),
  language: z.string().trim().max(60).optional().or(z.literal('')),
  imageUrl: z.string().trim().url('Enter a valid URL').optional().or(z.literal('')),
  position: z.coerce.number().int().min(0).max(999).default(0),
  isActive: z.boolean().default(false),
  /**
   * TUITION.
   *
   * Optional, because a program may legitimately have no price on file yet —
   * the client supplies these figures and we do not invent them. A program
   * without one simply cannot take a payment; `recordPayment` refuses rather
   * than putting a made-up amount on a receipt.
   *
   * The CHECK in the database is `tuition_amount > 0`, so zero is refused here
   * too rather than being stored as "free".
   */
  tuitionAmount: z.coerce.number().gt(0, 'Enter an amount above zero').optional().nullable(),
  /** ISO 4217. Defaults to USD — the receipt book is printed in dollars. */
  tuitionCurrency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Three-letter currency code')
    .default('USD'),
  /**
   * The one-off company fee, overriding the level's.
   *
   * Zero IS allowed, unlike the tuition: a program that genuinely charges no
   * fee has to be able to say so, and the database CHECK is `>= 0` for exactly
   * that reason. Empty means "inherit the level's".
   */
  companyFee: z.coerce.number().gte(0, 'Enter zero or more').optional().nullable(),
});

/**
 * THE TARIFF FORM, for the three level rows.
 *
 * Separate from `programSchema` because it edits a different table with
 * different rules: every field is required here — a level always has a price,
 * that is what makes inheritance possible.
 */
export const levelTariffSchema = z.object({
  level: z.enum(ACADEMIC_LEVELS_TUPLE),
  tuitionAmount: z.coerce.number().gt(0, 'Enter an amount above zero'),
  tuitionCurrency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Three-letter currency code')
    .default('USD'),
  companyFee: z.coerce.number().gte(0, 'Enter zero or more'),
});

export type ProgramFormInput = z.infer<typeof programSchema>;

/** Turns a program name into a usable slug. A suggestion, not a constraint. */
export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}
