-- =============================================================================
-- 0004 — ROW LEVEL SECURITY
-- =============================================================================
--
-- This is the last line of defence. Route guards in Next.js protect the UI;
-- they do nothing against someone calling PostgREST directly with a valid
-- anon key and a stolen or self-obtained session. Everything below assumes
-- the attacker is speaking to the database directly.
--
-- CONVENTIONS
--   * RLS is enabled AND forced on every table, so even the table owner is
--     subject to policy. Without FORCE, an owner-privileged connection
--     silently bypasses everything.
--   * Policies are written per command (select/insert/update/delete) rather
--     than as one FOR ALL, because a permissive read rule almost never makes
--     an acceptable write rule.
--   * Ownership is always derived from auth.uid() via the helper functions.
--     No policy reads a value supplied by the client.
--   * WITH CHECK is specified on every write policy. USING alone governs which
--     rows you may touch; WITH CHECK governs what you may turn them into. A
--     policy with only USING lets a partner move a student to another agency.

-- -----------------------------------------------------------------------------
alter table public.agencies             enable row level security;
alter table public.profiles             enable row level security;
alter table public.programs             enable row level security;
alter table public.students             enable row level security;
alter table public.applications         enable row level security;
alter table public.application_events   enable row level security;
alter table public.documents            enable row level security;
alter table public.admission_letters    enable row level security;
alter table public.verification_tokens  enable row level security;
alter table public.audit_logs           enable row level security;

alter table public.agencies             force row level security;
alter table public.profiles             force row level security;
alter table public.programs             force row level security;
alter table public.students             force row level security;
alter table public.applications         force row level security;
alter table public.application_events   force row level security;
alter table public.documents            force row level security;
alter table public.admission_letters    force row level security;
alter table public.verification_tokens  force row level security;
alter table public.audit_logs           force row level security;

-- =============================================================================
-- profiles
-- =============================================================================
-- Every policy here goes through the SECURITY DEFINER helpers rather than a
-- sub-select on profiles, which would recurse.

create policy profiles_select_self on public.profiles
  for select using (id = auth.uid());

create policy profiles_select_admin on public.profiles
  for select using (public.is_admin());

-- A partner may see colleagues in their own agency — needed to show "who is
-- handling this file" — but nobody outside it.
create policy profiles_select_agency_colleagues on public.profiles
  for select using (
    public.is_active_partner()
    and agency_id is not null
    and agency_id = public.current_agency_id()
  );

-- Self-service updates are limited to display fields. Role and agency_id are
-- guarded by the WITH CHECK below: the row you write must still carry the same
-- role and agency you already had, so a user cannot promote themselves even
-- though they can edit their own row.
create policy profiles_update_self on public.profiles
  for update
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = public.current_role_name()
    and agency_id is not distinct from public.current_agency_id()
  );

create policy profiles_update_admin on public.profiles
  for update using (public.is_admin()) with check (public.is_admin());

-- No INSERT policy for anyone: profiles are created exclusively by the
-- on_auth_user_created trigger. No DELETE policy: removal cascades from
-- auth.users.

-- =============================================================================
-- agencies
-- =============================================================================

create policy agencies_select_admin on public.agencies
  for select using (public.is_admin());

-- A partner sees their own agency only.
create policy agencies_select_own on public.agencies
  for select using (
    public.is_active_partner() and id = public.current_agency_id()
  );

create policy agencies_write_admin on public.agencies
  for insert with check (public.is_admin());
create policy agencies_update_admin on public.agencies
  for update using (public.is_admin()) with check (public.is_admin());
create policy agencies_delete_admin on public.agencies
  for delete using (public.is_admin());

-- Commission is agency-confidential. Row access alone would expose it to the
-- partner who owns the row, so it is additionally removed at column level:
-- `authenticated` gets every column except commission_rate, and admins read it
-- through a SECURITY DEFINER accessor instead.
revoke all on public.agencies from authenticated;
grant select (
  id, name, legal_name, country, contact_email, contact_phone,
  status, contract_signed_at, created_at, updated_at
) on public.agencies to authenticated;
grant insert, update, delete on public.agencies to authenticated;

