import type { ApplicationStage, DocumentStatus, LetterStatus } from '@/types';

/**
 * THE CASE LIFECYCLE
 * ==================
 *
 * `application_stage` answers "where does the ADMISSION stand?" — it is the
 * academic decision, it lives in a database enum, and F1–F4 are built on it.
 * It is not changed or renamed here.
 *
 * `CaseStage` answers a different question: "where does the STUDENT stand in
 * YCG's operation?" That spans work the admission stage knows nothing about —
 * whether the dossier is complete, whether the letter came back signed,
 * whether the student is preparing to travel.
 *
 * DERIVED FIRST, PERSISTED ONLY WHERE IT MUST BE
 *
 * Most of this lifecycle is already implied by records that exist. If every
 * required document is approved, the dossier IS complete — storing a second
 * "documents_validated" flag beside that fact would create two sources of
 * truth that drift the first time a document is re-opened. So `deriveCaseStage`
 * computes what it can from the application, the documents and the letter.
 *
 * Two states cannot be derived, because nothing in the data records them:
 *
 *   · `admission_review`            — an admin has picked the case up but has
 *                                     not decided. Indistinguishable from
 *                                     "dossier complete, untouched".
 *   · `additional_information_required` — an admin asked for something specific.
 *                                     Not the same as a rejected document.
 *
 * Those are the ONLY two the `case_stage_override` column exists for. The rule
 * is in `resolveCaseStage`: an override wins only while it remains consistent
 * with the derived state, so an override can never strand a case in a stage the
 * underlying records have already moved past.
 *
 * EXTENDING THIS FOR F6 AND F7
 *
 * F6 (letter + signature) and F7 (travel) add stages at the END of the order
 * below and edges to `CASE_TRANSITIONS`. Both already have their stages
 * declared here, and the migration already carries the columns they will read,
 * so neither needs a schema change or a rewrite of this module — only the
 * derivation branches marked `F6` and `F7`.
 */

export type CaseStage =
  | 'new_lead'
  | 'application_submitted'
  | 'document_review'
  | 'additional_information_required'
  | 'documents_validated'
  | 'admission_review'
  | 'admitted'
  | 'letter_generated'
  | 'ycg_signed'
  | 'waiting_student_signature'
  | 'student_signed'
  | 'admission_confirmed'
  // ---- the contract, which mirrors the letter ----------------------------
  | 'contract_generated'
  | 'contract_ycg_signed'
  | 'contract_sent_to_student'
  | 'contract_student_signed'
  | 'contract_confirmed'
  | 'travel_preparation'
  | 'travel'
  | 'completed'
  | 'rejected'
  | 'withdrawn';

/**
 * The happy path, in order. Drives the progress rail and lets the UI ask
 * "is this stage behind or ahead of where we are?" without a lookup table.
 *
 * Exception states are deliberately absent — they are exits from the path,
 * not positions on it. Rendering `rejected` as a further step would suggest a
 * refused case is nearly finished.
 */
export const CASE_PATH: readonly CaseStage[] = [
  'new_lead',
  'application_submitted',
  'document_review',
  'documents_validated',
  'admission_review',
  'admitted',
  'letter_generated',
  'ycg_signed',
  'waiting_student_signature',
  'student_signed',
  'admission_confirmed',
  'contract_generated',
  'contract_ycg_signed',
  'contract_sent_to_student',
  'contract_student_signed',
  'contract_confirmed',
  'travel_preparation',
  'travel',
  'completed',
] as const;

/** Exception states. Reachable from most live stages, and terminal or resumable. */
export const CASE_EXCEPTIONS: readonly CaseStage[] = [
  'additional_information_required',
  'rejected',
  'withdrawn',
] as const;

/**
 * The rail groups the fourteen path stages into the six milestones an admin
 * actually thinks in. Showing fourteen dots would be precise and unreadable.
 */
export type CaseMilestone =
  | 'application'
  | 'documents'
  | 'admission'
  | 'letter'
  | 'signed'
  | 'contract'
  | 'travel';

export const CASE_MILESTONES: readonly CaseMilestone[] = [
  'application',
  'documents',
  'admission',
  'letter',
  'signed',
  'contract',
  'travel',
] as const;

