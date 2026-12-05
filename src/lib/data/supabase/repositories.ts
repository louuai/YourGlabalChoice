import 'server-only';

import { createClient } from '@/lib/supabase/server';
import { canTransition } from '@/features/applications/transitions';
import {
  canTransitionCase,
  resolveCaseStage,
  type CaseStage,
} from '@/features/cases/lifecycle';
import { buildDossier, resolveEducationBackground } from '@/features/cases/requirements';
import { ACADEMIC_LEVELS, resolveTariff, type LevelTariff } from '@/features/programs/levels';
import { SEARCH_MIN_LENGTH } from '@/features/students/filters';
import type { DossierState } from '@/features/cases/requirements';
import {
  INTAKE_MAX_BYTES,
  INTAKE_MIME_TYPES,
  missingMandatory,
  normalisePassportNumber,
  PASSPORT_NUMBER_PATTERN,
  PASSPORT_SEARCH_MIN_LENGTH,
} from '@/features/applications/intake';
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

/** Widened once, so the `includes` check does not fight the literal type. */
const CONTRACT_MIME_TYPES: readonly string[] = CONTRACT_MIME_LIST;

/** Widened once, so the `includes` check does not fight the literal type. */
const SIGNED_LETTER_MIME_TYPES: readonly string[] = SIGNED_MIME_LIST;
import type {
  AdmissionLetterRepository,
  ContractRepository,
  PaymentAccountInput,
  PaymentListRow,
  PaymentRecord,
  PaymentRepository,
  AgencyUser,
  ApplicationDetail,
  ApplicationRepository,
  ApplicationSubmission,
  SubmissionResult,
  DocumentDetail,
  DocumentRepository,
  DocumentStatusSummary,
  LetterDetail,
  LetterListRow,
  Page,
  PartnerRepository,
  ProgramRepository,
  ProgramSummary,
  ProgramInput,
  Repositories,
  PublicVerification,
  SignedDocumentUrl,
  StudentDetail,
  RepositoryContext,
  StudentListRow,
  StudentRepository,
  StudentSearchHit,
  NotificationRepository,
  AppNotification,
} from '../types';
import type {
  Agency,
  ApplicationStage,
  PaymentRow,
  DocumentStatus,
  EducationBackground,
  LetterStatus,
  StoredDocument,
  UserRole,
  AcademicLevel,
  NotificationType,
} from '@/types';
import { applicationStagesAll } from '@/types';

/**
 * SUPABASE REPOSITORIES
 * =====================
 *
 * The production implementation of the same contracts the mocks implement.
 * Swapping between them is a change of source, not of shape — every screen in
 * the application is written against the contract and none of them know which
 * implementation answered.
 *
 * WHERE AUTHORIZATION ACTUALLY HAPPENS
 *
 * Not here. Every query below runs through a cookie-bound client carrying the
 * caller's JWT, so PostgreSQL evaluates the RLS policies for `auth.uid()` on
 * each statement. A partner asking for another agency's student does not get
 * a "forbidden" from this file — they get zero rows from the database, which
 * is the same answer a nonexistent id produces.
 *
 * That is deliberate and it is why `ctx` is used sparingly here. The mock
 * repositories must filter by `ctx` because there is no database to do it;
 * these must NOT re-implement the same filtering, because a hand-written
 * `.eq('agency_id', ctx.agencyId)` that drifts from the policy would create
 * two competing definitions of who can see what — and the one in application
 * code is the one an attacker can reach around by calling PostgREST directly.
 *
 * `ctx` is still used for two legitimate purposes:
 *   · shaping optional filters the UI asked for (an admin filtering BY agency)
 *   · refusing role-gated mutations early, so the UI gets a typed error rather
 *     than an opaque RLS failure. The database refuses them too.
 *
 * NO SERVICE-ROLE KEY. This module uses the request-scoped client only. A
 * service-role client would bypass every policy above and turn this file into
 * the security boundary, which is exactly what the architecture avoids.
 */

/** Rows the list screens select. `passport_number` is never among them. */
const STUDENT_LIST_COLUMNS =
  'id, profile_id, full_name, email, phone, nationality, city, date_of_birth, source, agency_id, status, created_at, updated_at';

/**
 * The detail read. IDENTICAL to the list columns — `passport_number` is NOT
 * among them any more.
 *
 * The column is revoked at column level from `authenticated`, so naming it in
 * a select raises 42501 and takes the page down rather than returning null.
 * An admin who needs it calls `student_passport_number()`, which checks
 * `is_admin()` inside the database.
 */
const STUDENT_FULL_COLUMNS = STUDENT_LIST_COLUMNS;

const DOCUMENT_COLUMNS =
  'id, student_id, application_id, kind, status, storage_path, file_name, size_bytes, mime_type, uploaded_by, reviewed_by, reviewed_at, rejection_reason, created_at, updated_at';

/**
 * Every column on `admission_letters`, including the signature workflow.
 *
 * THE BUG THIS FIXES
 *
 * This list was written before the case-workflow migration added the nine
 * signature and confirmation columns, and it never caught up. So every letter
 * read came back with `ycg_signed_at` undefined — no matter what the database
 * held.
 *
 * The consequences were silent and total: the case page decided nothing had
 * been signed, kept offering "mark as signed by YCG" for a letter already
 * signed, and `LetterPreview` withheld the seal because its gate is exactly
 * `ycg_signed_at`. The write had worked all along; the read never saw it. The
 * only clue was the action refusing with "this signature is already recorded".
 *
 * `signed_storage_path` IS selected, following the same rule `DOCUMENT_COLUMNS`
 * follows for `storage_path`: repositories fetch the key because server-side
 * code needs it, and the VIEW MODELS drop it. `CaseLetterView` has no such
 * field, so it cannot reach a client component.
 */
/*
 * Written as ONE string literal, not a joined array: the Supabase client reads
 * the literal type to infer the row shape, and a computed string collapses it
 * to `any` — which turns the destructuring below into a compile error.
 */
const LETTER_COLUMNS =
  'id, reference, student_id, application_id, program_id, academic_year, status, issued_at, revoked_at, pdf_path, ycg_signed_at, ycg_signed_by, sent_to_student_at, student_signed_at, signed_storage_path, signed_file_name, signed_mime_type, admission_confirmed_at, admission_confirmed_by, created_at, updated_at';

/**
 * The signature/confirmation columns the case lifecycle reads.
 *
 * `signed_storage_path` is deliberately absent: nothing that derives a stage
 * needs the object key, and a column that is never selected is a column that
 * cannot be leaked into a projection by a later edit.
 */
const LETTER_WORKFLOW_COLUMNS =
  'status, issued_at, ycg_signed_at, sent_to_student_at, student_signed_at, admission_confirmed_at';

type LetterWorkflowRow = {
  status: LetterStatus;
  issued_at: string | null;
  ycg_signed_at: string | null;
  sent_to_student_at: string | null;
  student_signed_at: string | null;
  admission_confirmed_at: string | null;
};

/** The two private buckets declared in the storage migration. */
const DOCUMENTS_BUCKET = 'student-documents';
const LETTERS_BUCKET = 'admission-letters';
/** Private. Its policies mirror the letters bucket; see 20261901000000. */
const CONTRACTS_BUCKET = 'student-contracts';

/**
 * Sixty seconds on every signed URL. Long enough to open, short enough that a
 * URL copied out of devtools and pasted into a chat is dead before it arrives.
 */
const SIGNED_URL_TTL = 60;

/**
 * Agency columns `authenticated` is actually allowed to read.
 *
 * `commission_rate` is revoked at COLUMN level in 20260101000300_rls.sql —
 * agency-confidential, and withheld even from the partner who owns the row.
 * Admins read it through `agency_commission_rate()`.
 *
 * This constant exists because a wildcard select asks PostgreSQL
 * for that column, and a column-level privilege failure is not a silent empty
 * result — it is error 42501, which takes down the whole page. Every read of
 * this table names its columns.
 */
const AGENCY_COLUMNS =
  'id, name, legal_name, country, contact_email, contact_phone, status, contract_signed_at, created_at, updated_at';

const PAGE_DEFAULTS = { page: 1, pageSize: 10 };

function range(page = PAGE_DEFAULTS.page, pageSize = PAGE_DEFAULTS.pageSize) {
  const current = Math.max(1, page);
  const from = (current - 1) * pageSize;
  return { from, to: from + pageSize - 1, current, pageSize };
}

function toPage<T>(items: T[], total: number, current: number, pageSize: number): Page<T> {
  return {
    items,
    total,
    page: current,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/** PostgREST escaping for `or(...)` filters — commas and parens break the grammar. */
const sanitiseSearch = (value: string) =>
  value.trim().slice(0, 100).replace(/[,()*]/g, ' ');

/** The narrow row the header search selects. Five columns, and two joins. */
type StudentSearchRow = {
  id: string;
  full_name: string;
  email: string;
  status: ApplicationStage;
  agency_id: string | null;
};

/**
 * Student ids whose name matches a search term.
 *
 * WHY THIS EXISTS
 *
 * Three list screens invite a search "by student or <something>", and all
 * three live on tables that only hold `student_id`. PostgREST cannot express a
 * disjunction spanning the parent table and an embedded resource — the dotted
 * form inside `or()` is a parse error, not a filter — so the names are
 * resolved to ids first and folded into the same `or()`.
 *
 * It runs through the same cookie-bound client as everything else, so RLS
 * scopes it: a partner searching a name resolves only students they may
 * already see, and a student outside their agency simply yields no id.
 *
 * The limit is a bound on the URL length of the `in.(...)` clause that follows,
 * not a pagination concern — the outer query paginates the results.
 */
async function studentIdsNamed(term: string): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('students')
    .select('id')
    .ilike('full_name', `%${term}%`)
    .limit(200);
  return ((data ?? []) as { id: string }[]).map((row) => row.id);
}

/** Builds an `or()` clause matching `column` OR any of the student ids. */
async function searchClause(column: string, term: string): Promise<string> {
  const ids = await studentIdsNamed(term);
  const clauses = [`${column}.ilike.%${term}%`];
  if (ids.length > 0) clauses.push(`student_id.in.(${ids.join(',')})`);
  return clauses.join(',');
}

/**
 * Student ids reachable by an IDENTIFIER rather than a name.
 *
 * Two identifiers, resolved separately because they live on different tables
 * and answer to different policies:
 *
 *  · APPLICATION REFERENCE (`YCG-2026-000004`) — the one printed on the letter
 *    and quoted in every email, so it is the one staff actually know. Scoped
 *    by the same RLS that scopes the applications list.
 *
 *  · PASSPORT NUMBER — `student_identity` has admin-only policies for every
 *    verb, so a partner running this query gets zero rows from the database.
 *    That is the control. The `role` test below is a round-trip saved, NOT a
 *    permission check: remove it and a partner still finds nothing.
 *
 * The number is stored normalised (upper case, no spaces or hyphens) and
 * people type it as printed, so the term is normalised the same way before
 * being matched.
 */
async function studentIdsByIdentifier(
  ctx: RepositoryContext,
  term: string,
  raw: string,
): Promise<string[]> {
  const supabase = await createClient();
  const ids = new Set<string>();

  const { data: byReference } = await supabase
    .from('applications')
    .select('student_id')
    .ilike('reference', `%${term}%`)
    .limit(200);
  for (const row of (byReference ?? []) as { student_id: string }[]) ids.add(row.student_id);

  if (ctx.role === 'admin') {
    const passport = normalisePassportNumber(raw);
    if (passport.length >= PASSPORT_SEARCH_MIN_LENGTH) {
      const { data: byPassport } = await supabase
        .from('student_identity')
        .select('student_id')
        .ilike('passport_number', `%${passport}%`)
        .limit(200);
      for (const row of (byPassport ?? []) as { student_id: string }[]) ids.add(row.student_id);
    }
  }

  return [...ids];
}


/* -------------------------------------------------------------------------- */
/*  Students                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Why a delete failed, as something the operator can act on.
 *
 * EVERY failure used to collapse to `forbidden` — "you do not have the
 * necessary rights". That was actively misleading: the append-only trigger on
 * `application_events` raises `insufficient_privilege` (42501) from inside a
 * cascade, so an admin with every right was told they had none, and the real
 * cause was invisible without reading server logs.
 *
 * 42501 genuinely is a permission error, so it cannot be distinguished from a
 * policy refusal by code alone — but the message can be, and a blocked
 * append-only table names itself in it.
 */
function deleteFailureReason(error: { code?: string; message?: string }): string {
  const message = error.message ?? '';
  if (message.includes('append-only')) return 'timelineProtected';
  // 23503: a foreign key still points at this row.
  if (error.code === '23503') return 'stillReferenced';
  if (error.code === '42501') return 'forbidden';
  return 'unknown';
}

const students: StudentRepository = {
  async list(ctx, filters) {
    const supabase = await createClient();
    const { from, to, current, pageSize } = range(filters.page, filters.pageSize);

    let query = supabase
      .from('students')
      // The join is what supplies `agency_name` and the application reference
      // without an extra round trip per row.
      .select(`${STUDENT_LIST_COLUMNS}, agencies(name), applications(id, reference)`, {
        count: 'exact',
      })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (filters.search) {
      const term = sanitiseSearch(filters.search);
      if (term) {
        // Name and email match on this table. Reference and passport number do
        // not live here, so they are resolved to ids first and folded into the
        // same `or()` — PostgREST cannot express a disjunction that spans an
        // embedded resource, and the dotted form inside `or()` is a parse
        // error rather than a filter.
        const clauses = [`full_name.ilike.%${term}%`, `email.ilike.%${term}%`];
        const ids = await studentIdsByIdentifier(ctx, term, filters.search);
        if (ids.length > 0) clauses.push(`id.in.(${ids.join(',')})`);
        query = query.or(clauses.join(','));
      }
    }
    if (filters.stage && filters.stage !== 'all') query = query.eq('status', filters.stage);
    if (filters.source && filters.source !== 'all') query = query.eq('source', filters.source);
    // An admin may filter by agency. A partner passing another agency's id
    // still gets nothing, because RLS has already narrowed the set.
    if (filters.agencyId && filters.agencyId !== 'all') {
      query = query.eq('agency_id', filters.agencyId);
    }

    const { data, error, count } = await query;
    if (error) throw error;

    const rows: StudentListRow[] = (data ?? []).map((row) => {
      const { agencies, applications, ...student } = row as typeof row & {
        agencies: { name: string } | null;
        applications: { id: string; reference: string }[] | null;
      };
      const application = applications?.[0] ?? null;
      return {
        ...student,
        agency_name: agencies?.name ?? null,
        application_id: application?.id ?? null,
        application_reference: application?.reference ?? null,
      } as StudentListRow;
    });

    return toPage(rows, count ?? rows.length, current, pageSize);
  },

  /**
   * LIVE SEARCH — the header box.
   *
   * ONE NARROW QUERY, plus at most one identifier lookup. `list` would work
   * and is the wrong tool: it fetches the agency join, the application join
   * and an exact count, paginates, and returns a row far heavier than a
   * dropdown line. This selects five columns and stops at `limit`.
   *
   * AUTHORISATION IS RLS'S, EXACTLY AS EVERYWHERE ELSE. The query runs on the
   * cookie-bound client, so a partner searching reaches only their own
   * agency's students; `studentIdsByIdentifier` refuses to even ask
   * `student_identity` for a non-admin, and would get nothing if it did.
   */
  async search(ctx, term, limit) {
    const needle = sanitiseSearch(term);
    if (needle.length < SEARCH_MIN_LENGTH) return [];

    const supabase = await createClient();

    const identifierIds = await studentIdsByIdentifier(ctx, needle, term);
    const clauses = [`full_name.ilike.%${needle}%`, `email.ilike.%${needle}%`];
    if (identifierIds.length > 0) clauses.push(`id.in.(${identifierIds.join(',')})`);

    const { data, error } = await supabase
      .from('students')
      .select('id, full_name, email, status, agency_id, agencies(name), applications(id, reference)')
      .or(clauses.join(','))
      .order('updated_at', { ascending: false })
      .limit(limit);
    if (error) throw error;

    const lowered = needle.toLowerCase();
    const passportIds = new Set(identifierIds);

    return ((data ?? []) as (StudentSearchRow & {
      agencies: { name: string } | null;
      applications: { id: string; reference: string }[] | null;
    })[]).map((row) => {
      const application = row.applications?.[0] ?? null;
      const reference = application?.reference ?? null;

      /**
       * WHY it matched, never WHAT matched. An admin searching a passport
       * number gets "matched: passport" beside the name — enough to know they
       * found the right person, and the number stays where it lives.
       */
      const matchedOn: StudentSearchHit['matchedOn'] = row.full_name.toLowerCase().includes(lowered)
        ? 'name'
        : row.email.toLowerCase().includes(lowered)
          ? 'email'
          : reference?.toLowerCase().includes(lowered)
            ? 'reference'
            : passportIds.has(row.id)
              ? 'passport'
              : 'name';

      return {
        id: row.id,
        fullName: row.full_name,
        stage: row.status,
        applicationId: application?.id ?? null,
        applicationReference: reference,
        // Admin only, both. A partner needs neither in a type-ahead.
        email: ctx.role === 'admin' ? row.email : null,
        agencyName: ctx.role === 'admin' ? (row.agencies?.name ?? null) : null,
        matchedOn,
      };
    });
  },

  async getById(_ctx, id): Promise<StudentDetail | null> {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('students')
      .select(`${STUDENT_FULL_COLUMNS}, agencies(${AGENCY_COLUMNS})`)
      .eq('id', id)
      .maybeSingle();

    // `maybeSingle` returns null rather than throwing when RLS hides the row,
    // so an unauthorised id and a nonexistent id are indistinguishable.
    if (error) throw error;
    if (!data) return null;

    const { agencies, ...student } = data as typeof data & { agencies: unknown };
    return {
      student: student as StudentDetail['student'],
      agency: (agencies as StudentDetail['agency']) ?? null,
    };
  },

  async recent(ctx, limit) {
    const { items } = await students.list(ctx, { page: 1, pageSize: limit });
    return items;
  },

  async count(_ctx) {
    const supabase = await createClient();
    const { count, error } = await supabase
      .from('students')
      .select('id', { count: 'exact', head: true });
    if (error) throw error;
    return count ?? 0;
  },

  async passportNumber(ctx, id) {
    if (ctx.role !== 'admin') return null;

    // The column cannot be selected; the accessor re-checks `is_admin()` in
    // the database, so this is not the security boundary.
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('student_passport_number', {
      p_student_id: id,
    });
    if (error) return null;
    return (data as string | null) ?? null;
  },

  /**
   * Erases a student and everything attached. NOT YET EXERCISED against a live
   * project.
   *
   * Storage objects are removed BEFORE the rows, because the rows are what
   * tell us which objects exist. Delete the rows first and the paths are gone
   * — the files would stay in the bucket forever with nothing pointing at
   * them, which is the failure mode that turns "deleted" into "invisible".
   */
  async delete(ctx, id) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();

    // RLS decides visibility; a row the caller cannot see reads as absent.
    const { data: student } = await supabase
      .from('students')
      .select('id')
      .eq('id', id)
      .maybeSingle();
    if (!student) return { ok: false, error: 'notFound' };

    /* ---- 1. the objects ---------------------------------------------- */
    const [{ data: documents }, { data: letters }, { data: applications }] = await Promise.all([
      supabase.from('documents').select('storage_path').eq('student_id', id),
      supabase.from('admission_letters').select('id, signed_storage_path').eq('student_id', id),
      // The returned signed CONTRACT lives on the application and in its own
      // bucket. Without this the objects would survive the student and sit in
      // `student-contracts` with nothing pointing at them — the same failure
      // this method exists to prevent for documents and letters.
      supabase.from('applications').select('contract_signed_storage_path').eq('student_id', id),
    ]);

    const documentPaths = ((documents ?? []) as { storage_path: string }[])
      .map((row) => row.storage_path)
      .filter(Boolean);
    if (documentPaths.length > 0) {
      await supabase.storage.from(DOCUMENTS_BUCKET).remove(documentPaths);
    }

    const letterPaths = ((letters ?? []) as { signed_storage_path: string | null }[])
      .map((row) => row.signed_storage_path)
      .filter((path): path is string => Boolean(path));
    if (letterPaths.length > 0) {
      await supabase.storage.from(LETTERS_BUCKET).remove(letterPaths);
    }

    const contractPaths = ((applications ?? []) as { contract_signed_storage_path: string | null }[])
      .map((row) => row.contract_signed_storage_path)
      .filter((path): path is string => Boolean(path));
    if (contractPaths.length > 0) {
      await supabase.storage.from(CONTRACTS_BUCKET).remove(contractPaths);
    }

    /* ---- 2. the rows the schema will not cascade ---------------------- */
    // `admission_letters.student_id` is `on delete restrict`: an issued letter
    // may exist in the world, so the schema refuses to drop one as a side
    // effect. Removing them explicitly is the caller saying they mean it.
    const { error: letterError } = await supabase
      .from('admission_letters')
      .delete()
      .eq('student_id', id);
    if (letterError) {
      console.error('[students/delete] letters', letterError.code, letterError.message);
      return { ok: false, error: deleteFailureReason(letterError) };
    }

    /* ---- 3. the student, and everything that cascades ----------------- */
    // applications, documents and application_events all cascade from here.
    const { error } = await supabase.from('students').delete().eq('id', id);
    if (error) {
      console.error('[students/delete] student', error.code, error.message);
      return { ok: false, error: deleteFailureReason(error) };
    }

    return { ok: true };
  },
};

