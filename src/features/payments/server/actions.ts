/**
 * SUPERSEDED — SAFE TO DELETE THIS FILE.
 *
 * `recordPayment` wrote the six `applications.payment_*` columns, which are
 * now a deprecated copy of `public.payments`. Replaced by
 * `./ledger-actions.ts`. `ApplicationRepository.recordPayment` was removed
 * with it, so there is exactly one way to record money.
 *
 * The old READ path is untouched and still works:
 * `/admin/applications/[id]/receipt` and its .docx route continue to resolve
 * receipts issued under the old scheme.
 *
 * See the note in
 * `src/features/payments/components/payment-actions.tsx`.
 */
export {};