const STAGE_MILESTONE: Record<CaseStage, CaseMilestone> = {
  new_lead: 'application',
  application_submitted: 'application',
  document_review: 'documents',
  additional_information_required: 'documents',
  documents_validated: 'documents',
  admission_review: 'admission',
  admitted: 'admission',
  letter_generated: 'letter',
  ycg_signed: 'letter',
  waiting_student_signature: 'signed',
  student_signed: 'signed',
  admission_confirmed: 'signed',
  // Five stages, one milestone. The rail shows "contract" as a single dot for
  // the same reason it shows "letter" as one: an admin thinks in documents,
  // not in signature timestamps.
  contract_generated: 'contract',
  contract_ycg_signed: 'contract',
  contract_sent_to_student: 'contract',
  contract_student_signed: 'contract',
  contract_confirmed: 'contract',
  travel_preparation: 'travel',
  travel: 'travel',
  completed: 'travel',
  // Exceptions keep the milestone they occurred in, so the rail still shows
  // how far the case got before it stopped.
  rejected: 'admission',
  withdrawn: 'application',
};

export function milestoneFor(stage: CaseStage): CaseMilestone {
  return STAGE_MILESTONE[stage];
}

/**
 * Legal moves. The UI renders only these, and any mutation re-checks them —
 * hiding a control is a convenience, not a rule.
 *
 * `withdrawn` is reachable from every live stage: a student can pull out at
 * any point. `rejected` is only reachable where a decision is actually being
 * made; refusing a case before its documents have been read is not a decision.
 */
const LIVE_EXITS: readonly CaseStage[] = ['withdrawn'];

export const CASE_TRANSITIONS: Record<CaseStage, readonly CaseStage[]> = {
  new_lead: ['application_submitted', ...LIVE_EXITS],
  application_submitted: ['document_review', ...LIVE_EXITS],
  document_review: [
    'documents_validated',
    'additional_information_required',
    ...LIVE_EXITS,
  ],
  additional_information_required: ['document_review', ...LIVE_EXITS],
  documents_validated: ['admission_review', ...LIVE_EXITS],
  admission_review: [
    'admitted',
    'rejected',
    'additional_information_required',
    ...LIVE_EXITS,
  ],
  admitted: ['letter_generated', ...LIVE_EXITS],
  // ---- F6 territory: the letter and its two signatures -------------------
  letter_generated: ['ycg_signed', ...LIVE_EXITS],
  ycg_signed: ['waiting_student_signature', ...LIVE_EXITS],
  waiting_student_signature: ['student_signed', ...LIVE_EXITS],
  student_signed: ['admission_confirmed', ...LIVE_EXITS],
  /* ---- the contract, which mirrors the letter exactly --------------------
     generate -> YCG signs -> released to the student -> the returned signed
     copy is recorded -> an admin confirms it. The same five moves as the
     admission letter, for the same reason: it is a document two parties sign.

     WITHDRAWAL IS REACHABLE FROM EVERY ONE OF THEM. A student can pull out
     while a contract is being signed — that is precisely when they change
     their mind — and `admission_confirmed` had lost its exit as an artefact of
     the payment stage that used to sit here. Restored.                      */
  admission_confirmed: ['contract_generated', ...LIVE_EXITS],
  contract_generated: ['contract_ycg_signed', ...LIVE_EXITS],
  contract_ycg_signed: ['contract_sent_to_student', ...LIVE_EXITS],
  contract_sent_to_student: ['contract_student_signed', ...LIVE_EXITS],
  contract_student_signed: ['contract_confirmed', ...LIVE_EXITS],
  // THE GATE ON TRAVEL. Nothing is booked before the contract is confirmed;
  // `applications_travel_order_ck` says the same thing in the database, so the
  // rule holds against a caller that never goes through this module.
  contract_confirmed: ['travel_preparation', ...LIVE_EXITS],
  // ---- F7 territory: travel ----------------------------------------------
  travel_preparation: ['travel', ...LIVE_EXITS],
  travel: ['completed'],
  completed: [],
  rejected: [],
  withdrawn: [],
};

export function canTransitionCase(from: CaseStage, to: CaseStage): boolean {
  return CASE_TRANSITIONS[from].includes(to);
}

export function isCaseTerminal(stage: CaseStage): boolean {
  return CASE_TRANSITIONS[stage].length === 0;
}

/* -------------------------------------------------------------------------- */
/*  Derivation                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Everything the derivation is allowed to look at. Deliberately primitive —
 * no repository, no fetching — so this is a pure function that can be tested
 * exhaustively and reused by any caller that already has the records.
 */
