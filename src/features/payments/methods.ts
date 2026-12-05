import type { PaymentMethod } from '@/types';

/**
 * THE FOUR WAYS MONEY ARRIVES AT YCG
 *
 * Taken from the paper receipt book the office already uses, which prints them
 * as four tick boxes in this order. The database enum `payment_method` carries
 * the same four values, and this array is typed as that enum — adding a fifth
 * method to the migration without adding it here fails the build rather than
 * quietly producing a receipt with no box ticked.
 *
 * Plain data, no `server-only`: the dialog, the panel and the receipt all need
 * it, and two of those run in the browser.
 */
export const PAYMENT_METHODS = ['cash', 'check', 'credit_card', 'money_order'] as const;

export type PaymentMethodName = (typeof PAYMENT_METHODS)[number];

/** Compile-time proof that the list and the database enum agree, both ways. */
const _exhaustive: PaymentMethod extends PaymentMethodName
  ? PaymentMethodName extends PaymentMethod
    ? true
    : never
  : never = true;
void _exhaustive;
