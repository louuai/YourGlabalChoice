import { z } from 'zod';

/**
 * ADMISSION DECISION — INPUT CONTRACT
 * ===================================
 *
 * Deliberately free of `server-only`: the client component that renders the
 * three dialogs imports `DECISION_REASON_MIN_LENGTH` from here so the form's
 * disabled state and the server's refusal are the same number rather than two
 * numbers that agree today.
 *
 * The schema itself is parsed on the server. Nothing here is a control — it is
 * the shape check that runs *before* the repository re-derives the case from
 * stored records and decides for itself whether the decision is allowed.
 */

/**
 * Long enough to be a sentence, short enough not to be a wall.
 *
 * Ten characters is the same floor the document rejection uses, and the same
 * floor `documents_rejection_reason_ck` enforces in PostgreSQL. A reason a
 * student cannot act on generates a support thread and a second identical
 * upload, so it is worth refusing at every layer.
 */
export const DECISION_REASON_MIN_LENGTH = 10;
export const DECISION_REASON_MAX_LENGTH = 500;

export const admissionDecisionTypes = ['admit', 'reject', 'request_information'] as const;
export type AdmissionDecisionType = (typeof admissionDecisionTypes)[number];

/**
 * One schema, three shapes.
 *
 * `superRefine` rather than a discriminated union of three object schemas,
 * because the input arrives as `FormData` — every field is a string or absent,
 * and a union would have to be discriminated before the strings were coerced.
 * The rule expressed is exactly: a reason is required for anything that is not
 * an admission.
 */
export const admissionDecisionSchema = z
  .object({
    applicationId: z.string().min(1),
    decision: z.enum(admissionDecisionTypes),
    /** The rejection reason, or the note describing what is still needed. */
    reason: z.string().trim().max(DECISION_REASON_MAX_LENGTH).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.decision === 'admit') return;
    if ((data.reason?.length ?? 0) < DECISION_REASON_MIN_LENGTH) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'A decision the student cannot act on is not a decision',
      });
    }
  });

export type AdmissionDecisionInput = z.infer<typeof admissionDecisionSchema>;
