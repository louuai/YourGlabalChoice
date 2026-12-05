-- =============================================================================
-- SECURITY TEST SUITE — executed against a real PostgreSQL instance
-- =============================================================================
--
-- Every test impersonates a real actor: it switches to the `authenticated`
-- role and sets `request.jwt.claims`, exactly as PostgREST does for a signed-in
-- browser. Nothing here runs as superuser, so nothing bypasses RLS.
--
-- The suite asserts both directions:
--   * the actor CAN reach what they should  (a policy that denies everything
--     would otherwise "pass" a security test)
--   * the actor CANNOT reach anything else, including via tampering

create schema if not exists test;

-- Fixed identifiers keep the assertions readable.
\set admin_id    '''11111111-1111-1111-1111-111111111111'''
\set partnerA_id '''22222222-2222-2222-2222-222222222222'''
\set partnerB_id '''33333333-3333-3333-3333-333333333333'''
\set partnerC_id '''44444444-4444-4444-4444-444444444444'''
\set studentU_id '''55555555-5555-5555-5555-555555555555'''
\set agencyA     '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''
\set agencyB     '''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'''
\set agencyC     '''cccccccc-cccc-cccc-cccc-cccccccccccc'''

-- -----------------------------------------------------------------------------
-- Harness
-- -----------------------------------------------------------------------------
create table if not exists test.results (
  id serial primary key, name text, expected text, actual text, passed boolean
);
truncate test.results;

-- Runs a scalar query as the given user, under the `authenticated` role.
create or replace function test.as_user(p_uid uuid, p_sql text)
returns text
language plpgsql
as $$
declare v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid)::text, true);
  execute 'set local role authenticated';
  execute p_sql into v;
  execute 'reset role';
  return coalesce(v, 'NULL');
exception when others then
  execute 'reset role';
  return 'ERROR:' || sqlstate;
end;
$$;

-- Same, for anonymous callers.
create or replace function test.as_anon(p_sql text)
returns text
language plpgsql
as $$
declare v text;
begin
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role anon';
  execute p_sql into v;
  execute 'reset role';
  return coalesce(v, 'NULL');
exception when others then
  execute 'reset role';
  return 'ERROR:' || sqlstate;
end;
$$;

-- Executes a statement expected to FAIL. Returns 'BLOCKED' or 'ALLOWED'.
create or replace function test.attempt(p_uid uuid, p_sql text)
returns text
language plpgsql
as $$
declare n bigint;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid)::text, true);
  execute 'set local role authenticated';
  execute p_sql;
  get diagnostics n = row_count;
  execute 'reset role';
  -- RLS blocks writes in two different ways and both count as blocked:
  --   INSERT violating WITH CHECK  -> raises 42501
  --   UPDATE/DELETE not matching USING -> silently affects zero rows
  -- Only a write that actually changed something is 'ALLOWED'.
  if n = 0 then return 'BLOCKED'; end if;
  return 'ALLOWED';
exception when others then
  execute 'reset role';
  return 'BLOCKED';
end;
$$;

create or replace function test.check(p_name text, p_actual text, p_expected text)
returns void language plpgsql as $$
begin
  insert into test.results (name, expected, actual, passed)
  values (p_name, p_expected, p_actual, p_actual = p_expected);
end;
$$;

-- =============================================================================
-- FIXTURES  (created as superuser — this is the documented bootstrap path)
-- =============================================================================

-- Signups. Note the metadata on the first one: it is a deliberate attack.
insert into auth.users (id, email, raw_user_meta_data) values
  (:admin_id,    'admin@example.test',    '{"full_name":"Admin User","role":"admin"}'::jsonb),
  (:partnerA_id, 'partnera@example.test', '{"full_name":"Partner A","role":"admin","agency_id":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}'::jsonb),
  (:partnerB_id, 'partnerb@example.test', '{"full_name":"Partner B"}'::jsonb),
  (:partnerC_id, 'partnerc@example.test', '{"full_name":"Partner C"}'::jsonb),
  (:studentU_id, 'student@example.test',  '{"full_name":"Student One"}'::jsonb);

-- ATTACK 1 — signup metadata claiming admin must be ignored entirely.
select test.check(
  'signup with {"role":"admin"} metadata does NOT create an admin',
  (select role::text from public.profiles where id = :admin_id),
  'student');

