import 'server-only';

import type {
  AdmissionLetter,
  DocumentKind,
  Agency,
  AgencyStatus,
  Application,
  ApplicationEvent,
  ApplicationStage,
  DocumentStatus,
  EducationBackground,
  LetterStatus,
  PaymentMethod,
  AcademicLevel,
  NotificationType,
  Student,
  StoredDocument,
  StudentSource,
  UserRole,
} from '@/types';
/**
 * The checklist type, imported rather than restated. `dossierByStudent()`
 * returns exactly what `buildDossier()` produces — if this were a local
 * structural copy, the two could drift and the compiler would not notice.
 */
import type { DossierState } from '@/features/cases/requirements';
/**
 * The tariff types, imported rather than restated: `ProgramSummary.tariff` is
 * exactly what `resolveTariff()` returns, and a structural copy here could
 * drift from it without the compiler noticing.
 */
import type { LevelTariff, ResolvedTariff } from '@/features/programs/levels';

/**
 * REPOSITORY CONTRACTS
 * ====================
 *
 * The seam between the UI and whatever is actually storing data.
 *
 * Today every implementation is a mock (`./mock/*`). When the Supabase project
 * exists, a `SupabaseStudentRepository` implements the same interface and the
 * factory in `./index.ts` returns it instead. No page, component or service
 * changes — that is the entire point of the seam.
 *
 * DELIBERATELY NOT GENERIC
 * There is no `Repository<T>` base with `findAll/findOne/save`. A generic CRUD
 * base would force every caller through the lowest common denominator and hide
 * the queries that actually matter (students filtered by agency and stage,
 * documents grouped by review status). Each repository exposes the handful of
 * operations its screens genuinely need, named after what they do.
 *
 * SERVER ONLY
 * `import 'server-only'` fails the build if any of this is pulled into a
 * Client Component. Repositories will eventually hold privileged queries, and
 * a data layer that can be imported into the browser is a data layer that will
 * be imported into the browser.
 *
 * SCOPING IS NOT THE UI'S JOB
 * Every method takes a `RepositoryContext` carrying the caller's role and
 * agency. Mock implementations filter on it; Supabase implementations will
 * mostly ignore it, because RLS already scopes every row at the database. The
 * context exists so the mocks reproduce production behaviour — a partner must
 * never see another agency's students in mock data either, or the UI gets
 * built against a reality that will not exist.
 */

export type RepositoryContext = {
  role: 'admin' | 'partner';
  /** Non-null for partners. Mock repositories scope every read to it. */
  agencyId: string | null;
  /**
   * WHO IS ASKING, for the data that is personal rather than organisational.
   *
   * Everything else in this product is scoped by role and agency, and neither
   * identifies a person — two admins share a scope. Notifications do not: they
   * are addressed to somebody, and read state is theirs alone.
   *
   * In Supabase this is redundant, and deliberately so: `auth.uid()` in the
   * policy is the control, and passing the wrong id here changes nothing the
   * database returns. The MOCK has no session to ask, so this is what lets it
   * reproduce the same isolation rather than being more permissive than
   * production.
   *
   * Optional because every pre-existing caller predates it and none of them
   * reads anything personal.
   */
  userId?: string | null;
};

export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
};

export type StudentFilters = {
  search?: string;
  source?: StudentSource | 'all';
  agencyId?: string | 'all';
  stage?: ApplicationStage | 'all';
  page?: number;
  pageSize?: number;
};

export type ApplicationFilters = {
  search?: string;
  stage?: ApplicationStage | 'all';
  source?: StudentSource | 'all';
  agencyId?: string | 'all';
  page?: number;
  pageSize?: number;
};

export type DocumentFilters = {
  search?: string;
  status?: DocumentStatus | 'all';
  kind?: DocumentKind | 'all';
  agencyId?: string | 'all';
  page?: number;
  pageSize?: number;
};

/**
 * A student row joined with the labels the CRM lists need.
 *
 * There is no `passport_number` to omit any more: it lives in
 * `student_identity`, a separate admin-only table, so no student projection
 * can carry it by accident.
 *
 * `application_id` rides along beside the reference so a list screen can link
 * straight to the application without one extra query per row.
 */
export type StudentListRow = Student & {
  agency_name: string | null;
  application_id: string | null;
  application_reference: string | null;
};

/**
 * The student record and its agency.
 *
 * Applications, documents and the timeline are deliberately NOT bundled here.
 * They belong to their own repositories, and the student page composes from
 * those — so there is exactly one implementation of "documents for a student"
 * feeding both /admin/students/[id] and /admin/documents.
 */
export type StudentDetail = {
  student: Student;
  agency: Agency | null;
};

/** Everything the application detail page needs, assembled in one call. */
export type ApplicationDetail = {
  application: Application;
  student: Student;
  agency: Agency | null;
  timeline: ApplicationEvent[];
};

export type ApplicationListRow = Application & {
  student_name: string;
  student_source: StudentSource;
  agency_name: string | null;
};

/**
 * A stage-change event with enough context to render outside its application.
 *
 * The dashboard activity feed needs "who and which application" beside every
 * event; without these joined fields it would have to fetch each application
 * separately to label a single row.
 */
export type ApplicationEventRow = ApplicationEvent & {
  student_id: string;
  student_name: string;
  application_reference: string;
};

export type DocumentListRow = StoredDocument & {
  student_name: string;
  agency_name: string | null;
};

/**
 * One document plus the context the review workspace needs, in a single call.
 *
 * `siblings` is every other document belonging to the same student, so the
 * reviewer can move through a case without a query per row. It carries only
 * what the rail renders — never `storage_path`.
 */
export type DocumentSibling = {
  id: string;
  kind: DocumentKind;
  status: DocumentStatus;
  file_name: string;
};

export type DocumentDetail = {
  document: StoredDocument;
  student: Student;
  agency: Agency | null;
  application: Application | null;
  siblings: DocumentSibling[];
  /** Next pending document for this student, if any. Drives "review next". */
  nextPendingId: string | null;
};

/**
 * A short-lived URL for a private storage object.
 *
 * The bucket is private and stays private. This is minted server-side, per
 * request, for one object, and expires — it is never stored, never rendered
 * into a link the browser can keep, and never derived on the client.
 */
export type SignedDocumentUrl = {
  url: string;
  /** Seconds until the URL stops working. */
  expiresIn: number;
  mimeType: string;
  fileName: string;
};

/**
 * Per-student document tally, for list screens that show a status column
 * without loading every document row.
 */
export type DocumentStatusSummary = {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
};

/** Counts for the dashboard. Every field is a count of mock rows, not a claim. */
export type DashboardMetrics = {
  students: number;
  applications: number;
  pendingDocuments: number;
  pendingReviews: number;
  admissionLetters: number;
  partners: number;
  /** Stage -> count, for the status overview. */
  byStage: Record<ApplicationStage, number>;
};

