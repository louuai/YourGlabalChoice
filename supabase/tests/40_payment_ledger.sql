-- =============================================================================
-- SLICE 4 — THE PAYMENT LEDGER, AGAINST THE REAL DATABASE
-- =============================================================================
--
-- `tests/payments.ts` proves the MOCK repository refuses an overpayment. This
-- proves the DATABASE refuses it — which is the claim that matters, because a
-- repository can be bypassed and `payments_before_insert()` cannot.
--
-- WHAT IS PROVED HERE
--   1. the worked example: 500 + 200 + 800 against 3,000        (trigger math)
--   2. sequence and the receipt snapshot are DERIVED, never taken from the
--      caller — a caller that could set `balance_after` could print any
--      figure it liked on a receipt
--   3. an overpayment is refused, and the exact remainder is accepted
--   4. a currency that is not the account's is refused
--   5. the ledger is append-only: no UPDATE, no DELETE, by anyone
--   6. a total cannot be lowered below what has been received
--   7. RLS: a partner cannot read or write either table
--   8. the backfill carried the old `applications.payment_*` rows across, and
--      deleted nothing
--
-- Run after the shim, the migrations and 10_security_matrix.sql, which create
-- the harness (test.check / test.as_user / test.attempt / test.write) and the
-- fixtures. Raises at the end if anything failed.

\set admin_id    '''11111111-1111-1111-1111-111111111111'''
\set partnerA_id '''22222222-2222-2222-2222-222222222222'''
\set studentA    '''a1111111-1111-1111-1111-111111111111'''
\set appA        '''11aaaaaa-0000-0000-0000-000000000001'''

truncate test.results;

-- A scratch application to run the ledger against. Fixture setup as superuser;
-- who may insert an application is 10_security_matrix.sql's business.
insert into public.applications (id, student_id, stage)
values ('11eeeeee-0000-0000-0000-0000000000e1', :studentA::uuid, 'under_review')
on conflict (id) do nothing;

\set appL '''11eeeeee-0000-0000-0000-0000000000e1'''

-- `test.write` is created by 30_contract_workflow.sql; recreated here so this
-- file can also run on its own after the security matrix.
create or replace function test.write(p_sql text)
returns text language plpgsql as $$
begin
  execute p_sql;
  return 'ALLOWED';
exception when check_violation then
  return 'CHECK';
when others then
  return 'ERROR:' || sqlstate;
end;
$$;

/* A payment insert that supplies DELIBERATELY WRONG values for the four
   derived columns. Every call below sends sequence 99 and a snapshot of 1/1/1;
   if any of that survived into the row, the assertions on paid_after and
   balance_after would fail. That is the test. */
create or replace function test.pay(p_app text, p_amount numeric, p_currency text, p_date text)
returns text language plpgsql as $$
begin
  execute format(
    'insert into public.payments (application_id, sequence, amount, currency, method, paid_on,
       total_due_at_payment, paid_after, balance_after)
     values (%L::uuid, 99, %s, %L, ''cash'', %L, 1, 1, 1)',
    p_app, p_amount, p_currency, p_date);
  return 'ALLOWED';
exception when check_violation then
  return 'CHECK';
when others then
  return 'ERROR:' || sqlstate;
end;
$$;

-- =============================================================================
-- 1. An account is required before any money can arrive
-- =============================================================================

select test.check(
  'a payment with no account is refused',
  test.pay(:appL, 100, 'EUR', '2026-08-01'),
  'ERROR:23503');

