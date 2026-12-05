/**
 * PARTNER → STUDENT → ADMIN WORKFLOW — EXECUTABLE PROOF
 * =====================================================
 *
 * An agency registers its own students, uploads their documents and follows
 * the case. The admin remains the authority. Every claim below is the result
 * of a real repository call against the real mock implementation — the same
 * modules the pages import — not a reading of the code.
 *
 * WHAT THIS SUITE IS FOR
 *
 * The dangerous mistakes in this slice are not crashes, they are silent
 * successes: a student filed under the wrong agency, a document uploaded into
 * somebody else's dossier, a partner nudging a case forward. None of those
 * throws. Each one has an assertion here.
 *
 * SCOPE, STATED HONESTLY
 *
 * These are the MOCK repositories. They stand in for PostgreSQL while Supabase
 * is not configured, and they are the implementation every test and every
 * local run exercises. The database's own refusals are proved separately in
 * `supabase/tests/50_partner_intake.sql`, which runs the same properties
 * through RLS and the SECURITY DEFINER functions. Neither suite substitutes
 * for the other: this one proves the layer that runs today, that one proves
 * the layer that holds in production.
 *
 * HOW TO RUN
 *
 *   npx tsx tests/partner-workflow.ts
 *
 * Exits non-zero on any failure.
 */
import { readFileSync } from 'node:fs';
import { createTranslator } from 'use-intl';
import { mockRepositories } from '@/lib/data/mock/repositories';
import {
  MOCK_AGENCIES,
  MOCK_APPLICATIONS,
  MOCK_DOCUMENTS,
  MOCK_PROGRAMS,
  MOCK_STUDENTS,
} from '@/lib/data/mock/fixtures';
import { buildDossier } from '@/features/cases/requirements';
import { partnerNextAction } from '@/features/partners/next-action';
import { locales, type Locale } from '@/i18n/routing';
import type { ApplicationStage } from '@/types';
import type { ApplicationSubmission, RepositoryContext } from '@/lib/data/types';

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string) {
  console.log(`\n${title}`);
}

const AGENCY_A = MOCK_AGENCIES.find((a) => a.status === 'active')!;
const AGENCY_B = MOCK_AGENCIES.filter((a) => a.status === 'active')[1]!;
const AGENCY_PENDING = MOCK_AGENCIES.find((a) => a.status !== 'active')!;
const PROGRAM = MOCK_PROGRAMS.find((p) => p.is_active)!;
const CLOSED_PROGRAM = MOCK_PROGRAMS.find((p) => !p.is_active) ?? null;

const admin: RepositoryContext = { role: 'admin', agencyId: null };
const partnerA: RepositoryContext = { role: 'partner', agencyId: AGENCY_A.id };
const partnerB: RepositoryContext = { role: 'partner', agencyId: AGENCY_B.id };
const partnerPending: RepositoryContext = { role: 'partner', agencyId: AGENCY_PENDING.id };
const partnerNoAgency: RepositoryContext = { role: 'partner', agencyId: null };

/** An id in the right SHAPE that belongs to nothing. A guess, in other words. */
const GUESSED_ID = '999999-0000-4000-8000-000000000999';

const PDF = 'application/pdf';
const bytes = (size = 2048) => new Uint8Array(size);

let sequence = 0;
function submission(overrides: Partial<ApplicationSubmission> = {}): ApplicationSubmission {
  sequence += 1;
  return {
    fullName: `Test Student ${sequence}`,
    email: `student.${sequence}@example.com`,
    phone: '+21650000000',
    nationality: 'TN',
    city: 'Tunis',
    dateOfBirth: '2004-05-01',
    passportNumber: `TN${String(100000 + sequence)}`,
    educationBackground: 'first_year',
    programId: PROGRAM.id,
    documents: [
      { kind: 'passport', fileName: 'p.pdf', mimeType: PDF, sizeBytes: 1024, bytes: bytes() },
      { kind: 'photo', fileName: 'ph.pdf', mimeType: PDF, sizeBytes: 1024, bytes: bytes() },
      { kind: 'diploma', fileName: 'd.pdf', mimeType: PDF, sizeBytes: 1024, bytes: bytes() },
    ],
    ...overrides,
  };
}

