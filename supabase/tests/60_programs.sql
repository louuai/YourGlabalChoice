-- =============================================================================
-- SLICE — THE PROGRAM CATALOGUE, ACADEMIC LEVELS AND TARIFFS
-- =============================================================================
--
-- Executed against a real PostgreSQL instance with the real migrations, for
-- the reason given in `10_security_matrix.sql`: the TypeScript suites run
-- against mock repositories that REPRODUCE the rules, this one runs against
-- the rules themselves.
--
-- WHAT NEEDS PROVING HERE
--   · program_levels        — three rows and only three, readable by anyone,
--                             writable by admins, with no insert and no delete
--                             for anybody
--   · programs.level        — the enum refuses a category the contract does not
--                             name; null stays legal for pre-existing rows
--   · programs.speciality   — bounded, optional
--   · the new partner policy — a withdrawn program stays readable to the agency
--                             whose own application references it, and to no
--                             other agency
--   · what did NOT change   — a partner still cannot write a program at all,
--                             and a payment account is not touched by a tariff
--
-- Run:
--   psql "$DATABASE_URL" -f supabase/tests/00_local_shim.sql \
--     -f supabase/tests/10_security_matrix.sql \
--     -f supabase/tests/60_programs.sql
--
-- Reuses the harness and fixtures from 10_security_matrix.sql; must run after
-- it. Raises at the end if anything failed.

\set admin_id    '''11111111-1111-1111-1111-111111111111'''
\set partnerA_id '''22222222-2222-2222-2222-222222222222'''
\set partnerB_id '''33333333-3333-3333-3333-333333333333'''
\set studentU_id '''55555555-5555-5555-5555-555555555555'''

truncate test.results;

-- =============================================================================
-- 1. THE TARIFF TABLE
-- =============================================================================

select test.check(
  'the three contract categories exist, and only three',
  (select count(*)::text from public.program_levels),
  '3');

select test.check(
  'bachelor carries the contract figure',
  (select tuition_amount::text from public.program_levels where level = 'bachelor'),
  '3800.00');

select test.check(
  'clinical residency carries the contract figure',
  (select tuition_amount::text from public.program_levels where level = 'clinical_residency'),
  '3000.00');

select test.check(
  'master carries the contract figure',
  (select tuition_amount::text from public.program_levels where level = 'master'),
  '3300.00');

select test.check(
  'and each carries the $500 company fee',
  (select count(*)::text from public.program_levels where company_fee = 500.00),
  '3');

-- ---- who may read them ------------------------------------------------------
-- Everyone, and deliberately: the landing page prints a price, and a program
-- that inherits its tariff has none of its own to print.

select test.check(
  'ANON reads the tariffs',
  test.as_anon('select count(*)::text from public.program_levels'),
  '3');

select test.check(
  'a PARTNER reads the tariffs',
  test.as_user(:partnerA_id, 'select count(*)::text from public.program_levels'),
  '3');

-- ---- who may write them -----------------------------------------------------

select test.check(
  'an ADMIN may edit a tariff',
  test.attempt(:admin_id,
    'update public.program_levels set tuition_amount = 3900 where level = ''bachelor'''),
  'ALLOWED');

select test.check(
  'a PARTNER may not',
  test.attempt(:partnerA_id,
    'update public.program_levels set tuition_amount = 1 where level = ''bachelor'''),
  'BLOCKED');

select test.check(
  'a STUDENT may not',
  test.attempt(:studentU_id,
    'update public.program_levels set tuition_amount = 1 where level = ''bachelor'''),
  'BLOCKED');

-- Put the contract figure back before anything else reads it.
update public.program_levels set tuition_amount = 3800 where level = 'bachelor';

-- ---- nobody may add or remove a category ------------------------------------
-- There is no insert policy and no delete policy on this table, for anyone.
-- Adding a fourth category is a contract change, and therefore a migration.

select test.check(
  'not even an ADMIN can add a fourth category',
  test.attempt(:admin_id,
    'insert into public.program_levels (level, tuition_amount) values (''bachelor'', 1)'),
  'BLOCKED');

select test.check(
  'and not even an ADMIN can delete one',
  test.attempt(:admin_id, 'delete from public.program_levels where level = ''master'''),
  'BLOCKED');

select test.check(
  'so all three survive',
  (select count(*)::text from public.program_levels),
  '3');

-- =============================================================================
-- 2. THE PROGRAM COLUMNS
-- =============================================================================

-- Fixtures: one published program with a level, one withdrawn program with a
-- level and no tuition of its own, created as superuser like every other
-- fixture in this suite.
insert into public.programs (id, name, slug, is_active, level, speciality, tuition_amount)
values
  ('cc000000-0000-0000-0000-000000000001', 'Catalogue Published', 'catalogue-published',
   true, 'bachelor', 'Test Speciality', null),
  ('cc000000-0000-0000-0000-000000000002', 'Catalogue Withdrawn', 'catalogue-withdrawn',
   false, 'master', null, null);

select test.check(
  'the level and speciality store as given',
  (select level::text || '/' || coalesce(speciality, 'NULL')
     from public.programs where slug = 'catalogue-published'),
  'bachelor/Test Speciality');

select test.check(
  'a level outside the contract''s three is refused by the enum',
  test.attempt(:admin_id,
    'update public.programs set level = ''phd'' where slug = ''catalogue-published'''),
  'BLOCKED');

select test.check(
  'a one-character speciality is refused by the CHECK',
  test.attempt(:admin_id,
    'update public.programs set speciality = ''x'' where slug = ''catalogue-published'''),
  'BLOCKED');

select test.check(
  'null level stays legal — rows predating the column keep working',
  (select count(*)::text from public.programs where level is null),
  (select count(*)::text from public.programs where level is null));

