import { z } from 'zod';
import { countryCode, email, fullName, phone } from '@/lib/validation';
import { DIAL_BY_CODE } from '@/config/countries';
import {
  DOSSIER_REQUIREMENTS,
  type DocumentRequirement,
  type EducationBackground,
} from '@/features/cases/requirements';
import type { DocumentKind } from '@/types';

/**
 * STUDENT INTAKE — THE SHARED CONTRACT
 * ====================================
 *
 * One module, imported by the public wizard, by the Server Action and by the
 * tests. No `server-only`: the browser needs the same rules the server
 * enforces, or the form and the action disagree about what a valid
 * application is and the student finds out after pressing submit.
 *
 * THE RULE THIS FILE EXISTS TO PREVENT BREAKING
 *
 * There is exactly ONE definition of what documents an application needs, and
 * it is `DOSSIER_REQUIREMENTS` in `features/cases/requirements.ts`. The student
 * upload list, the admin checklist, the completeness count and the admission
 * gate all read it. A second list here — even a copy that looks identical
 * today — would drift the first time YCG changes what it asks for, and the
 * failure mode is a student who uploaded everything they were shown and an
 * admin whose dossier still says incomplete.
 *
 * So `requirementsFor()` below is a FILTER over that list, never a list.
 *
 * WHAT IS DELIBERATELY NOT COLLECTED
 *
 * Gender, address and a first/last name split are not collected — the schema
 * has no column for any of them, and nothing downstream asks.
 *
 * THE PASSPORT IS A NUMBER *AND* A SCAN — TWO SEPARATE FACTS
 *
 * The number is typed here, at step 1, and lands in `student_identity`. The
 * scan is a mandatory slot in DOSSIER_REQUIREMENTS. A submission needs BOTH,
 * and neither is derived from the other:
 *
 *   · the NUMBER is what the admission letter and the visa file print;
 *   · the SCAN is what an admin checks that number against.
 *
 * Deriving the number from the scan would be the same circular mistake
 * `resolveEducationBackground` exists to document — the check would be
 * satisfied by the thing it is checking.
 *
 * WHERE THE NUMBER IS PROTECTED: `student_identity` is a separate table with
 * admin-only RLS on every verb. A partner is not merely denied a column, there
 * is no row they can reach. (An earlier attempt used column-level grants on
 * `students`; that broke `count(*)` and took down every student screen. See
 * migration 20261301000000.)
 */

/** The requirement slots an applicant of this background must fill. */
export function requirementsFor(
  background: EducationBackground,
): readonly DocumentRequirement[] {
  return DOSSIER_REQUIREMENTS.filter((requirement) =>
    requirement.appliesTo.includes(background),
  );
}

/** Just the mandatory ones — what blocks a submission. */
export function mandatoryKindsFor(background: EducationBackground): readonly DocumentKind[] {
  return requirementsFor(background)
    .filter((requirement) => requirement.mandatory)
    .map((requirement) => requirement.kind);
}

/**
 * What the student may attach.
 *
 * Mirrors the storage bucket's `allowed_mime_types` and the document review
 * workspace's viewer, so a file the form accepts is a file the reviewer can
 * actually open.
 */
export const INTAKE_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

/** 10 MB, matching the `student-documents` bucket limit in the migration. */
export const INTAKE_MAX_BYTES = 10 * 1024 * 1024;

/**
 * The total a single submission may carry.
 *
 * Every attached file travels in ONE Server Action request, and Next.js
 * buffers that whole body in the server process. `serverActions.bodySizeLimit`
 * in `next.config.ts` is set to 64 MB; this is the same ceiling with headroom
 * for the form fields and multipart framing.
 *
 * It exists so the student is told BEFORE they wait for a 60 MB upload that
 * was never going to be accepted. Exceeding the server limit does not produce
 * a validation error — it produces an unhandled "Body exceeded 1 MB limit"
 * crash with no message the applicant can act on.
 */
export const INTAKE_MAX_TOTAL_BYTES = 60 * 1024 * 1024;

export const educationBackgrounds = ['first_year', 'transfer'] as const;

/* -------------------------------------------------------------------------- */
/*  The form, in the order the wizard asks for it                             */
/* -------------------------------------------------------------------------- */

/**
 * PASSPORT NUMBER — the international shape, loosely enforced.
 *
 * ICAO 9303 defines the machine-readable zone field as NINE characters, upper
 * case A–Z and 0–9, padded with `<`. But that is the MRZ encoding, not the
 * number issuing states print: several use fewer characters, a few use more,
 * and some include a letter prefix the MRZ drops.
 *
 * So this accepts 6 to 12 characters of A–Z and 0–9 after normalisation.
 * Rejecting anything outside ICAO's nine would refuse valid passports, and a
 * form that refuses a real document is worse than one that accepts an odd
 * looking string an admin will check against the letter anyway.
 *
 * Normalisation strips spaces and hyphens and upper-cases, because that is how
 * people type a number they are reading off a booklet.
 */
