-- =============================================================================
-- DEVELOPMENT SEED — NEVER RUN AGAINST PRODUCTION
-- =============================================================================
--
-- Fictional data for local development only. Every name is obviously invented,
-- every email is on `example.test` (an RFC 6761 reserved domain that cannot
-- receive mail), and no row contains anything resembling real personal data.
--
-- WHAT IS DELIBERATELY ABSENT
--   * No passport numbers, even fake ones. The column stays NULL, so nobody
--     ever screenshots a development database and circulates something that
--     looks like an identity document.
--   * No files. Document rows carry metadata pointing at paths that hold
--     harmless placeholder PDFs, if anything at all.
--   * No marketing claims. The frontend's verified-claims model applies here
--     too: programs are seeded `is_active = false` so they do not appear on
--     the public site until a human publishes them.
--
-- USAGE
--   supabase db reset            # applies migrations, then this file
--
-- Users must exist in auth.users first. Create them via the Supabase dashboard
-- or the Auth admin API, then run this with their UUIDs substituted below.
-- Auth users are intentionally NOT seeded here: writing directly to auth.users
-- skips password hashing and email confirmation and produces accounts that
-- behave subtly differently from real ones.

begin;

-- -----------------------------------------------------------------------------
-- Agencies
-- -----------------------------------------------------------------------------
insert into public.agencies (id, name, legal_name, country, contact_email, status, commission_rate)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'Dev Agency One', 'Dev Agency One LLC', 'MA',
   'agency-one@example.test', 'active', 0.1000),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'Dev Agency Two', 'Dev Agency Two LLC', 'NG',
   'agency-two@example.test', 'pending', 0.0800)
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- Programs — inactive by default, matching the frontend's claim model
-- -----------------------------------------------------------------------------
insert into public.programs (id, name, slug, degree, duration_years, language, is_active, description)
values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'Development Program A', 'development-program-a',
   null, null, null, false, 'Placeholder. Replace with client-confirmed program data.'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'Development Program B', 'development-program-b',
   null, null, null, false, 'Placeholder. Replace with client-confirmed program data.')
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- Students — one direct, two via an agency
-- -----------------------------------------------------------------------------
insert into public.students (id, full_name, email, nationality, source, agency_id, status)
values
  ('cccccccc-0000-4000-8000-000000000001', 'Dev Student Direct', 'student-direct@example.test',
   'MA', 'direct', null, 'lead'),
  ('cccccccc-0000-4000-8000-000000000002', 'Dev Student Agency One', 'student-a1@example.test',
   'NG', 'agency', 'aaaaaaaa-0000-4000-8000-000000000001', 'documents_pending'),
  ('cccccccc-0000-4000-8000-000000000003', 'Dev Student Agency Two', 'student-a2@example.test',
   'IN', 'agency', 'aaaaaaaa-0000-4000-8000-000000000002', 'under_review')
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- Applications — references come from the database default
-- -----------------------------------------------------------------------------
insert into public.applications (id, student_id, program_id, stage, submitted_at)
values
  ('dddddddd-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001',
   'bbbbbbbb-0000-4000-8000-000000000001', 'lead', null),
  ('dddddddd-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000002',
   'bbbbbbbb-0000-4000-8000-000000000001', 'documents_pending', now() - interval '10 days'),
  ('dddddddd-0000-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000003',
   'bbbbbbbb-0000-4000-8000-000000000002', 'under_review', now() - interval '4 days')
on conflict (id) do nothing;

-- Opening timeline entries. Later stages generate their own events via the
-- stage-change trigger.
insert into public.application_events (application_id, stage, note)
values
  ('dddddddd-0000-4000-8000-000000000002', 'lead', 'Development seed data'),
  ('dddddddd-0000-4000-8000-000000000003', 'lead', 'Development seed data')
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Documents — metadata only
-- -----------------------------------------------------------------------------
-- `kind` is 'other' rather than 'passport' on purpose: nothing in a
-- development database should be labelled as an identity document. Upload a
-- harmless placeholder PDF to the referenced path if you need to exercise the
-- storage policies.
insert into public.documents (student_id, kind, status, storage_path, file_name, size_bytes, mime_type)
values
  ('cccccccc-0000-4000-8000-000000000002', 'other', 'pending',
   'cccccccc-0000-4000-8000-000000000002/eeeeeeee-0000-4000-8000-000000000001/placeholder.pdf',
   'placeholder.pdf', 1024, 'application/pdf')
on conflict (storage_path) do nothing;

commit;

-- -----------------------------------------------------------------------------
-- Linking development logins
-- -----------------------------------------------------------------------------
-- After creating auth users, attach them:
--
--   -- make someone an admin (first admin only; see docs/SECURITY.md)
--   update public.profiles set role = 'admin' where email = 'you@example.test';
--
--   -- then, signed in as that admin, everything else goes through the
--   -- audited function rather than direct UPDATEs:
--   select public.assign_role('<user-uuid>', 'partner', 'aaaaaaaa-0000-4000-8000-000000000001');
--
--   -- link a student login to a student record
--   update public.students set profile_id = '<user-uuid>'
--    where id = 'cccccccc-0000-4000-8000-000000000001';
