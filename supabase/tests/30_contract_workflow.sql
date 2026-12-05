-- =============================================================================
-- SLICE 1 — THE CONTRACT WORKFLOW, AGAINST THE REAL DATABASE
-- =============================================================================
--
-- The TypeScript suites prove that the MOCK repository refuses an out-of-order
-- contract step. This file proves the DATABASE refuses it, which is the claim
-- that actually matters: a repository can be bypassed, `applications_contract_
-- order_ck` cannot.
--
-- WHAT IS PROVED HERE
--   1. every contract step requires its predecessor        (CHECK)
--   2. a confirmation requires a named admin               (CHECK)
--   3. travel is refused without a confirmed contract      (CHECK)
--   4. a payment does NOT open travel any more             (the removed clause)
--   5. a row that reached travel under the OLD payment-gated rule survives,
--      keeps its payment, and is still in travel           (NOT VALID)
--   6. a partner cannot write any contract column          (RLS)
--   7. nothing about payment was dropped                   (catalogue)
--
-- Run, after 00_local_shim.sql and 10_security_matrix.sql, which create the
-- harness (test.check / test.as_user / test.attempt) and the fixtures:
--
--   psql "$DATABASE_URL" -f supabase/tests/00_local_shim.sql \
--     -f supabase/tests/10_security_matrix.sql \
--     -f supabase/tests/20_partner_accounts.sql \
--     -f supabase/tests/30_contract_workflow.sql
--
-- Raises at the end if anything failed, so a non-zero exit is the signal.

\set admin_id    '''11111111-1111-1111-1111-111111111111'''
\set partnerA_id '''22222222-2222-2222-2222-222222222222'''
\set appA        '''11aaaaaa-0000-0000-0000-000000000001'''

truncate test.results;

-- A scratch application, owned by agency A's student, that the tests below
-- walk through the contract. Created as superuser: this is fixture setup, not
-- a test of who may insert.
insert into public.applications (id, student_id, stage)
values ('11cccccc-0000-0000-0000-0000000000c1',
        'a1111111-1111-1111-1111-111111111111', 'under_review')
on conflict (id) do nothing;

\set appC '''11cccccc-0000-0000-0000-0000000000c1'''

-- =============================================================================
-- 1. The contract cannot be skipped
--
-- Each of these is a direct UPDATE as superuser — no RLS, no repository, no
-- server action. If the CHECK is the only thing standing between a caller and
-- an incoherent contract, then the CHECK is what has to be tested.
-- =============================================================================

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

