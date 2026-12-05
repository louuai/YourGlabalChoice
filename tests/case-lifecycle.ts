/**
 * CASE LIFECYCLE — DOMAIN TESTS
 *
 * The lifecycle decides what the admin is told to do next and which
 * transitions are legal. Both are business rules, and both are pure functions,
 * so they can be tested exhaustively rather than clicked through.
 *
 * Run:  npx tsx tests/case-lifecycle.ts
 */
import {
  CASE_EXCEPTIONS,
  CASE_MILESTONES,
  CASE_PATH,
  CASE_TRANSITIONS,
  canTransitionCase,
  deriveCaseStage,
  isCaseTerminal,
  milestoneFor,
  nextActionFor,
  resolveCaseStage,
  type CaseInputs,
  type CaseStage,
} from '@/features/cases/lifecycle';
import {
  buildDossier,
  nextPendingSlot,
  resolveEducationBackground,
} from '@/features/cases/requirements';
import type { StoredDocument } from '@/types';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) {
    pass += 1;
    console.log(`  PASS  ${name}`);
  } else {
    fail += 1;
    console.log(`  FAIL  ${name}\n        got  ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`);
  }
}

const base: CaseInputs = {
  applicationStage: null,
  applicationSubmittedAt: null,
  documentStatuses: [],
  missingRequiredCount: 0,
  letterStatus: null,
  ycgSignedAt: null,
  sentToStudentAt: null,
  studentSignedAt: null,
  admissionConfirmedAt: null,
  contractGeneratedAt: null,
  contractYcgSignedAt: null,
  contractSentToStudentAt: null,
  contractStudentSignedAt: null,
  contractConfirmedAt: null,
  travelStartedAt: null,
  departedAt: null,
};
const w = (o: Partial<CaseInputs>): CaseInputs => ({ ...base, ...o });

/* ---- derivation --------------------------------------------------------- */
console.log('\nDerivation — the stage implied by the records');
check('empty case is a lead', deriveCaseStage(base), 'new_lead');
check('submitted application',
  deriveCaseStage(w({ applicationStage: 'lead', applicationSubmittedAt: '2026-01-01' })),
  'application_submitted');
check('pending documents put it in review',
  deriveCaseStage(w({ applicationSubmittedAt: '2026-01-01', documentStatuses: ['pending', 'approved'] })),
  'document_review');
check('a rejected document keeps it in review',
  deriveCaseStage(w({ applicationSubmittedAt: '2026-01-01', documentStatuses: ['rejected', 'approved'] })),
  'document_review');
check('missing required keeps it in review even if all uploads are approved',
  deriveCaseStage(w({ applicationSubmittedAt: '2026-01-01', documentStatuses: ['approved'], missingRequiredCount: 2 })),
  'document_review');
check('all approved and nothing missing validates the dossier',
  deriveCaseStage(w({ applicationSubmittedAt: '2026-01-01', documentStatuses: ['approved', 'approved'], missingRequiredCount: 0 })),
  'documents_validated');
check('admitted application',
  deriveCaseStage(w({ applicationStage: 'admitted', documentStatuses: ['approved'] })),
  'admitted');
/**
 * THE DESYNCHRONISATION THIS PREVENTS.
 *
 * The applications screen can advance `application_stage` directly, past
 * `admitted` and on to `letter_issued` or `visa_processing`, without any
 * letter row existing. `deriveCaseStage` used to recognise only `admitted`,
 * so such a case fell through to the DOCUMENT branch and reported
 * `documents_validated` — the case page then offered an admission decision
 * for a student who was already admitted, and the decision was refused
 * because `admitted` is unreachable from `letter_issued`.
 */
check('a decision recorded via the applications screen still reads as admitted',
  deriveCaseStage(w({ applicationStage: 'letter_issued', documentStatuses: ['approved'] })),
  'admitted');
check('and so does visa processing without a letter row',
  deriveCaseStage(w({ applicationStage: 'visa_processing', documentStatuses: ['approved'] })),
  'admitted');
check('so the next action asks for the letter, not for a decision',
  nextActionFor(
    deriveCaseStage(w({ applicationStage: 'letter_issued', documentStatuses: ['approved'] })),
    base,
  ).key,
  'generateLetter');