/* -------------------------------------------------------------------------- */
/*  Applications                                                              */
/* -------------------------------------------------------------------------- */

const APPLICATION_SELECT =
  'id, reference, student_id, program_id, stage, submitted_at, decided_at, created_at, updated_at, students!inner(full_name, source, agency_id, agencies(name))';

type ApplicationJoin = {
  students: {
    full_name: string;
    source: 'direct' | 'agency';
    agency_id: string | null;
    agencies: { name: string } | null;
  };
};

const applications: ApplicationRepository = {
  async list(ctx, filters) {
    const supabase = await createClient();
    const { from, to, current, pageSize } = range(filters.page, filters.pageSize);

    let query = supabase
      .from('applications')
      .select(APPLICATION_SELECT, { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (filters.search) {
      const term = sanitiseSearch(filters.search);
      // Reference OR student name — the placeholder promises both.
      if (term) query = query.or(await searchClause('reference', term));
    }
    if (filters.stage && filters.stage !== 'all') query = query.eq('stage', filters.stage);
    if (filters.source && filters.source !== 'all') {
      query = query.eq('students.source', filters.source);
    }
    if (filters.agencyId && filters.agencyId !== 'all') {
      query = query.eq('students.agency_id', filters.agencyId);
    }

    const { data, error, count } = await query;
    if (error) throw error;

    const rows = (data ?? []).map((row) => {
      const { students: s, ...application } = row as typeof row & ApplicationJoin;
      return {
        ...application,
        student_name: s.full_name,
        student_source: s.source,
        agency_name: s.agencies?.name ?? null,
      };
    });

    return toPage(rows as never[], count ?? rows.length, current, pageSize);
  },

  async getById(_ctx, id): Promise<ApplicationDetail | null> {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from('applications')
      .select(`*, students(*, agencies(${AGENCY_COLUMNS}))`)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;

    const { students: student, ...application } = data as typeof data & {
      students: { agencies: unknown } & Record<string, unknown>;
    };
    const { agencies, ...studentRow } = student;

    const { data: events, error: eventsError } = await supabase
      .from('application_events')
      .select('*')
      .eq('application_id', id)
      .order('created_at', { ascending: false });
    if (eventsError) throw eventsError;

    return {
      application: application as ApplicationDetail['application'],
      student: studentRow as ApplicationDetail['student'],
      agency: (agencies as ApplicationDetail['agency']) ?? null,
      timeline: (events ?? []) as ApplicationDetail['timeline'],
    };
  },

  async listByStudent(_ctx, studentId) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('applications')
      .select('*')
      .eq('student_id', studentId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as never[];
  },

  async recent(ctx, limit) {
    const { items } = await applications.list(ctx, { page: 1, pageSize: limit });
    return items;
  },

  async recentEvents(_ctx, limit) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('application_events')
      .select('*, applications!inner(reference, student_id, students!inner(full_name))')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;

    return (data ?? []).map((row) => {
      const { applications: a, ...event } = row as typeof row & {
        applications: { reference: string; student_id: string; students: { full_name: string } };
      };
      return {
        ...event,
        student_id: a.student_id,
        student_name: a.students.full_name,
        application_reference: a.reference,
      };
    }) as never[];
  },

  async countByStage(_ctx) {
    const supabase = await createClient();
    // One row per application, stage only — cheap, and avoids nine count
    // queries. At a scale where this stops being cheap it becomes a view.
    const { data, error } = await supabase.from('applications').select('stage');
    if (error) throw error;

    const counts = {
      lead: 0,
      documents_pending: 0,
      under_review: 0,
      admitted: 0,
      letter_issued: 0,
      visa_processing: 0,
      arrived: 0,
      rejected: 0,
      withdrawn: 0,
    } satisfies Record<ApplicationStage, number>;

    for (const row of data ?? []) {
      const stage = (row as { stage: ApplicationStage }).stage;
      counts[stage] += 1;
    }
    return counts;
  },

  async count(_ctx) {
    const supabase = await createClient();
    const { count, error } = await supabase
      .from('applications')
      .select('id', { count: 'exact', head: true });
    if (error) throw error;
    return count ?? 0;
  },

  async advanceStage(ctx, id, stage, actorId) {
    // Refused early so the UI gets a typed error. The database refuses it too:
    // partners have no UPDATE policy on applications.
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    const { data: current, error: readError } = await supabase
      .from('applications')
      .select('stage')
      .eq('id', id)
      .maybeSingle();
    if (readError) return { ok: false, error: 'unknown' };
    if (!current) return { ok: false, error: 'notFound' };

    // The transition map is authoritative and is re-checked here rather than
    // trusted from the UI.
    if (!canTransition((current as { stage: ApplicationStage }).stage, stage)) {
      return { ok: false, error: 'invalidTransition' };
    }

    const { error } = await supabase.from('applications').update({ stage }).eq('id', id);
    if (error) return { ok: false, error: 'forbidden' };

    // The database trigger writes the timeline row on stage change, so history
    // cannot be skipped by a code path that forgets. `actorId` is recorded by
    // that trigger from auth.uid().
    void actorId;
    return { ok: true };
  },

  /**
   * The admission decision.
   *
   * Reads the whole case back from the database before deciding anything —
   * application, documents and letter — and re-derives the lifecycle stage and
   * the dossier from those rows. Nothing about the case is accepted from the
   * caller beyond which application and which decision.
   *
   * NOT YET EXERCISED. Mock mode is what runs today; this exists so the
   * contract has one implementation per source and `tsc` refuses a mock-only
   * feature. It has not been run against a live Supabase project and this
   * slice makes no claim that it has.
   */
  async decideAdmission(ctx, id, decision, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    const { data: application, error: readError } = await supabase
      .from('applications')
      .select(
        'id, student_id, stage, education_background, submitted_at, case_stage_override, travel_started_at, departed_at, payment_received_at, contract_generated_at, contract_ycg_signed_at, contract_sent_to_student_at, contract_student_signed_at, contract_confirmed_at',
      )
      .eq('id', id)
      .maybeSingle();
    if (readError) return { ok: false, error: 'unknown' };
    if (!application) return { ok: false, error: 'notFound' };

    const row = application as {
      student_id: string;
      stage: ApplicationStage;
      education_background: EducationBackground | null;
      submitted_at: string | null;
      case_stage_override: CaseStage | null;
      travel_started_at: string | null;
      departed_at: string | null;
      payment_received_at: string | null;
      contract_generated_at: string | null;
      contract_ycg_signed_at: string | null;
      contract_sent_to_student_at: string | null;
      contract_student_signed_at: string | null;
      contract_confirmed_at: string | null;
    };

    const [{ data: documentRows }, { data: letterRows }] = await Promise.all([
      supabase.from('documents').select(DOCUMENT_COLUMNS).eq('student_id', row.student_id),
      supabase
        .from('admission_letters')
        .select(LETTER_WORKFLOW_COLUMNS)
        .eq('application_id', id)
        .limit(1),
    ]);

    const documents = (documentRows ?? []) as StoredDocument[];
    const letter = (letterRows ?? [])[0] as LetterWorkflowRow | undefined;

    const dossier = buildDossier(
      documents,
      resolveEducationBackground(row.education_background, documents),
    );

    const caseStage = resolveCaseStage(
      {
        applicationStage: row.stage,
        applicationSubmittedAt: row.submitted_at,
        documentStatuses: documents.map((d) => d.status),
        missingRequiredCount: dossier.missingRequired,
        letterStatus: letter?.status ?? null,
        ycgSignedAt: letter?.ycg_signed_at ?? null,
        sentToStudentAt: letter?.sent_to_student_at ?? null,
        studentSignedAt: letter?.student_signed_at ?? null,
        admissionConfirmedAt: letter?.admission_confirmed_at ?? null,
        contractGeneratedAt: row.contract_generated_at,
        contractYcgSignedAt: row.contract_ycg_signed_at,
        contractSentToStudentAt: row.contract_sent_to_student_at,
        contractStudentSignedAt: row.contract_student_signed_at,
        contractConfirmedAt: row.contract_confirmed_at,
        travelStartedAt: row.travel_started_at,
        departedAt: row.departed_at,
      },
      row.case_stage_override === 'admission_review' ||
        row.case_stage_override === 'additional_information_required'
        ? row.case_stage_override
        : null,
    );

    if (caseStage !== 'admission_review') return { ok: false, error: 'notInAdmissionReview' };

    const target: CaseStage =
      decision.type === 'admit'
        ? 'admitted'
        : decision.type === 'reject'
          ? 'rejected'
          : 'additional_information_required';

    // The gate. A disabled button is not a control; this is.
    if (decision.type === 'admit' && !dossier.complete) {
      return { ok: false, error: 'dossierIncomplete' };
    }
    if (!canTransitionCase(caseStage, target)) return { ok: false, error: 'invalidTransition' };

    const academicTarget: ApplicationStage | null =
      decision.type === 'admit' ? 'admitted' : decision.type === 'reject' ? 'rejected' : null;
    if (academicTarget && !canTransition(row.stage, academicTarget)) {
      return { ok: false, error: 'invalidTransition' };
    }

    const text =
      decision.type === 'admit' ? null : decision.type === 'reject' ? decision.reason : decision.note;
    if (text !== null && text.trim().length < 10) {
      return { ok: false, error: 'reasonRequired' };
    }

    if (academicTarget) {
      const { error } = await supabase
        .from('applications')
        .update({
          stage: academicTarget,
          decided_at: new Date().toISOString(),
          // The mid-review note has served its purpose the moment a decision
          // exists, and an override must never outlive the records.
          case_stage_override: null,
          case_override_note: null,
          case_override_at: null,
        })
        .eq('id', id);
      if (error) return { ok: false, error: 'forbidden' };

      // The stage-change trigger writes the timeline row and stamps the actor
      // from auth.uid(); no second audit trail is introduced here.
      void actorId;
      return { ok: true };
    }

    const { error } = await supabase
      .from('applications')
      .update({
        case_stage_override: 'additional_information_required',
        case_override_note: text!.trim(),
        case_override_at: new Date().toISOString(),
      })
      .eq('id', id);
    if (error) return { ok: false, error: 'forbidden' };

    return { ok: true };
  },

  /**
   * THE PUBLIC INTAKE — one RPC, one transaction.
   *
   * WHY A DATABASE FUNCTION AND NOT INSERTS FROM HERE
   *
   * Two independent reasons, either of which would be sufficient:
   *
   *  1. ATOMICITY. PostgREST cannot span a transaction across three tables, so
   *     an application-side sequence can always die between calls and leave an
   *     orphaned student row — invisible in every queue, unopenable as a case.
   *     `submit_application()` runs in one transaction; its last statement
   *     committing is the only way any of it commits.
   *
   *  2. AUTHORIZATION. A prospective student is anonymous. Every INSERT policy
   *     on `students`, `applications` and `documents` requires a partner or an
   *     admin, so these inserts would be refused outright. Granting `anon`
   *     INSERT on those tables instead would let anyone create a student
   *     attached to any agency at any stage. The RPC is the narrow alternative:
   *     `anon` may call one validating function and nothing else.
   *
   * THE ORDER OF OPERATIONS IS DELIBERATE
   *
   * Objects are uploaded BEFORE the RPC. If the upload succeeds and the RPC
   * then fails, the bucket holds bytes nothing references — recoverable
   * garbage, sweepable by a job. If the RPC ran first and an upload then
   * failed, the database would hold document rows pointing at objects that do
   * not exist, and the case would look complete while the dossier packager
   * failed. Orphaned bytes are cheap; orphaned metadata is a broken case.
   *
   * Uploaded objects are removed on failure, best effort.
   */
  async submitApplication(input) {
    return runSubmission(input, 'submit_application');
  },

  /**
   * AGENCY INTAKE.
   *
   * `ctx` is checked here only to fail fast with a typed error. The control is
   * `submit_partner_application()`, which re-derives the agency from
   * `current_agency_id()` and raises `insufficient_privilege` for anyone who is
   * not an ACTIVE partner — so a wrong context cannot file a student under an
   * agency the SESSION does not belong to, which is the property that matters.
   */
  async submitForAgency(ctx, input) {
    if (ctx.role !== 'partner' || !ctx.agencyId) return { ok: false, error: 'forbidden' };
    return runSubmission(input, 'submit_partner_application');
  },

  /** Takes a validated dossier into the admission queue. NOT YET EXERCISED. */
  async startAdmissionReview(ctx, id, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const current = await caseStageOf(id);
    if (!current) return { ok: false, error: 'notFound' };
    if (current.stage !== 'documents_validated') {
      return { ok: false, error: 'invalidTransition' };
    }

    // `under_review` is the only stage `admitted` is reachable from.
    const needsStage = current.application.stage !== 'under_review';
    if (needsStage && !canTransition(current.application.stage, 'under_review')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const supabase = await createClient();
    const { error } = await supabase
      .from('applications')
      .update({
        case_stage_override: 'admission_review',
        case_override_at: new Date().toISOString(),
        ...(needsStage ? { stage: 'under_review' as const } : {}),
      })
      .eq('id', id);
    void actorId;
    return error ? { ok: false, error: 'forbidden' } : { ok: true };
  },


  /**
   * Travel, on the existing columns. NOT YET EXERCISED against a live project
   * — see the note on `decideAdmission`.
   */
  async advanceTravel(ctx, id, step, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    const caseStage = await caseStageOf(id);
    if (!caseStage) return { ok: false, error: 'notFound' };

    const target: CaseStage =
      step === 'start_preparation'
        ? 'travel_preparation'
        : step === 'depart'
          ? 'travel'
          : 'completed';
    if (!canTransitionCase(caseStage.stage, target)) {
      return { ok: false, error: 'invalidTransition' };
    }

    const now = new Date().toISOString();

    if (step === 'start_preparation') {
      const { error } = await supabase
        .from('applications')
        .update({ travel_started_at: now })
        .eq('id', id);
      return error ? { ok: false, error: 'forbidden' } : { ok: true };
    }

    if (step === 'depart') {
      // applications_travel_order_ck refuses a departure before preparation;
      // refused here too, so the caller gets a typed error rather than a
      // constraint violation.
      if (!caseStage.application.travel_started_at) {
        return { ok: false, error: 'invalidTransition' };
      }
      const { error } = await supabase.from('applications').update({ departed_at: now }).eq('id', id);
      return error ? { ok: false, error: 'forbidden' } : { ok: true };
    }

    if (!canTransition(caseStage.application.stage, 'arrived')) {
      return { ok: false, error: 'invalidTransition' };
    }
    const { error } = await supabase.from('applications').update({ stage: 'arrived' }).eq('id', id);
    // The stage-change trigger writes the timeline row and stamps the actor.
    void actorId;
    return error ? { ok: false, error: 'forbidden' } : { ok: true };
  },
};

/**
 * Reads one application back with everything the lifecycle needs, and derives
 * its case stage. Shared by every mutation that has a precondition on where
 * the case stands — one implementation, so no two mutations can disagree.
 */
async function caseStageOf(
  applicationId: string,
): Promise<{ stage: CaseStage; application: ApplicationLifecycleRow } | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('applications')
    .select(
      'id, student_id, stage, education_background, submitted_at, case_stage_override, travel_started_at, departed_at, payment_received_at, contract_generated_at, contract_ycg_signed_at, contract_sent_to_student_at, contract_student_signed_at, contract_confirmed_at',
    )
    .eq('id', applicationId)
    .maybeSingle();
  if (error || !data) return null;

  const application = data as ApplicationLifecycleRow;

  const [{ data: documentRows }, { data: letterRows }] = await Promise.all([
    supabase.from('documents').select(DOCUMENT_COLUMNS).eq('student_id', application.student_id),
    supabase
      .from('admission_letters')
      .select(LETTER_WORKFLOW_COLUMNS)
      .eq('application_id', applicationId)
      .limit(1),
  ]);

  const documents = (documentRows ?? []) as StoredDocument[];
  const letter = (letterRows ?? [])[0] as LetterWorkflowRow | undefined;
  const dossier = buildDossier(
    documents,
    resolveEducationBackground(application.education_background, documents),
  );

  const stage = resolveCaseStage(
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
    application.case_stage_override === 'admission_review' ||
      application.case_stage_override === 'additional_information_required'
      ? application.case_stage_override
      : null,
  );

  return { stage, application };
}

type ApplicationLifecycleRow = {
  id: string;
  student_id: string;
  stage: ApplicationStage;
  education_background: EducationBackground | null;
  submitted_at: string | null;
  case_stage_override: CaseStage | null;
  travel_started_at: string | null;
  departed_at: string | null;
  /**
   * Selected here for the same reason the signature columns are selected in
   * LETTER_COLUMNS: a stage derived from a column nobody fetched is a stage
   * that silently reports "not yet" forever. That exact omission once made a
   * signed letter look unsigned.
   */
  payment_received_at: string | null;
  /**
   * The contract's five workflow states. Selected for exactly the reason the
   * signature columns above are: a stage derived from a column nobody fetched
   * is a stage that silently reports "not yet" forever.
   */
  contract_generated_at: string | null;
  contract_ycg_signed_at: string | null;
  contract_sent_to_student_at: string | null;
  contract_student_signed_at: string | null;
  contract_confirmed_at: string | null;
};

/* -------------------------------------------------------------------------- */
/*  Documents                                                                 */
/* -------------------------------------------------------------------------- */

const DOCUMENT_JOIN = `${DOCUMENT_COLUMNS}, students!inner(full_name, agency_id, agencies(name))`;

const documents: DocumentRepository = {
  async list(ctx, filters) {
    const supabase = await createClient();
    const { from, to, current, pageSize } = range(filters.page, filters.pageSize);

    let query = supabase
      .from('documents')
      .select(DOCUMENT_JOIN, { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (filters.search) {
      const term = sanitiseSearch(filters.search);
      /**
       * File name OR student name.
       *
       * The field's placeholder says "search by student or file name" and the
       * mock searches both; this searched `file_name` alone, so typing a
       * student's name emptied a table that plainly had documents.
       *
       * TWO QUERIES, NOT ONE `or()`. PostgREST cannot express a disjunction
       * that spans the parent table and an embedded resource — `or=(file_name
       * .ilike.*x*,students.full_name.ilike.*x*)` is a parse error, not a
       * filter. So the matching students are resolved first and folded into
       * the same `or()` as plain ids.
       *
       * The lookup runs through the same cookie-bound client, so RLS scopes it
       * exactly like every other read: a partner searching a name resolves
       * only students they may already see.
       */
      if (term) query = query.or(await searchClause('file_name', term));
    }
    if (filters.status && filters.status !== 'all') query = query.eq('status', filters.status);
    if (filters.kind && filters.kind !== 'all') query = query.eq('kind', filters.kind);
    if (filters.agencyId && filters.agencyId !== 'all') {
      query = query.eq('students.agency_id', filters.agencyId);
    }

    const { data, error, count } = await query;
    if (error) throw error;

    const rows = (data ?? []).map((row) => {
      const { students: s, ...document } = row as typeof row & {
        students: { full_name: string; agencies: { name: string } | null };
      };
      return { ...document, student_name: s.full_name, agency_name: s.agencies?.name ?? null };
    });

    return toPage(rows as never[], count ?? rows.length, current, pageSize);
  },

  async listByStudent(_ctx, studentId) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('documents')
      .select(DOCUMENT_COLUMNS)
      .eq('student_id', studentId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as never[];
  },

  async getById(_ctx, id): Promise<DocumentDetail | null> {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from('documents')
      .select(`${DOCUMENT_COLUMNS}, students!inner(*, agencies(${AGENCY_COLUMNS})), applications(*)`)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;

    const {
      students: student,
      applications: application,
      ...document
    } = data as typeof data & {
      students: { agencies: unknown } & Record<string, unknown>;
      applications: unknown;
    };
    const { agencies, ...studentRow } = student;

    // Siblings in one query, selecting only what the rail renders — notably
    // NOT storage_path.
    const { data: siblings, error: siblingsError } = await supabase
      .from('documents')
      .select('id, kind, status, file_name')
      .eq('student_id', (studentRow as { id: string }).id)
      .order('created_at', { ascending: true });
    if (siblingsError) throw siblingsError;

    const rail = (siblings ?? []) as DocumentDetail['siblings'];
    const nextPending = rail.find((d) => d.status === 'pending' && d.id !== id) ?? null;

    return {
      document: document as DocumentDetail['document'],
      student: studentRow as DocumentDetail['student'],
      agency: (agencies as DocumentDetail['agency']) ?? null,
      application: (application as DocumentDetail['application']) ?? null,
      siblings: rail,
      nextPendingId: nextPending?.id ?? null,
    };
  },

  async signedUrl(_ctx, id): Promise<SignedDocumentUrl | null> {
    const supabase = await createClient();

    // Reading the row first is the authorization step: RLS decides whether
    // this caller may see the document at all. Only then is a URL minted.
    const { data, error } = await supabase
      .from('documents')
      .select('storage_path, mime_type, file_name')
      .eq('id', id)
      .maybeSingle();
    if (error || !data) return null;

    const row = data as { storage_path: string; mime_type: string; file_name: string };

    // The bucket stays private; a short-lived signed URL is the only way an
    // object is ever reachable. See SIGNED_URL_TTL.
    const { data: signed, error: signError } = await supabase.storage
      .from(DOCUMENTS_BUCKET)
      .createSignedUrl(row.storage_path, SIGNED_URL_TTL);

    if (signError || !signed?.signedUrl) return null;

    return {
      url: signed.signedUrl,
      expiresIn: SIGNED_URL_TTL,
      mimeType: row.mime_type,
      fileName: row.file_name,
    };
  },

  /**
   * ADDS a document to a student who already exists. Never edits one.
   *
   * THREE THINGS THE CLIENT DOES NOT CHOOSE, and each is refused somewhere
   * different if it tries:
   *
   *   the storage key   built here from the student id the DATABASE confirmed
   *                     and a fresh uuid. A client-chosen path is how somebody
   *                     writes into another student's folder, and the storage
   *                     policy would refuse it anyway — `can_access_student_files`
   *                     reads the first path segment as the student id.
   *   the status        pinned to 'pending' here and by
   *                     `documents_insert_partner`, which also requires a null
   *                     reviewer and a null rejection reason. A partner
   *                     approving their own document is refused twice.
   *   the owner         `uploaded_by` defaults to `auth.uid()` in the database
   *                     and the policy requires it to equal `auth.uid()`, so it
   *                     is not sent from here at all.
   *
   * THE STUDENT IS RESOLVED FIRST, and that read IS the authorization step:
   * RLS decides whether this caller may see the student, and a student they
   * cannot see reads as absent. The insert would be refused regardless — this
   * only turns a policy violation into a typed `notFound`.
   *
   * BYTES BEFORE ROW, and the object is removed if the row fails. The reverse
   * order would leave a document row pointing at nothing, which every reader
   * would then render as a file that will not open.
   */
  async upload(ctx, input) {
    if (ctx.role === 'partner' && !ctx.agencyId) return { ok: false, error: 'forbidden' };

    if (!(INTAKE_MIME_TYPES as readonly string[]).includes(input.mimeType)) {
      return { ok: false, error: 'unsupportedFileType' };
    }
    if (input.sizeBytes <= 0) return { ok: false, error: 'emptyFile' };
    if (input.sizeBytes > INTAKE_MAX_BYTES) return { ok: false, error: 'fileTooLarge' };

    const supabase = await createClient();

    const { data: student } = await supabase
      .from('students')
      .select('id')
      .eq('id', input.studentId)
      .maybeSingle();
    if (!student) return { ok: false, error: 'notFound' };

    // The newest application, so the document joins the case it belongs to.
    // Null is acceptable: `documents.application_id` is nullable and a student
    // with no application yet is a state the schema allows.
    const { data: application } = await supabase
      .from('applications')
      .select('id')
      .eq('student_id', student.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const storagePath = `${student.id}/${crypto.randomUUID()}/${input.kind}`;
    const { error: uploadError } = await supabase.storage
      .from(DOCUMENTS_BUCKET)
      .upload(storagePath, input.bytes, { contentType: input.mimeType, upsert: false });

    if (uploadError) {
      console.error('[documents/upload] storage', uploadError.message);
      return { ok: false, error: 'storageUnavailable' };
    }

    const { data: row, error } = await supabase
      .from('documents')
      .insert({
        student_id: student.id,
        application_id: application?.id ?? null,
        kind: input.kind,
        // A literal. `documents_insert_partner` pins this to 'pending' and
        // additionally requires a null reviewer and a null rejection reason —
        // which is why neither is sent: the column defaults are null, and a
        // value this code does not write is a value it cannot get wrong.
        status: 'pending',
        storage_path: storagePath,
        file_name: input.fileName,
        size_bytes: input.sizeBytes,
        mime_type: input.mimeType,
      })
      .select('id')
      .single();

    if (error || !row) {
      console.error('[documents/upload] insert', error?.message);
      // Nothing committed, so only the bytes need unwinding.
      await supabase.storage.from(DOCUMENTS_BUCKET).remove([storagePath]);
      return { ok: false, error: 'forbidden' };
    }

    return { ok: true, id: row.id };
  },

  async review(ctx, id, decision, reviewerId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const reason = decision.rejectionReason?.trim();
    // Mirrors documents_rejection_reason_ck. The database has the final say;
    // this returns a useful message instead of a constraint violation.
    if (decision.status === 'rejected' && (!reason || reason.length < 10)) {
      return { ok: false, error: 'reasonRequired' };
    }

    const supabase = await createClient();
    // `reviewed_at` is deliberately absent from this update — the
    // documents_reviewed_at trigger owns it, so a caller cannot backdate a
    // decision.
    const { error } = await supabase
      .from('documents')
      .update({
        status: decision.status,
        reviewed_by: reviewerId,
        rejection_reason: decision.status === 'rejected' ? reason! : null,
      })
      .eq('id', id);

    if (error) return { ok: false, error: 'forbidden' };
    return { ok: true };
  },

  /**
   * The document's bytes, read server-side for packaging.
   *
   * The row is fetched first so RLS decides whether this caller may see it at
   * all; only then is the object pulled from the private bucket. The path
   * never leaves this function. NOT YET EXERCISED against a live project.
   */
  async download(_ctx, id) {
    const supabase = await createClient();

    const { data: row, error } = await supabase
      .from('documents')
      .select('storage_path, file_name, mime_type')
      .eq('id', id)
      .maybeSingle();
    if (error || !row) return null;

    const document = row as { storage_path: string; file_name: string; mime_type: string };
    const { data, error: downloadError } = await supabase.storage
      .from(DOCUMENTS_BUCKET)
      .download(document.storage_path);
    if (downloadError || !data) return null;

    return {
      bytes: new Uint8Array(await data.arrayBuffer()),
      fileName: document.file_name,
      mimeType: document.mime_type,
    };
  },

  async countByStatus(_ctx) {
    const supabase = await createClient();
    const { data, error } = await supabase.from('documents').select('status');
    if (error) throw error;

    const counts: Record<DocumentStatus, number> = { pending: 0, approved: 0, rejected: 0 };
    for (const row of data ?? []) counts[(row as { status: DocumentStatus }).status] += 1;
    return counts;
  },

  async summaryByStudent(_ctx, studentIds) {
    const summary: Record<string, DocumentStatusSummary> = {};
    if (studentIds.length === 0) return summary;

    const supabase = await createClient();

    /**
     * A ZERO ROW FOR EVERY STUDENT THE CALLER CAN ACTUALLY SEE.
     *
     * Counting documents alone cannot tell "this student has uploaded nothing"
     * apart from "this student is not yours": both come back as an absent key,
     * and a caller reading `summary[id]?.total ?? 0` then reports a clean empty
     * dossier for somebody else's student. The mock has always seeded these
     * zeros; this query is what makes the two implementations agree.
     *
     * The seed list is NOT the argument — it is the argument put through a
     * `students` read, and that read IS the authorisation step: RLS returns
     * only rows the caller may see, so a guessed or forged id never appears in
     * the result and therefore never gets a key.
     */
    const { data: visible, error: visibleError } = await supabase
      .from('students')
      .select('id')
      .in('id', [...studentIds]);
    if (visibleError) throw visibleError;

    for (const row of visible ?? []) {
      summary[(row as { id: string }).id] = { total: 0, pending: 0, approved: 0, rejected: 0 };
    }

    const { data, error } = await supabase
      .from('documents')
      .select('student_id, status')
      .in('student_id', [...studentIds]);
    if (error) throw error;

    for (const row of data ?? []) {
      const { student_id: studentId, status } = row as {
        student_id: string;
        status: DocumentStatus;
      };
      summary[studentId] ??= { total: 0, pending: 0, approved: 0, rejected: 0 };
      summary[studentId]!.total += 1;
      summary[studentId]![status] += 1;
    }
    return summary;
  },

  async dossierByStudent(_ctx, studentIds) {
    const dossiers: Record<string, DossierState> = {};
    if (studentIds.length === 0) return dossiers;

    const supabase = await createClient();

    /**
     * THREE BATCHED READS, NEVER ONE PER ROW. A list of ten students would
     * otherwise be twenty round trips, and the page that needs this is a list.
     *
     * The `students` read is again the authorisation step: RLS returns only
     * rows the caller may see, and every id absent from it is absent from the
     * result. The document and application reads are then filtered to those
     * ids, so an id that was guessed contributes nothing even if the other
     * tables would have matched it.
     */
    const { data: visible, error: visibleError } = await supabase
      .from('students')
      .select('id')
      .in('id', [...studentIds]);
    if (visibleError) throw visibleError;

    const ids = ((visible ?? []) as { id: string }[]).map((row) => row.id);
    if (ids.length === 0) return dossiers;

    const [{ data: documentRows, error: documentError }, { data: applicationRows, error: applicationError }] =
      await Promise.all([
        supabase.from('documents').select(DOCUMENT_COLUMNS).in('student_id', ids),
        supabase
          .from('applications')
          .select('student_id, education_background, created_at')
          .in('student_id', ids)
          .order('created_at', { ascending: true }),
      ]);
    if (documentError) throw documentError;
    if (applicationError) throw applicationError;

    const byStudent = new Map<string, StoredDocument[]>(ids.map((id) => [id, []]));
    for (const row of (documentRows ?? []) as StoredDocument[]) {
      byStudent.get(row.student_id)?.push(row);
    }

    // Ordered ascending above, so the LAST write per student is the newest
    // application — the one whose stated background applies.
    const backgroundByStudent = new Map<string, EducationBackground | null>();
    for (const row of (applicationRows ?? []) as {
      student_id: string;
      education_background: EducationBackground | null;
    }[]) {
      backgroundByStudent.set(row.student_id, row.education_background);
    }

    for (const id of ids) {
      const documents = byStudent.get(id) ?? [];
      dossiers[id] = buildDossier(
        documents,
        resolveEducationBackground(backgroundByStudent.get(id) ?? null, documents),
      );
    }

    return dossiers;
  },
};

/* -------------------------------------------------------------------------- */
/*  Agencies                                                                  */
/* -------------------------------------------------------------------------- */

/** Stages a case can no longer leave. Excluded from the live-pipeline count. */
const TERMINAL_STAGES: readonly ApplicationStage[] = ['arrived', 'rejected', 'withdrawn'];

/**
 * The most recent movement on anything belonging to an agency.
 *
 * THREE HEAD QUERIES, NOT A VIEW. Each asks PostgREST for one row ordered by
 * `updated_at desc` on a table RLS already scopes, so the answer is correct for
 * whoever is asking without this code re-deriving the permission. A database
 * view would need its own `security_invoker` handling and would still have to
 * be kept in step with three policies.
 *
 * `students!inner(agency_id)` is an inner join used as a filter — PostgREST's
 * way of saying "documents whose student belongs to this agency" without a
 * denormalised column on `documents`, which is exactly how the RLS policy for
 * that table is written too.
 */
async function lastActivityForAgency(
  supabase: Awaited<ReturnType<typeof createClient>>,
  agencyId: string,
): Promise<string | null> {
  const [students, applications, documents] = await Promise.all([
    supabase
      .from('students')
      .select('updated_at')
      .eq('agency_id', agencyId)
      .order('updated_at', { ascending: false })
      .limit(1),
    supabase
      .from('applications')
      .select('updated_at, students!inner(agency_id)')
      .eq('students.agency_id', agencyId)
      .order('updated_at', { ascending: false })
      .limit(1),
    supabase
      .from('documents')
      .select('updated_at, students!inner(agency_id)')
      .eq('students.agency_id', agencyId)
      .order('updated_at', { ascending: false })
      .limit(1),
  ]);

  const stamps = [students, applications, documents]
    .flatMap((result) => (result.data ?? []) as { updated_at: string }[])
    .map((row) => row.updated_at);

  if (stamps.length === 0) return null;
  return stamps.reduce((latest, at) => (at > latest ? at : latest));
}

const partners: PartnerRepository = {
  async listAgencies(_ctx) {
    const supabase = await createClient();
    const { data, error } = await supabase.from('agencies').select(AGENCY_COLUMNS).order('name');
    if (error) throw error;
    return (data ?? []) as never[];
  },

  async count(_ctx) {
    const supabase = await createClient();
    const { count, error } = await supabase
      .from('agencies')
      .select('id', { count: 'exact', head: true });
    if (error) throw error;
    return count ?? 0;
  },

  /**
   * The admin catalogue table.
   *
   * WHY THE COUNTS ARE NOT AGGREGATED IN THE SAME QUERY. PostgREST can return
   * `students(count)` as an embedded aggregate, which would give the student
   * total in one round trip — but `activeApplicationCount` has to walk
   * students to applications and filter by stage, and `lastActivityAt` reads
   * three tables. Mixing one embedded aggregate with two computed ones would
   * produce a row shape that is half declarative and half assembled here.
   *
   * So the page is fetched first, then its rows are enriched CONCURRENTLY —
   * bounded by `pageSize` (10 by default), not by the size of the network.
   */
  async list(ctx, filters) {
    if (ctx.role !== 'admin') {
      return { items: [], total: 0, page: 1, pageSize: filters.pageSize ?? 10, pageCount: 1 };
    }

    const supabase = await createClient();
    const { from, to, current, pageSize } = range(filters.page, filters.pageSize);

    let query = supabase.from('agencies').select(AGENCY_COLUMNS, { count: 'exact' });

    if (filters.status && filters.status !== 'all') query = query.eq('status', filters.status);
    if (filters.country && filters.country !== 'all') query = query.eq('country', filters.country);

    const needle = filters.search?.trim();
    if (needle) {
      // Legal name and contact email are searched as well as the trading name:
      // an admin chasing a contract or an inbox has only one of the three.
      const escaped = needle.replace(/[%,()]/g, ' ');
      query = query.or(
        `name.ilike.%${escaped}%,legal_name.ilike.%${escaped}%,contact_email.ilike.%${escaped}%`,
      );
    }

    /**
     * `students` is NOT a sortable column here — it is computed per row after
     * the page is fetched, so the database cannot order by it. Sorting by it
     * would mean either an embedded aggregate order (which PostgREST does not
     * offer) or fetching every agency to sort in memory. The screen therefore
     * offers name and newest at database level, and re-orders the CURRENT PAGE
     * by student count when asked — which is honest for a network of tens of
     * agencies and is documented on the control itself.
     */
    query = filters.sort === 'newest'
      ? query.order('created_at', { ascending: false })
      : query.order('name');

    const { data, error, count } = await query.range(from, to);
    if (error) throw error;

    const rows = (data ?? []) as Agency[];
    const enriched = await Promise.all(
      rows.map(async (agency) => {
        const [students, applications, lastActivityAt] = await Promise.all([
          supabase
            .from('students')
            .select('id', { count: 'exact', head: true })
            .eq('agency_id', agency.id),
          supabase
            .from('applications')
            .select('id, students!inner(agency_id)', { count: 'exact', head: true })
            .eq('students.agency_id', agency.id)
            .not('stage', 'in', `(${TERMINAL_STAGES.join(',')})`),
          lastActivityForAgency(supabase, agency.id),
        ]);
        return {
          ...agency,
          studentCount: students.count ?? 0,
          activeApplicationCount: applications.count ?? 0,
          lastActivityAt,
        };
      }),
    );

    const items = filters.sort === 'students'
      ? [...enriched].sort((a, b) => b.studentCount - a.studentCount || a.name.localeCompare(b.name))
      : enriched;

    return toPage(items, count ?? items.length, current, pageSize);
  },

  async getById(_ctx, id) {
    const supabase = await createClient();
    // `maybeSingle` returns null rather than throwing when RLS hides the row,
    // so an unauthorised id and a nonexistent id are indistinguishable.
    const { data, error } = await supabase
      .from('agencies')
      .select(AGENCY_COLUMNS)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return (data as Agency) ?? null;
  },

  async countries(_ctx) {
    const supabase = await createClient();
    const { data, error } = await supabase.from('agencies').select('country').order('country');
    if (error) throw error;
    return [...new Set(((data ?? []) as { country: string }[]).map((row) => row.country))];
  },

  /**
   * The KPI block.
   *
   * SCOPED THROUGH `getById` FIRST, and that is the security-relevant line:
   * counts are an inference channel. Without it, a partner could ask for
   * another agency's id and learn how many students it has from the numbers
   * alone, even though RLS would hide every individual row. Returning null for
   * an agency the caller cannot read closes that.
   */
  async stats(ctx, agencyId) {
    const agency = await partners.getById(ctx, agencyId);
    if (!agency) return null;

    const supabase = await createClient();
    const [students, applications, documents, lastActivityAt] = await Promise.all([
      supabase.from('students').select('id', { count: 'exact', head: true }).eq('agency_id', agencyId),
      supabase
        .from('applications')
        .select('stage, students!inner(agency_id)')
        .eq('students.agency_id', agencyId),
      supabase
        .from('documents')
        .select('status, students!inner(agency_id)')
        .eq('students.agency_id', agencyId),
      lastActivityForAgency(supabase, agencyId),
    ]);

    if (applications.error) throw applications.error;
    if (documents.error) throw documents.error;

    // Every stage seeded to zero, so the caller renders a fixed layout instead
    // of a grid whose columns appear and disappear with the data.
    const applicationsByStage = Object.fromEntries(
      // The FULL enum, not the happy-path rail: a rejected or withdrawn
      // application must land in a seeded key, or `+= 1` on an undefined slot
      // turns the whole tally into NaN.
      applicationStagesAll.map((stage) => [stage, 0]),
    ) as Record<ApplicationStage, number>;
    for (const row of (applications.data ?? []) as { stage: ApplicationStage }[]) {
      applicationsByStage[row.stage] += 1;
    }

    const documentRows = (documents.data ?? []) as { status: DocumentStatus }[];

    return {
      students: students.count ?? 0,
      applicationsByStage,
      documentsPending: documentRows.filter((d) => d.status === 'pending').length,
      documentsRejected: documentRows.filter((d) => d.status === 'rejected').length,
      lastActivityAt,
    };
  },

  /**
   * The commercial terms, through the database's own admin check.
   *
   * `commission_rate` is revoked at column level from `authenticated`, so
   * selecting it returns 42501 rather than null — it cannot ride along on the
   * row. `agency_commission_rate()` is a SECURITY DEFINER accessor that
   * re-evaluates `is_admin()` INSIDE the database, so this does not depend on
   * the caller's claim about their own role.
   */
  async commissionRate(ctx, agencyId) {
    if (ctx.role !== 'admin') return null;

    const supabase = await createClient();
    const { data, error } = await supabase.rpc('agency_commission_rate', {
      p_agency_id: agencyId,
    });
    if (error) throw error;
    return data === null || data === undefined ? null : Number(data);
  },

  async create(ctx, input) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('agencies')
      .insert({
        name: input.name,
        legal_name: input.legalName,
        country: input.country,
        contact_email: input.contactEmail,
        contact_phone: input.contactPhone,
        // NEW AGENCIES START PENDING. The column default says the same thing;
        // it is written explicitly because "created" and "allowed to log in"
        // are two decisions and this code should not be read as making both.
        status: 'pending',
        commission_rate: input.commissionRate,
        contract_signed_at: input.contractSignedAt,
      })
      .select('id')
      .maybeSingle();

    if (error) return { ok: false, error: mapAgencyError(error) };
    if (!data) return { ok: false, error: 'forbidden' };
    return { ok: true, id: (data as { id: string }).id };
  },

  async update(ctx, id, input) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    // `status` is absent from `AgencyInput`, so this statement cannot change it
    // even if a caller tried — the shape refuses before the database does.
    const { data, error } = await supabase
      .from('agencies')
      .update({
        name: input.name,
        legal_name: input.legalName,
        country: input.country,
        contact_email: input.contactEmail,
        contact_phone: input.contactPhone,
        commission_rate: input.commissionRate,
        contract_signed_at: input.contractSignedAt,
        // `updated_at` is NOT set here. `agencies_set_updated_at` is a BEFORE
        // UPDATE trigger, so the database stamps it — and the generated types
        // omit the column from `Update` precisely to stop callers fighting it.
      })
      .eq('id', id)
      .select('id')
      .maybeSingle();

    if (error) return { ok: false, error: mapAgencyError(error) };
    // RLS hid the row, or it does not exist. Same answer either way.
    if (!data) return { ok: false, error: 'notFound' };
    return { ok: true };
  },

  async setStatus(ctx, id, status) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    // `.neq('status', status)` makes the no-op case observable: updating a row
    // to the value it already holds succeeds and returns it, so without this
    // the UI would report "suspended" for a click that changed nothing.
    const { data, error } = await supabase
      .from('agencies')
      .update({ status })
      .eq('id', id)
      .neq('status', status)
      .select('id')
      .maybeSingle();

    if (error) return { ok: false, error: mapAgencyError(error) };
    if (!data) return { ok: false, error: 'alreadyInStatus' };
    return { ok: true };
  },

  /* ---- membership ------------------------------------------------------- */

  /**
   * Who can sign in for this agency.
   *
   * THROUGH A FUNCTION, NOT A SELECT, for one reason: `last_sign_in_at` is a
   * column on `auth.users`, which PostgREST does not expose and which no policy
   * on `profiles` can reach. It is also the only field on this screen that
   * tells an admin whether an account is actually being used.
   *
   * `agency_users()` carries its own authorization — admin for any agency, an
   * ACTIVE partner for their own — evaluated inside the database against
   * `auth.uid()`. The `ctx` check below saves a round trip; it is not what
   * enforces anything.
   */
  async users(ctx, agencyId) {
    if (ctx.role !== 'admin' && ctx.agencyId !== agencyId) return [];

    const supabase = await createClient();
    const { data, error } = await supabase.rpc('agency_users', { p_agency_id: agencyId });
    if (error) throw error;

    return ((data ?? []) as AgencyUserRow[]).map(toAgencyUser);
  },

  async lookupUserByEmail(ctx, email) {
    if (ctx.role !== 'admin') return null;

    const supabase = await createClient();
    const { data, error } = await supabase.rpc('lookup_user_by_email', {
      p_email: email.trim(),
    });
    if (error) throw error;

    const rows = (data ?? []) as (AgencyUserRow & {
      agency_id: string | null;
      agency_name: string | null;
    })[];
    const row = rows[0];
    if (!row) return null;

    return { ...toAgencyUser(row), agencyId: row.agency_id, agencyName: row.agency_name };
  },

  /**
   * THROUGH `assign_role()`, WHICH IS THE WHOLE POINT.
   *
   * A direct `update profiles set role = 'partner', agency_id = …` would be
   * refused by RLS for anyone but an admin, so it would be *safe* — and it
   * would still be wrong, because it would skip the audit entry and the
   * role/agency validation that live inside the function. There is one
   * sanctioned path to a privileged role, and this is it.
   *
   * The function re-derives the caller's role from the database, so none of
   * this depends on `ctx.role` being honest.
   */
  async attachUser(ctx, userId, agencyId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    const { error } = await supabase.rpc('assign_role', {
      p_user_id: userId,
      p_role: 'partner',
      p_agency_id: agencyId,
    });
    if (error) return { ok: false, error: mapAssignRoleError(error) };
    return { ok: true };
  },

  async detachUser(ctx, userId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    // Back to what every signup starts as: `student`, no agency. The account
    // survives — see the contract for why there is no `is_active` column.
    const { error } = await supabase.rpc('assign_role', {
      p_user_id: userId,
      p_role: 'student',
      p_agency_id: undefined,
    });
    if (error) return { ok: false, error: mapAssignRoleError(error) };
    return { ok: true };
  },
};

/** The row shape `agency_users()` and `lookup_user_by_email()` return. */
type AgencyUserRow = {
  id: string;
  full_name: string | null;
  email: string;
  phone?: string | null;
  role: UserRole;
  created_at: string;
  last_sign_in_at: string | null;
};

function toAgencyUser(row: AgencyUserRow): AgencyUser {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone ?? null,
    role: row.role,
    createdAt: row.created_at,
    lastSignInAt: row.last_sign_in_at,
  };
}

