-- =============================================================================
-- SLICE — NOTIFICATIONS: THE TRIGGERS AND THE POLICY
-- =============================================================================
--
-- The TypeScript suite proves the mock reproduces these rules. This one proves
-- the rules — real triggers, real RLS, real column-level grants, nothing
-- running as superuser after the fixtures.
--
-- WHAT NEEDS PROVING
--   · the six events fire, and the SILENCES hold (intake documents, internal
--     stages, a direct student with nobody to notify)
--   · `recipient_id = auth.uid()` and nothing else — no partner reads an
--     admin's, no agency reads another's, no admin reads a partner's
--   · nobody may INSERT or DELETE a notification, admin included
--   · `read_at` is the ONLY column a user may update
--   · a SUSPENDED agency still reads its own notifications, which is the whole
--     reason the policy does not consult `is_active_partner()`
--   · the dedupe key makes a repeated announcement idempotent
--
-- Run:
--   psql "$DATABASE_URL" -f supabase/tests/00_local_shim.sql \
--     -f supabase/tests/10_security_matrix.sql \
--     -f supabase/tests/70_notifications.sql
--
-- Reuses the harness and fixtures from 10_security_matrix.sql; must run after
-- it. Raises at the end if anything failed.

\set admin_id    '''11111111-1111-1111-1111-111111111111'''
\set partnerA_id '''22222222-2222-2222-2222-222222222222'''
\set partnerB_id '''33333333-3333-3333-3333-333333333333'''
\set partnerC_id '''44444444-4444-4444-4444-444444444444'''
\set studentU_id '''55555555-5555-5555-5555-555555555555'''
\set agencyA     '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''
\set agencyC     '''cccccccc-cccc-cccc-cccc-cccccccccccc'''

truncate test.results;

-- A clean slate: the suites that ran before this one have already fired these
-- triggers dozens of times, and counting from an unknown baseline proves
-- nothing. Truncating is a superuser act on a test database, not a policy test.
truncate public.notifications;

-- =============================================================================
-- 1. A SUBMISSION NOTIFIES THE ADMINS
-- =============================================================================

insert into public.students (id, full_name, email, source, agency_id)
values ('e1111111-1111-1111-1111-111111111111', 'Notify Direct', 'nd@example.test', 'direct', null);

insert into public.applications (id, student_id, stage)
values ('e1aaaaaa-0000-0000-0000-000000000001',
        'e1111111-1111-1111-1111-111111111111', 'documents_pending');

select test.check(
  'a direct submission notifies the admin',
  (select count(*)::text from public.notifications
    where type = 'application_submitted'
      and application_id = 'e1aaaaaa-0000-0000-0000-000000000001'),
  '1');

select test.check(
  'and the recipient is the admin, not the applicant',
  (select recipient_id::text from public.notifications
    where application_id = 'e1aaaaaa-0000-0000-0000-000000000001'),
  '11111111-1111-1111-1111-111111111111');

select test.check(
  'the payload names the student',
  (select payload->>'studentName' from public.notifications
    where application_id = 'e1aaaaaa-0000-0000-0000-000000000001'),
  'Notify Direct');

select test.check(
  'it arrives unread',
  (select case when read_at is null then 'UNREAD' else 'READ' end
     from public.notifications
    where application_id = 'e1aaaaaa-0000-0000-0000-000000000001'),
  'UNREAD');

-- An agency's submission notifies the admin too, and names the agency.
insert into public.students (id, full_name, email, source, agency_id)
values ('e2222222-2222-2222-2222-222222222222', 'Notify Agency', 'na@example.test', 'agency', :agencyA);

insert into public.applications (id, student_id, stage)
values ('e2aaaaaa-0000-0000-0000-000000000002',
        'e2222222-2222-2222-2222-222222222222', 'documents_pending');

select test.check(
  'an agency submission also notifies the admin',
  (select payload->>'agencyName' from public.notifications
    where application_id = 'e2aaaaaa-0000-0000-0000-000000000002'),
  'Agency A');

select test.check(
  'and the agency is NOT told about its own submission',
  (select count(*)::text from public.notifications n
     join public.profiles p on p.id = n.recipient_id
    where n.application_id = 'e2aaaaaa-0000-0000-0000-000000000002'
      and p.role = 'partner'),
  '0');

-- =============================================================================
-- 2. THE INTAKE DOCUMENTS SAY NOTHING EXTRA
-- =============================================================================
--
-- A document written in the SAME transaction as its application carries the
-- same `created_at` — `now()` is the transaction timestamp — and is therefore
-- part of the submission that was just announced.

