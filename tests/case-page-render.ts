/**
 * CASE PAGE — RENDER CONTRACT
 * ===========================
 *
 * What an admin actually SEES on /admin/students/[id], for four lifecycle
 * states, in all four locales.
 *
 * WHAT THIS PROVES, AND WHAT IT DOES NOT
 *
 * It runs the real projection pipeline the page runs — the repositories, then
 * `resolveEducationBackground`, `buildDossier`, `resolveCaseStage`,
 * `nextActionFor` — and then resolves every message key the case page and the
 * admission panel render, through the same ICU translator next-intl uses, in
 * en, fr, ar and ru. A key that is missing, misspelled or untranslated fails
 * here rather than appearing as `crm.admission.admitTitle` on somebody's
 * screen.
 *
 * It is NOT a browser test. It does not prove CSS, focus order or that Radix
 * mounted a dialog. It proves the three things that actually broke in
 * practice: a raw key reaching the DOM, a sensitive field reaching a view
 * model, and a control being offered in a state where the action would be
 * refused.
 *
 * Run:  npx tsx tests/case-page-render.ts
 */
import { readFileSync } from 'node:fs';
import { createTranslator } from 'use-intl';
import { mockRepositories } from '@/lib/data/mock/repositories';
import { MOCK_APPLICATIONS, MOCK_DOCUMENTS, MOCK_LETTERS, MOCK_STUDENTS } from '@/lib/data/mock/fixtures';
import type { RepositoryContext } from '@/lib/data/types';
import {
  CASE_EXCEPTIONS,
  CASE_PATH,
  nextActionFor,
  resolveCaseStage,
  type CaseInputs,
  type CaseStage,
} from '@/features/cases/lifecycle';
import { buildDossier, resolveEducationBackground } from '@/features/cases/requirements';
import { getDirection, locales, type Locale } from '@/i18n/routing';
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

function caseFor(key: string): Application {
  const student = MOCK_STUDENTS.find((s) => s.email === `${key}@example.test`)!;
  return MOCK_APPLICATIONS.find((a) => a.student_id === student.id)!;
}

/** The page's own projection, reproduced with the page's own functions. */
function project(application: Application) {
  const documents = MOCK_DOCUMENTS.filter((d) => d.student_id === application.student_id);
  const letter = MOCK_LETTERS.find((l) => l.application_id === application.id) ?? null;
  const background = resolveEducationBackground(application.education_background, documents);
  const dossier = buildDossier(documents, background);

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
  return {
    stage,
    background,
    dossier,
    action: nextActionFor(stage, inputs),
    outstanding: dossier.slots
      .filter((s) => s.mandatory && s.status !== 'approved')
      .map((s) => s.kind),
  };
}

/** Mirrors `postureFor` in the panel. */
function postureFor(stage: CaseStage) {
  if (stage === 'admission_review') return 'open';
  if (['new_lead', 'application_submitted', 'document_review', 'documents_validated'].includes(stage))
    return 'tooEarly';
  if (stage === 'additional_information_required') return 'waiting';
  if (stage === 'rejected') return 'rejected';
  if (stage === 'withdrawn') return 'closed';
  return 'admitted';
}

const MESSAGES = Object.fromEntries(
  locales.map((l) => [l, JSON.parse(readFileSync(`messages/${l}.json`, 'utf8'))]),
) as Record<Locale, Record<string, unknown>>;

/**
 * next-intl types message keys from the literal shape of the catalogue. Here
 * the catalogue is read from disk at runtime, so the keys are strings — the
 * whole point being to look up keys the compiler has never seen. This is the
 * one place a loose signature is correct rather than lazy.
 */
type LooseTranslator = (key: string, values?: Record<string, string | number>) => string;

