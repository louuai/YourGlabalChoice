-- =============================================================================
-- THE PAYMENT LEDGER
-- =============================================================================
--
-- This is the table `20261501000000_tuition_and_payment.sql` told us to write.
-- Its header says, verbatim:
--
--   "Should instalments ever be needed, they do NOT belong in more columns
--    here. They belong in a `payments` table with one row per instalment, and
--    this column set becomes a view over its sum. Widening `applications` a
--    second time is how a ledger ends up half-modelled."
--
-- So: two tables. An ACCOUNT that states what one case owes, and a LEDGER of
-- what has actually arrived against it. A student may pay nothing, once, or
-- eleven times, and the schema must be indifferent to which.
--
-- PAYMENTS ARE NOT A LIFECYCLE STAGE, AND NOTHING HERE MAKES THEM ONE.
-- No column in this file is read by `deriveCaseStage`, no CHECK here gates
-- travel, and `applications_travel_order_ck` is not touched. The case runs
-- admission -> contract -> travel whatever the balance says.
--
-- TOTALS ARE DERIVED, NOT STORED
--
-- `payment_accounts` holds ONE number — the total due. Everything else (total
-- paid, remaining, status, number of payments, last payment date) is `sum()`
-- over `payments`. A stored running total is a number that can disagree with
-- the rows it summarises, and the first time it does, nobody can tell which is
-- right. Postgres sums a few rows per case; there is nothing here to optimise.
--
-- EXCEPT INSIDE A PAYMENT, WHERE THE SNAPSHOT IS THE POINT
--
-- Each `payments` row freezes `total_due_at_payment`, `paid_after` and
-- `balance_after` as they stood the moment it was recorded. That is NOT a
-- denormalised total — it is the historical fact the receipt states. A receipt
-- printed in August must keep saying "balance due 2,500" even after October's
-- payment brings it to 1,700, and it must keep saying it even if an admin
-- later raises the total due. Recomputing at render time would silently
-- rewrite every slip a student is holding.
--
-- MONEY AS numeric(12,2), NEVER float — same rule, same reason, as tuition.
--
-- APPEND-ONLY. `payments` gets the same `forbid_mutation()` trigger that
-- guards `application_events` and `audit_logs`. History is not editable, by
-- anyone, through any connection. Corrections and refunds are deliberately NOT
-- modelled: they were not asked for, and inventing a reversal scheme would be
-- inventing an accounting system. When they arrive they are NEW ROWS with a
-- negative amount and a `kind`, not an UPDATE — which is exactly why this is
-- append-only from the first day rather than after the first correction.
--
-- WHAT IS NOT DROPPED
--
-- The six `applications.payment_*` columns, `applications_payment_complete_ck`,
-- the `payment_method` enum and both partial indexes all stay. Section 6 COPIES
-- every payment already recorded through them into this ledger; it deletes
-- nothing and updates nothing. The columns are marked deprecated in comments so
-- the next reader knows which one is authoritative.

-- ---------------------------------------------------------------------------
--  1. What a case owes
--
--  One account per application, not per student: a student may hold more than
--  one application (there is no unique constraint on `applications.student_id`)
--  and each is a separate agreement with its own reference, its own contract
--  and its own money. The receipt number derives from that reference.
--
--  The account is created EXPLICITLY by an admin. It is not implied by an
--  application existing, because "this case owes nothing yet" and "this case
--  owes 3,000" are different facts and only a person knows which is true.
-- ---------------------------------------------------------------------------