/**
 * The errors `assign_role()` raises, mapped to something an admin can act on.
 *
 * The function states each refusal with a deliberate SQLSTATE rather than
 * letting a constraint fire, so these are stable contracts and not a reading of
 * message text:
 *
 *   42501  insufficient_privilege   the caller is not an admin
 *   23514  check_violation          partner without an agency, admin with one
 *   23503  foreign_key_violation    no such agency
 *   P0002  no_data_found            no such account
 */
function mapAssignRoleError(error: { code?: string }): string {
  switch (error.code) {
    case '42501':
      return 'forbidden';
    case '23514':
      return 'cannotAttachAdmin';
    case '23503':
      return 'agencyNotFound';
    case 'P0002':
      return 'userNotFound';
    default:
      return 'unknown';
  }
}

/**
 * Postgres errors an admin can actually act on.
 *
 * `23505` is the unique violation on the agency name; `23514` is a CHECK, which
 * for this table means the country is not two uppercase letters or the
 * commission is outside 0–1. Anything else is a bug or an outage and is
 * reported as such rather than being dressed up as a validation message.
 */
function mapAgencyError(error: { code?: string }): string {
  if (error.code === '23505') return 'duplicateName';
  if (error.code === '23514') return 'invalidInput';
  return 'unknown';
}

