import type { DossierState } from '@/features/cases/requirements';
import type { ApplicationStage } from '@/types';

/**
 * WHAT THE AGENCY SHOULD DO NEXT
 * ==============================
 *
 * A PROJECTION, NOT A SECOND LIFECYCLE. Nothing here decides, stores or
 * advances anything: it reads the stage the application already has and the
 * dossier `buildDossier()` already built, and answers one question — is this
 * case waiting on the agency, or on YCG?
 *
 * WHY IT IS NOT `nextActionFor()`
 *
 * `features/cases/lifecycle.ts` answers the same question for the ADMIN, and
 * its answers are admin verbs: review these documents, record a decision,
 * issue the letter. Handing those to a partner would tell an agency to do
 * things it is not allowed to do — and every one of those actions is refused
 * by the repository and by RLS. The two audiences genuinely have different
 * next actions on the same case, which is why this is a separate, tiny
 * function rather than a flag on that one.
 *
 * The canonical state is still the canonical state. This function OWNS no
 * facts: give it the same stage and the same dossier and it is a pure
 * restatement of them from the agency's side of the desk.
 */

export type PartnerActionTone = 'action' | 'waiting' | 'done' | 'closed';

export type PartnerNextAction = {
  /** i18n key suffix under `partner.nextAction.*`. */
  key: string;
  tone: PartnerActionTone;
  values?: Record<string, string | number>;
  /** True when the agency itself is the blocker. Drives every "attention" view. */
  needsPartner: boolean;
};

/** The dossier facts this projection needs, from either shape that carries them. */
export type DossierFacts = {
  missing: number;
  rejected: number;
  pending: number;
};

/** From a full `DossierState` — the student page has one. */
export function factsFromDossier(dossier: DossierState): DossierFacts {
  return {
    // Only MANDATORY slots count as missing. An optional slot nobody filled is
    // not an outstanding task, and counting it would put every case in the
    // attention list forever.
    missing: dossier.slots.filter((s) => s.mandatory && s.status === 'missing').length,
    rejected: dossier.rejected,
    pending: dossier.pending,
  };
}

/**
 * The order of these branches is the order of urgency, and it is deliberate:
 * a rejected document is named before a missing one because it is a task the
 * agency has already failed once, and a case that is entirely with YCG says so
 * rather than saying nothing.
 */
/**
 * Cases where nothing is owed any more.
 *
 * A withdrawn application does not have "2 missing documents" — the
 * requirement went away with the case, and a list that still demands them is
 * asking an agency to work on something that no longer exists. Exported so the
 * screens and this projection agree on which stages those are.
 */
export const SETTLED_STAGES: readonly ApplicationStage[] = ['arrived', 'rejected', 'withdrawn'];

export function isSettled(stage: ApplicationStage): boolean {
  return SETTLED_STAGES.includes(stage);
}

export function partnerNextAction(
  stage: ApplicationStage,
  facts: DossierFacts,
): PartnerNextAction {
  // ---- finished, one way or the other -------------------------------------
  if (stage === 'rejected') return { key: 'closedRejected', tone: 'closed', needsPartner: false };
  if (stage === 'withdrawn') return { key: 'closedWithdrawn', tone: 'closed', needsPartner: false };
  if (stage === 'arrived') return { key: 'arrived', tone: 'done', needsPartner: false };

  // ---- the paperwork, which is the agency's job ---------------------------
  //
  // Checked BEFORE the later stages: a case can reach `admitted` with an
  // optional document still rejected, and the agency should still be told.
  if (facts.rejected > 0) {
    return {
      key: 'replaceRejected',
      tone: 'action',
      values: { count: facts.rejected },
      needsPartner: true,
    };
  }
  if (facts.missing > 0) {
    return {
      key: 'uploadMissing',
      tone: 'action',
      values: { count: facts.missing },
      needsPartner: true,
    };
  }

  // ---- everything below here is waiting on YCG ----------------------------
  if (stage === 'letter_issued') return { key: 'letterIssued', tone: 'done', needsPartner: false };
  if (stage === 'visa_processing') {
    return { key: 'visaProcessing', tone: 'waiting', needsPartner: false };
  }
  if (stage === 'admitted') return { key: 'admitted', tone: 'done', needsPartner: false };

  if (facts.pending > 0) {
    return {
      key: 'awaitingReview',
      tone: 'waiting',
      values: { count: facts.pending },
      needsPartner: false,
    };
  }

  // `lead` is a case that exists without a submitted application. A partner
  // cannot produce one — their intake submits in the same breath — so this is
  // reachable only for a student an admin created by hand.
  if (stage === 'lead') return { key: 'awaitingSubmission', tone: 'waiting', needsPartner: false };

  return { key: 'awaitingReview', tone: 'waiting', values: { count: 0 }, needsPartner: false };
}