export interface StudentRepository {
  list(ctx: RepositoryContext, filters: StudentFilters): Promise<Page<StudentListRow>>;
  getById(ctx: RepositoryContext, id: string): Promise<StudentDetail | null>;
  recent(ctx: RepositoryContext, limit: number): Promise<StudentListRow[]>;
  count(ctx: RepositoryContext): Promise<number>;
  /**
   * LIVE SEARCH, for the box in the header.
   *
   * SEPARATE FROM `list`, and not a thin wrapper on it. `list` answers "show
   * me a page of students, filtered and sorted, with their agency and document
   * counts" — a heavier row than a dropdown should ever fetch, and paginated,
   * which a type-ahead has no use for. This returns a handful of narrow rows
   * and stops.
   *
   * IT APPLIES THE SAME AUTHORISATION. Same scoping, same admin-only passport
   * rule: a partner searching is searching their own agency's students, and a
   * partner typing a passport number matches nothing at all. Nothing here is
   * filtered in the browser.
   */
  search(
    ctx: RepositoryContext,
    term: string,
    limit: number,
  ): Promise<StudentSearchHit[]>;
  /**
   * ERASES a student and everything attached to them. Admin only. No undo.
   *
   * This is the one hard delete in the product, and it is deliberate: the rest
   * of the system withdraws rather than destroys — a program is deactivated, a
   * letter is revoked, an application is rejected — because history has to
   * stay readable. This exists for the other case: a duplicate, a test record,
   * or a person exercising a right to erasure.
   *
   * WHAT GOES, AND IN WHAT ORDER
   *
   * `documents` and `applications` cascade from the student row, and
   * `application_events` cascade from the application. `admission_letters`
   * does NOT: it is `on delete restrict`, because an issued letter is a
   * document the world may hold a copy of, and the schema refuses to let one
   * disappear as a side effect. So letters are removed explicitly first, and a
   * caller who does not want that should not be calling this.
   *
   * STORAGE OBJECTS GO TOO. Deleting the rows and leaving passport scans in
   * the bucket is not deletion, and it is the part a database cascade cannot
   * do for you.
   */
  delete(ctx: RepositoryContext, id: string): Promise<{ ok: boolean; error?: string }>;
  /**
   * The passport number, for an admin.
   *
   * A separate read because the column is REVOKED at column level from
   * `authenticated` — naming it in an ordinary select raises 42501. The
   * database function checks `is_admin()` itself, so a partner calling this
   * gets null rather than a value, whatever the application layer believes.
   *
   * Returns null when the caller is not an admin, when the student is not
   * visible, or when no number is on file.
   */
  passportNumber(ctx: RepositoryContext, id: string): Promise<string | null>;
}

export interface ApplicationRepository {
  list(ctx: RepositoryContext, filters: ApplicationFilters): Promise<Page<ApplicationListRow>>;
  getById(ctx: RepositoryContext, id: string): Promise<ApplicationDetail | null>;
  listByStudent(ctx: RepositoryContext, studentId: string): Promise<Application[]>;
  recent(ctx: RepositoryContext, limit: number): Promise<ApplicationListRow[]>;
  /**
   * Most recent stage changes across every application the caller can see.
   *
   * Scoped exactly like `list` — an event is visible only if its application
   * is. Feeds the dashboard activity stream, which would otherwise need one
   * `getById` per row.
   */
  recentEvents(ctx: RepositoryContext, limit: number): Promise<ApplicationEventRow[]>;
  countByStage(ctx: RepositoryContext): Promise<Record<ApplicationStage, number>>;
  count(ctx: RepositoryContext): Promise<number>;
  /**
   * Advances an application. The repository re-validates the transition, so an
   * invalid stage cannot be reached by crafting a request — the UI only hides
   * the buttons, which is not a control.
   */
  advanceStage(
    ctx: RepositoryContext,
    id: string,
    stage: ApplicationStage,
    actorId: string,
  ): Promise<{ ok: boolean; error?: string }>;
  /**
   * The admission decision.
   *
   * Separate from `advanceStage` on purpose. Advancing a stage is a mechanical
   * move along a map; admitting a student is a decision with preconditions of
   * its own — the case must actually be at `admission_review`, and for an
   * admission the dossier must be complete. Folding it into `advanceStage`
   * would mean either those preconditions guard every transition, or they
   * guard none.
   *
   * The repository re-derives the case stage and re-builds the dossier from
   * stored records before acting. It does not accept either as an argument,
   * because a caller that could pass "the dossier is complete" is a caller
   * that could lie about it.
   */
  decideAdmission(
    ctx: RepositoryContext,
    id: string,
    decision: AdmissionDecision,
    actorId: string,
  ): Promise<{ ok: boolean; error?: string }>;
  /**
   * The three travel moves, on the columns the case-workflow migration already
   * carries. No second travel state is introduced: `travel_started_at` opens
   * preparation, `departed_at` is the departure, and arrival is the existing
   * `application_stage = 'arrived'`.
   *
   * Each re-derives the case stage and re-checks `CASE_TRANSITIONS`, so the
   * order cannot be skipped by calling them out of sequence.
   */
  advanceTravel(
    ctx: RepositoryContext,
    id: string,
    step: TravelStep,
    actorId: string,
  ): Promise<{ ok: boolean; error?: string }>;
  /**
   * THE PUBLIC INTAKE. Creates the student, the application, every attached
   * document and the opening timeline event as ONE operation.
   *
   * WHY ONE METHOD AND NOT THREE
   *
   * A wizard that called `createStudent`, then `createApplication`, then
   * `attachDocuments` has two points at which it can stop halfway, and both
   * produce garbage an admin has to clean up by hand: a student row with no
   * application (invisible in every queue, unopenable as a case) or an
   * application with no dossier (a case that reports itself complete because
   * nothing was required). Neither is recoverable from the UI.
   *
   * So the boundary is the whole submission. The Supabase implementation runs
   * it as a single RPC/transaction; the mock builds every row before pushing
   * any of them, so a rejected submission leaves the fixtures untouched.
   *
   * NO RepositoryContext. The caller is an anonymous visitor on the public
   * site, exactly like `letters.verify()`. Everything about the resulting
   * records is decided here — source, stage, reference — never by the client.
   */
  submitApplication(input: ApplicationSubmission): Promise<SubmissionResult>;

  /**
   * AGENCY INTAKE — the same submission, filed by a partner for their own
   * student.
   *
   * TAKES A CONTEXT WHERE `submitApplication` TAKES NONE, and that difference
   * is the whole security argument. The public one is anonymous, so it can
   * only ever write `source='direct'` with no agency; this one acts FOR
   * somebody, so it needs to know who — and it reads that from `ctx`, never
   * from `input`. There is no `agencyId` on `ApplicationSubmission` and there
   * must never be one: a field the browser can set is a field the browser can
   * set to another agency.
   *
   * In production this is `submit_partner_application()`, which re-derives the
   * agency from `current_agency_id()` inside the database and refuses a caller
   * who is not an ACTIVE partner. So even a repository that passed the wrong
   * context could not file a student under an agency the session does not
   * belong to.
   */
  submitForAgency(
    ctx: RepositoryContext,
    input: ApplicationSubmission,
  ): Promise<SubmissionResult>;
  /**
   * Takes a validated dossier into the admission queue.
   *
   * `admission_review` is one of the two stages nothing in the records can
   * imply — "an admin picked this up but has not decided" is indistinguishable
   * from "dossier complete, untouched". So it is the override, and this is the
   * only thing that sets it.
   *
   * It also advances the ACADEMIC stage to `under_review`, which is what makes
   * `admitted` reachable at all: `STAGE_TRANSITIONS` allows
   * `under_review -> admitted` and nothing else does. Without this step a case
   * that arrived through the public form could reach a complete dossier and
   * still be un-admittable, because it was created as a lead and nothing ever
   * moved it on.
   */
  startAdmissionReview(
    ctx: RepositoryContext,
    id: string,
    actorId: string,
  ): Promise<{ ok: boolean; error?: string }>;
}

