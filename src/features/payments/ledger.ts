import type { PaymentStatus } from '@/lib/data/types';

/**
 * THE PAYMENT ARITHMETIC, IN ONE PLACE
 * ====================================
 *
 * Both repositories derive the same summary from the same rule, so it lives
 * here rather than twice. A mock that rounded differently from the Supabase
 * path would be a difference nobody notices until a student's balance is a
 * cent out on one screen and not the other.
 *
 * NOT `server-only`. The panel and the dashboard both render a status badge,
 * and both run in the browser.
 *
 * MONEY IS numeric(12,2) IN THE DATABASE AND A NUMBER HERE.
 *
 * That is exact to two decimal places at the database and NOT exact in
 * JavaScript: 0.1 + 0.2 is 0.30000000000000004, and a ledger that sums a
 * hundred instalments in floating point will eventually show a balance of
 * -0.00000000001 where zero belongs. So every sum below goes through
 * `roundMoney`, which is the one place that behaviour is contained. It is not
 * decoration — `statusFor` compares a sum against a total, and without it a
 * fully-paid account can read as `partial`.
 */

/** Two decimal places, exactly, from a sum that may carry float noise. */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Sums amounts the way a ledger must: rounded once, at the end. */
export function sumAmounts(amounts: readonly number[]): number {
  return roundMoney(amounts.reduce((total, amount) => total + amount, 0));
}

/**
 * The status, derived from the two figures and nothing else.
 *
 * `totalDue === null` means no account has been opened, which is a different
 * fact from "the account is open and empty" — the dashboard shows them
 * differently and an admin acts on them differently (set one up, versus chase
 * the money).
 *
 * The comparison is `>=` rather than `===` so an account whose total was later
 * LOWERED to exactly what has been paid still reads as settled. It cannot go
 * below that — the database refuses it — so `>` is unreachable and harmless.
 */
export function statusFor(totalDue: number | null, totalPaid: number): PaymentStatus {
  if (totalDue === null) return 'notConfigured';
  if (totalPaid <= 0) return 'unpaid';
  return roundMoney(totalPaid) >= roundMoney(totalDue) ? 'paid' : 'partial';
}

/** What is still owed. Never negative, and null when nothing is agreed. */
export function remainingFor(totalDue: number | null, totalPaid: number): number | null {
  if (totalDue === null) return null;
  return Math.max(0, roundMoney(totalDue - totalPaid));
}

/**
 * `YCG-2026-000012/02`.
 *
 * The application reference plus the payment's position in that case's
 * history. Unique per payment, sorts correctly, and a student holding two
 * slips can see they belong to the same file.
 *
 * Zero-padded to two digits because `…/2` beside `…/11` reads as a typo, and
 * un-padded because a case with a hundred instalments is not a case this
 * product is modelling.
 */
export function receiptNumberFor(applicationReference: string, sequence: number): string {
  return `${applicationReference}/${String(sequence).padStart(2, '0')}`;
}

/** ISO 4217, as the account and every payment must carry it. */
export const CURRENCY_PATTERN = /^[A-Z]{3}$/;

/**
 * The currencies the client actually invoices in, offered in the set-up
 * dialog. Not a closed set at the database — `currency ~ '^[A-Z]{3}$'` accepts
 * any ISO code — because pinning the schema to a list would mean a migration
 * the first time a student pays in a currency nobody predicted.
 */
export const PAYMENT_CURRENCIES = ['USD', 'EUR', 'UZS', 'GBP', 'RUB'] as const;