// An admission_review override must NOT survive a decision that already
// happened — otherwise the page keeps showing a decision panel that fails.
check('and a stale admission_review override is discarded',
  resolveCaseStage(w({ applicationStage: 'letter_issued', documentStatuses: ['approved'] }),
    'admission_review'),
  'admitted');

check('a letter moves it past admission',
  deriveCaseStage(w({ applicationStage: 'admitted', letterStatus: 'issued' })),
  'letter_generated');
// Decision: YCG signing and releasing the letter are two facts, so they are
// two stages. Signed-but-unsent used to derive as "waiting for the student",
// which told the admin to wait for a signature on a document nobody had sent.
check('YCG signature alone is ycg_signed',
  deriveCaseStage(w({ letterStatus: 'issued', ycgSignedAt: '2026-02-01' })),
  'ycg_signed');
check('and it asks the admin to release it, rather than to wait',
  nextActionFor('ycg_signed', base).tone, 'action');
check('releasing it is what starts the wait',
  deriveCaseStage(w({ letterStatus: 'issued', ycgSignedAt: '2026-02-01', sentToStudentAt: '2026-02-02' })),
  'waiting_student_signature');
check('student signature',
  deriveCaseStage(w({ letterStatus: 'issued', ycgSignedAt: '2026-02-01',
    sentToStudentAt: '2026-02-02', studentSignedAt: '2026-02-05' })),
  'student_signed');
check('confirmed admission',
  deriveCaseStage(w({ studentSignedAt: '2026-02-05', admissionConfirmedAt: '2026-02-06' })),
  'admission_confirmed');
check('travel preparation', deriveCaseStage(w({ travelStartedAt: '2026-03-01' })), 'travel_preparation');
// Decision 1: departure is what separates preparing from travelling.
check('departure moves it to travel',
  deriveCaseStage(w({ travelStartedAt: '2026-03-01', departedAt: '2026-03-20' })), 'travel');
check('arrival still wins over departure',
  deriveCaseStage(w({ applicationStage: 'arrived', travelStartedAt: '2026-03-01', departedAt: '2026-03-20' })),
  'completed');
check('departure without preparation still reads as travel',
  deriveCaseStage(w({ departedAt: '2026-03-20' })), 'travel');
check('travel is a waiting state, not an action',
  nextActionFor('travel', base).tone, 'waiting');
check('arrival completes the case',
  deriveCaseStage(w({ applicationStage: 'arrived' })), 'completed');
check('rejection wins over everything',
  deriveCaseStage(w({ applicationStage: 'rejected', letterStatus: 'issued', ycgSignedAt: 'x' })),
  'rejected');
check('withdrawal wins over everything',
  deriveCaseStage(w({ applicationStage: 'withdrawn', admissionConfirmedAt: 'x' })),
  'withdrawn');

/* ---- override ----------------------------------------------------------- */
console.log('\nOverride — a note, not a second source of truth');
const validated = w({ applicationSubmittedAt: '2026-01-01', documentStatuses: ['approved'], missingRequiredCount: 0 });
check('admission_review override holds while the dossier is merely validated',
  resolveCaseStage(validated, 'admission_review'), 'admission_review');
check('override is discarded once the records moved past it',
  resolveCaseStage(w({ applicationStage: 'admitted', letterStatus: 'issued' }), 'admission_review'),
  'letter_generated');
check('a non-overridable stage is ignored',
  resolveCaseStage(validated, 'completed'), 'documents_validated');
check('additional_information applies only during review',
  resolveCaseStage(w({ applicationSubmittedAt: 'x', documentStatuses: ['pending'] }), 'additional_information_required'),
  'additional_information_required');
check('additional_information is dropped once admitted',
  resolveCaseStage(w({ applicationStage: 'admitted' }), 'additional_information_required'),
  'admitted');
check('no override returns the derived stage', resolveCaseStage(validated, null), 'documents_validated');

/* ---- transitions -------------------------------------------------------- */
console.log('\nTransitions — only legal moves');
check('review -> validated is legal', canTransitionCase('document_review', 'documents_validated'), true);
check('review -> admitted is NOT legal', canTransitionCase('document_review', 'admitted'), false);
check('lead cannot jump to a letter', canTransitionCase('new_lead', 'letter_generated'), false);
check('admitted -> letter', canTransitionCase('admitted', 'letter_generated'), true);
check('rejected is terminal', isCaseTerminal('rejected'), true);
check('completed is terminal', isCaseTerminal('completed'), true);
/**
 * WITHDRAWAL IS REACHABLE FROM A CONFIRMED ADMISSION, and this assertion is the
 * inverse of what it used to be.
 *
 * `admission_confirmed` lost its exit when the payment stage was wedged in
 * after it — `admission_confirmed: ['paid']`, with no `withdrawn`. That was an
 * artefact, not a decision: a student can absolutely pull out after being
 * admitted, and the contract stages that replaced payment are precisely when
 * they change their mind.
 */