export type TravelStep = 'start_preparation' | 'depart' | 'arrive';

/**
 * The five contract moves, named for what they assert rather than for the
 * stage they produce — `mark_sent` says a contract left YCG, whether it went by
 * email, by hand or by courier. No mail provider is invented here, exactly as
 * none is invented by the letter's `markSentToStudent`.
 *
 * The type survives as the name of the step in the UI and the Server Action;
 * the repository now exposes one method per step, on `ContractRepository`, so
 * that `recordStudentSignature` can take the file the other four do not have.
 */
export type ContractStep =
  | 'generate'
  | 'sign_ycg'
  | 'mark_sent'
  | 'record_student_signature'
  | 'confirm';

/**
 * The returned, student-signed CONTRACT, as the admin hands it over.
 *
 * Identical in shape and in honesty to `SignedLetterUpload`: `bytes` is null
 * in mock mode, because there is no bucket to put an object in and retaining
 * them in module state would be pretending. The file NAME and MIME TYPE are
 * real facts about what the admin selected and are recorded either way.
 */
export type SignedContractUpload = {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Null when storage is not connected. Never fabricated. */
  bytes: Uint8Array | null;
};

/**
 * Everything the contract workspace and the printed document need, projected.
 *
 * `contract_signed_storage_path` is NOT here and never will be. The returned
 * document is reachable only through `signedContractUrl`, minted per request.
 */
export type ContractDetail = {
  applicationId: string;
  studentId: string;
  /** Agreement № on the printed contract. `applications.reference`. */
  reference: string;
  studentName: string;
  email: string;
  phone: string | null;
  nationality: string | null;
  /** From `student_identity`, and only for a caller allowed to read it. */
  passportNumber: string | null;
  /** `programs.name` — the contract's "Speciality" line. */
  speciality: string | null;
  generatedAt: string | null;
  ycgSignedAt: string | null;
  ycgSignedBy: string | null;
  sentToStudentAt: string | null;
  studentSignedAt: string | null;
  confirmedAt: string | null;
  confirmedBy: string | null;
  /** Name of the returned document, if one was recorded. Never its key. */
  signedFileName: string | null;
};

/**
 * THE ENROLMENT CONTRACT.
 *
 * Deliberately shaped like `AdmissionLetterRepository`, method for method,
 * because it is the same workflow on a different instrument: generate, YCG
 * signs, released to the student, the returned copy is recorded, an admin
 * confirms. An admin who has learned one has learned the other, and a reviewer
 * comparing the two implementations can see at a glance that both enforce the
 * same rules.
 *
 * WHY IT IS ITS OWN NAMESPACE WHEN THE COLUMNS LIVE ON `applications`
 *
 * The columns are on `applications` for the reason the migration header gives
 * — the contract has no document table yet. That is a storage decision. This
 * is the CALLER'S view, and from a caller's side "the contract" is one thing
 * with five operations, not five more methods on an already large application
 * repository. When `public.contracts` lands, this interface does not change.
 *
 * EVERY MUTATION, WITHOUT EXCEPTION:
 *   · refuses a non-admin before touching anything
 *   · re-reads the authoritative row rather than trusting an argument
 *   · re-derives the case stage from stored records and re-checks
 *     CASE_TRANSITIONS
 *   · names the specific prerequisite that failed, not just "invalid"
 *   · writes the timestamp, and the actor id where a column exists for one
 */
export interface ContractRepository {
  /**
   * The contract's whole state for one application, or null when the caller
   * may not see it.
   *
   * Returns a projection, never a row: the storage key is stripped here, so a
   * caller cannot leak what it was never given.
   */
  getForCase(ctx: RepositoryContext, applicationId: string): Promise<ContractDetail | null>;
  /**
   * admission_confirmed -> contract_generated.
   *
   * Named `generateForCase` to match the letter's entry point from the case
   * workspace. It records that an enrolment contract exists for this case and
   * fixes its date; the DOCUMENT is produced on demand by
   * `features/contracts/export/pdf.ts`, which fills the client's own contract
   * PDF from the student's record, so there is no artefact to store at this
   * step and none is invented.
   */
  generateForCase(
    ctx: RepositoryContext,
    applicationId: string,
    actorId: string,
  ): Promise<{ ok: boolean; error?: string }>;
  /**
   * contract_generated -> contract_ycg_signed.
   *
   * A SCANNED/VISUAL signature applied to the paper, not a cryptographic one.
   * Records that it happened and who recorded it. Nothing in the product
   * claims otherwise, and unlike the letter no seal is rendered onto the
   * generated contract, because no signed-contract asset was supplied.
   */
  signByYcg(
    ctx: RepositoryContext,
    applicationId: string,
    actorId: string,
  ): Promise<{ ok: boolean; error?: string }>;
  /** contract_ycg_signed -> contract_sent_to_student. Asserts it left YCG. */
  markSentToStudent(
    ctx: RepositoryContext,
    applicationId: string,
    actorId: string,
  ): Promise<{ ok: boolean; error?: string }>;
  /**
   * contract_sent_to_student -> contract_student_signed.
   *
   * The file is REQUIRED. `applications_contract_order_ck` refuses a student
   * signature with no `contract_signed_storage_path`, and so does this.
   */
  recordStudentSignature(
    ctx: RepositoryContext,
    applicationId: string,
    file: SignedContractUpload,
    actorId: string,
  ): Promise<{ ok: boolean; error?: string }>;
  /**
   * contract_student_signed -> contract_confirmed. THE GATE ON TRAVEL.
   *
   * Requires both signatures AND the stored document, then records the
   * confirming admin — which the database also requires.
   */
  confirmContract(
    ctx: RepositoryContext,
    applicationId: string,
    actorId: string,
  ): Promise<{ ok: boolean; error?: string }>;
  /**
   * Short-lived signed URL for the returned signed contract.
   *
   * Same contract as `DocumentRepository.signedUrl` and the letter's
   * `signedLetterUrl`: minted server-side, per request, for one object; null
   * when the caller may not see it, when storage is unavailable, or in mock
   * mode where no object exists.
   */
  signedContractUrl(
    ctx: RepositoryContext,
    applicationId: string,
  ): Promise<SignedDocumentUrl | null>;
}


/* ==========================================================================
   THE PAYMENT LEDGER
   ==========================================================================

   A SEPARATE FEATURE, NOT A LIFECYCLE STAGE. Nothing in this section is read
   by `deriveCaseStage`, and no repository method below moves a case. A student
   may owe everything, half or nothing while their dossier runs from admission
   through the contract to travel; the two are independent by design, and
   `20262001000000_payment_ledger.sql` says so at the database.

   ONE ACCOUNT, MANY PAYMENTS. The account states what a case owes. The ledger
   states what has arrived. A student may have zero payments, one, or eleven —
   nothing here assumes a count, and `record()` is the only way a row appears.

   TOTALS ARE DERIVED. `PaymentSummary` is computed by summing the ledger, not
   read from a stored column. A running total that can disagree with the rows
   it summarises is a number nobody can adjudicate.
   ========================================================================== */

/**
 * Derived from the amounts, never stored and never set by hand.
 *
 *   notConfigured — no account exists. Distinct from `unpaid`: "we have not
 *                   agreed a figure" and "the figure is agreed and nothing has
 *                   arrived" are different facts and the dashboard shows them
 *                   differently.
 *   unpaid        — an account exists, the ledger is empty.
 *   partial       — some money has arrived, a balance remains.
 *   paid          — the ledger sums to the total due.
 */
