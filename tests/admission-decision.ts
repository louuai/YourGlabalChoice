/**
 * ADMISSION DECISION, EDUCATION BACKGROUND, PROGRAM REPOSITORY
 * ===========================================================
 *
 * Everything here runs the REAL mock repositories. No stubs, no hand-built
 * arguments standing in for stored records — a decision is asserted by calling
 * `decideAdmission` and then reading the fixture back.
 *
 * WHY THAT MATTERS FOR THIS PARTICULAR FEATURE
 *
 * The rule under test is "an admin must not be able to admit a student whose
 * dossier is incomplete". A test that checked the button's disabled state
 * would be testing the courtesy, not the control. The only evidence that
 * counts is a repository call that was refused.
 *
 * ORDER IS SIGNIFICANT. The fixtures are mutable module state, so each
 * decision is made against a different case: w16 is admitted, w06 is rejected,
 * w17 is asked for more information. Re-running a decision on an already
 * decided case is itself one of the assertions.
 *
 * Run:  npx tsx tests/admission-decision.ts
 */
import { mockRepositories } from '@/lib/data/mock/repositories';
import {
  MOCK_APPLICATIONS,
  MOCK_DOCUMENTS,
  MOCK_EVENTS,
  MOCK_LETTERS,
  MOCK_PROGRAMS,
  MOCK_STUDENTS,
} from '@/lib/data/mock/fixtures';
import type { RepositoryContext } from '@/lib/data/types';
import {
  nextActionFor,
  resolveCaseStage,
  type CaseInputs,
} from '@/features/cases/lifecycle';
import { buildDossier, resolveEducationBackground } from '@/features/cases/requirements';
import { siteConfig } from '@/config/site';
import type { Application } from '@/types';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) {
    pass += 1;
    console.log(`  PASS  ${name}`);
  } else {
    fail += 1;
    console.log(
      `  FAIL  ${name}\n        got  ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`,
    );
  }
}

const admin: RepositoryContext = { role: 'admin', agencyId: null };
const ADMIN_ID = '11110000-0000-4000-8000-000000000001';

/** Workflow fixtures are addressed by their showcase key, via the student email. */
function caseFor(key: string): Application {
  const student = MOCK_STUDENTS.find((s) => s.email === `${key}@example.test`);
  if (!student) throw new Error(`no fixture student for ${key}`);
  const application = MOCK_APPLICATIONS.find((a) => a.student_id === student.id);
  if (!application) throw new Error(`no fixture application for ${key}`);
  return application;
}

/** The case stage as the page computes it — same functions, same inputs. */
function stageOf(application: Application) {
  const documents = MOCK_DOCUMENTS.filter((d) => d.student_id === application.student_id);
  const letter = MOCK_LETTERS.find((l) => l.application_id === application.id) ?? null;
  const dossier = buildDossier(
    documents,
    resolveEducationBackground(application.education_background, documents),
  );
  const inputs: CaseInputs = {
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
  };
  const stage = resolveCaseStage(inputs, application.case_stage_override);
  return { stage, dossier, action: nextActionFor(stage, inputs) };
}

const LONG_REASON = 'The diploma could not be authenticated by the issuing authority.';

