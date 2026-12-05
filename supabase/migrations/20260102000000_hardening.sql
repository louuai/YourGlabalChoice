-- =============================================================================
-- 0007 — SECURITY HARDENING (Sprint 3.1)
-- =============================================================================
--
-- Five integrity holes found in review of the Sprint 3 model. No new tables,
-- no new roles, no architectural change — each fix closes one specific gap.

-- -----------------------------------------------------------------------------
-- 1. Students: system ownership columns are immutable to non-admins
-- -----------------------------------------------------------------------------
--
-- WHY A TRIGGER AND NOT A POLICY
-- RLS `WITH CHECK` only ever sees the NEW row. It can assert "the result must
-- belong to my agency", which is why `students_update_own_agency` already
-- blocks a partner moving a student to another agency. It cannot express
-- "this column must equal what it was", because OLD is not in scope.
--
-- `profile_id` is the dangerous one. A partner could attach any auth user to
-- a student record they control — including an admin's user id — and that
-- user would then be treated as that student by every `profile_id = auth.uid()`
-- policy. The agency check would not fire, because the row never leaves the
-- agency. Only an OLD/NEW comparison catches it.
--
-- Column-level GRANTs cannot help here either: admin and partner are the same
-- database role (`authenticated`), so a column privilege would restrict both.
create or replace function public.enforce_student_column_immutability()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Admins perform the full authorized update.
  if public.is_admin() then
    return new;
  end if;

  if new.id is distinct from old.id then
    raise exception 'students.id is immutable'
      using errcode = 'insufficient_privilege';
  end if;

  -- The escalation vector: linking a student record to an arbitrary account.
  if new.profile_id is distinct from old.profile_id then
    raise exception 'students.profile_id may only be changed by an administrator'
      using errcode = 'insufficient_privilege';
  end if;

  if new.source is distinct from old.source then
    raise exception 'students.source may only be changed by an administrator'
      using errcode = 'insufficient_privilege';
  end if;

  if new.agency_id is distinct from old.agency_id then
    raise exception 'students.agency_id may only be changed by an administrator'
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

create trigger students_enforce_column_immutability
  before update on public.students
  for each row execute function public.enforce_student_column_immutability();

comment on function public.enforce_student_column_immutability() is
  'Ownership columns are immutable to partners. A trigger rather than a policy because RLS WITH CHECK cannot compare OLD to NEW.';

-- A partner must not attach a profile at creation time either — the trigger
-- above only guards UPDATE.
drop policy students_insert_partner on public.students;
create policy students_insert_partner on public.students
  for insert with check (
    public.is_active_partner()
    and source = 'agency'
    and agency_id = public.current_agency_id()
    and profile_id is null   -- linking a login is an admin action
  );

-- -----------------------------------------------------------------------------
-- 2. Applications: partners create leads, not decisions
-- -----------------------------------------------------------------------------
--
-- CANONICAL INITIAL STAGE: 'lead'.
--
-- Chosen over 'documents_pending' because a partner submitting a student has
-- not yet supplied documents — `documents_pending` asserts a review state the
-- admissions office has not entered. The stage advances through the normal
-- admin workflow, which writes a timeline event on every transition.
--
-- Without this, a partner could insert an application already at 'admitted'
-- and manufacture an admission decision that no admissions officer made.
drop policy applications_insert_partner on public.applications;
create policy applications_insert_partner on public.applications
  for insert with check (
    public.is_active_partner()
    and stage = 'lead'
    and exists (
      select 1 from public.students s
      where s.id = student_id and s.agency_id = public.current_agency_id()
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Documents: uploads arrive unreviewed, attributed to the uploader
-- -----------------------------------------------------------------------------
--
-- Previously a partner or student could insert a row already marked
-- 'approved', with `reviewed_by` pointing at an admin who never saw it — a
-- forged approval that would look genuine in every list view.
--
-- `uploaded_by` defaults to auth.uid() so honest clients need not send it, and
-- the WITH CHECK pins it so a dishonest one cannot claim to be somebody else.
alter table public.documents
  alter column uploaded_by set default auth.uid();

drop policy documents_insert_partner on public.documents;
create policy documents_insert_partner on public.documents
  for insert with check (
    public.is_active_partner()
    and status = 'pending'
    and reviewed_by is null
    and rejection_reason is null
    and uploaded_by = auth.uid()
    and exists (
      select 1 from public.students s
      where s.id = student_id and s.agency_id = public.current_agency_id()
    )
  );

drop policy documents_insert_self on public.documents;
create policy documents_insert_self on public.documents
  for insert with check (
    student_id = public.current_student_id()
    and status = 'pending'
    and reviewed_by is null
    and rejection_reason is null
    and uploaded_by = auth.uid()
  );

-- Admin insert is unchanged: review state is theirs to set.

-- -----------------------------------------------------------------------------
-- 4. Profile email follows the auth identity
-- -----------------------------------------------------------------------------
--
-- `auth.users.email` is the authentication source of truth. Letting a user
-- write `public.profiles.email` directly creates a second, divergent identity:
-- the address shown throughout the product would no longer be the address that
-- can sign in or receive a password reset.
--
-- Direction of truth must be   auth.users.email -> profiles.email,
-- never                        browser -> profiles.email.
--
-- Self-update now pins email alongside role and agency_id. A real email change
-- goes through Supabase Auth (`supabase.auth.updateUser({ email })`), which
-- verifies the new address; the sync trigger below then propagates it.
create or replace function public.current_profile_email()
returns citext
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select email from public.profiles where id = auth.uid();
$$;

drop policy profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = public.current_role_name()
    and agency_id is not distinct from public.current_agency_id()
    and email = public.current_profile_email()
  );

-- Propagates a verified Auth email change into the profile, keeping the two
-- in step without giving the browser a write path.
create or replace function public.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = new.email where id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function public.sync_profile_email();

comment on function public.sync_profile_email() is
  'auth.users.email is authoritative. Profiles follow it; the browser never writes profiles.email directly.';
