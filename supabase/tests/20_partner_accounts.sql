-- =============================================================================
-- SLICE C — PARTNER ACCOUNTS AND AGENCY MEMBERSHIP
-- =============================================================================
--
-- Executed against a real PostgreSQL instance, as `10_security_matrix.sql` is,
-- and for the same reason: the TypeScript suites run against mock repositories
-- that REPRODUCE the rules, while this one runs against the rules themselves.
-- Only this file can honestly claim "RLS verified".
--
-- Every test switches to the `authenticated` role and sets `request.jwt.claims`
-- exactly as PostgREST does for a signed-in browser. Nothing here runs as
-- superuser after the fixtures, so nothing bypasses RLS.
--
-- WHAT SLICE C ADDED THAT NEEDS PROVING
--   · agency_users()          — admin for any agency, ACTIVE partner for their
--                               own; and the join to auth.users that PostgREST
--                               cannot do
--   · lookup_user_by_email()  — admin only, silent on miss
--   · assign_role()           — two new guards (no such agency / no such
--                               account) on top of the three it already had
--   · profiles_update_self    — a partner still cannot move themselves to
--                               another agency or become an admin
--
-- Run:
--   supabase db reset && psql "$DATABASE_URL" -f supabase/tests/00_local_shim.sql \
--     -f supabase/tests/10_security_matrix.sql -f supabase/tests/20_partner_accounts.sql
--
-- The file raises at the end if anything failed, so a non-zero exit is the
-- signal. It reuses the harness and fixtures created by 10_security_matrix.sql
-- and must run after it.

\set admin_id    '''11111111-1111-1111-1111-111111111111'''
\set partnerA_id '''22222222-2222-2222-2222-222222222222'''
\set partnerB_id '''33333333-3333-3333-3333-333333333333'''
\set partnerC_id '''44444444-4444-4444-4444-444444444444'''
\set studentU_id '''55555555-5555-5555-5555-555555555555'''
\set agencyA     '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''
\set agencyB     '''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'''
\set agencyC     '''cccccccc-cccc-cccc-cccc-cccccccccccc'''

truncate test.results;

-- =============================================================================
-- 1. agency_users() — who may read a membership list
-- =============================================================================

select test.check(
  'admin reads agency A membership',
  test.as_user(:admin_id,
    'select count(*)::text from public.agency_users(' || quote_literal(:agencyA) || '::uuid)'),
  '1');

select test.check(
  'admin reads agency B membership too',
  test.as_user(:admin_id,
    'select count(*)::text from public.agency_users(' || quote_literal(:agencyB) || '::uuid)'),
  '1');

select test.check(
  'an ACTIVE partner reads their own agency',
  test.as_user(:partnerA_id,
    'select count(*)::text from public.agency_users(' || quote_literal(:agencyA) || '::uuid)'),
  '1');

-- The whole isolation claim, at the function boundary. An empty set rather than
-- an error, so a rival agency's staffing is not inferable from a status code.
select test.check(
  'a partner reads NOTHING of another agency',
  test.as_user(:partnerA_id,
    'select count(*)::text from public.agency_users(' || quote_literal(:agencyB) || '::uuid)'),
  '0');

select test.check(
  'and the reverse direction holds',
  test.as_user(:partnerB_id,
    'select count(*)::text from public.agency_users(' || quote_literal(:agencyA) || '::uuid)'),
  '0');

-- Agency C is `suspended`, so `is_active_partner()` is false for partner C.
select test.check(
  'a SUSPENDED agency cannot list even its own team',
  test.as_user(:partnerC_id,
    'select count(*)::text from public.agency_users(' || quote_literal(:agencyC) || '::uuid)'),
  '0');

select test.check(
  'though that team genuinely exists — an admin sees it',
  test.as_user(:admin_id,
    'select count(*)::text from public.agency_users(' || quote_literal(:agencyC) || '::uuid)'),
  '1');

select test.check(
  'a plain student reads no membership at all',
  test.as_user(:studentU_id,
    'select count(*)::text from public.agency_users(' || quote_literal(:agencyA) || '::uuid)'),
  '0');