/* -------------------------------------------------------------------------- */
/*  Programs                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * `slug` and `description` are deliberately not selected: they are public-site
 * fields and no operations screen renders them.
 *
 * There is no `ctx` filtering here, for the usual reason — RLS already decides
 * what comes back. `programs_select_public` exposes `is_active = true` to any
 * caller and `programs_select_admin` exposes the rest to admins, so a partner
 * running this query simply receives fewer rows.
 */
const PROGRAM_COLUMNS =
  'id, name, slug, degree, description, duration_years, language, is_active, image_url, position, tuition_amount, tuition_currency, level, speciality, company_fee, updated_at';

/**
 * EVERY COLUMN AN ADMIN CAN SET, in one place, used by BOTH the insert and the
 * update below.
 *
 * THE BUG THIS EXISTS TO PREVENT, because it already shipped: `create` and
 * `update` each listed their columns by hand, and both lists omitted
 * `tuition_amount` and `tuition_currency`. The admin form demanded a price,
 * the action refused to save without one, and the value was then dropped on
 * the floor — so on the hosted project every program had no price, the landing
 * page showed none, and the payment screen could suggest nothing. Reads were
 * fine, which is why nothing caught it: `PROGRAM_COLUMNS` named the columns
 * correctly and `tests/supabase-columns.ts` only ever checked SELECT lists.
 *
 * One function, two callers, and a test that compares its output against the
 * schema. A column added to `ProgramInput` and forgotten here now fails that
 * test instead of silently vanishing.
 */
