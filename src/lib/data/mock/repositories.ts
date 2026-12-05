import 'server-only';

import type {
  Agency,
  Application,
  ApplicationStage,
  PaymentRow,
  DocumentStatus,
  StoredDocument,
  Student,
  StudentSource,
  AcademicLevel,
} from '@/types';
import { applicationStagesAll } from '@/types';
import {
  INTAKE_MAX_BYTES as DOCUMENT_MAX_BYTES,
  INTAKE_MIME_TYPES,
  missingMandatory,
  normalisePassportNumber,
  PASSPORT_NUMBER_PATTERN,
  PASSPORT_SEARCH_MIN_LENGTH,
} from '@/features/applications/intake';
import { canTransition } from '@/features/applications/transitions';
import { canTransitionCase, resolveCaseStage, type CaseStage } from '@/features/cases/lifecycle';
import { buildDossier, resolveEducationBackground } from '@/features/cases/requirements';
import { resolveTariff, type LevelTariff } from '@/features/programs/levels';
import { SEARCH_MIN_LENGTH } from '@/features/students/filters';
import {
  MOCK_NOTIFICATIONS,
  onAgencyStatus,
  onApplicationStage,
  onApplicationSubmitted,
  onDocumentReviewed,
  onDocumentUploaded,
  recipientOf,
} from './notifications';
import type { DossierState } from '@/features/cases/requirements';
import {
  DEFAULT_ACADEMIC_YEAR as ACADEMIC_YEAR,
  SIGNED_LETTER_MIME_TYPES as SIGNED_MIME_LIST,
} from '@/features/letters/schemas';
import { CONTRACT_MIME_TYPES as CONTRACT_MIME_LIST } from '@/features/contracts/schemas';
import {
  CURRENCY_PATTERN,
  receiptNumberFor,
  remainingFor,
  roundMoney,
  statusFor,
  sumAmounts,
} from '@/features/payments/ledger';
import { siteConfig } from '@/config/site';

/** Widened once, for the same reason the letter's list is. */
const CONTRACT_MIME_TYPES: readonly string[] = CONTRACT_MIME_LIST;

/** Widened once, so the `includes` check below does not fight the literal type. */
const SIGNED_LETTER_MIME_TYPES: readonly string[] = SIGNED_MIME_LIST;
import type {
  AdmissionLetterRepository,
  AgencyUser,
  ApplicationSubmission,
  SubmissionResult,
  ContractRepository,
  PaymentAccountInput,
  PaymentListRow,
  PaymentRecord,
  PaymentRepository,
  PaymentSummary,
  ProgramRepository,
  ProgramSummary,
  LetterDetail,
  LetterListRow,
  PublicVerification,
  ApplicationDetail,
  ApplicationListRow,
  ApplicationRepository,
  DocumentListRow,
  DocumentStatusSummary,
  DocumentRepository,
  Page,
  PartnerRepository,
  Repositories,
  RepositoryContext,
  StudentDetail,
  StudentListRow,
  StudentRepository,
  StudentSearchHit,
  NotificationRepository,
} from '../types';
import {
  MOCK_AGENCIES,
  MOCK_APPLICATIONS,
  MOCK_DOCUMENTS,
  MOCK_EVENTS,
  MOCK_LETTERS,
  MOCK_PASSPORTS,
  MOCK_PAYMENT_ACCOUNTS,
  MOCK_PAYMENTS,
  MOCK_PROFILES,
  MOCK_PROGRAMS,
  MOCK_PROGRAM_LEVELS,
  MOCK_STUDENTS,
  MOCK_VERIFICATION_TOKENS,
  type MockProfile,
} from './fixtures';

/**
 * MOCK REPOSITORIES
 *
 * In-memory implementations of the repository contracts, used until the
 * Supabase project exists.
 *
 * THE ONE RULE THAT MATTERS HERE
 * Every read applies `scope(ctx)` before anything else. A partner context sees
 * only their agency's rows — exactly what RLS will enforce in production. If
 * the mocks were permissive, the CRM would be built and reviewed against a
 * reality that cannot exist, and the day Supabase is connected half the
 * screens would silently empty out.
 *
 * Filtering, sorting and pagination are done in memory on a fixture set of a
 * couple of dozen rows. That is fine at this size and deliberately naive:
 * the Supabase implementations will push all of it into SQL, and none of this
 * code is meant to survive.
 */

const STAGES: ApplicationStage[] = [
  'lead',
  'documents_pending',
  'under_review',
  'admitted',
  'letter_issued',
  'visa_processing',
  'arrived',
  'rejected',
  'withdrawn',
];

const agencyName = (id: string | null) =>
  id ? (MOCK_AGENCIES.find((a) => a.id === id)?.name ?? null) : null;

/**
 * THE AGENCY ISOLATION CHOKEPOINT
 *
 * Every scoped read in this file derives from this one function — applications,
 * documents and letters all resolve their visible set by first asking which
 * students the caller may see. That is deliberate: agency isolation implemented
 * once is auditable, whereas the same filter repeated in four places is four
 * chances to forget it.
 *
 * Three conditions must hold for a partner to see a student:
 *
 *  1. The student belongs to an agency at all. `agency_id === null` means a
 *     direct student, who belongs to the admin pipeline. Note the explicit
 *     null check — without it, a partner whose own `agencyId` were somehow
 *     null would match every direct student.
 *  2. That agency is the caller's own.
 *  3. The caller's agency is `active`. This mirrors `is_active_partner()` in
 *     the RLS policies, which joins agencies and requires `status = 'active'`.
 *     Without it a suspended or still-pending agency would keep full read
 *     access here while the database refused it — the mock would be more
 *     permissive than production, which is the wrong direction for a stand-in
 *     to err.
 *
 * Anything unexpected returns the empty set rather than the full one.
 */
function scopedStudents(ctx: RepositoryContext) {
  if (ctx.role === 'admin') return MOCK_STUDENTS;

  const agency = MOCK_AGENCIES.find((a) => a.id === ctx.agencyId);
  if (!agency || agency.status !== 'active') return [];

  return MOCK_STUDENTS.filter((s) => s.agency_id !== null && s.agency_id === agency.id);
}

function paginate<T>(items: T[], page = 1, pageSize = 10): Page<T> {
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), pageCount);
  const start = (current - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    total,
    page: current,
    pageSize,
    pageCount,
  };
}

const matches = (haystack: string, needle?: string) =>
  !needle || haystack.toLowerCase().includes(needle.trim().toLowerCase());

/* -------------------------------------------------------------------------- */

/**
 * The haystack a student search is matched against.
 *
 * Name and email are public to anyone who may already see the row. The other
 * two are not, and they are added under different rules:
 *
 *  · APPLICATION REFERENCE — the identifier printed on the letter and quoted
 *    in every email, so it is the one staff actually know. Scoped exactly like
 *    the student: `scopedApplications` has already narrowed it.
 *  · PASSPORT NUMBER — ADMIN ONLY. It lives in `student_identity`, which has
 *    no partner policy at all, so the Supabase implementation returns nothing
 *    for a partner however the query is written. This mock has no RLS to lean
 *    on, so the role test here is what reproduces that behaviour — without it
 *    the mock would be more permissive than production and the difference
 *    would only surface after deployment.
 */
/**
 * WHY a row matched, without saying WHAT matched.
 *
 * An admin searching a passport number needs to know they found the right
 * person; they do not need the number read back to them in a dropdown that
 * renders over whatever else is on screen. The order mirrors the order the
 * matcher tries.
 */
function matchedFieldFor(
  ctx: RepositoryContext,
  student: Student,
  needle: string,
): StudentSearchHit['matchedOn'] {
  const term = needle.trim().toLowerCase();
  if (student.full_name.toLowerCase().includes(term)) return 'name';
  if (student.email.toLowerCase().includes(term)) return 'email';

  const reference = MOCK_APPLICATIONS.find((a) => a.student_id === student.id)?.reference;
  if (reference?.toLowerCase().includes(term)) return 'reference';

  // Only reachable for an admin: `studentMatches` refuses everyone else before
  // the passport is consulted at all.
  if (ctx.role === 'admin') return 'passport';
  return 'name';
}

function studentMatches(
  ctx: RepositoryContext,
  student: Student,
  needle?: string,
): boolean {
  const term = needle?.trim().toLowerCase();
  if (!term) return true;

  if (`${student.full_name} ${student.email}`.toLowerCase().includes(term)) return true;

  const reference = MOCK_APPLICATIONS.find((a) => a.student_id === student.id)?.reference;
  if (reference?.toLowerCase().includes(term)) return true;

  if (ctx.role !== 'admin') return false;
  const passport = MOCK_PASSPORTS.get(student.id);
  if (!passport) return false;

  // Somebody reading a number off a booklet types it with spaces or hyphens;
  // the stored value has neither. Normalising the term the same way the value
  // was normalised is what makes "tst 2026-001" find TST2026001.
  const normalised = normalisePassportNumber(needle ?? '');
  return normalised.length >= PASSPORT_SEARCH_MIN_LENGTH && passport.includes(normalised);
}

const students: StudentRepository = {
  async list(ctx, filters) {
    const rows: StudentListRow[] = scopedStudents(ctx)
      .filter((s) => studentMatches(ctx, s, filters.search))
      .filter((s) => !filters.source || filters.source === 'all' || s.source === filters.source)
      .filter(
        (s) => !filters.agencyId || filters.agencyId === 'all' || s.agency_id === filters.agencyId,
      )
      .filter((s) => !filters.stage || filters.stage === 'all' || s.status === filters.stage)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((s) => {
        const application = MOCK_APPLICATIONS.find((a) => a.student_id === s.id);
        return {
          ...s,
          agency_name: agencyName(s.agency_id),
          application_id: application?.id ?? null,
          application_reference: application?.reference ?? null,
        };
      });

    return paginate(rows, filters.page, filters.pageSize);
  },

  /**
   * LIVE SEARCH. Same scope, same admin-only passport rule, narrower row.
   *
   * `studentMatches` is reused rather than restated — the header box and the
   * students list must agree about what "lou" matches, or an operator finds a
   * student in one and not the other and stops trusting both.
   */
  async search(ctx, term, limit) {
    const needle = term.trim();
    if (needle.length < SEARCH_MIN_LENGTH) return [];

    const hits: StudentSearchHit[] = [];

    for (const student of scopedStudents(ctx)) {
      if (!studentMatches(ctx, student, needle)) continue;

      const application = MOCK_APPLICATIONS.find((a) => a.student_id === student.id) ?? null;
      hits.push({
        id: student.id,
        fullName: student.full_name,
        stage: student.status,
        applicationId: application?.id ?? null,
        applicationReference: application?.reference ?? null,
        // ADMIN ONLY, both of them. A partner needs neither in a dropdown:
        // they already know the agency, and the address is not theirs to
        // scatter across a type-ahead.
        email: ctx.role === 'admin' ? student.email : null,
        agencyName: ctx.role === 'admin' ? agencyName(student.agency_id) : null,
        matchedOn: matchedFieldFor(ctx, student, needle),
      });

      if (hits.length >= limit) break;
    }

    return hits;
  },

  async getById(ctx, id): Promise<StudentDetail | null> {
    const student = scopedStudents(ctx).find((s) => s.id === id);
    if (!student) return null;

    // Applications, documents and the timeline are fetched from their own
    // repositories by the page. Bundling them here would mean two
    // implementations of "documents for a student".
    return {
      student,
      agency: MOCK_AGENCIES.find((a) => a.id === student.agency_id) ?? null,
    };
  },

  async recent(ctx, limit) {
    const { items } = await students.list(ctx, { pageSize: limit, page: 1 });
    return items;
  },

  async count(ctx) {
    return scopedStudents(ctx).length;
  },

  async passportNumber(ctx, id) {
    // Mirrors `student_passport_number()`: admins only, and scoped like every
    // other read so an invisible student is indistinguishable from an absent
    // one.
    if (ctx.role !== 'admin') return null;
    if (!scopedStudents(ctx).some((s) => s.id === id)) return null;
    return MOCK_PASSPORTS.get(id) ?? null;
  },

  async delete(ctx, id) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    // Scoped, not looked up directly: an id the caller may not see must be
    // indistinguishable from one that does not exist.
    const student = scopedStudents(ctx).find((s) => s.id === id);
    if (!student) return { ok: false, error: 'notFound' };

    const applicationIds = MOCK_APPLICATIONS.filter((a) => a.student_id === id).map((a) => a.id);

    // Same order the database enforces: letters first (they are `on delete
    // restrict`), then everything that cascades from the student.
    const removeAll = <T>(list: T[], predicate: (item: T) => boolean) => {
      for (let i = list.length - 1; i >= 0; i -= 1) {
        if (predicate(list[i]!)) list.splice(i, 1);
      }
    };

    const letterIds = MOCK_LETTERS.filter((l) => l.student_id === id).map((l) => l.id);
    removeAll(MOCK_VERIFICATION_TOKENS, (t) => letterIds.includes(t.letterId));
    removeAll(MOCK_LETTERS, (l) => l.student_id === id);
    removeAll(MOCK_EVENTS, (e) => applicationIds.includes(e.application_id));
    removeAll(MOCK_DOCUMENTS, (d) => d.student_id === id);
    removeAll(MOCK_APPLICATIONS, (a) => a.student_id === id);
    removeAll(MOCK_STUDENTS, (s) => s.id === id);
    MOCK_PASSPORTS.delete(id);

    return { ok: true };
  },
};

