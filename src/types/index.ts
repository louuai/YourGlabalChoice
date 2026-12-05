import type { Enums, Tables } from './database';

/**
 * Application-facing types.
 *
 * These derive from the generated database types rather than restating them,
 * so a schema change surfaces here as a type error instead of a silent drift
 * between what the database holds and what the UI believes.
 */

export type UserRole = Enums<'user_role'>;
export type AgencyStatus = Enums<'agency_status'>;
export type StudentSource = Enums<'student_source'>;
export type ApplicationStage = Enums<'application_stage'>;
export type DocumentKind = Enums<'document_kind'>;
export type DocumentStatus = Enums<'document_status'>;
export type LetterStatus = Enums<'letter_status'>;
/**
 * How a payment arrived. The four boxes printed on the YCG receipt book, so
 * the generated receipt can tick the same one the paper form would.
 */
export type PaymentMethod = Enums<'payment_method'>;
/**
 * The applicant's academic situation, as recorded on the application.
 *
 * It lives in the database enum rather than only in the requirement module,
 * because it is a fact about a person rather than a policy about documents.
 */
export type EducationBackground = Enums<'education_background'>;
/**
 * The three academic categories the enrolment contract names.
 *
 * A database enum rather than a union declared here, so "Master" cannot become
 * "master", "Masters" and "MSc" in three different files. Adding a fourth is a
 * contract change and therefore a migration.
 */
export type AcademicLevel = Enums<'academic_level'>;
/**
 * The six events worth telling somebody about. A database enum, so a typo
 * cannot invent a seventh that no interface knows how to render.
 */
export type NotificationType = Enums<'notification_type'>;

export type Profile = Tables<'profiles'>;
export type Agency = Tables<'agencies'>;
export type Program = Tables<'programs'>;
export type Student = Tables<'students'>;
export type Application = Tables<'applications'>;
export type ApplicationEvent = Tables<'application_events'>;
export type StoredDocument = Tables<'documents'>;
export type AdmissionLetter = Tables<'admission_letters'>;
export type PaymentAccountRow = Tables<'payment_accounts'>;
export type PaymentRow = Tables<'payments'>;

/**
 * The authenticated caller, as resolved server-side.
 *
 * `role` and `agencyId` come from `public.profiles` — never from
 * `user_metadata`, which the browser controls at signup.
 */
export type SessionUser = {
  id: string;
  email: string;
  fullName: string | null;
  avatarUrl: string | null;
  role: UserRole;
  /**
   * The profile's phone number.
   *
   * Present so the settings form can render what is stored rather than an
   * empty box that silently blanks the column on the first save. It is display
   * data, never used for authorization.
   */
  phone: string | null;
  agencyId: string | null;
};

/** Student list projection — deliberately excludes passport_number. */
export type StudentListItem = Omit<Student, 'passport_number'>;

export type Paginated<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
};

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export type SelectOption = { label: string; value: string; disabled?: boolean };
export type Nullable<T> = T | null;

/**
 * THE HAPPY PATH, IN ORDER — seven of the nine stages.
 *
 * `rejected` and `withdrawn` are deliberately absent: this list drives progress
 * rails and pipeline columns, which show how far a case has travelled along the
 * route it is meant to take. An exit is not a further step along that route,
 * and rendering it as one produces a rail that appears to move forward when a
 * student has just been turned down.
 *
 * IT IS NOT THE ENUM. Anything that must account for every possible value —
 * seeding a counter, exhaustively mapping a label — needs `applicationStagesAll`
 * below. Reaching for this one instead silently drops the two exits, which is
 * exactly how a stage tally ends up as NaN.
 */
export const applicationStages: ApplicationStage[] = [
  'lead',
  'documents_pending',
  'under_review',
  'admitted',
  'letter_issued',
  'visa_processing',
  'arrived',
];

/**
 * Every value of `public.application_stage`, exits included.
 *
 * The `satisfies` clause is the part that earns its keep: adding a stage to the
 * database enum and regenerating the types fails this line until the stage is
 * added here too, rather than producing a counter quietly missing a column.
 */
export const applicationStagesAll = [
  'lead',
  'documents_pending',
  'under_review',
  'admitted',
  'letter_issued',
  'visa_processing',
  'arrived',
  'rejected',
  'withdrawn',
] as const satisfies readonly ApplicationStage[];