export function programWritePayload(input: ProgramInput) {
  return {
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
  };
}

type ProgramRow = {
  id: string;
  name: string;
  slug: string;
  degree: string | null;
  description: string | null;
  duration_years: number | null;
  language: string | null;
  is_active: boolean;
  image_url: string | null;
  position: number;
  tuition_amount: number | null;
  tuition_currency: string;
  level: AcademicLevel | null;
  speciality: string | null;
  company_fee: number | null;
  updated_at: string;
};

/**
 * The three tariffs, keyed by level.
 *
 * A SEPARATE QUERY rather than a join, and deliberately: `program_levels` has
 * three rows and its own policy (`select using (true)`), so joining it onto
 * every program read would repeat the same three rows across every row of
 * every page. One tiny query per repository call is cheaper and keeps the
 * program select list a list of program columns.
 */
async function fetchLevelTariffs(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<Partial<Record<AcademicLevel, LevelTariff>>> {
  const { data, error } = await supabase
    .from('program_levels')
    .select('level, tuition_amount, tuition_currency, company_fee, updated_at');
  if (error) throw error;

  const map: Partial<Record<AcademicLevel, LevelTariff>> = {};
  for (const row of (data ?? []) as {
    level: AcademicLevel;
    tuition_amount: number;
    tuition_currency: string;
    company_fee: number;
    updated_at: string;
  }[]) {
    map[row.level] = {
      level: row.level,
      tuitionAmount: row.tuition_amount,
      tuitionCurrency: row.tuition_currency,
      companyFee: row.company_fee,
      updatedAt: row.updated_at,
    };
  }
  return map;
}

const toProgramSummary = (
  row: ProgramRow,
  tariffs: Partial<Record<AcademicLevel, LevelTariff>> = {},
): ProgramSummary => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  degree: row.degree,
  description: row.description,
  imageUrl: row.image_url,
  position: row.position,
  durationYears: row.duration_years,
  language: row.language,
  isActive: row.is_active,
  tuitionAmount: row.tuition_amount,
  tuitionCurrency: row.tuition_currency,
  level: row.level,
  speciality: row.speciality,
  companyFee: row.company_fee,
  /**
   * Resolved by the SAME function the mock calls. `tuition_amount` is an
   * override and is null whenever the program inherits its level's tariff, so
   * a caller reading the column directly would show "no price" for a program
   * that has one.
   */
  tariff: resolveTariff(
    {
      level: row.level,
      tuitionAmount: row.tuition_amount,
      tuitionCurrency: row.tuition_currency,
      companyFee: row.company_fee,
    },
    tariffs,
  ),
  // Not columns on `programs`. YCG represents a single institute; the fact
  // lives in config/site.ts and is joined in at the seam so that callers never
  // reach for it themselves. See the ProgramSummary docs in ../types.ts.
  university: siteConfig.university.name,
  city: siteConfig.university.city,
  country: siteConfig.university.country,
});

const programs: ProgramRepository = {
  /**
   * THE PUBLISHED CATALOGUE. Withdrawn programs are excluded for EVERYBODY,
   * an admin included.
   *
   * THE BUG THIS FIXES, written down because the reasoning is easy to get
   * wrong twice.
   *
   * The three callers — the landing page, `/programs` and `/apply` — all pass
   * `{ role: 'partner', agencyId: null }`, meaning "ask as an anonymous
   * visitor". This repository ignored that context and let RLS answer, and RLS
   * answers using the REAL session, not the pretend one. `programs` carries two
   * `for select` policies, which Postgres ORs together:
   *
   *     programs_select_public   using (is_active = true)
   *     programs_select_admin    using (public.is_admin())
   *
   * So an admin with a live session who opens the landing page matches the
   * second policy and sees withdrawn programs there. Reported as: "I withdraw a
   * programme, I refresh the landing page, and it is still available." An
   * anonymous visitor never saw it; the admin checking their own work always
   * did — the worst possible split, because the person verifying the change is
   * the one person the system lies to.
   *
   * RLS IS NOT A BUSINESS FILTER. It answers "may this person read this row",
   * never "should this page show this row". The two coincided right up until an
   * admin browsed the public site. The filter therefore belongs in the query,
   * where it means the same thing for every caller.
   *
   * The policies are left exactly as they are. A withdrawn program may hold a
   * price the client has not announced yet, and relaxing the public policy to
   * `using (true)` would publish it.
   */
  async list(_ctx) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('programs')
      .select(PROGRAM_COLUMNS)
      .eq('is_active', true)
      .order('position')
      .order('name');
    if (error) throw error;

    const tariffs = await fetchLevelTariffs(supabase);
    return ((data ?? []) as ProgramRow[]).map((row) => toProgramSummary(row, tariffs));
  },

  async getById(_ctx, id) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('programs')
      .select(PROGRAM_COLUMNS)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;

    return toProgramSummary(data as ProgramRow, await fetchLevelTariffs(supabase));
  },

  async getManyByIds(_ctx, ids) {
    if (ids.length === 0) return {};

    // One `in` query, not one query per id. This method exists precisely so a
    // list screen rendering a program per row does not become an N+1.
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('programs')
      .select(PROGRAM_COLUMNS)
      .in('id', [...new Set(ids)]);
    if (error) throw error;

    const tariffs = await fetchLevelTariffs(supabase);
    const result: Record<string, ProgramSummary> = {};
    for (const row of (data ?? []) as ProgramRow[]) {
      result[row.id] = toProgramSummary(row, tariffs);
    }
    return result;
  },

  /* ---- admin catalogue management --------------------------------------
     Refused early here so the UI gets a typed error; `programs_*_admin` in
     the RLS migration refuses them at the database too. NOT YET EXERCISED
     against a live project.
     -------------------------------------------------------------------- */

  async listForAdmin(ctx) {
    if (ctx.role !== 'admin') return [];

    const supabase = await createClient();
    // `applications(count)` is a PostgREST aggregate — one query, not one per
    // program, which is what keeps this screen off an N+1.
    const { data, error } = await supabase
      .from('programs')
      .select(`${PROGRAM_COLUMNS}, applications(count)`)
      .order('position')
      .order('name');
    if (error) throw error;

    const tariffs = await fetchLevelTariffs(supabase);
    return ((data ?? []) as (ProgramRow & { applications: { count: number }[] })[]).map((row) => ({
      ...toProgramSummary(row, tariffs),
      isActive: row.is_active,
      applicationCount: row.applications?.[0]?.count ?? 0,
      updatedAt: row.updated_at,
    }));
  },

  async create(ctx, input) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('programs')
      .insert(programWritePayload(input))
      .select('id')
      .maybeSingle();

    // 23505 is the unique violation on `slug`, which is the only constraint a
    // well-formed request can realistically hit.
    if (error) return { ok: false, error: error.code === '23505' ? 'slugTaken' : 'forbidden' };
    return { ok: true, id: (data as { id: string } | null)?.id };
  },

  async update(ctx, id, input) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    const { error } = await supabase
      .from('programs')
      .update(programWritePayload(input))
      .eq('id', id);

    if (error) return { ok: false, error: error.code === '23505' ? 'slugTaken' : 'forbidden' };
    return { ok: true };
  },

  async setActive(ctx, id, isActive) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    const { error } = await supabase.from('programs').update({ is_active: isActive }).eq('id', id);
    return error ? { ok: false, error: 'forbidden' } : { ok: true };
  },

  /**
   * The three tariffs. No role check: `program_levels_select_all` is
   * `using (true)` because an anonymous visitor reads a price on the landing
   * page, and a program that inherits has none of its own to print.
   */
  async levels(_ctx) {
    const supabase = await createClient();
    const tariffs = await fetchLevelTariffs(supabase);
    return ACADEMIC_LEVELS.map((level) => tariffs[level]).filter(
      (tariff): tariff is LevelTariff => tariff !== undefined,
    );
  },

  async updateLevel(ctx, level, input) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    if (!Number.isFinite(input.tuitionAmount) || input.tuitionAmount <= 0) {
      return { ok: false, error: 'amountInvalid' };
    }
    if (!Number.isFinite(input.companyFee) || input.companyFee < 0) {
      return { ok: false, error: 'amountInvalid' };
    }
    if (!/^[A-Z]{3}$/.test(input.tuitionCurrency)) return { ok: false, error: 'currencyInvalid' };

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('program_levels')
      .update({
        tuition_amount: input.tuitionAmount,
        tuition_currency: input.tuitionCurrency,
        company_fee: input.companyFee,
      })
      .eq('level', level)
      .select('level')
      .maybeSingle();

    // No rows updated means RLS refused it — `program_levels_update_admin` is
    // the only update policy — not that the level does not exist.
    if (error) return { ok: false, error: 'forbidden' };
    if (!data) return { ok: false, error: 'forbidden' };

    /* No payment account is touched here. `total_due` is a snapshot taken when
       the account was opened; a tariff edit changes only what the NEXT account
       is offered. */
    return { ok: true };
  },
};

/* -------------------------------------------------------------------------- */
/*  Admission letters                                                         */
/* -------------------------------------------------------------------------- */

const LETTER_JOIN = `${LETTER_COLUMNS}, students!inner(full_name, source, agencies(name)), applications(reference)`;