/* -------------------------------------------------------------------------- */

/**
 * THE CASE STAGE, RE-DERIVED FROM STORED RECORDS.
 *
 * Every mutation that depends on where a case stands calls this rather than
 * accepting a stage from its caller. One implementation, one place to be
 * wrong, and no path by which a client can assert a stage it is not in.
 *
 * It reads the same three record sets the case page reads, through the same
 * pure domain functions, so the stage a mutation validates against is exactly
 * the stage the admin was looking at.
 */
function caseStageOf(application: Application): CaseStage {
  const documents = MOCK_DOCUMENTS.filter((d) => d.student_id === application.student_id);
  const letter = MOCK_LETTERS.find((l) => l.application_id === application.id) ?? null;
  const dossier = buildDossier(
    documents,
    resolveEducationBackground(application.education_background, documents),
  );

  return resolveCaseStage(
    {
      applicationStage: application.stage,
      applicationSubmittedAt: application.submitted_at,
      documentStatuses: documents.map((d) => d.status),
      missingRequiredCount: dossier.missingRequired,
      letterStatus: letter?.status ?? null,
      ycgSignedAt: letter?.ycg_signed_at ?? null,
      sentToStudentAt: letter?.sent_to_student_at ?? null,
      studentSignedAt: letter?.student_signed_at ?? null,
      admissionConfirmedAt: letter?.admission_confirmed_at ?? null,
      contractGeneratedAt: application.contract_generated_at,
      contractYcgSignedAt: application.contract_ycg_signed_at,
      contractSentToStudentAt: application.contract_sent_to_student_at,
      contractStudentSignedAt: application.contract_student_signed_at,
      contractConfirmedAt: application.contract_confirmed_at,
      travelStartedAt: application.travel_started_at,
      departedAt: application.departed_at,
    },
    application.case_stage_override,
  );
}

/** The dossier for an application, on its stated education background. */
function dossierOf(application: Application) {
  const documents = MOCK_DOCUMENTS.filter((d) => d.student_id === application.student_id);
  return buildDossier(
    documents,
    resolveEducationBackground(application.education_background, documents),
  );
}

function scopedApplications(ctx: RepositoryContext): ApplicationListRow[] {
  const visible = new Map(scopedStudents(ctx).map((s) => [s.id, s]));
  return MOCK_APPLICATIONS.filter((a) => visible.has(a.student_id)).map((a) => {
    const student = visible.get(a.student_id)!;
    return {
      ...a,
      student_name: student.full_name,
      student_source: student.source,
      agency_name: agencyName(student.agency_id),
    };
  });
}

const applications: ApplicationRepository = {
  async list(ctx, filters) {
    const rows = scopedApplications(ctx)
      .filter((a) => matches(`${a.student_name} ${a.reference}`, filters.search))
      .filter((a) => !filters.stage || filters.stage === 'all' || a.stage === filters.stage)
      .filter(
        (a) => !filters.source || filters.source === 'all' || a.student_source === filters.source,
      )
      /**
       * THE AGENCY FILTER, WHICH THIS MOCK WAS SILENTLY IGNORING.
       *
       * `ApplicationFilters.agencyId` has always been part of the contract and
       * the Supabase implementation has always honoured it
       * (`.eq('students.agency_id', …)`). This list did not, so the agency
       * dropdown on `/admin/applications` narrowed nothing in mock mode while
       * narrowing correctly in production — a divergence no test caught,
       * because no test had ever passed the filter.
       *
       * NOT A SECURITY FIX. Isolation is `scopedApplications` above and was
       * never affected: a partner passing another agency's id still gets an
       * empty set, because the scope is applied first and this can only narrow
       * it further. This is a correctness fix for an admin control.
       */
      .filter(
        (a) =>
          !filters.agencyId ||
          filters.agencyId === 'all' ||
          MOCK_STUDENTS.find((s) => s.id === a.student_id)?.agency_id === filters.agencyId,
      )
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    return paginate(rows, filters.page, filters.pageSize);
  },

  async getById(ctx, id): Promise<ApplicationDetail | null> {
    const row = scopedApplications(ctx).find((a) => a.id === id);
    if (!row) return null;

    const student = MOCK_STUDENTS.find((s) => s.id === row.student_id);
    if (!student) return null;

    const application = MOCK_APPLICATIONS.find((a) => a.id === id)!;
    return {
      application,
      student,
      agency: MOCK_AGENCIES.find((a) => a.id === student.agency_id) ?? null,
      timeline: MOCK_EVENTS.filter((e) => e.application_id === id).sort((a, b) =>
        b.created_at.localeCompare(a.created_at),
      ),
    };
  },

  async listByStudent(ctx, studentId) {
    const visible = new Set(scopedStudents(ctx).map((s) => s.id));
    if (!visible.has(studentId)) return [];
    return MOCK_APPLICATIONS.filter((a) => a.student_id === studentId);
  },

  async advanceStage(ctx, id, stage, actorId) {
    // Admin-only, matching the RLS model: partners have no UPDATE policy on
    // applications, so the mock must not allow what production forbids.
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const application = MOCK_APPLICATIONS.find((a) => a.id === id);
    if (!application) return { ok: false, error: 'notFound' };

    // Re-validated here, not just in the UI. Hiding a button is not a control.
    if (!canTransition(application.stage, stage)) {
      return { ok: false, error: 'invalidTransition' };
    }

    application.stage = stage;
    onApplicationStage(application.id, stage);
    application.updated_at = new Date().toISOString();
    if (['admitted', 'rejected'].includes(stage)) {
      application.decided_at = application.decided_at ?? new Date().toISOString();
    }

    // Mirrors the database trigger, which writes a timeline row on every
    // stage change so history cannot be skipped by a code path.
    MOCK_EVENTS.push({
      id: `${id}-${stage}-${Date.now()}`,
      application_id: id,
      stage,
      note: null,
      actor_id: actorId,
      created_at: new Date().toISOString(),
    });

    // Keep the denormalised student status in step.
    const student = MOCK_STUDENTS.find((s) => s.id === application.student_id);
    if (student) student.status = stage;

    return { ok: true };
  },

  async decideAdmission(ctx, id, decision, actorId) {
    // Admin-only, matching the RLS model. A partner has no UPDATE policy on
    // applications, so the mock must not be more permissive than production.
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const application = MOCK_APPLICATIONS.find((a) => a.id === id);
    if (!application) return { ok: false, error: 'notFound' };

    // ---- re-derive everything, trust nothing that was passed in -----------
    const dossier = dossierOf(application);
    const caseStage = caseStageOf(application);

    // A decision belongs to one point in the lifecycle. Anywhere else — a case
    // still collecting documents, a case already admitted, a case rejected
    // last week — the answer is no, whatever the request says.
    if (caseStage !== 'admission_review') return { ok: false, error: 'notInAdmissionReview' };

    const target: CaseStage =
      decision.type === 'admit'
        ? 'admitted'
        : decision.type === 'reject'
          ? 'rejected'
          : 'additional_information_required';

    /**
     * THE GATE THAT MATTERS.
     *
     * The button is disabled when the dossier is incomplete, and that is a
     * courtesy, not a control — a disabled button is a DOM attribute, and the
     * Server Action is reachable without one. Admitting a student whose
     * passport or diploma is missing produces an admission letter that a
     * consulate will refuse, so the refusal lives here, where the records are.
     */
    if (decision.type === 'admit' && !dossier.complete) {
      return { ok: false, error: 'dossierIncomplete' };
    }

    if (!canTransitionCase(caseStage, target)) return { ok: false, error: 'invalidTransition' };

    // Both terminal-ish moves also move the ACADEMIC stage, so the same map
    // that guards every other stage change guards this one too.
    const academicTarget: ApplicationStage | null =
      decision.type === 'admit' ? 'admitted' : decision.type === 'reject' ? 'rejected' : null;
    if (academicTarget && !canTransition(application.stage, academicTarget)) {
      return { ok: false, error: 'invalidTransition' };
    }

    // Free text is bounded here as well as in the schema. The same rule the
    // document rejection follows: a decision the student cannot act on is not
    // a decision.
    const text = decision.type === 'admit' ? null : decision.type === 'reject' ? decision.reason : decision.note;
    if (text !== null) {
      const trimmed = text.trim();
      if (trimmed.length < 10) return { ok: false, error: 'reasonRequired' };
      if (trimmed.length > 500) return { ok: false, error: 'invalidInput' };
    }

    const now = new Date().toISOString();

    if (academicTarget) {
      application.stage = academicTarget;
      onApplicationStage(application.id, academicTarget);
      application.decided_at = now;
      // The decision is made; the "an admin is mid-review" note has served its
      // purpose and must not outlive it.
      application.case_stage_override = null;
      application.case_override_note = null;
      application.case_override_at = null;
      application.updated_at = now;

      // Mirrors the database trigger: every stage change writes a timeline row,
      // carrying the actor and — for a rejection — the reason given. This is
      // the audit trail the product already has; no second one is introduced.
      MOCK_EVENTS.push({
        id: `${id}-${academicTarget}-${Date.now()}`,
        application_id: id,
        stage: academicTarget,
        note: decision.type === 'reject' ? decision.reason.trim() : null,
        actor_id: actorId,
        created_at: now,
      });

      const student = MOCK_STUDENTS.find((s) => s.id === application.student_id);
      if (student) student.status = academicTarget;

      return { ok: true };
    }

    // ---- request additional information -----------------------------------
    // NOT a rejection and not a stage change. The academic stage is untouched,
    // so the case stays recoverable: the student sends what was asked for, the
    // override is lifted, and the case returns to the admission queue.
    application.case_stage_override = 'additional_information_required';
    application.case_override_note =
      decision.type === 'request_information' ? decision.note.trim() : null;
    application.case_override_at = now;
    application.updated_at = now;

    return { ok: true };
  },



  async advanceTravel(ctx, id, step, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const application = MOCK_APPLICATIONS.find((a) => a.id === id);
    if (!application) return { ok: false, error: 'notFound' };

    const caseStage = caseStageOf(application);

    // Which stage each step is asking for, and which stage it may be asked
    // from. `CASE_TRANSITIONS` is then the authority on whether that move is
    // legal — the table below only names the destination, it does not decide.
    const target: CaseStage =
      step === 'start_preparation' ? 'travel_preparation' : step === 'depart' ? 'travel' : 'completed';

    if (!canTransitionCase(caseStage, target)) return { ok: false, error: 'invalidTransition' };

    const now = new Date().toISOString();

    if (step === 'start_preparation') {
      application.travel_started_at = now;
    } else if (step === 'depart') {
      // The database CHECK refuses a departure that predates preparation; the
      // mock refuses it for the same reason rather than relying on the order
      // the buttons happen to be rendered in.
      if (!application.travel_started_at) return { ok: false, error: 'invalidTransition' };
      application.departed_at = now;
    } else {
      // Arrival is the ACADEMIC stage, not a third travel column. Same map,
      // same rule as every other stage change.
      if (!canTransition(application.stage, 'arrived')) {
        return { ok: false, error: 'invalidTransition' };
      }
      application.stage = 'arrived';
      onApplicationStage(application.id, 'arrived');
      MOCK_EVENTS.push({
        id: `${id}-arrived-${Date.now()}`,
        application_id: id,
        stage: 'arrived',
        note: null,
        actor_id: actorId,
        created_at: now,
      });
      const student = MOCK_STUDENTS.find((s) => s.id === application.student_id);
      if (student) student.status = 'arrived';
    }

    application.updated_at = now;
    return { ok: true };
  },

  async submitApplication(input) {
    // A direct applicant belongs to no agency. `owner` is the ONLY thing the
    // two intake paths disagree about.
    return createSubmission(input, { source: 'direct', agencyId: null, actorId: null });
  },

  /**
   * AGENCY INTAKE. Same submission, same validation, different owner — and the
   * owner is read from `ctx`, never from `input`.
   *
   * The role and the agency are re-checked HERE as well as in the database,
   * because the mock has to refuse exactly what `submit_partner_application()`
   * refuses: an admin (who has no agency to file under), a partner with no
   * agency, and a partner whose agency is not active. `scopedStudents` already
   * encodes that last rule for reads; this is the write side of it.
   */
  async submitForAgency(ctx, input) {
    if (ctx.role !== 'partner' || !ctx.agencyId) return { ok: false, error: 'forbidden' };
    const agency = MOCK_AGENCIES.find((a) => a.id === ctx.agencyId);
    if (!agency || agency.status !== 'active') return { ok: false, error: 'forbidden' };

    return createSubmission(input, { source: 'agency', agencyId: agency.id, actorId: null });
  },

  async startAdmissionReview(ctx, id, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const application = MOCK_APPLICATIONS.find((a) => a.id === id);
    if (!application) return { ok: false, error: 'notFound' };

    // Only a validated dossier can be taken up. Anything earlier still has
    // documents outstanding; anything later has already been decided.
    if (caseStageOf(application) !== 'documents_validated') {
      return { ok: false, error: 'invalidTransition' };
    }
    if (!canTransitionCase('documents_validated', 'admission_review')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const now = new Date().toISOString();

    // The academic stage has to reach `under_review`, because that is the only
    // stage `admitted` is reachable from. Each hop is checked against the same
    // map every other stage change uses — never forced.
    if (application.stage !== 'under_review') {
      if (canTransition(application.stage, 'under_review')) {
        application.stage = 'under_review';
      } else {
        return { ok: false, error: 'invalidTransition' };
      }
      MOCK_EVENTS.push({
        id: `${id}-under_review-${Date.now()}`,
        application_id: id,
        stage: 'under_review',
        note: null,
        actor_id: actorId,
        created_at: now,
      });
      const student = MOCK_STUDENTS.find((s) => s.id === application.student_id);
      if (student) student.status = 'under_review';
    }

    application.case_stage_override = 'admission_review';
    application.case_override_at = now;
    application.updated_at = now;
    return { ok: true };
  },

  async recent(ctx, limit) {
    return scopedApplications(ctx)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .slice(0, limit);
  },

  async recentEvents(ctx, limit) {
    // Build the visible application set first, then filter events against it.
    // Events carry no agency of their own, so their visibility is entirely
    // inherited from the application they belong to.
    const visible = new Map(scopedApplications(ctx).map((a) => [a.id, a]));

    return MOCK_EVENTS.filter((event) => visible.has(event.application_id))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit)
      .map((event) => {
        const application = visible.get(event.application_id)!;
        return {
          ...event,
          student_id: application.student_id,
          student_name: application.student_name,
          application_reference: application.reference,
        };
      });
  },

  async countByStage(ctx) {
    const counts = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<
      ApplicationStage,
      number
    >;
    for (const application of scopedApplications(ctx)) counts[application.stage] += 1;
    return counts;
  },

  async count(ctx) {
    return scopedApplications(ctx).length;
  },
};

