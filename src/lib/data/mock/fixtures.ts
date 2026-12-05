import 'server-only';

import type {
  AdmissionLetter,
  Agency,
  Application,
  ApplicationEvent,
  ApplicationStage,
  DocumentKind,
  DocumentStatus,
  EducationBackground,
  PaymentAccountRow,
  PaymentRow,
  Program,
  StoredDocument,
  Student,
  StudentSource,
} from '@/types';

import { mockSingleton, MOCK_STORE_IS_PRIMARY } from './store';
import type { LevelTariff } from '@/features/programs/levels';

/**
 * DEVELOPMENT FIXTURES
 * ====================
 *
 * Fictional records used to build and review the CRM before the Supabase
 * project exists.
 *
 * RULES THIS FILE FOLLOWS
 *  · Every name is invented and obviously so. Every address is on
 *    `example.test`, an RFC 6761 reserved domain that cannot receive mail.
 *  · Passport numbers are invented and obviously so — every one starts `ZZ`,
 *    which is a user-assigned ISO code no state issues. The field is populated
 *    because the intake now collects it and a null column would hide the admin
 *    display; no value here resembles a real identity document.
 *  · Nothing here is a business claim. These are rows in a development
 *    database, and the UI labels them as such. They are not statistics about
 *    Your Choice Global and must never be presented as such.
 *  · Deterministic. A fixed seed means the same data every reload, so a bug
 *    reproduces instead of moving.
 *
 * Shapes match `src/types/database.ts` exactly, so swapping in a Supabase
 * repository is a change of source, not of shape.
 */

/** Deterministic PRNG — mulberry32. Same sequence on every run. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = rng(20260101);
const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;

/** Days ago, as an ISO string. */
const daysAgo = (days: number) =>
  new Date(Date.UTC(2026, 0, 15) - days * 86400000).toISOString();