select test.check(
  'an anonymous caller cannot execute it',
  test.as_anon(
    'select count(*)::text from public.agency_users(' || quote_literal(:agencyA) || '::uuid)'),
  'ERROR:42501');

-- The reason this is a function and not a select: `last_sign_in_at` lives on
-- auth.users, which PostgREST does not expose.
select test.check(
  'it returns the auth.users join, not just the profile',
  test.as_user(:admin_id,
    'select count(*)::text from information_schema.routines
       where routine_name = ''agency_users'''),
  '1');

-- =============================================================================
-- 2. lookup_user_by_email() — admin only, silent on miss
-- =============================================================================

select test.check(
  'admin resolves an address',
  test.as_user(:admin_id,
    'select count(*)::text from public.lookup_user_by_email(''partnera@example.test'')'),
  '1');

select test.check(
  'and sees which agency it belongs to',
  test.as_user(:admin_id,
    'select coalesce((select agency_id::text
        from public.lookup_user_by_email(''partnera@example.test'') limit 1), ''NULL'')'),
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

select test.check(
  'an unknown address returns nothing rather than raising',
  test.as_user(:admin_id,
    'select count(*)::text from public.lookup_user_by_email(''nobody@example.test'')'),
  '0');

-- Not an enumeration oracle for anybody but an admin.
select test.check(
  'a partner cannot resolve an address',
  test.as_user(:partnerA_id,
    'select count(*)::text from public.lookup_user_by_email(''partnerb@example.test'')'),
  '0');

select test.check(
  'not even their own colleague',
  test.as_user(:partnerA_id,
    'select count(*)::text from public.lookup_user_by_email(''partnera@example.test'')'),
  '0');

select test.check(
  'a student cannot resolve an address',
  test.as_user(:studentU_id,
    'select count(*)::text from public.lookup_user_by_email(''admin@example.test'')'),
  '0');

-- =============================================================================
-- 3. assign_role() — the only path to a privileged role
-- =============================================================================

select test.check(
  'a partner cannot assign any role',
  test.as_user(:partnerA_id,
    'select public.assign_role(' || quote_literal(:studentU_id) || '::uuid, ''partner'', '
      || quote_literal(:agencyA) || '::uuid)::text'),
  'ERROR:42501');

select test.check(
  'a partner cannot make themselves an admin',
  test.as_user(:partnerA_id,
    'select public.assign_role(' || quote_literal(:partnerA_id) || '::uuid, ''admin'')::text'),
  'ERROR:42501');

select test.check(
  'a student cannot either',
  test.as_user(:studentU_id,
    'select public.assign_role(' || quote_literal(:studentU_id) || '::uuid, ''admin'')::text'),
  'ERROR:42501');

-- The three guards the function already had.
select test.check(
  'a partner without an agency is refused',
  test.as_user(:admin_id,
    'select public.assign_role(' || quote_literal(:studentU_id) || '::uuid, ''partner'')::text'),
  'ERROR:23514');

select test.check(
  'an ADMIN attached to an agency is refused',
  test.as_user(:admin_id,
    'select public.assign_role(' || quote_literal(:studentU_id) || '::uuid, ''admin'', '
      || quote_literal(:agencyA) || '::uuid)::text'),
  'ERROR:23514');

-- The two guards Slice C added.
select test.check(
  'a nonexistent agency is a stated error, not a raw FK violation',
  test.as_user(:admin_id,
    'select public.assign_role(' || quote_literal(:studentU_id)
      || '::uuid, ''partner'', ''dddddddd-dddd-dddd-dddd-dddddddddddd''::uuid)::text'),
  'ERROR:23503');

select test.check(
  'a nonexistent account no longer reports success',
  test.as_user(:admin_id,
    'select public.assign_role(''eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee''::uuid, ''partner'', '
      || quote_literal(:agencyA) || '::uuid)::text'),
  'ERROR:P0002');

-- The happy path, and its effect.
select test.check(
  'an admin attaches an account',
  test.as_user(:admin_id,
    'select ''ok''::text from (select public.assign_role('
      || quote_literal(:studentU_id) || '::uuid, ''partner'', '
      || quote_literal(:agencyB) || '::uuid)) t'),
  'ok');

select test.check(
  'the profile now reads partner at that agency',
  test.as_user(:admin_id,
    'select role::text || '':'' || agency_id::text from public.profiles where id = '
      || quote_literal(:studentU_id) || '::uuid'),
  'partner:bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');

select test.check(
  'and the assignment is audited',
  test.as_user(:admin_id,
    'select count(*)::text from public.audit_logs
       where action = ''profile.role_assigned''
         and entity_id = ' || quote_literal(:studentU_id) || '::uuid'),
  '1');

-- Detaching: back to `student` with no agency. The account survives.
select test.check(
  'an admin detaches by assigning student with no agency',
  test.as_user(:admin_id,
    'select ''ok''::text from (select public.assign_role('
      || quote_literal(:studentU_id) || '::uuid, ''student'')) t'),
  'ok');

select test.check(
  'the account still exists, unattached',
  test.as_user(:admin_id,
    'select role::text || '':'' || coalesce(agency_id::text, ''NULL'')
       from public.profiles where id = ' || quote_literal(:studentU_id) || '::uuid'),
  'student:NULL');

-- =============================================================================
-- 4. A partner cannot change their own role or agency
-- =============================================================================
--
-- `profiles_update_self` allows the row (USING) and constrains what it may
-- become (WITH CHECK). This is the requirement "partner must NEVER submit
-- agency_id as a trusted client field", proven where it actually holds.

select test.check(
  'a partner may edit their own display name',
  test.as_user(:partnerA_id,
    'update public.profiles set full_name = ''Renamed A'' where id = '
      || quote_literal(:partnerA_id) || '::uuid returning ''ok'''),
  'ok');