select test.check(
  'signup with a forged agency_id does NOT attach to an agency',
  (select coalesce(agency_id::text, 'NULL') from public.profiles where id = :partnerA_id),
  'NULL');

-- Agencies.
insert into public.agencies (id, name, legal_name, country, status) values
  (:agencyA, 'Agency A', 'Agency A LLC', 'MA', 'active'),
  (:agencyB, 'Agency B', 'Agency B LLC', 'NG', 'active'),
  (:agencyC, 'Agency C', 'Agency C LLC', 'IN', 'suspended');

-- Bootstrap the first admin, then everything else goes through assign_role().
update public.profiles set role = 'admin' where id = :admin_id;

select set_config('request.jwt.claims', json_build_object('sub', :admin_id)::text, false);
select public.assign_role(:partnerA_id, 'partner', :agencyA);
select public.assign_role(:partnerB_id, 'partner', :agencyB);
select public.assign_role(:partnerC_id, 'partner', :agencyC);

-- Students: two at agency A, one at agency B, one direct with a login.
insert into public.students (id, full_name, email, source, agency_id, profile_id) values
  ('a1111111-1111-1111-1111-111111111111', 'Student A1', 'a1@example.test', 'agency', :agencyA, null),
  ('a2222222-2222-2222-2222-222222222222', 'Student A2', 'a2@example.test', 'agency', :agencyA, null),
  ('b1111111-1111-1111-1111-111111111111', 'Student B1', 'b1@example.test', 'agency', :agencyB, null),
  ('d1111111-1111-1111-1111-111111111111', 'Direct One', 'd1@example.test', 'direct', null, :studentU_id);

insert into public.applications (id, student_id, stage) values
  ('11aaaaaa-0000-0000-0000-000000000001', 'a1111111-1111-1111-1111-111111111111', 'under_review'),
  ('11bbbbbb-0000-0000-0000-000000000002', 'b1111111-1111-1111-1111-111111111111', 'under_review'),
  ('11dddddd-0000-0000-0000-000000000003', 'd1111111-1111-1111-1111-111111111111', 'lead');

insert into public.documents (student_id, kind, storage_path, file_name, size_bytes, mime_type) values
  ('a1111111-1111-1111-1111-111111111111', 'passport',
   'a1111111-1111-1111-1111-111111111111/doc-1/dummy.pdf', 'dummy.pdf', 1024, 'application/pdf'),
  ('b1111111-1111-1111-1111-111111111111', 'passport',
   'b1111111-1111-1111-1111-111111111111/doc-2/dummy.pdf', 'dummy.pdf', 1024, 'application/pdf'),
  ('d1111111-1111-1111-1111-111111111111', 'diploma',
   'd1111111-1111-1111-1111-111111111111/doc-3/dummy.pdf', 'dummy.pdf', 1024, 'application/pdf');

insert into public.programs (name, slug, is_active) values
  ('Active Program', 'active-program', true),
  ('Draft Program',  'draft-program',  false);

-- An issued letter plus its verification token. The raw token exists only
-- here; the database stores its SHA-256.
insert into public.admission_letters (id, student_id, application_id, status, issued_at, academic_year)
values ('99999999-0000-0000-0000-000000000001',
        'a1111111-1111-1111-1111-111111111111',
        '11aaaaaa-0000-0000-0000-000000000001',
        'issued', now(), '2026/2027');

insert into public.verification_tokens (letter_id, token_hash)
values ('99999999-0000-0000-0000-000000000001',
        -- Schema-qualified, matching `verify_letter()`. Unqualified `digest`
        -- only resolves when pgcrypto happens to be on the search_path, which
        -- it is not on a plain PostgreSQL instance.
        encode(extensions.digest('raw-token-abc123', 'sha256'), 'hex'));

reset role;
select set_config('request.jwt.claims', '', false);

-- =============================================================================
-- READ ISOLATION
-- =============================================================================

select test.check('ADMIN reads all 4 students',
  test.as_user(:admin_id, 'select count(*)::text from public.students'), '4');

select test.check('PARTNER A reads only its own 2 students',
  test.as_user(:partnerA_id, 'select count(*)::text from public.students'), '2');