create table if not exists public.payment_accounts (
  application_id uuid primary key references public.applications(id) on delete cascade,
  -- What the student owes IN TOTAL for this case. Set by an admin, prefilled
  -- from `programs.tuition_amount` when the programme has one — but not read
  -- from it afterwards. The programme column is a catalogue price for one
  -- academic year; this is the sum agreed with one student, which the contract
  -- shows can differ (a company fee on top, a different tier, another
  -- currency).
  total_due      numeric(12,2) not null check (total_due > 0),
  -- ISO 4217. Every payment against this account must match it: this product
  -- does not convert currencies and must not appear to.
  currency       text not null check (currency ~ '^[A-Z]{3}$'),
  note           text check (note is null or length(btrim(note)) between 1 and 500),
  opened_by      uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

comment on table public.payment_accounts is
  'What one application owes in total. Payments are recorded against it in public.payments; every total except this one is derived by summing those rows. Admin-only, at the database.';
comment on column public.payment_accounts.total_due is
  'The agreed total for this case. Prefilled from programs.tuition_amount when opening the account, then independent of it — a catalogue price change must not alter what a student was told they owe.';
comment on column public.payment_accounts.currency is
  'ISO 4217. Payments must match; no conversion happens anywhere in this product.';

drop trigger if exists payment_accounts_set_updated_at on public.payment_accounts;
create trigger payment_accounts_set_updated_at
  before update on public.payment_accounts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
--  2. What has arrived
--
--  One row per payment. Never updated, never deleted.
-- ---------------------------------------------------------------------------

create table if not exists public.payments (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.payment_accounts(application_id) on delete cascade,
  -- Position in this case's history, 1-based. It is what makes the receipt
  -- number unique — YCG-2026-000012/01, /02 — and it is stored rather than
  -- computed with a window function so a receipt reprinted years later carries
  -- the same number it did the day it was issued, even if the ledger is ever
  -- re-ordered or an earlier row is archived.
  sequence       integer not null check (sequence > 0),
  amount         numeric(12,2) not null check (amount > 0),
  currency       text not null check (currency ~ '^[A-Z]{3}$'),
  method         public.payment_method not null,
  -- When the money actually arrived, which an admin may backdate. Distinct
  -- from `recorded_at`, which is when the system was told. On a slip that
  -- reaches a student, the first is the truthful date.
  paid_on        date not null,
  reference      text check (reference is null or length(btrim(reference)) between 1 and 60),
  note           text check (note is null or length(btrim(note)) between 1 and 500),

  /* ---- the receipt's frozen snapshot ---------------------------------------
     Written once, at insert, from the state at that moment. See the file
     header: these are not cached totals, they are what the receipt says.     */
  total_due_at_payment numeric(12,2) not null check (total_due_at_payment > 0),
  paid_after           numeric(12,2) not null check (paid_after > 0),
  balance_after        numeric(12,2) not null check (balance_after >= 0),

  recorded_at    timestamptz not null default now(),
  recorded_by    uuid references public.profiles(id) on delete set null,

  -- The snapshot has to be internally consistent or the receipt contradicts
  -- itself on its own face.
  constraint payments_snapshot_ck check (
    paid_after + balance_after = total_due_at_payment
    and amount <= paid_after
  ),
  -- One sequence number per case. This is also the concurrency guard: two
  -- admins recording the fourth payment at the same instant both compute
  -- sequence 4, and the second INSERT fails on this unique index rather than
  -- producing two receipts numbered /04.
  constraint payments_sequence_unique unique (application_id, sequence)
);

comment on table public.payments is
  'The payment ledger: one row per payment received, append-only. Totals are summed from here; nothing stores a running balance. A student may have zero, one or many rows.';
comment on column public.payments.sequence is
  'Position in this case''s history, 1-based. Forms the receipt number with the application reference. Unique per application, which is also what stops two concurrent inserts producing the same receipt number.';
comment on column public.payments.paid_on is
  'When the money arrived. May be backdated by an admin; `recorded_at` is when the system was told, and the two are deliberately separate.';
comment on column public.payments.balance_after is
  'What remained AFTER this payment, frozen. The receipt states it. Never recomputed — a slip issued in August must not change because October''s payment did.';

create index if not exists payments_application_idx
  on public.payments (application_id, sequence);
create index if not exists payments_paid_on_idx
  on public.payments (paid_on desc);

-- ---------------------------------------------------------------------------
--  3. Append-only, at the database
--
--  The same guard `application_events` and `audit_logs` carry. It is not about
--  distrusting the repository — it catches the paths the repository does not
--  own: a service-role key, a later migration with a careless policy, an
--  operator in psql. A payment history that can be edited is not a history.
-- ---------------------------------------------------------------------------

drop trigger if exists payments_append_only on public.payments;
create trigger payments_append_only
  before update or delete on public.payments
  for each row execute function public.forbid_mutation();

-- ---------------------------------------------------------------------------
--  4. A payment may not exceed what is still owed
--
--  A CHECK cannot see the other rows, so this is a trigger. It is the third
--  place the rule lives — the dialog disables the button, the repository
--  refuses with `exceedsBalance`, and this refuses whatever asked.
--
--  It also derives `sequence` and the whole snapshot itself rather than
--  trusting what the caller sent. A caller that could choose its own
--  `balance_after` could print any figure it liked on a receipt.
-- ---------------------------------------------------------------------------

create or replace function public.payments_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_total_due numeric(12,2);
  v_currency  text;
  v_paid      numeric(12,2);
begin
  select total_due, currency into v_total_due, v_currency
  from public.payment_accounts
  where application_id = new.application_id;

  if v_total_due is null then
    raise exception 'no payment account for application %', new.application_id
      using errcode = 'foreign_key_violation';
  end if;

  -- No conversion, anywhere, ever. A payment in another currency is a
  -- different agreement, not a smaller number.
  if new.currency is distinct from v_currency then
    raise exception 'payment currency % does not match account currency %',
      new.currency, v_currency
      using errcode = 'check_violation';
  end if;

  select coalesce(sum(amount), 0) into v_paid
  from public.payments
  where application_id = new.application_id;

  if new.amount > v_total_due - v_paid then
    raise exception 'payment of % exceeds the remaining balance of %',
      new.amount, v_total_due - v_paid
      using errcode = 'check_violation';
  end if;

  -- Derived here, from stored rows, whatever the caller supplied.
  new.sequence             := (select coalesce(max(sequence), 0) + 1
                                 from public.payments
                                where application_id = new.application_id);
  new.total_due_at_payment := v_total_due;
  new.paid_after           := v_paid + new.amount;
  new.balance_after        := v_total_due - (v_paid + new.amount);

  return new;
end;
$$;

comment on function public.payments_before_insert() is
  'Refuses a payment with no account, a currency mismatch, or an amount above the remaining balance; then derives the sequence number and the receipt snapshot from stored rows rather than from the caller.';

drop trigger if exists payments_guard_insert on public.payments;
create trigger payments_guard_insert
  before insert on public.payments
  for each row execute function public.payments_before_insert();

-- ---------------------------------------------------------------------------
--  5. Lowering the total due below what is already paid
--
--  An admin may correct a total they typed wrong. They may not correct it to a
--  figure the ledger has already exceeded — that would make `remaining`
--  negative and every past receipt a misstatement.
-- ---------------------------------------------------------------------------

create or replace function public.payment_accounts_before_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_paid numeric(12,2);
begin
  select coalesce(sum(amount), 0) into v_paid
  from public.payments where application_id = new.application_id;

  if new.total_due < v_paid then
    raise exception 'total due % is below the % already paid', new.total_due, v_paid
      using errcode = 'check_violation';
  end if;

  -- Changing the currency under existing payments would relabel money that
  -- has already been receipted.
  if v_paid > 0 and new.currency is distinct from old.currency then
    raise exception 'the currency cannot change once payments exist'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists payment_accounts_guard_update on public.payment_accounts;
create trigger payment_accounts_guard_update
  before update on public.payment_accounts
  for each row execute function public.payment_accounts_before_update();

-- ---------------------------------------------------------------------------
--  6. Row level security — ADMIN ONLY, both tables
--
--  Per-command policies with WITH CHECK on every write, `enable` AND `force`,
--  and an explicit table-level grant: the conventions
--  `20260101000300_rls.sql` sets out and `student_identity` demonstrates.
--
--  THERE IS DELIBERATELY NO PARTNER POLICY AND NO STUDENT POLICY. Not a denied
--  column — an unreachable row, the way `student_identity` and
--  `agencies.commission_rate` are unreachable. A partner-facing projection
--  cannot leak a figure it is not able to select.
--
--  No UPDATE or DELETE policy on `payments` at all, on top of the append-only
--  trigger. Two independent reasons the history cannot be rewritten.
-- ---------------------------------------------------------------------------

alter table public.payment_accounts enable row level security;
alter table public.payment_accounts force row level security;
alter table public.payments enable row level security;
alter table public.payments force row level security;

drop policy if exists payment_accounts_select_admin on public.payment_accounts;
create policy payment_accounts_select_admin on public.payment_accounts
  for select using (public.is_admin());

drop policy if exists payment_accounts_insert_admin on public.payment_accounts;
create policy payment_accounts_insert_admin on public.payment_accounts
  for insert with check (public.is_admin());

drop policy if exists payment_accounts_update_admin on public.payment_accounts;
create policy payment_accounts_update_admin on public.payment_accounts
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists payment_accounts_delete_admin on public.payment_accounts;
create policy payment_accounts_delete_admin on public.payment_accounts
  for delete using (public.is_admin());

drop policy if exists payments_select_admin on public.payments;
create policy payments_select_admin on public.payments
  for select using (public.is_admin());

drop policy if exists payments_insert_admin on public.payments;
create policy payments_insert_admin on public.payments
  for insert with check (public.is_admin());

grant select, insert, update, delete on public.payment_accounts to authenticated;
-- SELECT and INSERT only. There is no policy for the other two verbs and no
-- grant for them either; the trigger refuses them a third time.
grant select, insert on public.payments to authenticated;

-- ---------------------------------------------------------------------------
--  7. Carry the existing payments across
--
--  Every payment already recorded through `applications.payment_*` becomes a
--  row here, with an account whose total due equals what was paid — which is
--  the truth under the old scheme, where a payment was all-or-nothing and the
--  balance was always zero.
--
--  NOTHING IS DELETED AND NOTHING IS UPDATED. This is an INSERT and only an
--  INSERT. The source columns keep their values, the old receipt route keeps
--  working, and if this backfill is wrong the fix is to correct these rows,
--  not to recover the originals.
--
--  `on conflict do nothing` twice, so the migration is re-runnable — the
--  project's other migrations are written that way and this one holds money.
-- ---------------------------------------------------------------------------

insert into public.payment_accounts (application_id, total_due, currency, opened_by, created_at)
select a.id,
       a.payment_amount,
       coalesce(a.payment_currency, 'USD'),
       a.payment_recorded_by,
       a.payment_received_at
from public.applications a
where a.payment_received_at is not null
  and a.payment_amount is not null
  and a.payment_amount > 0
on conflict (application_id) do nothing;

-- The trigger derives sequence and the snapshot, so this supplies placeholders
-- for the generated columns and lets the trigger overwrite them. They are
-- `not null`, so a value has to be present for the INSERT to typecheck at all.
insert into public.payments (
  application_id, sequence, amount, currency, method, paid_on, reference,
  total_due_at_payment, paid_after, balance_after, recorded_at, recorded_by
)
select a.id,
       1,
       a.payment_amount,
       coalesce(a.payment_currency, 'USD'),
       coalesce(a.payment_method, 'cash'),
       a.payment_received_at::date,
       a.payment_reference,
       a.payment_amount, a.payment_amount, 0,
       a.payment_received_at,
       a.payment_recorded_by
from public.applications a
join public.payment_accounts pa on pa.application_id = a.id
where a.payment_received_at is not null
  and a.payment_amount is not null
  and a.payment_amount > 0
  and not exists (select 1 from public.payments p where p.application_id = a.id);

-- ---------------------------------------------------------------------------
--  8. The old columns are now a copy, and say so
-- ---------------------------------------------------------------------------

comment on column public.applications.payment_received_at is
  'DEPRECATED as a source of truth. Superseded by public.payments; every value here was copied into that ledger by 20262001000000. Kept so receipts already issued through the old route keep resolving. Nothing new writes it.';
comment on column public.applications.payment_amount is
  'DEPRECATED. See public.payments.amount. Retained, not dropped: it is what an already-issued receipt was printed from.';