export type PaymentStatus = 'notConfigured' | 'unpaid' | 'partial' | 'paid';

/** What one case owes. One row per application, opened explicitly by an admin. */
export type PaymentAccount = {
  applicationId: string;
  totalDue: number;
  /** ISO 4217. Every payment must match it; nothing here converts currencies. */
  currency: string;
  note: string | null;
  openedAt: string;
};

/**
 * One payment, as it will always be. Immutable — `payments` is append-only in
 * the database, so nothing in this product can rewrite one of these.
 *
 * THE THREE SNAPSHOT FIELDS ARE THE RECEIPT, NOT A CACHE. They record what was
 * true the moment the money was recorded. A slip printed in August must keep
 * saying "balance due 2,500" after October's payment brings the real balance
 * to 1,700, and after an admin later corrects the total due. Recomputing them
 * at render time would silently rewrite every receipt a student is holding.
 */
export type PaymentRecord = {
  id: string;
  applicationId: string;
  /** 1-based position in this case's history. Assigned by the database. */
  sequence: number;
  /** `YCG-2026-000012/02` — the application reference plus the sequence. */
  receiptNumber: string;
  amount: number;
  currency: string;
  method: PaymentMethod;
  /** ISO `YYYY-MM-DD`. When the money arrived, which an admin may backdate. */
  paidOn: string;
  reference: string | null;
  note: string | null;
  totalDueAtPayment: number;
  paidAfter: number;
  balanceAfter: number;
  /** When the system was told, as opposed to when the money arrived. */
  recordedAt: string;
};

/** Everything a list row or a panel header needs, all of it derived. */
export type PaymentSummary = {
  applicationId: string;
  status: PaymentStatus;
  currency: string;
  /** Null only when no account exists. */
  totalDue: number | null;
  totalPaid: number;
  /** Null only when no account exists. Never negative. */
  remaining: number | null;
  paymentCount: number;
  /** ISO date of the most recent payment, or null. */
  lastPaymentOn: string | null;
};

/**
 * The case workspace's whole financial picture in one read.
 *
 * `suggested` is what an account should be OPENED with — the programme's price
 * and currency when it has them. It is a suggestion resolved server-side, not
 * a source of truth: once the account exists, `account.totalDue` is the only
 * figure that matters and a later catalogue price change does not touch it.
 */
export type CasePaymentDetail = {
  summary: PaymentSummary;
  account: PaymentAccount | null;
  /** Newest first. */
  payments: PaymentRecord[];
  suggested: { totalDue: number | null; currency: string };
};

/** One row of the admin payments dashboard. */
export type PaymentListRow = {
  applicationId: string;
  applicationReference: string;
  studentId: string;
  studentName: string;
  agencyName: string | null;
  programName: string | null;
  status: PaymentStatus;
  currency: string;
  totalDue: number | null;
  totalPaid: number;
  remaining: number | null;
  paymentCount: number;
  lastPaymentOn: string | null;
};

export type PaymentFilters = {
  search?: string;
  status?: PaymentStatus | 'all';
  agencyId?: string | 'all';
  page?: number;
  pageSize?: number;
};

/**
 * Three figures for the top of the dashboard, and nothing more.
 *
 * Deliberately not a per-status count as well: the table already shows status
 * per row and the filter already counts them by selecting one. A KPI strip
 * that repeats what the table says is decoration.
 *
 * Amounts are summed ACROSS CURRENCIES ONLY WHEN THERE IS ONE. `currency` is
 * null when the accounts in scope do not share one, and the UI then shows the
 * counts without the sums rather than adding euros to dollars.
 */
export type PaymentStats = {
  accounts: number;
  totalDue: number;
  totalPaid: number;
  remaining: number;
  currency: string | null;
};

/** Opening or correcting an account. The currency is fixed once money exists. */
export type PaymentAccountInput = {
  totalDue: number;
  currency: string;
  note?: string;
};

/**
 * ONE PAYMENT, AS THE ADMIN RECORDS IT.
 *
 * Unlike the superseded `PaymentInput`, the AMOUNT IS AN INPUT here — that is
 * the whole point of a ledger: the operator knows what arrived and the system
 * does not. What the caller may NOT name is the sequence number or any of the
 * three snapshot figures; those are derived inside the database, because a
 * caller that could choose `balanceAfter` could print any figure on a receipt.
 */
export type RecordPaymentInput = {
  amount: number;
  method: PaymentMethod;
  /** ISO `YYYY-MM-DD`. */
  paidOn: string;
  /** A cheque number, a transfer id. Optional; printed when present. */
  reference?: string;
  note?: string;
};

/** One payment, resolved into everything its receipt prints. */
export type PaymentReceiptDetail = {
  payment: PaymentRecord;
  applicationReference: string;
  studentName: string;
  programName: string | null;
};

/**
 * THE PAYMENT LEDGER, AS THE APPLICATION SEES IT.
 *
 * ADMIN ONLY, at all three levels. Every method refuses a non-admin before it
 * touches anything; `payment_accounts` and `payments` have no partner policy
 * and no student policy at all, so a partner's PostgREST token cannot select a
 * row; and neither table is joined into any partner-facing projection. This
 * was an explicit decision — the alternative, letting agencies see their own
 * students' balances, was considered and declined.
 */
export interface PaymentRepository {
  /** The dashboard. Cases WITHOUT an account are included, as `notConfigured`. */
  list(ctx: RepositoryContext, filters: PaymentFilters): Promise<Page<PaymentListRow>>;
  /** The three figures above the dashboard table. */
  stats(ctx: RepositoryContext): Promise<PaymentStats>;
  /**
   * One case's account, ledger and derived summary.
   *
   * Returns null when the caller may not see the application at all — not when
   * the account is merely absent, which is a valid state with its own status.
   */
  forCase(ctx: RepositoryContext, applicationId: string): Promise<CasePaymentDetail | null>;
  /** Opens the account. Refuses if one already exists — this is not an upsert. */
  openAccount(
    ctx: RepositoryContext,
    applicationId: string,
    input: PaymentAccountInput,
    actorId: string,
  ): Promise<{ ok: boolean; error?: string }>;
  /**
   * Corrects the agreed total.
   *
   * Refuses a figure below what the ledger already holds, and refuses to
   * change the currency once any payment exists — both would make receipts
   * already issued misstate the account. The database refuses them too.
   */
  updateAccount(
    ctx: RepositoryContext,
    applicationId: string,
    input: PaymentAccountInput,
    actorId: string,
  ): Promise<{ ok: boolean; error?: string }>;
  /**
   * Appends one payment.
   *
   * Refuses, by name: a non-admin, an unknown application, a missing account,
   * a non-positive amount, a currency that is not the account's, and an amount
   * above the remaining balance. The last of those is refused here AND by
   * `payments_before_insert()`, so a caller that never comes through this
   * method still cannot overpay.
   */
  record(
    ctx: RepositoryContext,
    applicationId: string,
    input: RecordPaymentInput,
    actorId: string,
  ): Promise<{ ok: boolean; id?: string; error?: string }>;
  /** One payment with what its receipt needs. Null when unreachable. */
  receipt(ctx: RepositoryContext, paymentId: string): Promise<PaymentReceiptDetail | null>;
}