const letters: AdmissionLetterRepository = {
  async list(ctx, filters) {
    const supabase = await createClient();
    const { from, to, current, pageSize } = range(filters.page, filters.pageSize);

    let query = supabase
      .from('admission_letters')
      .select(`${LETTER_JOIN}, verification_tokens(revoked_at)`, { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (filters.search) {
      const term = sanitiseSearch(filters.search);
      // Reference OR student name — the placeholder promises both.
      if (term) query = query.or(await searchClause('reference', term));
    }
    if (filters.status && filters.status !== 'all') query = query.eq('status', filters.status);
    if (filters.agencyId && filters.agencyId !== 'all') {
      query = query.eq('students.agency_id', filters.agencyId);
    }

    const { data, error, count } = await query;
    if (error) throw error;

    const rows: LetterListRow[] = (data ?? []).map((row) => {
      const {
        students: s,
        applications: a,
        verification_tokens: tokens,
        ...letter
      } = row as typeof row & {
        students: { full_name: string; source: 'direct' | 'agency'; agencies: { name: string } | null };
        applications: { reference: string } | null;
        verification_tokens: { revoked_at: string | null }[] | null;
      };

      return {
        ...letter,
        student_name: s.full_name,
        student_source: s.source,
        agency_name: s.agencies?.name ?? null,
        application_reference: a?.reference ?? '',
        // Whether a live token exists — never the token itself.
        verifiable: (tokens ?? []).some((token) => token.revoked_at === null),
      } as LetterListRow;
    });

    return toPage(rows, count ?? rows.length, current, pageSize);
  },

  async getById(ctx, id): Promise<LetterDetail | null> {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('admission_letters')
      .select(`${LETTER_COLUMNS}, students!inner(*, agencies(${AGENCY_COLUMNS})), applications(*)`)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;

    const {
      students: student,
      applications: application,
      ...letter
    } = data as typeof data & {
      students: { agencies: unknown } & Record<string, unknown>;
      applications: unknown;
    };
    const { agencies, ...studentRow } = student;

    return {
      letter: letter as LetterDetail['letter'],
      student: studentRow as LetterDetail['student'],
      agency: (agencies as LetterDetail['agency']) ?? null,
      application: application as LetterDetail['application'],
      // The raw reference exists only at issue time and is never stored, so it
      // cannot be re-read here. See `issue`.
      // The letter prints it; the accessor decides whether this caller may
      // have it. Null for a partner, whatever this projection does.
      passportNumber: await students.passportNumber(ctx, (student as { id: string }).id),
      verificationReference: null,
    };
  },

  async listByStudent(_ctx, studentId) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('admission_letters')
      .select(LETTER_COLUMNS)
      .eq('student_id', studentId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as never[];
  },

  async count(_ctx) {
    const supabase = await createClient();
    const { count, error } = await supabase
      .from('admission_letters')
      .select('id', { count: 'exact', head: true });
    if (error) throw error;
    return count ?? 0;
  },

  async createForApplication(ctx, applicationId, academicYear) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    const { data: application, error: readError } = await supabase
      .from('applications')
      .select('id, student_id, stage')
      .eq('id', applicationId)
      .maybeSingle();
    if (readError) return { ok: false, error: 'unknown' };
    if (!application) return { ok: false, error: 'notFound' };

    const row = application as { id: string; student_id: string; stage: ApplicationStage };
    if (row.stage !== 'admitted') return { ok: false, error: 'notAdmitted' };

    const { data, error } = await supabase
      .from('admission_letters')
      .insert({
        student_id: row.student_id,
        application_id: row.id,
        academic_year: academicYear,
        status: 'draft',
        // `reference` is generated by the database default so two concurrent
        // creates cannot collide.
      })
      .select('id')
      .maybeSingle();

    if (error) {
      // A unique violation means a letter already exists for this application.
      return { ok: false, error: error.code === '23505' ? 'alreadyExists' : 'forbidden' };
    }
    return { ok: true, id: (data as { id: string } | null)?.id };
  },

  /* ---- the case-workspace workflow ---------------------------------------
     Every method below re-reads the case, re-derives its stage and re-checks
     CASE_TRANSITIONS before writing, exactly as the mock does. The database
     also refuses out-of-order signatures via letters_signature_order_ck, so
     each rule holds in two places.

     NOT YET EXERCISED against a live Supabase project. These exist so the
     contract has one implementation per source; this slice makes no claim to
     have run them.
     ---------------------------------------------------------------------- */

  async generateForCase(ctx, applicationId, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const current = await caseStageOf(applicationId);
    if (!current) return { ok: false, error: 'notFound' };
    if (current.stage !== 'admitted') return { ok: false, error: 'notAdmitted' };

    const created = await letters.createForApplication(ctx, applicationId, ACADEMIC_YEAR);
    if (!created.ok || !created.id) return created;

    const issued = await letters.issue(ctx, created.id);
    if (!issued.ok) return issued;

    if (canTransition(current.application.stage, 'letter_issued')) {
      const supabase = await createClient();
      await supabase.from('applications').update({ stage: 'letter_issued' }).eq('id', applicationId);
    }
    void actorId;
    return { ok: true, id: created.id };
  },

  async signByYcg(ctx, id, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('admission_letters')
      .select('application_id, status, issued_at, ycg_signed_at')
      .eq('id', id)
      .maybeSingle();
    if (error || !data) return { ok: false, error: 'notFound' };

    const letter = data as {
      application_id: string;
      status: LetterStatus;
      issued_at: string | null;
      ycg_signed_at: string | null;
    };
    if (letter.status !== 'issued' || !letter.issued_at) {
      return { ok: false, error: 'letterNotIssued' };
    }
    if (letter.ycg_signed_at) return { ok: false, error: 'alreadySigned' };

    const current = await caseStageOf(letter.application_id);
    if (!current) return { ok: false, error: 'notFound' };
    if (!canTransitionCase(current.stage, 'ycg_signed')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const { error: writeError } = await supabase
      .from('admission_letters')
      .update({ ycg_signed_at: new Date().toISOString(), ycg_signed_by: actorId })
      .eq('id', id);
    return writeError ? { ok: false, error: 'forbidden' } : { ok: true };
  },

  async markSentToStudent(ctx, id, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('admission_letters')
      .select('application_id, ycg_signed_at, sent_to_student_at')
      .eq('id', id)
      .maybeSingle();
    if (error || !data) return { ok: false, error: 'notFound' };

    const letter = data as {
      application_id: string;
      ycg_signed_at: string | null;
      sent_to_student_at: string | null;
    };
    if (!letter.ycg_signed_at) return { ok: false, error: 'notSignedByYcg' };
    if (letter.sent_to_student_at) return { ok: false, error: 'alreadySent' };

    const current = await caseStageOf(letter.application_id);
    if (!current || !canTransitionCase(current.stage, 'waiting_student_signature')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const { error: writeError } = await supabase
      .from('admission_letters')
      .update({ sent_to_student_at: new Date().toISOString() })
      .eq('id', id);
    void actorId;
    return writeError ? { ok: false, error: 'forbidden' } : { ok: true };
  },

  async recordStudentSignature(ctx, id, file, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };
    if (!SIGNED_LETTER_MIME_TYPES.includes(file.mimeType)) {
      return { ok: false, error: 'unsupportedFileType' };
    }
    // The database refuses a student signature with no stored document, and so
    // does this: without bytes there is nothing to store, so there is nothing
    // to sign for.
    if (!file.bytes) return { ok: false, error: 'storageUnavailable' };

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('admission_letters')
      .select('application_id, student_id, ycg_signed_at, sent_to_student_at, student_signed_at')
      .eq('id', id)
      .maybeSingle();
    if (error || !data) return { ok: false, error: 'notFound' };

    const letter = data as {
      application_id: string;
      student_id: string;
      ycg_signed_at: string | null;
      sent_to_student_at: string | null;
      student_signed_at: string | null;
    };
    if (!letter.ycg_signed_at) return { ok: false, error: 'notSignedByYcg' };
    if (!letter.sent_to_student_at) return { ok: false, error: 'notSentToStudent' };
    if (letter.student_signed_at) return { ok: false, error: 'alreadySigned' };

    const current = await caseStageOf(letter.application_id);
    if (!current || !canTransitionCase(current.stage, 'student_signed')) {
      return { ok: false, error: 'invalidTransition' };
    }

    // Deterministic key inside the private bucket. Never a URL, and never
    // returned to a client — only `signedLetterUrl` ever resolves it.
    const storagePath = `${letter.student_id}/${id}/signed-letter`;
    const { error: uploadError } = await supabase.storage
      .from(LETTERS_BUCKET)
      .upload(storagePath, file.bytes, { contentType: file.mimeType, upsert: true });
    if (uploadError) return { ok: false, error: 'storageUnavailable' };

    const { error: writeError } = await supabase
      .from('admission_letters')
      .update({
        signed_storage_path: storagePath,
        signed_file_name: file.fileName,
        signed_mime_type: file.mimeType,
        student_signed_at: new Date().toISOString(),
      })
      .eq('id', id);
    void actorId;
    return writeError ? { ok: false, error: 'forbidden' } : { ok: true };
  },

  async confirmAdmission(ctx, id, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('admission_letters')
      .select(
        'application_id, ycg_signed_at, student_signed_at, signed_storage_path, admission_confirmed_at',
      )
      .eq('id', id)
      .maybeSingle();
    if (error || !data) return { ok: false, error: 'notFound' };

    const letter = data as {
      application_id: string;
      ycg_signed_at: string | null;
      student_signed_at: string | null;
      signed_storage_path: string | null;
      admission_confirmed_at: string | null;
    };
    if (!letter.ycg_signed_at) return { ok: false, error: 'notSignedByYcg' };
    if (!letter.student_signed_at) return { ok: false, error: 'notSignedByStudent' };
    if (!letter.signed_storage_path) return { ok: false, error: 'signedLetterMissing' };
    if (letter.admission_confirmed_at) return { ok: false, error: 'alreadyConfirmed' };

    const current = await caseStageOf(letter.application_id);
    if (!current || !canTransitionCase(current.stage, 'admission_confirmed')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const { error: writeError } = await supabase
      .from('admission_letters')
      .update({
        admission_confirmed_at: new Date().toISOString(),
        admission_confirmed_by: actorId,
      })
      .eq('id', id);
    if (writeError) return { ok: false, error: 'forbidden' };

    if (canTransition(current.application.stage, 'visa_processing')) {
      await supabase
        .from('applications')
        .update({ stage: 'visa_processing' })
        .eq('id', letter.application_id);
    }
    return { ok: true };
  },

  async signedLetterUrl(_ctx, id): Promise<SignedDocumentUrl | null> {
    const supabase = await createClient();

    // The row read is the authorization step — RLS decides visibility before
    // any URL exists.
    const { data, error } = await supabase
      .from('admission_letters')
      .select('signed_storage_path, signed_file_name, signed_mime_type')
      .eq('id', id)
      .maybeSingle();
    if (error || !data) return null;

    const row = data as {
      signed_storage_path: string | null;
      signed_file_name: string | null;
      signed_mime_type: string | null;
    };
    if (!row.signed_storage_path) return null;

    const { data: signed, error: signError } = await supabase.storage
      .from(LETTERS_BUCKET)
      .createSignedUrl(row.signed_storage_path, SIGNED_URL_TTL);
    if (signError || !signed?.signedUrl) return null;

    return {
      url: signed.signedUrl,
      expiresIn: SIGNED_URL_TTL,
      mimeType: row.signed_mime_type ?? 'application/pdf',
      fileName: row.signed_file_name ?? 'signed-admission-letter',
    };
  },

  async issue(ctx, id) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    // The raw reference is minted here, hashed, and only the hash is stored —
    // the same shape the mock uses and the same rule the schema enforces
    // (`token_hash` is the only column). The raw value reaches the operator
    // once, on the letter screen, and is never recoverable afterwards.
    const { error } = await supabase.rpc('issue_admission_letter', { letter_id: id });
    if (error) return { ok: false, error: 'forbidden' };
    return { ok: true };
  },

  async revoke(ctx, id) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const supabase = await createClient();
    const { error } = await supabase.rpc('revoke_admission_letter', { letter_id: id });
    if (error) return { ok: false, error: 'forbidden' };
    return { ok: true };
  },

  async verify(reference): Promise<PublicVerification> {
    const normalised = reference.trim().toUpperCase();
    if (!/^[A-Z0-9]{6,32}$/.test(normalised)) return { status: 'not_found' };

    const supabase = await createClient();
    // A SECURITY DEFINER function, not a table read: the anonymous caller has
    // no select policy on verification_tokens, and hashing must happen inside
    // the database so the raw reference never travels as a query filter that
    // could be logged.
    const { data, error } = await supabase.rpc('verify_admission_letter', {
      raw_reference: normalised,
    });

    if (error || !data) return { status: 'not_found' };

    const result = (Array.isArray(data) ? data[0] : data) as
      | {
          status: 'valid' | 'revoked';
          reference: string;
          student_name: string;
          program_name: string | null;
          academic_year: string | null;
          issued_at: string | null;
        }
      | undefined;

    if (!result) return { status: 'not_found' };

    return {
      status: result.status,
      reference: result.reference,
      studentName: result.student_name,
      programName: result.program_name,
      academicYear: result.academic_year,
      issuedAt: result.issued_at,
      issuer: siteConfig.name,
      university: siteConfig.university.name,
    };
  },
};


/* ==========================================================================
   THE ENROLMENT CONTRACT
   ==========================================================================

   The letter's five mutations, on a different instrument. Each one:

     1. refuses a non-admin before touching anything
     2. re-reads the AUTHORITATIVE row through PostgREST — so RLS decides
        visibility, and the values checked are the stored ones rather than
        anything the caller sent
     3. names the specific prerequisite that failed
     4. re-derives the case stage and re-checks CASE_TRANSITIONS
     5. writes

   Steps 3 and 4 are both kept, exactly as `letters` keeps them. The stage
   check answers "may a case here move there"; the column checks answer "does
   the thing this step builds on exist", which is what
   `applications_contract_order_ck` asks. A caller that skips this file still
   meets the constraint.
   ========================================================================== */

/** The workflow columns, read back before every mutation. */
const CONTRACT_COLUMNS =
  'id, student_id, reference, program_id, contract_generated_at, contract_ycg_signed_at, contract_ycg_signed_by, contract_sent_to_student_at, contract_student_signed_at, contract_confirmed_at, contract_confirmed_by, contract_signed_storage_path, contract_signed_file_name, contract_signed_mime_type';

type ContractRow = {
  id: string;
  student_id: string;
  reference: string;
  program_id: string | null;
  contract_generated_at: string | null;
  contract_ycg_signed_at: string | null;
  contract_ycg_signed_by: string | null;
  contract_sent_to_student_at: string | null;
  contract_student_signed_at: string | null;
  contract_confirmed_at: string | null;
  contract_confirmed_by: string | null;
  contract_signed_storage_path: string | null;
  contract_signed_file_name: string | null;
  contract_signed_mime_type: string | null;
};

/**
 * One read, used by every mutation below. Null when the row does not exist OR
 * when RLS hid it — the two are indistinguishable from here, which is the
 * point: a caller learns nothing about a case it may not see.
 */
async function contractRow(applicationId: string): Promise<ContractRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('applications')
    .select(CONTRACT_COLUMNS)
    .eq('id', applicationId)
    .maybeSingle();
  if (error || !data) return null;
  return data as ContractRow;
}

/** A 23514 is the ordering CHECK, and that is exactly an invalid transition. */
function contractWriteError(code: string | undefined) {
  return code === '23514' ? 'invalidTransition' : 'forbidden';
}