/* -------------------------------------------------------------------------- */

function scopedDocuments(ctx: RepositoryContext): DocumentListRow[] {
  const visible = new Map(scopedStudents(ctx).map((s) => [s.id, s]));
  return MOCK_DOCUMENTS.filter((d) => visible.has(d.student_id)).map((d) => {
    const student = visible.get(d.student_id)!;
    return {
      ...d,
      student_name: student.full_name,
      agency_name: agencyName(student.agency_id),
    };
  });
}

const documents: DocumentRepository = {
  async list(ctx, filters) {
    const rows = scopedDocuments(ctx)
      .filter((d) => matches(`${d.student_name} ${d.file_name}`, filters.search))
      .filter((d) => !filters.status || filters.status === 'all' || d.status === filters.status)
      .filter((d) => !filters.kind || filters.kind === 'all' || d.kind === filters.kind)
      .filter((d) => {
        if (!filters.agencyId || filters.agencyId === 'all') return true;
        const student = MOCK_STUDENTS.find((s) => s.id === d.student_id);
        return student?.agency_id === filters.agencyId;
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    return paginate(rows, filters.page, filters.pageSize);
  },

  async listByStudent(ctx, studentId) {
    const visible = new Set(scopedStudents(ctx).map((s) => s.id));
    if (!visible.has(studentId)) return [];
    return MOCK_DOCUMENTS.filter((d) => d.student_id === studentId);
  },

  async getById(ctx, id) {
    const document = scopedDocuments(ctx).find((d) => d.id === id);
    if (!document) return null;

    const student = MOCK_STUDENTS.find((s) => s.id === document.student_id);
    if (!student) return null;

    const siblings = MOCK_DOCUMENTS.filter((d) => d.student_id === student.id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((d) => ({
        id: d.id,
        kind: d.kind,
        status: d.status,
        file_name: d.file_name,
        // storage_path is deliberately not carried into the rail.
      }));

    const nextPending = siblings.find((d) => d.status === 'pending' && d.id !== id) ?? null;

    return {
      document: MOCK_DOCUMENTS.find((d) => d.id === id)!,
      student,
      agency: MOCK_AGENCIES.find((a) => a.id === student.agency_id) ?? null,
      application:
        MOCK_APPLICATIONS.find((a) => a.id === document.application_id) ?? null,
      siblings,
      nextPendingId: nextPending?.id ?? null,
    };
  },

  async signedUrl(ctx, id) {
    // Scope check first: minting a URL for a document the caller cannot see
    // would be a leak even though the storage policy would also refuse.
    const document = scopedDocuments(ctx).find((d) => d.id === id);
    if (!document) return null;

    // Mock mode has no storage bucket and no object behind `storage_path`.
    // Returning null makes the workspace render its honest "preview
    // unavailable" state rather than a broken embed — and it means nothing
    // here ever fabricates a URL that looks real.
    return null;
  },

  /**
   * ADDS a document. Never edits one.
   *
   * The student must already be in the caller's scope — `scopedStudents` is
   * the same helper every read uses, so a partner cannot upload into another
   * agency's dossier for exactly the reason they cannot read it. In production
   * `documents_insert_partner` says the same thing in SQL, and that is the one
   * that actually holds.
   *
   * `status: 'pending'` is a literal here and pinned by the policy there. A
   * partner approving their own document is the failure this prevents, and it
   * is prevented twice.
   */
  async upload(ctx, input) {
    if (ctx.role === 'partner' && !ctx.agencyId) return { ok: false, error: 'forbidden' };

    const student = scopedStudents(ctx).find((s) => s.id === input.studentId);
    if (!student) return { ok: false, error: 'notFound' };

    if (!(INTAKE_MIME_TYPES as readonly string[]).includes(input.mimeType)) {
      return { ok: false, error: 'unsupportedFileType' };
    }
    if (input.sizeBytes <= 0) return { ok: false, error: 'emptyFile' };
    if (input.sizeBytes > DOCUMENT_MAX_BYTES) return { ok: false, error: 'fileTooLarge' };

    /**
     * STRICTLY LATER THAN ANY DOCUMENT IT SUPERSEDES.
     *
     * `buildDossier` fills each slot with the NEWEST document of that kind, by
     * comparing `created_at`. PostgreSQL stores that as `timestamptz` with
     * microsecond resolution, so two separate inserts effectively cannot share
     * a timestamp. JavaScript's `Date` has MILLISECOND resolution, and
     * replacing a rejected document within the same millisecond — a test, or a
     * person clicking quickly — produced two rows with identical timestamps.
     * The comparison is a strict `>`, so the OLDER row kept the slot and the
     * replacement was invisible: the agency uploaded a new scan and the
     * dossier went on reporting the rejection.
     *
     * Advancing past the newest sibling reproduces the ordering the database
     * would have produced anyway. It corrects the mock's clock resolution; it
     * does not bend the domain rule.
     */
    const wallClock = Date.now();
    const newestSibling = MOCK_DOCUMENTS.filter(
      (d) => d.student_id === student.id && d.kind === input.kind,
    ).reduce((latest, d) => Math.max(latest, Date.parse(d.created_at)), 0);
    const now = new Date(Math.max(wallClock, newestSibling + 1)).toISOString();

    const id = `document-${wallClock}-${MOCK_DOCUMENTS.length + 1}`;
    // The newest application, so the document joins the case it belongs to.
    const application = MOCK_APPLICATIONS.filter((a) => a.student_id === student.id).at(-1) ?? null;

    MOCK_DOCUMENTS.push({
      id,
      student_id: student.id,
      application_id: application?.id ?? null,
      kind: input.kind,
      status: 'pending',
      // Built from ids the server holds, never from anything the client sent.
      storage_path: `${student.id}/${id}/${input.kind}`,
      file_name: input.fileName,
      size_bytes: input.sizeBytes,
      mime_type: input.mimeType,
      uploaded_by: null,
      reviewed_by: null,
      reviewed_at: null,
      rejection_reason: null,
      created_at: now,
      updated_at: now,
    });

    student.updated_at = now;

    /**
     * Stands in for `documents_notify_uploaded`.
     *
     * Called HERE and never from `createSubmission`, which is how the mock
     * draws the line the SQL trigger draws by comparing transaction
     * timestamps: a document arriving with its application is the submission,
     * already announced; one arriving later is news.
     */
    onDocumentUploaded({
      documentId: id,
      studentId: student.id,
      applicationId: application?.id ?? null,
      kind: input.kind,
    });
    return { ok: true, id };
  },

  async review(ctx, id, decision, reviewerId) {
    // Review is admin-only, exactly as documents_update_admin enforces.
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const document = MOCK_DOCUMENTS.find((d) => d.id === id);
    if (!document) return { ok: false, error: 'notFound' };

    const reason = decision.rejectionReason?.trim();
    // Mirrors documents_rejection_reason_ck, which now requires at least ten
    // characters. Enforced here as well so mock and production agree — the
    // Server Action checks it too, and the database has the final say.
    if (decision.status === 'rejected' && (!reason || reason.length < 10)) {
      return { ok: false, error: 'reasonRequired' };
    }

    const now = new Date().toISOString();
    document.status = decision.status;
    document.reviewed_by = reviewerId;
    // Stands in for the documents_reviewed_at trigger.
    document.reviewed_at = now;
    document.rejection_reason = decision.status === 'rejected' ? reason! : null;
    document.updated_at = now;

    // Stands in for `documents_notify_reviewed`. The agency learns the
    // decision AND, when it is a refusal, the reason — an agency told only
    // "rejected" uploads the same scan again.
    onDocumentReviewed({
      documentId: document.id,
      studentId: document.student_id,
      applicationId: document.application_id,
      kind: document.kind,
      status: decision.status,
      rejectionReason: document.rejection_reason,
    });
    return { ok: true };
  },

  async download(ctx, id) {
    const document = scopedDocuments(ctx).find((d) => d.id === id);
    if (!document) return null;

    // There is no bucket behind `storage_path` in mock mode, so there are no
    // bytes. Returning null — rather than an empty buffer or a placeholder —
    // is what lets the dossier packager refuse honestly instead of producing
    // an archive full of zero-byte files that looks like it worked.
    return null;
  },

  async countByStatus(ctx) {
    const counts: Record<DocumentStatus, number> = { pending: 0, approved: 0, rejected: 0 };
    for (const document of scopedDocuments(ctx)) counts[document.status] += 1;
    return counts;
  },

  async summaryByStudent(ctx, studentIds) {
    // Intersect the requested ids with what the caller may see, rather than
    // trusting the list handed in. The ids arrive from a page the caller just
    // rendered, but a repository that trusts its arguments is one refactor
    // away from being wrong.
    const visible = new Set(scopedStudents(ctx).map((s) => s.id));
    const wanted = new Set(studentIds.filter((id) => visible.has(id)));

    const summary: Record<string, DocumentStatusSummary> = {};
    for (const id of wanted) {
      summary[id] = { total: 0, pending: 0, approved: 0, rejected: 0 };
    }

    for (const document of MOCK_DOCUMENTS) {
      const row = summary[document.student_id];
      if (!row) continue;
      row.total += 1;
      row[document.status] += 1;
    }

    return summary;
  },

  async dossierByStudent(ctx, studentIds) {
    // The same intersection, for the same reason as above.
    const visible = new Set(scopedStudents(ctx).map((s) => s.id));
    const wanted = studentIds.filter((id) => visible.has(id));

    const dossiers: Record<string, DossierState> = {};

    for (const id of wanted) {
      const documents = MOCK_DOCUMENTS.filter((d) => d.student_id === id);
      /**
       * The STATED background, from the newest application, with the
       * historical inference only as a fallback — the same call the student
       * page makes. Guessing it from what happens to have been uploaded is the
       * circular mistake `resolveEducationBackground` documents.
       */
      const application = MOCK_APPLICATIONS.filter((a) => a.student_id === id).at(-1) ?? null;
      dossiers[id] = buildDossier(
        documents,
        resolveEducationBackground(application?.education_background ?? null, documents),
      );
    }

    return dossiers;
  },
};

/* -------------------------------------------------------------------------- */

/**
 * Which agency rows the caller may read, mirroring `agencies_select_admin` and
 * `agencies_select_own`.
 *
 * THE STATUS GUARD IS NOT DECORATION. `agencies_select_own` is written
 * `is_active_partner() and id = current_agency_id()`, and `is_active_partner()`
 * requires `status = 'active'`. So a suspended partner reads NOTHING from this
 * table in production — not even their own row.
 *
 * The mock used to filter on id alone, which made it strictly more permissive
 * than the database: a suspended agency saw its own row here and nothing in
 * Supabase. A stand-in must never err in that direction, because every screen
 * gets built against the permissive answer and then breaks in production.
 */
function scopedAgencies(ctx: RepositoryContext): Agency[] {
  if (ctx.role === 'admin') return MOCK_AGENCIES;

  const agency = MOCK_AGENCIES.find((a) => a.id === ctx.agencyId);
  if (!agency || agency.status !== 'active') return [];
  return [agency];
}

/** Applications belonging to an agency, through its students. Never a column. */
function agencyApplications(agencyId: string) {
  const studentIds = new Set(
    MOCK_STUDENTS.filter((s) => s.agency_id === agencyId).map((s) => s.id),
  );
  return MOCK_APPLICATIONS.filter((a) => studentIds.has(a.student_id));
}

/**
 * The last time anything belonging to this agency moved.
 *
 * Deliberately NOT `agencies.updated_at`, which only moves when an admin edits
 * the agency record. "Last activity" answers "is this partner still working",
 * so it reads the records the partner actually touches: their students, their
 * applications, their documents.
 */
function agencyLastActivity(agencyId: string): string | null {
  const studentIds = new Set(
    MOCK_STUDENTS.filter((s) => s.agency_id === agencyId).map((s) => s.id),
  );
  const stamps = [
    ...MOCK_STUDENTS.filter((s) => s.agency_id === agencyId).map((s) => s.updated_at),
    ...MOCK_APPLICATIONS.filter((a) => studentIds.has(a.student_id)).map((a) => a.updated_at),
    ...MOCK_DOCUMENTS.filter((d) => studentIds.has(d.student_id)).map((d) => d.updated_at),
  ];
  if (stamps.length === 0) return null;
  return stamps.reduce((latest, at) => (at > latest ? at : latest));
}

/** Stages a case can no longer leave. Excluded from the "live pipeline" count. */
const TERMINAL_STAGES: ReadonlySet<ApplicationStage> = new Set([
  'arrived',
  'rejected',
  'withdrawn',
]);

const partners: PartnerRepository = {
  async listAgencies(ctx) {
    return scopedAgencies(ctx);
  },

  async count(ctx) {
    return scopedAgencies(ctx).length;
  },

  async list(ctx, filters) {
    // Admin-only screen. A partner asking for the catalogue gets an empty page
    // rather than their own row: this is the network-management table, and
    // "here is a table of one, yourself" is a screen nobody asked for.
    if (ctx.role !== 'admin') return paginate([], filters.page, filters.pageSize);

    const needle = filters.search?.trim().toLowerCase() ?? '';

    let rows = MOCK_AGENCIES.filter((agency) => {
      if (filters.status && filters.status !== 'all' && agency.status !== filters.status) {
        return false;
      }
      if (filters.country && filters.country !== 'all' && agency.country !== filters.country) {
        return false;
      }
      if (!needle) return true;
      // Legal name and contact email are searched as well as the trading name:
      // an admin chasing a contract or an inbox has only one of the three.
      return [agency.name, agency.legal_name, agency.contact_email ?? '']
        .some((field) => field.toLowerCase().includes(needle));
    }).map((agency) => {
      const applications = agencyApplications(agency.id);
      return {
        ...agency,
        studentCount: MOCK_STUDENTS.filter((s) => s.agency_id === agency.id).length,
        activeApplicationCount: applications.filter((a) => !TERMINAL_STAGES.has(a.stage)).length,
        lastActivityAt: agencyLastActivity(agency.id),
      };
    });

    const sort = filters.sort ?? 'name';
    rows = rows.sort((a, b) => {
      if (sort === 'newest') return b.created_at.localeCompare(a.created_at);
      // Busiest first, then alphabetical — so agencies with no students at all
      // land in a stable, readable block rather than an arbitrary order.
      if (sort === 'students') {
        return b.studentCount - a.studentCount || a.name.localeCompare(b.name);
      }
      return a.name.localeCompare(b.name);
    });

    return paginate(rows, filters.page, filters.pageSize);
  },

  async getById(ctx, id) {
    return scopedAgencies(ctx).find((a) => a.id === id) ?? null;
  },

  async countries(ctx) {
    return [...new Set(scopedAgencies(ctx).map((a) => a.country))].sort();
  },

  async stats(ctx, agencyId) {
    // Scoped through `getById`, so a partner asking for another agency's
    // numbers gets null — the same answer as a nonexistent agency. Counts are
    // an inference channel: "how many students does agency B have" must not be
    // answerable by anyone but an admin.
    const agency = await partners.getById(ctx, agencyId);
    if (!agency) return null;

    const studentIds = MOCK_STUDENTS.filter((s) => s.agency_id === agencyId).map((s) => s.id);
    const idSet = new Set(studentIds);
    const documents = MOCK_DOCUMENTS.filter((d) => idSet.has(d.student_id));

    const applicationsByStage = Object.fromEntries(
      // The FULL enum, not the happy-path rail: a rejected or withdrawn
      // application must land in a seeded key, or `+= 1` on an undefined slot
      // turns the whole tally into NaN.
      applicationStagesAll.map((stage) => [stage, 0]),
    ) as Record<ApplicationStage, number>;
    for (const application of agencyApplications(agencyId)) {
      applicationsByStage[application.stage] += 1;
    }

    return {
      students: studentIds.length,
      applicationsByStage,
      documentsPending: documents.filter((d) => d.status === 'pending').length,
      documentsRejected: documents.filter((d) => d.status === 'rejected').length,
      lastActivityAt: agencyLastActivity(agencyId),
    };
  },

  async commissionRate(ctx, agencyId) {
    // Admin only, matching `agency_commission_rate()` — which returns null for
    // a non-admin caller rather than raising, including for the partner who
    // owns the row.
    if (ctx.role !== 'admin') return null;
    return MOCK_AGENCIES.find((a) => a.id === agencyId)?.commission_rate ?? null;
  },

  async create(ctx, input) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const agency: Agency = {
      id: crypto.randomUUID(),
      name: input.name,
      legal_name: input.legalName,
      country: input.country,
      contact_email: input.contactEmail,
      contact_phone: input.contactPhone,
      // NEW AGENCIES START PENDING, never active. Creating a record and
      // granting a company access to the product are two decisions, and the
      // second one deserves its own click — see `setStatus`.
      status: 'pending',
      commission_rate: input.commissionRate,
      contract_signed_at: input.contractSignedAt,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    MOCK_AGENCIES.push(agency);
    return { ok: true, id: agency.id };
  },

  async update(ctx, id, input) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const agency = MOCK_AGENCIES.find((a) => a.id === id);
    if (!agency) return { ok: false, error: 'notFound' };

    // `status` is absent from `AgencyInput` on purpose, so this cannot change
    // it even by accident.
    agency.name = input.name;
    agency.legal_name = input.legalName;
    agency.country = input.country;
    agency.contact_email = input.contactEmail;
    agency.contact_phone = input.contactPhone;
    agency.commission_rate = input.commissionRate;
    agency.contract_signed_at = input.contractSignedAt;
    agency.updated_at = new Date().toISOString();
    return { ok: true };
  },

  async setStatus(ctx, id, status) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const agency = MOCK_AGENCIES.find((a) => a.id === id);
    if (!agency) return { ok: false, error: 'notFound' };
    if (agency.status === status) return { ok: false, error: 'alreadyInStatus' };

    agency.status = status;
    onAgencyStatus(agency.id, status, agency.name);
    agency.updated_at = new Date().toISOString();
    return { ok: true };
  },

  /* ---- membership ------------------------------------------------------- */

  /**
   * Mirrors `agency_users()`: an admin may read any agency's team, an ACTIVE
   * partner may read their own, and nobody else reads anything.
   *
   * The empty list rather than an error for a partner asking about another
   * agency is deliberate and matches the function: a status code that
   * distinguished "not allowed" from "no members" would make the existence and
   * staffing of a rival agency inferable.
   */
  async users(ctx, agencyId) {
    const allowed =
      ctx.role === 'admin' ||
      (ctx.agencyId === agencyId &&
        MOCK_AGENCIES.find((a) => a.id === agencyId)?.status === 'active');
    if (!allowed) return [];

    return MOCK_PROFILES.filter((p) => p.agency_id === agencyId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map(toAgencyUser);
  },

  async lookupUserByEmail(ctx, email) {
    if (ctx.role !== 'admin') return null;

    const needle = email.trim().toLowerCase();
    const profile = MOCK_PROFILES.find((p) => p.email.toLowerCase() === needle);
    if (!profile) return null;

    return {
      ...toAgencyUser(profile),
      agencyId: profile.agency_id,
      agencyName: profile.agency_id ? agencyName(profile.agency_id) : null,
    };
  },

  /**
   * The mock stands in for `assign_role()`, so it reproduces every rule that
   * function enforces — not because the mock needs them, but because a screen
   * built against a permissive stand-in breaks the day it meets the database.
   */
  async attachUser(ctx, userId, agencyId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const agency = MOCK_AGENCIES.find((a) => a.id === agencyId);
    if (!agency) return { ok: false, error: 'agencyNotFound' };

    const profile = MOCK_PROFILES.find((p) => p.id === userId);
    if (!profile) return { ok: false, error: 'userNotFound' };

    /**
     * AN ADMIN IS NEVER ATTACHED TO AN AGENCY.
     *
     * `profiles_role_agency_ck` forbids the row, and `assign_role` refuses the
     * call. Refusing it here too means the requirement "partner users must
     * never gain admin privileges through agency assignment" holds in the
     * other direction as well: an existing admin cannot be quietly demoted
     * into an agency by somebody who found their email address.
     */
    if (profile.role === 'admin') return { ok: false, error: 'cannotAttachAdmin' };
    if (profile.agency_id === agencyId && profile.role === 'partner') {
      return { ok: false, error: 'alreadyMember' };
    }

    profile.role = 'partner';
    profile.agency_id = agencyId;
    return { ok: true };
  },

  async detachUser(ctx, userId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const profile = MOCK_PROFILES.find((p) => p.id === userId);
    if (!profile) return { ok: false, error: 'userNotFound' };
    if (profile.role !== 'partner') return { ok: false, error: 'notAPartner' };

    // Back to what every signup starts as. The account survives; only the
    // agency access goes. See the contract for why there is no `is_active`.
    profile.role = 'student';
    profile.agency_id = null;
    return { ok: true };
  },
};

/** `profiles` row (+ the auth join) -> the view model. Nothing else crosses. */
function toAgencyUser(profile: MockProfile): AgencyUser {
  return {
    id: profile.id,
    fullName: profile.full_name,
    email: profile.email,
    phone: profile.phone,
    role: profile.role,
    createdAt: profile.created_at,
    lastSignInAt: profile.last_sign_in_at,
  };
}

/* -------------------------------------------------------------------------- */
/*  Programs                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Programs are REFERENCE DATA, not agency-owned records.
 *
 * Every other scoped read in this file runs through `scopedStudents`, because
 * the thing being read belongs to a student and therefore to an agency. A
 * program belongs to nobody. Filtering the catalogue by agency would invent an
 * isolation rule the database does not have, and would empty the program
 * column on every partner screen the moment Supabase is connected.
 *
 * THE SCOPE RULE THAT DOES APPLY is visibility of unpublished rows. The RLS
 * migration grants `programs_select_public` on `is_active = true` and
 * `programs_select_admin` on everything, so a partner sees the published
 * catalogue and an admin sees the whole of it. That is mirrored exactly here —
 * a mock that showed partners a draft program would be more permissive than
 * production, which is the wrong direction for a stand-in to err.
 *
 * What is NOT exposed: `slug` and `description`, which are public-site fields
 * with no operational use. The projection is the whole point of the seam.
 */
const toProgramSummary = (program: (typeof MOCK_PROGRAMS)[number]): ProgramSummary => ({
  id: program.id,
  name: program.name,
  slug: program.slug,
  degree: program.degree,
  description: program.description,
  imageUrl: program.image_url,
  position: program.position,
  durationYears: program.duration_years,
  language: program.language,
  isActive: program.is_active,
  tuitionAmount: program.tuition_amount,
  tuitionCurrency: program.tuition_currency,
  level: program.level,
  speciality: program.speciality,
  companyFee: program.company_fee,
  /**
   * RESOLVED HERE, not at the call site. `tuition_amount` is an override and
   * is null whenever the program inherits its level's tariff — a screen
   * reading the column directly would show "no price" for a program that has
   * one. `resolveTariff` is the same function the Supabase repository calls.
   */
  tariff: resolveTariff(
    {
      level: program.level,
      tuitionAmount: program.tuition_amount,
      tuitionCurrency: program.tuition_currency,
      companyFee: program.company_fee,
    },
    tariffsByLevel(),
  ),
  // Not columns. YCG represents one institute; see the ProgramSummary docs.
  university: siteConfig.university.name,
  city: siteConfig.university.city,
  country: siteConfig.university.country,
});

/**
 * Which programs a caller may READ AT ALL — mirroring the two `for select`
 * policies on the table, which Postgres ORs together: everybody sees published
 * programs, an admin also sees withdrawn ones.
 *
 * This is a permission rule and it stays one. It backs `getById` and
 * `getManyByIds`, where a withdrawn program must still resolve for the cases
 * that already selected it: a student's history must not lose the name of the
 * program they applied to because the catalogue moved on.
 *
 * It is deliberately NOT used by `list` any more. See the note there.
 */
const visiblePrograms = (ctx: RepositoryContext) =>
  ctx.role === 'admin' ? MOCK_PROGRAMS : MOCK_PROGRAMS.filter((p) => p.is_active);

/** Monotonic, so two programs created in the same millisecond differ. */
let mockProgramSequence = 0;

const programs: ProgramRepository = {
  /**
   * THE PUBLISHED CATALOGUE — published for everybody, an admin included.
   *
   * This used to read `visiblePrograms(ctx)`, so an admin got the withdrawn
   * ones too, faithfully reproducing what RLS does in production. Both sides of
   * the seam agreed, which is precisely why no test caught it: they were
   * consistently wrong. The landing page showed an admin a program they had
   * just withdrawn, and only the admin.
   *
   * "May I read this row" and "should this page show this row" are different
   * questions. `list` answers the second, and that answer does not depend on
   * who is asking.
   */
  async list(_ctx) {
    return MOCK_PROGRAMS.filter((program) => program.is_active).map(toProgramSummary);
  },

  async getById(ctx, id) {
    const program = visiblePrograms(ctx).find((p) => p.id === id);
    return program ? toProgramSummary(program) : null;
  },

  async getManyByIds(ctx, ids) {
    const wanted = new Set(ids);
    const result: Record<string, ProgramSummary> = {};
    for (const program of visiblePrograms(ctx)) {
      if (wanted.has(program.id)) result[program.id] = toProgramSummary(program);
    }
    return result;
  },

  async listForAdmin(ctx) {
    if (ctx.role !== 'admin') return [];
    return [...MOCK_PROGRAMS]
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
      .map((program) => ({
        ...toProgramSummary(program),
        isActive: program.is_active,
        applicationCount: MOCK_APPLICATIONS.filter((a) => a.program_id === program.id).length,
        updatedAt: program.updated_at,
      }));
  },

  async create(ctx, input) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };
    // The slug appears in public links, so it has to be unique.
    if (MOCK_PROGRAMS.some((p) => p.slug === input.slug)) {
      return { ok: false, error: 'slugTaken' };
    }

    const now = new Date().toISOString();
    /**
     * A COUNTER, NOT JUST THE CLOCK.
     *
     * `program-${Date.now()}` gave two programs created in the same
     * millisecond the SAME id — which `find` then resolves to whichever was
     * pushed first, so `getById` returned a different program than the one
     * just created. It surfaced as a test failing only sometimes, which is the
     * worst way for it to surface. `id` is a primary key in Postgres; the mock
     * has to make it unique too.
     */
    mockProgramSequence += 1;
    const id = `program-${Date.now()}-${mockProgramSequence}`;
    MOCK_PROGRAMS.push({
      id,
      name: input.name,
      slug: input.slug,
      degree: input.degree,
      description: input.description,
      duration_years: input.durationYears,
      language: input.language,
      image_url: input.imageUrl,
      position: input.position,
      is_active: input.isActive,
      tuition_amount: input.tuitionAmount,
      tuition_currency: input.tuitionCurrency,
      level: input.level,
      speciality: input.speciality,
      company_fee: input.companyFee,
      created_at: now,
      updated_at: now,
    });
    return { ok: true, id };
  },

  async update(ctx, id, input) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const program = MOCK_PROGRAMS.find((p) => p.id === id);
    if (!program) return { ok: false, error: 'notFound' };
    if (MOCK_PROGRAMS.some((p) => p.slug === input.slug && p.id !== id)) {
      return { ok: false, error: 'slugTaken' };
    }

    program.name = input.name;
    program.slug = input.slug;
    program.degree = input.degree;
    program.description = input.description;
    program.duration_years = input.durationYears;
    program.language = input.language;
    program.image_url = input.imageUrl;
    program.position = input.position;
    program.tuition_amount = input.tuitionAmount;
    program.tuition_currency = input.tuitionCurrency;
    program.level = input.level;
    program.speciality = input.speciality;
    program.company_fee = input.companyFee;
    program.is_active = input.isActive;
    program.updated_at = new Date().toISOString();
    return { ok: true };
  },

  async setActive(ctx, id, isActive) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const program = MOCK_PROGRAMS.find((p) => p.id === id);
    if (!program) return { ok: false, error: 'notFound' };

    // Withdrawing is always allowed, including for a program applications
    // already reference — that is the entire point of having no delete. The
    // existing cases keep showing it; only new applicants stop seeing it.
    program.is_active = isActive;
    program.updated_at = new Date().toISOString();
    return { ok: true };
  },

  /**
   * The three tariffs, readable by anyone — `program_levels_select_all` says
   * the same thing in SQL. An anonymous visitor reads a price on the landing
   * page, and a program that inherits has none of its own to show.
   */
  async levels(_ctx) {
    return MOCK_PROGRAM_LEVELS.map((tariff) => ({ ...tariff }));
  },

  async updateLevel(ctx, level, input) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const tariff = MOCK_PROGRAM_LEVELS.find((row) => row.level === level);
    // The three rows are seeded by the migration and the table carries no
    // insert policy, so an unknown level is a caller error, never a missing row
    // to create.
    if (!tariff) return { ok: false, error: 'notFound' };

    if (!Number.isFinite(input.tuitionAmount) || input.tuitionAmount <= 0) {
      return { ok: false, error: 'amountInvalid' };
    }
    if (!Number.isFinite(input.companyFee) || input.companyFee < 0) {
      return { ok: false, error: 'amountInvalid' };
    }
    if (!/^[A-Z]{3}$/.test(input.tuitionCurrency)) return { ok: false, error: 'currencyInvalid' };

    tariff.tuitionAmount = input.tuitionAmount;
    tariff.tuitionCurrency = input.tuitionCurrency;
    tariff.companyFee = input.companyFee;
    tariff.updatedAt = new Date().toISOString();

    /* NOTHING ELSE MOVES. No payment account is touched, no balance is
       recomputed, no receipt is re-derived — `payment_accounts.total_due` is a
       snapshot and stays one. */
    return { ok: true };
  },
};