select test.check(
  'the account opens',
  test.write('insert into public.payment_accounts (application_id, total_due, currency)
              values (' || quote_literal(:appL) || '::uuid, 3000, ''EUR'')'),
  'ALLOWED');

select test.check(
  'a second account for the same case is refused',
  test.write('insert into public.payment_accounts (application_id, total_due, currency)
              values (' || quote_literal(:appL) || '::uuid, 9999, ''EUR'')'),
  'ERROR:23505');

select test.check(
  'a zero total is refused',
  test.write('insert into public.payment_accounts (application_id, total_due, currency)
              values (' || quote_literal(:appA) || '::uuid, 0, ''EUR'')'),
  'CHECK');

select test.check(
  'and so is a currency that is not an ISO code',
  test.write('insert into public.payment_accounts (application_id, total_due, currency)
              values (' || quote_literal(:appA) || '::uuid, 100, ''euro'')'),
  'CHECK');

-- =============================================================================
-- 2. The worked example — 500 + 200 + 800 against 3,000
-- =============================================================================

select test.check('500 arrives',  test.pay(:appL, 500, 'EUR', '2026-08-01'), 'ALLOWED');
select test.check('200 arrives',  test.pay(:appL, 200, 'EUR', '2026-10-15'), 'ALLOWED');
select test.check('800 arrives',  test.pay(:appL, 800, 'EUR', '2026-12-01'), 'ALLOWED');

-- Every caller sent sequence 99 and a 1/1/1 snapshot. None of it survived.
select test.check(
  'the sequence was derived, not accepted from the caller',
  (select string_agg(sequence::text, ',' order by sequence)
     from public.payments where application_id = :appL::uuid),
  '1,2,3');

select test.check(
  'the running total was derived',
  (select string_agg(paid_after::text, ',' order by sequence)
     from public.payments where application_id = :appL::uuid),
  '500.00,700.00,1500.00');

select test.check(
  'and so was each receipt''s frozen balance',
  (select string_agg(balance_after::text, ',' order by sequence)
     from public.payments where application_id = :appL::uuid),
  '2500.00,2300.00,1500.00');

select test.check(
  'the total due was copied onto every payment',
  (select string_agg(distinct total_due_at_payment::text, ',')
     from public.payments where application_id = :appL::uuid),
  '3000.00');

select test.check(
  'the derived totals agree with the sum of the rows',
  (select (coalesce(sum(amount), 0))::text
     from public.payments where application_id = :appL::uuid),
  '1500.00');

-- =============================================================================
-- 3. Overpayment, and the exact remainder
-- =============================================================================

select test.check(
  'a payment one cent over the balance is refused',
  test.pay(:appL, 1500.01, 'EUR', '2026-12-02'),
  'CHECK');

select test.check(
  'and nothing was written by the attempt',
  (select count(*)::text from public.payments where application_id = :appL::uuid),
  '3');

select test.check(
  'a payment in another currency is refused',
  test.pay(:appL, 10, 'USD', '2026-12-02'),
  'CHECK');

select test.check(
  'the exact remainder is accepted',
  test.pay(:appL, 1500, 'EUR', '2026-12-05'),
  'ALLOWED');

select test.check(
  'and settles the account to zero',
  (select balance_after::text from public.payments
    where application_id = :appL::uuid and sequence = 4),
  '0.00');

select test.check(
  'a further payment of one cent is refused',
  test.pay(:appL, 0.01, 'EUR', '2026-12-06'),
  'CHECK');

-- =============================================================================
-- 4. Append-only
-- =============================================================================

select test.check(
  'a payment cannot be edited',
  test.write('update public.payments set amount = 1 where application_id = '
    || quote_literal(:appL) || '::uuid'),
  'ERROR:42501');

select test.check(
  'nor deleted',
  test.write('delete from public.payments where application_id = ' || quote_literal(:appL) || '::uuid'),
  'ERROR:42501');

select test.check(
  'so the history is intact',
  (select count(*)::text from public.payments where application_id = :appL::uuid),
  '4');

-- =============================================================================
-- 5. Correcting the agreed total
-- =============================================================================

select test.check(
  'the total cannot drop below what has been received',
  test.write('update public.payment_accounts set total_due = 100
              where application_id = ' || quote_literal(:appL) || '::uuid'),
  'CHECK');

select test.check(
  'nor can the currency change once payments exist',
  test.write('update public.payment_accounts set currency = ''USD''
              where application_id = ' || quote_literal(:appL) || '::uuid'),
  'CHECK');

select test.check(
  'but the total can be raised',
  test.write('update public.payment_accounts set total_due = 4000
              where application_id = ' || quote_literal(:appL) || '::uuid'),
  'ALLOWED');

select test.check(
  'and the receipts already issued keep their own figures',
  (select string_agg(distinct total_due_at_payment::text, ',')
     from public.payments where application_id = :appL::uuid),
  '3000.00');

-- =============================================================================
-- 6. RLS — money is admin-only, at the database
--
-- No partner policy and no student policy exists on either table, so this is
-- not a denied column: the rows are unreachable, the way `student_identity`
-- and `agencies.commission_rate` are unreachable.
-- =============================================================================

select test.check(
  'both tables have RLS enabled AND forced',
  (select count(*)::text from pg_class
    where relname in ('payments', 'payment_accounts')
      and relrowsecurity and relforcerowsecurity),
  '2');

select test.check(
  'a partner reads no payment at all',
  test.as_user(:partnerA_id, 'select count(*)::text from public.payments'),
  '0');

select test.check(
  'nor any account — including for their own agency''s student',
  test.as_user(:partnerA_id, 'select count(*)::text from public.payment_accounts'),
  '0');

select test.check(
  'an admin reads them',
  test.as_user(:admin_id, 'select (count(*) > 0)::text from public.payments'),
  'true');

select test.check(
  'a partner cannot record a payment',
  test.attempt(:partnerA_id,
    'insert into public.payments (application_id, sequence, amount, currency, method, paid_on,
       total_due_at_payment, paid_after, balance_after)
     values (' || quote_literal(:appL) || '::uuid, 9, 1, ''EUR'', ''cash'', ''2026-12-09'', 1, 1, 1)'),
  'BLOCKED');

select test.check(
  'nor open an account',
  test.attempt(:partnerA_id,
    'insert into public.payment_accounts (application_id, total_due, currency)
     values (' || quote_literal(:appA) || '::uuid, 100, ''EUR'')'),
  'BLOCKED');

select test.check(
  'nor change a total',
  test.attempt(:partnerA_id,
    'update public.payment_accounts set total_due = 1
     where application_id = ' || quote_literal(:appL) || '::uuid'),
  'BLOCKED');

-- Even an admin has no UPDATE or DELETE policy on `payments`, and no grant for
-- either verb. Three independent reasons the history cannot be rewritten.
select test.check(
  'payments has exactly two policies, both read-or-append',
  (select string_agg(cmd, ',' order by cmd) from pg_policies
    where schemaname = 'public' and tablename = 'payments'),
  'INSERT,SELECT');

select test.check(
  'and no UPDATE or DELETE is granted on it',
  (select count(*)::text from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'payments'
      and grantee = 'authenticated' and privilege_type in ('UPDATE', 'DELETE')),
  '0');

-- =============================================================================
-- 7. The backfill carried the old scheme across, and deleted nothing
-- =============================================================================

-- A row in the shape the OLD all-or-nothing scheme produced, written while the
-- ledger tables already exist — then backfilled by hand exactly as section 7
-- of the migration does it, to prove that transformation is correct.
insert into public.applications (id, student_id, stage, payment_received_at,
       payment_amount, payment_currency, payment_method, payment_recorded_by)
values ('11eeeeee-0000-0000-0000-0000000000e2', :studentA::uuid, 'under_review',
        '2026-03-01T10:00:00Z', 3500, 'USD', 'cash', :admin_id::uuid);

\set appOld '''11eeeeee-0000-0000-0000-0000000000e2'''

insert into public.payment_accounts (application_id, total_due, currency, opened_by, created_at)
select a.id, a.payment_amount, coalesce(a.payment_currency, 'USD'),
       a.payment_recorded_by, a.payment_received_at
from public.applications a
where a.id = :appOld::uuid
on conflict (application_id) do nothing;

insert into public.payments (
  application_id, sequence, amount, currency, method, paid_on, reference,
  total_due_at_payment, paid_after, balance_after, recorded_at, recorded_by)
select a.id, 1, a.payment_amount, coalesce(a.payment_currency, 'USD'),
       coalesce(a.payment_method, 'cash'), a.payment_received_at::date, a.payment_reference,
       a.payment_amount, a.payment_amount, 0, a.payment_received_at, a.payment_recorded_by
from public.applications a
where a.id = :appOld::uuid
  and not exists (select 1 from public.payments p where p.application_id = a.id);

select test.check(
  'a migrated payment settles its account',
  (select status from (
     select case when coalesce(sum(p.amount), 0) >= pa.total_due then 'paid' else 'partial' end as status
       from public.payment_accounts pa
       left join public.payments p on p.application_id = pa.application_id
      where pa.application_id = :appOld::uuid
      group by pa.total_due) s),
  'paid');

select test.check(
  'with a zero balance on its receipt',
  (select balance_after::text from public.payments where application_id = :appOld::uuid),
  '0.00');

-- NOTHING WAS DELETED. This is the promise the migration makes in writing.
select test.check(
  'the source columns still hold their values',
  (select payment_amount::text from public.applications where id = :appOld::uuid),
  '3500.00');

select test.check(
  'all six payment columns are still on applications',
  (select count(*)::text from information_schema.columns
    where table_schema = 'public' and table_name = 'applications'
      and column_name in ('payment_received_at', 'payment_amount', 'payment_currency',
                          'payment_method', 'payment_reference', 'payment_recorded_by')),
  '6');

select test.check(
  'and the all-or-nothing CHECK still guards them',
  (select count(*)::text from pg_constraint
    where conname = 'applications_payment_complete_ck'),
  '1');

-- =============================================================================
-- 8. The ledger did not become a lifecycle stage
--
-- The architectural rule of the slice, asserted at the schema: no constraint
-- gates travel on money, and `applications_travel_order_ck` still names the
-- contract and nothing else.
-- =============================================================================

select test.check(
  'travel is gated on the contract, not on payment',
  (select (pg_get_constraintdef(oid) like '%contract_confirmed_at%'
           and pg_get_constraintdef(oid) not like '%payment%')::text
     from pg_constraint where conname = 'applications_travel_order_ck'),
  'true');

select test.check(
  'and no constraint anywhere references a payments table for travel',
  (select count(*)::text from pg_constraint
    where conrelid = 'public.applications'::regclass
      and pg_get_constraintdef(oid) like '%payments%'),
  '0');

-- =============================================================================
-- Report
-- =============================================================================

select
  lpad(id::text, 2) || '  ' ||
  case when passed then 'PASS' else 'FAIL' end || '  ' ||
  rpad(name, 62) ||
  case when passed then '' else '  (expected ' || expected || ', got ' || actual || ')' end
  as result
from test.results order by id;

select count(*) filter (where passed) as passed,
       count(*) filter (where not passed) as failed,
       count(*) as total
from test.results;

do $$
declare f int;
begin
  select count(*) into f from test.results where not passed;
  if f > 0 then
    raise exception '% payment-ledger test(s) FAILED', f;
  end if;
end $$;