/**
 * ONE APPLICATION, AS THE PUBLIC FORM SUBMITS IT.
 *
 * `passport_number` and `date_of_birth` are absent on purpose — see the note
 * in `features/applications/intake.ts`. Nothing downstream reads them, and
 * they are the two most sensitive columns in the schema.
 */
export type ApplicationSubmission = {
  fullName: string;
  email: string;
  phone: string;
  /** ISO 3166-1 alpha-2. */
  nationality: string;
  /** City of residence. */
  city: string;
  /** ISO `YYYY-MM-DD`. Appears on the admission letter and the visa file. */
  dateOfBirth: string;
  /** Normalised passport number. Typed at intake — no scan is collected. */
  passportNumber: string;
  educationBackground: EducationBackground;
  programId: string;
  documents: readonly SubmittedDocument[];
};

export type SubmittedDocument = {
  kind: DocumentKind;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Null when storage is not connected. Never fabricated. */
  bytes: Uint8Array | null;
};

/**
 * One document added to a student who already exists.
 *
 * SEPARATE FROM `SubmittedDocument`, which belongs to an intake that creates
 * the student in the same breath. This one names the student it joins, because
 * by definition there is one — and `studentId` is the ONLY thing the caller
 * chooses. Whether they may write to it is decided by the repository and, in
 * production, by `documents_insert_partner`; the storage key is built
 * server-side from the id the database confirms, never from the client.
 */
export type StudentDocumentUpload = {
  studentId: string;
  kind: DocumentKind;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  bytes: Uint8Array;
};

export type SubmissionResult =
  | { ok: true; studentId: string; applicationId: string; reference: string }
  | { ok: false; error: string; missing?: readonly DocumentKind[] };

/**
 * What an admin may decide at `admission_review`, and nothing else.
 *
 * A discriminated union rather than a status plus optional strings: it makes
 * "rejected without a reason" and "information requested without a note"
 * unrepresentable rather than merely refused.
 */
export type AdmissionDecision =
  | { type: 'admit' }
  | { type: 'reject'; reason: string }
  | { type: 'request_information'; note: string };

export interface DocumentRepository {
  list(ctx: RepositoryContext, filters: DocumentFilters): Promise<Page<DocumentListRow>>;
  /** Single source for a student's documents — used by the student page too. */
  listByStudent(ctx: RepositoryContext, studentId: string): Promise<StoredDocument[]>;
  /**
   * The review workspace's read. Returns null for a document the caller may
   * not see, so a guessed id is indistinguishable from a nonexistent one.
   */
  getById(ctx: RepositoryContext, id: string): Promise<DocumentDetail | null>;
  /**
   * Mints a short-lived signed URL for the document's private storage object.
   *
   * Server-only by construction — the repository holds the storage client and
   * the caller never learns `storage_path`. Returns null when the caller may
   * not see the document, when storage is unavailable, or in mock mode where
   * no real object exists.
   */
  signedUrl(ctx: RepositoryContext, id: string): Promise<SignedDocumentUrl | null>;
  /**
   * The document's actual bytes, for server-side packaging.
   *
   * Separate from `signedUrl` because the two have different consumers and
   * different risks: a URL is handed to a browser, these bytes never leave the
   * server. Returns null when the caller may not see the document OR when
   * storage holds no object — which is every document in mock mode. Callers
   * must treat null as "cannot package this" rather than "empty file".
   */
  download(
    ctx: RepositoryContext,
    id: string,
  ): Promise<{ bytes: Uint8Array; fileName: string; mimeType: string } | null>;
  countByStatus(ctx: RepositoryContext): Promise<Record<DocumentStatus, number>>;
  /**
   * Batched tallies for a page of students, so a list screen can show a
   * documents column in one call instead of one call per row.
   *
   * Ids the caller may not see are simply absent from the result — the same
   * scope rule as every other read, so passing another agency's student id
   * returns nothing rather than an error that would confirm it exists.
   */
  summaryByStudent(
    ctx: RepositoryContext,
    studentIds: readonly string[],
  ): Promise<Record<string, DocumentStatusSummary>>;
  /**
   * Batched CHECKLISTS for a page of students.
   *
   * DIFFERENT FROM `summaryByStudent`, and the difference is why it exists: a
   * tally of uploaded documents cannot say what is MISSING. A student who has
   * uploaded nothing and one who uploaded everything but the diploma both read
   * as "0 rejected" — and only one of them is waiting on the agency. Answering
   * "what is outstanding" needs the requirement list, and that list only means
   * anything against a stated education background.
   *
   * IT DEFINES NO CHECKLIST OF ITS OWN. Each entry is `buildDossier()` — the
   * function the student page, the admin checklist and the admission gate all
   * read — run over documents this caller may actually see. Same scope rule as
   * every other batched read: ids the caller cannot see are absent from the
   * result rather than zeroed, so a guessed id reveals nothing.
   */
  dossierByStudent(
    ctx: RepositoryContext,
    studentIds: readonly string[],
  ): Promise<Record<string, DossierState>>;
  /**
   * Review decision. `rejectionReason` is required when rejecting — the
   * database CHECK enforces the same rule, so the repository mirrors it rather
   * than relying on the form.
   */
  /**
   * Adds one document to an existing student's dossier.
   *
   * REPLACEMENT IS AN INSERT, NOT AN UPDATE. `buildDossier` takes the NEWEST
   * document of each kind, so uploading a passport again supersedes the
   * rejected one without touching it. That is deliberate at every level: a
   * partner has no UPDATE policy on `documents` precisely so a rejection
   * cannot be edited away, and the superseded row stays as the record of what
   * was refused and why.
   *
   * Every upload lands `pending`. A partner cannot propose a status, and the
   * database refuses one that is not `pending` with a null reviewer.
   */
  upload(
    ctx: RepositoryContext,
    input: StudentDocumentUpload,
  ): Promise<{ ok: boolean; id?: string; error?: string }>;

  review(
    ctx: RepositoryContext,
    id: string,
    decision: { status: Extract<DocumentStatus, 'approved' | 'rejected'>; rejectionReason?: string },
    reviewerId: string,
  ): Promise<{ ok: boolean; error?: string }>;
}

/* -------------------------------------------------------------------------- */
/*  Agencies                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * An agency as the admin catalogue table needs to read it.
 *
 * The row plus the two numbers that make the table worth looking at. An admin
 * scanning this list is asking "which of these partners is actually sending me
 * students, and which one has gone quiet" — a list of names and countries
 * answers neither.
 *
 * NO `commission_rate`. It is revoked at column level from `authenticated`
 * (see the RLS migration) and reaches an admin only through the SECURITY
 * DEFINER accessor, exactly as `passport_number` does. A list projection that
 * carried it would put an agency's commercial terms into every table row.
 */
export type AgencyListRow = Agency & {
  /** Students introduced by this agency, all stages. */
  studentCount: number;
  /** Applications not yet in a terminal stage — the live pipeline. */
  activeApplicationCount: number;
  /**
   * The most recent movement on anything belonging to this agency.
   *
   * Null when the agency has never introduced a student. Distinct from
   * `updated_at`, which only moves when the AGENCY RECORD is edited: an agency
   * whose row was last touched a year ago may have submitted an application
   * this morning.
   */
  lastActivityAt: string | null;
};

export type AgencyFilters = {
  search?: string;
  status?: AgencyStatus | 'all';
  /** ISO 3166-1 alpha-2, or 'all'. */
  country?: string | 'all';
  sort?: AgencySort;
  page?: number;
  pageSize?: number;
};