check('a confirmed admission CAN still be withdrawn', canTransitionCase('admission_confirmed', 'withdrawn'), true);

/* ---- the contract workflow --------------------------------------------- */
console.log('\nThe contract sits between the admission and any travel');
check('admission_confirmed -> contract_generated', canTransitionCase('admission_confirmed', 'contract_generated'), true);
check('contract_generated -> contract_ycg_signed', canTransitionCase('contract_generated', 'contract_ycg_signed'), true);
check('contract_ycg_signed -> contract_sent_to_student', canTransitionCase('contract_ycg_signed', 'contract_sent_to_student'), true);
check('contract_sent_to_student -> contract_student_signed', canTransitionCase('contract_sent_to_student', 'contract_student_signed'), true);
check('contract_student_signed -> contract_confirmed', canTransitionCase('contract_student_signed', 'contract_confirmed'), true);
check('contract_confirmed -> travel_preparation', canTransitionCase('contract_confirmed', 'travel_preparation'), true);

console.log('\nTravel is unreachable until the contract is confirmed');
// The requirement, stated five ways: no contract stage before the last one
// opens travel. If any of these flipped, a case could fly on an unsigned
// agreement.
for (const stage of [
  'admission_confirmed',
  'contract_generated',
  'contract_ycg_signed',
  'contract_sent_to_student',
  'contract_student_signed',
] as const) {
  check(`${stage} cannot start travel`, canTransitionCase(stage, 'travel_preparation'), false);
}

console.log('\nThe contract workflow cannot be skipped');
check('a contract cannot be signed before it exists', canTransitionCase('admission_confirmed', 'contract_ycg_signed'), false);
check('it cannot be sent before YCG signs', canTransitionCase('contract_generated', 'contract_sent_to_student'), false);
check('the student cannot sign one that never left', canTransitionCase('contract_ycg_signed', 'contract_student_signed'), false);
check('it cannot be confirmed before the student signs', canTransitionCase('contract_sent_to_student', 'contract_confirmed'), false);
check('and it cannot jump straight from the admission', canTransitionCase('admission_confirmed', 'contract_confirmed'), false);

console.log('\nA student can withdraw at any point in the contract');
for (const stage of [
  'contract_generated',
  'contract_ycg_signed',
  'contract_sent_to_student',
  'contract_student_signed',
  'contract_confirmed',
] as const) {
  check(`${stage} -> withdrawn`, canTransitionCase(stage, 'withdrawn'), true);
}

console.log('\nPayment is no longer a position in the lifecycle');
// `paid` is gone from the type, so this cannot be written as a transition
// check — the assertion is on the stage list itself.
check('no stage is named paid', (CASE_PATH as readonly string[]).includes('paid'), false);
check('and no milestone is named payment', (CASE_MILESTONES as readonly string[]).includes('payment'), false);

const unreachable = CASE_PATH.filter(
  (s) => s !== 'new_lead' && !Object.values(CASE_TRANSITIONS).some((t) => t.includes(s)),
);
check('every path stage is reachable', unreachable, []);

const badTargets: string[] = [];
for (const [from, targets] of Object.entries(CASE_TRANSITIONS)) {
  for (const to of targets) if (!(to in CASE_TRANSITIONS)) badTargets.push(`${from}->${to}`);
}
check('no transition points at an undeclared stage', badTargets, []);

/* ---- next action -------------------------------------------------------- */
console.log('\nNext action');
check('pending documents ask for review',
  nextActionFor('document_review', w({ documentStatuses: ['pending', 'pending', 'approved'] })).key,
  'reviewDocuments');
check('pending count is carried',
  nextActionFor('document_review', w({ documentStatuses: ['pending', 'pending'] })).values?.count, 2);
check('rejected but nothing pending means we are waiting on the student',
  nextActionFor('document_review', w({ documentStatuses: ['rejected'] })).key, 'awaitingReplacement');