select test.check('PARTNER B reads only its own 1 student',
  test.as_user(:partnerB_id, 'select count(*)::text from public.students'), '1');

select test.check('PARTNER A cannot see Partner B''s student by direct id',
  test.as_user(:partnerA_id,
    'select count(*)::text from public.students where id = ''b1111111-1111-1111-1111-111111111111'''), '0');

select test.check('SUSPENDED agency partner reads 0 students',
  test.as_user(:partnerC_id, 'select count(*)::text from public.students'), '0');

select test.check('STUDENT reads only their own record',
  test.as_user(:studentU_id, 'select count(*)::text from public.students'), '1');

select test.check('ANONYMOUS reads 0 students',
  test.as_anon('select count(*)::text from public.students'), 'ERROR:42501');

-- Applications inherit ownership from the student.
select test.check('ADMIN reads all 3 applications',
  test.as_user(:admin_id, 'select count(*)::text from public.applications'), '3');
select test.check('PARTNER A reads only its own 1 application',
  test.as_user(:partnerA_id, 'select count(*)::text from public.applications'), '1');
select test.check('STUDENT reads only their own 1 application',
  test.as_user(:studentU_id, 'select count(*)::text from public.applications'), '1');

-- Documents.
select test.check('PARTNER A reads only its own 1 document',
  test.as_user(:partnerA_id, 'select count(*)::text from public.documents'), '1');
select test.check('STUDENT reads only their own 1 document',
  test.as_user(:studentU_id, 'select count(*)::text from public.documents'), '1');
select test.check('STUDENT cannot read another student''s document',
  test.as_user(:studentU_id,
    'select count(*)::text from public.documents where student_id = ''a1111111-1111-1111-1111-111111111111'''), '0');

-- =============================================================================
-- TAMPERING — the client controls the request body, so assume it lies
-- =============================================================================

select test.check('PARTNER A cannot insert a student into Agency B',
  test.attempt(:partnerA_id, $q$
    insert into public.students (full_name, email, source, agency_id)
    values ('Injected','x@example.test','agency','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')
  $q$), 'BLOCKED');

select test.check('PARTNER A cannot insert a student as source=direct',
  test.attempt(:partnerA_id, $q$
    insert into public.students (full_name, email, source, agency_id)
    values ('Injected','y@example.test','direct',null)
  $q$), 'BLOCKED');

select test.check('PARTNER A cannot move its student to Agency B',
  test.attempt(:partnerA_id, $q$
    update public.students set agency_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
    where id = 'a1111111-1111-1111-1111-111111111111'
  $q$), 'BLOCKED');

select test.check('STUDENT cannot promote themselves to admin',
  test.attempt(:studentU_id,
    'update public.profiles set role = ''admin'' where id = ''55555555-5555-5555-5555-555555555555'''),
  'BLOCKED');

select test.check('PARTNER cannot promote themselves to admin',
  test.attempt(:partnerA_id,
    'update public.profiles set role = ''admin'' where id = ''22222222-2222-2222-2222-222222222222'''),
  'BLOCKED');

select test.check('STUDENT cannot attach themselves to an agency',
  test.attempt(:studentU_id,
    'update public.profiles set agency_id = ''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'' where id = ''55555555-5555-5555-5555-555555555555'''),
  'BLOCKED');

select test.check('PARTNER cannot call assign_role to elevate itself',
  test.attempt(:partnerA_id,
    'select public.assign_role(''22222222-2222-2222-2222-222222222222'', ''admin'', null)'),
  'BLOCKED');

select test.check('PARTNER cannot approve a document (admin-only review)',
  test.attempt(:partnerA_id,
    'update public.documents set status = ''approved'' where student_id = ''a1111111-1111-1111-1111-111111111111'''),
  'BLOCKED');

select test.check('STUDENT cannot advance their own application stage',
  test.attempt(:studentU_id,
    'update public.applications set stage = ''admitted'' where student_id = ''d1111111-1111-1111-1111-111111111111'''),
  'BLOCKED');

-- =============================================================================
-- CONFIDENTIAL COLUMNS AND TABLES
-- =============================================================================

select test.check('PARTNER cannot select commission_rate on its own agency',
  test.as_user(:partnerA_id, 'select commission_rate::text from public.agencies limit 1'),
  'ERROR:42501');

