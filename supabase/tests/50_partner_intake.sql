-- =============================================================================
-- SLICE — PARTNER INTAKE: an agency files its own students
-- =============================================================================
--
-- Executed against a real PostgreSQL instance, for the reason stated in
-- `10_security_matrix.sql`: the TypeScript suites run against mock
-- repositories that REPRODUCE the rules, while this one runs against the rules
-- themselves. Only this file can honestly claim "RLS verified".
--
-- WHAT THIS SLICE ADDED THAT NEEDS PROVING
--   · submit_partner_application()  — a SECURITY DEFINER intake that takes NO
--                                     agency argument, derives it from
--                                     current_agency_id(), refuses anyone who
--                                     is not an ACTIVE partner, and is granted
--                                     to `authenticated` but never to `anon`
--   · documents_insert_partner      — an agency adding a document to a student
--                                     it already owns, pinned to
--                                     status='pending' and uploaded_by=uid
--   · everything that did NOT change — a partner still cannot review a
--                                     document, move a case, or edit the
--                                     ownership columns on a student
--
-- Run:
--   supabase db reset && psql "$DATABASE_URL" \
--     -f supabase/tests/00_local_shim.sql \
--     -f supabase/tests/10_security_matrix.sql \
--     -f supabase/tests/50_partner_intake.sql
--
-- It reuses the harness and fixtures created by 10_security_matrix.sql and
-- must run after it. The file raises at the end if anything failed, so a
-- non-zero exit is the signal.

\set admin_id    '''11111111-1111-1111-1111-111111111111'''
\set partnerA_id '''22222222-2222-2222-2222-222222222222'''
\set partnerB_id '''33333333-3333-3333-3333-333333333333'''
\set partnerC_id '''44444444-4444-4444-4444-444444444444'''
\set studentU_id '''55555555-5555-5555-5555-555555555555'''
\set agencyA     '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''
\set agencyB     '''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'''

truncate test.results;

-- -----------------------------------------------------------------------------
-- Local helpers
-- -----------------------------------------------------------------------------
--
-- The intake takes ten arguments and a jsonb array of documents. Building that
-- call by hand in every assertion would bury the thing being asserted, so it
-- is assembled once here. Note what the helper does NOT accept: an agency, a
-- source, a stage, or a reference. There is no parameter for any of them,
-- which is the property under test.
create or replace function test.intake_sql(
  p_email text,
  p_program_slug text default 'active-program',
  p_passport text default 'AB1234567',
  p_documents text default
    '[{"kind":"passport","storage_path":"x/1/passport","file_name":"p.pdf","size_bytes":1024,"mime_type":"application/pdf"},'
    || '{"kind":"photo","storage_path":"x/2/photo","file_name":"ph.pdf","size_bytes":1024,"mime_type":"application/pdf"},'
    || '{"kind":"diploma","storage_path":"x/3/diploma","file_name":"d.pdf","size_bytes":1024,"mime_type":"application/pdf"}]'
)
returns text
language sql
as $$
  select 'select count(*)::text from public.submit_partner_application('
      || quote_literal(p_email) || ', '
      || quote_literal(p_email) || '::citext, '
      || quote_literal('+21650000000') || ', '
      || quote_literal('TN') || ', '
      || quote_literal('Tunis') || ', '
      || quote_literal('2004-05-01') || '::date, '
      || quote_literal(p_passport) || ', '
      || quote_literal('first_year') || '::public.education_background, '
      || '(select id from public.programs where slug = ' || quote_literal(p_program_slug) || '), '
      || quote_literal(p_documents) || '::jsonb)';
$$;

-- =============================================================================
-- 1. AN ACTIVE PARTNER FILES A STUDENT
-- =============================================================================

select test.check(
  'ACTIVE partner A can call submit_partner_application',
  test.as_user(:partnerA_id, test.intake_sql('intake.a1@example.test')),
  '1');