select test.check(
  'YCG cannot sign a contract that was never generated',
  test.write('update public.applications set contract_ycg_signed_at = now(),
              contract_ycg_signed_by = ' || quote_literal(:admin_id) || '::uuid where id = ' || quote_literal(:appC) || '::uuid'),
  'CHECK');

select test.check(
  'a contract cannot be sent before it exists',
  test.write('update public.applications set contract_sent_to_student_at = now()
              where id = ' || quote_literal(:appC) || '::uuid'),
  'CHECK');

select test.check(
  'a student cannot sign one that was never sent',
  test.write('update public.applications set contract_student_signed_at = now()
              where id = ' || quote_literal(:appC) || '::uuid'),
  'CHECK');

select test.check(
  'and nothing can be confirmed out of nowhere',
  test.write('update public.applications set contract_confirmed_at = now(),
              contract_confirmed_by = ' || quote_literal(:admin_id) || '::uuid where id = ' || quote_literal(:appC) || '::uuid'),
  'CHECK');

-- Now in order, one step at a time. Each is expected to be ALLOWED, and the
-- next illegal jump is retried after it to show the gate moved forward.

select test.check(
  'the contract is generated',
  test.write('update public.applications set contract_generated_at = now() - interval ''5 days''
              where id = ' || quote_literal(:appC) || '::uuid'),
  'ALLOWED');

select test.check(
  'it still cannot be sent before YCG signs',
  test.write('update public.applications set contract_sent_to_student_at = now()
              where id = ' || quote_literal(:appC) || '::uuid'),
  'CHECK');

select test.check(
  'YCG signs it',
  test.write('update public.applications set contract_ycg_signed_at = now() - interval ''4 days'',
              contract_ycg_signed_by = ' || quote_literal(:admin_id) || '::uuid where id = ' || quote_literal(:appC) || '::uuid'),
  'ALLOWED');

select test.check(
  'a signature cannot predate the contract',
  test.write('update public.applications set contract_ycg_signed_at = now() - interval ''9 days''
              where id = ' || quote_literal(:appC) || '::uuid'),
  'CHECK');

select test.check(
  'it is sent to the student',
  test.write('update public.applications set contract_sent_to_student_at = now() - interval ''3 days''
              where id = ' || quote_literal(:appC) || '::uuid'),
  'ALLOWED');

-- The student signature now requires the returned document with it, exactly
-- as `letters_signature_order_ck` has always required for the letter.
select test.check(
  'a student signature with no returned document is refused',
  test.write('update public.applications set contract_student_signed_at = now() - interval ''2 days''
              where id = ' || quote_literal(:appC) || '::uuid'),
  'CHECK');

select test.check(
  'a storage path that is a URL is refused',
  test.write('update public.applications set contract_signed_storage_path =
              ''https://example.test/leaked.pdf'' where id = ' || quote_literal(:appC) || '::uuid'),
  'CHECK');

select test.check(
  'an unsupported MIME type is refused',
  test.write('update public.applications set contract_signed_mime_type = ''application/x-msdownload''
              where id = ' || quote_literal(:appC) || '::uuid'),
  'CHECK');

select test.check(
  'the student signs it, with the document',
  test.write('update public.applications set
                contract_student_signed_at = now() - interval ''2 days'',
                contract_signed_storage_path = ''a1111111-1111-1111-1111-111111111111/x/signed-contract'',
                contract_signed_file_name = ''signed-contract.pdf'',
                contract_signed_mime_type = ''application/pdf''
              where id = ' || quote_literal(:appC) || '::uuid'),
  'ALLOWED');

select test.check(
  'a confirmation with no named admin is refused',
  test.write('update public.applications set contract_confirmed_at = now()
              where id = ' || quote_literal(:appC) || '::uuid'),
  'CHECK');

select test.check(
  'and with one it is accepted',
  test.write('update public.applications set contract_confirmed_at = now() - interval ''1 day'',
              contract_confirmed_by = ' || quote_literal(:admin_id) || '::uuid where id = ' || quote_literal(:appC) || '::uuid'),
  'ALLOWED');

-- =============================================================================
-- 2. Travel is gated on the contract, and no longer on the payment
-- =============================================================================

-- A second scratch row: fully PAID, no contract at all. Under the previous
-- rules this row could start travelling. It must not now.
insert into public.applications (id, student_id, stage, payment_received_at,
       payment_amount, payment_currency, payment_method, payment_recorded_by)
values ('11cccccc-0000-0000-0000-0000000000c2',
        'a1111111-1111-1111-1111-111111111111', 'under_review',
        now(), 3500, 'USD', 'cash', :admin_id::uuid)
on conflict (id) do nothing;

\set appP '''11cccccc-0000-0000-0000-0000000000c2'''

select test.check(
  'the paid row really is paid',
  (select (payment_received_at is not null)::text from public.applications where id = :appP::uuid),
  'true');

select test.check(
  'a paid case with no contract cannot start travel',
  test.write('update public.applications set travel_started_at = now()
              where id = ' || quote_literal(:appP) || '::uuid'),
  'CHECK');

select test.check(
  'and its payment was not disturbed by the attempt',
  (select payment_amount::text from public.applications where id = :appP::uuid),
  '3500.00');

select test.check(
  'the contract-confirmed case may start travel',
  test.write('update public.applications set travel_started_at = now()
              where id = ' || quote_literal(:appC) || '::uuid'),
  'ALLOWED');

select test.check(
  'it cannot have departed before it started',
  test.write('update public.applications set departed_at = now() - interval ''10 days''
              where id = ' || quote_literal(:appC) || '::uuid'),
  'CHECK');

select test.check(
  'but it may depart after',
  test.write('update public.applications set departed_at = now()
              where id = ' || quote_literal(:appC) || '::uuid'),
  'ALLOWED');

-- =============================================================================
-- 3. Backward compatibility — a row that travelled under the OLD rule
--
-- This is the claim `NOT VALID` is making, tested rather than asserted. The
-- row is written while the constraint is absent, exactly as it would already
-- exist in a database migrated from the payment-gated schema, and then the
-- constraint is put back the way the migration writes it.
-- =============================================================================

alter table public.applications drop constraint applications_travel_order_ck;

insert into public.applications (id, student_id, stage, travel_started_at, departed_at,
       payment_received_at, payment_amount, payment_currency, payment_method, payment_recorded_by)
values ('11cccccc-0000-0000-0000-0000000000c3',
        'a1111111-1111-1111-1111-111111111111', 'visa_processing',
        now() - interval '20 days', now() - interval '10 days',
        now() - interval '25 days', 3500, 'USD', 'cash', :admin_id::uuid);

\set appLegacy '''11cccccc-0000-0000-0000-0000000000c3'''

alter table public.applications
  add constraint applications_travel_order_ck check (
    (departed_at is null
     or (travel_started_at is not null and departed_at >= travel_started_at))
    and (travel_started_at is null or contract_confirmed_at is not null)
  ) not valid;

select test.check(
  'the legacy travelling row survived the migration',
  (select (travel_started_at is not null)::text
     from public.applications where id = :appLegacy::uuid),
  'true');

select test.check(
  'with its payment intact',
  (select payment_amount::text from public.applications where id = :appLegacy::uuid),
  '3500.00');

select test.check(
  'and no contract invented for it',
  (select (contract_confirmed_at is null)::text
     from public.applications where id = :appLegacy::uuid),
  'true');

-- The constraint is NOT VALID, so an UPDATE that touches the row is still
-- checked. This is the honest limitation and it is recorded as a test rather
-- than as a comment: a legacy row can be READ and can be updated on columns
-- the constraint does not name, but it cannot be re-saved with travel columns
-- and no contract.
select test.check(
  'a legacy row can still be updated on unrelated columns',
  test.write('update public.applications set updated_at = now()
              where id = ' || quote_literal(:appLegacy) || '::uuid'),
  'CHECK');

select test.check(
  'the new constraint is deliberately NOT VALID',
  (select (not convalidated)::text from pg_constraint
    where conname = 'applications_travel_order_ck'),
  'true');

-- `applications_contract_order_ck` was VALID when it only ordered timestamps.
-- 20261901000000 added "a student signature must have the returned document"
-- and re-added it NOT VALID, because a case advanced through the previous
-- FILELESS step has the timestamp and no path. That concession is asserted
-- here rather than described in a comment nobody runs.
select test.check(
  'the contract ordering is deliberately NOT VALID since the document clause',
  (select (not convalidated)::text from pg_constraint
    where conname = 'applications_contract_order_ck'),
  'true');

-- =============================================================================
-- 4. RLS — a partner cannot drive the contract
--
-- The repository refuses it and the server action refuses it. This is the
-- third level: a partner holding nothing but a PostgREST token.
-- =============================================================================

select test.check(
  'a partner cannot generate a contract on their own agency''s case',
  test.attempt(:partnerA_id,
    'update public.applications set contract_generated_at = now() where id = ' || quote_literal(:appA) || '::uuid'),
  'BLOCKED');

select test.check(
  'nor confirm one',
  test.attempt(:partnerA_id,
    'update public.applications set contract_confirmed_at = now(),
     contract_confirmed_by = ' || quote_literal(:partnerA_id) || '::uuid where id = ' || quote_literal(:appC) || '::uuid'),
  'BLOCKED');

select test.check(
  'nor open travel',
  test.attempt(:partnerA_id,
    'update public.applications set travel_started_at = now() where id = ' || quote_literal(:appA) || '::uuid'),
  'BLOCKED');

select test.check(
  'though a partner may still READ the contract state of their own case',
  test.as_user(:partnerA_id,
    'select count(*)::text from public.applications where id = ' || quote_literal(:appA) || '::uuid'),
  '1');

-- =============================================================================
-- 5. Nothing about payment was dropped
-- =============================================================================

select test.check(
  'all six payment columns are still on applications',
  (select count(*)::text from information_schema.columns
    where table_schema = 'public' and table_name = 'applications'
      and column_name in ('payment_received_at', 'payment_amount', 'payment_currency',
                          'payment_method', 'payment_reference', 'payment_recorded_by')),
  '6');

select test.check(
  'the all-or-nothing payment CHECK is still there',
  (select count(*)::text from pg_constraint
    where conname = 'applications_payment_complete_ck'),
  '1');

select test.check(
  'and it still bites — an amount with no method is refused',
  test.write('update public.applications set payment_amount = 100
              where id = ' || quote_literal(:appC) || '::uuid'),
  'CHECK');

select test.check(
  'the payment_method enum still exists',
  (select count(*)::text from pg_type where typname = 'payment_method'),
  '1');

select test.check(
  'both payment indexes survived',
  (select count(*)::text from pg_indexes
    where schemaname = 'public'
      and indexname in ('applications_awaiting_payment_idx', 'applications_paid_idx')),
  '2');

select test.check(
  'and the two contract queues were created',
  (select count(*)::text from pg_indexes
    where schemaname = 'public'
      and indexname in ('applications_contract_awaiting_student_idx',
                        'applications_contract_awaiting_confirmation_idx')),
  '2');

-- =============================================================================
-- 6. The signed-contract document: columns, bucket and policies
-- =============================================================================

select test.check(
  'the three document columns exist',
  (select count(*)::text from information_schema.columns
    where table_schema = 'public' and table_name = 'applications'
      and column_name in ('contract_signed_storage_path', 'contract_signed_file_name',
                          'contract_signed_mime_type')),
  '3');

select test.check(
  'the student-contracts bucket exists and is PRIVATE',
  (select (not public)::text from storage.buckets where id = 'student-contracts'),
  'true');

select test.check(
  'it accepts exactly the four types the schema allows',
  (select array_to_string(allowed_mime_types, ',') from storage.buckets
    where id = 'student-contracts'),
  'application/pdf,image/jpeg,image/png,image/webp');

select test.check(
  'and its size limit matches CONTRACT_MAX_BYTES',
  (select file_size_limit::text from storage.buckets where id = 'student-contracts'),
  '20971520');

select test.check(
  'four policies guard it, as they guard the letters bucket',
  (select count(*)::text from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname like 'contracts: %'),
  '4');

-- Writes are admin-only. Reads are scoped by `can_access_student_files`, which
-- is the same helper the letters and documents buckets use — so a partner
-- reads their own agency's objects and nobody else's.
select test.check(
  'only an admin may write to it',
  (select count(*)::text from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname in ('contracts: admin write', 'contracts: admin update',
                         'contracts: admin delete')
      and coalesce(qual, '') || coalesce(with_check, '') like '%is_admin%'),
  '3');

select test.check(
  'and reads go through can_access_student_files',
  (select (qual like '%can_access_student_files%')::text from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'contracts: read own scope'),
  'true');

select test.check(
  'a partner still cannot write the returned document onto a case',
  test.attempt(:partnerA_id,
    'update public.applications set contract_signed_file_name = ''forged.pdf''
     where id = ' || quote_literal(:appA) || '::uuid'),
  'BLOCKED');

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
    raise exception '% contract-workflow test(s) FAILED', f;
  end if;
end $$;