select test.check('PARTNER reads its own agency row (other columns)',
  test.as_user(:partnerA_id, 'select count(*)::text from public.agencies'), '1');

select test.check('PARTNER cannot read Agency B',
  test.as_user(:partnerA_id,
    'select count(*)::text from public.agencies where id = ''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'''), '0');

select test.check('PARTNER cannot read audit_logs',
  test.as_user(:partnerA_id, 'select count(*)::text from public.audit_logs'), '0');
select test.check('STUDENT cannot read audit_logs',
  test.as_user(:studentU_id, 'select count(*)::text from public.audit_logs'), '0');
select test.check('ADMIN can read audit_logs',
  test.as_user(:admin_id, 'select (count(*) > 0)::text from public.audit_logs'), 'true');

select test.check('verification_tokens are unreadable even by ADMIN',
  test.as_user(:admin_id, 'select count(*)::text from public.verification_tokens'), '0');

-- =============================================================================
-- APPEND-ONLY HISTORY
-- =============================================================================

-- Stage changes must produce a timeline row automatically.
-- Two statements on purpose: a data-modifying CTE's effects are not visible
-- to the rest of the same statement, and the AFTER trigger has not run yet.
select test.as_user(:admin_id,
  $q$ update public.applications set stage = 'admitted'
      where id = '11aaaaaa-0000-0000-0000-000000000001' returning 1 $q$);

select test.check('Stage change auto-creates a timeline event',
  test.as_user(:admin_id, $q$
    select count(*)::text from public.application_events
    where application_id = '11aaaaaa-0000-0000-0000-000000000001' and stage = 'admitted'
  $q$), '1');

select test.check('Stage change auto-writes an audit row',
  test.as_user(:admin_id, $q$
    select count(*)::text from public.audit_logs where action = 'application.stage_changed'
  $q$), '1');

-- Now that history rows exist, the append-only guarantees can be tested.
select test.check('ADMIN cannot update an application event',
  test.attempt(:admin_id, 'update public.application_events set note = ''rewritten'''), 'BLOCKED');
select test.check('ADMIN cannot delete an application event',
  test.attempt(:admin_id, 'delete from public.application_events'), 'BLOCKED');
select test.check('ADMIN cannot delete an audit log',
  test.attempt(:admin_id, 'delete from public.audit_logs'), 'BLOCKED');
select test.check('Application reference is immutable',
  test.attempt(:admin_id,
    'update public.applications set reference = ''YCG-0000-000000'' where id = ''11aaaaaa-0000-0000-0000-000000000001'''),
  'BLOCKED');


-- =============================================================================
-- PUBLIC SURFACE
-- =============================================================================

select test.check('ANONYMOUS sees only active programs',
  test.as_anon('select count(*)::text from public.programs'), '1');

select test.check('Valid token verifies the letter',
  test.as_anon('select count(*)::text from public.verify_letter(''raw-token-abc123'')'), '1');
select test.check('Wrong token verifies nothing',
  test.as_anon('select count(*)::text from public.verify_letter(''not-the-token'')'), '0');
select test.check('Verification exposes no email/passport/DOB columns',
  (select count(*)::text from information_schema.columns
    where table_schema='public' and table_name='verify_letter'
      and column_name in ('email','passport_number','date_of_birth','phone')), '0');

-- Revoking the letter must immediately break verification.
select set_config('request.jwt.claims', json_build_object('sub', :admin_id)::text, false);
update public.admission_letters set status = 'revoked', revoked_at = now()
  where id = '99999999-0000-0000-0000-000000000001';
select set_config('request.jwt.claims', '', false);

select test.check('Revoked letter no longer verifies',
  test.as_anon('select count(*)::text from public.verify_letter(''raw-token-abc123'')'), '0');

-- =============================================================================
-- STORAGE
-- =============================================================================

-- NOT "every bucket is private" any more. `20260701000000_program_media.sql`
-- added `program-images`, which is PUBLIC BY DESIGN: it holds marketing
-- illustrations shown to anonymous visitors, and making it private would mean
-- a signed-URL round trip on every landing-page render. It lives in its own
-- bucket precisely so it is never confused with the two that hold passports
-- and signed letters.
--
-- The assertion that matters is therefore narrower and stronger: the DOCUMENT
-- buckets are private, and nothing else has become public by accident.
select test.check('Document buckets are private',
  (select bool_and(not public)::text from storage.buckets
    where id in ('student-documents', 'admission-letters')), 'true');