check('validated dossier asks for the admission review',
  nextActionFor('documents_validated', base).key, 'startAdmissionReview');
check('admitted asks for the letter', nextActionFor('admitted', base).key, 'generateLetter');
/**
 * The student is being waited on; the ADMIN still has a move — record the
 * signed copy when it arrives. A `waiting` tone here hid the upload control
 * behind a message that said there was nothing to do.
 *
 * The genuinely idle states are still asserted as waiting below: a case in
 * transit, and one whose documents were rejected.
 */
check('a letter with the student offers the upload',
  nextActionFor('waiting_student_signature', base).key, 'recordStudentSignature');
check('and it is an action, not a wait',
  nextActionFor('waiting_student_signature', base).tone, 'action');
check('travel preparation asks for the departure',
  nextActionFor('travel_preparation', base).key, 'markDeparture');
check('student signed asks for confirmation',
  nextActionFor('student_signed', base).key, 'confirmAdmission');
check('a rejected case is blocked', nextActionFor('rejected', base).tone, 'blocked');

/* ---- the contract's own next actions ------------------------------------
   Every stage of the contract has to name the one move an admin can make from
   it, or the case page renders a workflow with no way forward.            */
for (const [stage, key] of [
  ['admission_confirmed', 'generateContract'],
  ['contract_generated', 'signContract'],
  ['contract_ycg_signed', 'sendContractToStudent'],
  ['contract_sent_to_student', 'recordContractSignature'],
  ['contract_student_signed', 'confirmContract'],
  ['contract_confirmed', 'startTravel'],
] as const) {
  check(`${stage} asks to ${key}`, nextActionFor(stage, base).key, key);
  check(`and ${stage} is an action, not a wait`, nextActionFor(stage, base).tone, 'action');
}

/* Derived from the lifecycle instead of listed by hand: the old hard-coded
   list would have gone on passing after five stages were added to CASE_PATH,
   because a stage it never names cannot fail it.                          */
const missingAction = ([...CASE_PATH, ...CASE_EXCEPTIONS] as CaseStage[])
  .filter((s) => !nextActionFor(s, base).key);
check('every stage yields a next action', missingAction, []);

const badMilestone = (Object.keys(CASE_TRANSITIONS) as CaseStage[]).filter((s) => !milestoneFor(s));
check('every stage maps to a milestone', badMilestone, []);

/* ---- dossier ------------------------------------------------------------ */
console.log('\nDossier requirements');
const doc = (kind: string, status: string, id: string, at: string): StoredDocument =>
  ({ id, student_id: 's', application_id: null, kind, status, storage_path: `p/${id}`,
     file_name: `${kind}.pdf`, size_bytes: 1000, mime_type: 'application/pdf',
     uploaded_by: null, reviewed_by: null, reviewed_at: null, rejection_reason: null,
     created_at: at, updated_at: at } as unknown as StoredDocument);

const empty = buildDossier([], 'first_year');
check('an empty dossier is incomplete', empty.complete, false);
// Three mandatory (passport, photo, diploma) and a fourth optional slot
// (medical certificate) that is rendered but does not block.
check('first-year requires 3 mandatory documents', empty.required, 3);
check('all mandatory slots start missing', empty.missingRequired, 3);
check('slots are rendered even with nothing uploaded', empty.slots.length, 4);

const partial = buildDossier(
  [doc('photo','approved','d1','2026-01-01'), doc('diploma','pending','d2','2026-01-02')],
  'first_year');
check('uploaded counts only what exists', partial.uploaded, 2);
check('approved count', partial.approved, 1);
check('pending count', partial.pending, 1);
check('diploma still missing blocks completion', partial.complete, false);

const FIRST_YEAR_SET = [
  doc('passport','approved','d0','2026-01-01'),
  doc('photo','approved','d1','2026-01-01'),
  doc('photo','approved','d2','2026-01-02'),
  doc('diploma','approved','d3','2026-01-03'),
];

const full = buildDossier(FIRST_YEAR_SET, 'first_year');
check('all mandatory approved completes the dossier', full.complete, true);
check('optional medical certificate does not block', full.missingRequired, 0);

/**
 * THE PASSPORT IS MANDATORY, AND IT IS NOT THE TYPED NUMBER.
 *
 * `buildDossier` sees documents only — it has no access to
 * `student_identity.passport_number` and must not. A dossier holding every
 * other document is incomplete without the scan, and that is what stops an
 * admission being decided on a number nobody checked.
 */
