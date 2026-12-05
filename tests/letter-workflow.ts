/**
 * THE LETTER, SIGNATURE AND TRAVEL WORKFLOW
 * =========================================
 *
 * Drives one case through the entire operational lifecycle against the REAL
 * mock repositories, and tries every illegal move around it.
 *
 * WHY THE ORDER OF THIS FILE MATTERS
 *
 * The fixtures are mutable module state. The 17-state census runs FIRST, on
 * untouched data, because it is a claim about what the fixtures demonstrate —
 * not about what this test left behind. The guard cases run next, on cases the
 * happy path never touches. The happy path runs last, and walks a single case
 * from `admitted` to `completed` one legal step at a time.
 *
 * WHAT COUNTS AS EVIDENCE HERE
 *
 * A refusal from the repository, not a disabled button. Every "cannot" below
 * is a repository call that returned an error while the records stayed put —
 * because the Server Action is reachable without the UI, and the UI is the
 * only thing a disabled button protects.
 *
 * Run:  npx tsx tests/letter-workflow.ts
 */
import { readFileSync } from 'node:fs';
import { mockRepositories } from '@/lib/data/mock/repositories';
import {
  MOCK_APPLICATIONS,
  MOCK_DOCUMENTS,
  MOCK_EVENTS,
  MOCK_LETTERS,
  MOCK_STUDENTS,
} from '@/lib/data/mock/fixtures';
import type { RepositoryContext } from '@/lib/data/types';
import {
  CASE_EXCEPTIONS,
  CASE_PATH,
  nextActionFor,
  resolveCaseStage,
  type CaseStage,
} from '@/features/cases/lifecycle';
import { buildDossier, resolveEducationBackground } from '@/features/cases/requirements';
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
const partner: RepositoryContext = { role: 'partner', agencyId: MOCK_STUDENTS[1]!.agency_id };
const ADMIN_ID = '11110000-0000-4000-8000-000000000001';

const PDF = { fileName: 'signed-letter.pdf', mimeType: 'application/pdf', sizeBytes: 120_000 };
const bytes = () => new Uint8Array([1, 2, 3, 4]);

function caseFor(key: string): Application {
  const student = MOCK_STUDENTS.find((s) => s.email === `${key}@example.test`)!;
  return MOCK_APPLICATIONS.find((a) => a.student_id === student.id)!;
}

/** The case stage exactly as the page and the repositories derive it. */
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

const letterOf = (application: Application) =>
  MOCK_LETTERS.find((l) => l.application_id === application.id) ?? null;