create or replace function public.agency_commission_rate(p_agency_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when public.is_admin()
    then (select commission_rate from public.agencies where id = p_agency_id)
    else null
  end;
$$;

comment on function public.agency_commission_rate(uuid) is
  'Admin-only accessor. commission_rate is revoked at column level from authenticated, including from the partner who owns the agency row.';

-- =============================================================================
-- programs
-- =============================================================================
-- The only intentionally public table: the marketing site lists active
-- programs to anonymous visitors. Inactive rows stay hidden, which is what
-- makes `is_active default false` meaningful.

create policy programs_select_public on public.programs
  for select using (is_active = true);

create policy programs_select_admin on public.programs
  for select using (public.is_admin());

create policy programs_insert_admin on public.programs
  for insert with check (public.is_admin());
create policy programs_update_admin on public.programs
  for update using (public.is_admin()) with check (public.is_admin());
create policy programs_delete_admin on public.programs
  for delete using (public.is_admin());

-- =============================================================================
-- students
-- =============================================================================

create policy students_select_admin on public.students
  for select using (public.is_admin());

-- The core partner isolation rule. `agency_id = current_agency_id()` with a
-- NOT NULL guard: if both sides were NULL the comparison would be NULL, not
-- true, but the explicit guard documents the intent and survives refactoring.
create policy students_select_own_agency on public.students
  for select using (
    public.is_active_partner()
    and agency_id is not null
    and agency_id = public.current_agency_id()
  );

create policy students_select_self on public.students
  for select using (profile_id = auth.uid());

-- A partner may create students, but WITH CHECK pins agency_id to their own
-- agency and source to 'agency'. Supplying a different agency_id in the
-- insert is rejected by the database, not by application code.
create policy students_insert_partner on public.students
  for insert with check (
    public.is_active_partner()
    and source = 'agency'
    and agency_id = public.current_agency_id()
  );

create policy students_insert_admin on public.students
  for insert with check (public.is_admin());

-- USING selects which rows may be updated; WITH CHECK stops the update from
-- moving the row out of the agency. Both are required.
create policy students_update_own_agency on public.students
  for update
  using (
    public.is_active_partner()
    and agency_id is not null
    and agency_id = public.current_agency_id()
  )
  with check (
    public.is_active_partner()
    and agency_id = public.current_agency_id()
    and source = 'agency'
  );

create policy students_update_admin on public.students
  for update using (public.is_admin()) with check (public.is_admin());

create policy students_delete_admin on public.students
  for delete using (public.is_admin());

-- =============================================================================
-- applications
-- =============================================================================
-- Ownership is inherited from the student. Each policy joins to students and
-- re-applies the same agency test, rather than trusting any denormalised
-- column on applications.

create policy applications_select_admin on public.applications
  for select using (public.is_admin());

create policy applications_select_own_agency on public.applications
  for select using (
    public.is_active_partner()
    and exists (
      select 1 from public.students s
      where s.id = applications.student_id
        and s.agency_id = public.current_agency_id()
    )
  );

create policy applications_select_self on public.applications
  for select using (student_id = public.current_student_id());

create policy applications_insert_partner on public.applications
  for insert with check (
    public.is_active_partner()
    and exists (
      select 1 from public.students s
      where s.id = student_id and s.agency_id = public.current_agency_id()
    )
  );

create policy applications_insert_admin on public.applications
  for insert with check (public.is_admin());

create policy applications_update_admin on public.applications
  for update using (public.is_admin()) with check (public.is_admin());

-- Deliberately no partner UPDATE policy. Advancing an application is an
-- admissions decision; a partner proposing their own student is 'admitted'
-- would be marking their own homework. Sprint 4 can add a narrow policy for
-- partner-editable fields if the product needs one.

create policy applications_delete_admin on public.applications
  for delete using (public.is_admin());

-- =============================================================================
-- application_events
-- =============================================================================
-- Readable by whoever can read the application. Insert is admin-only; the
-- normal path is the stage-change trigger, which runs SECURITY DEFINER.
-- No UPDATE or DELETE policy exists, and the append-only trigger backs that up.

create policy events_select_admin on public.application_events
  for select using (public.is_admin());

create policy events_select_own_agency on public.application_events
  for select using (
    public.is_active_partner()
    and exists (
      select 1
      from public.applications a
      join public.students s on s.id = a.student_id
      where a.id = application_events.application_id
        and s.agency_id = public.current_agency_id()
    )
  );

create policy events_select_self on public.application_events
  for select using (
    exists (
      select 1 from public.applications a
      where a.id = application_events.application_id
        and a.student_id = public.current_student_id()
    )
  );

create policy events_insert_admin on public.application_events
  for insert with check (public.is_admin());

-- =============================================================================
-- documents
-- =============================================================================

create policy documents_select_admin on public.documents
  for select using (public.is_admin());

create policy documents_select_own_agency on public.documents
  for select using (
    public.is_active_partner()
    and exists (
      select 1 from public.students s
      where s.id = documents.student_id
        and s.agency_id = public.current_agency_id()
    )
  );

create policy documents_select_self on public.documents
  for select using (student_id = public.current_student_id());

create policy documents_insert_partner on public.documents
  for insert with check (
    public.is_active_partner()
    and exists (
      select 1 from public.students s
      where s.id = student_id and s.agency_id = public.current_agency_id()
    )
  );

create policy documents_insert_self on public.documents
  for insert with check (student_id = public.current_student_id());

create policy documents_insert_admin on public.documents
  for insert with check (public.is_admin());

-- Only an admin reviews. A partner or student changing `status` to 'approved'
-- would be approving their own paperwork, so neither gets an UPDATE policy.
create policy documents_update_admin on public.documents
  for update using (public.is_admin()) with check (public.is_admin());

create policy documents_delete_admin on public.documents
  for delete using (public.is_admin());

-- =============================================================================
-- admission_letters
-- =============================================================================
-- Issuing is admin-only. Everyone else reads within their scope, and only
-- letters that have actually been issued — a draft is not a document anyone
-- outside the admissions office should see.

create policy letters_select_admin on public.admission_letters
  for select using (public.is_admin());

create policy letters_select_own_agency on public.admission_letters
  for select using (
    public.is_active_partner()
    and status <> 'draft'
    and exists (
      select 1 from public.students s
      where s.id = admission_letters.student_id
        and s.agency_id = public.current_agency_id()
    )
  );

create policy letters_select_self on public.admission_letters
  for select using (
    status <> 'draft' and student_id = public.current_student_id()
  );

create policy letters_insert_admin on public.admission_letters
  for insert with check (public.is_admin());
create policy letters_update_admin on public.admission_letters
  for update using (public.is_admin()) with check (public.is_admin());
create policy letters_delete_admin on public.admission_letters
  for delete using (public.is_admin());

-- =============================================================================
-- verification_tokens
-- =============================================================================
-- No SELECT policy for anyone, including admins.
--
-- That is intentional. Public verification must not become an oracle: if the
-- table were readable, a leaked anon key would let someone enumerate hashes
-- and correlate them to letters. Lookup happens exclusively through the
-- SECURITY DEFINER function below, which takes a raw token, hashes it, and
-- returns only public fields.

create policy verification_tokens_insert_admin on public.verification_tokens
  for insert with check (public.is_admin());
create policy verification_tokens_update_admin on public.verification_tokens
  for update using (public.is_admin()) with check (public.is_admin());

-- The public verification endpoint.
--
-- Returns the minimum a third party needs to trust a letter: that it exists,
-- what it is for, and whether it is still valid. No email, no passport
-- number, no date of birth, no phone, no identifiers that could be replayed
-- against another endpoint. The student's name is included because a verifier
-- holding the paper letter needs to confirm it matches — that is the whole
-- purpose — and they already have it in their hand.
create or replace function public.verify_letter(p_token text)
returns table (
  reference     text,
  student_name  text,
  program_name  text,
  academic_year text,
  status        public.letter_status,
  issued_at     timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    l.reference,
    s.full_name,
    p.name,
    l.academic_year,
    l.status,
    l.issued_at
  from public.verification_tokens t
  join public.admission_letters l on l.id = t.letter_id
  join public.students s on s.id = l.student_id
  left join public.programs p on p.id = l.program_id
  where t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and t.revoked_at is null
    and (t.expires_at is null or t.expires_at > now())
    and l.status = 'issued'
  limit 1;
$$;

comment on function public.verify_letter(text) is
  'Public verification. Hashes the supplied token and returns only non-sensitive letter fields. verification_tokens has no SELECT policy so the table cannot be enumerated.';

-- =============================================================================
-- audit_logs
-- =============================================================================
-- Admin-readable, and writable by nobody. Rows arrive only via write_audit(),
-- which is SECURITY DEFINER. No INSERT policy is defined on purpose: a user
-- who could insert could forge history, and one who could update could erase
-- it. The append-only trigger blocks the privileged paths as well.

create policy audit_select_admin on public.audit_logs
  for select using (public.is_admin());

-- =============================================================================
-- Anonymous access
-- =============================================================================
-- `anon` is the role the browser holds before signing in. It keeps only what
-- the public site genuinely needs: active programs, and the verification
-- function. Everything else is unreachable because no policy grants it a row.

-- Table privileges are stated explicitly rather than inherited from Supabase's
-- default grants. Relying on a platform default for authorization means a
-- change in that default silently changes our security posture.
grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on
  public.profiles, public.students, public.applications,
  public.application_events, public.documents, public.admission_letters,
  public.programs, public.verification_tokens
to authenticated;

grant select on public.audit_logs to authenticated;   -- rows still gated to admins by RLS

-- Sequences behind the reference defaults.
grant usage on sequence public.application_reference_seq to authenticated;
grant usage on sequence public.letter_reference_seq to authenticated;

-- Anonymous keeps the minimum the public site needs.
revoke all on all tables in schema public from anon;
grant select on public.programs to anon;
grant execute on function public.verify_letter(text) to anon;
