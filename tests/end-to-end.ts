/**
 * ONE CONNECTED WORKFLOW
 * ======================
 *
 * A student submits an application on the public site, and an admin drives it
 * all the way to arrival. Twenty-two steps, one case, real mock repositories.
 *
 * WHY THIS TEST EXISTS SEPARATELY FROM THE OTHERS
 *
 * Every other suite proves a feature in isolation. This one proves they are
 * the SAME system: that the documents the student was asked for are the
 * documents the admin's checklist counts, that the case the intake created is
 * the case the workspace opens, and that the stage the student's submission
 * lands in is the stage the admin queue shows.
 *
 * Those are the joins that break silently. A feature test cannot see them.
 *
 * Run:  npx tsx tests/end-to-end.ts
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
import type { ApplicationSubmission, RepositoryContext } from '@/lib/data/types';
import { nextActionFor, resolveCaseStage, type CaseStage } from '@/features/cases/lifecycle';
import { buildDossier, resolveEducationBackground } from '@/features/cases/requirements';
import {
  intakeFields,
  intakePersonalSchema,
  intakeSchema,
  mandatoryKindsFor,
  requirementsFor,
} from '@/features/applications/intake';
import {
  COUNTRIES,
  DIAL_BY_CODE,
  countriesForLocale,
  countryName,
} from '@/config/countries';
import type { Application, DocumentKind } from '@/types';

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
/** What the public /apply page uses: no agency, so it can see nothing private. */
const anonymous: RepositoryContext = { role: 'partner', agencyId: null };
const ADMIN_ID = '11110000-0000-4000-8000-000000000001';

const file = (kind: DocumentKind) => ({
  kind,
  fileName: `${kind}.pdf`,
  mimeType: 'application/pdf',
  sizeBytes: 90_000,
  bytes: new Uint8Array([1, 2, 3]),
});