export type CaseInputs = {
  applicationStage: ApplicationStage | null;
  applicationSubmittedAt: string | null;
  /** Status of every document currently on file, required or not. */
  documentStatuses: readonly DocumentStatus[];
  /** How many required documents have no approved upload yet. */
  missingRequiredCount: number;
  letterStatus: LetterStatus | null;
  /** F6 — set when YCG counter-signs. Null until then. */
  ycgSignedAt: string | null;
  /**
   * F6 — set when the signed letter is handed to the student.
   *
   * This is what separates `ycg_signed` from `waiting_student_signature`.
   * Without it the two were indistinguishable and `ycg_signed` was
   * unreachable: a letter YCG had stamped but not yet released and a letter
   * sitting in the student's hands produced the same derived stage, and the
   * admin was told to wait for a signature on a document nobody had sent.
   */
  sentToStudentAt: string | null;
  /** F6 — set when the student's signed copy is received. */
  studentSignedAt: string | null;
  /** F6 — set when an admin validates the fully signed letter. */
  admissionConfirmedAt: string | null;
  /* ---- the contract -------------------------------------------------------
     Five timestamps, mirroring the five the letter already carries. They live
     on `applications` rather than on a `contracts` table for now — see the
     migration `20261801000000_contract_workflow.sql` for why, and for what
     happens to them when the contract DOCUMENT gets its own table.

     PAYMENT USED TO BE HERE. `paymentReceivedAt` was the gate between
     `admission_confirmed` and travel; it is gone from the lifecycle entirely
     and payments are becoming their own feature. The COLUMNS and the recorded
     payments are untouched — see the migration.                             */
  /** Set when the contract document is produced. */
  contractGeneratedAt: string | null;
  /** Set when YCG counter-signs it. */
  contractYcgSignedAt: string | null;
  /**
   * Set when the signed contract is released to the student.
   *
   * Separates `contract_ycg_signed` from `contract_sent_to_student` for the
   * same reason `sentToStudentAt` separates the two letter stages: a contract
   * YCG has stamped but not yet released, and one sitting in the student's
   * hands, are different situations and the admin's move differs.
   */
  contractSentToStudentAt: string | null;
  /** Set when the student's signed copy comes back. */
  contractStudentSignedAt: string | null;
  /**
   * Set when an admin validates the fully signed contract.
   *
   * THE GATE ON TRAVEL. `applications_travel_order_ck` refuses a
   * `travel_started_at` without it, so the rule holds even against a caller
   * that never goes through this module.
   */
  contractConfirmedAt: string | null;
  /** F7 — set when travel preparation opens (admission confirmed, logistics begin). */
  travelStartedAt: string | null;
  /**
   * F7 — set when the student has actually DEPARTED.
   *
   * This is what separates `travel_preparation` from `travel`. Without it the
   * two stages were indistinguishable and `travel` was unreachable: preparing
   * to fly and being in the air produced the same derived stage. Arrival is a
   * third, separate signal (`applicationStage === 'arrived'`).
   */
  departedAt: string | null;
};

/**
 * The operational stage implied by the records, ignoring any override.
 *
 * Read top-down: the latest thing that has demonstrably happened wins.
 */