async function run() {
  const repos = mockRepositories;

  /* ====================================================================== */
  section('1 · A partner files a student, and it is THEIR student');
  /* ====================================================================== */

  const created = await repos.applications.submitForAgency(partnerA, submission());
  check('partner A can submit', created.ok, !created.ok ? created.error : '');
  if (!created.ok) {
    console.log('\nCannot continue: the first submission failed.');
    process.exit(1);
  }

  const createdStudent = MOCK_STUDENTS.find((s) => s.id === created.studentId)!;
  const createdApplication = MOCK_APPLICATIONS.find((a) => a.id === created.applicationId)!;

  check('1. the student belongs to agency A', createdStudent.agency_id === AGENCY_A.id,
    String(createdStudent.agency_id));
  check("2. source is 'agency', assigned by the repository", createdStudent.source === 'agency',
    createdStudent.source);
  check('3. the stage is server-assigned, not `lead`',
    createdApplication.stage === 'documents_pending', createdApplication.stage);
  check('4. the reference is server-assigned', /^YCG-\d{4}-\d{6}$/.test(created.reference),
    created.reference);
  check('5. no profile is attached — linking a login is admin work',
    createdStudent.profile_id === null, String(createdStudent.profile_id));

  /* ---------------------------------------------------------------------- */
  section('2 · The agency cannot be expressed by the caller');
  /* ---------------------------------------------------------------------- */

  /**
   * THE FORGERY TEST.
   *
   * `ApplicationSubmission` has no `agencyId`, so a browser cannot legitimately
   * send one — but a form can post any key it likes, and a future refactor
   * could widen the type. This casts an extra property onto the input to prove
   * that even when one arrives, NOTHING reads it: ownership comes from `ctx`.
   */
  const forged = await repos.applications.submitForAgency(
    partnerA,
    { ...submission(), agencyId: AGENCY_B.id } as ApplicationSubmission,
  );
  check('6. a forged agencyId on the input is ignored', forged.ok);
  if (forged.ok) {
    const forgedStudent = MOCK_STUDENTS.find((s) => s.id === forged.studentId)!;
    check("7. the forged student is still agency A's",
      forgedStudent.agency_id === AGENCY_A.id, String(forgedStudent.agency_id));
  }

  /* ---------------------------------------------------------------------- */
  section('3 · Who may file at all');
  /* ---------------------------------------------------------------------- */

  const pendingAttempt = await repos.applications.submitForAgency(partnerPending, submission());
  check('8. a non-active agency is refused',
    !pendingAttempt.ok && pendingAttempt.error === 'forbidden',
    pendingAttempt.ok ? 'accepted' : pendingAttempt.error);

  const noAgencyAttempt = await repos.applications.submitForAgency(partnerNoAgency, submission());
  check('9. a partner with no agency is refused',
    !noAgencyAttempt.ok && noAgencyAttempt.error === 'forbidden',
    noAgencyAttempt.ok ? 'accepted' : noAgencyAttempt.error);

  const adminAttempt = await repos.applications.submitForAgency(admin, submission());
  check('10. an admin context is refused by the AGENCY path',
    !adminAttempt.ok && adminAttempt.error === 'forbidden',
    adminAttempt.ok ? 'accepted' : adminAttempt.error);

  if (CLOSED_PROGRAM) {
    const closed = await repos.applications.submitForAgency(
      partnerA,
      submission({ programId: CLOSED_PROGRAM.id }),
    );
    check('11. an unpublished program is refused',
      !closed.ok && closed.error === 'programUnavailable',
      closed.ok ? 'accepted' : closed.error);
  }

  const short = await repos.applications.submitForAgency(
    partnerA,
    submission({ documents: [{ kind: 'passport', fileName: 'p.pdf', mimeType: PDF, sizeBytes: 10, bytes: bytes(10) }] }),
  );
  check('12. an incomplete dossier is refused, by the domain list',
    !short.ok && short.error === 'documentsMissing',
    short.ok ? 'accepted' : short.error);

  const badPassport = await repos.applications.submitForAgency(
    partnerA,
    submission({ passportNumber: '!!' }),
  );
  check('13. an invalid passport number is refused',
    !badPassport.ok && badPassport.error === 'passportInvalid',
    badPassport.ok ? 'accepted' : badPassport.error);

  /* ---------------------------------------------------------------------- */
  section('4 · Who can see it afterwards');
  /* ---------------------------------------------------------------------- */

  const seenByA = await repos.students.getById(partnerA, created.studentId);
  check('14. partner A sees their own student', seenByA !== null);

  const seenByB = await repos.students.getById(partnerB, created.studentId);
  check('15. partner B cannot see it — null, not an error', seenByB === null);

  const seenByAdmin = await repos.students.getById(admin, created.studentId);
  check('16. the admin sees it', seenByAdmin !== null);

  const adminList = await repos.applications.list(admin, { page: 1, pageSize: 200 });
  check('17. it appears in the admin application list',
    adminList.items.some((a) => a.id === created.applicationId));

  const bList = await repos.students.list(partnerB, { page: 1, pageSize: 200 });
  check('18. it never appears in partner B’s list',
    !bList.items.some((s) => s.id === created.studentId));

  /**
   * FORGED FILTERS. `agencyId` is a legitimate filter for an ADMIN. A partner
   * passing one must not be able to widen their scope with it — the filter has
   * to narrow within what they may already see, never replace it.
   */
  const forgedFilter = await repos.applications.list(partnerB, {
    page: 1,
    pageSize: 200,
    agencyId: AGENCY_A.id,
  });
  check('19. applications.list ignores a partner’s forged agencyId filter',
    !forgedFilter.items.some((a) => a.id === created.applicationId));

  const forgedDocFilter = await repos.documents.list(partnerB, {
    page: 1,
    pageSize: 200,
    agencyId: AGENCY_A.id,
  });
  const aDocumentIds = new Set(
    MOCK_DOCUMENTS.filter((d) => {
      const student = MOCK_STUDENTS.find((s) => s.id === d.student_id);
      return student?.agency_id === AGENCY_A.id;
    }).map((d) => d.id),
  );
  check('20. documents.list ignores a partner’s forged agencyId filter',
    !forgedDocFilter.items.some((d) => aDocumentIds.has(d.id)));

  /* ---------------------------------------------------------------------- */
  section('5 · Uploading a document to an existing student');
  /* ---------------------------------------------------------------------- */

  const upload = await repos.documents.upload(partnerA, {
    studentId: created.studentId,
    kind: 'transcript',
    fileName: 'transcript.pdf',
    mimeType: PDF,
    sizeBytes: 4096,
    bytes: bytes(4096),
  });
  check('21. partner A can upload to their own student', upload.ok, upload.error ?? '');

  const uploaded = MOCK_DOCUMENTS.find((d) => d.id === upload.id);
  check('22. the upload lands `pending`, never approved', uploaded?.status === 'pending',
    uploaded?.status ?? 'missing');
  check('23. the storage path is built server-side from the student id',
    uploaded?.storage_path.startsWith(`${created.studentId}/`) === true,
    uploaded?.storage_path ?? '');
  check('24. no reviewer and no rejection reason are set',
    uploaded?.reviewed_by === null && uploaded?.rejection_reason === null);

  const crossUpload = await repos.documents.upload(partnerB, {
    studentId: created.studentId,
    kind: 'photo',
    fileName: 'photo.pdf',
    mimeType: PDF,
    sizeBytes: 1024,
    bytes: bytes(),
  });
  check('25. partner B cannot upload into partner A’s student',
    !crossUpload.ok && crossUpload.error === 'notFound',
    crossUpload.ok ? 'accepted' : crossUpload.error);

  const guessedUpload = await repos.documents.upload(partnerA, {
    studentId: GUESSED_ID,
    kind: 'photo',
    fileName: 'photo.pdf',
    mimeType: PDF,
    sizeBytes: 1024,
    bytes: bytes(),
  });
  check('26. a guessed student id is refused identically — `notFound`',
    !guessedUpload.ok && guessedUpload.error === 'notFound',
    guessedUpload.ok ? 'accepted' : guessedUpload.error);

  const badType = await repos.documents.upload(partnerA, {
    studentId: created.studentId,
    kind: 'photo',
    fileName: 'photo.exe',
    mimeType: 'application/x-msdownload',
    sizeBytes: 1024,
    bytes: bytes(),
  });
  check('27. an unsupported file type is refused',
    !badType.ok && badType.error === 'unsupportedFileType',
    badType.ok ? 'accepted' : badType.error);

  const emptyUpload = await repos.documents.upload(partnerA, {
    studentId: created.studentId,
    kind: 'photo',
    fileName: 'photo.pdf',
    mimeType: PDF,
    sizeBytes: 0,
    bytes: new Uint8Array(),
  });
  check('28. an empty file is refused',
    !emptyUpload.ok && emptyUpload.error === 'emptyFile',
    emptyUpload.ok ? 'accepted' : emptyUpload.error);

  const hugeUpload = await repos.documents.upload(partnerA, {
    studentId: created.studentId,
    kind: 'photo',
    fileName: 'photo.pdf',
    mimeType: PDF,
    sizeBytes: 50 * 1024 * 1024,
    bytes: bytes(1024),
  });
  check('29. an oversized file is refused',
    !hugeUpload.ok && hugeUpload.error === 'fileTooLarge',
    hugeUpload.ok ? 'accepted' : hugeUpload.error);

  /* ---------------------------------------------------------------------- */
  section('6 · Review is the admin’s, and its result reaches the partner');
  /* ---------------------------------------------------------------------- */

  const selfReview = await repos.documents.review(
    partnerA,
    upload.id!,
    { status: 'approved' },
    'partner-user',
  );
  check('30. a partner cannot approve their own document',
    !selfReview.ok && selfReview.error === 'forbidden',
    selfReview.ok ? 'accepted' : selfReview.error);

  const rejection = await repos.documents.review(
    admin,
    upload.id!,
    { status: 'rejected', rejectionReason: 'The top edge is cut off — please re-scan.' },
    'admin-user',
  );
  check('31. the admin can reject it', rejection.ok, rejection.error ?? '');

  const partnerViewAfterRejection = await repos.documents.listByStudent(
    partnerA,
    created.studentId,
  );
  const rejected = partnerViewAfterRejection.find((d) => d.id === upload.id);
  check('32. the partner sees the rejected status', rejected?.status === 'rejected',
    rejected?.status ?? 'missing');
  check('33. the partner sees WHY — the reason, not just the verdict',
    (rejected?.rejection_reason ?? '').length > 0);

  /* ---------------------------------------------------------------------- */
  section('7 · Replacing a rejected document');
  /* ---------------------------------------------------------------------- */

  const replacement = await repos.documents.upload(partnerA, {
    studentId: created.studentId,
    kind: 'transcript',
    fileName: 'transcript-v2.pdf',
    mimeType: PDF,
    sizeBytes: 5120,
    bytes: bytes(5120),
  });
  check('34. the replacement is accepted', replacement.ok, replacement.error ?? '');
  check('35. it is an INSERT — the rejected row still exists',
    MOCK_DOCUMENTS.some((d) => d.id === upload.id && d.status === 'rejected'));

  const afterReplacement = await repos.documents.listByStudent(partnerA, created.studentId);
  const dossier = buildDossier(afterReplacement, 'transfer');
  const transcriptSlot = dossier.slots.find((s) => s.kind === 'transcript');
  check('36. the checklist shows the NEWEST document for the slot',
    transcriptSlot?.documentId === replacement.id,
    String(transcriptSlot?.documentId));
  check('37. and that slot reads `pending` again, not `rejected`',
    transcriptSlot?.status === 'pending', String(transcriptSlot?.status));

  /* ---------------------------------------------------------------------- */
  section('8 · Everything else stays with the admin');
  /* ---------------------------------------------------------------------- */

  const advance = await repos.applications.advanceStage(
    partnerA,
    created.applicationId,
    'under_review',
    'partner-user',
  );
  check('38. a partner cannot advance a stage', !advance.ok && advance.error === 'forbidden',
    advance.ok ? 'accepted' : advance.error);

  const admit = await repos.applications.decideAdmission(
    partnerA,
    created.applicationId,
    { type: 'admit' },
    'partner-user',
  );
  check('39. a partner cannot admit a student', !admit.ok && admit.error === 'forbidden',
    admit.ok ? 'accepted' : admit.error);

  const travel = await repos.applications.advanceTravel(
    partnerA,
    created.applicationId,
    'start_preparation',
    'partner-user',
  );
  check('40. a partner cannot open travel', !travel.ok && travel.error === 'forbidden',
    travel.ok ? 'accepted' : travel.error);

  const letter = await repos.letters.createForApplication(
    partnerA,
    created.applicationId,
    'partner-user',
  );
  check('41. a partner cannot create an admission letter',
    !letter.ok && letter.error === 'forbidden', letter.ok ? 'accepted' : letter.error);

  /**
   * THE CONTRACT IS SCOPED, NOT HIDDEN — and that is the pre-existing design,
   * in both the mock and Supabase: the contract columns live on
   * `applications`, which a partner may already read for their own agency. So
   * the assertion is not "null"; it is that the SENSITIVE parts are absent and
   * that nothing about it can be changed.
   */
  const contract = await repos.contracts.getForCase(partnerA, created.applicationId);
  check('42. a partner reading their own case gets no passport number',
    contract !== null && contract.passportNumber === null,
    String(contract?.passportNumber));
  check('43. and no signed-contract storage path exists on the shape',
    contract !== null && !('signedStoragePath' in contract));

  const contractWrite = await repos.contracts.generateForCase(
    partnerA,
    created.applicationId,
    'partner-user',
  );
  check('44. a partner cannot generate a contract',
    !contractWrite.ok && contractWrite.error === 'forbidden',
    contractWrite.ok ? 'accepted' : contractWrite.error);

  const payments = await repos.payments.forCase(partnerA, created.applicationId);
  check('45. a partner reads no payment record', payments === null);

  const paymentStats = await repos.payments.stats(partnerA);
  check('46. every payment figure is zero for a partner',
    paymentStats.accounts === 0 &&
      paymentStats.totalDue === 0 &&
      paymentStats.totalPaid === 0 &&
      paymentStats.remaining === 0,
    JSON.stringify(paymentStats));

  const paymentList = await repos.payments.list(partnerA, { page: 1, pageSize: 50 });
  check('47. and the payment list is empty', paymentList.items.length === 0);

  const passport = await repos.students.passportNumber(partnerA, created.studentId);
  check('48. a partner cannot read the passport number of their own student',
    passport === null, String(passport));

  /* ---------------------------------------------------------------------- */
  section('9 · Document summaries agree with what is visible');
  /* ---------------------------------------------------------------------- */

  const summary = await repos.documents.summaryByStudent(partnerA, [
    created.studentId,
    GUESSED_ID,
  ]);
  check('49. a visible student always has a record, even at zero',
    summary[created.studentId] !== undefined);
  check('50. an invisible id gets NO record — absent, not zeroed',
    summary[GUESSED_ID] === undefined);
  check('51. the counts match the documents the partner can list',
    summary[created.studentId]!.total === afterReplacement.length,
    `${summary[created.studentId]!.total} vs ${afterReplacement.length}`);

  const dossiers = await repos.documents.dossierByStudent(partnerA, [
    created.studentId,
    GUESSED_ID,
  ]);
  check('52. the batched checklist covers a visible student',
    dossiers[created.studentId] !== undefined);
  check('53. and never a guessed one', dossiers[GUESSED_ID] === undefined);
  check('54. its slots are the canonical checklist, not a copy',
    JSON.stringify(dossiers[created.studentId]) ===
      JSON.stringify(buildDossier(afterReplacement, 'first_year')));

  const crossDossier = await repos.documents.dossierByStudent(partnerB, [created.studentId]);
  check('55. partner B gets nothing for partner A’s student',
    Object.keys(crossDossier).length === 0);

  /* ---------------------------------------------------------------------- */
  section('10 · No regression in the public path');
  /* ---------------------------------------------------------------------- */

  const publicSubmission = await repos.applications.submitApplication(submission());
  check('56. the anonymous intake still works', publicSubmission.ok,
    !publicSubmission.ok ? publicSubmission.error : '');
  if (publicSubmission.ok) {
    const publicStudent = MOCK_STUDENTS.find((s) => s.id === publicSubmission.studentId)!;
    check("57. and it is still 'direct' with NO agency",
      publicStudent.source === 'direct' && publicStudent.agency_id === null,
      `${publicStudent.source}/${publicStudent.agency_id}`);
  }

  /* ---------------------------------------------------------------------- */
  section('11 · Every partner string renders, in all four locales');
  /* ---------------------------------------------------------------------- */

  /**
   * NOT A KEY-PARITY CHECK. Parity proves the four catalogues carry the same
   * keys; this proves each one actually FORMATS — an ICU plural missing the
   * Arabic `few` category, or a translation that dropped `{count}`, passes
   * parity and then throws at render time, in front of the user.
   *
   * Every action the projection can produce is rendered, with the values it
   * carries, in every locale, with `onError` counted as a failure.
   */
  const MESSAGES = Object.fromEntries(
    locales.map((l) => [l, JSON.parse(readFileSync(`messages/${l}.json`, 'utf8'))]),
  ) as Record<Locale, Record<string, unknown>>;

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

  // Counts chosen to hit every plural category some locale distinguishes:
  // Arabic uses zero/one/two/few/many/other, Russian one/few/many.
  const COUNTS = [0, 1, 2, 3, 5, 11, 21, 100];

  let renderFailures = 0;
  for (const locale of locales) {
    const create = createTranslator as unknown as (
      config: Record<string, unknown>,
    ) => (key: string, values?: Record<string, string | number>) => string;
    const tp = create({
      locale,
      messages: MESSAGES[locale],
      namespace: 'partner',
      onError: (error: unknown) => {
        renderFailures += 1;
        console.log(`    ${locale}: ${String(error)}`);
      },
    });

    for (const stage of STAGES) {
      for (const count of COUNTS) {
        for (const facts of [
          { missing: count, rejected: 0, pending: 0 },
          { missing: 0, rejected: count, pending: 0 },
          { missing: 0, rejected: 0, pending: count },
        ]) {
          const action = partnerNextAction(stage, facts);
          const text = tp(`nextAction.${action.key}`, action.values);
          if (!text || text.includes('nextAction.')) {
            renderFailures += 1;
            console.log(`    ${locale}: nextAction.${action.key} did not render`);
          }
        }
      }
    }

    // The strings the new screens add, with the values their call sites pass.
    const SCREEN_KEYS: [string, Record<string, number> | undefined][] = [
      ['intake.title', undefined],
      ['intake.cta', undefined],
      ['intake.errors.tooLarge', { max: 10 }],
      ['intake.errors.noAgency', undefined],
      ['intake.errors.forbidden', undefined],
      ['intake.success.openStudent', undefined],
      ['intake.success.addAnother', undefined],
      ['dossier.title', undefined],
      ['dossier.hint', { max: 10 }],
      ['dossier.approved', undefined],
      ['dossier.pending', undefined],
      ['dossier.rejected', undefined],
      ['dossier.missing', undefined],
      ['columns.nextAction', undefined],
      ['students.continueCta', undefined],
      ['metrics.needsAttention', undefined],
      ['metrics.underReview', undefined],
      ['metrics.admitted', undefined],
      ['dashboard.attention', undefined],
      ['dashboard.attentionCapped', { limit: 200 }],
      ['documents.outstandingTitle', undefined],
      ['documents.outstandingCount', { count: 3 }],
      ['documents.outstandingMore', { count: 4 }],
      ['documents.uploadNotice', undefined],
    ];
    for (const [key, values] of SCREEN_KEYS) {
      const text = tp(key, values);
      if (!text || text.includes(key)) {
        renderFailures += 1;
        console.log(`    ${locale}: ${key} did not render`);
      }
    }
  }

  check('58. every partner message formats in en/fr/ar/ru', renderFailures === 0,
    `${renderFailures} failures`);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