/**
 * The three orders an admin actually asks for: alphabetical to find one,
 * newest to see who just joined, busiest to see who matters.
 */
export type AgencySort = 'name' | 'newest' | 'students';

/**
 * The KPI block on an agency's detail page.
 *
 * COMPUTED FROM THE SAME RECORDS AS EVERY OTHER SCREEN. There is no
 * `agency_stats` table and there must not be one — a denormalised counter is a
 * second source of truth that drifts the first time a student is deleted.
 */
export type AgencyStats = {
  students: number;
  /** Every stage, including zeros, so the caller can render a fixed layout. */
  applicationsByStage: Record<ApplicationStage, number>;
  /** Documents awaiting an admin decision — the agency's own to-do list. */
  documentsPending: number;
  documentsRejected: number;
  lastActivityAt: string | null;
};

/** What an admin may set on an agency. Status is moved separately. */
export type AgencyInput = {
  name: string;
  legalName: string;
  /** ISO 3166-1 alpha-2, uppercase. The database CHECK enforces the shape. */
  country: string;
  contactEmail: string | null;
  contactPhone: string | null;
  /** 0–1. Written by admins, readable only through `commissionRate`. */
  commissionRate: number;
  contractSignedAt: string | null;
};

/**
 * AGENCIES
 * ========
 *
 * The partner network: who introduces students to YCG, and whether they are
 * currently allowed to.
 *
 * STATUS IS AN ACCESS CONTROL, NOT A LABEL. `is_active_partner()` — the helper
 * every partner-facing RLS policy calls — joins to `agencies.status` and
 * requires `'active'`. Suspending an agency therefore cuts off every one of its
 * users at the database, in one write, without any policy having to remember.
 * That is why `setStatus` is separate from `update`: editing a phone number and
 * revoking a company's access should not be the same button.
 */
export interface PartnerRepository {
  /**
   * Every agency the caller may see, unpaginated, name order.
   *
   * Feeds the agency filter dropdown on the admin list screens, which needs
   * all of them at once. NOT for the catalogue table — see `list`.
   */
  listAgencies(ctx: RepositoryContext): Promise<Agency[]>;
  count(ctx: RepositoryContext): Promise<number>;
  /** The admin catalogue table: searched, filtered, sorted, paginated. */
  list(ctx: RepositoryContext, filters: AgencyFilters): Promise<Page<AgencyListRow>>;
  getById(ctx: RepositoryContext, id: string): Promise<Agency | null>;
  /** Distinct countries present in the catalogue, for the filter. */
  countries(ctx: RepositoryContext): Promise<string[]>;
  stats(ctx: RepositoryContext, agencyId: string): Promise<AgencyStats | null>;
  /**
   * The commercial terms, admin only.
   *
   * Its own read for the same reason `students.passportNumber` is: the column
   * is revoked from `authenticated`, so it cannot ride along on the row. The
   * Supabase implementation goes through `agency_commission_rate()`, which
   * re-checks `is_admin()` inside the database — an admin-only accessor that
   * does not trust the caller's claim to be an admin.
   */
  commissionRate(ctx: RepositoryContext, agencyId: string): Promise<number | null>;
  create(
    ctx: RepositoryContext,
    input: AgencyInput,
  ): Promise<{ ok: boolean; id?: string; error?: string }>;
  update(
    ctx: RepositoryContext,
    id: string,
    input: AgencyInput,
  ): Promise<{ ok: boolean; error?: string }>;
  /**
   * Activate, suspend, or return an agency to pending.
   *
   * SEPARATE FROM `update`, and deliberately so — this is the switch that
   * grants or revokes an entire company's access to the product. Suspending
   * takes effect on the partner's very next request, because RLS asks
   * `agencies.status` rather than anything cached in a session.
   *
   * There is NO delete. An agency owns students, and `profiles.agency_id` is
   * `on delete restrict`: removing one would either fail or orphan a pipeline.
   * Suspension is the reversible operation the business actually wants.
   */
  setStatus(
    ctx: RepositoryContext,
    id: string,
    status: AgencyStatus,
  ): Promise<{ ok: boolean; error?: string }>;

  /* ---- membership ------------------------------------------------------- */

  /**
   * Who can sign in for this agency.
   *
   * Admin for any agency; an ACTIVE partner for their own only — a partner
   * asking about another agency gets the empty list, not an error, so the
   * membership of a rival agency is not even inferable from a status code.
   */
  users(ctx: RepositoryContext, agencyId: string): Promise<AgencyUser[]>;
  /**
   * Resolve an email address to an account, admin only.
   *
   * An admin adds somebody by the address they were given ("I signed up, add
   * me to Atlas"). This says whether that account exists and, crucially, where
   * it currently sits — so the confirmation can warn before moving a person
   * out of another agency.
   *
   * Returns null for an unknown address rather than throwing, so it cannot be
   * used to enumerate which addresses have accounts.
   */
  lookupUserByEmail(ctx: RepositoryContext, email: string): Promise<AgencyUserLookup | null>;
  /**
   * Give an existing account access to an agency.
   *
   * Goes through `assign_role()`, which is the only sanctioned path: it
   * re-derives the caller's role inside the database, validates the
   * role/agency combination, and writes an audit entry. This method is a thin
   * wrapper on purpose — a direct `update profiles set role = 'partner'` would
   * bypass all three.
   */
  attachUser(
    ctx: RepositoryContext,
    userId: string,
    agencyId: string,
  ): Promise<{ ok: boolean; error?: string }>;
  /**
   * Take an account's partner access away, keeping the account.
   *
   * The profile goes back to `student` with no agency, which is what every
   * signup starts as. There is no `profiles.is_active` column and there should
   * not be one: the role/agency pair already expresses "may this person work
   * for an agency", and a second flag would be a second thing for policies to
   * forget to check.
   *
   * The account survives — the person keeps their password and can be attached
   * again, to the same agency or another one.
   */
  detachUser(ctx: RepositoryContext, userId: string): Promise<{ ok: boolean; error?: string }>;
}

/* -------------------------------------------------------------------------- */
/*  Agency membership                                                         */
/* -------------------------------------------------------------------------- */

/**
 * One person who can sign in for an agency.
 *
 * NOTHING CREDENTIAL-SHAPED IS ON THIS TYPE, and that is the point of it being
 * a view model rather than a `profiles` row: no password hash, no token, no
 * confirmation link, no `agency_id` (the caller already knows which agency they
 * asked about), no commission.
 *
 * `lastSignInAt` comes from `auth.users`, which PostgREST cannot reach — it is
 * why `agency_users()` is a SECURITY DEFINER function rather than a plain
 * select. It answers the one question a user-management screen exists for: did
 * this invitation actually land, or is it sitting in a dead mailbox?
 */
export type AgencyUser = {
  id: string;
  fullName: string | null;
  email: string;
  phone: string | null;
  /**
   * Practically always `partner` — the CHECK constraint on `profiles` forbids
   * an admin from holding an agency. It is projected anyway so the screen
   * renders what the database actually says rather than what it assumes.
   */
  role: UserRole;
  createdAt: string;
  /** Null when the account has been created but never used. */
  lastSignInAt: string | null;
};

/** An account found by email, with where it currently sits. Admin only. */
export type AgencyUserLookup = AgencyUser & {
  /** Null for an admin or an unattached student. */
  agencyId: string | null;
  agencyName: string | null;
};