function stageOf(application: Application): CaseStage {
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

const dossierOf = (application: Application) => {
  const documents = MOCK_DOCUMENTS.filter((d) => d.student_id === application.student_id);
  return buildDossier(
    documents,
    resolveEducationBackground(application.education_background, documents),
  );
};

async function main() {
  const repos = mockRepositories;

  /* ==== 1-2. the student opens /apply and sees the catalogue ============= */
  console.log('\nStudent — the application form');

  const offered = await repos.programs.list(anonymous);
  check('the public form is offered only published programs', offered.every((p) => p.isActive), true);
  check('and at least one is open', offered.length > 0, true);

  const inactive = MOCK_PROGRAMS.find((p) => !p.is_active)!;
  check(
    'an unpublished program is not offered',
    offered.some((p) => p.id === inactive.id),
    false,
  );

  const program = offered[0]!;
  check('the program carries the institution and the place',
    Boolean(program.university && program.city && program.country), true);

  /* ==== 3. the requirements the student is shown ========================= */
  // THE JOIN THAT MATTERS: the wizard renders `requirementsFor(background)`,
  // and the admin checklist is built by `buildDossier` from the same list.
  const firstYearSlots = requirementsFor('first_year').map((r) => r.kind);
  const transferSlots = requirementsFor('transfer').map((r) => r.kind);
  // The passport is a slot AND a typed number. Two facts, not one.
  check('a first-year applicant is shown four slots', firstYearSlots.length, 4);
  check('a transfer applicant is shown two more', transferSlots.length - firstYearSlots.length, 2);
  check('and those two are the transfer documents',
    transferSlots.filter((k) => !firstYearSlots.includes(k)),
    ['transcript', 'university_records']);
  check('three of the first-year slots are mandatory', mandatoryKindsFor('first_year').length, 3);
  check('and the passport is one of them',
    mandatoryKindsFor('first_year').includes('passport' as never), true);
  check('the passport leads the checklist', firstYearSlots[0], 'passport');
  check('a transfer must supply the passport too',
    mandatoryKindsFor('transfer').includes('passport' as never), true);

  /* ---- the country pickers ---------------------------------------------- */
  // The dialling-code list and the nationality list are the same array, so a
  // country a student can phone from is a country they can be a national of.
  check('the country list is complete enough to be useful', COUNTRIES.length > 180, true);
  check('every entry has a two-letter ISO code',
    COUNTRIES.filter((c) => !/^[A-Z]{2}$/.test(c.code)), []);
  check('and a numeric dialling prefix',
    COUNTRIES.filter((c) => !/^[0-9]{1,4}$/.test(c.dial)), []);
  check('no country is listed twice',
    COUNTRIES.length - new Set(COUNTRIES.map((c) => c.code)).size, 0);
  check('Morocco dials 212', DIAL_BY_CODE['MA'], '212');
  check('Uzbekistan — the destination — is listed', DIAL_BY_CODE['UZ'], '998');

  // Names come from the runtime's CLDR data, so they are localised without a
  // single translated string in messages/*.json.
  check('country names are localised, not hardcoded English',
    countryName('MA', 'fr') !== countryName('MA', 'ru'), true);
  check('and they are real names, not the code', countryName('MA', 'en') !== 'MA', true);
  for (const locale of ['en', 'fr', 'ar', 'ru']) {
    const list = countriesForLocale(locale);
    check(`${locale}: every country resolves to a name`,
      list.filter((c) => !c.name || c.name === c.code).length === 0, true);
  }

  // A nationality the picker cannot offer must not be accepted.
  check('an invented country code is refused',
    intakePersonalSchema.safeParse({
      fullName: 'Test Name', email: 'a@example.test', phone: '+212600000000',
      nationality: 'ZZ', city: 'Casablanca', dateOfBirth: '2004-05-12', passportNumber: 'TN1234567',
    }).success, false);
  check('a real one is accepted',
    intakePersonalSchema.safeParse({
      fullName: 'Test Name', email: 'a@example.test', phone: '+212600000000',
      nationality: 'MA', city: 'Casablanca', dateOfBirth: '2004-05-12', passportNumber: 'TN1234567',
    }).success, true);
  /**
   * THE REGRESSION THIS EXISTS TO PREVENT.
   *
   * `city` was added to `intakePersonalSchema` and NOT to the list of fields
   * the Server Action reads out of `FormData`. The applicant filled in a
   * perfect form; the action parsed `city` as `undefined` and told them some
   * information was "missing or incorrect". Nothing on screen was wrong.
   *
   * `intakeFields` is now derived from the schema, so the action reads every
   * field the schema declares. This asserts they stay in step.
   */
  check('the action reads every field the schema requires',
    Object.keys(intakeSchema.shape).filter((field) => !intakeFields.includes(field as never)), []);
  check('and city is one of them', intakeFields.includes('city'), true);

  check('and a blank city is refused',
    intakePersonalSchema.safeParse({
      fullName: 'Test Name', email: 'a@example.test', phone: '+212600000000',
      nationality: 'MA', city: '   ', dateOfBirth: '2004-05-12', passportNumber: 'TN1234567',
    }).success, false);

  /* ==== 4-6. an incomplete submission is refused, then a good one ======== */
  console.log('\nStudent — submission');

  const base = {
    fullName: 'Amina Toure',
    email: 'Amina.Toure@example.test',
    phone: '+212 600 000 000',
    nationality: 'MA',
    city: 'Casablanca',
    dateOfBirth: '2004-05-12',
    passportNumber: 'TN1234567',
    educationBackground: 'first_year' as const,
    programId: program.id,
  };

  const studentsBefore = MOCK_STUDENTS.length;
  const short = await repos.applications.submitApplication({
    ...base,
    documents: [file('photo')],
  } satisfies ApplicationSubmission);
  check('a submission short of a required document is refused', short.ok, false);
  check('and names what is missing', short.ok ? [] : short.missing, ['passport', 'diploma']);
  check('leaving no orphaned student row', MOCK_STUDENTS.length, studentsBefore);

  /* ---- the passport matrix ----------------------------------------------
     The number and the document are two independent requirements. All four
     combinations are asserted, because a check that only ever sees the happy
     path cannot tell whether it is enforcing one requirement or two.          */
  const bothMissing = await repos.applications.submitApplication({
    ...base,
    passportNumber: '',
    documents: [file('photo'), file('diploma')],
  });
  check('neither passport fact supplied → refused', bothMissing.ok, false);

  const numberOnly = await repos.applications.submitApplication({
    ...base,
    documents: [file('photo'), file('diploma')],
  });
  check('a passport NUMBER without the document → refused', numberOnly.ok, false);
  check('and it names the missing document',
    numberOnly.ok ? [] : numberOnly.missing, ['passport']);

  const documentOnly = await repos.applications.submitApplication({
    ...base,
    passportNumber: 'AB12',
    documents: [file('passport'), file('photo'), file('diploma')],
  });
  check('a passport DOCUMENT without a valid number → refused', documentOnly.ok, false);
  check('and the reason is the number, not the dossier',
    documentOnly.ok ? '' : documentOnly.error, 'passportInvalid');

  check('none of the four refusals left an orphaned student row',
    MOCK_STUDENTS.length, studentsBefore);

  const withdrawn = await repos.applications.submitApplication({
    ...base,
    programId: inactive.id,
    documents: [file('passport'), file('photo'), file('diploma')],
  });
  check('an unpublished program is refused', withdrawn.ok ? '' : withdrawn.error, 'programUnavailable');
  check('still no orphaned student row', MOCK_STUDENTS.length, studentsBefore);

  // The fourth combination: both facts present. This is the only one that
  // commits, and the rest of the walkthrough runs on it.
  const submitted = await repos.applications.submitApplication({
    ...base,
    documents: [file('passport'), file('photo'), file('diploma'), file('medical_certificate')],
  });
  check('a complete submission succeeds', submitted.ok, true);
  if (!submitted.ok) throw new Error('submission failed; cannot continue');

  check('a reference was assigned by the server', /^YCG-\d{4}-\d{6}$/.test(submitted.reference), true);

  /* ==== 7. it appears as a case ========================================== */
  console.log('\nAdmin — the case appears');

  const application = MOCK_APPLICATIONS.find((a) => a.id === submitted.applicationId)!;
  const student = MOCK_STUDENTS.find((s) => s.id === submitted.studentId)!;

  check('the student is a direct applicant', student.source, 'direct');
  check('belonging to no agency', student.agency_id, null);
  check('the email was normalised', student.email, 'amina.toure@example.test');
  check('the nationality was normalised', student.nationality, 'MA');
  check('the city of residence was recorded', student.city, 'Casablanca');
  // The letter renders this field; it used to print a ruled blank.
  check('the date of birth was recorded', student.date_of_birth, '2004-05-12');
  check('and an implausible one is refused',
    intakePersonalSchema.safeParse({
      fullName: 'Test Name', email: 'a@example.test', phone: '+212600000000',
      nationality: 'MA', city: 'Casablanca', dateOfBirth: '2024-01-01', passportNumber: 'TN1234567',
    }).success, false);
  /**
   * THE PASSPORT IS A NUMBER NOW, NOT A SCAN.
   *
   * It used to be an upload and the column stayed null. The scan requirement
   * is gone from DOSSIER_REQUIREMENTS, the number is typed at intake, and the
   * column is revoked from `authenticated` at database level — an admin reads
   * it through `student_passport_number()`.
   */
  // It lives in `student_identity` now, not on the student row — so the only
  // way to read it is the admin accessor.
  check('the passport number was recorded and normalised',
    await repos.students.passportNumber(admin, student.id), 'TN1234567');
  check('an admin can read it', await repos.students.passportNumber(admin, student.id), 'TN1234567');
  check(
    'a partner cannot, whatever the application layer believes',
    await repos.students.passportNumber(
      { role: 'partner', agencyId: MOCK_STUDENTS[1]!.agency_id },
      student.id,
    ),
    null,
  );

  /* ---- finding a student by identifier ----------------------------------
     Three ways in: the name, the application reference, and the passport
     number. The last one is admin-only, and that is asserted rather than
     assumed — a search is the easiest place for a supposedly hidden field to
     leak, because it answers about rows the caller never sees.               */
  const found = async (ctx: RepositoryContext, search: string) =>
    (await repos.students.list(ctx, { search, pageSize: 50 })).items.some(
      (s) => s.id === student.id,
    );

  check('an admin finds the student by name', await found(admin, 'Amina'), true);
  check('and by application reference', await found(admin, application.reference), true);
  check('and by passport number', await found(admin, 'TN1234567'), true);
  check('and by a passport typed with spaces and hyphens',
    await found(admin, ' tn 123-4567 '), true);
  check('a three-character term does not trigger a passport sweep',
    await found(admin, 'TN1'), false);

  const otherAgency: RepositoryContext = {
    role: 'partner',
    agencyId: MOCK_STUDENTS[1]!.agency_id,
  };
  check('a partner cannot find a direct applicant by passport at all',
    await found(otherAgency, 'TN1234567'), false);
  check('nor by name — the student is not theirs',
    await found(otherAgency, 'Amina'), false);
  check('spaces and case are normalised away',
    intakePersonalSchema.parse({
      fullName: 'Test Name', email: 'a@example.test', phone: '+212600000000',
      nationality: 'MA', city: 'Casablanca', dateOfBirth: '2004-05-12',
      passportNumber: ' tn 123-4567 ',
    }).passportNumber, 'TN1234567');
  check('a too-short number is refused',
    intakePersonalSchema.safeParse({
      fullName: 'Test Name', email: 'a@example.test', phone: '+212600000000',
      nationality: 'MA', city: 'Casablanca', dateOfBirth: '2004-05-12',
      passportNumber: 'AB12',
    }).success, false);
  check('and one with punctuation is refused',
    intakePersonalSchema.safeParse({
      fullName: 'Test Name', email: 'a@example.test', phone: '+212600000000',
      nationality: 'MA', city: 'Casablanca', dateOfBirth: '2004-05-12',
      passportNumber: 'AB/123456',
    }).success, false);
  // The date of birth IS collected now — it is printed on the admission
  // letter. The passport number still is not: nothing reads it, and it is the
  // most sensitive column in the schema.
  // Not `lead`: a lead has not applied. This arrived with its documents.
  check('the stage was set by the repository, not the client', application.stage, 'documents_pending');
  check('it is marked submitted', typeof application.submitted_at, 'string');
  check('the program is attached', application.program_id, program.id);
  check('the education background is explicit', application.education_background, 'first_year');
  check('an opening timeline event exists',
    MOCK_EVENTS.some((e) => e.application_id === application.id), true);

  // The case lands in the review queue, not in a decision-ready state.
  check('the case opens at document_review', stageOf(application), 'document_review');
  // Four: passport, photo, diploma, medical certificate.
  check('four documents were attached', MOCK_DOCUMENTS.filter((d) => d.student_id === student.id).length, 4);
  check('every one of them is pending',
    MOCK_DOCUMENTS.filter((d) => d.student_id === student.id).every((d) => d.status === 'pending'), true);

  check('the admin can open the case', Boolean(await repos.students.getById(admin, student.id)), true);
  check(
    'a partner cannot — it is a direct student',
    await repos.students.getById({ role: 'partner', agencyId: MOCK_STUDENTS[1]!.agency_id }, student.id),
    null,
  );

  /* ==== 8-11. document review in the same page =========================== */
  console.log('\nAdmin — document review');

  const uploaded = MOCK_DOCUMENTS.filter((d) => d.student_id === student.id);
  check('the dossier is not complete while everything is pending', dossierOf(application).complete, false);
  check('the next action asks for a review', nextActionFor(stageOf(application), {
    applicationStage: application.stage, applicationSubmittedAt: application.submitted_at,
    documentStatuses: uploaded.map((d) => d.status), missingRequiredCount: dossierOf(application).missingRequired,
    letterStatus: null, ycgSignedAt: null, sentToStudentAt: null, studentSignedAt: null,
    admissionConfirmedAt: null,
    contractGeneratedAt: null, contractYcgSignedAt: null, contractSentToStudentAt: null,
    contractStudentSignedAt: null, contractConfirmedAt: null,
    travelStartedAt: null, departedAt: null,
  }).key, 'reviewDocuments');

  // A rejection puts the ball back with the student, and blocks admission.
  // (This was named `passport` while pointing at the photo — a leftover from
  // when the passport was not a slot. It is the photo; the passport now has a
  // document of its own, approved in the loop below.)
  const photo = uploaded.find((d) => d.kind === 'photo')!;
  check('a document can be rejected with a reason',
    (await repos.documents.review(admin, photo.id,
      { status: 'rejected', rejectionReason: 'The scan is cut off along the top edge.' }, ADMIN_ID)).ok,
    true);
  check('and the dossier stays incomplete', dossierOf(application).complete, false);
  check(
    'admission is refused while a required document is rejected',
    (await repos.applications.decideAdmission(admin, application.id, { type: 'admit' }, ADMIN_ID)).error,
    'notInAdmissionReview',
  );

  /**
   * THE PASSPORT DOCUMENT IS REVIEWED LIKE ANY OTHER, AND IT GATES ADMISSION.
   *
   * The typed number is already on the student record by this point — it was
   * written by the same transaction as the application. It does not make the
   * dossier complete, and this asserts it: the case is still refused while the
   * passport scan sits unapproved.
   */
  const passportDoc = uploaded.find((d) => d.kind === 'passport')!;
  check('the submission carried a passport document', Boolean(passportDoc), true);
  check('the typed number is already recorded',
    await repos.students.passportNumber(admin, student.id), 'TN1234567');
  check('but the dossier is still incomplete without the approved scan',
    dossierOf(application).complete, false);

  // The student re-uploads; the newest document wins its slot.
  check('the replacement is approved',
    (await repos.documents.review(admin, photo.id, { status: 'approved' }, ADMIN_ID)).ok, true);
  for (const kind of ['passport', 'diploma'] as const) {
    const document = uploaded.find((d) => d.kind === kind)!;
    check(`${kind} approved`, (await repos.documents.review(admin, document.id, { status: 'approved' }, ADMIN_ID)).ok, true);
  }
  check('the dossier is complete', dossierOf(application).complete, true);
  check('2 of 2 required documents approved', dossierOf(application).approved >= 2, true);

  /**
   * THE OPTIONAL DOCUMENT, PRECISELY.
   *
   * `medical_certificate` is `mandatory: false`, so it never blocks
   * COMPLETENESS — the dossier above is already complete with it unreviewed.
   *
   * It does still hold the case in `document_review`, because the lifecycle
   * treats any UNREVIEWED upload as review outstanding. That is correct and
   * worth stating: a document sitting in the queue is work an admin has, and
   * skipping to an admission decision while a file nobody has opened is
   * attached would be the wrong default. A student who simply does not upload
   * it — the common case, since it is usually issued after acceptance — leaves
   * the slot `missing`, which blocks nothing.
   */
  check('an unreviewed optional document does not block completeness',
    dossierOf(application).complete, true);
  check('but it does keep the case in review', stageOf(application), 'document_review');

  const medical = uploaded.find((d) => d.kind === 'medical_certificate')!;
  check('the optional document is reviewed too',
    (await repos.documents.review(admin, medical.id, { status: 'approved' }, ADMIN_ID)).ok, true);
  check('the case is documents_validated', stageOf(application), 'documents_validated');

  /* ==== 12. admission ==================================================== */
  console.log('\nAdmin — admission');

  check(
    'the decision is unavailable until the case is taken into review',
    (await repos.applications.decideAdmission(admin, application.id, { type: 'admit' }, ADMIN_ID)).error,
    'notInAdmissionReview',
  );

  /**
   * TAKING THE CASE UP.
   *
   * This is the step the end-to-end test was written to expose. The fixtures
   * were seeded with the override already set, so every isolated admission
   * test passed — while a case that actually arrived through the public form
   * could reach a complete dossier and never become admittable, because its
   * academic stage was still `documents_pending` and `admitted` is only
   * reachable from `under_review`.
   */
  check(
    'a partner cannot take a case into admission review',
    (await repos.applications.startAdmissionReview(
      { role: 'partner', agencyId: MOCK_STUDENTS[1]!.agency_id },
      application.id,
      'x',
    )).error,
    'forbidden',
  );
  check('the admin takes the case up',
    (await repos.applications.startAdmissionReview(admin, application.id, ADMIN_ID)).ok, true);
  check('the case is at admission_review', stageOf(application), 'admission_review');
  check('and the academic stage reached under_review', application.stage, 'under_review');
  check(
    'taking it up twice is refused',
    (await repos.applications.startAdmissionReview(admin, application.id, ADMIN_ID)).error,
    'invalidTransition',
  );

  check('the student is admitted',
    (await repos.applications.decideAdmission(admin, application.id, { type: 'admit' }, ADMIN_ID)).ok, true);
  check('the case is admitted', stageOf(application), 'admitted');
  check('the decision is timestamped', typeof application.decided_at, 'string');
  check('the mid-review override is gone', application.case_stage_override, null);

  /* ==== 13-15. the letter ================================================ */
  console.log('\nAdmin — letter and YCG signature');

  const generated = await repos.letters.generateForCase(admin, application.id, ADMIN_ID);
  check('the letter is generated', generated.ok, true);

  const letter = MOCK_LETTERS.find((l) => l.application_id === application.id)!;
  check('it is issued', letter.status, 'issued');
  check('the case is letter_generated', stageOf(application), 'letter_generated');
  check('NO seal yet — the letter is unsigned', letter.ycg_signed_at, null);
  check(
    'and it cannot be marked sent before it is signed',
    (await repos.letters.markSentToStudent(admin, letter.id, ADMIN_ID)).error,
    'notSignedByYcg',
  );

  check('YCG signs', (await repos.letters.signByYcg(admin, letter.id, ADMIN_ID)).ok, true);
  check('the seal becomes available', typeof letter.ycg_signed_at, 'string');
  check('recorded against the signer', letter.ycg_signed_by, ADMIN_ID);
  check('the case is ycg_signed', stageOf(application), 'ycg_signed');

  check('the letter is marked sent', (await repos.letters.markSentToStudent(admin, letter.id, ADMIN_ID)).ok, true);
  check('the case waits for the student', stageOf(application), 'waiting_student_signature');

  /* ==== 16-18. the student returns it, admin confirms ==================== */
  console.log('\nStudent returns the signed letter — admin confirms');

  check(
    'confirmation is refused before the student signs',
    (await repos.letters.confirmAdmission(admin, letter.id, ADMIN_ID)).error,
    'notSignedByStudent',
  );

  check('the signed letter is recorded',
    (await repos.letters.recordStudentSignature(admin, letter.id,
      { fileName: 'signed.pdf', mimeType: 'application/pdf', sizeBytes: 50_000, bytes: new Uint8Array([9]) },
      ADMIN_ID)).ok, true);
  check('the filename is preserved', letter.signed_file_name, 'signed.pdf');
  check('a storage key exists', typeof letter.signed_storage_path, 'string');
  check('the case is student_signed', stageOf(application), 'student_signed');
  check('both signatures are present', Boolean(letter.ycg_signed_at && letter.student_signed_at), true);

  check('the admission is confirmed', (await repos.letters.confirmAdmission(admin, letter.id, ADMIN_ID)).ok, true);
  check('the confirmer is recorded', letter.admission_confirmed_by, ADMIN_ID);
  check('the case is admission_confirmed', stageOf(application), 'admission_confirmed');

  /* ==== 19. payment ====================================================== */
  console.log('\nAdmin — payment');

  // The gate. Travel is arranged on the student's behalf, so nothing is booked
  // before the money is in.
  check(
    'travel will not open before the payment',
    (await repos.applications.advanceTravel(admin, application.id, 'start_preparation', ADMIN_ID))
      .error,
    'invalidTransition',
  );
  // The action after a confirmed admission is the CONTRACT, not the payment.
  // Payment left the lifecycle; this assertion is what proves the next-action
  // engine went with it rather than being left pointing at a dead stage.
  check('and the next action asks for the contract, not the travel',
    nextActionFor(stageOf(application), {
      applicationStage: application.stage, applicationSubmittedAt: application.submitted_at,
      documentStatuses: [], missingRequiredCount: 0, letterStatus: 'issued',
      ycgSignedAt: 'x', sentToStudentAt: 'x', studentSignedAt: 'x', admissionConfirmedAt: 'x',
      contractGeneratedAt: null, contractYcgSignedAt: null, contractSentToStudentAt: null,
      contractStudentSignedAt: null, contractConfirmedAt: null,
      travelStartedAt: null, departedAt: null,
    }).key,
    'generateContract');

  const priced = MOCK_PROGRAMS.find((p) => p.id === application.program_id)!;
  check('the chosen program carries a price', typeof priced.tuition_amount, 'number');

  /* ---- the payment ledger -----------------------------------------------
     A SEPARATE FEATURE, and this section proves it by recording money and
     showing the case did not budge. The arithmetic itself is exercised in
     tests/payments.ts.                                                     */
  check('no account exists until an admin opens one',
    (await repos.payments.forCase(admin, application.id))?.summary.status,
    'notConfigured');
  check('a payment before that is refused',
    (await repos.payments.record(
      admin, application.id, { amount: 100, method: 'cash', paidOn: '2026-08-01' }, ADMIN_ID)).error,
    'noAccount');

  check('the account is opened at the programme price',
    (await repos.payments.openAccount(
      admin, application.id,
      { totalDue: priced.tuition_amount!, currency: priced.tuition_currency },
      ADMIN_ID)).ok,
    true);
  check('a partner cannot open one',
    (await repos.payments.openAccount(
      anonymous, application.id, { totalDue: 100, currency: 'USD' }, 'x')).error,
    'forbidden');

  check('a payment is recorded',
    (await repos.payments.record(
      admin, application.id,
      { amount: priced.tuition_amount!, method: 'cash', paidOn: '2026-08-01' },
      ADMIN_ID)).ok,
    true);
  // NOT a case stage any more. The payment is recorded and the case has NOT
  // moved — which is the whole point of taking payment out of the lifecycle.
  check('recording a payment does NOT move the case', stageOf(application), 'admission_confirmed');

  const ledger = (await repos.payments.forCase(admin, application.id))!;
  check('the account is settled', ledger.summary.status, 'paid');
  check('nothing remains', ledger.summary.remaining, 0);
  check('and the receipt is for THAT payment', ledger.payments[0]!.amount, priced.tuition_amount);
  check('numbered against the case', ledger.payments[0]!.receiptNumber,
    `${application.reference}/01`);

  check('a further payment is refused rather than overpaying',
    (await repos.payments.record(
      admin, application.id, { amount: 1, method: 'cash', paidOn: '2026-08-02' }, ADMIN_ID)).error,
    'exceedsBalance');
  check('a partner cannot record a payment',
    (await repos.payments.record(
      anonymous, application.id, { amount: 1, method: 'cash', paidOn: '2026-08-02' }, 'x')).error,
    'forbidden');

  /* ==== 20. the contract ================================================= */
  //
  // The workflow that now sits between a confirmed admission and any travel.
  // Five moves, the same five the letter has, each refused out of order.
  //
  console.log('\nAdmin — the contract');

  check('travel is refused before the contract exists',
    (await repos.applications.advanceTravel(admin, application.id, 'start_preparation', ADMIN_ID))
      .error,
    'invalidTransition');
  check('a contract cannot be signed before it is generated',
    (await repos.contracts.signByYcg(admin, application.id, ADMIN_ID)).error,
    'contractNotGenerated');
  check('nor confirmed out of nowhere',
    (await repos.contracts.confirmContract(admin, application.id, ADMIN_ID)).error,
    'notSignedByYcg');
  check('a partner cannot touch the contract at all',
    (await repos.contracts.generateForCase(anonymous, application.id, 'x')).error,
    'forbidden');

  check('the contract is generated',
    (await repos.contracts.generateForCase(admin, application.id, ADMIN_ID)).ok, true);
  check('the case stage follows', stageOf(application), 'contract_generated');
  check('travel is still refused',
    (await repos.applications.advanceTravel(admin, application.id, 'start_preparation', ADMIN_ID))
      .error,
    'invalidTransition');

  check('YCG signs it',
    (await repos.contracts.signByYcg(admin, application.id, ADMIN_ID)).ok, true);
  check('the case stage is contract_ycg_signed', stageOf(application), 'contract_ycg_signed');
  check('and the signer is recorded', application.contract_ycg_signed_by, ADMIN_ID);

  check('it is released to the student',
    (await repos.contracts.markSentToStudent(admin, application.id, ADMIN_ID)).ok, true);
  check('the case waits for the student', stageOf(application), 'contract_sent_to_student');

  // The returned document is REQUIRED, and the repository says so before the
  // stage does — an admin cannot tick "signed" without producing the paper.
  check('a signature with an unsupported file is refused',
    (await repos.contracts.recordStudentSignature(
      admin,
      application.id,
      { fileName: 'contract.exe', mimeType: 'application/x-msdownload', sizeBytes: 10, bytes: new Uint8Array([0]) },
      ADMIN_ID,
    )).error,
    'unsupportedFileType');
  check('and the case did not move', stageOf(application), 'contract_sent_to_student');

  check('the student signs, with the returned document attached',
    (await repos.contracts.recordStudentSignature(
      admin,
      application.id,
      { fileName: 'signed-contract.pdf', mimeType: 'application/pdf', sizeBytes: 24_000, bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]) },
      ADMIN_ID,
    )).ok,
    true);
  check('the case stage is contract_student_signed', stageOf(application), 'contract_student_signed');
  check('the returned file name is kept', application.contract_signed_file_name, 'signed-contract.pdf');
  check('travel is STILL refused one step from the end',
    (await repos.applications.advanceTravel(admin, application.id, 'start_preparation', ADMIN_ID))
      .error,
    'invalidTransition');

  check('an admin confirms it',
    (await repos.contracts.confirmContract(admin, application.id, ADMIN_ID)).ok, true);
  check('the case stage is contract_confirmed', stageOf(application), 'contract_confirmed');
  check('and the confirmer is recorded', application.contract_confirmed_by, ADMIN_ID);
  check('confirming twice is refused',
    (await repos.contracts.confirmContract(admin, application.id, ADMIN_ID)).error,
    'alreadyConfirmed');

  /* ==== 21-23. travel ==================================================== */
  console.log('\nAdmin — travel');

  check(
    'departure is refused before preparation',
    (await repos.applications.advanceTravel(admin, application.id, 'depart', ADMIN_ID)).error,
    'invalidTransition',
  );
  check('preparation starts', (await repos.applications.advanceTravel(admin, application.id, 'start_preparation', ADMIN_ID)).ok, true);
  check('the case is travel_preparation', stageOf(application), 'travel_preparation');

  check(
    'arrival is refused before departure',
    (await repos.applications.advanceTravel(admin, application.id, 'arrive', ADMIN_ID)).error,
    'invalidTransition',
  );
  check('the student departs', (await repos.applications.advanceTravel(admin, application.id, 'depart', ADMIN_ID)).ok, true);
  check('the case is travel', stageOf(application), 'travel');

  check('the student arrives', (await repos.applications.advanceTravel(admin, application.id, 'arrive', ADMIN_ID)).ok, true);
  check('the case is completed', stageOf(application), 'completed');
  check('the academic stage is arrived', application.stage, 'arrived');
  check('the student record followed', student.status, 'arrived');
  check(
    'and a completed case accepts nothing further',
    (await repos.applications.advanceTravel(admin, application.id, 'arrive', ADMIN_ID)).error,
    'invalidTransition',
  );

  /* ==== the dossier export ============================================== */
  console.log('\nThe dossier export refuses rather than shipping a partial archive');
  check(
    'no bytes are available in mock mode',
    await repos.documents.download(admin, passportDoc.id),
    null,
  );

  console.log(`\n  passed=${pass} failed=${fail}\n`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