/** The tariffs keyed by level, the shape `resolveTariff` expects. */
function tariffsByLevel(): Partial<Record<AcademicLevel, LevelTariff>> {
  const map: Partial<Record<AcademicLevel, LevelTariff>> = {};
  for (const tariff of MOCK_PROGRAM_LEVELS) map[tariff.level] = tariff;
  return map;
}

/* -------------------------------------------------------------------------- */
/*  Admission letters                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Fixture-local digest of a verification reference.
 *
 * NOT CRYPTOGRAPHIC, and it does not need to be. What this preserves is the
 * *shape* of the production flow: a reference is normalised, reduced to a
 * digest, and the digest is what gets compared — so the lookup path here
 * matches the one the real implementation will use, and swapping in Supabase
 * changes the function rather than the surrounding logic.
 *
 * It is emphatically not a security control in the mock. The raw reference is
 * stored alongside the digest in MOCK_VERIFICATION_TOKENS so that a developer
 * can read a test URL out of the fixtures — an attacker model does not apply
 * to an array of invented students that resets on every server restart.
 *
 * REAL HASHING IS UNCHANGED AND SERVER-SIDE. In production the token is hashed
 * by PostgreSQL — `encode(digest(token,'sha256'),'hex')` via pgcrypto — inside
 * the database, where the raw value never lands in a column. That is what the
 * security matrix tests, and nothing here touches it.
 *
 * FNV-1a, 64-bit, implemented with BigInt: deterministic, synchronous, and
 * built on nothing but the language. Node's `createHash` was previously used
 * and has been removed — a fixture layer has no business depending on a Node
 * built-in, and that dependency is what broke the Edge bundle.
 */
