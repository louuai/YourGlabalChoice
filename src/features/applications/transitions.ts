import type { ApplicationStage } from '@/types';

/**
 * STAGE TRANSITIONS
 * =================
 *
 * A typed map, not a workflow engine. Nine stages and a handful of legal moves
 * do not need a state machine library, and one would hide the rules behind an
 * abstraction nobody reads.
 *
 * The stages themselves come from `public.application_stage` in the database —
 * none are invented here, and none may be added without a migration.
 *
 * WHY EACH EDGE EXISTS
 *  · Progress is linear through the admissions pipeline, because each step
 *    depends on the previous one being finished.
 *  · `under_review` may go back to `documents_pending` — the single most
 *    common real move, when a reviewer finds a file missing or unreadable.
 *  · `rejected` and `withdrawn` are reachable from any live stage, and are
 *    terminal. A rejected application is not resumed; a fresh one is created,
 *    so the history of the first decision stays intact.
 *  · `arrived` is terminal. There is nothing after arrival.
 *
 * This map is enforced in the repository, not just used to render buttons.
 * Hiding a control is a UI convenience; refusing the transition is the rule.
 */
export const STAGE_TRANSITIONS = {
  lead: ['documents_pending', 'withdrawn'],
  documents_pending: ['under_review', 'withdrawn'],
  under_review: ['admitted', 'documents_pending', 'rejected', 'withdrawn'],
  admitted: ['letter_issued', 'withdrawn'],
  letter_issued: ['visa_processing', 'withdrawn'],
  visa_processing: ['arrived', 'withdrawn'],
  arrived: [],
  rejected: [],
  withdrawn: [],
} as const satisfies Record<ApplicationStage, readonly ApplicationStage[]>;

/** Stages reachable from `from`. Empty for terminal stages. */
export function allowedTransitions(from: ApplicationStage): readonly ApplicationStage[] {
  return STAGE_TRANSITIONS[from];
}

export function canTransition(from: ApplicationStage, to: ApplicationStage): boolean {
  return (STAGE_TRANSITIONS[from] as readonly ApplicationStage[]).includes(to);
}

export function isTerminal(stage: ApplicationStage): boolean {
  return STAGE_TRANSITIONS[stage].length === 0;
}

/**
 * Visual weight for a transition control.
 *
 * `rejected` and `withdrawn` end an application, so they must not look like
 * the same kind of action as advancing one. The destructive styling is the
 * only thing standing between a tired reviewer and an irreversible click.
 */
export function transitionTone(to: ApplicationStage): 'primary' | 'outline' | 'destructive' {
  if (to === 'rejected') return 'destructive';
  if (to === 'withdrawn' || to === 'documents_pending') return 'outline';
  return 'primary';
}
