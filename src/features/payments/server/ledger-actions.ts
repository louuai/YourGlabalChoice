'use server';

import { z } from 'zod';
import { requireRole } from '@/lib/auth/guards';
import { revalidateAdmin } from '@/lib/data/revalidate';
import { getRepositories, repositoryContext } from '@/lib/data';
import { PAYMENT_METHODS } from '../methods';
import { CURRENCY_PATTERN } from '../ledger';
import type { ActionResult } from '@/types';

/**
 * THE PAYMENT LEDGER — SERVER ACTIONS
 * ===================================
 *
 * Three actions: open the account, correct it, append a payment. All
 * admin-only, and none of them decides anything — every rule is re-checked in
 * the repository against stored rows, and the two that matter most (an amount
 * above the balance, a currency that is not the account's) are re-checked a
 * third time by `payments_before_insert()` in the database.
 *
 * THE AMOUNT IS AN INPUT HERE, AND THAT IS THE POINT.
 *
 * The superseded `recordPayment` in `./actions.ts` deliberately refused to
 * take one, because under the old all-or-nothing scheme the figure was the
 * programme's price and a typed number could only be wrong. A ledger inverts
 * that: the operator is the only party who knows that 500 arrived today. What
 * they still may NOT name is the receipt number or the balance printed on the
 * slip — those are derived inside the database, from stored rows.
 *
 * RECORDING A PAYMENT MOVES NO CASE. There is no lifecycle call in this file,
 * by design. `revalidateAdmin()` refreshes the screens that render money; the
 * stage is not one of them.
 */

const applicationId = z.string().min(1);

/**
 * Money as a string from the form, coerced once, here.
 *
 * `z.coerce.number()` on `''` yields 0, which would sail past a `.positive()`
 * check written the other way round — so emptiness is rejected before
 * coercion. Two decimal places, matching `numeric(12,2)`: a third would be
 * silently rounded by the database and the receipt would disagree with what
 * the admin typed.
 */
const amountSchema = z
  .string()
  .trim()
  .min(1)
  .refine((value) => /^\d{1,10}([.,]\d{1,2})?$/.test(value), 'Use a figure like 500 or 500.50')
  .transform((value) => Number(value.replace(',', '.')))
  .refine((value) => Number.isFinite(value) && value > 0, 'The amount must be above zero');

const accountSchema = z.object({
  applicationId,
  totalDue: amountSchema,
  currency: z.string().trim().toUpperCase().regex(CURRENCY_PATTERN, 'Use an ISO code like EUR'),
  note: z.string().trim().max(500).optional().transform((v) => (v ? v : undefined)),
});

const recordSchema = z.object({
  applicationId,
  amount: amountSchema,
  method: z.enum(PAYMENT_METHODS),
  // The day the money arrived, which may be earlier than today. The database
  // column is a `date`, so the format is fixed rather than locale-dependent.
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  reference: z.string().trim().max(60).optional().transform((v) => (v ? v : undefined)),
  note: z.string().trim().max(500).optional().transform((v) => (v ? v : undefined)),
});

function fail(error: string | undefined): ActionResult {
  return { ok: false, error: `crm.errors.${error ?? 'unknown'}` };
}

/** Opens the account. Refuses if one exists — this is not an upsert. */
export async function openPaymentAccount(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsed = accountSchema.safeParse({
    applicationId: formData.get('applicationId'),
    totalDue: formData.get('totalDue'),
    currency: formData.get('currency'),
    note: formData.get('note') ?? undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: 'crm.errors.invalidInput',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { applicationId: id, ...input } = parsed.data;
  const result = await getRepositories().payments.openAccount(
    repositoryContext(user),
    id,
    input,
    user.id,
  );
  if (!result.ok) return fail(result.error);

  revalidateAdmin();
  return { ok: true, data: undefined };
}

/**
 * Corrects the agreed total.
 *
 * Not a way to erase money: the repository and the database both refuse a
 * total below what the ledger already holds, and refuse a currency change once
 * any payment exists.
 */
export async function updatePaymentAccount(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsed = accountSchema.safeParse({
    applicationId: formData.get('applicationId'),
    totalDue: formData.get('totalDue'),
    currency: formData.get('currency'),
    note: formData.get('note') ?? undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: 'crm.errors.invalidInput',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { applicationId: id, ...input } = parsed.data;
  const result = await getRepositories().payments.updateAccount(
    repositoryContext(user),
    id,
    input,
    user.id,
  );
  if (!result.ok) return fail(result.error);

  revalidateAdmin();
  return { ok: true, data: undefined };
}

/**
 * Appends one payment and returns its id, so the caller can go straight to the
 * receipt for THAT payment rather than to a cumulative one.
 */
export async function recordLedgerPayment(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  const user = await requireRole('admin');

  const parsed = recordSchema.safeParse({
    applicationId: formData.get('applicationId'),
    amount: formData.get('amount'),
    method: formData.get('method'),
    paidOn: formData.get('paidOn'),
    reference: formData.get('reference') ?? undefined,
    note: formData.get('note') ?? undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: 'crm.errors.invalidInput',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { applicationId: id, ...input } = parsed.data;
  const result = await getRepositories().payments.record(
    repositoryContext(user),
    id,
    input,
    user.id,
  );
  if (!result.ok || !result.id) return fail(result.error) as ActionResult<{ id: string }>;

  revalidateAdmin();
  return { ok: true, data: { id: result.id } };
}