export function deriveCaseStage(input: CaseInputs): CaseStage {
  // ---- terminal outcomes on the application itself ------------------------
  if (input.applicationStage === 'withdrawn') return 'withdrawn';
  if (input.applicationStage === 'rejected') return 'rejected';

  // ---- F7: travel --------------------------------------------------------
  // Read in reverse chronological order — the latest thing that demonstrably
  // happened wins. Arrival ends the case; departure means in transit;
  // otherwise logistics are still being arranged.
  if (input.applicationStage === 'arrived') return 'completed';
  if (input.departedAt) return 'travel';
  if (input.travelStartedAt) return 'travel_preparation';

  /* ---- the contract ------------------------------------------------------
     Between the confirmed admission and any travel arrangement, and read in
     reverse chronological order like every other block here: the latest thing
     that demonstrably happened wins.

     A PAYMENT BRANCH USED TO SIT HERE, immediately after the admission. It is
     gone: payments are no longer a position in this lifecycle.              */
  if (input.contractConfirmedAt) return 'contract_confirmed';
  if (input.contractStudentSignedAt) return 'contract_student_signed';
  if (input.contractSentToStudentAt) return 'contract_sent_to_student';
  if (input.contractYcgSignedAt) return 'contract_ycg_signed';
  if (input.contractGeneratedAt) return 'contract_generated';

  // ---- F6: the letter and its signatures ---------------------------------
  if (input.admissionConfirmedAt) return 'admission_confirmed';
  if (input.studentSignedAt) return 'student_signed';
  // Signed by YCG, then released to the student. Two facts, two stages — see
  // `sentToStudentAt`.
  if (input.sentToStudentAt) return 'waiting_student_signature';
  if (input.ycgSignedAt) return 'ycg_signed';

  if (input.letterStatus === 'issued') return 'letter_generated';
  if (input.letterStatus === 'draft') return 'letter_generated';

  /* ---- admission ---------------------------------------------------------
     EVERY academic stage FROM `admitted` ONWARD means the decision was made.

     This used to test `=== 'admitted'` only, and that was wrong. The
     application-stage enum continues past it — `letter_issued`,
     `visa_processing` — and the applications screen can still advance it
     directly (F1–F4 `advanceStage`, which predates this lifecycle and remains
     a legitimate control).

     When that happened, the two axes came apart: the application said
     "letter_issued" while this function fell through to the document branch
     and reported `documents_validated`. The case page then offered an
     admission decision for a student who was already admitted, and the
     decision was refused — `admitted` is not reachable from `letter_issued`
     in STAGE_TRANSITIONS — with "that stage change is not allowed here".

     The letter branches above run first, so a case that HAS a letter still
     reports `letter_generated` or later. This is only the fallback for a
     decision recorded without one.                                          */
  const DECIDED: readonly (ApplicationStage | null)[] = [
    'admitted',
    'letter_issued',
    'visa_processing',
  ];
  if (DECIDED.includes(input.applicationStage)) return 'admitted';

  // ---- documents ---------------------------------------------------------
  const hasDocuments = input.documentStatuses.length > 0;
  const anyRejected = input.documentStatuses.includes('rejected');
  const anyPending = input.documentStatuses.includes('pending');
  const dossierComplete =
    hasDocuments && input.missingRequiredCount === 0 && !anyPending && !anyRejected;

  if (dossierComplete) return 'documents_validated';
  if (hasDocuments && (anyPending || anyRejected || input.missingRequiredCount > 0)) {
    return 'document_review';
  }

  // ---- application -------------------------------------------------------
  if (input.applicationSubmittedAt) return 'application_submitted';
  if (input.applicationStage) return 'new_lead';
  return 'new_lead';
}

/**
 * The stage the UI should show: the override when one is set AND still makes
 * sense, otherwise the derived value.
 *
 * The consistency test is the important part. An override is a note that an
 * admin is mid-decision; it must not survive the records moving on. If the
 * derived stage has already advanced past the override, the records win —
 * otherwise a case whose letter has been issued could still be displaying
 * "admission review" because somebody clicked a button last week.
 */
export function resolveCaseStage(
  input: CaseInputs,
  override: CaseStage | null,
): CaseStage {
  const derived = deriveCaseStage(input);
  if (!override) return derived;

  // Only the two undeductible states may override at all.
  if (override !== 'admission_review' && override !== 'additional_information_required') {
    return derived;
  }

  const derivedIndex = CASE_PATH.indexOf(derived);
  const overrideIndex = CASE_PATH.indexOf(override);

  // `additional_information_required` is off-path; it applies only while the
  // dossier is genuinely still in review.
  if (override === 'additional_information_required') {
    return derived === 'document_review' || derived === 'documents_validated'
      ? override
      : derived;
  }

  // `admission_review` holds only until the records show a decision.
  return overrideIndex >= derivedIndex ? override : derived;
}

/* -------------------------------------------------------------------------- */
/*  Next action                                                               */
/* -------------------------------------------------------------------------- */

/**
 * What the admin should do next, as data rather than as prose in a component.
 *
 * `tone` drives emphasis, never meaning — the label always says what the
 * action is. `href` is null when the action lives on the case page itself,
 * which is most of them: the point of F5 is that the work happens here.
 */
export type NextActionTone = 'action' | 'waiting' | 'done' | 'blocked';

export type NextAction = {
  /** i18n key suffix under `crm.caseAction.*`. */
  key: string;
  tone: NextActionTone;
  /** Values interpolated into the message, e.g. a pending count. */
  values?: Record<string, string | number>;
  /** Anchor or route for the primary control, or null when it acts in place. */
  href: string | null;
  /** Which in-page section the action belongs to, for scroll targeting. */
  section: 'documents' | 'admission' | 'letter' | 'contract' | 'travel' | 'application' | null;
};