const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK_64 = 0xffffffffffffffffn;

const hashReference = (raw: string): string => {
  const normalised = raw.trim().toUpperCase();
  let hash = FNV_OFFSET;
  for (let i = 0; i < normalised.length; i += 1) {
    hash ^= BigInt(normalised.charCodeAt(i));
    hash = (hash * FNV_PRIME) & MASK_64;
  }
  return hash.toString(16).padStart(16, '0');
};

function scopedLetters(ctx: RepositoryContext): LetterListRow[] {
  const visible = new Map(scopedStudents(ctx).map((s) => [s.id, s]));
  return MOCK_LETTERS.filter((l) => visible.has(l.student_id)).map((letter) => {
    const student = visible.get(letter.student_id)!;
    const application = MOCK_APPLICATIONS.find((a) => a.id === letter.application_id);
    const token = MOCK_VERIFICATION_TOKENS.find((t) => t.letterId === letter.id);
    return {
      ...letter,
      student_name: student.full_name,
      student_source: student.source,
      agency_name: agencyName(student.agency_id),
      application_reference: application?.reference ?? '—',
      // Whether verification would resolve. Never the reference itself: a list
      // view has no business handing out working verification links.
      verifiable: Boolean(token && !token.revokedAt && letter.status === 'issued'),
    };
  });
}