const contracts: ContractRepository = {
  async getForCase(ctx, applicationId) {
    const row = await contractRow(applicationId);
    if (!row) return null;

    const supabase = await createClient();
    const [{ data: studentRow }, program, passportNumber] = await Promise.all([
      supabase
        .from('students')
        .select('id, full_name, email, phone, nationality')
        .eq('id', row.student_id)
        .maybeSingle(),
      row.program_id ? programs.getById(ctx, row.program_id) : Promise.resolve(null),
      // Its own read, through the repository that owns the rule: the column is
      // revoked from `authenticated` and lives on an admin-only table.
      students.passportNumber(ctx, row.student_id),
    ]);
    if (!studentRow) return null;

    const student = studentRow as {
      id: string;
      full_name: string;
      email: string;
      phone: string | null;
      nationality: string | null;
    };

    return {
      applicationId: row.id,
      studentId: row.student_id,
      reference: row.reference,
      studentName: student.full_name,
      email: student.email,
      phone: student.phone,
      nationality: student.nationality,
      passportNumber,
      speciality: program?.name ?? null,
      generatedAt: row.contract_generated_at,
      ycgSignedAt: row.contract_ycg_signed_at,
      ycgSignedBy: row.contract_ycg_signed_by,
      sentToStudentAt: row.contract_sent_to_student_at,
      studentSignedAt: row.contract_student_signed_at,
      confirmedAt: row.contract_confirmed_at,
      confirmedBy: row.contract_confirmed_by,
      signedFileName: row.contract_signed_file_name,
      // `contract_signed_storage_path` was selected so the mutations can check
      // it; it is deliberately NOT projected. ContractDetail has no field for
      // it, so it cannot escape by accident.
    };
  },

  async generateForCase(ctx, applicationId, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const row = await contractRow(applicationId);
    if (!row) return { ok: false, error: 'notFound' };
    if (row.contract_generated_at) return { ok: false, error: 'alreadyGenerated' };

    const current = await caseStageOf(applicationId);
    if (!current || !canTransitionCase(current.stage, 'contract_generated')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const supabase = await createClient();
    const { error } = await supabase
      .from('applications')
      .update({ contract_generated_at: new Date().toISOString() })
      .eq('id', applicationId);
    void actorId;
    return error ? { ok: false, error: contractWriteError(error.code) } : { ok: true };
  },

  async signByYcg(ctx, applicationId, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const row = await contractRow(applicationId);
    if (!row) return { ok: false, error: 'notFound' };
    if (!row.contract_generated_at) return { ok: false, error: 'contractNotGenerated' };
    if (row.contract_ycg_signed_at) return { ok: false, error: 'alreadySigned' };

    const current = await caseStageOf(applicationId);
    if (!current || !canTransitionCase(current.stage, 'contract_ycg_signed')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const supabase = await createClient();
    const { error } = await supabase
      .from('applications')
      .update({
        contract_ycg_signed_at: new Date().toISOString(),
        contract_ycg_signed_by: actorId,
      })
      .eq('id', applicationId);
    return error ? { ok: false, error: contractWriteError(error.code) } : { ok: true };
  },

  async markSentToStudent(ctx, applicationId, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const row = await contractRow(applicationId);
    if (!row) return { ok: false, error: 'notFound' };
    if (!row.contract_ycg_signed_at) return { ok: false, error: 'notSignedByYcg' };
    if (row.contract_sent_to_student_at) return { ok: false, error: 'alreadySent' };

    const current = await caseStageOf(applicationId);
    if (!current || !canTransitionCase(current.stage, 'contract_sent_to_student')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const supabase = await createClient();
    const { error } = await supabase
      .from('applications')
      .update({ contract_sent_to_student_at: new Date().toISOString() })
      .eq('id', applicationId);
    void actorId;
    return error ? { ok: false, error: contractWriteError(error.code) } : { ok: true };
  },

  async recordStudentSignature(ctx, applicationId, file, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };
    if (!CONTRACT_MIME_TYPES.includes(file.mimeType)) {
      return { ok: false, error: 'unsupportedFileType' };
    }
    // The database refuses a student signature with no stored document, and so
    // does this: without bytes there is nothing to store, so there is nothing
    // to sign for.
    if (!file.bytes) return { ok: false, error: 'storageUnavailable' };

    const row = await contractRow(applicationId);
    if (!row) return { ok: false, error: 'notFound' };
    if (!row.contract_ycg_signed_at) return { ok: false, error: 'notSignedByYcg' };
    if (!row.contract_sent_to_student_at) return { ok: false, error: 'notSentToStudent' };
    if (row.contract_student_signed_at) return { ok: false, error: 'alreadySigned' };

    const current = await caseStageOf(applicationId);
    if (!current || !canTransitionCase(current.stage, 'contract_student_signed')) {
      return { ok: false, error: 'invalidTransition' };
    }

    // Deterministic key inside the private bucket, built HERE from stored
    // values. Never taken from the client, never a URL, and never returned —
    // only `signedContractUrl` ever resolves it.
    const storagePath = `${row.student_id}/${applicationId}/signed-contract`;
    const supabase = await createClient();
    const { error: uploadError } = await supabase.storage
      .from(CONTRACTS_BUCKET)
      .upload(storagePath, file.bytes, { contentType: file.mimeType, upsert: true });
    if (uploadError) return { ok: false, error: 'storageUnavailable' };

    const { error: writeError } = await supabase
      .from('applications')
      .update({
        contract_signed_storage_path: storagePath,
        contract_signed_file_name: file.fileName,
        contract_signed_mime_type: file.mimeType,
        contract_student_signed_at: new Date().toISOString(),
      })
      .eq('id', applicationId);
    void actorId;
    return writeError
      ? { ok: false, error: contractWriteError(writeError.code) }
      : { ok: true };
  },

  async confirmContract(ctx, applicationId, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const row = await contractRow(applicationId);
    if (!row) return { ok: false, error: 'notFound' };
    if (!row.contract_ycg_signed_at) return { ok: false, error: 'notSignedByYcg' };
    if (!row.contract_student_signed_at) return { ok: false, error: 'notSignedByStudent' };
    if (!row.contract_signed_storage_path) return { ok: false, error: 'signedContractMissing' };
    if (row.contract_confirmed_at) return { ok: false, error: 'alreadyConfirmed' };

    const current = await caseStageOf(applicationId);
    if (!current || !canTransitionCase(current.stage, 'contract_confirmed')) {
      return { ok: false, error: 'invalidTransition' };
    }

    const supabase = await createClient();
    const { error } = await supabase
      .from('applications')
      .update({
        contract_confirmed_at: new Date().toISOString(),
        contract_confirmed_by: actorId,
      })
      .eq('id', applicationId);
    return error ? { ok: false, error: contractWriteError(error.code) } : { ok: true };
  },

  async signedContractUrl(_ctx, applicationId): Promise<SignedDocumentUrl | null> {
    // The row read IS the authorization step — RLS decides visibility before
    // any URL exists. Same shape as `signedLetterUrl`.
    const row = await contractRow(applicationId);
    if (!row?.contract_signed_storage_path) return null;

    const supabase = await createClient();
    const { data: signed, error } = await supabase.storage
      .from(CONTRACTS_BUCKET)
      .createSignedUrl(row.contract_signed_storage_path, SIGNED_URL_TTL);
    if (error || !signed?.signedUrl) return null;

    return {
      url: signed.signedUrl,
      expiresIn: SIGNED_URL_TTL,
      mimeType: row.contract_signed_mime_type ?? 'application/pdf',
      fileName: row.contract_signed_file_name ?? 'signed-contract',
    };
  },
};

/* -------------------------------------------------------------------------- */


/* ==========================================================================
   THE PAYMENT LEDGER
   ==========================================================================

   ADMIN ONLY, at three levels that do not depend on each other:

     1. `ctx.role !== 'admin'` here, before a query is built;
     2. RLS — `payment_accounts` and `payments` have no partner policy and no
        student policy, so a non-admin token selects nothing and inserts
        nothing whatever this file does;
     3. `payments_before_insert()` and `payments_append_only`, which refuse an
        overpayment, a currency mismatch and every UPDATE or DELETE regardless
        of who is asking.

   WHY THE DASHBOARD READS APPLICATIONS AND JOINS PAYMENTS, NOT THE REVERSE

   The question the screen answers is "who has not paid", and a case with no
   account has no row in either payments table. Driving the list from
   `applications` is what makes those cases appear at all.
   ========================================================================== */

const PAYMENT_ACCOUNT_COLUMNS =
  'application_id, total_due, currency, note, opened_by, created_at, updated_at';
const PAYMENT_COLUMNS =
  'id, application_id, sequence, amount, currency, method, paid_on, reference, note, total_due_at_payment, paid_after, balance_after, recorded_at, recorded_by';

type PaymentAccountRowShape = {
  application_id: string;
  total_due: number;
  currency: string;
  note: string | null;
  opened_by: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * `numeric` reaches PostgREST as a JSON number, but the one precedent in this
 * file that touched a numeric (`commissionRate`) still coerced explicitly —
 * and money is the last place to rely on an unverified assumption. Every
 * amount read below goes through this.
 */
const money = (value: number | string | null | undefined): number =>
  value === null || value === undefined ? 0 : roundMoney(Number(value));

function toPaymentRecord(row: PaymentRow, applicationReference: string): PaymentRecord {
  return {
    id: row.id,
    applicationId: row.application_id,
    sequence: row.sequence,
    receiptNumber: receiptNumberFor(applicationReference, row.sequence),
    amount: money(row.amount),
    currency: row.currency,
    method: row.method,
    paidOn: row.paid_on,
    reference: row.reference,
    note: row.note,
    totalDueAtPayment: money(row.total_due_at_payment),
    paidAfter: money(row.paid_after),
    balanceAfter: money(row.balance_after),
    recordedAt: row.recorded_at,
  };
}

/** The account, or null. Null also when RLS hid it — indistinguishable, by design. */
async function paymentAccountRow(applicationId: string): Promise<PaymentAccountRowShape | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('payment_accounts')
    .select(PAYMENT_ACCOUNT_COLUMNS)
    .eq('application_id', applicationId)
    .maybeSingle();
  if (error || !data) return null;
  return data as PaymentAccountRowShape;
}

const payments: PaymentRepository = {
  async list(ctx, filters) {
    const { from, to, current, pageSize } = range(filters.page, filters.pageSize);
    if (ctx.role !== 'admin') return toPage<PaymentListRow>([], 0, current, pageSize);

    const supabase = await createClient();

    /* One page of applications, then ONE read of the accounts and ONE of the
       payments for exactly those ids. Three round trips whatever the page
       size, rather than two per row. */
    let query = supabase
      .from('applications')
      .select(
        'id, reference, student_id, program_id, students!inner(full_name, agency_id, agencies(name))',
        { count: 'exact' },
      );

    if (filters.search) {
      const term = sanitiseSearch(filters.search);
      if (term) {
        const ids = await studentIdsNamed(term);
        // Reference OR student name. An empty id list still has to produce a
        // valid filter, hence the impossible uuid.
        const idList = ids.length > 0 ? ids.join(',') : '00000000-0000-0000-0000-000000000000';
        query = query.or(`reference.ilike.%${term}%,student_id.in.(${idList})`);
      }
    }
    if (filters.agencyId && filters.agencyId !== 'all') {
      query = query.eq('students.agency_id', filters.agencyId);
    }

    const { data, error, count } = await query.order('created_at', { ascending: false });
    if (error || !data) return toPage<PaymentListRow>([], 0, current, pageSize);

    const applications = data as unknown as Array<{
      id: string;
      reference: string;
      student_id: string;
      program_id: string | null;
      students: { full_name: string; agency_id: string | null; agencies: { name: string } | null } | null;
    }>;
    const ids = applications.map((a) => a.id);
    if (ids.length === 0) return toPage<PaymentListRow>([], count ?? 0, current, pageSize);

    const [{ data: accountRows }, { data: paymentRows }, programSummaries] = await Promise.all([
      supabase.from('payment_accounts').select('application_id, total_due, currency').in('application_id', ids),
      supabase.from('payments').select('application_id, amount, paid_on').in('application_id', ids),
      programs.getManyByIds(
        ctx,
        [...new Set(applications.map((a) => a.program_id).filter((id): id is string => Boolean(id)))],
      ),
    ]);

    const accounts = new Map(
      ((accountRows ?? []) as Array<{ application_id: string; total_due: number; currency: string }>)
        .map((a) => [a.application_id, a]),
    );
    const byApplication = new Map<string, Array<{ amount: number; paid_on: string }>>();
    for (const row of (paymentRows ?? []) as Array<{ application_id: string; amount: number; paid_on: string }>) {
      const list = byApplication.get(row.application_id) ?? [];
      list.push(row);
      byApplication.set(row.application_id, list);
    }
    const rows: PaymentListRow[] = applications.map((application) => {
      const account = accounts.get(application.id) ?? null;
      const list = byApplication.get(application.id) ?? [];
      const totalPaid = sumAmounts(list.map((p) => money(p.amount)));
      const totalDue = account ? money(account.total_due) : null;
      const lastPaymentOn = list.length
        ? list.map((p) => p.paid_on).sort((a, b) => b.localeCompare(a))[0]!
        : null;

      return {
        applicationId: application.id,
        applicationReference: application.reference,
        studentId: application.student_id,
        studentName: application.students?.full_name ?? '—',
        agencyName: application.students?.agencies?.name ?? null,
        programName: application.program_id
          ? (programSummaries[application.program_id]?.name ?? null)
          : null,
        status: statusFor(totalDue, totalPaid),
        currency: account?.currency ?? 'USD',
        totalDue,
        totalPaid,
        remaining: remainingFor(totalDue, totalPaid),
        paymentCount: list.length,
        lastPaymentOn,
      };
    });

    /* Sorted HERE rather than in the query, because the ordering is on derived
       figures no column holds. The trade-off is stated plainly: the sort is
       within the page PostgREST returned, not across the whole table. The
       status filter below is the same — both are applied after the count, so
       `total` counts applications in scope, and the UI labels the filter
       accordingly rather than implying a filtered total. */
    const rank = { partial: 0, unpaid: 1, notConfigured: 2, paid: 3 } as const;
    const filtered = rows
      .filter((row) => !filters.status || filters.status === 'all' || row.status === filters.status)
      .sort((a, b) =>
        rank[a.status] !== rank[b.status]
          ? rank[a.status] - rank[b.status]
          : (b.remaining ?? 0) - (a.remaining ?? 0),
      );

    return toPage(filtered.slice(from, to + 1), filtered.length, current, pageSize);
  },

  async stats(ctx) {
    const empty = { accounts: 0, totalDue: 0, totalPaid: 0, remaining: 0, currency: null };
    if (ctx.role !== 'admin') return empty;

    const supabase = await createClient();
    const [{ data: accountRows }, { data: paymentRows }] = await Promise.all([
      supabase.from('payment_accounts').select('total_due, currency'),
      supabase.from('payments').select('amount'),
    ]);
    if (!accountRows) return empty;

    const accounts = accountRows as Array<{ total_due: number; currency: string }>;
    const currencies = new Set(accounts.map((a) => a.currency));
    const totalDue = sumAmounts(accounts.map((a) => money(a.total_due)));
    const totalPaid = sumAmounts(
      ((paymentRows ?? []) as Array<{ amount: number }>).map((p) => money(p.amount)),
    );

    return {
      accounts: accounts.length,
      totalDue,
      totalPaid,
      remaining: Math.max(0, roundMoney(totalDue - totalPaid)),
      currency: currencies.size === 1 ? [...currencies][0]! : null,
    };
  },

  async forCase(ctx, applicationId) {
    if (ctx.role !== 'admin') return null;

    const supabase = await createClient();
    const { data: applicationData, error } = await supabase
      .from('applications')
      .select('id, reference, program_id')
      .eq('id', applicationId)
      .maybeSingle();
    if (error || !applicationData) return null;

    const application = applicationData as { id: string; reference: string; program_id: string | null };

    const [account, { data: paymentRows }, program] = await Promise.all([
      paymentAccountRow(applicationId),
      supabase
        .from('payments')
        .select(PAYMENT_COLUMNS)
        .eq('application_id', applicationId)
        .order('sequence', { ascending: false }),
      application.program_id ? programs.getById(ctx, application.program_id) : Promise.resolve(null),
    ]);

    const rows = ((paymentRows ?? []) as unknown as PaymentRow[]).map((row) =>
      toPaymentRecord(row, application.reference),
    );
    const totalPaid = sumAmounts(rows.map((p) => p.amount));
    const totalDue = account ? money(account.total_due) : null;
    const lastPaymentOn = rows.length
      ? rows.map((p) => p.paidOn).sort((a, b) => b.localeCompare(a))[0]!
      : null;

    return {
      summary: {
        applicationId,
        status: statusFor(totalDue, totalPaid),
        currency: account?.currency ?? 'USD',
        totalDue,
        totalPaid,
        remaining: remainingFor(totalDue, totalPaid),
        paymentCount: rows.length,
        lastPaymentOn,
      },
      account: account
        ? {
            applicationId,
            totalDue: money(account.total_due),
            currency: account.currency,
            note: account.note,
            openedAt: account.created_at,
          }
        : null,
      payments: rows,
      /**
       * THE RESOLVED first-year figure, matching the mock exactly.
       *
       * `tuitionAmount` on the summary is the program's OVERRIDE and is null
       * whenever the program inherits its level's tariff — offering that would
       * tell an admin a bachelor course costs nothing. `tariff.firstYearTotal`
       * is the yearly tuition plus the one-off company fee, which is what the
       * contract charges in year one and therefore what an account is opened
       * with.
       *
       * A SUGGESTION AND NOTHING MORE. `openAccount` writes what the admin
       * confirms, and `payment_accounts.total_due` is a snapshot from that
       * moment; a later tariff edit cannot move it.
       */
      suggested: {
        totalDue: program?.tariff.firstYearTotal ?? null,
        currency: program?.tariff.tuitionCurrency ?? 'USD',
      },
    };
  },

  async openAccount(ctx, applicationId, input, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const invalid = validateAccountInput(input);
    if (invalid) return { ok: false, error: invalid };

    const supabase = await createClient();
    const { data: application } = await supabase
      .from('applications')
      .select('id')
      .eq('id', applicationId)
      .maybeSingle();
    if (!application) return { ok: false, error: 'notFound' };
    if (await paymentAccountRow(applicationId)) return { ok: false, error: 'accountExists' };

    const { error } = await supabase.from('payment_accounts').insert({
      application_id: applicationId,
      total_due: roundMoney(input.totalDue),
      currency: input.currency,
      note: input.note?.trim() || null,
      opened_by: actorId,
    });
    // 23505 is the primary key: two admins opened the same account at once.
    if (error) {
      return { ok: false, error: error.code === '23505' ? 'accountExists' : 'forbidden' };
    }
    return { ok: true };
  },

  async updateAccount(ctx, applicationId, input, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const invalid = validateAccountInput(input);
    if (invalid) return { ok: false, error: invalid };

    const account = await paymentAccountRow(applicationId);
    if (!account) return { ok: false, error: 'noAccount' };

    const supabase = await createClient();
    const { data: paymentRows } = await supabase
      .from('payments')
      .select('amount')
      .eq('application_id', applicationId);
    const totalPaid = sumAmounts(
      ((paymentRows ?? []) as Array<{ amount: number }>).map((p) => money(p.amount)),
    );

    // Named here so the caller gets a usable message; the trigger refuses both
    // again, so a caller that skips this method still cannot do either.
    if (roundMoney(input.totalDue) < totalPaid) return { ok: false, error: 'belowPaid' };
    if (totalPaid > 0 && input.currency !== account.currency) {
      return { ok: false, error: 'currencyLocked' };
    }

    const { error } = await supabase
      .from('payment_accounts')
      .update({
        total_due: roundMoney(input.totalDue),
        currency: input.currency,
        note: input.note?.trim() || null,
      })
      .eq('application_id', applicationId);
    void actorId;
    if (error) {
      return { ok: false, error: error.code === '23514' ? 'belowPaid' : 'forbidden' };
    }
    return { ok: true };
  },

  async record(ctx, applicationId, input, actorId) {
    if (ctx.role !== 'admin') return { ok: false, error: 'forbidden' };

    const amount = roundMoney(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: 'amountInvalid' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.paidOn)) return { ok: false, error: 'dateInvalid' };

    const account = await paymentAccountRow(applicationId);
    if (!account) return { ok: false, error: 'noAccount' };

    const supabase = await createClient();
    const { data: paymentRows } = await supabase
      .from('payments')
      .select('amount, sequence')
      .eq('application_id', applicationId);
    const existing = (paymentRows ?? []) as Array<{ amount: number; sequence: number }>;
    const totalPaid = sumAmounts(existing.map((p) => money(p.amount)));
    const totalDue = money(account.total_due);

    if (amount > roundMoney(totalDue - totalPaid)) return { ok: false, error: 'exceedsBalance' };

    /* The four derived columns are `not null`, so the INSERT has to carry a
       value for each — and `payments_before_insert()` then OVERWRITES all four
       from stored rows. What is sent here is a placeholder that the database
       does not trust, which is exactly the intended relationship: nothing a
       caller supplies can reach a receipt. */
    const sequence = existing.reduce((max, p) => Math.max(max, p.sequence), 0) + 1;
    const paidAfter = roundMoney(totalPaid + amount);

    const { data, error } = await supabase
      .from('payments')
      .insert({
        application_id: applicationId,
        sequence,
        amount,
        currency: account.currency,
        method: input.method,
        paid_on: input.paidOn,
        reference: input.reference?.trim() || null,
        note: input.note?.trim() || null,
        total_due_at_payment: totalDue,
        paid_after: paidAfter,
        balance_after: roundMoney(totalDue - paidAfter),
        recorded_by: actorId,
      })
      .select('id')
      .maybeSingle();

    if (error) {
      // 23514 is the overpayment or currency guard in the trigger; 23505 is the
      // unique (application_id, sequence) — two admins recorded at once, and
      // the loser should retry rather than see "unknown".
      if (error.code === '23514') return { ok: false, error: 'exceedsBalance' };
      if (error.code === '23505') return { ok: false, error: 'concurrentPayment' };
      return { ok: false, error: 'forbidden' };
    }

    return { ok: true, id: (data as { id: string } | null)?.id };
  },

  async receipt(ctx, paymentId) {
    if (ctx.role !== 'admin') return null;

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('payments')
      .select(PAYMENT_COLUMNS)
      .eq('id', paymentId)
      .maybeSingle();
    if (error || !data) return null;

    const row = data as unknown as PaymentRow;
    const { data: applicationData } = await supabase
      .from('applications')
      .select('id, reference, program_id, students!inner(full_name)')
      .eq('id', row.application_id)
      .maybeSingle();
    if (!applicationData) return null;

    const application = applicationData as unknown as {
      reference: string;
      program_id: string | null;
      students: { full_name: string } | null;
    };
    const program = application.program_id
      ? await programs.getById(ctx, application.program_id)
      : null;

    return {
      payment: toPaymentRecord(row, application.reference),
      applicationReference: application.reference,
      studentName: application.students?.full_name ?? '—',
      programName: program?.name ?? null,
    };
  },
};

/** The two rules an account's figures must satisfy. Mirrors the mock's. */
function validateAccountInput(input: PaymentAccountInput): string | null {
  if (!Number.isFinite(input.totalDue) || roundMoney(input.totalDue) <= 0) {
    return 'amountInvalid';
  }
  if (!CURRENCY_PATTERN.test(input.currency)) return 'currencyInvalid';
  return null;
}

/* -------------------------------------------------------------------------- */

/**
 * PERSONAL DATA, SCOPED BY THE DATABASE.
 *
 * Not one of these methods filters by recipient, and that is the design:
 * `notifications_select_own` is `recipient_id = auth.uid()`, so the query
 * `select * from notifications` returns exactly the caller's own rows and
 * nothing else. Adding a `.eq('recipient_id', ctx.userId)` here would look
 * like the control and would not be one — the id would come from the
 * application, and the application is the thing being checked.
 *
 * `ctx.userId` is what the MOCK needs, having no session to ask. Here it is
 * not consulted at all.
 */
const notifications: NotificationRepository = {
  async list(_ctx, limit) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('notifications')
      .select('id, type, payload, student_id, application_id, read_at, created_at')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;

    return ((data ?? []) as NotificationRow[]).map(toNotification);
  },

  async unreadCount(_ctx) {
    const supabase = await createClient();
    // `head: true` asks for the count and no rows at all — the badge needs a
    // number, and shipping the rows to produce one is how a bell becomes the
    // most expensive element on the page.
    const { count, error } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .is('read_at', null);
    if (error) throw error;
    return count ?? 0;
  },

  async markRead(_ctx, id) {
    const supabase = await createClient();
    /**
     * `read_at` is the only column `authenticated` may update — a column-level
     * GRANT, because RLS cannot restrict columns and an update policy alone
     * would also be permission to rewrite the type and the payload.
     *
     * Somebody else's id matches no row and reports success. That is not
     * laxity: an error here would confirm that the notification exists.
     */
    const { error } = await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', id)
      .is('read_at', null);
    return error ? { ok: false, error: 'forbidden' } : { ok: true };
  },

  async markAllRead(_ctx) {
    const supabase = await createClient();
    // No recipient filter, again on purpose: the policy is the filter, and it
    // cannot be persuaded to include anybody else's unread rows.
    const { error } = await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .is('read_at', null);
    return error ? { ok: false, error: 'forbidden' } : { ok: true };
  },
};