select test.check('and program-images is the ONLY public bucket',
  (select coalesce(string_agg(id, ',' order by id), 'NONE')::text
     from storage.buckets where public), 'program-images');

insert into storage.objects (bucket_id, name) values
  ('student-documents', 'a1111111-1111-1111-1111-111111111111/doc-1/dummy.pdf'),
  ('student-documents', 'b1111111-1111-1111-1111-111111111111/doc-2/dummy.pdf');

select test.check('PARTNER A reads only its own agency''s objects',
  test.as_user(:partnerA_id,
    'select count(*)::text from storage.objects where bucket_id = ''student-documents'''), '1');
select test.check('STUDENT reads only their own objects',
  test.as_user(:studentU_id,
    'select count(*)::text from storage.objects where bucket_id = ''student-documents'''), '0');
select test.check('ADMIN reads all objects',
  test.as_user(:admin_id,
    'select count(*)::text from storage.objects where bucket_id = ''student-documents'''), '2');
select test.check('PARTNER A cannot upload into Agency B''s folder',
  test.attempt(:partnerA_id, $q$
    insert into storage.objects (bucket_id, name)
    values ('student-documents','b1111111-1111-1111-1111-111111111111/doc-9/x.pdf')
  $q$), 'BLOCKED');
select test.check('ANONYMOUS reads no objects',
  test.as_anon('select count(*)::text from storage.objects'), '0');

-- =============================================================================
-- SPRINT 3.1 HARDENING
-- =============================================================================

-- ---- students: ownership columns are immutable to partners ----------------
select test.check('49 PARTNER cannot change student profile_id',
  test.attempt(:partnerA_id, $q$
    update public.students set profile_id = '11111111-1111-1111-1111-111111111111'
    where id = 'a1111111-1111-1111-1111-111111111111'
  $q$), 'BLOCKED');

select test.check('50 PARTNER cannot change student source',
  test.attempt(:partnerA_id, $q$
    update public.students set source = 'direct'
    where id = 'a1111111-1111-1111-1111-111111111111'
  $q$), 'BLOCKED');

select test.check('51 PARTNER cannot change student agency_id',
  test.attempt(:partnerA_id, $q$
    update public.students set agency_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
    where id = 'a1111111-1111-1111-1111-111111111111'
  $q$), 'BLOCKED');

select test.check('51b PARTNER cannot attach a profile at creation',
  test.attempt(:partnerA_id, $q$
    insert into public.students (full_name, email, source, agency_id, profile_id)
    values ('Hijack','h@example.test','agency','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
            '11111111-1111-1111-1111-111111111111')
  $q$), 'BLOCKED');

-- The permission must still work for its legitimate purpose. A rule that
-- denied everything would otherwise pass every test above.
select test.check('51c PARTNER CAN still update allowed student fields',
  test.attempt(:partnerA_id, $q$
    -- `passport_number` was removed from this statement when
    -- `20261301000000_student_identity.sql` moved it to its own admin-only
    -- table. It had been silently failing the whole update with "column does
    -- not exist", which `test.attempt` reports as BLOCKED — so this assertion
    -- had been red since that migration landed, for a reason that had nothing
    -- to do with the policy it is meant to prove.
    update public.students set full_name = 'Renamed A1', phone = '+212600000000',
           nationality = 'MA'
    where id = 'a1111111-1111-1111-1111-111111111111'
  $q$), 'ALLOWED');

select test.check('51d ADMIN retains full student management',
  test.attempt(:admin_id, $q$
    update public.students set source = 'agency',
           agency_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
    where id = 'a2222222-2222-2222-2222-222222222222'
  $q$), 'ALLOWED');

-- ---- applications: partners create leads, not decisions --------------------
select test.check('52 PARTNER cannot create an admitted application',
  test.attempt(:partnerA_id, $q$
    insert into public.applications (student_id, stage)
    values ('a1111111-1111-1111-1111-111111111111', 'admitted')
  $q$), 'BLOCKED');