async function main() {
  const repos = mockRepositories;

  /* ---- program repository ------------------------------------------------ */
  console.log('\nProgram repository');
  const active = MOCK_PROGRAMS.find((p) => p.is_active)!;
  const inactive = MOCK_PROGRAMS.find((p) => !p.is_active)!;

  const partnerAgencyId = MOCK_STUDENTS.find((s) => s.agency_id)!.agency_id!;
  const partner: RepositoryContext = { role: 'partner', agencyId: partnerAgencyId };

  /**
   * THE REGRESSION THIS BLOCK EXISTS FOR.
   *
   * This used to assert `admin sees the whole catalogue` — that `list` returned
   * withdrawn programs to an admin, mirroring what RLS does (`programs_select_
   * admin` ORs with `programs_select_public`). The mock and the Supabase
   * repository agreed, so the suite was green, and the product was still wrong:
   * the landing page, `/programs` and `/apply` all call `list` and all render
   * for whoever is logged in. An admin who withdrew a program and refreshed the
   * landing page found it still on sale — and only the admin, which is the
   * worst split possible, because the person verifying the change is the one
   * the system lies to.
   *
   * `list` is the PUBLISHED CATALOGUE. It answers "what is on sale", which does
   * not depend on who is asking. Reading permission is a separate question and
   * still belongs to `getById`.
   */
  const adminPrograms = await repos.programs.list(admin);
  check(
    'list returns only published programs — to an admin too',
    adminPrograms.map((p) => p.id),
    [active.id],
  );
  check(
    'so an admin browsing the public site sees what a visitor sees',
    adminPrograms.map((p) => p.id),
    (await repos.programs.list(partner)).map((p) => p.id),
  );
  check('and a withdrawn program is on sale nowhere', adminPrograms.some((p) => !p.isActive), false);

  check(
    'an unpublished program is invisible to a partner even by id',
    await repos.programs.getById(partner, inactive.id),
    null,
  );
  check(
    'an admin can still read an unpublished program by id — history stays readable',
    (await repos.programs.getById(admin, inactive.id))?.isActive,
    false,
  );
  check(
    'and the admin catalogue screen still shows every program',
    (await repos.programs.listForAdmin(admin)).length,
    MOCK_PROGRAMS.length,
  );

  const summary = (await repos.programs.getById(admin, active.id))!;
  check('program name', summary.name, active.name);
  check('institution comes from the organisation, not a column', summary.university,
    siteConfig.university.name);
  check('city', summary.city, siteConfig.university.city);
  check('country', summary.country, siteConfig.university.country);
  check('availability is exposed', summary.isActive, true);

  /**
   * `slug` and `description` USED to be excluded as public-site-only fields.
   * They are part of the projection now, and legitimately: the admin
   * catalogue edits the slug (it appears in public links) and the landing page
   * renders the description. Excluding them would mean a second program shape.
   *
   * What still has to hold is that this is a VIEW MODEL and not a database
   * row — every key is camelCase, so no raw column can arrive here unnoticed.
   */
  const rawColumns = Object.keys(summary).filter((key) => key.includes('_'));
  check('the projection carries no raw database columns', rawColumns, []);
  check('and it does expose what the admin catalogue edits',
    ['slug', 'description', 'imageUrl', 'position'].filter((k) => !(k in summary)), []);

  const many = await repos.programs.getManyByIds(admin, [active.id, inactive.id, 'nope']);
  check('batched read returns what resolves', Object.keys(many).sort(),
    [active.id, inactive.id].sort());
  check('and nothing for an id that does not', many['nope'], undefined);
  check('an empty batch is an empty map', await repos.programs.getManyByIds(admin, []), {});

  /* ---- the case is attached to a program --------------------------------- */
  console.log('\nProgram on the case');
  const w06 = caseFor('w06');
  check('the application carries a program id', typeof w06.program_id, 'string');
  check(
    'and it resolves through the repository',
    (await repos.programs.getById(admin, w06.program_id!))?.name,
    active.name,
  );

  /* ---- who may decide ---------------------------------------------------- */
  console.log('\nAuthorisation');
  check(
    'a partner cannot decide an admission',
    (await repos.applications.decideAdmission(partner, w06.id, { type: 'admit' }, 'partner-id'))
      .error,
    'forbidden',
  );
  check(
    'an unknown application is notFound',
    (await repos.applications.decideAdmission(admin, 'no-such-id', { type: 'admit' }, ADMIN_ID))
      .error,
    'notFound',
  );

  /* ---- the decision is only available at admission_review ---------------- */
  console.log('\nOnly from admission_review');
  check('w06 is at admission review', stageOf(w06).stage, 'admission_review');

  const lead = caseFor('w01');
  check('a lead is not at admission review', stageOf(lead).stage, 'new_lead');
  for (const decision of [
    { type: 'admit' as const },
    { type: 'reject' as const, reason: LONG_REASON },
    { type: 'request_information' as const, note: LONG_REASON },
  ]) {
    check(
      `a lead refuses ${decision.type}`,
      (await repos.applications.decideAdmission(admin, lead.id, decision, ADMIN_ID)).error,
      'notInAdmissionReview',
    );
  }

  const alreadyAdmitted = caseFor('w07');
  check('an admitted case is past the decision', stageOf(alreadyAdmitted).stage, 'admitted');
  check(
    'and refuses a second one',
    (await repos.applications.decideAdmission(admin, alreadyAdmitted.id, { type: 'admit' }, ADMIN_ID))
      .error,
    'notInAdmissionReview',
  );

  const rejected = caseFor('w14');
  check(
    'a rejected case refuses everything',
    (await repos.applications.decideAdmission(admin, rejected.id, { type: 'admit' }, ADMIN_ID)).error,
    'notInAdmissionReview',
  );

  /* ---- THE GATE: an incomplete dossier cannot be admitted ---------------- */
  console.log('\nThe dossier gate');
  const incompleteTransfer = caseFor('w17');
  const before = stageOf(incompleteTransfer);
  check('the incomplete transfer sits at admission review', before.stage, 'admission_review');
  check('its stated background is transfer', incompleteTransfer.education_background, 'transfer');
  check('its dossier is NOT complete', before.dossier.complete, false);
  check('two mandatory transfer documents are outstanding', before.dossier.missingRequired, 2);

  const blocked = await repos.applications.decideAdmission(
    admin,
    incompleteTransfer.id,
    { type: 'admit' },
    ADMIN_ID,
  );
  check('admitting it is refused by the repository', blocked, {
    ok: false,
    error: 'dossierIncomplete',
  });
  check('and nothing moved', incompleteTransfer.stage, 'under_review');
  check('no decision was stamped', incompleteTransfer.decided_at, null);
  check('the case stage is unchanged', stageOf(incompleteTransfer).stage, 'admission_review');

  /* ---- free text minimums ------------------------------------------------ */
  console.log('\nA decision the student cannot act on is not a decision');
  check(
    'a rejection under 10 characters is refused',
    (await repos.applications.decideAdmission(
      admin,
      incompleteTransfer.id,
      { type: 'reject', reason: 'too short' },
      ADMIN_ID,
    )).error,
    'reasonRequired',
  );
  check(
    'an information request under 10 characters is refused',
    (await repos.applications.decideAdmission(
      admin,
      incompleteTransfer.id,
      { type: 'request_information', note: '  bad  ' },
      ADMIN_ID,
    )).error,
    'reasonRequired',
  );
  check(
    'an over-long reason is refused',
    (await repos.applications.decideAdmission(
      admin,
      incompleteTransfer.id,
      { type: 'reject', reason: 'x'.repeat(501) },
      ADMIN_ID,
    )).error,
    'invalidInput',
  );
  check('none of that changed the case', incompleteTransfer.stage, 'under_review');

  /* ---- request additional information ------------------------------------ */
  console.log('\nRequest additional information — recoverable, not a rejection');
  const NOTE = 'Please upload the transcript and the previous university records.';
  const requested = await repos.applications.decideAdmission(
    admin,
    incompleteTransfer.id,
    { type: 'request_information', note: NOTE },
    ADMIN_ID,
  );
  check('the request succeeds', requested, { ok: true });
  check('the academic stage is untouched', incompleteTransfer.stage, 'under_review');
  check('the case is not rejected', stageOf(incompleteTransfer).stage !== 'rejected', true);
  check(
    'the case stage becomes additional_information_required',
    stageOf(incompleteTransfer).stage,
    'additional_information_required',
  );
  check('the note is stored', incompleteTransfer.case_override_note, NOTE);
  check('with a timestamp', typeof incompleteTransfer.case_override_at, 'string');
  check('no admission decision was stamped', incompleteTransfer.decided_at, null);
  check(
    'and the next action says we are waiting on the student',
    stageOf(incompleteTransfer).action.key,
    'awaitingInformation',
  );
  check(
    'the case is no longer at the decision, so a second one is refused',
    (await repos.applications.decideAdmission(admin, incompleteTransfer.id, { type: 'admit' }, ADMIN_ID))
      .error,
    'notInAdmissionReview',
  );

  /* ---- admit ------------------------------------------------------------- */
  console.log('\nAdmit');
  const completeTransfer = caseFor('w16');
  const beforeAdmit = stageOf(completeTransfer);
  check('it is at admission review', beforeAdmit.stage, 'admission_review');
  check('its background is transfer', completeTransfer.education_background, 'transfer');
  check('its transfer dossier IS complete', beforeAdmit.dossier.complete, true);
  // Five: passport, photo, diploma, transcript, university records. The typed
  // passport number did NOT replace the scan — the dossier requires both.
  check('a transfer requires five documents', beforeAdmit.dossier.required, 5);

  const eventsBefore = MOCK_EVENTS.length;
  const admitted = await repos.applications.decideAdmission(
    admin,
    completeTransfer.id,
    { type: 'admit' },
    ADMIN_ID,
  );
  check('the admission succeeds', admitted, { ok: true });
  check('the academic stage advances', completeTransfer.stage, 'admitted');
  check('the decision is timestamped', typeof completeTransfer.decided_at, 'string');
  check('the mid-review override is cleared', completeTransfer.case_stage_override, null);
  check('the case stage is now admitted', stageOf(completeTransfer).stage, 'admitted');
  check(
    'and the next operational step is the admission letter',
    stageOf(completeTransfer).action.key,
    'generateLetter',
  );

  const event = MOCK_EVENTS[MOCK_EVENTS.length - 1]!;
  check('one timeline row was appended', MOCK_EVENTS.length - eventsBefore, 1);
  check('on the right application', event.application_id, completeTransfer.id);
  check('recording the stage', event.stage, 'admitted');
  check('and the actor', event.actor_id, ADMIN_ID);
  check(
    'the denormalised student status follows',
    MOCK_STUDENTS.find((s) => s.id === completeTransfer.student_id)?.status,
    'admitted',
  );

  /* ---- reject ------------------------------------------------------------ */
  console.log('\nReject — terminal');
  const toReject = caseFor('w06');
  check('it is at admission review', stageOf(toReject).stage, 'admission_review');
  const rejectResult = await repos.applications.decideAdmission(
    admin,
    toReject.id,
    { type: 'reject', reason: LONG_REASON },
    ADMIN_ID,
  );
  check('the rejection succeeds', rejectResult, { ok: true });
  check('the academic stage is rejected', toReject.stage, 'rejected');
  check('the decision is timestamped', typeof toReject.decided_at, 'string');
  check('the case stage is rejected', stageOf(toReject).stage, 'rejected');
  check('which is a blocked, terminal state', stageOf(toReject).action.tone, 'blocked');

  const rejectionEvent = MOCK_EVENTS[MOCK_EVENTS.length - 1]!;
  check('the reason is kept on the timeline row', rejectionEvent.note, LONG_REASON);
  check('with the actor', rejectionEvent.actor_id, ADMIN_ID);
  check(
    'a rejected case accepts nothing further',
    (await repos.applications.decideAdmission(admin, toReject.id, { type: 'admit' }, ADMIN_ID)).error,
    'notInAdmissionReview',
  );

  /* ---- isolation survived the mutations ---------------------------------- */
  console.log('\nAgency isolation still holds after decisions');
  const otherAgency = MOCK_STUDENTS.find(
    (s) => s.agency_id && s.agency_id !== partnerAgencyId,
  )!.agency_id!;
  const otherPartner: RepositoryContext = { role: 'partner', agencyId: otherAgency };

  const visible = await repos.applications.listByStudent(otherPartner, completeTransfer.student_id);
  const belongs =
    MOCK_STUDENTS.find((s) => s.id === completeTransfer.student_id)?.agency_id === otherAgency;
  check(
    'a decided application is visible only to the agency that owns the student',
    visible.length > 0,
    belongs,
  );
  check(
    'a partner cannot read another agency student at all',
    (await repos.students.getById(otherPartner, toReject.student_id)) === null,
    MOCK_STUDENTS.find((s) => s.id === toReject.student_id)?.agency_id !== otherAgency,
  );

  console.log(`\n  passed=${pass} failed=${fail}\n`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