const letters: AdmissionLetterRepository = {
  async list(ctx, filters) {
    const rows = scopedLetters(ctx)
      .filter((l) => matches(`${l.student_name} ${l.reference} ${l.application_reference}`, filters.search))
      .filter((l) => !filters.status || filters.status === 'all' || l.status === filters.status)
      .filter((l) => {
        if (!filters.agencyId || filters.agencyId === 'all') return true;
        const student = MOCK_STUDENTS.find((s) => s.id === l.student_id);
        return student?.agency_id === filters.agencyId;
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    return paginate(rows, filters.page, filters.pageSize);
  },

  async getById(ctx, id): Promise<LetterDetail | null> {
    const row = scopedLetters(ctx).find((l) => l.id === id);
    if (!row) return null;

    const letter = MOCK_LETTERS.find((l) => l.id === id)!;
    const student = MOCK_STUDENTS.find((s) => s.id === letter.student_id)!;
    const application = MOCK_APPLICATIONS.find((a) => a.id === letter.application_id)!;
    const token = MOCK_VERIFICATION_TOKENS.find((t) => t.letterId === id);

    return {
      letter,
      student,
      passportNumber: ctx.role === 'admin' ? (MOCK_PASSPORTS.get(student.id) ?? null) : null,
      agency: MOCK_AGENCIES.find((a) => a.id === student.agency_id) ?? null,
      application,
      // Only surfaced on the detail screen, where an admin is preparing or
      // reprinting the document. Withheld once revoked.
      verificationReference:
        token && !token.revokedAt && letter.status === 'issued' ? token.raw : null,
    };
  },

  async listByStudent(ctx, studentId) {
    const visible = new Set(scopedStudents(ctx).map((s) => s.id));
    if (!visible.has(studentId)) return [];
    return MOCK_LETTERS.filter((l) => l.student_id === studentId);
  },

  async count(ctx) {
    return scopedLetters(ctx).length;
  },

  async createForApplication(ctx, applicationId, academicYear) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const application = MOCK_APPLICATIONS.find((a) => a.id === applicationId);
    if (!application) return { ok: false, error: 'notFound' };

    // A letter records an admission decision, so one must exist first.
    if (!['admitted', 'letter_issued'].includes(application.stage)) {
      return { ok: false, error: 'notAdmitted' };
    }
    if (MOCK_LETTERS.some((l) => l.application_id === applicationId)) {
      return { ok: false, error: 'alreadyExists' };
    }

    const id = `letter-${Date.now()}`;
    const now = new Date().toISOString();
    MOCK_LETTERS.push({
      id,
      // Server-assigned, mirroring the database default. Never client-supplied.
      reference: `YCG-L-2026-${String(MOCK_LETTERS.length + 1).padStart(6, '0')}`,
      student_id: application.student_id,
      application_id: applicationId,
      program_id: application.program_id,
      academic_year: academicYear,
      status: 'draft',
      issued_at: null,
      revoked_at: null,
      pdf_path: null,
      // The signature workflow has not started. A freshly prepared letter
      // carries none of it, and the database constraint enforces the same
      // ordering: YCG signs only an issued letter, the student only after YCG.
      ycg_signed_at: null,
      ycg_signed_by: null,
      sent_to_student_at: null,
      student_signed_at: null,
      signed_storage_path: null,
      signed_file_name: null,
      signed_mime_type: null,
      admission_confirmed_at: null,
      admission_confirmed_by: null,
      created_at: now,
      updated_at: now,
    });

    return { ok: true, id };
  },

  /* ---- the case-workspace workflow -------------------------------------- */

  async generateForCase(ctx, applicationId, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const application = MOCK_APPLICATIONS.find((a) => a.id === applicationId);
    if (!application) return { ok: false, error: 'notFound' };

    // The admission decision is the gate, and it stays the gate: a letter is
    // the RECORD of an admission, so the case must actually be at `admitted`.
    if (caseStageOf(application) !== 'admitted') return { ok: false, error: 'notAdmitted' };
    if (!canTransitionCase('admitted', 'letter_generated')) {
      return { ok: false, error: 'invalidTransition' };
    }
    if (MOCK_LETTERS.some((l) => l.application_id === applicationId)) {
      return { ok: false, error: 'alreadyExists' };
    }

    // Prepare and release in one act — see `generateForCase` in ../types.ts.
    const created = await letters.createForApplication(ctx, applicationId, ACADEMIC_YEAR);
    if (!created.ok || !created.id) return created;

    const issued = await letters.issue(ctx, created.id);
    if (!issued.ok) return issued;

    // The academic stage follows the operational one. Re-checked against the
    // same transition map every other stage change uses, never assumed.
    if (canTransition(application.stage, 'letter_issued')) {
      const now = new Date().toISOString();
      application.stage = 'letter_issued';
      onApplicationStage(application.id, 'letter_issued');
      application.updated_at = now;
      MOCK_EVENTS.push({
        id: `${applicationId}-letter_issued-${Date.now()}`,
        application_id: applicationId,
        stage: 'letter_issued',
        note: null,
        actor_id: actorId,
        created_at: now,
      });
      const student = MOCK_STUDENTS.find((s) => s.id === application.student_id);
      if (student) student.status = 'letter_issued';
    }

    return { ok: true, id: created.id };
  },

  async signByYcg(ctx, id, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const letter = MOCK_LETTERS.find((l) => l.id === id);
    if (!letter) return { ok: false, error: 'notFound' };

    // Mirrors letters_signature_order_ck: YCG signs only an ISSUED letter.
    // Stamping a draft would produce a sealed document the system has not
    // released — the exact artefact that ends up forwarded to an embassy.
    if (letter.status !== 'issued' || !letter.issued_at) {
      return { ok: false, error: 'letterNotIssued' };
    }
    if (letter.ycg_signed_at) return { ok: false, error: 'alreadySigned' };

    const application = MOCK_APPLICATIONS.find((a) => a.id === letter.application_id);
    if (!application) return { ok: false, error: 'notFound' };
    if (!canTransitionCase(caseStageOf(application), 'ycg_signed')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const now = new Date().toISOString();
    letter.ycg_signed_at = now;
    letter.ycg_signed_by = actorId;
    letter.updated_at = now;
    return { ok: true };
  },

  async markSentToStudent(ctx, id, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const letter = MOCK_LETTERS.find((l) => l.id === id);
    if (!letter) return { ok: false, error: 'notFound' };
    // Ordering: nothing is released before YCG has signed it.
    if (!letter.ycg_signed_at) return { ok: false, error: 'notSignedByYcg' };
    if (letter.sent_to_student_at) return { ok: false, error: 'alreadySent' };

    const application = MOCK_APPLICATIONS.find((a) => a.id === letter.application_id);
    if (!application) return { ok: false, error: 'notFound' };
    if (!canTransitionCase(caseStageOf(application), 'waiting_student_signature')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const now = new Date().toISOString();
    letter.sent_to_student_at = now;
    letter.updated_at = now;
    void actorId;
    return { ok: true };
  },

  async recordStudentSignature(ctx, id, file, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const letter = MOCK_LETTERS.find((l) => l.id === id);
    if (!letter) return { ok: false, error: 'notFound' };
    if (!letter.ycg_signed_at) return { ok: false, error: 'notSignedByYcg' };
    if (!letter.sent_to_student_at) return { ok: false, error: 'notSentToStudent' };
    if (letter.student_signed_at) return { ok: false, error: 'alreadySigned' };
    if (!SIGNED_LETTER_MIME_TYPES.includes(file.mimeType)) {
      return { ok: false, error: 'unsupportedFileType' };
    }

    const application = MOCK_APPLICATIONS.find((a) => a.id === letter.application_id);
    if (!application) return { ok: false, error: 'notFound' };
    if (!canTransitionCase(caseStageOf(application), 'student_signed')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const now = new Date().toISOString();
    /**
     * The object key is recorded because `letters_signature_order_ck` requires
     * one beside a student signature — a signature nobody can produce the
     * document for is not a signature.
     *
     * The BYTES are not retained. There is no bucket in mock mode, and holding
     * a buffer in module state would make `signedLetterUrl` able to hand back
     * something that looks like a stored document. The key is deterministic so
     * the same case always produces the same path, and `signedLetterUrl`
     * returns null so the UI states plainly that storage is not connected.
     */
    letter.signed_storage_path = `${letter.student_id}/${letter.id}/signed-letter`;
    letter.signed_file_name = file.fileName;
    letter.signed_mime_type = file.mimeType;
    letter.student_signed_at = now;
    letter.updated_at = now;
    void actorId;
    return { ok: true };
  },

  async confirmAdmission(ctx, id, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const letter = MOCK_LETTERS.find((l) => l.id === id);
    if (!letter) return { ok: false, error: 'notFound' };

    // Both signatures, and the document behind the student's. Exactly the
    // three clauses of letters_signature_order_ck that guard confirmation.
    if (!letter.ycg_signed_at) return { ok: false, error: 'notSignedByYcg' };
    if (!letter.student_signed_at) return { ok: false, error: 'notSignedByStudent' };
    if (!letter.signed_storage_path) return { ok: false, error: 'signedLetterMissing' };
    if (letter.admission_confirmed_at) return { ok: false, error: 'alreadyConfirmed' };

    const application = MOCK_APPLICATIONS.find((a) => a.id === letter.application_id);
    if (!application) return { ok: false, error: 'notFound' };
    if (!canTransitionCase(caseStageOf(application), 'admission_confirmed')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const now = new Date().toISOString();
    letter.admission_confirmed_at = now;
    letter.admission_confirmed_by = actorId;
    letter.updated_at = now;

    // Visa processing is what a confirmed admission means on the academic
    // axis, and it is what makes `arrived` reachable later.
    if (canTransition(application.stage, 'visa_processing')) {
      application.stage = 'visa_processing';
      onApplicationStage(application.id, 'visa_processing');
      application.updated_at = now;
      MOCK_EVENTS.push({
        id: `${application.id}-visa_processing-${Date.now()}`,
        application_id: application.id,
        stage: 'visa_processing',
        note: null,
        actor_id: actorId,
        created_at: now,
      });
      const student = MOCK_STUDENTS.find((s) => s.id === application.student_id);
      if (student) student.status = 'visa_processing';
    }

    return { ok: true };
  },

  async signedLetterUrl(ctx, id) {
    // Scope first: minting a URL for a letter the caller cannot see would be a
    // leak even though the storage policy would also refuse.
    const row = scopedLetters(ctx).find((l) => l.id === id);
    if (!row || !row.signed_storage_path) return null;

    // Mock mode has no object behind the key. Null makes the UI render its
    // honest "storage not connected" state rather than a broken embed, and
    // nothing here ever fabricates a URL that looks real.
    return null;
  },

  async issue(ctx, id) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const letter = MOCK_LETTERS.find((l) => l.id === id);
    if (!letter) return { ok: false, error: 'notFound' };
    // Mirrors letters_status_timestamps_ck: only a draft can be issued.
    if (letter.status !== 'draft') return { ok: false, error: 'invalidTransition' };

    letter.status = 'issued';
    letter.issued_at = new Date().toISOString();
    letter.updated_at = letter.issued_at;

    // The verification reference is minted at issue time, not at creation:
    // a draft has nothing to verify, so it should have no working link.
    if (!MOCK_VERIFICATION_TOKENS.some((t) => t.letterId === id)) {
      const raw = Array.from({ length: 12 }, () =>
        'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)],
      ).join('');
      MOCK_VERIFICATION_TOKENS.push({
        letterId: id,
        raw,
        tokenHash: hashReference(raw),
        revokedAt: null,
      });
    }

    return { ok: true };
  },

  async revoke(ctx, id) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const letter = MOCK_LETTERS.find((l) => l.id === id);
    if (!letter) return { ok: false, error: 'notFound' };
    if (letter.status !== 'issued') return { ok: false, error: 'invalidTransition' };

    const now = new Date().toISOString();
    letter.status = 'revoked';
    letter.revoked_at = now;
    letter.updated_at = now;

    // Revoking the token as well means verification stops resolving even if
    // the status check were ever loosened. Two independent reasons to fail.
    const token = MOCK_VERIFICATION_TOKENS.find((t) => t.letterId === id);
    if (token) token.revokedAt = now;

    return { ok: true };
  },

  /**
   * PUBLIC. No RepositoryContext — the caller is anonymous by definition.
   *
   * Looks up by hash rather than by raw value, so the lookup path is identical
   * to production's `verify_letter()`. Returns `not_found` for anything that
   * does not resolve, including a revoked token whose letter no longer exists:
   * distinguishing "wrong reference" from "revoked reference" would let an
   * attacker confirm which references are real.
   */
  async verify(reference): Promise<PublicVerification> {
    const normalised = reference.trim().toUpperCase();
    if (!/^[A-Z0-9]{6,32}$/.test(normalised)) return { status: 'not_found' };

    const hash = hashReference(normalised);
    const token = MOCK_VERIFICATION_TOKENS.find(
      (t) => (t.tokenHash || hashReference(t.raw)) === hash,
    );
    if (!token) return { status: 'not_found' };

    const letter = MOCK_LETTERS.find((l) => l.id === token.letterId);
    if (!letter || letter.status === 'draft') return { status: 'not_found' };

    const student = MOCK_STUDENTS.find((s) => s.id === letter.student_id);
    if (!student) return { status: 'not_found' };

    // Everything below is deliberately the minimum. No email, no passport, no
    // date of birth, no phone, no agency, no internal identifiers.
    return {
      status: letter.status === 'revoked' ? 'revoked' : 'valid',
      reference: letter.reference,
      studentName: student.full_name,
      programName: null,
      academicYear: letter.academic_year,
      issuedAt: letter.issued_at,
      issuer: siteConfig.name,
      university: siteConfig.university.name,
    };
  },
};

/* ==========================================================================
   THE ENROLMENT CONTRACT
   ==========================================================================

   Five mutations with one shape, mirroring `letters` above: refuse a
   non-admin, find the application, re-derive the case stage from stored
   records, name the destination, let `CASE_TRANSITIONS` decide, then check the
   step's own prerequisite BY COLUMN before writing.

   THE COLUMN CHECKS ARE NOT REDUNDANT WITH THE STAGE CHECK.

   `canTransitionCase` asks "may a case here move there". The column check asks
   "does the thing this step builds on actually exist" — and it is what
   `applications_contract_order_ck` asks in the database. Keeping both means
   the two implementations and the constraint all refuse the same call for the
   same stated reason, which is what makes the error codes comparable across
   the mock and Supabase paths.
   ========================================================================== */

/** The application, but only if this caller is allowed to see it at all. */
function contractApplication(ctx: RepositoryContext, applicationId: string): Application | null {
  const visible = scopedApplications(ctx).some((a) => a.id === applicationId);
  if (!visible) return null;
  return MOCK_APPLICATIONS.find((a) => a.id === applicationId) ?? null;
}

const contracts: ContractRepository = {
  async getForCase(ctx, applicationId) {
    const application = contractApplication(ctx, applicationId);
    if (!application) return null;

    const student = MOCK_STUDENTS.find((s) => s.id === application.student_id);
    if (!student) return null;

    const program = application.program_id
      ? (MOCK_PROGRAMS.find((p) => p.id === application.program_id) ?? null)
      : null;

    return {
      applicationId: application.id,
      studentId: student.id,
      reference: application.reference,
      studentName: student.full_name,
      email: student.email,
      phone: student.phone,
      nationality: student.nationality,
      // Same rule as the letter's `getById`: the passport is admin-only,
      // because `student_identity` is admin-only.
      passportNumber: ctx.role === 'admin' ? (MOCK_PASSPORTS.get(student.id) ?? null) : null,
      speciality: program?.name ?? null,
      generatedAt: application.contract_generated_at,
      ycgSignedAt: application.contract_ycg_signed_at,
      ycgSignedBy: application.contract_ycg_signed_by,
      sentToStudentAt: application.contract_sent_to_student_at,
      studentSignedAt: application.contract_student_signed_at,
      confirmedAt: application.contract_confirmed_at,
      confirmedBy: application.contract_confirmed_by,
      signedFileName: application.contract_signed_file_name,
      // `contract_signed_storage_path` is deliberately absent. It is not in
      // ContractDetail, so it cannot be returned by accident.
    };
  },

  async generateForCase(ctx, applicationId, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const application = MOCK_APPLICATIONS.find((a) => a.id === applicationId);
    if (!application) return { ok: false, error: 'notFound' };

    if (application.contract_generated_at) return { ok: false, error: 'alreadyGenerated' };
    if (!canTransitionCase(caseStageOf(application), 'contract_generated')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const now = new Date().toISOString();
    application.contract_generated_at = now;
    application.updated_at = now;
    void actorId;
    return { ok: true };
  },

  async signByYcg(ctx, applicationId, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const application = MOCK_APPLICATIONS.find((a) => a.id === applicationId);
    if (!application) return { ok: false, error: 'notFound' };

    if (!application.contract_generated_at) return { ok: false, error: 'contractNotGenerated' };
    if (application.contract_ycg_signed_at) return { ok: false, error: 'alreadySigned' };
    if (!canTransitionCase(caseStageOf(application), 'contract_ycg_signed')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const now = new Date().toISOString();
    application.contract_ycg_signed_at = now;
    application.contract_ycg_signed_by = actorId;
    application.updated_at = now;
    return { ok: true };
  },

  async markSentToStudent(ctx, applicationId, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const application = MOCK_APPLICATIONS.find((a) => a.id === applicationId);
    if (!application) return { ok: false, error: 'notFound' };

    if (!application.contract_ycg_signed_at) return { ok: false, error: 'notSignedByYcg' };
    if (application.contract_sent_to_student_at) return { ok: false, error: 'alreadySent' };
    if (!canTransitionCase(caseStageOf(application), 'contract_sent_to_student')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const now = new Date().toISOString();
    application.contract_sent_to_student_at = now;
    application.updated_at = now;
    void actorId;
    return { ok: true };
  },

  async recordStudentSignature(ctx, applicationId, file, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };
    if (!CONTRACT_MIME_TYPES.includes(file.mimeType)) {
      return { ok: false, error: 'unsupportedFileType' };
    }

    const application = MOCK_APPLICATIONS.find((a) => a.id === applicationId);
    if (!application) return { ok: false, error: 'notFound' };

    if (!application.contract_ycg_signed_at) return { ok: false, error: 'notSignedByYcg' };
    if (!application.contract_sent_to_student_at) return { ok: false, error: 'notSentToStudent' };
    if (application.contract_student_signed_at) return { ok: false, error: 'alreadySigned' };
    if (!canTransitionCase(caseStageOf(application), 'contract_student_signed')) {
      return { ok: false, error: 'invalidTransition' };
    }

    /**
     * THE MOCK IS HONEST ABOUT THE BYTES AND DISHONEST ABOUT NOTHING.
     *
     * There is no bucket here, so the bytes are dropped rather than kept in
     * module state and called storage. What IS recorded is what the admin
     * actually handed over — the name and the type — because those are facts
     * and the columns exist for them.
     *
     * The storage path is a deterministic key, identical in shape to the one
     * the Supabase implementation writes. Recording it is what keeps the two
     * paths' `contract_student_signed_at is not null implies path is not null`
     * behaviour identical, which is the invariant the CHECK enforces. The key
     * points at nothing here, and `signedContractUrl` returns null, which is
     * what the panel tells the operator.
     */
    const now = new Date().toISOString();
    application.contract_signed_storage_path = `${application.student_id}/${application.id}/signed-contract`;
    application.contract_signed_file_name = file.fileName;
    application.contract_signed_mime_type = file.mimeType;
    application.contract_student_signed_at = now;
    application.updated_at = now;
    void actorId;
    return { ok: true };
  },

  async confirmContract(ctx, applicationId, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const application = MOCK_APPLICATIONS.find((a) => a.id === applicationId);
    if (!application) return { ok: false, error: 'notFound' };

    if (!application.contract_ycg_signed_at) return { ok: false, error: 'notSignedByYcg' };
    if (!application.contract_student_signed_at) {
      return { ok: false, error: 'notSignedByStudent' };
    }
    if (!application.contract_signed_storage_path) {
      return { ok: false, error: 'signedContractMissing' };
    }
    if (application.contract_confirmed_at) return { ok: false, error: 'alreadyConfirmed' };
    if (!canTransitionCase(caseStageOf(application), 'contract_confirmed')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const now = new Date().toISOString();
    application.contract_confirmed_at = now;
    // The CHECK refuses a confirmation with no named admin, so the mock
    // records one too.
    application.contract_confirmed_by = actorId;
    application.updated_at = now;
    return { ok: true };
  },

  async signedContractUrl(ctx, applicationId) {
    // The authorization check runs even though the answer is always null: a
    // method that returns null before checking would pass its tests today and
    // leak the moment somebody made it return a URL.
    const application = contractApplication(ctx, applicationId);
    if (!application?.contract_signed_storage_path) return null;
    // No bucket, so no object, so no URL. Saying so is the whole point.
    return null;
  },
};


/* ==========================================================================
   THE PAYMENT LEDGER
   ==========================================================================

   ADMIN ONLY, every method, before anything else happens. The Supabase path
   gets the same refusal from RLS — `payment_accounts` and `payments` have no
   partner policy at all — and the mock reproduces it so the UI is never built
   against a permission that will not exist.

   TOTALS ARE SUMMED, NEVER STORED. `summaryFor` below is the only thing that
   computes them, and both the dashboard and the case panel go through it.
   ========================================================================== */

const paymentsOf = (applicationId: string) =>
  MOCK_PAYMENTS.filter((p) => p.application_id === applicationId);

const accountOf = (applicationId: string) =>
  MOCK_PAYMENT_ACCOUNTS.find((a) => a.application_id === applicationId) ?? null;

/** The derived summary, from the account and the rows. Nothing is cached. */
function summaryFor(applicationId: string): PaymentSummary {
  const account = accountOf(applicationId);
  const rows = paymentsOf(applicationId);
  const totalPaid = sumAmounts(rows.map((p) => p.amount));
  const totalDue = account?.total_due ?? null;

  // Newest FIRST by the date the money arrived, which is what "last payment"
  // means to an admin — not the order the rows were entered.
  const lastPaymentOn = rows.length
    ? rows.map((p) => p.paid_on).sort((a, b) => b.localeCompare(a))[0]!
    : null;

  return {
    applicationId,
    status: statusFor(totalDue, totalPaid),
    currency: account?.currency ?? 'USD',
    totalDue,
    totalPaid,
    remaining: remainingFor(totalDue, totalPaid),
    paymentCount: rows.length,
    lastPaymentOn,
  };
}

function toPaymentRecord(row: PaymentRow, applicationReference: string): PaymentRecord {
  return {
    id: row.id,
    applicationId: row.application_id,
    sequence: row.sequence,
    receiptNumber: receiptNumberFor(applicationReference, row.sequence),
    amount: row.amount,
    currency: row.currency,
    method: row.method,
    paidOn: row.paid_on,
    reference: row.reference,
    note: row.note,
    totalDueAtPayment: row.total_due_at_payment,
    paidAfter: row.paid_after,
    balanceAfter: row.balance_after,
    recordedAt: row.recorded_at,
  };
}

/** What an account should be opened with, when the programme has a price. */
function suggestedFor(application: Application): { totalDue: number | null; currency: string } {
  const program = application.program_id
    ? (MOCK_PROGRAMS.find((p) => p.id === application.program_id) ?? null)
    : null;
  if (!program) return { totalDue: null, currency: 'USD' };

  /**
   * THE RESOLVED tariff, not the raw column: a program that inherits its
   * level's price has `tuition_amount` null, and reading the column would
   * offer an admin no figure for a program that plainly has one.
   *
   * Still only a SUGGESTION. `openAccount` writes what the admin confirms, and
   * `payment_accounts.total_due` is a snapshot from that moment — editing a
   * tariff later cannot move it.
   */
  const tariff = resolveTariff(
    {
      level: program.level,
      tuitionAmount: program.tuition_amount,
      tuitionCurrency: program.tuition_currency,
      companyFee: program.company_fee,
    },
    tariffsByLevel(),
  );

  // First year: the yearly tuition plus the one-off company fee, which is what
  // the contract charges and therefore what an account is opened with.
  return { totalDue: tariff.firstYearTotal, currency: tariff.tuitionCurrency };
}

const payments: PaymentRepository = {
  async list(ctx, filters) {
    if (ctx.role !== 'admin') return paginate([], filters.page, filters.pageSize);

    /* Every application is a row, including those with no account — "which
       students have not paid" is exactly the question the dashboard exists to
       answer, and a case nobody has set up a total for is the loudest form of
       that. Filtering them out would hide the work.                          */
    const rows: PaymentListRow[] = MOCK_APPLICATIONS.map((application) => {
      const student = MOCK_STUDENTS.find((s) => s.id === application.student_id);
      const program = application.program_id
        ? (MOCK_PROGRAMS.find((p) => p.id === application.program_id) ?? null)
        : null;
      const summary = summaryFor(application.id);
      return {
        applicationId: application.id,
        applicationReference: application.reference,
        studentId: application.student_id,
        studentName: student?.full_name ?? '—',
        agencyName: agencyName(student?.agency_id ?? null),
        programName: program?.name ?? null,
        status: summary.status,
        currency: summary.currency,
        totalDue: summary.totalDue,
        totalPaid: summary.totalPaid,
        remaining: summary.remaining,
        paymentCount: summary.paymentCount,
        lastPaymentOn: summary.lastPaymentOn,
      };
    })
      .filter((row) => matches(`${row.studentName} ${row.applicationReference}`, filters.search))
      .filter((row) => !filters.status || filters.status === 'all' || row.status === filters.status)
      .filter((row) => {
        if (!filters.agencyId || filters.agencyId === 'all') return true;
        const student = MOCK_STUDENTS.find((s) => s.id === row.studentId);
        return student?.agency_id === filters.agencyId;
      })
      /* Outstanding money first, then the largest balance. An admin opening
         this screen is looking for who owes, not for an alphabet.           */
      .sort((a, b) => {
        const rank = { partial: 0, unpaid: 1, notConfigured: 2, paid: 3 } as const;
        if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
        return (b.remaining ?? 0) - (a.remaining ?? 0);
      });

    return paginate(rows, filters.page, filters.pageSize);
  },

  async stats(ctx) {
    if (ctx.role !== 'admin') {
      return { accounts: 0, totalDue: 0, totalPaid: 0, remaining: 0, currency: null };
    }

    const currencies = new Set(MOCK_PAYMENT_ACCOUNTS.map((a) => a.currency));
    const totalDue = sumAmounts(MOCK_PAYMENT_ACCOUNTS.map((a) => a.total_due));
    const totalPaid = sumAmounts(
      MOCK_PAYMENT_ACCOUNTS.flatMap((a) => paymentsOf(a.application_id).map((p) => p.amount)),
    );

    return {
      accounts: MOCK_PAYMENT_ACCOUNTS.length,
      totalDue,
      totalPaid,
      remaining: Math.max(0, roundMoney(totalDue - totalPaid)),
      // Null when the accounts do not share one. The UI then shows the counts
      // and withholds the sums rather than adding euros to dollars.
      currency: currencies.size === 1 ? [...currencies][0]! : null,
    };
  },

  async forCase(ctx, applicationId) {
    if (ctx.role !== 'admin') return null;

    const application = MOCK_APPLICATIONS.find((a) => a.id === applicationId);
    if (!application) return null;

    const account = accountOf(applicationId);
    const rows = [...paymentsOf(applicationId)].sort((a, b) => b.sequence - a.sequence);

    return {
      summary: summaryFor(applicationId),
      account: account
        ? {
            applicationId,
            totalDue: account.total_due,
            currency: account.currency,
            note: account.note,
            openedAt: account.created_at,
          }
        : null,
      payments: rows.map((row) => toPaymentRecord(row, application.reference)),
      suggested: suggestedFor(application),
    };
  },

  async openAccount(ctx, applicationId, input, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const application = MOCK_APPLICATIONS.find((a) => a.id === applicationId);
    if (!application) return { ok: false, error: 'notFound' };
    // Not an upsert. Re-opening an account that exists would silently move a
    // total somebody already quoted to a student.
    if (accountOf(applicationId)) return { ok: false, error: 'accountExists' };

    const invalid = validateAccountInput(input);
    if (invalid) return { ok: false, error: invalid };

    const now = new Date().toISOString();
    MOCK_PAYMENT_ACCOUNTS.push({
      application_id: applicationId,
      total_due: roundMoney(input.totalDue),
      currency: input.currency,
      note: input.note?.trim() || null,
      opened_by: actorId,
      created_at: now,
      updated_at: now,
    });
    return { ok: true };
  },

  async updateAccount(ctx, applicationId, input, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const account = accountOf(applicationId);
    if (!account) return { ok: false, error: 'noAccount' };

    const invalid = validateAccountInput(input);
    if (invalid) return { ok: false, error: invalid };

    const totalPaid = sumAmounts(paymentsOf(applicationId).map((p) => p.amount));
    // Both refusals are `payment_accounts_before_update()`'s, restated so the
    // caller gets a named error rather than a constraint violation.
    if (roundMoney(input.totalDue) < totalPaid) {
      return { ok: false, error: 'belowPaid' };
    }
    if (totalPaid > 0 && input.currency !== account.currency) {
      return { ok: false, error: 'currencyLocked' };
    }

    account.total_due = roundMoney(input.totalDue);
    account.currency = input.currency;
    account.note = input.note?.trim() || null;
    account.updated_at = new Date().toISOString();
    void actorId;
    return { ok: true };
  },

  async record(ctx, applicationId, input, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const application = MOCK_APPLICATIONS.find((a) => a.id === applicationId);
    if (!application) return { ok: false, error: 'notFound' };

    const account = accountOf(applicationId);
    if (!account) return { ok: false, error: 'noAccount' };

    const amount = roundMoney(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: 'amountInvalid' };
    // NOTE: a payment carries no currency of its own. It is always in the
    // account's, because this product does not convert and must not appear to
    // — `payments_before_insert()` refuses a mismatch outright. Anyone adding
    // a currency field here should read that trigger first.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.paidOn)) return { ok: false, error: 'dateInvalid' };

    const totalPaid = sumAmounts(paymentsOf(applicationId).map((p) => p.amount));
    const remaining = roundMoney(account.total_due - totalPaid);
    if (amount > remaining) return { ok: false, error: 'exceedsBalance' };

    /* Sequence and the snapshot are derived HERE, from stored rows, exactly as
       `payments_before_insert()` derives them — never taken from the caller.  */
    const sequence = paymentsOf(applicationId).reduce((max, p) => Math.max(max, p.sequence), 0) + 1;
    const paidAfter = roundMoney(totalPaid + amount);
    const id = `payment-${applicationId}-${sequence}`;

    MOCK_PAYMENTS.push({
      id,
      application_id: applicationId,
      sequence,
      amount,
      currency: account.currency,
      method: input.method,
      paid_on: input.paidOn,
      reference: input.reference?.trim() || null,
      note: input.note?.trim() || null,
      total_due_at_payment: account.total_due,
      paid_after: paidAfter,
      balance_after: roundMoney(account.total_due - paidAfter),
      recorded_at: new Date().toISOString(),
      recorded_by: actorId,
    });

    /* NOTHING ELSE IS TOUCHED. No stage moves, no application column is
       written, no lifecycle function is called. That is the architectural rule
       of this slice, and it is visible as the absence of code here.          */
    return { ok: true, id };
  },

  async receipt(ctx, paymentId) {
    if (ctx.role !== 'admin') return null;

    const row = MOCK_PAYMENTS.find((p) => p.id === paymentId);
    if (!row) return null;

    const application = MOCK_APPLICATIONS.find((a) => a.id === row.application_id);
    if (!application) return null;
    const student = MOCK_STUDENTS.find((s) => s.id === application.student_id);
    const program = application.program_id
      ? (MOCK_PROGRAMS.find((p) => p.id === application.program_id) ?? null)
      : null;

    return {
      payment: toPaymentRecord(row, application.reference),
      applicationReference: application.reference,
      studentName: student?.full_name ?? '—',
      programName: program?.name ?? null,
    };
  },
};

/** The two rules an account's figures must satisfy, in one place. */
function validateAccountInput(input: PaymentAccountInput): string | null {
  if (!Number.isFinite(input.totalDue) || roundMoney(input.totalDue) <= 0) {
    return 'amountInvalid';
  }
  if (!CURRENCY_PATTERN.test(input.currency)) return 'currencyInvalid';
  return null;
}

/**
 * PERSONAL, AND SCOPED BY PERSON.
 *
 * Every other mock repository scopes by role and agency. This one cannot:
 * two admins share both and still have different notifications. It scopes by
 * `ctx.userId`, which is exactly what `recipient_id = auth.uid()` does in the
 * policy — and a context with no user id reads nothing at all, because the
 * safe reading of "I don't know who you are" is not "here is everything".
 */
const notifications: NotificationRepository = {
  async list(ctx, limit) {
    if (!ctx.userId) return [];
    return MOCK_NOTIFICATIONS.filter((n) => recipientOf(n.id) === ctx.userId)
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map((n) => ({ ...n, payload: { ...n.payload } }));
  },

  async unreadCount(ctx) {
    if (!ctx.userId) return 0;
    return MOCK_NOTIFICATIONS.filter(
      (n) => recipientOf(n.id) === ctx.userId && n.readAt === null,
    ).length;
  },

  async markRead(ctx, id) {
    if (!ctx.userId) return { ok: false, error: 'forbidden' };

    const notification = MOCK_NOTIFICATIONS.find((n) => n.id === id);
    /**
     * SOMEBODY ELSE'S NOTIFICATION IS NOT AN ERROR — it is a row this caller
     * cannot see, and saying "forbidden" would confirm it exists. In Postgres
     * the update simply matches no row; here it simply changes nothing. Both
     * report success, and both are silent about what they did not touch.
     */
    if (!notification || recipientOf(notification.id) !== ctx.userId) return { ok: true };

    notification.readAt ??= new Date().toISOString();
    return { ok: true };
  },

  async markAllRead(ctx) {
    if (!ctx.userId) return { ok: false, error: 'forbidden' };

    const now = new Date().toISOString();
    for (const notification of MOCK_NOTIFICATIONS) {
      if (recipientOf(notification.id) !== ctx.userId) continue;
      notification.readAt ??= now;
    }
    return { ok: true };
  },
};

export const mockRepositories: Repositories = {
  students,
  applications,
  documents,
  partners,
  letters,
  contracts,
  payments,
  programs,
  notifications,
};

/**
 * THE ONE INTAKE, WITH TWO OWNERS.
 *
 * Extracted so the public path and the agency path cannot drift. Everything
 * that decides whether a submission is ACCEPTABLE — the published program, the
 * requirement list, the passport pattern — is here and runs identically for
 * both. Everything that decides who it BELONGS to arrives in `owner`, which
 * the caller computes from its own authority and never from `input`.
 *
 * Mirrors `submit_application()` and `submit_partner_application()`, which are
 * two SQL functions differing in exactly the same three literals.
 */
async function createSubmission(
  input: ApplicationSubmission,
  owner: { source: StudentSource; agencyId: string | null; actorId: string | null },
): Promise<SubmissionResult> {
  const program = MOCK_PROGRAMS.find((p) => p.id === input.programId);
  // Only a PUBLISHED program can be applied to. The form lists active ones,
  // but the form is not the control — a stale tab holding a withdrawn
  // program must not create an application against it.
  if (!program || !program.is_active) return { ok: false, error: 'programUnavailable' };

  // The requirement list is the domain's, not the form's. Re-checked here so
  // a submission that skipped the wizard cannot arrive short. The passport
  // DOCUMENT is part of this list.
  const missing = missingMandatory(input.educationBackground, input.documents);
  if (missing.length > 0) return { ok: false, error: 'documentsMissing', missing };

  /**
   * The passport NUMBER, which is a separate fact from the passport DOCUMENT
   * above. A submission needs both, and passing one does not excuse the
   * other.
   *
   * Re-checked here rather than trusted from the caller, because
   * `submit_application()` re-checks it in SQL and these two implementations
   * have to refuse the same submissions. A mock that accepted a number the
   * database would reject is a mock that lets a bug through every test.
   */
  const passportNumber = normalisePassportNumber(input.passportNumber ?? '');
  if (!PASSPORT_NUMBER_PATTERN.test(passportNumber)) {
    return { ok: false, error: 'passportInvalid' };
  }

  const now = new Date().toISOString();
  const seq = MOCK_APPLICATIONS.length + 1;
  const studentId = `student-${Date.now()}-${seq}`;
  const applicationId = `application-${Date.now()}-${seq}`;
  // Server-assigned, mirroring the database default. Never client-supplied.
  const reference = `YCG-2026-${String(900000 + seq).padStart(6, '0')}`;

  /**
   * EVERYTHING IS BUILT BEFORE ANYTHING IS PUSHED.
   *
   * The fixtures are plain arrays with no transaction, so the only way to
   * avoid a half-written submission is to do all the work that can fail
   * first. By this line nothing can.
   */
  const student: Student = {
    id: studentId,
    profile_id: null,
    full_name: input.fullName.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    nationality: input.nationality.toUpperCase(),
    city: input.city.trim(),
    date_of_birth: input.dateOfBirth,
    // Assigned, never accepted. A direct applicant belongs to no agency,
    // which is what keeps them out of every partner's scope in
    // `scopedStudents`; an agency student belongs to exactly the agency the
    // caller was authenticated as.
    source: owner.source,
    agency_id: owner.agencyId,
    status: 'lead',
    created_at: now,
    updated_at: now,
  };

  const application: Application = {
    id: applicationId,
    reference,
    student_id: studentId,
    program_id: program.id,
    /**
     * The STAGE IS THE REPOSITORY'S TO SET. The client never proposes one.
     *
     * `documents_pending`, not `lead`: a lead is somebody who has not
     * applied. This application arrived with its documents attached and they
     * are waiting to be read, which is precisely what this stage means. It
     * also puts the case one legal step from `under_review`, which is what
     * `startAdmissionReview` needs to reach `admitted`.
     */
    stage: 'documents_pending',
    education_background: input.educationBackground,
    submitted_at: now,
    decided_at: null,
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
    // …and no returned document, because there is no contract yet.
    contract_signed_storage_path: null,
    contract_signed_file_name: null,
    contract_signed_mime_type: null,
    created_at: now,
    updated_at: now,
  };

  const documents: StoredDocument[] = input.documents.map((file: ApplicationSubmission['documents'][number], index: number) => {
    const id = `document-${Date.now()}-${seq}-${index}`;
    return {
      id,
      student_id: studentId,
      application_id: applicationId,
      kind: file.kind,
      // Every upload arrives unreviewed. This is what puts the case into the
      // admin's document-review queue rather than straight to a decision.
      status: 'pending',
      // Deterministic key. In mock mode no object sits behind it and
      // `signedUrl` returns null, exactly as for the seeded fixtures — the
      // bytes are not retained, and nothing pretends they were.
      storage_path: `${studentId}/${id}/${file.kind}`,
      file_name: file.fileName,
      size_bytes: file.sizeBytes,
      mime_type: file.mimeType,
      uploaded_by: owner.actorId,
      reviewed_by: null,
      reviewed_at: null,
      rejection_reason: null,
      created_at: now,
      updated_at: now,
    };
  });

  MOCK_STUDENTS.push(student);
  // Mirrors the separate `student_identity` table. The NORMALISED value is
  // stored, exactly as the RPC stores `v_passport` rather than the raw input.
  MOCK_PASSPORTS.set(studentId, passportNumber);
  MOCK_APPLICATIONS.push(application);
  MOCK_DOCUMENTS.push(...documents);
  // Mirrors the database trigger: the opening timeline row, so the case has
  // a history from its first moment. No actor — the student is anonymous.
  MOCK_EVENTS.push({
    id: `${applicationId}-submitted-${Date.now()}`,
    application_id: applicationId,
    stage: 'documents_pending',
    note: null,
    // Null for the public path, where the student is anonymous.
    actor_id: owner.actorId,
    created_at: now,
  });

  /**
   * Stands in for `applications_notify_submitted`, which fires on the INSERT
   * and therefore covers both intake paths at once — the anonymous applicant
   * and the agency filing from its dashboard. Called after the rows exist, so
   * the notification describes something that is actually there.
   */
  onApplicationSubmitted(applicationId);

  return { ok: true, studentId, applicationId, reference };
}