function translator(
  locale: Locale,
  options?: { onError?: (error: unknown) => void; fallback?: boolean },
): LooseTranslator {
  const create = createTranslator as unknown as (
    config: Record<string, unknown>,
  ) => LooseTranslator;

  return create({
    locale,
    messages: MESSAGES[locale],
    namespace: 'crm',
    ...(options?.onError ? { onError: options.onError } : {}),
    ...(options?.fallback
      ? { getMessageFallback: ({ key }: { key: string }) => `__MISSING__${key}` }
      : {}),
  });
}

/** All seventeen states — the path plus the three exits. */
const ALL_STAGES: CaseStage[] = [...CASE_PATH, ...CASE_EXCEPTIONS];

async function main() {
  const repos = mockRepositories;

  /* ---- the four states the case page has to render ----------------------- */
  const SCENARIOS = [
    { key: 'w06', label: 'admission_review (first year, complete)', stage: 'admission_review' },
    { key: 'w17', label: 'admission_review (transfer, incomplete)', stage: 'admission_review' },
    { key: 'w07', label: 'admitted', stage: 'admitted' },
    { key: 'w14', label: 'rejected', stage: 'rejected' },
    { key: 'w04', label: 'additional_information_required', stage: 'additional_information_required' },
  ] as const;

  console.log('\nCase states are reachable from the fixtures');
  const projections = SCENARIOS.map((scenario) => {
    const application = caseFor(scenario.key);
    const projected = project(application);
    check(`${scenario.label} renders as ${scenario.stage}`, projected.stage, scenario.stage);
    return { scenario, application, projected };
  });

  /* ---- action visibility ------------------------------------------------- */
  console.log('\nDecision controls appear only where the decision is legal');
  for (const { scenario, projected } of projections) {
    const posture = postureFor(projected.stage);
    const controlsRendered = posture === 'open';
    check(
      `${scenario.label}: controls ${controlsRendered ? 'shown' : 'hidden'}`,
      controlsRendered,
      scenario.stage === 'admission_review',
    );
  }

  const incomplete = projections.find((p) => p.scenario.key === 'w17')!;
  check('the incomplete transfer offers the panel but disables admit',
    incomplete.projected.dossier.complete, false);
  check('and names what is outstanding rather than counting it',
    [...incomplete.projected.outstanding].sort(), ['transcript', 'university_records']);

  const complete = projections.find((p) => p.scenario.key === 'w06')!;
  check('the complete first-year case can be admitted', complete.projected.dossier.complete, true);

  /* ---- next action ------------------------------------------------------- */
  console.log('\nNext action per state');
  check('admission review asks for the decision',
    complete.projected.action.key, 'decideAdmission');
  check('admitted asks for the letter',
    projections.find((p) => p.scenario.key === 'w07')!.projected.action.key, 'generateLetter');
  check('rejected is blocked',
    projections.find((p) => p.scenario.key === 'w14')!.projected.action.tone, 'blocked');
  check('information requested is a waiting state',
    projections.find((p) => p.scenario.key === 'w04')!.projected.action.key, 'awaitingInformation');

  /* ---- program information ----------------------------------------------- */
  console.log('\nProgram information on the case');
  for (const { scenario, application } of projections) {
    const program = application.program_id
      ? await repos.programs.getById(admin, application.program_id)
      : null;
    check(`${scenario.label}: a program resolves`, Boolean(program), true);
    check(`${scenario.label}: it carries an institution and a place`,
      Boolean(program && program.university && program.city && program.country), true);
  }

  /* ---- nothing sensitive crosses into the view model --------------------- */
  console.log('\nNo sensitive field reaches the panel');
  const SENSITIVE = ['passport_number', 'date_of_birth', 'storage_path', 'signed_storage_path'];
  for (const { scenario, application, projected } of projections) {
    const program = application.program_id
      ? await repos.programs.getById(admin, application.program_id)
      : null;
    // Exactly the object the page hands to <AdmissionDecisionPanel />.
    const view = {
      applicationId: application.id,
      studentName: MOCK_STUDENTS.find((s) => s.id === application.student_id)!.full_name,
      caseStage: projected.stage,
      decidedAt: application.decided_at,
      informationRequest:
        application.case_stage_override === 'additional_information_required' &&
        application.case_override_note
          ? { note: application.case_override_note, at: application.case_override_at }
          : null,
      background: projected.background,
      program,
      dossier: {
        approved: projected.dossier.approved,
        required: projected.dossier.required,
        missingRequired: projected.dossier.missingRequired,
        pending: projected.dossier.pending,
        rejected: projected.dossier.rejected,
        complete: projected.dossier.complete,
        outstanding: projected.outstanding,
      },
    };
    const serialised = JSON.stringify(view);
    const leaked = SENSITIVE.filter((field) => serialised.includes(field));
    check(`${scenario.label}: view model carries none of ${SENSITIVE.join(', ')}`, leaked, []);
  }

  /* ---- every rendered key resolves, in every locale ----------------------- */
  console.log('\nEvery message the case page renders, in all four locales');

  const staticKeys = [
    'caseSection.admission', 'caseHeader.program', 'caseHeader.destination',
    'dossier.title', 'columns.student', 'columns.reference', 'columns.stage',
    'detail.application', 'detail.submitted', 'detail.decided',
    'admission.education', 'admission.program', 'admission.decision',
    'admission.dossierComplete', 'admission.informationRequested',
    'admission.programActive', 'admission.programInactive', 'admission.programUnknown',
    'admission.admit', 'admission.reject', 'admission.requestInformation',
    'admission.admitBlocked', 'admission.admitTitle', 'admission.admitDescription',
    'admission.confirmAdmit', 'admission.rejectTitle', 'admission.rejectDescription',
    'admission.confirmReject', 'admission.rejectReasonLabel', 'admission.rejectReasonPlaceholder',
    'admission.requestTitle', 'admission.requestDescription', 'admission.confirmRequest',
    'admission.requestNoteLabel', 'admission.requestNotePlaceholder',
    'actions.cancel', 'actions.openApplication',
    'educationBackground.first_year', 'educationBackground.transfer',
    'educationBackground.first_yearHelp', 'educationBackground.transferHelp',
    'errors.dossierIncomplete', 'errors.notInAdmissionReview', 'errors.invalidInput',
    'errors.forbidden', 'errors.notFound', 'errors.invalidTransition',
    'errors.reasonRequired', 'errors.unknown',
    ...(['open', 'tooEarly', 'admitted', 'rejected', 'waiting', 'closed'] as const).flatMap((p) => [
      `admission.posture.${p}`,
      `admission.unavailable.${p}`,
    ]),
    ...(['passport', 'photo', 'diploma', 'transcript', 'university_records',
      'baccalaureate', 'medical_certificate', 'contract', 'other'] as const)
      .map((k) => `documentKind.${k}`),

    /* ---- F6/F7: the letter, signature and travel workflow -------------- */
    'caseSection.letterAndSignatures', 'caseSection.travel',
    'letterSection.noneTitle', 'letterSection.noneNotYet',
    'letterWorkflow.readyToGenerate', 'letterWorkflow.notVerifiable',
    'letterWorkflow.pending', 'letterWorkflow.signatures', 'letterWorkflow.ycg',
    'letterWorkflow.student', 'letterWorkflow.signed', 'letterWorkflow.notSigned',
    'letterWorkflow.bothSigned', 'letterWorkflow.sealCaption',
    'letterWorkflow.returnedDocument', 'letterWorkflow.openSigned',
    'letterWorkflow.signedUnavailable', 'letterWorkflow.openWorkspace',
    'letterWorkflow.uploadLabel', 'letterWorkflow.uploadStorageNotice',
    ...(['generated', 'ycgSigned', 'sentToStudent', 'studentSigned', 'admissionConfirmed'] as const)
      .map((s) => `letterWorkflow.step.${s}`),
    ...(['generate', 'signYcg', 'markSent', 'recordSignature', 'confirm'] as const)
      .flatMap((s) => [
        `letterWorkflow.action.${s}`,
        `letterWorkflow.confirm.${s}.title`,
        `letterWorkflow.confirm.${s}.description`,
        `letterWorkflow.confirm.${s}.cta`,
      ]),
    'travel.notYet', 'travel.pending', 'travel.complete',
    ...(['preparation', 'departed', 'arrived'] as const).map((s) => `travel.step.${s}`),
    ...(['start_preparation', 'depart', 'arrive'] as const).flatMap((s) => [
      `travel.action.${s}`,
      `travel.confirm.${s}.title`,
      `travel.confirm.${s}.description`,
      `travel.confirm.${s}.cta`,
    ]),
    /* ---- payments: a LEDGER beside the workflow, not a step in it -------
       Every key the case panel, both dialogs and the purple prompt render.  */
    'caseSection.payment',
    'payment.heading', 'payment.noApplication',
    'payment.notConfiguredTitle', 'payment.notConfiguredBody',
    'payment.totalDue', 'payment.totalPaid', 'payment.remaining', 'payment.lastPayment',
    'payment.history', 'payment.noPaymentsYet', 'payment.settledNotice',
    'payment.viewAll', 'payment.openLedger',
    'payment.methodLabel', 'payment.referenceLabel', 'payment.referenceHint',
    'payment.field.totalDue', 'payment.field.totalDueHint', 'payment.field.currency',
    'payment.field.amount', 'payment.field.paidOn', 'payment.field.paidOnHint',
    ...(['cash', 'check', 'credit_card', 'money_order'] as const)
      .map((m) => `payment.methods.${m}`),
    ...(['setUp', 'edit', 'record'] as const).flatMap((m) => [
      `payment.action.${m}`,
      `payment.dialog.${m}.title`,
      `payment.dialog.${m}.description`,
      `payment.dialog.${m}.cta`,
    ]),
    /* The purple next-action line. `settled` has no CTA, on purpose — there is
       nothing left to record and a control the repository would refuse is
       worse than none — so only two CTA keys exist. */
    ...(['setUp', 'record', 'settled'] as const).map((k) => `payment.prompt.${k}`),
    'payment.prompt.cta.setUp', 'payment.prompt.cta.record',
    ...(['notConfigured', 'unpaid', 'partial', 'paid'] as const)
      .map((s) => `paymentStatus.${s}`),
    /* The dashboard. */
    'payments.title', 'payments.subtitle', 'payments.searchPlaceholder',
    'payments.mixedCurrencies',
    'empty.paymentsTitle', 'empty.paymentsBody',
    ...(['accountExists', 'noAccount', 'amountInvalid', 'currencyInvalid', 'dateInvalid',
      'exceedsBalance', 'belowPaid', 'currencyLocked', 'concurrentPayment'] as const)
      .map((k) => `errors.${k}`),


    /* ---- the contract workflow, which replaced payment in the lifecycle --- */
    'caseSection.contract', 'caseMilestone.contract',
    'contract.notYet', 'contract.pending',
    'contract.signatures', 'contract.ycg', 'contract.student',
    'contract.signed', 'contract.notSigned', 'contract.bothSigned',
    'contract.document', 'contract.openContract',
    'contract.downloadPdf',
    'contract.returnedDocument', 'contract.openSigned', 'contract.signedUnavailable',
    'contract.uploadLabel', 'contract.uploadStorageNotice',
    'errors.alreadyGenerated', 'errors.contractNotGenerated', 'errors.signedContractMissing',
    /* The six sentences that tell an admin what to do next — one per stage the
       contract can be at, the confirmed end state included. A missing one is a
       panel that shows five ticks and no instruction.                        */
    ...(['admissionConfirmed', 'generated', 'ycgSigned', 'sentToStudent',
      'studentSigned', 'confirmed'] as const).map((s) => `contract.guidance.${s}`),
    ...(['generated', 'ycgSigned', 'sentToStudent', 'studentSigned', 'confirmed'] as const)
      .map((s) => `contract.step.${s}`),
    ...(['generate', 'sign_ycg', 'mark_sent', 'record_student_signature', 'confirm'] as const)
      .flatMap((s) => [
        `contract.action.${s}`,
        `contract.confirm.${s}.title`,
        `contract.confirm.${s}.description`,
        `contract.confirm.${s}.cta`,
      ]),
    ...(['generateContract', 'signContract', 'sendContractToStudent',
      'recordContractSignature', 'confirmContract'] as const)
      .flatMap((k) => [`caseAction.${k}`, `caseAction.cta.${k}`]),

    'caseActions.dossierTitle', 'caseActions.dossierDescription',
    'caseActions.dossierContents', 'caseActions.dossierDownload',
    'caseActions.dossierUnavailable',
    ...(['alreadySigned', 'alreadySent', 'alreadyConfirmed', 'notSignedByYcg',
      'notSignedByStudent', 'notSentToStudent', 'signedLetterMissing',
      'unsupportedFileType', 'storageUnavailable', 'letterNotIssued', 'notAdmitted',
    ] as const).map((k) => `errors.${k}`),
    'caseAction.sendLetterToStudent', 'caseAction.cta.sendLetterToStudent',
    'caseAction.recordStudentSignature', 'caseAction.cta.recordStudentSignature',
    'caseAction.markDeparture', 'caseAction.cta.markDeparture',
    'caseAction.signLetter', 'caseAction.cta.signLetter',
    'caseAction.confirmAdmission', 'caseAction.cta.confirmAdmission',
    'caseAction.startTravel', 'caseAction.cta.startTravel',
    'caseAction.awaitingArrival', 'caseAction.caseComplete',
    ...(['ycg_signed', 'waiting_student_signature', 'student_signed',
      'admission_confirmed', 'contract_generated', 'contract_ycg_signed',
      'contract_sent_to_student', 'contract_student_signed', 'contract_confirmed',
      'travel_preparation', 'travel', 'completed',
    ] as const).map((s) => `caseStage.${s}`),
  ];

  const parameterised: Array<[string, Record<string, string | number>]> = [
    ['admission.decidedOn', { date: '12/01/2026' }],
    ['admission.dossierIncomplete', { count: 2 }],
    ['admission.programYears', { years: 6 }],
    ['admission.reasonHelp', { min: 10 }],
    ['dossier.approvedOf', { approved: 3, required: 3 }],
    ['documents.countPending', { count: 1 }],
    ['documents.countRejected', { count: 1 }],
    ['letterWorkflow.uploadHelp', { max: 20 }],
    ['contract.uploadHelp', { max: 20 }],
    // The Agreement number is the case reference; a locale that dropped the
    // placeholder would print a contract header with no number in it.
    ['contract.agreementNumber', { reference: 'YCG-2026-000012' }],
    // Each of these states a figure; a locale that dropped the placeholder
    // would show a balance with no number in it.
    ['payment.field.remainingHint', { amount: '$1,500' }],
    ['payment.prompt.record', { amount: '$1,500' }],
    ['payment.countPayments', { count: 3 }],
    ['payment.openReceiptFor', { number: 'YCG-2026-000012/02' }],
    ['payment.downloadReceiptFor', { number: 'YCG-2026-000012/02' }],
  ];

  for (const locale of locales) {
    const missing: string[] = [];
    // next-intl renders the key path when a message is absent. Recording the
    // error is what turns "a raw key appeared on screen" into a test failure.
    const t = translator(locale, {
      onError: (error) => missing.push(String((error as Error).message ?? error)),
      fallback: true,
    });

    const rendered: string[] = [];
    for (const key of staticKeys) rendered.push(t(key));
    for (const [key, values] of parameterised) rendered.push(t(key, values));

    // Every case stage and every next-action message the four states produce.
    for (const { projected } of projections) {
      rendered.push(t(`caseStage.${projected.stage}`));
      rendered.push(t(`caseAction.${projected.action.key}`, projected.action.values ?? {}));
      if (projected.action.tone === 'action') {
        rendered.push(t(`caseAction.cta.${projected.action.key}`));
      }
    }

    /**
     * EVERY actionable stage must have a button label — not just the five
     * scenarios above.
     *
     * The next-action panel renders a CTA whenever the tone is `action`, so a
     * stage that gained an action but not a `cta.*` key would ship a button
     * reading `crm.caseAction.cta.markDeparture`. This walks all seventeen.
     */
    for (const stage of ALL_STAGES) {
      const action = nextActionFor(stage, {
        applicationStage: null, applicationSubmittedAt: null, documentStatuses: [],
        missingRequiredCount: 0, letterStatus: null, ycgSignedAt: null, sentToStudentAt: null,
        studentSignedAt: null, admissionConfirmedAt: null,
        contractGeneratedAt: null, contractYcgSignedAt: null, contractSentToStudentAt: null,
        contractStudentSignedAt: null, contractConfirmedAt: null,
        travelStartedAt: null, departedAt: null,
      });
      rendered.push(t(`caseAction.${action.key}`, action.values ?? {}));
      if (action.tone === 'action') rendered.push(t(`caseAction.cta.${action.key}`));
    }

    check(`${locale}: no missing message`, missing, []);
    check(
      `${locale}: no raw key reaches the output`,
      rendered.filter((value) => value.startsWith('__MISSING__') || value.startsWith('crm.')),
      [],
    );
    check(
      `${locale}: nothing renders empty`,
      rendered.filter((value) => value.trim().length === 0),
      [],
    );
  }

  /* ---- the English strings are actually translated ----------------------- */
  console.log('\nThe new strings are translated, not copied');
  for (const locale of ['fr', 'ar', 'ru'] as const) {
    const en = translator('en');
    const other = translator(locale);
    const identical = [
      'admission.admit',
      'admission.reject',
      'admission.admitTitle',
      'admission.admitDescription',
      'admission.rejectDescription',
      'admission.requestDescription',
      'educationBackground.first_year',
      'educationBackground.transfer',
      'errors.dossierIncomplete',
    ].filter((key) => en(key) === other(key));
    check(`${locale}: no English left in the new admission strings`, identical, []);
  }

  /* ---- direction --------------------------------------------------------- */
  console.log('\nDirection');
  check('Arabic renders right-to-left', getDirection('ar'), 'rtl');
  check('the other three do not', locales.filter((l) => getDirection(l) === 'rtl'), ['ar']);

  /**
   * The panel and its controls must be direction-agnostic.
   *
   * Tailwind's physical utilities (`ml-`, `pr-`, `text-left`, `left-0`) pin an
   * element to a side of the viewport regardless of writing direction, which
   * is how an Arabic layout ends up with its icon on the wrong edge. The
   * logical equivalents (`ms-`, `pe-`, `text-start`, `start-0`) follow `dir`.
   */
  const PHYSICAL = /\b(ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r)-[a-z0-9[]/;
  const TEXT_ALIGN = /\btext-(left|right)\b/;
  for (const file of [
    'src/features/admissions/components/admission-decision-panel.tsx',
    'src/features/admissions/components/admission-decision-actions.tsx',
    'src/features/letters/components/case-letter-panel.tsx',
    'src/features/letters/components/letter-workflow-actions.tsx',
    'src/features/cases/components/case-travel-panel.tsx',
    'src/features/cases/components/travel-actions.tsx',
  ]) {
    const source = readFileSync(file, 'utf8');
    check(`${file}: no physical margins, padding or insets`, PHYSICAL.test(source), false);
    check(`${file}: no physical text alignment`, TEXT_ALIGN.test(source), false);
  }

  console.log(`\n  passed=${pass} failed=${fail}\n`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