const noPassport = buildDossier(
  FIRST_YEAR_SET.filter((d) => d.kind !== 'passport'),
  'first_year');
check('a dossier without the passport document is incomplete', noPassport.complete, false);
check('and the passport is the one slot missing', noPassport.missingRequired, 1);
check('the passport slot reports itself missing',
  noPassport.slots.find((s) => s.kind === 'passport')?.status, 'missing');

const transfer = buildDossier(FIRST_YEAR_SET, 'transfer');
check('a transfer additionally requires a transcript', transfer.complete, false);
// Five: passport, photo, diploma, transcript, university_records. A transfer
// continues a degree begun elsewhere, so the record of what was already
// studied is part of the decision.
check('transfer has 5 mandatory slots', transfer.required, 5);
check('the first-year set alone leaves two transfer slots missing',
  transfer.missingRequired, 2);

const transferComplete = buildDossier(
  [...FIRST_YEAR_SET,
   doc('transcript','approved','d4','2026-01-04'),
   doc('university_records','approved','d5','2026-01-05')],
  'transfer');
check('a full transfer dossier completes', transferComplete.complete, true);

/* ---- education background ------------------------------------------------ */
console.log('\nEducation background — stated, not inferred');
const transcriptOnly = [doc('transcript','pending','t1','2026-01-01')];

check('with nothing stated, a transcript still implies a transfer',
  resolveEducationBackground(null, transcriptOnly), 'transfer');
check('with nothing stated and no evidence, first year',
  resolveEducationBackground(null, []), 'first_year');
check('university records are transfer evidence too',
  resolveEducationBackground(undefined, [doc('university_records','approved','u1','2026-01-01')]),
  'transfer');

// The point of the whole change: a STATED value is never overruled by uploads.
check('a stated transfer wins with no transcript on file',
  resolveEducationBackground('transfer', []), 'transfer');
check('a stated first_year wins even with a transcript on file',
  resolveEducationBackground('first_year', transcriptOnly), 'first_year');

/**
 * THE BUG THIS EXISTS TO PREVENT.
 *
 * A transfer applicant who has not yet uploaded a transcript used to be read
 * as first-year, so the transcript was never listed as required, so the
 * dossier reported itself COMPLETE and the admission gate opened on an
 * incomplete file. The requirement was satisfied by the absence of the
 * document it was checking for.
 */
const firstYearSet = [
  doc('passport','approved','a0','2026-01-01'),
  doc('photo','approved','a1','2026-01-01'),
  doc('photo','approved','a2','2026-01-02'),
  doc('diploma','approved','a3','2026-01-03'),
];
check('inferred background reports a transfer dossier as complete (the old bug)',
  buildDossier(firstYearSet, resolveEducationBackground(null, firstYearSet)).complete, true);
check('the stated background keeps it incomplete',
  buildDossier(firstYearSet, resolveEducationBackground('transfer', firstYearSet)).complete, false);

const reuploaded = buildDossier(
  [doc('photo','rejected','old','2026-01-01'), doc('photo','pending','new','2026-02-01')],
  'first_year');
const slot = reuploaded.slots.find((s) => s.kind === 'photo');
check('a re-upload replaces the rejected one in its slot', slot?.documentId, 'new');
check('and the slot reflects the new status', slot?.status, 'pending');

const extras = buildDossier([doc('contract','approved','x1','2026-01-01')], 'first_year');
check('unrequested uploads are still surfaced', extras.extras.length, 1);

check('next pending is the oldest waiting document',
  nextPendingSlot(buildDossier(
    [doc('photo','pending','p2','2026-02-01'), doc('passport','pending','p1','2026-01-01')],
    'first_year'))?.documentId,
  'p1');
check('a settled dossier has no next document', nextPendingSlot(full), null);

/* ---- view-model safety -------------------------------------------------- */
console.log('\nNo sensitive fields in the checklist');
const leaked = Object.keys(partial.slots[0] ?? {}).filter((k) =>
  ['storage_path', 'passport_number', 'uploaded_by', 'reviewed_by'].includes(k));
check('requirement slots carry no storage path or reviewer id', leaked, []);

console.log(`\n  passed=${pass} failed=${fail}\n`);
process.exit(fail === 0 ? 0 : 1);