async function main() {
  const repos = mockRepositories;

  /* ======================================================================
     1. EVERY STATE — on untouched fixtures
     ====================================================================== */
  console.log('\nEvery lifecycle state is demonstrable from the fixtures');

  const ALL_STAGES: CaseStage[] = [...CASE_PATH, ...CASE_EXCEPTIONS];
  const reached = new Set(MOCK_APPLICATIONS.map((a) => stageOf(a)));

  // 19 on the path + 3 exceptions. Was 18 while `paid` sat between the
  // confirmed admission and travel; the contract workflow replaced that one
  // stage with five.
  check('the lifecycle declares 22 states', ALL_STAGES.length, 22);
  check(
    'and every one of them has a fixture',
    ALL_STAGES.filter((stage) => !reached.has(stage)),
    [],
  );
  // `ycg_signed` was the seventeenth and was previously unreachable: a letter
  // YCG had stamped but not released derived as "waiting for the student".
  check('including ycg_signed, signed but not yet released', reached.has('ycg_signed'), true);

  /* ======================================================================
     2. THE SEAL IS GATED ON THE SIGNATURE, IN THE SOURCE
     ====================================================================== */
  console.log('\nThe YCG seal is never rendered on an unsigned letter');

  // A seal on an unsigned letter is a forgery of your own letterhead, and a
  // screenshot of one is indistinguishable from the real thing. Both render
  // paths are asserted at the source, because this is a rule about what the
  // component is allowed to emit rather than about data.
  /**
   * Comments are stripped before any of these source assertions run. The
   * panel's header explains why the seal is gated and why the storage key is
   * absent; a rule that counted those mentions would punish documenting the
   * decision. What matters is what the code does.
   */
  const withoutComments = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  const panel = withoutComments(
    readFileSync('src/features/letters/components/case-letter-panel.tsx', 'utf8'),
  );
  const preview = withoutComments(
    readFileSync('src/features/letters/components/letter-preview.tsx', 'utf8'),
  );

  check(
    'the case panel gates the seal asset on ycgSignedAt',
    panel.includes('view.ycgSignedAt && letterTemplate.assets.agencySeal'),
    true,
  );
  check(
    'the printed preview gates it too',
    preview.includes('ycgSignedAt && T.assets.agencySeal'),
    true,
  );
  // Exactly two mentions each: the guard, and the `src` inside it. A third
  // occurrence means a render path that the guard above does not cover, which
  // is the only way this rule breaks.
  check(
    'and neither mentions the asset outside the guard and its image',
    [panel, preview].map((source) => source.split('assets.agencySeal').length - 1),
    [2, 2],
  );

  // The data behind that gate: no fixture carries a signature it did not earn.
  const sealedWithoutIssue = MOCK_LETTERS.filter((l) => l.ycg_signed_at && !l.issued_at);
  check('no fixture is YCG-signed without being issued', sealedWithoutIssue.length, 0);

  /* ======================================================================
     3. ORDERING — every illegal move is refused by the repository
     ====================================================================== */
  console.log('\nSignature ordering cannot be skipped');

  const draft = MOCK_LETTERS.find((l) => l.status === 'draft');
  check('a draft letter exists to test against', Boolean(draft), true);
  check(
    'YCG cannot sign a letter that was never issued',
    (await repos.letters.signByYcg(admin, draft!.id, ADMIN_ID)).error,
    'letterNotIssued',
  );
  check('and the draft was not signed', draft!.ycg_signed_at, null);

  const issuedOnly = caseFor('w08');
  const issuedLetter = letterOf(issuedOnly)!;
  check('w08 is at letter_generated', stageOf(issuedOnly), 'letter_generated');
  check(
    'the letter cannot be marked sent before YCG signs it',
    (await repos.letters.markSentToStudent(admin, issuedLetter.id, ADMIN_ID)).error,
    'notSignedByYcg',
  );
  check(
    'the student cannot sign before YCG',
    (
      await repos.letters.recordStudentSignature(
        admin,
        issuedLetter.id,
        { ...PDF, bytes: bytes() },
        ADMIN_ID,
      )
    ).error,
    'notSignedByYcg',
  );
  check(
    'and the admission cannot be confirmed',
    (await repos.letters.confirmAdmission(admin, issuedLetter.id, ADMIN_ID)).error,
    'notSignedByYcg',
  );
  check('nothing moved', stageOf(issuedOnly), 'letter_generated');

  const signedNotSent = caseFor('w19');
  const signedLetter = letterOf(signedNotSent)!;
  check('w19 is at ycg_signed', stageOf(signedNotSent), 'ycg_signed');
  check(
    'the student cannot sign a letter that was never sent',
    (
      await repos.letters.recordStudentSignature(
        admin,
        signedLetter.id,
        { ...PDF, bytes: bytes() },
        ADMIN_ID,
      )
    ).error,
    'notSentToStudent',
  );
  check(
    'YCG cannot sign twice',
    (await repos.letters.signByYcg(admin, signedLetter.id, ADMIN_ID)).error,
    'alreadySigned',
  );

  const waiting = caseFor('w09');
  const waitingLetter = letterOf(waiting)!;
  check('w09 is waiting for the student', stageOf(waiting), 'waiting_student_signature');
  check(
    'a signature in an unsupported format is refused',
    (
      await repos.letters.recordStudentSignature(
        admin,
        waitingLetter.id,
        { fileName: 'letter.exe', mimeType: 'application/x-msdownload', sizeBytes: 10, bytes: bytes() },
        ADMIN_ID,
      )
    ).error,
    'unsupportedFileType',
  );
  check(
    'the admission cannot be confirmed before the student signs',
    (await repos.letters.confirmAdmission(admin, waitingLetter.id, ADMIN_ID)).error,
    'notSignedByStudent',
  );

  // The Server Action is the layer that sees the upload, so the "a signature
  // needs a document" rule is asserted where it lives.
  const actions = readFileSync('src/features/letters/server/actions.ts', 'utf8');
  check(
    'the action refuses a signature with no file attached',
    actions.includes('!(file instanceof File) || file.size === 0'),
    true,
  );

  /* ---- travel cannot be entered out of order ---------------------------- */
  console.log('\nTravel cannot be entered out of order');
  const confirmed = caseFor('w11');
  check('w11 is at admission_confirmed', stageOf(confirmed), 'admission_confirmed');
  check(
    'a student cannot depart before preparation opens',
    (await repos.applications.advanceTravel(admin, confirmed.id, 'depart', ADMIN_ID)).error,
    'invalidTransition',
  );
  check(
    'and cannot arrive before departing',
    (await repos.applications.advanceTravel(admin, confirmed.id, 'arrive', ADMIN_ID)).error,
    'invalidTransition',
  );
  check('the case did not move', stageOf(confirmed), 'admission_confirmed');

  /* ---- and travel does not open before the contract is confirmed ---------
     w11 is confirmed but has no contract at all; w11c–w11f sit on each of the
     four incomplete contract steps; w11b is contract_confirmed. Same letter
     state throughout — only the contract changes the travel answer.        */
  check(
    'a case with no contract cannot open travel preparation',
    (await repos.applications.advanceTravel(admin, confirmed.id, 'start_preparation', ADMIN_ID))
      .error,
    'invalidTransition',
  );
  for (const [key, stage] of [
    ['w11c', 'contract_generated'],
    ['w11d', 'contract_ycg_signed'],
    ['w11e', 'contract_sent_to_student'],
    ['w11f', 'contract_student_signed'],
  ] as const) {
    const partway = caseFor(key);
    check(`${key} is at ${stage}`, stageOf(partway), stage);
    check(
      `travel is refused at ${stage}`,
      (await repos.applications.advanceTravel(admin, partway.id, 'start_preparation', ADMIN_ID))
        .error,
      'invalidTransition',
    );
    check(`and ${key} did not move`, stageOf(partway), stage);
  }

  const contracted = caseFor('w11b');
  check('w11b has a confirmed contract', stageOf(contracted), 'contract_confirmed');
  // The same fixture is also paid, which is the point: a payment neither moves
  // the stage nor opens travel any more, and the contract does both.
  check('and it carries what the receipt needs',
    [typeof contracted.payment_amount, typeof contracted.payment_currency, typeof contracted.payment_method],
    ['number', 'string', 'string']);
  check(
    'a contract-confirmed case may open travel preparation',
    (await repos.applications.advanceTravel(admin, contracted.id, 'start_preparation', ADMIN_ID)).ok,
    true,
  );
  check('and it moves', stageOf(contracted), 'travel_preparation');

  const preparing = caseFor('w12');
  check('w12 is preparing to travel', stageOf(preparing), 'travel_preparation');
  check(
    'preparation cannot be started twice',
    (await repos.applications.advanceTravel(admin, preparing.id, 'start_preparation', ADMIN_ID))
      .error,
    'invalidTransition',
  );
  check(
    'and arrival still needs a departure first',
    (await repos.applications.advanceTravel(admin, preparing.id, 'arrive', ADMIN_ID)).error,
    'invalidTransition',
  );

  const done = caseFor('w13');
  check('w13 is complete', stageOf(done), 'completed');
  check(
    'a completed case accepts nothing further',
    (await repos.applications.advanceTravel(admin, done.id, 'arrive', ADMIN_ID)).error,
    'invalidTransition',
  );
  // …including a contract step. `completed` is terminal in CASE_TRANSITIONS,
  // so a contract move is illegal from it, not just the travel ones. The
  // stage-independent refusals (already generated, already confirmed) live in
  // tests/contract-workflow.ts; this one is specifically about terminality.
  check(
    'a completed case refuses a contract generation',
    (await repos.contracts.generateForCase(admin, done.id, ADMIN_ID)).error,
    'alreadyGenerated',
  );
  check(
    'and refuses a fresh confirmation',
    (await repos.contracts.confirmContract(admin, done.id, ADMIN_ID)).error,
    'alreadyConfirmed',
  );

  /* ---- authorisation ---------------------------------------------------- */
  console.log('\nOnly an admin drives the workflow');
  for (const [name, result] of [
    ['generate', await repos.letters.generateForCase(partner, issuedOnly.id, 'x')],
    ['sign', await repos.letters.signByYcg(partner, issuedLetter.id, 'x')],
    ['mark sent', await repos.letters.markSentToStudent(partner, issuedLetter.id, 'x')],
    ['confirm', await repos.letters.confirmAdmission(partner, issuedLetter.id, 'x')],
    ['travel', await repos.applications.advanceTravel(partner, confirmed.id, 'depart', 'x')],
    ['generate a contract', await repos.contracts.generateForCase(partner, confirmed.id, 'x')],
    ['sign a contract', await repos.contracts.signByYcg(partner, contracted.id, 'x')],
    ['confirm a contract', await repos.contracts.confirmContract(partner, contracted.id, 'x')],
  ] as const) {
    check(`a partner cannot ${name}`, result.error, 'forbidden');
  }

  /* ======================================================================
     4. THE HAPPY PATH — admitted to completed, one legal step at a time
     ====================================================================== */
  console.log('\nThe full workflow: admitted -> completed');

  const target = caseFor('w07');
  check('w07 starts at admitted', stageOf(target), 'admitted');
  check('with no letter yet', letterOf(target), null);
  check('and the next action is to generate one', nextActionFor(stageOf(target), {
    applicationStage: target.stage, applicationSubmittedAt: target.submitted_at,
    documentStatuses: [], missingRequiredCount: 0, letterStatus: null, ycgSignedAt: null,
    contractGeneratedAt: null,
    contractYcgSignedAt: null,
    contractSentToStudentAt: null,
    contractStudentSignedAt: null,
    contractConfirmedAt: null,
    sentToStudentAt: null, studentSignedAt: null, admissionConfirmedAt: null,
    travelStartedAt: null, departedAt: null,
  }).key, 'generateLetter');

  // ---- generate ---------------------------------------------------------
  const eventsBefore = MOCK_EVENTS.length;
  const generated = await repos.letters.generateForCase(admin, target.id, ADMIN_ID);
  check('the letter is generated', generated.ok, true);

  const letter = letterOf(target)!;
  check('it exists on the case', Boolean(letter), true);
  check('and it is ISSUED, not left as a draft', letter.status, 'issued');
  check('the academic stage followed', target.stage, 'letter_issued');
  check('a timeline row was written', MOCK_EVENTS.length - eventsBefore, 1);
  check('carrying the actor', MOCK_EVENTS[MOCK_EVENTS.length - 1]!.actor_id, ADMIN_ID);
  check('the case stage is letter_generated', stageOf(target), 'letter_generated');
  check('the seal is NOT available yet', letter.ycg_signed_at, null);
  check(
    'generating twice is refused',
    (await repos.letters.generateForCase(admin, target.id, ADMIN_ID)).error,
    'notAdmitted',
  );

  // ---- YCG signature ----------------------------------------------------
  check('YCG signs', (await repos.letters.signByYcg(admin, letter.id, ADMIN_ID)).ok, true);
  check('the timestamp is recorded', typeof letter.ycg_signed_at, 'string');
  check('with the signer', letter.ycg_signed_by, ADMIN_ID);
  check('the case stage is ycg_signed', stageOf(target), 'ycg_signed');
  check('and the next action is to send it', nextActionFor('ycg_signed', {
    applicationStage: null, applicationSubmittedAt: null, documentStatuses: [],
    missingRequiredCount: 0, letterStatus: null, ycgSignedAt: null, sentToStudentAt: null,
    studentSignedAt: null, admissionConfirmedAt: null,
    contractGeneratedAt: null, contractYcgSignedAt: null, contractSentToStudentAt: null,
    contractStudentSignedAt: null, contractConfirmedAt: null,
    travelStartedAt: null, departedAt: null,
  }).key, 'sendLetterToStudent');

  // ---- released to the student ------------------------------------------
  check('the letter is marked sent', (await repos.letters.markSentToStudent(admin, letter.id, ADMIN_ID)).ok, true);
  check('the case waits for the student', stageOf(target), 'waiting_student_signature');
  check(
    'marking it sent twice is refused',
    (await repos.letters.markSentToStudent(admin, letter.id, ADMIN_ID)).error,
    'alreadySent',
  );

  // ---- the student returns it -------------------------------------------
  const recorded = await repos.letters.recordStudentSignature(
    admin,
    letter.id,
    { ...PDF, bytes: bytes() },
    ADMIN_ID,
  );
  check('the returned letter is recorded', recorded.ok, true);
  check('the file name is preserved', letter.signed_file_name, PDF.fileName);
  check('the mime type is preserved', letter.signed_mime_type, PDF.mimeType);
  check('a storage key exists, as the DB constraint requires', typeof letter.signed_storage_path, 'string');
  check('the case stage is student_signed', stageOf(target), 'student_signed');
  check(
    'but no URL is handed out, because there is no object behind it',
    await repos.letters.signedLetterUrl(admin, letter.id),
    null,
  );

  // ---- confirmation ------------------------------------------------------
  check('both signatures are present', Boolean(letter.ycg_signed_at && letter.student_signed_at), true);
  check('the admission is confirmed', (await repos.letters.confirmAdmission(admin, letter.id, ADMIN_ID)).ok, true);
  check('the confirmer is recorded', letter.admission_confirmed_by, ADMIN_ID);
  check('with a timestamp', typeof letter.admission_confirmed_at, 'string');
  check('the case stage is admission_confirmed', stageOf(target), 'admission_confirmed');
  check('the academic stage moved to visa processing', target.stage, 'visa_processing');
  check(
    'confirming twice is refused',
    (await repos.letters.confirmAdmission(admin, letter.id, ADMIN_ID)).error,
    'alreadyConfirmed',
  );

  // ---- the contract ------------------------------------------------------
  // The workflow between the confirmed admission and any travel arrangement.
  // Each step is asserted twice: the step out of order is refused, then the
  // step in order is accepted and the stage follows.
  check(
    'travel is refused while there is no contract',
    (await repos.applications.advanceTravel(admin, target.id, 'start_preparation', ADMIN_ID)).error,
    'invalidTransition',
  );
  check(
    'a contract cannot be signed before it is generated',
    (await repos.contracts.signByYcg(admin, target.id, ADMIN_ID)).error,
    'contractNotGenerated',
  );

  /* The five steps, in order. Each one's OUT-OF-ORDER refusals are exercised
     exhaustively in tests/contract-workflow.ts against fixtures that sit at
     each stage; here the point is that the one case this file is walking
     actually moves through all five and reaches travel.                     */
  check('the contract is generated', (await repos.contracts.generateForCase(admin, target.id, ADMIN_ID)).ok, true);
  check('the case stage is contract_generated', stageOf(target), 'contract_generated');

  check('YCG signs it', (await repos.contracts.signByYcg(admin, target.id, ADMIN_ID)).ok, true);
  check('the case stage is contract_ycg_signed', stageOf(target), 'contract_ycg_signed');

  check('it is marked sent', (await repos.contracts.markSentToStudent(admin, target.id, ADMIN_ID)).ok, true);
  check('the case stage is contract_sent_to_student', stageOf(target), 'contract_sent_to_student');

  check(
    'the returned signed contract is recorded',
    (
      await repos.contracts.recordStudentSignature(
        admin,
        target.id,
        {
          fileName: 'signed-contract.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 24_000,
          bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
        },
        ADMIN_ID,
      )
    ).ok,
    true,
  );
  check('the case stage is contract_student_signed', stageOf(target), 'contract_student_signed');
  check(
    'a storage key exists, as the DB constraint requires',
    typeof target.contract_signed_storage_path,
    'string',
  );

  check('the contract is confirmed', (await repos.contracts.confirmContract(admin, target.id, ADMIN_ID)).ok, true);
  check('the case stage is contract_confirmed', stageOf(target), 'contract_confirmed');

  check('the signing admin is recorded', target.contract_ycg_signed_by, ADMIN_ID);
  check('and the confirming admin too', target.contract_confirmed_by, ADMIN_ID);
  check(
    'a confirmed contract cannot be confirmed twice',
    (await repos.contracts.confirmContract(admin, target.id, ADMIN_ID)).error,
    'alreadyConfirmed',
  );

  /* ---- payment, which is no longer part of the lifecycle ----------------
     It is a LEDGER now: an account is opened, payments are appended to it,
     and none of it moves a case. Exercised in full in tests/payments.ts;
     asserted here only for the property this file is about — that recording
     money leaves the workflow exactly where it was.                       */
  const stageBeforePayment = stageOf(target);
  check('a payment account is opened',
    (await repos.payments.openAccount(
      admin, target.id, { totalDue: 3000, currency: 'EUR' }, ADMIN_ID)).ok,
    true);
  check('opening one does not move the case', stageOf(target), stageBeforePayment);
  check('a payment is recorded',
    (await repos.payments.record(
      admin, target.id,
      { amount: 500, method: 'check', paidOn: '2026-08-01', reference: 'CHQ-4471' },
      ADMIN_ID)).ok,
    true);
  check('and neither does recording one', stageOf(target), stageBeforePayment);
  check('the case is still short of the money it owes',
    (await repos.payments.forCase(admin, target.id))?.summary.remaining, 2500);

  // ---- travel ------------------------------------------------------------
  check('preparation opens', (await repos.applications.advanceTravel(admin, target.id, 'start_preparation', ADMIN_ID)).ok, true);
  check('the case stage is travel_preparation', stageOf(target), 'travel_preparation');
  check('travel_started_at is set', typeof target.travel_started_at, 'string');

  check('the student departs', (await repos.applications.advanceTravel(admin, target.id, 'depart', ADMIN_ID)).ok, true);
  check('the case stage is travel', stageOf(target), 'travel');
  check('departed_at is set', typeof target.departed_at, 'string');

  check('the student arrives', (await repos.applications.advanceTravel(admin, target.id, 'arrive', ADMIN_ID)).ok, true);
  check('the case stage is completed', stageOf(target), 'completed');
  check('the academic stage is arrived', target.stage, 'arrived');
  check(
    'the denormalised student status followed',
    MOCK_STUDENTS.find((s) => s.id === target.student_id)?.status,
    'arrived',
  );
  check(
    'and a completed case accepts nothing further',
    (await repos.applications.advanceTravel(admin, target.id, 'arrive', ADMIN_ID)).error,
    'invalidTransition',
  );

  /* ======================================================================
     5. NOTHING SENSITIVE LEAKS THROUGH THE WORKFLOW
     ====================================================================== */
  console.log('\nNo storage key reaches a client view model');

  const panelCode = panel;
  for (const field of ['signed_storage_path', 'storage_path', 'passport_number', 'date_of_birth']) {
    check(`the letter panel never reads ${field}`, panelCode.includes(field), false);
  }

  // The projection the page passes in is the other half of the rule: the view
  // model type has no such field, so there is nothing to read.
  check(
    'and the view model type declares none of them',
    ['signed_storage_path', 'storage_path', 'passport_number', 'date_of_birth'].filter((field) =>
      panelCode.includes(`${field}:`),
    ),
    [],
  );

  console.log(`\n  passed=${pass} failed=${fail}\n`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