/* -------------------------------------------------------------------------- */
/*  Programs                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * A program as an operations screen needs to read it.
 *
 * WHY A VIEW MODEL AND NOT `Program`
 *
 * `public.programs` carries `slug` and `description` — a public-site concern
 * — and nothing else on the row is needed by the case workspace. Returning the
 * table row would push both into client components that have no use for them.
 *
 * WHERE `university`, `city` AND `country` COME FROM
 *
 * NOT from the programs table: it has no such columns, and inventing three
 * would be inventing data. YCG is the representative of ONE institute, so the
 * institution is a fact about the organisation, not a property that varies per
 * program — it lives in `config/site.ts` and is joined in here.
 *
 * It is surfaced through the repository rather than read from the config by
 * each screen so that the day a second institute exists, the columns are added
 * and this projection changes; every caller keeps working.
 */
/**
 * ONE MESSAGE ADDRESSED TO ONE PERSON.
 *
 * `payload` carries FACTS, never a sentence: the product renders the wording
 * from the message catalogue in the reader's language. See the migration
 * header for why a stored sentence would be untranslatable.
 */
export type AppNotification = {
  id: string;
  type: NotificationType;
  /** Student name, reference, document kind, rejection reason, stage, status. */
  payload: Record<string, string | null>;
  /** Where clicking it goes. Null for a notification about no one student. */
  studentId: string | null;
  applicationId: string | null;
  readAt: string | null;
  createdAt: string;
};

export interface NotificationRepository {
  /**
   * The recipient's newest notifications.
   *
   * BOUNDED BY CONSTRUCTION. A dropdown renders a handful; nothing in this
   * product needs the full history, so no method offers it and no screen can
   * accidentally ask for ten thousand rows.
   */
  list(ctx: RepositoryContext, limit: number): Promise<AppNotification[]>;
  /** Just the badge. A count, never the rows. */
  unreadCount(ctx: RepositoryContext): Promise<number>;
  /**
   * Marks one as read. Reading somebody else's id is not an error the caller
   * can distinguish from success — it simply changes nothing, exactly as the
   * `recipient_id = auth.uid()` policy makes it change nothing in Postgres.
   */
  markRead(ctx: RepositoryContext, id: string): Promise<{ ok: boolean; error?: string }>;
  markAllRead(ctx: RepositoryContext): Promise<{ ok: boolean; error?: string }>;
}

/**
 * ONE SEARCH RESULT, and no more than one.
 *
 * WHAT IS ABSENT IS THE POINT. No passport number, no date of birth, no
 * phone, no address — a dropdown that appears while somebody types is the
 * worst possible surface for sensitive data, because it renders over whatever
 * else is on screen and nobody chose to open it.
 *
 * `matchedOn` says WHY a row is here without showing what matched: an admin
 * searching a passport number sees "matched: passport" beside the student's
 * name, which is all they need to know they found the right person.
 */
export type StudentSearchHit = {
  id: string;
  fullName: string;
  stage: ApplicationStage;
  applicationId: string | null;
  applicationReference: string | null;
  /** Admin only. Null for a partner, who has no need of it in a dropdown. */
  email: string | null;
  /** Admin only — a partner already knows which agency they are. */
  agencyName: string | null;
  matchedOn: 'name' | 'email' | 'reference' | 'passport';
};

export type ProgramSummary = {
  id: string;
  name: string;
  /** URL-safe identifier. Stable once published — it appears in public links. */
  slug: string;
  degree: string | null;
  description: string | null;
  /** Public URL of the illustration. Marketing material, never a document. */
  imageUrl: string | null;
  /** Display order on the landing page, ascending. */
  position: number;
  durationYears: number | null;
  language: string | null;
  /**
   * What the institute invoices for one academic year, and in which currency.
   *
   * Null when the client has not supplied a price. A program without one
   * cannot have a payment recorded against it — `recordPayment` refuses rather
   * than inventing a figure, because the number lands on a receipt.
   */
  tuitionAmount: number | null;
  tuitionCurrency: string;
  /**
   * THE HIERARCHY, as the contract states it:
   *
   *     academic level  →  course / program  →  speciality (where applicable)
   *
   * `level` is null on rows created before the column existed; nothing
   * guesses one. `speciality` is null wherever the course has none, and no
   * speciality ships with the product — an administrator enters them.
   */
  level: AcademicLevel | null;
  speciality: string | null;
  /** Overrides the level's company fee. Null means inherit. */
  companyFee: number | null;
  /**
   * WHAT THIS PROGRAM ACTUALLY CHARGES, resolved once in the repository so
   * every screen reads the same answer.
   *
   * `tuitionAmount` above is the program's OVERRIDE and is null whenever the
   * program inherits its level's tariff — reading it directly is how a
   * landing page ends up showing "no price" for a program that has one.
   * Callers want `tariff`.
   */
  tariff: ResolvedTariff;
  /**
   * Whether the program is open for new applications.
   *
   * `programs.is_active` defaults to false: nothing is offered until somebody
   * deliberately publishes it.
   */
  isActive: boolean;
  university: string;
  city: string;
  country: string;
};

export interface ProgramRepository {
  /** Every program the caller may see, newest catalogue order. */
  list(ctx: RepositoryContext): Promise<ProgramSummary[]>;
  getById(ctx: RepositoryContext, id: string): Promise<ProgramSummary | null>;
  /**
   * Batched lookup, keyed by id.
   *
   * The reason this exists rather than a loop over `getById`: a list of
   * applications renders one program per row, and a per-row read is an N+1 the
   * moment the applications screen shows a program column. Ids that do not
   * resolve are simply absent from the map.
   */
  getManyByIds(
    ctx: RepositoryContext,
    ids: readonly string[],
  ): Promise<Record<string, ProgramSummary>>;
  /**
   * Admin catalogue management.
   *
   * `applicationCount` rides along because it is the one fact that decides
   * whether a program may be removed, and asking per row would be an N+1 on
   * the only screen that needs it.
   */
  listForAdmin(ctx: RepositoryContext): Promise<ProgramAdminRow[]>;
  create(ctx: RepositoryContext, input: ProgramInput): Promise<{ ok: boolean; id?: string; error?: string }>;
  update(
    ctx: RepositoryContext,
    id: string,
    input: ProgramInput,
  ): Promise<{ ok: boolean; error?: string }>;
  /**
   * Publish or withdraw.
   *
   * The ONLY way a program leaves the catalogue. There is no delete: an
   * application that selected a program must keep showing it forever, and a
   * hard delete would either break the foreign key or null the column and
   * rewrite a student's history. Withdrawing hides it from new applicants and
   * changes nothing about the cases that already chose it.
   */
  setActive(
    ctx: RepositoryContext,
    id: string,
    isActive: boolean,
  ): Promise<{ ok: boolean; error?: string }>;

  /**
   * The three contract tariffs.
   *
   * Readable by everyone — an anonymous visitor reads a price on the landing
   * page, and a program that inherits its tariff has none of its own to show.
   */
  levels(ctx: RepositoryContext): Promise<LevelTariff[]>;
  /**
   * Edits one tariff. Admin only, in the repository and in RLS.
   *
   * IT MOVES NO BALANCE. `payment_accounts.total_due` was snapshotted when the
   * account was opened; this changes what the NEXT account is offered and
   * nothing that already happened.
   */
  updateLevel(
    ctx: RepositoryContext,
    level: AcademicLevel,
    input: { tuitionAmount: number; tuitionCurrency: string; companyFee: number },
  ): Promise<{ ok: boolean; error?: string }>;
}