select test.check('53 PARTNER cannot create a letter_issued application',
  test.attempt(:partnerA_id, $q$
    insert into public.applications (student_id, stage)
    values ('a1111111-1111-1111-1111-111111111111', 'letter_issued')
  $q$), 'BLOCKED');

select test.check('53b PARTNER CAN create a lead application',
  test.attempt(:partnerA_id, $q$
    insert into public.applications (student_id, stage)
    values ('a1111111-1111-1111-1111-111111111111', 'lead')
  $q$), 'ALLOWED');

-- ---- documents: uploads arrive unreviewed ---------------------------------
select test.check('54 PARTNER cannot insert an approved document',
  test.attempt(:partnerA_id, $q$
    insert into public.documents (student_id, kind, status, storage_path, file_name, size_bytes, mime_type)
    values ('a1111111-1111-1111-1111-111111111111','other','approved',
            'a1111111-1111-1111-1111-111111111111/x1/f.pdf','f.pdf',1024,'application/pdf')
  $q$), 'BLOCKED');

select test.check('55 PARTNER cannot spoof uploaded_by',
  test.attempt(:partnerA_id, $q$
    insert into public.documents (student_id, kind, storage_path, file_name, size_bytes, mime_type, uploaded_by)
    values ('a1111111-1111-1111-1111-111111111111','other',
            'a1111111-1111-1111-1111-111111111111/x2/f.pdf','f.pdf',1024,'application/pdf',
            '11111111-1111-1111-1111-111111111111')
  $q$), 'BLOCKED');

select test.check('55b PARTNER CAN upload a pending document',
  test.attempt(:partnerA_id, $q$
    insert into public.documents (student_id, kind, storage_path, file_name, size_bytes, mime_type)
    values ('a1111111-1111-1111-1111-111111111111','other',
            'a1111111-1111-1111-1111-111111111111/x3/f.pdf','f.pdf',1024,'application/pdf')
  $q$), 'ALLOWED');

select test.check('56 STUDENT cannot insert an approved document',
  test.attempt(:studentU_id, $q$
    insert into public.documents (student_id, kind, status, storage_path, file_name, size_bytes, mime_type)
    values ('d1111111-1111-1111-1111-111111111111','other','approved',
            'd1111111-1111-1111-1111-111111111111/y1/f.pdf','f.pdf',1024,'application/pdf')
  $q$), 'BLOCKED');

select test.check('57 STUDENT cannot spoof reviewed_by',
  test.attempt(:studentU_id, $q$
    insert into public.documents (student_id, kind, storage_path, file_name, size_bytes, mime_type, reviewed_by)
    values ('d1111111-1111-1111-1111-111111111111','other',
            'd1111111-1111-1111-1111-111111111111/y2/f.pdf','f.pdf',1024,'application/pdf',
            '11111111-1111-1111-1111-111111111111')
  $q$), 'BLOCKED');

-- ---- profile email follows the auth identity ------------------------------
select test.check('58 STUDENT cannot change their profile email',
  test.attempt(:studentU_id, $q$
    update public.profiles set email = 'attacker@example.test'
    where id = '55555555-5555-5555-5555-555555555555'
  $q$), 'BLOCKED');

select test.check('58b PARTNER cannot change their profile email',
  test.attempt(:partnerA_id, $q$
    update public.profiles set email = 'attacker@example.test'
    where id = '22222222-2222-2222-2222-222222222222'
  $q$), 'BLOCKED');

select test.check('58c PARTNER CAN still update their display name',
  test.attempt(:partnerA_id, $q$
    update public.profiles set full_name = 'Renamed Partner'
    where id = '22222222-2222-2222-2222-222222222222'
  $q$), 'ALLOWED');

-- A verified Auth email change must propagate into the profile.
update auth.users set email = 'moved@example.test'
  where id = '55555555-5555-5555-5555-555555555555';

select test.check('58d Auth email change syncs into the profile',
  (select email::text from public.profiles where id = :studentU_id),
  'moved@example.test');

-- =============================================================================
-- REPORT
-- =============================================================================
\echo ''
\echo '================ SECURITY TEST RESULTS ================'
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
    raise exception '% security test(s) FAILED', f;
  end if;
end $$;