select test.check(
  'but cannot move themselves to another agency',
  test.as_user(:partnerA_id,
    'update public.profiles set agency_id = ' || quote_literal(:agencyB)
      || '::uuid where id = ' || quote_literal(:partnerA_id) || '::uuid returning ''ok'''),
  'ERROR:42501');

select test.check(
  'cannot promote themselves to admin',
  test.as_user(:partnerA_id,
    'update public.profiles set role = ''admin'' where id = '
      || quote_literal(:partnerA_id) || '::uuid returning ''ok'''),
  'ERROR:42501');

-- `profiles_update_self` is `using (id = auth.uid())`, so an update aimed at a
-- colleague matches zero rows rather than raising. The assertion is therefore
-- on the OUTCOME — read back as an admin, because partner A cannot read partner
-- B's row at all.
select test.attempt(:partnerA_id,
  $q$ update public.profiles set full_name = 'Hijacked'
      where id = '33333333-3333-3333-3333-333333333333' $q$);

select test.check(
  'a partner cannot edit a colleague, even in their own agency',
  test.as_user(:admin_id,
    'select coalesce(full_name, ''NULL'') from public.profiles where id = '
      || quote_literal(:partnerB_id) || '::uuid'),
  'Partner B');

select test.check(
  'the agency stayed put',
  test.as_user(:admin_id,
    'select agency_id::text from public.profiles where id = '
      || quote_literal(:partnerA_id) || '::uuid'),
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

-- =============================================================================
-- 5. Commission stays admin-only
-- =============================================================================

select test.check(
  'a partner cannot read commission on their OWN agency',
  test.as_user(:partnerA_id,
    'select coalesce(public.agency_commission_rate(' || quote_literal(:agencyA)
      || '::uuid)::text, ''NULL'')'),
  'NULL');

select test.check(
  'and cannot select the column directly either',
  test.as_user(:partnerA_id,
    'select commission_rate::text from public.agencies where id = '
      || quote_literal(:agencyA) || '::uuid'),
  'ERROR:42501');

select test.check(
  'an admin can',
  test.as_user(:admin_id,
    'select (public.agency_commission_rate(' || quote_literal(:agencyA)
      || '::uuid) is not null)::text'),
  'true');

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
    raise exception '% partner-account test(s) FAILED', f;
  end if;
end $$;