export type ProgramAdminRow = ProgramSummary & {
  isActive: boolean;
  /** How many applications reference this program. Gates removal. */
  applicationCount: number;
  updatedAt: string;
};

export type ProgramInput = {
  name: string;
  slug: string;
  level: AcademicLevel | null;
  speciality: string | null;
  companyFee: number | null;
  degree: string | null;
  description: string | null;
  durationYears: number | null;
  language: string | null;
  imageUrl: string | null;
  position: number;
  isActive: boolean;
  tuitionAmount: number | null;
  tuitionCurrency: string;
};

export type LetterFilters = {
  search?: string;
  status?: LetterStatus | 'all';
  agencyId?: string | 'all';
  page?: number;
  pageSize?: number;
};

export type LetterListRow = AdmissionLetter & {
  student_name: string;
  student_source: StudentSource;
  agency_name: string | null;
  application_reference: string;
  /** Whether a live verification token exists. Never the token itself. */
  verifiable: boolean;
};

export type LetterDetail = {
  letter: AdmissionLetter;
  student: Student;
  /**
   * The passport number, read from `student_identity`.
   *
   * It rides on the letter detail because the letter PRINTS it — that is the
   * one place the workflow genuinely needs it. Null unless the caller is an
   * admin, which the database decides, not this projection.
   */
  passportNumber: string | null;
  agency: Agency | null;
  application: Application;
  /**
   * The public verification reference.
   *
   * This is NOT the letter id. It is an opaque random string that appears in
   * the QR code and the printed letter, and nowhere else. Production stores
   * only its SHA-256 (see `verification_tokens` and `verify_letter()`), so a
   * database dump does not yield working verification links — the same reason
   * passwords are hashed.
   */
  verificationReference: string | null;
};

/**
 * What the PUBLIC verification endpoint returns.
 *
 * Deliberately the smallest set that lets a third party trust a letter they
 * are holding: does it exist, what is it for, is it still valid. No email,
 * no passport number, no date of birth, no phone, no agency, no internal ids.
 *
 * The student's name is included because a verifier with the paper letter in
 * hand needs to confirm it matches — that is the entire purpose — and they
 * already have it. This mirrors `public.verify_letter()` exactly.
 */
export type PublicVerification =
  | { status: 'valid' | 'revoked'; reference: string; studentName: string;
      programName: string | null; academicYear: string | null;
      issuedAt: string | null; issuer: string; university: string }
  | { status: 'not_found' };

/**
 * The returned signed letter, as the admin hands it over.
 *
 * `bytes` is null when the browser sent metadata only, which is what happens
 * in mock mode: there is no bucket to put an object in, so retaining the bytes
 * in module state would be pretending. The file NAME and MIME TYPE are real
 * facts about what the admin selected and are recorded either way, because the
 * database columns exist for them and the schema constrains the MIME type.
 */
export type SignedLetterUpload = {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Null when storage is not connected. Never fabricated. */
  bytes: Uint8Array | null;
};

/** One entry in the dossier archive, already ordered. */
export type DossierFile = {
  /** Path inside the archive, e.g. `Documents/01-passport.pdf`. */
  path: string;
  bytes: Uint8Array;
};

export interface AdmissionLetterRepository {
  list(ctx: RepositoryContext, filters: LetterFilters): Promise<Page<LetterListRow>>;
  getById(ctx: RepositoryContext, id: string): Promise<LetterDetail | null>;
  listByStudent(ctx: RepositoryContext, studentId: string): Promise<AdmissionLetter[]>;
  count(ctx: RepositoryContext): Promise<number>;
  /** Prepares a draft letter from an admitted application. Admin only. */
  createForApplication(
    ctx: RepositoryContext,
    applicationId: string,
    academicYear: string,
  ): Promise<{ ok: boolean; id?: string; error?: string }>;
  /**
   * The case-workspace entry point: prepares AND issues the letter for an
   * admitted application in one operation, and advances the academic stage.
   *
   * WHY IT IS NOT `createForApplication` FOLLOWED BY `issue`
   *
   * Two calls from a Server Action is two chances to leave a case with a draft
   * nobody issued, and the case lifecycle has no stage for "letter prepared
   * but not released" — `deriveCaseStage` reads both draft and issued as
   * `letter_generated`. Generating a letter from the case page is one
   * operational act, so it is one repository call that either happens or does
   * not.
   *
   * `createForApplication` and `issue` are unchanged and still serve the
   * letters screens, where preparing and releasing are deliberately separate.
   */
  generateForCase(
    ctx: RepositoryContext,
    applicationId: string,
    actorId: string,
  ): Promise<{ ok: boolean; id?: string; error?: string }>;
  /**
   * Records YCG's signature and stamp on an issued letter.
   *
   * A SCANNED/VISUAL signature, not a cryptographic one — the column comment,
   * the seal caption and this doc all say so, and nothing in the product
   * claims otherwise.
   */
  signByYcg(
    ctx: RepositoryContext,
    id: string,
    actorId: string,
  ): Promise<{ ok: boolean; error?: string }>;
  /**
   * Records that the signed letter was released to the student.
   *
   * Named for what it asserts. No email provider is invented here: this marks
   * the operational fact that the letter left YCG, whether it went by email,
   * by hand or by courier. `sendAdmissionLetter` in `server/send-actions.ts`
   * remains the only thing that talks to a mail provider.
   */
  markSentToStudent(
    ctx: RepositoryContext,
    id: string,
    actorId: string,
  ): Promise<{ ok: boolean; error?: string }>;
  /**
   * Records the returned, student-signed letter.
   *
   * The file is REQUIRED — `letters_signature_order_ck` refuses a student
   * signature with no `signed_storage_path`, and so does this. A signature
   * nobody can produce the document for is not a signature.
   */
  recordStudentSignature(
    ctx: RepositoryContext,
    id: string,
    file: SignedLetterUpload,
    actorId: string,
  ): Promise<{ ok: boolean; error?: string }>;
  /** Both signatures present -> admission_confirmed. Records the confirmer. */
  confirmAdmission(
    ctx: RepositoryContext,
    id: string,
    actorId: string,
  ): Promise<{ ok: boolean; error?: string }>;
  /**
   * Short-lived signed URL for the returned signed letter.
   *
   * Same contract as `DocumentRepository.signedUrl`: minted server-side, per
   * request, for one object; null when the caller may not see it, when storage
   * is unavailable, or in mock mode where no object exists.
   */
  signedLetterUrl(ctx: RepositoryContext, id: string): Promise<SignedDocumentUrl | null>;
  /** draft -> issued. Mints the verification token. Admin only. */
  issue(ctx: RepositoryContext, id: string): Promise<{ ok: boolean; error?: string }>;
  /** issued -> revoked. Verification stops resolving immediately. Admin only. */
  revoke(ctx: RepositoryContext, id: string): Promise<{ ok: boolean; error?: string }>;
  /**
   * PUBLIC. Takes a raw verification reference, returns only safe fields.
   * Called without a RepositoryContext because the caller is anonymous.
   */
  verify(reference: string): Promise<PublicVerification>;
}

export interface Repositories {
  students: StudentRepository;
  applications: ApplicationRepository;
  documents: DocumentRepository;
  partners: PartnerRepository;
  letters: AdmissionLetterRepository;
  contracts: ContractRepository;
  payments: PaymentRepository;
  programs: ProgramRepository;
  notifications: NotificationRepository;
}
