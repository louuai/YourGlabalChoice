'use client';

import { useCallback, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import type { ActionResult } from '@/types';

/**
 * RUNNING A WORKFLOW MUTATION FROM A BUTTON
 * =========================================
 *
 * Every workflow control in this product does the same four things: disable
 * itself, call a Server Action, show what went wrong, and repaint the page.
 * They were each doing it by hand, and they were each doing it with a bug.
 *
 * THE BUG, REPORTED FROM PRODUCTION
 *
 *   "Démarrer l'examen d'admission" spins for ever. The work IS done — the
 *   partner dashboard already shows the case as under review — but the button
 *   never comes back. Reloading the page shows the correct state.
 *
 * THE CAUSE. The pattern was:
 *
 *     startTransition(async () => {
 *       const result = await action(formData);
 *       router.refresh();                  // ← inside the transition
 *     });
 *
 * `router.refresh()` called inside a transition makes that transition's
 * `isPending` stay true until the refetched server render arrives AND commits.
 * So the spinner is no longer reporting "the mutation is running"; it is
 * reporting "the whole page is being re-fetched", which is a different, longer,
 * and much more fragile thing. A slow round trip to a remote database, a
 * request that never settles, a redeploy mid-flight — any of them strands the
 * button in a state that says the work has not happened when it has. That is
 * the worst thing a control can say.
 *
 * It never reproduced against local mock data, where the refetch takes
 * milliseconds. It reproduces against a real hosted database, which is where
 * it was reported.
 *
 * THE FIX. The pending state belongs to the MUTATION, not to the repaint:
 *
 *   · `pending` is true from the click until the action answers, and no longer.
 *   · The refresh is fired AFTER that, deliberately outside any transition. It
 *     repaints when it repaints; if it is slow, the page is briefly stale —
 *     which is visibly and honestly different from a control that appears
 *     stuck.
 *   · A rejected action — a dropped connection, a throw after the write
 *     committed — is caught and surfaced. An action that fails must SAY so.
 *
 * `error` is an i18n KEY, not a sentence: the caller translates it in its own
 * namespace, exactly as these components already did. `fieldErrors` carries the
 * per-input messages a validating action returns, for the forms that show them
 * next to the field rather than in one banner.
 */
export type WorkflowAction<T = void> = () => Promise<ActionResult<T>>;

export function useWorkflowAction(options?: { fallbackError?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const fallback = options?.fallbackError ?? 'crm.errors.unknown';

  /**
   * Runs the action, then refreshes.
   *
   * Returns whether it succeeded, so a caller can close its dialog or reset
   * its form — and only on success, which is the other thing the hand-written
   * versions kept getting subtly different.
   */
  const run = useCallback(
    async <T,>(action: WorkflowAction<T>, onSuccess?: (data: T) => void): Promise<boolean> => {
      setError(null);
      setFieldErrors({});
      setPending(true);
      try {
        const result = await action();
        if (!result.ok) {
          setError(result.error);
          setFieldErrors(result.fieldErrors ?? {});
          return false;
        }
        onSuccess?.(result.data);
        /**
         * OUTSIDE the pending window, and outside any transition. The mutation
         * is finished; this is the page catching up. Firing it before
         * `setPending(false)` would rebuild exactly the bug described above.
         */
        setPending(false);
        router.refresh();
        return true;
      } catch {
        setError(fallback);
        return false;
      } finally {
        // Safe to call twice: the success path has already cleared it, and
        // this is what covers the error and rejection paths.
        setPending(false);
      }
    },
    [fallback, router],
  );

  return { pending, error, setError, fieldErrors, setFieldErrors, run };
}