type NotificationRow = {
  id: string;
  type: NotificationType;
  payload: Record<string, string | null> | null;
  student_id: string | null;
  application_id: string | null;
  read_at: string | null;
  created_at: string;
};

const toNotification = (row: NotificationRow): AppNotification => ({
  id: row.id,
  type: row.type,
  payload: row.payload ?? {},
  studentId: row.student_id,
  applicationId: row.application_id,
  readAt: row.read_at,
  createdAt: row.created_at,
});

export const supabaseRepositories: Repositories = {
  programs,
  students,
  applications,
  documents,
  partners,
  letters,
  contracts,
  payments,
  notifications,
};

/**
 * THE ONE INTAKE, WITH TWO SQL FUNCTIONS BEHIND IT.
 *
 * `submit_application` is granted to `anon` and writes source='direct' with no
 * agency. `submit_partner_application` is granted to `authenticated`, refuses a
 * caller who is not an ACTIVE partner, and reads the agency from
 * `current_agency_id()`. Neither accepts an agency argument, so the choice of
 * FUNCTION is the choice of owner and there is no field through which a caller
 * could express a different one.
 *
 * Everything up to that call — the requirement re-check, the passport pattern,
 * the server-generated object key, the rollback of uploaded bytes — is shared,
 * because the two paths must refuse the same submissions for the same reasons.
 */
async function runSubmission(
  input: ApplicationSubmission,
  rpc: 'submit_application' | 'submit_partner_application',
): Promise<SubmissionResult> {
  /**
   * BOTH PASSPORT FACTS ARE CHECKED BEFORE A SINGLE BYTE IS UPLOADED.
   *
   * The document list and the typed number are two independent requirements
   * and each is re-checked here. The RPC checks both again and the RPC is the
   * control — but doing it here first means an applicant who is going to be
   * refused is refused BEFORE waiting out a 40 MB upload, and means the
   * bucket does not collect objects for a submission that was never going to
   * commit.
   */
  const missing = missingMandatory(input.educationBackground, input.documents);
  if (missing.length > 0) return { ok: false, error: 'documentsMissing', missing };

  const passportNumber = normalisePassportNumber(input.passportNumber ?? '');
  if (!PASSPORT_NUMBER_PATTERN.test(passportNumber)) {
    return { ok: false, error: 'passportInvalid' };
  }

  if (input.documents.some((file) => !file.bytes)) {
    return { ok: false, error: 'storageUnavailable' };
  }

  const supabase = await createClient();

  /**
   * The object key.
   *
   * There is no student id yet — it is assigned inside the transaction — so
   * the prefix is a fresh random id that the RPC then stores verbatim. It is
   * generated SERVER-SIDE: a client-chosen path is how somebody writes into
   * another student's folder.
   */
  const intakeId = crypto.randomUUID();
  const uploaded: string[] = [];

  for (const [index, file] of input.documents.entries()) {
    const storagePath = `intake/${intakeId}/${index}-${file.kind}`;
    const { error } = await supabase.storage
      .from(DOCUMENTS_BUCKET)
      .upload(storagePath, file.bytes!, { contentType: file.mimeType, upsert: false });
    if (error) {
      // The applicant gets a message they can act on; the operator needs the
      // reason. Swallowing this made a storage-policy refusal and a missing
      // bucket indistinguishable from the outside.
      console.error('[intake] document upload failed', {
        path: storagePath,
        message: error.message,
      });
      if (uploaded.length > 0) await supabase.storage.from(DOCUMENTS_BUCKET).remove(uploaded);
      return { ok: false, error: 'storageUnavailable' };
    }
    uploaded.push(storagePath);
  }

  const { data, error } = await supabase.rpc(rpc, {
    p_full_name: input.fullName.trim(),
    p_email: input.email.trim().toLowerCase(),
    p_phone: input.phone.trim(),
    p_nationality: input.nationality.toUpperCase(),
    p_city: input.city.trim(),
    p_date_of_birth: input.dateOfBirth,
    // The normalised value. The RPC normalises again — it is reachable
    // without this code path — but sending the clean one keeps what the
    // database stores identical to what this process validated.
    p_passport_number: passportNumber,
    p_education_background: input.educationBackground,
    p_program_id: input.programId,
    // Nothing here decides source, agency, stage or reference. The function
    // assigns all four.
    p_documents: input.documents.map((file, index) => ({
      kind: file.kind,
      // Non-null by construction: `uploaded` gained one entry per document
      // before this point, or the function already returned.
      storage_path: uploaded[index]!,
      file_name: file.fileName,
      size_bytes: file.sizeBytes,
      mime_type: file.mimeType,
    })),
  });

  if (error || !data) {
    // Same reasoning as the upload above: the RPC raises named errors, and
    // an unrecognised one must not vanish.
    if (error) console.error(`[intake] ${rpc} failed`, error.message);
    // The transaction rolled back, so there is nothing to unwind in the
    // database — only the bytes.
    if (uploaded.length > 0) await supabase.storage.from(DOCUMENTS_BUCKET).remove(uploaded);
    // The function raises named errors; they are mapped to the same keys the
    // mock returns so the UI reads identically on either implementation.
    const message = error?.message ?? '';
    if (message.includes('program_unavailable')) {
      return { ok: false, error: 'programUnavailable' };
    }
    if (message.includes('documents_missing')) return { ok: false, error: 'documentsMissing' };
    // The number was already validated above, so reaching this means the
    // caller bypassed that check or the two patterns have drifted. Either
    // way the applicant gets the specific message rather than 'unknown'.
    if (message.includes('passport_invalid')) return { ok: false, error: 'passportInvalid' };
    // `submit_partner_application` raises this when the caller is not an
    // active partner. The public function cannot raise it.
    if (message.includes('forbidden') || message.includes('insufficient_privilege')) {
      return { ok: false, error: 'forbidden' };
    }
    return { ok: false, error: 'unknown' };
  }

  const row = (Array.isArray(data) ? data[0] : data) as {
    student_id: string;
    application_id: string;
    reference: string;
  };

  return {
    ok: true,
    studentId: row.student_id,
    applicationId: row.application_id,
    reference: row.reference,
  };
}
