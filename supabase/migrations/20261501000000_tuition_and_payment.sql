-- ============================================================================
--  TUITION, AND THE PAYMENT THAT OPENS TRAVEL
--
--  WHAT THIS ADDS, AND WHY THE SCHEMA COULD NOT ALREADY DO IT
--
--  The workflow gains one step: after the admission is confirmed on the signed
--  letter, the student pays, an admin records that payment, and a receipt is
--  issued. Only then does travel preparation open.
--
--  Nothing in the schema could express it. `programs` had NO price column at
--  all — not an amount, not a currency — so "the amount of the program the
--  student chose" referred to a fact the database did not hold. That is what
--  this migration puts in place first.
--
--  ONE PAYMENT, NOT A LEDGER
--
--  The paper receipt book has "amount of account / this payment / balance due",
--  which is the shape of an instalment plan. This is deliberately NOT that: the
--  decision taken was a single all-or-nothing payment, so the amount recorded
--  IS the amount of account and the balance due is always zero.
--
--  Should instalments ever be needed, they do NOT belong in more columns here.
--  They belong in a `payments` table with one row per instalment, and this
--  column set becomes a view over its sum. Widening `applications` a second
--  time is how a ledger ends up half-modelled.
--
--  MONEY AS numeric, NEVER float
--
--  `numeric(12,2)` holds an exact decimal. A float cannot represent 0.10 and
--  a tuition figure that drifts by a cent between the screen and the receipt
--  is a receipt somebody has to explain.
-- ============================================================================

-- ---------------------------------------------------------------------------
--  1. What a program costs
--
--  Nullable: every existing row predates the column and inventing a price
--  would be worse than showing none. A program with no price simply cannot
--  have a payment recorded against it — see the guard in the application layer
--  and the CHECK below, which refuses a zero or negative amount outright.
-- ---------------------------------------------------------------------------

alter table public.programs
  add column if not exists tuition_amount numeric(12,2)
    check (tuition_amount is null or tuition_amount > 0),
  add column if not exists tuition_currency text not null default 'USD'
    check (tuition_currency ~ '^[A-Z]{3}$');

comment on column public.programs.tuition_amount is
  'Tuition for one academic year, as invoiced by the institute. Null until the client supplies it; a program without it cannot have a payment recorded.';
comment on column public.programs.tuition_currency is
  'ISO 4217. Defaults to USD because the receipt book is printed in dollars.';

-- ---------------------------------------------------------------------------
--  2. How the money arrived
--
--  The four boxes on the paper receipt, and nothing else. An enum rather than
--  free text so the receipt can tick the right box without matching strings.
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_type where typname = 'payment_method') then
    create type public.payment_method as enum ('cash', 'check', 'credit_card', 'money_order');
  end if;
end
$$;

-- ---------------------------------------------------------------------------
--  3. The payment itself
--
--  The amount and currency are COPIED onto the application rather than read
--  from the program at render time. A receipt states what was actually paid on
--  the day it was paid; re-deriving it from `programs.tuition_amount` would
--  silently rewrite every historical receipt the next time a price changes.
-- ---------------------------------------------------------------------------

alter table public.applications
  add column if not exists payment_received_at  timestamptz,
  add column if not exists payment_amount       numeric(12,2)
    check (payment_amount is null or payment_amount > 0),
  add column if not exists payment_currency     text
    check (payment_currency is null or payment_currency ~ '^[A-Z]{3}$'),
  add column if not exists payment_method       public.payment_method,
  add column if not exists payment_recorded_by  uuid references public.profiles(id) on delete set null,
  add column if not exists payment_reference    text
    check (payment_reference is null or length(btrim(payment_reference)) between 1 and 60);

comment on column public.applications.payment_amount is
  'What was actually received, copied from the program price at the moment of payment. Never re-derived: a receipt must not change because a price did.';
comment on column public.applications.payment_reference is
  'The operator''s own reference — a cheque number, a transfer id. Optional, printed on the receipt when present.';

-- ---------------------------------------------------------------------------
--  4. A payment is complete or it is not
--
--  Five facts that only make sense together. Without this, a row could carry a
--  timestamp and no amount — a payment nobody can put on a receipt.
-- ---------------------------------------------------------------------------

alter table public.applications
  drop constraint if exists applications_payment_complete_ck;

alter table public.applications
  add constraint applications_payment_complete_ck check (
    (payment_received_at is null
      and payment_amount is null
      and payment_currency is null
      and payment_method is null
      and payment_recorded_by is null)
    or
    (payment_received_at is not null
      and payment_amount is not null
      and payment_currency is not null
      and payment_method is not null
      and payment_recorded_by is not null)
  );

-- ---------------------------------------------------------------------------
--  5. Travel does not open before the money arrives
--
--  The same discipline `letters_signature_order_ck` already applies to the two
--  signatures: the UI hides the control, and this makes it true. Written as a
--  REPLACEMENT of the existing travel constraint so both orderings live in one
--  place rather than two constraints that have to be read together.
--
--  NOT VALID, deliberately. Applications that reached travel before this step
--  existed are historical fact and must not be invalidated by a rule written
--  after them; the constraint governs every row written from now on.
-- ---------------------------------------------------------------------------

alter table public.applications
  drop constraint if exists applications_travel_order_ck;

alter table public.applications
  add constraint applications_travel_order_ck check (
    -- Departure cannot precede the start of preparation.
    (departed_at is null
      or (travel_started_at is not null and departed_at >= travel_started_at))
    -- And preparation cannot open before the payment was received.
    and (travel_started_at is null or payment_received_at is not null)
  ) not valid;

-- ---------------------------------------------------------------------------
--  6. The queue this creates
--
--  "Admissions confirmed, still waiting on payment" is a list somebody works
--  every morning. Partial index: paid cases are the majority over time and
--  none of them belong in it.
-- ---------------------------------------------------------------------------

create index if not exists applications_awaiting_payment_idx
  on public.applications (updated_at)
  where payment_received_at is null;

create index if not exists applications_paid_idx
  on public.applications (payment_received_at)
  where payment_received_at is not null;