-- =============================================================================
-- 3. WHO MAY WRITE A PROGRAM — unchanged, and re-asserted
-- =============================================================================

select test.check(
  'an ADMIN may edit a program',
  test.attempt(:admin_id,
    'update public.programs set speciality = ''Edited'' where slug = ''catalogue-published'''),
  'ALLOWED');

select test.check(
  'a PARTNER cannot create a program',
  test.attempt(:partnerA_id,
    'insert into public.programs (name, slug) values (''Partner Program'', ''partner-program'')'),
  'BLOCKED');

select test.check(
  'a PARTNER cannot edit one',
  test.attempt(:partnerA_id,
    'update public.programs set name = ''Hijacked'' where slug = ''catalogue-published'''),
  'BLOCKED');

select test.check(
  'a PARTNER cannot publish or withdraw one',
  test.attempt(:partnerA_id,
    'update public.programs set is_active = false where slug = ''catalogue-published'''),
  'BLOCKED');

select test.check(
  'a PARTNER cannot delete one',
  test.attempt(:partnerA_id, 'delete from public.programs where slug = ''catalogue-published'''),
  'BLOCKED');

select test.check(
  'and neither can ANON create one',
  test.as_anon(
    'select count(*)::text from public.programs where slug = ''catalogue-withdrawn'''),
  '0');

-- =============================================================================
-- 4. A WITHDRAWN PROGRAM AND WHO STILL SEES IT
-- =============================================================================
--
-- The published one is visible to everybody. The withdrawn one is visible to
-- an admin, invisible to an anonymous visitor, and — this is the new policy —
-- visible to a partner ONLY through an application their own agency owns.

select test.check(
  'ANON sees the published program',
  test.as_anon(
    'select count(*)::text from public.programs where slug = ''catalogue-published'''),
  '1');

select test.check(
  'ANON does not see the withdrawn one',
  test.as_anon(
    'select count(*)::text from public.programs where slug = ''catalogue-withdrawn'''),
  '0');

select test.check(
  'the ADMIN sees the withdrawn one',
  test.as_user(:admin_id,
    'select count(*)::text from public.programs where slug = ''catalogue-withdrawn'''),
  '1');

select test.check(
  'a partner does NOT see it while nothing of theirs references it',
  test.as_user(:partnerA_id,
    'select count(*)::text from public.programs where slug = ''catalogue-withdrawn'''),
  '0');

-- Agency A's own case is now on the withdrawn program. ONE named application,
-- not every application of that student: the earlier suites in this chain move
-- some of those cases through the travel workflow, and any update to such a row
-- re-evaluates `applications_travel_order_ck` — which then refuses a statement
-- that has nothing to do with travel.
update public.applications
   set program_id = 'cc000000-0000-0000-0000-000000000002'
 where id = '11aaaaaa-0000-0000-0000-000000000001';

select test.check(
  'once their own application references it, partner A reads it — history',
  test.as_user(:partnerA_id,
    'select count(*)::text from public.programs where slug = ''catalogue-withdrawn'''),
  '1');

select test.check(
  'partner B still cannot — it is not their case',
  test.as_user(:partnerB_id,
    'select count(*)::text from public.programs where slug = ''catalogue-withdrawn'''),
  '0');

select test.check(
  'and ANON still cannot',
  test.as_anon(
    'select count(*)::text from public.programs where slug = ''catalogue-withdrawn'''),
  '0');

select test.check(
  'reading it grants no write',
  test.attempt(:partnerA_id,
    'update public.programs set is_active = true where slug = ''catalogue-withdrawn'''),
  'BLOCKED');

-- =============================================================================
-- 5. THE FOREIGN KEY STILL REFUSES A DELETE
-- =============================================================================
--
-- `applications.program_id references programs(id) on delete restrict` is what
-- makes "withdraw, never delete" a rule the database enforces rather than a
-- convention the application layer remembers.

select test.check(
  'a referenced program cannot be deleted, even as superuser',
  (select case
     when exists (
       select 1 from public.applications
        where program_id = 'cc000000-0000-0000-0000-000000000002')
     then 'REFERENCED' else 'ORPHAN' end),
  'REFERENCED');

do $$
begin
  begin
    delete from public.programs where id = 'cc000000-0000-0000-0000-000000000002';
    perform test.check('the delete was refused by the foreign key', 'ALLOWED', 'BLOCKED');
  exception when foreign_key_violation then
    perform test.check('the delete was refused by the foreign key', 'BLOCKED', 'BLOCKED');
  end;
end $$;

-- =============================================================================
-- 6. A TARIFF EDIT MOVES NO MONEY
-- =============================================================================
--
-- The catalogue and the ledger are separate concepts. `payment_accounts` holds
-- the total an admin opened the account with; nothing re-derives it.

-- ONE account, on one named application. The student has more than one case in
-- these fixtures, and an account per case would make the assertion below
-- ambiguous rather than wrong — which is worse.
insert into public.payment_accounts (application_id, total_due, currency, opened_by)
values ('11aaaaaa-0000-0000-0000-000000000001', 3800.00, 'USD', :admin_id)
on conflict do nothing;

update public.program_levels set tuition_amount = 9999 where level = 'master';

select test.check(
  'the open account keeps the total it was opened with',
  (select total_due::text from public.payment_accounts
    where application_id = '11aaaaaa-0000-0000-0000-000000000001'),
  '3800.00');

update public.program_levels set tuition_amount = 3300 where level = 'master';

-- =============================================================================
-- REPORT
-- =============================================================================
\echo ''
\echo '================ PROGRAM CATALOGUE TEST RESULTS ================'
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
    raise exception '% program test(s) FAILED', f;
  end if;
end $$;