select test.check(
  'the student is filed under agency A — from current_agency_id(), not an argument',
  (select agency_id::text from public.students where email = 'intake.a1@example.test'),
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

select test.check(
  'source is the literal ''agency''',
  (select source::text from public.students where email = 'intake.a1@example.test'),
  'agency');

select test.check(
  'the application opens at documents_pending, not lead',
  (select a.stage::text from public.applications a
     join public.students s on s.id = a.student_id
    where s.email = 'intake.a1@example.test'),
  'documents_pending');

select test.check(
  'the reference is assigned by the sequence default',
  (select case when a.reference ~ '^YCG-\d{4}-\d{6}$' then 'OK' else a.reference end
     from public.applications a
     join public.students s on s.id = a.student_id
    where s.email = 'intake.a1@example.test'),
  'OK');

select test.check(
  'profile_id stays null — attaching a login is admin work',
  (select coalesce(profile_id::text, 'NULL') from public.students
    where email = 'intake.a1@example.test'),
  'NULL');

select test.check(
  'the three documents landed, all pending',
  (select count(*)::text from public.documents d
     join public.students s on s.id = d.student_id
    where s.email = 'intake.a1@example.test' and d.status = 'pending'),
  '3');

select test.check(
  'uploaded_by records the partner who filed it',
  (select distinct d.uploaded_by::text from public.documents d
     join public.students s on s.id = d.student_id
    where s.email = 'intake.a1@example.test'),
  '22222222-2222-2222-2222-222222222222');

-- =============================================================================
-- 2. WHO MAY CALL IT AT ALL
-- =============================================================================

-- Agency C is `suspended`, so `is_active_partner()` is false and the function
-- refuses before it writes anything.
select test.check(
  'a SUSPENDED agency is refused',
  test.as_user(:partnerC_id, test.intake_sql('intake.c1@example.test')),
  'ERROR:42501');

select test.check(
  'and it wrote nothing on the way to refusing',
  (select count(*)::text from public.students where email = 'intake.c1@example.test'),
  '0');

-- A student-role account has no agency at all.
select test.check(
  'a STUDENT account is refused',
  test.as_user(:studentU_id, test.intake_sql('intake.s1@example.test')),
  'ERROR:42501');

-- THE POINT OF THE SECOND FUNCTION. `submit_application` is granted to `anon`
-- because it can only ever write source='direct' with no agency. This one acts
-- FOR somebody, so an anonymous caller — who belongs to nobody — must not
-- reach it at all. The refusal here is the missing GRANT, not a check inside.
select test.check(
  'ANON cannot execute submit_partner_application — no grant',
  test.as_anon(test.intake_sql('intake.anon@example.test')),
  'ERROR:42501');

-- =============================================================================
-- 3. THE SAME VALIDATION THE PUBLIC PATH PERFORMS
-- =============================================================================

select test.check(
  'an unpublished program is refused',
  test.as_user(:partnerA_id, test.intake_sql('intake.a2@example.test', 'draft-program')),
  'ERROR:23514');

select test.check(
  'an invalid passport number is refused',
  test.as_user(:partnerA_id, test.intake_sql('intake.a3@example.test', 'active-program', '!!')),
  'ERROR:23514');

select test.check(
  'an incomplete dossier is refused',
  test.as_user(:partnerA_id, test.intake_sql(
    'intake.a4@example.test', 'active-program', 'AB1234567',
    '[{"kind":"passport","storage_path":"x/1/passport","file_name":"p.pdf","size_bytes":1024,"mime_type":"application/pdf"}]')),
  'ERROR:23514');

select test.check(
  'none of the three refusals left a student behind',
  (select count(*)::text from public.students
    where email in ('intake.a2@example.test','intake.a3@example.test','intake.a4@example.test')),
  '0');

-- =============================================================================
-- 4. WHO CAN SEE IT AFTERWARDS
-- =============================================================================

select test.check(
  'partner A reads their new student',
  test.as_user(:partnerA_id,
    'select count(*)::text from public.students where email = ''intake.a1@example.test'''),
  '1');

select test.check(
  'partner B cannot — zero rows, not an error',
  test.as_user(:partnerB_id,
    'select count(*)::text from public.students where email = ''intake.a1@example.test'''),
  '0');

select test.check(
  'the admin reads it',
  test.as_user(:admin_id,
    'select count(*)::text from public.students where email = ''intake.a1@example.test'''),
  '1');

select test.check(
  'partner B cannot read its documents either',
  test.as_user(:partnerB_id,
    'select count(*)::text from public.documents d join public.students s on s.id = d.student_id'
    || ' where s.email = ''intake.a1@example.test'''),
  '0');

-- =============================================================================
-- 5. ADDING A DOCUMENT TO A STUDENT THE AGENCY ALREADY OWNS
-- =============================================================================
--
-- This one is NOT a function. `documents_insert_partner` allows exactly this
-- insert, and the assertions below are about what the policy pins.

select test.check(
  'partner A adds a document to its own student',
  test.attempt(:partnerA_id,
    'insert into public.documents (student_id, kind, status, storage_path, file_name, size_bytes, mime_type, uploaded_by)'
    || ' select s.id, ''transcript'', ''pending'', s.id || ''/new/transcript'', ''t.pdf'', 2048, ''application/pdf'', '
    || quote_literal(:partnerA_id) || '::uuid'
    || ' from public.students s where s.email = ''intake.a1@example.test'''),
  'ALLOWED');

select test.check(
  'a partner CANNOT insert a document already approved',
  test.attempt(:partnerA_id,
    'insert into public.documents (student_id, kind, status, storage_path, file_name, size_bytes, mime_type, uploaded_by)'
    || ' select s.id, ''university_records'', ''approved'', s.id || ''/x/ur'', ''u.pdf'', 2048, ''application/pdf'', '
    || quote_literal(:partnerA_id) || '::uuid'
    || ' from public.students s where s.email = ''intake.a1@example.test'''),
  'BLOCKED');

select test.check(
  'a partner CANNOT attribute an upload to somebody else',
  test.attempt(:partnerA_id,
    'insert into public.documents (student_id, kind, status, storage_path, file_name, size_bytes, mime_type, uploaded_by)'
    || ' select s.id, ''university_records'', ''pending'', s.id || ''/y/ur'', ''u.pdf'', 2048, ''application/pdf'', '
    || quote_literal(:admin_id) || '::uuid'
    || ' from public.students s where s.email = ''intake.a1@example.test'''),
  'BLOCKED');

select test.check(
  'a partner CANNOT insert into another agency''s student',
  test.attempt(:partnerB_id,
    'insert into public.documents (student_id, kind, status, storage_path, file_name, size_bytes, mime_type, uploaded_by)'
    || ' select s.id, ''photo'', ''pending'', s.id || ''/z/photo'', ''p.pdf'', 2048, ''application/pdf'', '
    || quote_literal(:partnerB_id) || '::uuid'
    || ' from public.students s where s.email = ''intake.a1@example.test'''),
  'BLOCKED');

-- =============================================================================
-- 6. EVERYTHING THAT DID NOT CHANGE
-- =============================================================================

select test.check(
  'a partner still cannot approve a document',
  test.attempt(:partnerA_id,
    'update public.documents d set status = ''approved'' from public.students s'
    || ' where s.id = d.student_id and s.email = ''intake.a1@example.test'''),
  'BLOCKED');

select test.check(
  'a partner still cannot move a case',
  test.attempt(:partnerA_id,
    'update public.applications a set stage = ''admitted'' from public.students s'
    || ' where s.id = a.student_id and s.email = ''intake.a1@example.test'''),
  'BLOCKED');

select test.check(
  'a partner still cannot re-file its student under another agency',
  test.attempt(:partnerA_id,
    'update public.students set agency_id = ' || quote_literal(:agencyB) || '::uuid'
    || ' where email = ''intake.a1@example.test'''),
  'BLOCKED');

select test.check(
  'a partner still cannot rewrite the source',
  test.attempt(:partnerA_id,
    'update public.students set source = ''direct'' where email = ''intake.a1@example.test'''),
  'BLOCKED');

select test.check(
  'a partner still cannot write a timeline event',
  test.attempt(:partnerA_id,
    'insert into public.application_events (application_id, stage, actor_id)'
    || ' select a.id, ''admitted'', ' || quote_literal(:partnerA_id) || '::uuid'
    || ' from public.applications a join public.students s on s.id = a.student_id'
    || ' where s.email = ''intake.a1@example.test'''),
  'BLOCKED');

select test.check(
  'a partner still reads no identity row',
  test.as_user(:partnerA_id, 'select count(*)::text from public.student_identity'),
  '0');

-- =============================================================================
-- 7. THE PUBLIC PATH IS UNCHANGED
-- =============================================================================
--
-- The regression that would matter most: adding an agency intake must not have
-- taught the anonymous one to accept an owner.

select test.check(
  'ANON can still submit a public application',
  test.as_anon(
    'select count(*)::text from public.submit_application('
    || quote_literal('Direct Applicant') || ', '
    || quote_literal('intake.direct@example.test') || '::citext, '
    || quote_literal('+21650000001') || ', '
    || quote_literal('TN') || ', '
    || quote_literal('Tunis') || ', '
    || quote_literal('2004-05-01') || '::date, '
    || quote_literal('CD7654321') || ', '
    || quote_literal('first_year') || '::public.education_background, '
    || '(select id from public.programs where slug = ''active-program''), '
    || quote_literal(
         '[{"kind":"passport","storage_path":"y/1/passport","file_name":"p.pdf","size_bytes":1024,"mime_type":"application/pdf"},'
      || '{"kind":"photo","storage_path":"y/2/photo","file_name":"ph.pdf","size_bytes":1024,"mime_type":"application/pdf"},'
      || '{"kind":"diploma","storage_path":"y/3/diploma","file_name":"d.pdf","size_bytes":1024,"mime_type":"application/pdf"}]')
    || '::jsonb)'),
  '1');

select test.check(
  'and it is still ''direct'' with NO agency',
  (select source::text || '/' || coalesce(agency_id::text, 'NULL')
     from public.students where email = 'intake.direct@example.test'),
  'direct/NULL');

-- =============================================================================
-- REPORT
-- =============================================================================
\echo ''
\echo '============== PARTNER INTAKE TEST RESULTS =============='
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
    raise exception '% partner-intake test(s) FAILED', f;
  end if;
end $$;