const uuid = (prefix: string, n: number) =>
  `${prefix}${String(n).padStart(4, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;

/* -------------------------------------------------------------------------- */
/*  Agencies                                                                  */
/* -------------------------------------------------------------------------- */

export const MOCK_AGENCIES: Agency[] = mockSingleton('mock_agencies', () => [
  {
    id: uuid('a1', 1),
    name: 'Atlas Study Group',
    legal_name: 'Atlas Study Group SARL',
    country: 'MA',
    contact_email: 'contact@atlas.example.test',
    contact_phone: null,
    status: 'active',
    commission_rate: 0.1,
    contract_signed_at: daysAgo(400),
    created_at: daysAgo(410),
    updated_at: daysAgo(30),
  },
  {
    id: uuid('a2', 2),
    name: 'Meridian Education',
    legal_name: 'Meridian Education Ltd',
    country: 'NG',
    contact_email: 'contact@meridian.example.test',
    contact_phone: null,
    status: 'active',
    commission_rate: 0.08,
    contract_signed_at: daysAgo(250),
    created_at: daysAgo(260),
    updated_at: daysAgo(12),
  },
  {
    id: uuid('a3', 3),
    name: 'Northline Advisors',
    legal_name: 'Northline Advisors Pvt Ltd',
    country: 'IN',
    contact_email: 'contact@northline.example.test',
    contact_phone: null,
    status: 'pending',
    commission_rate: 0.09,
    contract_signed_at: null,
    created_at: daysAgo(40),
    updated_at: daysAgo(40),
  },
]);

/** The agency a mock partner session belongs to. */
export const MOCK_PARTNER_AGENCY_ID = MOCK_AGENCIES[0]!.id;

/* -------------------------------------------------------------------------- */
/*  Profiles — who can sign in                                                */
/* -------------------------------------------------------------------------- */

/**
 * ACCOUNTS, MIRRORING `public.profiles`.
 *
 * The invariants the database enforces are reproduced here rather than assumed,
 * because the mock is what every test runs against:
 *
 *   · `profiles_role_agency_ck` — an admin NEVER holds an agency, a partner
 *     ALWAYS does. Both shapes appear below so the rule has something to bite
 *     on, and so a test can prove that attaching an admin to an agency is
 *     refused.
 *   · `last_sign_in_at` lives on `auth.users`, not on the profile. It is kept
 *     here because `agency_users()` joins the two and the mock has to answer
 *     the same question — including the "attached but never signed in" case,
 *     which is the one a user-management screen exists to surface.
 *
 * Every agency in `MOCK_AGENCIES` has at least one member, including the
 * non-active one, so a test can assert that suspension hides a team that
 * genuinely exists rather than one that merely happens to be empty.
 */
export type MockProfile = {
  id: string;
  full_name: string | null;
  email: string;
  phone: string | null;
  role: 'admin' | 'partner' | 'student';
  agency_id: string | null;
  created_at: string;
  /** Null for an account created but never used. */
  last_sign_in_at: string | null;
};

export const MOCK_PROFILES: MockProfile[] = mockSingleton('mock_profiles', () => [
  {
    id: uuid('c1', 1),
    full_name: 'YCG Administrator',
    email: 'admin@yourchoiceglobal.example.test',
    phone: null,
    role: 'admin',
    // Never an agency. The CHECK constraint refuses it.
    agency_id: null,
    created_at: daysAgo(500),
    last_sign_in_at: daysAgo(1),
  },
  {
    id: uuid('c2', 2),
    full_name: 'Yasmine Alami',
    email: 'yasmine@atlas.example.test',
    phone: '+212600000000',
    role: 'partner',
    agency_id: MOCK_AGENCIES[0]!.id,
    created_at: daysAgo(400),
    last_sign_in_at: daysAgo(2),
  },
  {
    // The case a user-management screen exists for: attached, never used.
    id: uuid('c3', 3),
    full_name: 'Karim Bensaid',
    email: 'karim@atlas.example.test',
    phone: null,
    role: 'partner',
    agency_id: MOCK_AGENCIES[0]!.id,
    created_at: daysAgo(9),
    last_sign_in_at: null,
  },
  {
    id: uuid('c4', 4),
    full_name: 'Chidi Okafor',
    email: 'chidi@meridian.example.test',
    phone: null,
    role: 'partner',
    agency_id: MOCK_AGENCIES[1]!.id,
    created_at: daysAgo(250),
    last_sign_in_at: daysAgo(5),
  },
  {
    // Belongs to the non-active agency, so "a suspended agency cannot list its
    // own team" is testable against a team that actually exists.
    id: uuid('c5', 5),
    full_name: 'Ravi Menon',
    email: 'ravi@northline.example.test',
    phone: null,
    role: 'partner',
    agency_id: MOCK_AGENCIES[2]!.id,
    created_at: daysAgo(40),
    last_sign_in_at: null,
  },
  {
    // An ordinary signup: no agency, no privileges. This is what every account
    // starts as, and what a detached partner returns to.
    id: uuid('c6', 6),
    full_name: 'Unattached Applicant',
    email: 'applicant@example.test',
    phone: null,
    role: 'student',
    agency_id: null,
    created_at: daysAgo(3),
    last_sign_in_at: daysAgo(3),
  },
]);

/* -------------------------------------------------------------------------- */
/*  Programs                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * The program catalogue.
 *
 * ONE ENTRY IS REAL, THE OTHER IS OBVIOUSLY NOT — and that is deliberate.
 *
 * `General Medicine` is transcribed from the client's own admission letter
 * (`config/letter-template.ts`: "General Medicine (1st Year, English Medium)"),
 * so it is client-confirmed rather than invented. It is `is_active: true`
 * because it is the program YCG actually places students into.
 *
 * The second row is a labelled development placeholder, kept inactive, exactly
 * as `supabase/seed.sql` seeds its programs. It exists so the inactive state is
 * reachable in development — an availability flag that is true for every row
 * has never been rendered.
 *
 * No program here claims anything about BSMI's catalogue beyond the one course
 * the client's letter names.
 */
export const MOCK_PROGRAMS: Program[] = mockSingleton('mock_programs', () => [
  {
    id: uuid('b1', 1),
    name: 'General Medicine',
    slug: 'general-medicine',
    degree: 'MD',
    description: null,
    duration_years: 6,
    language: 'English',
    image_url: null,
    position: 0,
    is_active: true,
    /**
     * Bachelor, from the client's own admission letter — the same document
     * this program name is transcribed from, which prices it at "$1,900 per
     * semester", i.e. the contract's $3,800 bachelor year.
     *
     * NO SPECIALITY. The contract has a Speciality line and the schema now has
     * a column for it, but no speciality is confirmed anywhere in this project,
     * so none is invented here. An administrator enters the real ones.
     */
    level: 'bachelor',
    speciality: null,
    company_fee: null,
    // A round development figure, not a quoted YCG price. The real one comes
    // from the client and is set in Admin → Programmes.
    tuition_amount: 3500,
    tuition_currency: 'USD',
    created_at: daysAgo(500),
    updated_at: daysAgo(60),
  },
  {
    id: uuid('b1', 2),
    name: 'Development Program B',
    slug: 'development-program-b',
    degree: null,
    description: 'Placeholder. Replace with client-confirmed program data.',
    duration_years: null,
    language: null,
    image_url: null,
    position: 1,
    is_active: false,
    // No price on file — this is what makes 'a programme without a tuition
    // figure cannot take a payment' reachable in development.
    tuition_amount: null,
    tuition_currency: 'USD',
    // No level either: this is the pre-migration state, where a program has
    // nothing of its own and nothing to inherit.
    level: null,
    speciality: null,
    company_fee: null,
    created_at: daysAgo(120),
    updated_at: daysAgo(120),
  },
  {
    /**
     * The INHERITANCE path, which nothing else in the fixtures reaches: a
     * program with a level and no tuition of its own, so every price it shows
     * comes from `program_levels`. Withdrawn, so the published catalogue stays
     * a single program and the assertions that depend on that keep holding.
     */
    id: uuid('b1', 3),
    name: 'Development Program C',
    slug: 'development-program-c',
    degree: null,
    description: 'Placeholder. Exercises the level tariff inheritance path.',
    duration_years: null,
    language: null,
    image_url: null,
    position: 2,
    is_active: false,
    tuition_amount: null,
    tuition_currency: 'USD',
    level: 'master',
    speciality: null,
    company_fee: null,
    created_at: daysAgo(30),
    updated_at: daysAgo(30),
  },
]);

/**
 * THE TARIFFS, mirroring `public.program_levels`.
 *
 * The three figures are the enrolment contract's own, exactly as the migration
 * seeds them. They are the one piece of real money data in this file, and they
 * are real because the contract is a client document — nothing here is a round
 * number somebody liked the look of.
 */
export const MOCK_PROGRAM_LEVELS: LevelTariff[] = mockSingleton('mock_program_levels', () => [
  {
    level: 'bachelor',
    tuitionAmount: 3800,
    tuitionCurrency: 'USD',
    companyFee: 500,
    updatedAt: daysAgo(10),
  },
  {
    level: 'clinical_residency',
    tuitionAmount: 3000,
    tuitionCurrency: 'USD',
    companyFee: 500,
    updatedAt: daysAgo(10),
  },
  {
    level: 'master',
    tuitionAmount: 3300,
    tuitionCurrency: 'USD',
    companyFee: 500,
    updatedAt: daysAgo(10),
  },
]);

/**
 * Passport numbers, in their own map — mirroring `student_identity`, which is
 * a separate table precisely so RLS can keep it to admins.
 *
 * Every value starts `ZZ`, a user-assigned ISO code no state issues, so no
 * screenshot of this data resembles a real identity document.
 */
export const MOCK_PASSPORTS = mockSingleton('mock_passports', () => new Map<string, string>());

/** The program every fixture application is placed on. */
const DEFAULT_PROGRAM_ID = MOCK_PROGRAMS[0]!.id;

/* -------------------------------------------------------------------------- */
/*  Students                                                                  */
/* -------------------------------------------------------------------------- */

const GIVEN = [
  'Amara', 'Idris', 'Selim', 'Nadia', 'Karim', 'Leila', 'Tobias', 'Fatima',
  'Omar', 'Yasmin', 'Daniel', 'Hana', 'Rachid', 'Imane', 'Samuel', 'Zara',
  'Marwan', 'Aisha', 'Elias', 'Noor', 'Adam', 'Sofia', 'Bilal', 'Maya',
] as const;

const FAMILY = [
  'Benali', 'Okonkwo', 'Haddad', 'Sharma', 'Diallo', 'Mensah', 'Rahimi',
  'Toure', 'Farouk', 'Osei', 'Nasser', 'Iqbal',
] as const;

const NATIONALITIES = ['MA', 'NG', 'IN', 'DZ', 'TN', 'EG', 'PK', 'GH'] as const;

/**
 * Cities of residence. Deliberately not always the capital of the nationality
 * above — a Moroccan national applying from Dubai is the case the column
 * exists for, and fixtures that never showed it would hide the distinction.
 */
const CITIES = [
  'Casablanca', 'Lagos', 'Mumbai', 'Algiers', 'Tunis', 'Cairo', 'Karachi',
  'Accra', 'Dubai', 'Istanbul', 'Paris', 'Dakar',
] as const;

const STAGES: ApplicationStage[] = [
  'lead',
  'documents_pending',
  'under_review',
  'admitted',
  'letter_issued',
  'visa_processing',
  'arrived',
];

export const MOCK_STUDENTS: Student[] = mockSingleton('mock_students', () => Array.from({ length: 24 }, (_, index) => {
  const n = index + 1;
  const given = GIVEN[index % GIVEN.length]!;
  const family = pick(FAMILY);
  // Roughly a third direct, the rest spread across the two active agencies.
  const isDirect = index % 3 === 0;
  const agency = isDirect ? null : MOCK_AGENCIES[index % 2]!.id;
  const stage = STAGES[index % STAGES.length]!;

  return {
    id: uuid('51', n),
    profile_id: null,
    full_name: `${given} ${family}`,
    email: `${given.toLowerCase()}.${family.toLowerCase()}@example.test`,
    phone: null,
    nationality: pick(NATIONALITIES),
    city: pick(CITIES),
    date_of_birth: null,
    source: (isDirect ? 'direct' : 'agency') satisfies StudentSource,
    agency_id: agency,
    status: stage,
    created_at: daysAgo(120 - index * 4),
    updated_at: daysAgo(Math.max(1, 60 - index * 2)),
  };
}));

/* -------------------------------------------------------------------------- */
/*  Applications                                                              */
/* -------------------------------------------------------------------------- */

/**
 * MUTABLE FIXTURES
 *
 * The review and stage-change actions mutate these arrays in place, so a
 * decision is visible for the rest of the dev session. Module state, so it
 * resets whenever the server restarts. That is fine — and deliberate: nothing
 * here should feel like a database.
 */
export const MOCK_APPLICATIONS: Application[] = mockSingleton('mock_applications', () => MOCK_STUDENTS.map((student, index) => ({
  id: uuid('61', index + 1),
  reference: `YCG-2026-${String(index + 1).padStart(6, '0')}`,
  student_id: student.id,
  program_id: DEFAULT_PROGRAM_ID,
  stage: student.status,
  // The generated roster is all first-year applicants. Transfer cases are
  // declared explicitly in the workflow showcase below, where the extra
  // requirements they carry can actually be demonstrated.
  education_background: 'first_year' satisfies EducationBackground,
  submitted_at: student.status === 'lead' ? null : daysAgo(100 - index * 3),
  decided_at: ['admitted', 'letter_issued', 'visa_processing', 'arrived'].includes(student.status)
    ? daysAgo(40 - index)
    : null,
  case_stage_override: null,
  case_override_note: null,
  case_override_at: null,
  travel_started_at: null,
  departed_at: null,
  payment_received_at: null,
  payment_amount: null,
  payment_currency: null,
  payment_method: null,
  payment_recorded_by: null,
  payment_reference: null,
  // The contract workflow: five states, all unstarted. `paid` used to sit
  // between admission and travel; it is gone from the lifecycle and these
  // replace it. See 20261801000000_contract_workflow.sql.
  contract_generated_at: null,
  contract_ycg_signed_at: null,
  contract_ycg_signed_by: null,
  contract_sent_to_student_at: null,
  contract_student_signed_at: null,
  contract_confirmed_at: null,
  contract_confirmed_by: null,
  contract_signed_storage_path: null,
  contract_signed_file_name: null,
  contract_signed_mime_type: null,
  created_at: student.created_at,
  updated_at: student.updated_at,
})));

/* -------------------------------------------------------------------------- */
/*  Timeline                                                                  */
/* -------------------------------------------------------------------------- */

export const MOCK_EVENTS: ApplicationEvent[] = mockSingleton('mock_events', () => MOCK_APPLICATIONS.flatMap((application, index) => {
  const reached = STAGES.slice(0, STAGES.indexOf(application.stage) + 1);
  return reached.map((stage, step) => ({
    id: uuid('71', index * 10 + step + 1),
    application_id: application.id,
    stage,
    note: null,
    actor_id: null,
    created_at: daysAgo(100 - index * 3 - step * 2),
  }));
}));

/* -------------------------------------------------------------------------- */
/*  Documents                                                                 */
/* -------------------------------------------------------------------------- */

const DOC_KINDS: DocumentKind[] = ['diploma', 'transcript', 'photo', 'other'];
const DOC_STATUSES: DocumentStatus[] = ['pending', 'approved', 'rejected'];

export const MOCK_DOCUMENTS: StoredDocument[] = mockSingleton('mock_documents', () => MOCK_STUDENTS.flatMap((student, index) => {
  // Leads have not uploaded anything yet — an empty document tab is a real
  // state the UI has to handle.
  if (student.status === 'lead') return [];

  return Array.from({ length: 2 }, (_, k) => {
    const status = DOC_STATUSES[(index + k) % DOC_STATUSES.length]!;
    const id = uuid('81', index * 10 + k + 1);
    return {
      id,
      student_id: student.id,
      application_id: MOCK_APPLICATIONS[index]!.id,
      kind: DOC_KINDS[(index + k) % DOC_KINDS.length]!,
      status,
      storage_path: `${student.id}/${id}/document.pdf`,
      file_name: `document-${k + 1}.pdf`,
      size_bytes: 240_000 + k * 15_000,
      mime_type: 'application/pdf',
      uploaded_by: null,
      reviewed_by: status === 'pending' ? null : uuid('11', 1),
      reviewed_at: status === 'pending' ? null : daysAgo(Math.max(1, 40 - index)),
      rejection_reason:
        status === 'rejected' ? 'Scan is unreadable at the top edge. Please re-upload.' : null,
      created_at: daysAgo(80 - index * 2),
      updated_at: daysAgo(Math.max(1, 40 - index)),
    } satisfies StoredDocument;
  });
}));

/* -------------------------------------------------------------------------- */
/*  Admission letters                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Letters exist in two situations, matching the real workflow:
 *
 *  · An application that reached `letter_issued` or beyond has an ISSUED
 *    letter — the document the student is holding.
 *  · An application sitting at `admitted` has a DRAFT letter prepared but not
 *    yet released. This is the state `createForApplication` produces, and it
 *    is what the dashboard's "letters to finalise" queue is for.
 *
 * Without the draft case the queue would always be empty in development, and
 * an operations screen that can never show work is untestable.
 */
const LETTER_SOURCE_STAGES = ['admitted', 'letter_issued', 'visa_processing', 'arrived'] as const;

export const MOCK_LETTERS: AdmissionLetter[] = mockSingleton('mock_letters', () => MOCK_APPLICATIONS.filter((application) =>
  (LETTER_SOURCE_STAGES as readonly string[]).includes(application.stage),
).map((application, index) => {
  const isDraft = application.stage === 'admitted';
  return {
    id: uuid('91', index + 1),
    reference: `YCG-L-2026-${String(index + 1).padStart(6, '0')}`,
    student_id: application.student_id,
    application_id: application.id,
    program_id: null,
    academic_year: '2026/2027',
    status: isDraft ? 'draft' : 'issued',
    issued_at: isDraft ? null : daysAgo(30 - index),
    revoked_at: null,
    pdf_path: null,
    ycg_signed_at: null,
    ycg_signed_by: null,
    sent_to_student_at: null,
    student_signed_at: null,
    signed_storage_path: null,
    signed_file_name: null,
    signed_mime_type: null,
    admission_confirmed_at: null,
    admission_confirmed_by: null,
    created_at: daysAgo(32 - index),
    updated_at: daysAgo(30 - index),
  } satisfies AdmissionLetter;
}));

/* -------------------------------------------------------------------------- */
/*  Verification tokens                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Public verification references.
 *
 * Mirrors `public.verification_tokens`: the map holds the SHA-256 of each
 * reference, keyed by letter, and the raw value lives only in `raw` — which
 * stands in for "printed on the paper letter and nowhere else".
 *
 * In production the raw value never touches the database. Here it has to
 * exist somewhere for the dev QR code to resolve, so it is kept beside the
 * hash and clearly labelled. The shape is the one that survives; the `raw`
 * field is what disappears at integration.
 */
export type MockVerificationToken = {
  letterId: string;
  raw: string;
  tokenHash: string;
  revokedAt: string | null;
};

/** Opaque, unguessable, and carrying no information about the student. */
function referenceFor(index: number) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I/O/0/1 — misread in print
  let out = '';
  let seed = 0x9e3779b9 ^ (index * 2654435761);
  for (let i = 0; i < 12; i += 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    out += alphabet[seed % alphabet.length];
  }
  return out;
}

export const MOCK_VERIFICATION_TOKENS: MockVerificationToken[] = mockSingleton('mock_verification_tokens', () => MOCK_LETTERS.map(
  (letter, index) => {
    const raw = referenceFor(index);
    return {
      letterId: letter.id,
      raw,
      // Hashing happens in the repository (Node crypto is not available at
      // module scope in every runtime); this holds the raw for dev lookup.
      tokenHash: '',
      revokedAt: null,
    };
  },
));


/* ==========================================================================
   WORKFLOW SHOWCASE
   ==========================================================================

   Ten additional cases, each parked at a specific point of the operational
   lifecycle. Their purpose is NOT to fill the dashboard — it is to make every
   state of the lifecycle rail, the next-action engine and the letter/signature
   workflow reachable in development without hand-editing data.

   Every stage in `CASE_PATH` plus the exception states is represented, so a
   reviewer can open one of these and see exactly what that state looks like.

   All names are invented, every address is on `example.test` (RFC 6761,
   cannot receive mail), and `passport_number` stays null throughout — the same
   rules the rest of this file follows.
   ========================================================================== */

type WorkflowCase = {
  key: string;
  name: string;
  stage: ApplicationStage;
  /** Document kinds and the state each is in. */
  docs: readonly (readonly [DocumentKind, DocumentStatus])[];
  letter: null | {
    status: 'draft' | 'issued' | 'revoked';
    ycgSigned?: boolean;
    sentToStudent?: boolean;
    studentSigned?: boolean;
    confirmed?: boolean;
  };
  override?: 'admission_review' | 'additional_information_required';
  /** Stated at intake. Decides which documents the dossier requires. */
  background?: EducationBackground;
  /** Payment received. No longer a lifecycle stage — kept as a record. */
  paid?: boolean;
  /**
   * How far the CONTRACT has got. Named for the last step completed, so a
   * fixture reads as the stage it demonstrates.
   *
   * Required before `travel`: `applications_travel_order_ck` refuses
   * `travel_started_at` without `contract_confirmed_at`, and a fixture that
   * broke that rule would let the UI be built against a state production
   * cannot hold.
   */
  contract?: 'generated' | 'ycgSigned' | 'sentToStudent' | 'studentSigned' | 'confirmed';
  travel?: boolean;
  /** Student has actually departed — the signal that separates travel from preparation. */
  departed?: boolean;
  agencyIndex?: number | null;
};

/**
 * A complete FIRST-YEAR dossier.
 *
 * `passport` leads it because it leads DOSSIER_REQUIREMENTS. If a case that is
 * supposed to be complete stops being complete, this constant is the first
 * place to look — every `FULL_DOCS` case derives its completeness from it.
 */
const FULL_DOCS = [
  ['passport', 'approved'],
  ['photo', 'approved'],
  ['diploma', 'approved'],
] as const;

/** A complete TRANSFER dossier: the first-year set plus the two extras. */
const FULL_TRANSFER_DOCS = [
  ...FULL_DOCS,
  ['transcript', 'approved'],
  ['university_records', 'approved'],
] as const;

const WORKFLOW_CASES: readonly WorkflowCase[] = [
  { key: 'w01', name: 'Anaïs Bertrand', stage: 'lead', docs: [], letter: null, agencyIndex: null },
  { key: 'w02', name: 'Youssef Kaddour', stage: 'documents_pending', docs: [], letter: null, agencyIndex: 0 },
  { key: 'w03', name: 'Priya Raman', stage: 'under_review',
    docs: [['photo', 'pending'], ['diploma', 'rejected']], letter: null, agencyIndex: 1 },
  { key: 'w04', name: 'Tomas Nkemdirim', stage: 'under_review',
    docs: [['photo', 'approved'], ['diploma', 'pending']], letter: null,
    override: 'additional_information_required', agencyIndex: 0 },
  { key: 'w05', name: 'Salma Cherkaoui', stage: 'under_review', docs: FULL_DOCS, letter: null, agencyIndex: 1 },
  { key: 'w06', name: 'Ivan Petrov', stage: 'under_review', docs: FULL_DOCS, letter: null,
    override: 'admission_review', agencyIndex: null },
  { key: 'w07', name: 'Chiamaka Eze', stage: 'admitted', docs: FULL_DOCS, letter: null, agencyIndex: 0 },
  { key: 'w08', name: 'Reza Farahani', stage: 'letter_issued', docs: FULL_DOCS,
    letter: { status: 'issued' }, agencyIndex: 1 },
  { key: 'w09', name: 'Aicha Diarra', stage: 'letter_issued', docs: FULL_DOCS,
    letter: { status: 'issued', ycgSigned: true, sentToStudent: true }, agencyIndex: 0 },
  { key: 'w10', name: 'Nikolai Volkov', stage: 'letter_issued', docs: FULL_DOCS,
    letter: { status: 'issued', ycgSigned: true, sentToStudent: true, studentSigned: true }, agencyIndex: null },
  { key: 'w11', name: 'Fatou Camara', stage: 'visa_processing', docs: FULL_DOCS,
    letter: { status: 'issued', ycgSigned: true, sentToStudent: true, studentSigned: true, confirmed: true },
    agencyIndex: 1 },
  /* ---- the contract, one fixture per step ------------------------------
     Every stage in CASE_PATH has to be demonstrable from an untouched fixture
     — `letter-workflow.ts` asserts exactly that — so the five contract stages
     get five cases. `w11b` keeps its payment as well, which is now what proves
     a payment and the contract are independent of each other.             */
  { key: 'w11b', name: 'Tomas Nyberg', stage: 'visa_processing', docs: FULL_DOCS,
    letter: { status: 'issued', ycgSigned: true, sentToStudent: true, studentSigned: true, confirmed: true },
    paid: true, contract: 'confirmed', agencyIndex: 0 },
  { key: 'w11c', name: 'Leila Haddad', stage: 'visa_processing', docs: FULL_DOCS,
    letter: { status: 'issued', ycgSigned: true, sentToStudent: true, studentSigned: true, confirmed: true },
    contract: 'generated', agencyIndex: 1 },
  { key: 'w11d', name: 'Idris Bello', stage: 'visa_processing', docs: FULL_DOCS,
    letter: { status: 'issued', ycgSigned: true, sentToStudent: true, studentSigned: true, confirmed: true },
    contract: 'ycgSigned', agencyIndex: 0 },
  { key: 'w11e', name: 'Marta Kowalska', stage: 'visa_processing', docs: FULL_DOCS,
    letter: { status: 'issued', ycgSigned: true, sentToStudent: true, studentSigned: true, confirmed: true },
    contract: 'sentToStudent', agencyIndex: null },
  { key: 'w11f', name: 'Youssef Amrani', stage: 'visa_processing', docs: FULL_DOCS,
    letter: { status: 'issued', ycgSigned: true, sentToStudent: true, studentSigned: true, confirmed: true },
    contract: 'studentSigned', agencyIndex: 1 },
  { key: 'w12', name: 'Hugo Marchand', stage: 'visa_processing', docs: FULL_DOCS,
    letter: { status: 'issued', ycgSigned: true, sentToStudent: true, studentSigned: true, confirmed: true },
    travel: true, agencyIndex: 0 },
  { key: 'w12b', name: 'Sofia Almeida', stage: 'visa_processing', docs: FULL_DOCS,
    letter: { status: 'issued', ycgSigned: true, sentToStudent: true, studentSigned: true, confirmed: true },
    travel: true, departed: true, agencyIndex: 1 },
  { key: 'w13', name: 'Lucia Moretti', stage: 'arrived', docs: FULL_DOCS,
    letter: { status: 'issued', ycgSigned: true, sentToStudent: true, studentSigned: true, confirmed: true },
    travel: true, agencyIndex: null },
  { key: 'w14', name: 'Karim Bouzid', stage: 'rejected',
    docs: [['photo', 'approved'], ['diploma', 'rejected']], letter: null, agencyIndex: 1 },
  { key: 'w15', name: 'Emma Lindqvist', stage: 'withdrawn', docs: [['photo', 'approved']], letter: null, agencyIndex: 0 },

  /* ---- education background: the three cases the admission gate turns on --
     w16  a TRANSFER applicant whose dossier is complete — admissible.
     w17  a TRANSFER applicant who has NOT sent the transcript or the
          university records. This is the case the old document-based
          inference got wrong: with no transcript on file it read as a
          first-year applicant, the dossier reported itself complete, and the
          admit button opened. The stated background now keeps both documents
          on the checklist, so the case sits at admission_review with a
          visibly incomplete dossier and the server action refuses to admit.

     The first-year control is w06 above: same stage, same override, complete
     dossier, and admissible — so the two differ in exactly one variable.
     ------------------------------------------------------------------- */
  { key: 'w16', name: 'Dario Esposito', stage: 'under_review', docs: FULL_TRANSFER_DOCS,
    letter: null, override: 'admission_review', background: 'transfer', agencyIndex: 1 },
  { key: 'w17', name: 'Meriem Haddadi', stage: 'under_review', docs: FULL_DOCS,
    letter: null, override: 'admission_review', background: 'transfer', agencyIndex: 0 },

  /* ---- F6: signed by YCG but not yet released ---------------------------
     The seventeenth lifecycle state, and the one that was previously
     unreachable. A letter YCG has stamped but not sent used to derive as
     `waiting_student_signature`, which told the admin to wait for a signature
     on a document nobody had handed over. `sent_to_student_at` separates them.
     ------------------------------------------------------------------- */
  { key: 'w19', name: 'Léa Fontaine', stage: 'letter_issued', docs: FULL_DOCS,
    letter: { status: 'issued', ycgSigned: true }, agencyIndex: 0 },
];

const wIndex = (key: string) => 900 + WORKFLOW_CASES.findIndex((c) => c.key === key);

export const WORKFLOW_STUDENTS: Student[] = mockSingleton('workflow_students', () => WORKFLOW_CASES.map((c, i) => {
  const n = wIndex(c.key);
  const agency = c.agencyIndex === null || c.agencyIndex === undefined
    ? null
    : MOCK_AGENCIES[c.agencyIndex]!.id;
  return {
    id: uuid('52', n),
    profile_id: null,
    full_name: c.name,
    email: `${c.key}@example.test`,
    phone: null,
    nationality: pick(NATIONALITIES),
    city: pick(CITIES),
    date_of_birth: null,
    source: (agency ? 'agency' : 'direct') satisfies StudentSource,
    agency_id: agency,
    status: c.stage,
    created_at: daysAgo(90 - i * 3),
    updated_at: daysAgo(Math.max(1, 30 - i)),
  };
}));

/**
 * Has this fixture reached at least the given contract step?
 *
 * The five steps are cumulative — a confirmed contract was also generated,
 * signed and sent — so a fixture declares only its furthest point and this
 * fills in everything before it. Writing five booleans per fixture instead
 * would eventually produce one that says "confirmed but never sent", which the
 * database CHECK would refuse.
 *
 * A travelling case counts as fully contracted, because
 * `applications_travel_order_ck` refuses `travel_started_at` without
 * `contract_confirmed_at`.
 *
 * Declared above WORKFLOW_APPLICATIONS on purpose: that array is built at
 * module evaluation time and calls this, and `const CONTRACT_ORDER` is not
 * hoisted the way the function declaration is.
 */
const CONTRACT_ORDER = ['generated', 'ycgSigned', 'sentToStudent', 'studentSigned', 'confirmed'] as const;

function contractReached(c: WorkflowCase, step: (typeof CONTRACT_ORDER)[number]): boolean {
  if (c.travel || c.departed) return true;
  if (!c.contract) return false;
  return CONTRACT_ORDER.indexOf(c.contract) >= CONTRACT_ORDER.indexOf(step);
}

export const WORKFLOW_APPLICATIONS: Application[] = mockSingleton('workflow_applications', () => WORKFLOW_CASES.map((c, i) => {
  const n = wIndex(c.key);
  return {
    id: uuid('62', n),
    reference: `YCG-2026-${String(n).padStart(6, '0')}`,
    student_id: WORKFLOW_STUDENTS[i]!.id,
    program_id: DEFAULT_PROGRAM_ID,
    stage: c.stage,
    education_background: c.background ?? 'first_year',
    submitted_at: c.stage === 'lead' ? null : daysAgo(85 - i * 3),
    decided_at: ['admitted', 'letter_issued', 'visa_processing', 'arrived', 'rejected'].includes(c.stage)
      ? daysAgo(40 - i)
      : null,
    case_stage_override: c.override ?? null,
    case_override_note: c.override === 'additional_information_required'
      ? 'Please provide a certified translation of the diploma.'
      : null,
    case_override_at: c.override ? daysAgo(20) : null,
    travel_started_at: c.travel ? daysAgo(10) : null,
    departed_at: c.departed ? daysAgo(4) : null,
    /* ---- payment, which is no longer a lifecycle position ----------------
       A paid case is still a paid case; it simply does not move the stage and
       does not gate travel any more. `c.travel` no longer implies it.       */
    payment_received_at: c.paid ? daysAgo(12) : null,
    payment_amount: c.paid ? 3500 : null,
    payment_currency: c.paid ? 'USD' : null,
    payment_method: c.paid ? ('cash' as const) : null,
    payment_recorded_by: c.paid ? uuid('11', 1) : null,
    payment_reference: null,
    /* ---- the contract ----------------------------------------------------
       Each timestamp is set when the fixture has reached AT LEAST that step,
       so `contract: 'confirmed'` fills all five and derives to
       `contract_confirmed` — the ordering `applications_contract_order_ck`
       requires. A travelling case implies a confirmed contract for the same
       reason it used to imply a payment: the CHECK refuses anything else.   */
    contract_generated_at: contractReached(c, 'generated') ? daysAgo(14) : null,
    contract_ycg_signed_at: contractReached(c, 'ycgSigned') ? daysAgo(13) : null,
    contract_ycg_signed_by: contractReached(c, 'ycgSigned') ? uuid('11', 1) : null,
    contract_sent_to_student_at: contractReached(c, 'sentToStudent') ? daysAgo(12) : null,
    contract_student_signed_at: contractReached(c, 'studentSigned') ? daysAgo(11) : null,
    contract_confirmed_at: contractReached(c, 'confirmed') ? daysAgo(11) : null,
    contract_confirmed_by: contractReached(c, 'confirmed') ? uuid('11', 1) : null,
    /* The returned document. `applications_contract_order_ck` refuses a
       student signature with no stored key, so a fixture that has signed
       carries one — pointing at nothing, as it does in mock mode. */
    contract_signed_storage_path: contractReached(c, 'studentSigned')
      ? `${WORKFLOW_STUDENTS[i]!.id}/${uuid('62', n)}/signed-contract`
      : null,
    contract_signed_file_name: contractReached(c, 'studentSigned')
      ? 'signed-contract.pdf'
      : null,
    contract_signed_mime_type: contractReached(c, 'studentSigned')
      ? 'application/pdf'
      : null,
    created_at: WORKFLOW_STUDENTS[i]!.created_at,
    updated_at: WORKFLOW_STUDENTS[i]!.updated_at,
  };
}));

export const WORKFLOW_DOCUMENTS: StoredDocument[] = mockSingleton('workflow_documents', () => WORKFLOW_CASES.flatMap((c, i) =>
  c.docs.map(([kind, status], k) => {
    const n = wIndex(c.key) * 10 + k;
    const id = uuid('82', n);
    return {
      id,
      student_id: WORKFLOW_STUDENTS[i]!.id,
      application_id: WORKFLOW_APPLICATIONS[i]!.id,
      kind,
      status,
      storage_path: `${WORKFLOW_STUDENTS[i]!.id}/${id}/document.pdf`,
      file_name: `${kind}.pdf`,
      size_bytes: 210_000 + k * 9_000,
      mime_type: 'application/pdf',
      uploaded_by: null,
      reviewed_by: status === 'pending' ? null : uuid('11', 1),
      reviewed_at: status === 'pending' ? null : daysAgo(25 - i),
      rejection_reason: status === 'rejected'
        ? 'The scan is cut off along the top edge. Please re-upload the full page.'
        : null,
      created_at: daysAgo(60 - i * 2 - k),
      updated_at: daysAgo(Math.max(1, 25 - i)),
    } satisfies StoredDocument;
  }),
));

export const WORKFLOW_LETTERS: AdmissionLetter[] = mockSingleton('workflow_letters', () => WORKFLOW_CASES.flatMap((c, i) => {
  if (!c.letter) return [];
  const n = wIndex(c.key);
  const L = c.letter;
  return [{
    id: uuid('92', n),
    reference: `YCG-L-2026-${String(n).padStart(6, '0')}`,
    student_id: WORKFLOW_STUDENTS[i]!.id,
    application_id: WORKFLOW_APPLICATIONS[i]!.id,
    program_id: null,
    academic_year: '2026/2027',
    status: L.status,
    issued_at: L.status === 'draft' ? null : daysAgo(35 - i),
    revoked_at: L.status === 'revoked' ? daysAgo(5) : null,
    pdf_path: null,
    ycg_signed_at: L.ycgSigned ? daysAgo(30 - i) : null,
    ycg_signed_by: L.ycgSigned ? uuid('11', 1) : null,
    sent_to_student_at: L.sentToStudent ? daysAgo(29 - i) : null,
    student_signed_at: L.studentSigned ? daysAgo(20 - i) : null,
    // A signed letter has a returned file; the constraint in the migration
    // requires it, and the fixtures honour the same rule.
    signed_storage_path: L.studentSigned ? `${WORKFLOW_STUDENTS[i]!.id}/signed-letter.pdf` : null,
    signed_file_name: L.studentSigned ? 'signed-admission-letter.pdf' : null,
    signed_mime_type: L.studentSigned ? 'application/pdf' : null,
    admission_confirmed_at: L.confirmed ? daysAgo(15 - i) : null,
    admission_confirmed_by: L.confirmed ? uuid('11', 1) : null,
    created_at: daysAgo(37 - i),
    updated_at: daysAgo(Math.max(1, 15 - i)),
  } satisfies AdmissionLetter];
}));

// Appended so the showcase cases appear alongside the generated roster rather
// than replacing it — existing screens and tests keep their data.
//
// GUARDED, because these seed the SHARED arrays by statement rather than by
// initialiser: a second module instance running them again would append the
// showcase cases to a roster that already has them. See ./store.ts.
if (MOCK_STORE_IS_PRIMARY) {
  for (const student of [...MOCK_STUDENTS, ...WORKFLOW_STUDENTS]) {
    MOCK_PASSPORTS.set(student.id, `ZZ${student.id.replace(/\D/g, '').slice(0, 7).padEnd(7, '0')}`);
  }

  MOCK_STUDENTS.push(...WORKFLOW_STUDENTS);
  MOCK_APPLICATIONS.push(...WORKFLOW_APPLICATIONS);
  MOCK_DOCUMENTS.push(...WORKFLOW_DOCUMENTS);
  MOCK_LETTERS.push(...WORKFLOW_LETTERS);
}

/* -------------------------------------------------------------------------- */
/*  The payment ledger                                                        */
/* -------------------------------------------------------------------------- */

/**
 * ACCOUNTS AND PAYMENTS ARE SEPARATE ARRAYS, as they are separate tables.
 *
 * The fixtures deliberately demonstrate all four statuses, because the
 * dashboard filters on them and a filter with no matching row proves nothing:
 *
 *   notConfigured — every case with no account here. The majority.
 *   unpaid        — w06: an account is open, nothing has arrived.
 *   partial       — w11: the worked example — 500 + 200 + 800 against 3,000.
 *   paid          — w11b: one payment settling the account in full, and w12,
 *                   which is what the OLD all-or-nothing scheme migrates to.
 *
 * The snapshot columns are written out longhand rather than computed, for the
 * same reason the database freezes them: they are the historical fact a
 * receipt states, and a fixture that recomputed them would hide a bug where
 * the production trigger does not.
 */
export const MOCK_PAYMENT_ACCOUNTS: PaymentAccountRow[] = mockSingleton('mock_payment_accounts', () => []);
export const MOCK_PAYMENTS: PaymentRow[] = mockSingleton('mock_payments', () => []);

// Guarded for the same reason as the roster merge above: this block seeds the
// SHARED arrays by pushing into them. See ./store.ts.
if (MOCK_STORE_IS_PRIMARY) {
  const appOf = (key: string) => {
    const student = WORKFLOW_STUDENTS.find((s) => s.email === `${key}@example.test`)!;
    return WORKFLOW_APPLICATIONS.find((a) => a.student_id === student.id)!;
  };
  const ADMIN = uuid('11', 1);

  const account = (
    key: string,
    totalDue: number,
    currency: string,
    openedDaysAgo: number,
  ): string => {
    const application = appOf(key);
    MOCK_PAYMENT_ACCOUNTS.push({
      application_id: application.id,
      total_due: totalDue,
      currency,
      note: null,
      opened_by: ADMIN,
      created_at: daysAgo(openedDaysAgo),
      updated_at: daysAgo(openedDaysAgo),
    });
    return application.id;
  };

  /* ---- w06: an account with nothing against it ------------------------- */
  account('w06', 3000, 'EUR', 60);

  /* ---- w11: the worked example ----------------------------------------
     3,000 EUR due; 500 then 200 then 800 arrive; 1,500 remains.          */
  const partial = account('w11', 3000, 'EUR', 90);
  const INSTALMENTS: Array<[number, string, PaymentRow['method'], number, number]> = [
    // amount, paid_on, method, paid_after, balance_after
    [500, '2026-08-01', 'cash', 500, 2500],
    [200, '2026-10-15', 'bank' as never, 700, 2300],
    [800, '2026-12-01', 'check', 1500, 1500],
  ];
  INSTALMENTS.forEach(([amount, paidOn, method, paidAfter, balanceAfter], index) => {
    MOCK_PAYMENTS.push({
      id: uuid('71', index + 1),
      application_id: partial,
      sequence: index + 1,
      amount,
      currency: 'EUR',
      // `bank` is not in the enum; the middle instalment is a transfer, which
      // the four boxes on the paper receipt call a money order.
      method: method === ('bank' as never) ? 'money_order' : method,
      paid_on: paidOn,
      reference: index === 2 ? 'CHQ-4471' : null,
      note: null,
      total_due_at_payment: 3000,
      paid_after: paidAfter,
      balance_after: balanceAfter,
      recorded_at: `${paidOn}T09:00:00.000Z`,
      recorded_by: ADMIN,
    });
  });

  /* ---- w11b: settled in one payment ------------------------------------ */
  const settled = account('w11b', 3500, 'USD', 40);
  MOCK_PAYMENTS.push({
    id: uuid('71', 9),
    application_id: settled,
    sequence: 1,
    amount: 3500,
    currency: 'USD',
    method: 'cash',
    paid_on: daysAgo(12).slice(0, 10),
    reference: null,
    note: null,
    total_due_at_payment: 3500,
    paid_after: 3500,
    balance_after: 0,
    recorded_at: daysAgo(12),
    recorded_by: ADMIN,
  });
}

/**
 * Everything the OLD scheme recorded, carried across — the mock's counterpart
 * of section 7 of `20262001000000_payment_ledger.sql`.
 *
 * Written as the same transformation rather than by hand, so the two paths
 * cannot drift: an application with `payment_received_at` gets an account whose
 * total due IS the amount paid, and a single payment settling it. That is the
 * truth under the old rules, where a payment was all-or-nothing.
 */
if (MOCK_STORE_IS_PRIMARY) for (const application of MOCK_APPLICATIONS) {
  if (!application.payment_received_at || !application.payment_amount) continue;
  if (MOCK_PAYMENT_ACCOUNTS.some((a) => a.application_id === application.id)) continue;

  const currency = application.payment_currency ?? 'USD';
  MOCK_PAYMENT_ACCOUNTS.push({
    application_id: application.id,
    total_due: application.payment_amount,
    currency,
    note: null,
    opened_by: application.payment_recorded_by,
    created_at: application.payment_received_at,
    updated_at: application.payment_received_at,
  });
  MOCK_PAYMENTS.push({
    id: `migrated-${application.id}`,
    application_id: application.id,
    sequence: 1,
    amount: application.payment_amount,
    currency,
    method: application.payment_method ?? 'cash',
    paid_on: application.payment_received_at.slice(0, 10),
    reference: application.payment_reference,
    note: null,
    total_due_at_payment: application.payment_amount,
    paid_after: application.payment_amount,
    balance_after: 0,
    recorded_at: application.payment_received_at,
    recorded_by: application.payment_recorded_by,
  });
}