export function nextActionFor(
  stage: CaseStage,
  input: CaseInputs,
): NextAction {
  const pending = input.documentStatuses.filter((s) => s === 'pending').length;
  const rejected = input.documentStatuses.filter((s) => s === 'rejected').length;

  switch (stage) {
    case 'new_lead':
      return { key: 'awaitingApplication', tone: 'waiting', href: null, section: 'application' };

    case 'application_submitted':
      return { key: 'startDocumentReview', tone: 'action', href: null, section: 'documents' };

    case 'document_review': {
      if (pending > 0) {
        return {
          key: 'reviewDocuments',
          tone: 'action',
          values: { count: pending },
          href: null,
          section: 'documents',
        };
      }
      if (rejected > 0) {
        return {
          key: 'awaitingReplacement',
          tone: 'waiting',
          values: { count: rejected },
          href: null,
          section: 'documents',
        };
      }
      return {
        key: 'awaitingDocuments',
        tone: 'waiting',
        values: { count: input.missingRequiredCount },
        href: null,
        section: 'documents',
      };
    }

    case 'additional_information_required':
      return { key: 'awaitingInformation', tone: 'waiting', href: null, section: 'documents' };

    case 'documents_validated':
      return { key: 'startAdmissionReview', tone: 'action', href: null, section: 'admission' };

    case 'admission_review':
      return { key: 'decideAdmission', tone: 'action', href: null, section: 'admission' };

    case 'admitted':
      return { key: 'generateLetter', tone: 'action', href: null, section: 'letter' };

    case 'letter_generated':
      return { key: 'signLetter', tone: 'action', href: null, section: 'letter' };

    case 'ycg_signed':
      // YCG has stamped it. Nothing happens next until somebody releases it,
      // and that is the admin's move — so this is an action, not a wait.
      return { key: 'sendLetterToStudent', tone: 'action', href: null, section: 'letter' };

    case 'waiting_student_signature':
      /**
       * The STUDENT is being waited on, but the ADMIN still has a move: record
       * the signed copy the moment it arrives.
       *
       * This was a `waiting` state with no control, which left the panel
       * saying "waiting for the student" while the upload sat unlabelled
       * further down the page — the admin had to know where to look. The tone
       * is `action` because there is something to do here; the message still
       * says plainly that the letter is with the student.
       */
      return { key: 'recordStudentSignature', tone: 'action', href: null, section: 'letter' };

    case 'student_signed':
      return { key: 'confirmAdmission', tone: 'action', href: null, section: 'letter' };

    /* ---- the contract, step by step ------------------------------------
       Deliberately the same shape as the letter block above, because it is
       the same workflow on a different document. `recordPayment` used to be
       the action at `admission_confirmed`; generating the contract is.      */
    case 'admission_confirmed':
      return { key: 'generateContract', tone: 'action', href: null, section: 'contract' };

    case 'contract_generated':
      return { key: 'signContract', tone: 'action', href: null, section: 'contract' };

    case 'contract_ycg_signed':
      // Stamped but not released. Releasing it is the admin's move, so this is
      // an action rather than a wait — exactly as `ycg_signed` is for the
      // letter.
      return { key: 'sendContractToStudent', tone: 'action', href: null, section: 'contract' };

    case 'contract_sent_to_student':
      /**
       * The STUDENT is being waited on, and the message says so — but the
       * ADMIN still has a move: record the signed copy the moment it arrives.
       * A `waiting` panel with no control leaves the operator hunting for
       * where to do that, which is the mistake `waiting_student_signature`
       * already made once for the letter.
       */
      return { key: 'recordContractSignature', tone: 'action', href: null, section: 'contract' };

    case 'contract_student_signed':
      return { key: 'confirmContract', tone: 'action', href: null, section: 'contract' };

    case 'contract_confirmed':
      return { key: 'startTravel', tone: 'action', href: null, section: 'travel' };

    case 'travel_preparation':
      // Same reasoning as the signature wait: logistics are under way, and the
      // admin's move is to record the departure when the student flies.
      return { key: 'markDeparture', tone: 'action', href: null, section: 'travel' };

    case 'travel':
      // The student is in transit. Nothing for the admin to do but record the
      // arrival when it happens, so this is a waiting state, not an action.
      return { key: 'awaitingArrival', tone: 'waiting', href: null, section: 'travel' };

    case 'completed':
      return { key: 'caseComplete', tone: 'done', href: null, section: null };

    case 'rejected':
      return { key: 'caseRejected', tone: 'blocked', href: null, section: null };

    case 'withdrawn':
      return { key: 'caseWithdrawn', tone: 'blocked', href: null, section: null };
  }
}