do $$
begin
  insert into public.students (id, full_name, email, source, agency_id)
  values ('e3333333-3333-3333-3333-333333333333', 'Notify Intake', 'ni@example.test', 'agency', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

  insert into public.applications (id, student_id, stage)
  values ('e3aaaaaa-0000-0000-0000-000000000003', 'e3333333-3333-3333-3333-333333333333', 'documents_pending');

  insert into public.documents (student_id, application_id, kind, storage_path, file_name, size_bytes, mime_type)
  values ('e3333333-3333-3333-3333-333333333333', 'e3aaaaaa-0000-0000-0000-000000000003',
          'passport', 'e3/1/passport', 'p.pdf', 1024, 'application/pdf');
end $$;

select test.check(
  'a document arriving WITH its application adds no second notification',
  (select count(*)::text from public.notifications
    where type = 'document_uploaded'
      and application_id = 'e3aaaaaa-0000-0000-0000-000000000003'),
  '0');

-- A document added later is news, and is announced.
insert into public.documents (id, student_id, application_id, kind, storage_path, file_name, size_bytes, mime_type)
values ('d0000000-0000-0000-0000-000000000001',
        'e3333333-3333-3333-3333-333333333333', 'e3aaaaaa-0000-0000-0000-000000000003',
        'diploma', 'e3/2/diploma', 'd.pdf', 1024, 'application/pdf');

select test.check(
  'a document added LATER does notify the admin',
  (select count(*)::text from public.notifications
    where type = 'document_uploaded'
      and application_id = 'e3aaaaaa-0000-0000-0000-000000000003'),
  '1');

-- =============================================================================
-- 3. A REVIEW NOTIFIES THE AGENCY
-- =============================================================================

-- `documents_reviewer_required_ck` demands a reviewer on any settled row, so a
-- decision without one is not a state this schema can be put into.
update public.documents
   set status = 'rejected',
       reviewed_by = :admin_id,
       rejection_reason = 'The top edge is cut off — please re-scan.'
 where id = 'd0000000-0000-0000-0000-000000000001';

select test.check(
  'a rejection notifies EVERY user of that agency',
  (select count(*)::text from public.notifications
    where type = 'document_rejected'
      and student_id = 'e3333333-3333-3333-3333-333333333333'),
  '1');

select test.check(
  'and carries the reason — "rejected" alone gets the same scan again',
  (select payload->>'reason' from public.notifications
    where type = 'document_rejected'
      and student_id = 'e3333333-3333-3333-3333-333333333333'),
  'The top edge is cut off — please re-scan.');

update public.documents set status = 'approved', reviewed_by = :admin_id, rejection_reason = null
 where id = 'd0000000-0000-0000-0000-000000000001';

select test.check(
  'an approval is a separate event, not a duplicate',
  (select count(*)::text from public.notifications
    where type = 'document_approved'
      and student_id = 'e3333333-3333-3333-3333-333333333333'),
  '1');

-- A direct student has no agency, so there is nobody to notify. This product
-- has no student login, and inventing a recipient here would invent one.
insert into public.documents (id, student_id, application_id, kind, storage_path, file_name, size_bytes, mime_type)
values ('d0000000-0000-0000-0000-000000000002',
        'e1111111-1111-1111-1111-111111111111', 'e1aaaaaa-0000-0000-0000-000000000001',
        'photo', 'e1/1/photo', 'ph.pdf', 1024, 'application/pdf');

update public.documents set status = 'approved', reviewed_by = :admin_id
 where id = 'd0000000-0000-0000-0000-000000000002';

select test.check(
  'reviewing a DIRECT student''s document notifies nobody — there is no portal',
  (select count(*)::text from public.notifications
    where type in ('document_approved', 'document_rejected')
      and student_id = 'e1111111-1111-1111-1111-111111111111'),
  '0');

-- =============================================================================
-- 4. MILESTONES, AND THE SILENCES
-- =============================================================================

update public.applications set stage = 'under_review'
 where id = 'e2aaaaaa-0000-0000-0000-000000000002';

select test.check(
  'moving a case into review notifies nobody',
  (select count(*)::text from public.notifications
    where type = 'application_stage_changed'
      and application_id = 'e2aaaaaa-0000-0000-0000-000000000002'),
  '0');

update public.applications set stage = 'admitted', decided_at = now()
 where id = 'e2aaaaaa-0000-0000-0000-000000000002';

select test.check(
  'an admission does',
  (select payload->>'stage' from public.notifications
    where type = 'application_stage_changed'
      and application_id = 'e2aaaaaa-0000-0000-0000-000000000002'),
  'admitted');

-- The same fact announced twice: a retry, a re-saved row.
update public.applications set stage = 'letter_issued'
 where id = 'e2aaaaaa-0000-0000-0000-000000000002';
update public.applications set stage = 'admitted'
 where id = 'e2aaaaaa-0000-0000-0000-000000000002';

select test.check(
  'returning to a milestone already announced creates no duplicate',
  (select count(*)::text from public.notifications
    where type = 'application_stage_changed'
      and application_id = 'e2aaaaaa-0000-0000-0000-000000000002'
      and payload->>'stage' = 'admitted'),
  '1');

-- =============================================================================
-- 5. AGENCY STATUS, AND THE SUSPENDED AGENCY THAT MUST STILL READ IT
-- =============================================================================

update public.agencies set status = 'suspended' where id = :agencyA;

select test.check(
  'suspending an agency notifies its users',
  (select count(*)::text from public.notifications
    where type = 'agency_status_changed'
      and payload->>'status' = 'suspended'
      and recipient_id = :partnerA_id),
  '1');

select test.check(
  'and a SUSPENDED partner can still read it — the policy does not consult status',
  test.as_user(:partnerA_id,
    'select count(*)::text from public.notifications where type = ''agency_status_changed'''),
  '1');

select test.check(
  'while reading no students at all',
  test.as_user(:partnerA_id, 'select count(*)::text from public.students'),
  '0');

-- Back to active for the isolation tests below.
update public.agencies set status = 'active' where id = :agencyA;

-- =============================================================================
-- 6. ISOLATION — the whole security model in one predicate
-- =============================================================================

select test.check(
  'the ADMIN reads only their own',
  test.as_user(:admin_id,
    'select count(*)::text from public.notifications where recipient_id <> ' || quote_literal(:admin_id) || '::uuid'),
  '0');

select test.check(
  'a PARTNER reads only their own',
  test.as_user(:partnerA_id,
    'select count(*)::text from public.notifications where recipient_id <> ' || quote_literal(:partnerA_id) || '::uuid'),
  '0');

select test.check(
  'a partner reads NONE of the admin notifications',
  test.as_user(:partnerA_id,
    'select count(*)::text from public.notifications where type = ''application_submitted'''),
  '0');

select test.check(
  'and partner B reads none of agency A''s',
  test.as_user(:partnerB_id,
    'select count(*)::text from public.notifications where type = ''document_rejected'''),
  '0');

-- STRONGER THAN "reads none": `anon` has no privilege on this table at all, so
-- the read is refused (42501) rather than answered with an empty set. An
-- anonymous visitor cannot even learn that the table is there.
select test.check(
  'ANON cannot read the table at all — refused, not merely empty',
  test.as_anon('select count(*)::text from public.notifications'),
  'ERROR:42501');

-- =============================================================================
-- 7. WHAT NOBODY MAY DO
-- =============================================================================

select test.check(
  'a partner cannot INSERT a notification — not even to themselves',
  test.attempt(:partnerA_id,
    'insert into public.notifications (recipient_id, type, payload, dedupe_key) values ('
    || quote_literal(:partnerA_id) || '::uuid, ''document_approved'', ''{}''::jsonb, ''forged'')'),
  'BLOCKED');

select test.check(
  'and NOT to somebody else',
  test.attempt(:partnerA_id,
    'insert into public.notifications (recipient_id, type, payload, dedupe_key) values ('
    || quote_literal(:admin_id) || '::uuid, ''document_approved'', ''{}''::jsonb, ''forged2'')'),
  'BLOCKED');

select test.check(
  'not even an ADMIN can insert one — every row is a trigger''s',
  test.attempt(:admin_id,
    'insert into public.notifications (recipient_id, type, payload, dedupe_key) values ('
    || quote_literal(:admin_id) || '::uuid, ''document_approved'', ''{}''::jsonb, ''forged3'')'),
  'BLOCKED');

select test.check(
  'nobody can DELETE one — a rejection cannot be made to disappear',
  test.attempt(:partnerA_id, 'delete from public.notifications'),
  'BLOCKED');

select test.check(
  'and an admin cannot either',
  test.attempt(:admin_id, 'delete from public.notifications'),
  'BLOCKED');

-- =============================================================================
-- 8. READ STATE — the only column a user may write
-- =============================================================================

select test.check(
  'a recipient may mark their own read',
  test.attempt(:partnerA_id,
    'update public.notifications set read_at = now() where recipient_id = '
    || quote_literal(:partnerA_id) || '::uuid'),
  'ALLOWED');

select test.check(
  'but NOT rewrite the message — read_at is the only granted column',
  test.attempt(:partnerA_id,
    'update public.notifications set payload = ''{"studentName":"Forged"}''::jsonb where recipient_id = '
    || quote_literal(:partnerA_id) || '::uuid'),
  'BLOCKED');

select test.check(
  'nor its type',
  test.attempt(:partnerA_id,
    'update public.notifications set type = ''agency_status_changed'' where recipient_id = '
    || quote_literal(:partnerA_id) || '::uuid'),
  'BLOCKED');

select test.check(
  'nor re-address it to somebody else',
  test.attempt(:partnerA_id,
    'update public.notifications set recipient_id = ' || quote_literal(:admin_id)
    || '::uuid where recipient_id = ' || quote_literal(:partnerA_id) || '::uuid'),
  'BLOCKED');

select test.check(
  'and marking somebody else''s read changes nothing',
  test.attempt(:partnerA_id,
    'update public.notifications set read_at = now() where recipient_id = '
    || quote_literal(:admin_id) || '::uuid'),
  'BLOCKED');

select test.check(
  'so the admin''s stay unread',
  (select count(*)::text from public.notifications
    where recipient_id = :admin_id and read_at is null) ,
  (select count(*)::text from public.notifications where recipient_id = :admin_id));

-- =============================================================================
-- REPORT
-- =============================================================================
\echo ''
\echo '================ NOTIFICATION TEST RESULTS ================'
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
    raise exception '% notification test(s) FAILED', f;
  end if;
end $$;