export const PASSPORT_NUMBER_PATTERN = /^[A-Z0-9]{6,12}$/;

export const normalisePassportNumber = (value: string) =>
  value.replace(/[\s-]/g, '').toUpperCase();

/**
 * The shortest term a student SEARCH will run against passport numbers.
 *
 * Below this a passport lookup is noise — three characters match a large share
 * of every number on file, and a term that short is far more likely to be the
 * beginning of a name. Names and emails are matched separately and without a
 * minimum, so nothing is lost.
 *
 * Defined here, beside the normaliser, because both repository implementations
 * must apply the SAME floor. When only the Supabase side had it, the mock
 * matched on three characters and the two disagreed about what a search
 * returns — the kind of divergence the whole seam exists to prevent.
 */
export const PASSPORT_SEARCH_MIN_LENGTH = 4;

export const intakePersonalSchema = z.object({
  fullName,
  email,
  phone,
  /**
   * An ISO code the picker actually offers.
   *
   * `countryCode` alone only checks the length, which would accept `ZZ`. The
   * database CHECK accepts it too — it tests the shape, not the membership —
   * so the list is the only place that knows which two-letter strings are
   * real, and this is where that knowledge belongs.
   */
  nationality: countryCode.refine((value) => value in DIAL_BY_CODE, {
    message: 'Select a country',
  }),
  /** Where the applicant lives. See the migration for why it is collected. */
  city: z.string().trim().min(1, 'Enter your city').max(120),
  /**
   * Date of birth, ISO `YYYY-MM-DD`.
   *
   * The column already existed and the intake did not ask for it, so every
   * admission letter rendered the field as a ruled blank. It appears on the
   * letter and in the visa file, so it is a fact the workflow reads rather
   * than one collected for its own sake.
   *
   * The database CHECK requires it to be in the past; this refuses anything
   * implausible on either side so the applicant is told at the field rather
   * than by a constraint violation.
   */
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter your date of birth')
    .refine((value) => {
      const date = new Date(`${value}T00:00:00Z`);
      if (Number.isNaN(date.getTime())) return false;
      const age = (Date.now() - date.getTime()) / (365.25 * 24 * 3600 * 1000);
      // Nobody applies to medical school at 12, and 100 is a typo.
      return age >= 15 && age <= 100;
    }, 'Enter a valid date of birth'),
  /**
   * The passport number, typed rather than scanned.
   *
   * See PASSPORT_NUMBER_PATTERN for why the format is deliberately looser than
   * ICAO 9303's nine characters.
   */
  passportNumber: z
    .string()
    .transform(normalisePassportNumber)
    .refine((value) => PASSPORT_NUMBER_PATTERN.test(value), 'Enter your passport number'),
});

export const intakeProgramSchema = z.object({
  educationBackground: z.enum(educationBackgrounds),
  programId: z.string().min(1, 'Select a program'),
});

export const intakeSchema = intakePersonalSchema.merge(intakeProgramSchema);

export type IntakeInput = z.infer<typeof intakeSchema>;

/**
 * The schema's own field names, in one place.
 *
 * The Server Action reads `FormData` field by field, and a field the schema
 * requires but the action forgets to read parses as `undefined` — rejecting a
 * form the applicant filled in perfectly, with a message that tells them to
 * check fields that are all correct. That is precisely what happened when
 * `city` was added here and not there.
 *
 * Deriving the list from `intakeSchema.shape` makes the two impossible to
 * separate: add a field to the schema and the action reads it automatically.
 */
export const intakeFields = Object.keys(intakeSchema.shape) as (keyof IntakeInput)[];

/** One attached file, as the action receives it. */
export const intakeDocumentSchema = z.object({
  kind: z.enum([
    'passport',
    'photo',
    'diploma',
    'transcript',
    'university_records',
    'baccalaureate',
    'medical_certificate',
    'other',
  ]),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.enum(INTAKE_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(INTAKE_MAX_BYTES),
});

export type IntakeDocumentInput = z.infer<typeof intakeDocumentSchema>;

/**
 * Which mandatory slots are still empty.
 *
 * The wizard uses it to disable submit and to mark the checklist; the Server
 * Action uses it to refuse. Same function, so the two cannot disagree — the
 * form is a courtesy and the action is the control, but they are at least
 * courteous about the same thing.
 */
export function missingMandatory(
  background: EducationBackground,
  attached: readonly { kind: DocumentKind }[],
): readonly DocumentKind[] {
  const present = new Set(attached.map((document) => document.kind));
  return mandatoryKindsFor(background).filter((kind) => !present.has(kind));
}
